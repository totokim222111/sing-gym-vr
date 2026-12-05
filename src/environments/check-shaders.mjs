import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { withCaptureLock } from '../../tools/gen/env/zenith/capture-lock.mjs';
import { environments } from './catalog.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const port = 5471;
const windows = process.platform === 'win32';
if (windows && !spawn[Symbol.for('codex.isolatedChromium')]) {
  throw Error('Load browser-isolation/isolate-chromium.cjs through NODE_OPTIONS before running on Windows.');
}

const shaderProbe = {
  name: 'environment-shader-check',
  transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/lab/envViewer.ts')) return;
    return code.replace('const scene = new THREE.Scene();', 'const scene = new THREE.Scene(); scene.userData.mood = params.get("mood");') + `
      window.checkEnvironmentShaders = async (id, mood) => {
        const env = environment;
        if (env?.id !== id) throw Error('Expected environment ' + id);
        await env.ready;
        renderer.setAnimationLoop(null);
        scene.userData.mood = mood;
        env.update(12, 0, camera);
        renderer.compile(scene, camera);
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const diagnostics = [];
        for (const { program, name } of renderer.info.programs) {
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            diagnostics.push(name + ' failed to link');
          }
          const programLog = gl.getProgramInfoLog(program)?.trim();
          if (programLog) diagnostics.push(programLog);
          for (const shader of gl.getAttachedShaders(program)) {
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
              diagnostics.push(name + ' failed to compile');
            }
            const shaderLog = gl.getShaderInfoLog(shader)?.trim();
            if (shaderLog) diagnostics.push(shaderLog);
          }
        }
        if (!renderer.info.programs.length) throw Error('No shaders were compiled');
        return [...new Set(diagnostics)];
      };
    `;
  },
};

await withCaptureLock(root, async () => {
  const cacheRoot = await realpath(tmpdir());
  const cacheDir = await mkdtemp(join(cacheRoot, 'env-shaders-vite-'));
  let server, browser;
  try {
    server = await createServer({
      root, configFile: false, cacheDir, appType: 'mpa', logLevel: 'error',
      plugins: [shaderProbe],
      optimizeDeps: { noDiscovery: true },
      server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null },
    });
    await server.listen();
    browser = await chromium.launch({
      channel: 'chrome', headless: true,
      args: windows ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : [],
    });
    const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
    const page = await context.newPage();
    const failures = [];
    const consoleLogs = [];
    page.on('console', message => {
      if (/WebGLProgram|Shader Info Log|(?:compile|link).*shader|shader.*(?:warning|failed)/i.test(message.text())) {
        consoleLogs.push(message.text().trim());
      }
    });
    page.on('pageerror', error => consoleLogs.push(error.message));
    for (const { id } of environments) {
      for (const mood of ['day', 'night']) {
        consoleLogs.length = 0;
        try {
          const query = new URLSearchParams({ env: id, mood, stage: '0', fx: 'high', t: '12' });
          await page.goto(`http://127.0.0.1:${port}/env-viewer.html?${query}`, { waitUntil: 'domcontentloaded' });
          const result = await page.waitForFunction(({ id, mood }) => window.checkEnvironmentShaders?.(id, mood), { id, mood });
          const diagnostics = await result.jsonValue();
          await result.dispose();
          const issues = [...new Set([...diagnostics, ...consoleLogs])];
          if (issues.length) failures.push(`${id}/${mood}\n${issues.join('\n')}`);
        } catch (error) {
          failures.push(`${id}/${mood}\n${error.message}`);
        }
      }
    }
    await context.close();
    if (failures.length) throw Error(failures.join('\n\n'));
    console.log(`${environments.length * 2} place/mood loads · 0 shader warnings or errors`);
  } finally {
    await browser?.close();
    try {
      await server?.close();
    } finally {
      assert.equal(dirname(await realpath(cacheDir)), cacheRoot);
      await rm(cacheDir, { recursive: true, force: true });
    }
  }
});
