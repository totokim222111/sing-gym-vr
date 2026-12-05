import { environmentTextureLimit } from '../src/environments/textureBudget.ts';
import { withCaptureLock } from './gen/env/zenith/capture-lock.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';
import { environments } from '../src/environments/catalog.ts';
import { hudGlyphs } from './voice/glyphs.ts';

const { values } = parseArgs({ options: { ids: { type: 'string' }, 'check-poles': {type:'boolean'}, 'sky-only': {type:'boolean'}, out: { type: 'string' }, views: { type: 'string' }, sky: { type: 'string' }, port: { type: 'string' } } });
const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(values.out ?? join(root, '.local/review/env-audit'));
const catalog = new Map(environments.map(meta => [meta.id, meta]));
const ids = values.ids === undefined ? [...catalog.keys()] : [...new Set(values.ids.split(',').map(id => id.trim()))];
for (const id of ids) assert(catalog.has(id), 'Unknown environment: ' + JSON.stringify(id));
if (process.platform === 'win32' && !spawn[Symbol.for('codex.isolatedChromium')]) {
  throw Error('Load browser-isolation/isolate-chromium.cjs through NODE_OPTIONS before running on Windows.');
}

const port = Number(values.port ?? (values.views ? 5441 : 5321));
const base = `http://127.0.0.1:${port}`;
const width = 960;
const height = 540;
const sceneryTime = 12;
const playTime = 5.01;
const standardViews = [
  { label: 'front', yaw: 0, pitch: 0 },
  { label: 'left60', yaw: 60, pitch: 0 },
  { label: 'right60', yaw: -60, pitch: 0 },
  { label: 'back', yaw: 180, pitch: 0 },
  { label: 'up35', yaw: 0, pitch: 35 },
];

const allViews = [...standardViews, ...[30, 45, 60, 90].map(pitch => ({ label: 'up' + pitch, yaw: 0, pitch })),
  { label: 'up90r', yaw: 90, pitch: 90 },
  { label: 'down90', yaw: 0, pitch: -90 }];
const views = values.views ? values.views.split(',').map(label => {
  const view = allViews.find(v => v.label === label);
  assert(view, 'Unknown view: ' + label);
  return view;
}) : standardViews;

if(values['check-poles'])assert(values.views&&views.some(view=>view.label==='up90'),'--check-poles requires --views up90');

// Expose the existing viewer's camera and environment to this server's clients.
// Use only the read-only HUD plugin from the normal dev server; its other
// plugins can regenerate manifests under public/.
const viewerBridge = {
  name: 'env-review-viewer',
  transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/lab/envViewer.ts')) {
      return code + '\nwindow.__envReview = { renderer, scene, camera, environment: () => environment };\n';
    }
  },
};

async function capture(page, { id, label, yaw = 0, pitch = 0, mood = label === 'night' ? 'night' : 'day' }) {
  const frame = await page.evaluate(async ({ id, label, yaw, pitch, mood, sceneryTime, playTime, width, height, skyOnly }) => {
    const play = label === 'play';
    const app = play ? window.vrgym : window.__envReview;
    const { renderer, scene, camera } = app;
    const env = app.environment();
    if (env.id !== id) throw Error(`Expected ${id}, got ${env.id}`);
    const nextFrame = () => new Promise(requestAnimationFrame);

    if (play) {
      for (let i = 0; i < 3; i++) await nextFrame();
    } else {
      renderer.setAnimationLoop(null);
      const url = new URL(location.href);
      url.searchParams.set('mood', mood);
      history.replaceState(null, '', url);
      scene.userData.mood = url.searchParams.get('mood');
    }

    const mask = camera.layers.mask;
    const position = camera.position.clone();
    const rotation = camera.rotation.clone();
    const fov = camera.fov;
    const hidden = [];
    try {
      if(skyOnly)env.root.traverse(object=>{
        if(object.isMesh||object.isPoints){
          const g=object.geometry;
          if(object.visible && !(g.type==='SphereGeometry'&&g.parameters.radius>=100)){
            object.visible=false;hidden.push(object);
          }
        }
      });
      if (play) {
        for (const child of scene.children) {
          if (child.visible && child !== env.root && child !== app.objects.root) {
            child.visible = false;
            hidden.push(child);
          }
        }
        const snapshot = app.snapshot();
        if (snapshot.phase !== 'playing' || snapshot.songTime !== playTime || snapshot.fx !== 'high') {
          throw Error('Autoplay frame was not ready: ' + JSON.stringify(snapshot));
        }
        let orbs = false;
        let deck = false;
        app.objects.root.traverseVisible(object => {
          if (object.isInstancedMesh && object.count && /^orb-/.test(object.name)) orbs = true;
          if (/^(graphite-deck|baked-arena|skyDeck-platform)$/.test(object.name)) deck = true;
        });
        if (!orbs || !deck) throw Error(`Gameplay frame has orbs=${orbs}, deck=${deck}`);
      }

      camera.position.set(0, 1.59, 0);
      camera.rotation.set(pitch * Math.PI / 180, yaw * Math.PI / 180, 0, 'YXZ');
      camera.aspect = width / height;
      camera.fov = 64;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);

      const time = play ? playTime : sceneryTime;
      const chart = play ? app.engine().chart : null;
      const beat = chart ? (Math.max(0, time - chart.offset) * chart.bpm / 60) % 1 : (time * 2) % 1;
      const draw = () => {
        env.update(time, beat, camera);
        if (play) app.objects.stage.update(time, beat);
        renderer.info.reset();
        renderer.clear();
        for (const layer of play ? [0, 3, 4] : [0]) {
          camera.layers.set(layer);
          renderer.render(scene, camera);
        }
      };
      if (!play) {
        for (let i = 0; i < 3; i++) {
          await nextFrame();
          draw();
        }
      }
      draw();
      return {
        png: renderer.domElement.toDataURL('image/png').split(',')[1],
        stats: { ...env.stats },
        probe: Boolean(env.settings.probe || env.root.userData.probe),
        total: { ...renderer.info.render },
      };
    } finally {
      for (const child of hidden) child.visible = true;
      camera.layers.mask = mask;
      camera.position.copy(position);
      camera.rotation.copy(rotation);
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, { id, label, yaw, pitch, mood, sceneryTime, playTime, width, height, skyOnly:values['sky-only'] });
  const { calls, triangles } = frame.stats;
  assert(calls > 0 && triangles > 0, `No environment geometry in ${id} ${label}`);
  if (values['check-poles']) {
    assert(calls<=40 && triangles<=70000 && frame.stats.textureBytes<=environmentTextureLimit(id),
      'Environment budget exceeded '+JSON.stringify({id,label,...frame.stats}));
  }
  if (label !== 'play') {
    assert.equal(calls, frame.total.calls, `Unexpected extra draws in ${id} ${label}`);
    assert.equal(triangles, frame.total.triangles, `Unexpected extra triangles in ${id} ${label}`);
  }
  return { ...frame, label, png: Buffer.from(frame.png, 'base64') };
}

// Perturb the longitude chart and the sphere's mesh UVs, then render the
// actual material again. A pole-free zenith must be invariant to both.
// Geometry is restored before the next view. This runs only in the QA viewer.
async function checkPole(page,id,mood,reference){
  await page.evaluate(()=>{
    const undo=[];
    window.__envReview.environment().root.traverse(mesh=>{
      if(mesh.geometry?.type!=='SphereGeometry'||mesh.geometry.parameters.radius<100)return;
      const uv=mesh.geometry.getAttribute('uv');
      if(uv){
        const original=uv.clone();
        for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)+.347);
        uv.needsUpdate=true;
        undo.push(()=>mesh.geometry.setAttribute('uv',original));
      }
      const m=mesh.material;
      if(!m.isShaderMaterial)return;
      const original=m.fragmentShader;
      const shifted=original.replace(/atan\(\s*(\w+)\.x\s*,\s*-\s*\1\.z\s*\)/g,
        (match,ray)=>`(${match} + (${ray}.y>.94?1.73:0.))`);
      if(shifted===original)return;
      m.fragmentShader=shifted;m.needsUpdate=true;
      undo.push(()=>{m.fragmentShader=original;m.needsUpdate=true;});
    });
    window.__restorePolarCheck=()=>{for(const restore of undo)restore();};
  });
  let probe;
  try {probe=await capture(page,{id,mood,label:'up90',pitch:90});}
  finally {await page.evaluate(()=>window.__restorePolarCheck());}
  const centre=input=>sharp(input).extract({left:416,top:206,width:128,height:128}).removeAlpha().raw().toBuffer();
  const [a,b]=await Promise.all([centre(reference),centre(probe.png)]);
  assert(a.equals(b),id+' '+mood+' changes when the polar chart is rotated at the zenith');
}

async function waitForEnvironment(page, play, id) {
  await page.evaluate(async ({ play, id }) => {
    const app = play ? window.vrgym : window.__envReview;
    if (app.environment().id !== id) {
      if (play) app.selectEnvironment(id);
      else void window.__envViewer.set(id);
    }
    const env = app.environment();
    if (env.id !== id) throw Error('Unknown viewer environment: ' + id);
    let timer;
    try {
      await Promise.race([env.ready, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Timed out loading ' + id)), 30_000);
      })]);
    } finally {
      clearTimeout(timer);
    }
  }, { play, id });
}

function monitor(page) {
  const errors = [];
  const add = message => { if (!errors.includes(message)) errors.push(message); };
  page.on('pageerror', error => add(error.message));
  page.on('console', message => { if (message.type() === 'error') add(message.text()); });
  page.on('response', response => {
    if (response.status() >= 400) add(`${response.status()} ${response.url()}`);
  });
  return errors;
}

async function startAutoplay(page, id) {
  await page.goto(base + '/play.html?' + new URLSearchParams({ env: id, fx: 'high', autoplay: '1' }),
    { waitUntil: 'domcontentloaded' });
  const songSelector = 'input[value="boogie-till-dawn"]';
  await page.waitForFunction(selector => {
    const status = document.querySelector('#status')?.textContent;
    if (status?.startsWith('게임을 열 수 없습니다.')) throw Error(status);
    return Boolean(document.querySelector(selector));
  }, songSelector);
  await page.locator(songSelector).check();
  await page.getByLabel('보통', { exact: true }).check();
  await page.locator('#desktop').click();
  await page.waitForFunction(() => window.vrgym?.snapshot().phase === 'playing', null, { timeout: 45_000 });
  await page.evaluate(time => {
    const music = window.vrgym.audio();
    const liveTime = music.time.bind(music);
    music.time = (...args) => Math.min(time, liveTime(...args));
  }, playTime);
  await page.waitForFunction(time => window.vrgym.snapshot().songTime === time, playTime);
}

function labelImage(id, view) {
  const title = `${id} · ${view}`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${title.length * 10 + 16}" height="29">
    <rect width="100%" height="100%" rx="3" fill="#0d1116" fill-opacity=".88"/>
    <text x="8" y="20" fill="#fff" font-family="sans-serif" font-size="16" font-weight="600">${title}</text>
  </svg>`);
}

async function writeSheet(id, frames) {
  const columns = values.views ? frames.length : 3;
  const rows = Math.ceil(frames.length / columns);
  const tiles = frames.flatMap(({ label, png }, index) => {
    const left = index % columns * width;
    const top = Math.floor(index / columns) * height;
    return [{ input: png, left, top }, { input: labelImage(id, label), left: left + 10, top: top + 10 }];
  });
  await sharp({ create: { width: width * columns, height: height * rows, channels: 3, background: '#000' } })
    .composite(tiles).jpeg({ quality: 85, chromaSubsampling: '4:4:4' }).toFile(join(out, id + '.jpg'));
}

const failures = new Map();
const report = new Map();
const pendingPlay = new Map();
function recordFailure(id, error, errors) {
  const detail = [String(error), ...errors].join('\n');
  failures.set(id, detail);
  console.error(id + ' ' + detail);
}

async function finishSheet(id, frames) {
  await writeSheet(id, frames);
  report.set(id, {
    calls: Math.max(...frames.map(frame => frame.stats.calls)),
    triangles: Math.max(...frames.map(frame => frame.stats.triangles)),
    textureMB: Math.max(...frames.map(frame => frame.stats.textureBytes)) / 1_000_000,
    probe: frames.some(frame => frame.probe),
  });
  console.log(`Wrote ${id}.jpg`);
}

async function writeBudget() {
  const lines = [
    '# Environment budget',
    '',
    'Desktop single view at 960 × 540, high FX, 64° vertical FOV, 1.59 m eye height.',
    'Calls and triangles are independent per-environment maxima across the captured views.',
    'Texture estimates use the environment’s RGBA8 accounting, including mipmaps where present. MB = 1,000,000 bytes.',
    '',
    '| Environment | Draw calls | Triangles | Texture MB | Fixed mood | Probe |',
    '| --- | ---: | ---: | ---: | --- | --- |',
  ];
  for (const id of (values.views ? report.keys() : ids)) {
    const row = report.get(id);
    const mood = catalog.get(id.replace(/-night$/, '')).fixedMood ?? '—';
    if (!row) lines.push(`| ${id} | — | — | — | ${mood} | — |`);
    else lines.push(`| ${id} | ${row.calls} | ${row.triangles.toLocaleString('en-US')} | ${row.textureMB.toFixed(2)} | ${mood} | ${row.probe ? 'Yes' : 'No'} |`);
  }
  if (failures.size) lines.push('', 'Incomplete captures for ' + [...failures.keys()].join(', ') + '.');
  await writeFile(join(out, 'budget.md'), lines.join('\n') + '\n');
}

await withCaptureLock(root, async () => {
  await mkdir(out, { recursive: true });
  const cacheRoot = await realpath(tmpdir());
  const cacheDir = await mkdtemp(join(cacheRoot, 'env-review-vite-'));
  let server, browser;
  try {
    server = await createServer({
      root, configFile: false, cacheDir, appType: 'mpa', logLevel: 'error',
      plugins: [viewerBridge, hudGlyphs()],
      resolve: { alias: { '@rig2d': join(root, 'packages/rig2d/src') } },
      server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
    ] });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    try {
      const viewer = await context.newPage();
      const errors = monitor(viewer);
      const query = new URLSearchParams({ env: ids[0], stage: '0', fx: 'high', t: sceneryTime });
      if (values.sky) query.set('sky', values.sky);
      await viewer.goto(base + '/env-viewer.html?' + query, { waitUntil: 'domcontentloaded' });
      await viewer.waitForFunction(() => Boolean(window.__envReview));
      for (const id of ids) {
        try {
          await waitForEnvironment(viewer, false, id);
          if (values.views) {
            for (const mood of catalog.get(id).fixedMood ? [catalog.get(id).fixedMood] : ['day', 'night']) {
              const name = mood === 'night' ? id + '-night' : id;
              const frames = [];
              const folder = join(out, 'cells', name);
              await mkdir(folder, { recursive: true });
              for (const view of views) {
                const frame = await capture(viewer, { id, ...view, mood });
                if(values['check-poles']&&view.label==='up90')await checkPole(viewer,id,mood,frame.png);
                frames.push(frame);
                await writeFile(join(folder, view.label + '.png'), frame.png);
              }
              if (errors.length) throw Error(errors.join('\n'));
              await finishSheet(name, frames);
            }
            continue;
          }
          const frames = [];
          for (const view of views) frames.push(await capture(viewer, { id, ...view }));
          if (catalog.get(id).fixedMood) pendingPlay.set(id, frames);
          else {
            frames.push(await capture(viewer, { id, label: 'night' }));
            await finishSheet(id, frames);
          }
          if (errors.length) console.warn(id + ' viewer diagnostics\n' + errors.join('\n'));
        } catch (error) {
          recordFailure(id, error, errors);
        } finally {
          errors.length = 0;
        }
      }
      await viewer.close();

      if (pendingPlay.size) {
        const first = pendingPlay.keys().next().value;
        const game = await context.newPage();
        const errors = monitor(game);
        let startupError;
        try {
          await startAutoplay(game, first);
        } catch (error) {
          console.warn('Autoplay startup failed. Retrying in 60 seconds.\n' + [error, ...errors].join('\n'));
          await delay(60_000);
          errors.length = 0;
          try {
            await server.restart();
            await startAutoplay(game, first);
          } catch (retryError) {
            startupError = retryError;
          }
        }
        for (const [id, frames] of pendingPlay) {
          try {
            if (startupError) throw startupError;
            await waitForEnvironment(game, true, id);
            frames.push(await capture(game, { id, label: 'play' }));
            await finishSheet(id, frames);
            if (errors.length) console.warn(id + ' autoplay diagnostics\n' + errors.join('\n'));
          } catch (error) {
            recordFailure(id, error, errors);
          } finally {
            if (!startupError) errors.length = 0;
          }
        }
      }
      await writeBudget();
      if (failures.size) process.exitCode = 1;
    } finally {
      await context.close();
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        await server?.close();
      } finally {
        assert.equal(dirname(await realpath(cacheDir)), cacheRoot);
        await rm(cacheDir, { recursive: true, force: true });
      }
    }
  }
});
