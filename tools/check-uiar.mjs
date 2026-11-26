import { chromium } from '@playwright/test';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const base = 'http://localhost:5185';
const out = 'tools/shots/uiar';
const before = '.local/uiar-baseline/shots';
const reference = process.argv.includes('--reference');
const environments = ['lake', 'coast', 'isles'];
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
] });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
page.setDefaultNavigationTimeout(60_000);
await page.addInitScript(() => {
  window.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    addEventListener() {}
    removeEventListener() {}
    send() {}
    close() {}
  };
});
const errors = [], missingGlyphs = [], failed = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
  if (message.text().startsWith('[screen] Missing atlas glyph')) missingGlyphs.push(message.text());
});
page.on('response', response => { if (response.status() >= 400) failed.push(response.url()); });
const report = { device: 'Chrome / SwiftShader, 1440×940, measured after each reveal', errors, missingGlyphs, failed, scenes: {} };
await mkdir(out, { recursive: true });

async function play(env) {
  await page.goto(`${base}/play.html?ui=screen&env=${env}&demo=ui`);
  await page.waitForFunction(() => window.vrgym);
  await page.evaluate(async () => {
    const api = window.vrgym;
    await Promise.all([api.ui().ready, api.environment().ready]);
    api.demo().wide();
    api.demo().seek(9.4);
    // Freeze the normal app after assets have been uploaded. Capture fixtures below
    // submit through the real UI layer and keep the same backdrop and depth buffer.
  });
  if (!reference) await page.waitForFunction(() => window.vrgym.ui().batch.material.uniforms.uGlassProjection.value.x > 0);
  await page.evaluate(() => window.vrgym.renderer.setAnimationLoop(null));
}

async function playSetup(name) {
  return page.evaluate(async name => {
    const a = window.vrgym, ui = a.ui();
    const { RunStats } = await import('/src/game/results.ts');
    const { Color } = await import('/node_modules/three/build/three.module.js');
    const time = 10.36;
    a.demo().wide();
    ui.reset();
    a.events.emit('phase', { value: 'playing', time: 8 });
    if (name === 'ready') {
      ui.update(9.74, 0);
      a.events.emit('phase', { value: 'ready', time: 9.7 });
      a.events.emit('panel', { text: '준비 완료\n트리거로 시작', visible: true });
    } else if (name === 'countdown') {
      a.events.emit('phase', { value: 'countdown', time: 10 });
      a.events.emit('countdown', { value: 3, time: 10 });
    } else if (name === 'play-results') {
      const stats = new RunStats();
      stats.score = 48120;
      stats.counts.PERFECT = 121;
      const result = stats.result(
        { songId: 'demo', title: 'TEST', difficulty: { id: 'normal' }, duration: 125 },
        { height: 170, weight: 65, offsetMs: 0, maxSpeed: 4.5, reach: .68 }, 125,
      );
      a.events.emit('results', { result, time: 8 });
    } else {
      a.events.emit('hit', { index: 40, noteKind: 'punch', x: .3, y: 1.4, z: -1.2, vx: 0, vy: 0, vz: -7.2, hand: 'R',
        grade: 'PERFECT', points: 930, score: 9300, power: .91, speed: 6.6, streak: 50, time: 9.4 });
      a.events.emit('state', { score: 9300, combo: 50, multiplier: 3, progress: .42, nextMultiplier: .56, energy: 3, calories: 12.3 });
      a.events.emit('coach', { cue: 'combo50', time: 9.65 });
      if (name === 'hit') {
        a.events.emit('hit', { index: 50, noteKind: 'punch', x: .3, y: 1.4, z: -1.2, vx: 0, vy: 0, vz: -7.2, hand: 'L',
          grade: 'PERFECT', points: 870, score: 10170, power: 1, speed: 7.2, streak: 51, time: 10.07 });
        a.events.emit('energy', { level: 3, previous: 2, time: 10.08 });
      }
    }
    if (name === 'coach') {
      a.camera.position.set(-1.35, 1.65, -2.25);
      a.camera.lookAt(-2.4, 1.48, -5);
    }
    ui.update(time, .26);
    const layers = [0, 3, 4];
    const render = (subset = layers) => {
      const { renderer, camera, scene } = a, mask = camera.layers.mask;
      renderer.info.reset();
      renderer.clear();
      for (const layer of subset) { camera.layers.set(layer); renderer.render(scene, camera); }
      camera.layers.mask = mask;
    };
    render();
    const full = { ...a.renderer.info.render };
    const data = document.createElement('canvas');
    data.width = a.renderer.domElement.width; data.height = a.renderer.domElement.height;
    data.getContext('2d').drawImage(a.renderer.domElement, 0, 0);
    const image = data.toDataURL();
    ui.root.visible = false;
    render();
    const without = a.renderer.info.render;
    ui.root.visible = true;
    const stats = { calls: full.calls - without.calls, triangles: full.triangles - without.triangles };
    window.uiarProbe = { renderer: a.renderer, camera: a.camera, scene: a.scene, root: ui.root, render, Color, ui, stats };
    return image;
  }, name);
}

async function menu(env, name) {
  await page.goto(`${base}/menu-lab.html?env=${env}&view=${name}`);
  await page.waitForFunction(() => window.menuLab?.menu.age > 1.35);
  return page.evaluate(async () => {
    const a = window.menuLab;
    const { Color } = await import('/node_modules/three/build/three.module.js');
    document.documentElement.classList.add('capture');
    a.cameraMode('wide');
    a.renderer.setAnimationLoop(null);
    const render = () => a.renderer.render(a.scene, a.camera);
    render();
    window.uiarProbe = { renderer: a.renderer, camera: a.camera, scene: a.scene, root: a.menu.root, render, Color, menu: a.menu };
    const data = document.createElement('canvas');
    data.width = a.renderer.domElement.width; data.height = a.renderer.domElement.height;
    data.getContext('2d').drawImage(a.renderer.domElement, 0, 0);
    return data.toDataURL();
  });
}

async function audit(name) {
  return page.evaluate(async name => {
    const { renderer, scene, root, render, Color, ui, menu } = window.uiarProbe;
    const { Float32BufferAttribute } = await import('/node_modules/three/build/three.module.js');
    const width = renderer.domElement.width, height = renderer.domElement.height;
    const sampler = document.createElement('canvas'); sampler.width = width; sampler.height = height;
    const pixels = sampler.getContext('2d', { willReadFrequently: true });
    function read() {
      pixels.clearRect(0, 0, width, height);
      pixels.drawImage(renderer.domElement, 0, 0);
      return pixels.getImageData(0, 0, width, height).data;
    }
    function areaFor(kind, w, role) {
      const near = (a, b) => Math.abs(a - b) < .019;
      if (kind === 15) {
        if (w < .65) return 'multiplier';
        if (near(w, 1.26) || near(w, 1.62)) return 'countdown';
        return 'portrait';
      }
      if (near(w, 1.75)) return 'score';
      if (near(w, 1.1)) return 'kcal';
      if (role === 3) return 'play speech';
      if (near(w, 1.45)) return 'combo';
      if (near(w, .47)) return 'power';
      if (near(w, .72)) return 'coach name';
      if (near(w, .6)) return 'MAX';
      if (near(w, 1.24)) return 'judgment';
      if (near(w, 1.03)) return 'score gain';
      if (near(w, 3.25)) return 'milestone';
      if (near(w, 3.45)) return 'ready';
      return 'play speech';
    }

    const names = ['unused'];
    const hidden = [];
    let maskMode, composed, mask, calls, triangles, panoramaCount = 0;
    let restoreShader;
    function hide(node) { if (node.visible) { hidden.push(node); node.visible = false; } }
    root.visible = false; render(ui ? [0] : undefined); const actual = read(); root.visible = true;

    if (ui) {
      const { geometry, material, count } = ui.batch;
      const original = { vertexShader: material.vertexShader, fragmentShader: material.fragmentShader };
      restoreShader = () => {
        Object.assign(material, original);
        geometry.deleteAttribute('qaId');
        delete material.uniforms.qaMode;
        material.needsUpdate = true;
      };
      const position = geometry.attributes.position, uv = geometry.attributes.uv;
      const data = geometry.attributes.data, dimensions = geometry.attributes.dimensions;
      const ids = new Float32Array(position.count);
      for (let i = 0, id = 0; i < count; i++) {
        const j = i * 4, kind = data.getX(j);
        if (kind !== 1 && kind !== 15) continue;
        if (uv.getX(j) === 0) {
          const w = dimensions.getX(j) - .1;
          const panelType = w > 3.75 && w < 3.85 ? (dimensions.getY(j) < 1 ? 'results instructions' : 'play results') : areaFor(kind, w, geometry.attributes.extra.getX(j));
          id = names.push(panelType) - 1;
        }
        ids.fill(id, j, j + 4);
      }
      geometry.setAttribute('qaId', new Float32BufferAttribute(ids, 1));
      material.vertexShader = 'attribute float qaId; varying float vQA;\n' + material.vertexShader.replace('p=uv;', 'vQA=qaId;p=uv;');
      material.fragmentShader = 'varying float vQA;uniform float qaMode;\n' + material.fragmentShader
        .replace('void main(){vec4 outColor', 'void main(){if(vQA<.5)discard;vec4 outColor')
        .replace('if(sd>.05)discard;', `float meter=clamp(distance(world,cameraPosition),.55,6.);
          if(sd>-(.008*meter+.003)||halfSize.y-q.y<.015*meter)discard;
          if(qaMode>.5){gl_FragColor=vec4(vQA/255.,0.,0.,1.);return;}`);
      material.uniforms.qaMode = maskMode = { value: 0 };
      material.needsUpdate = true;
      material.uniforms.uProgress.value = 0;
      hide(ui.particles.mesh);
      render([0, 3]); composed = read();
      panoramaCount = Number(material.uniforms.uGlassProjection.value.x > 0);
      maskMode.value = 1;
    } else {
      maskMode = { value: 0 };
      root.traverse(node => {
        if (!node.isMesh || !node.visible) return;
        const label = /menu:(center-panel|left-panel|pause-panel|coach-line|punch-labels-sprites)/.exec(node.name)?.[1];
        if (!label) return;
        const id = names.push(label) - 1;
        const material = node.material, compile = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => key + '-qa';
        material.onBeforeCompile = shader => {
          compile(shader);
          shader.uniforms.qaMode = maskMode;
          shader.uniforms.qaId = { value: id };
          shader.fragmentShader = 'uniform float qaMode,qaId;\n' + shader.fragmentShader.replace('sampled=arOver(sampled,glass);', `
            float meter=clamp(distance(vArWorld,cameraPosition),.55,6.);
            if(sd>-(.008*meter+.003)||size.y-q.y<.015*meter)discard;
            if(qaMode>.5){gl_FragColor=vec4(qaId/255.,0.,0.,1.);return;}
            sampled=vec4(0.);
            sampled=arOver(sampled,glass);`);
          if(shader.uniforms.uGlassProjection?.value.x > 0) panoramaCount++;
        };
        material.needsUpdate = true;
      });
      for (const sprites of [menu.motion.centerSprites, menu.motion.leftSprites, menu.rows.sprites]) hide(sprites.mesh);
      hide(menu.coach.sprite);
      render(); composed = read();
      maskMode.value = 1;
      root.traverse(node => {
        if (node.isMesh && !/menu:(center-panel|left-panel|pause-panel|coach-line|punch-labels-sprites)/.test(node.name)) hide(node);
      });
    }

    const bg = scene.background, color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    const other = scene.children.filter(child => child !== root && child.getObjectById(root.id) !== root && child.visible);
    for (const object of other) object.visible = false;
    if (root.parent && root.parent !== scene) {
      for (const object of root.parent.children) if (object !== root) hide(object);
    }
    scene.background = null; renderer.setClearColor(0x000000, 1);
    render(ui ? [3] : undefined); mask = read();
    calls = renderer.info.render.calls; triangles = renderer.info.render.triangles;
    scene.background = bg; renderer.setClearColor(color, alpha);
    for (const object of [...other, ...hidden]) object.visible = true;
    restoreShader?.();

    const L = value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    const luminance = (r, g, b) => .2126 * L(r / 255) + .7152 * L(g / 255) + .0722 * L(b / 255);
    const text = luminance(244, 251, 255), yellow = luminance(255, 212, 90);
    const rows = names.map(panel => ({ panel, pixels: 0, sceneMax: 0, glassMax: 0 }));
    for (let i = 0; i < mask.length; i += 4) {
      const id = mask[i];
      if (id === 0 || id >= rows.length || mask[i + 1] || mask[i + 2] || mask[i + 3] !== 255) continue;
      // Reject mixed mask pixels. They can contain an adjacent panel's border or antialiasing.
      if (mask[i - 4] !== id || mask[i + 4] !== id || mask[i - width * 4] !== id || mask[i + width * 4] !== id) continue;
      const row = rows[id];
      row.pixels++;
      row.sceneMax = Math.max(row.sceneMax, luminance(actual[i], actual[i + 1], actual[i + 2]));
      row.glassMax = Math.max(row.glassMax, luminance(composed[i], composed[i + 1], composed[i + 2]));
    }
    return { panoramaCount, calls, triangles, rows: rows.slice(1).filter(row => row.pixels > 0).map(row => ({
      ...row, body: ['portrait', 'milestone', 'countdown'].includes(row.panel) ? null : (text + .05) / (row.glassMax + .05),
      number: ['score', 'combo', 'power', 'multiplier', 'play results', 'countdown', 'milestone', 'left-panel', 'center-panel'].includes(row.panel)
        ? ((row.panel === 'milestone' ? yellow : text) + .05) / (row.glassMax + .05) : null,
    })) };
  }, name);
}

const base64 = png => Buffer.from(png.split(',')[1], 'base64');

async function inputBudget() {
  await page.goto(`${base}/menu-lab.html?env=isles&emulate=quest`);
  await page.waitForFunction(() => window.menuLab?.menu.age > .24);
  const location = await page.evaluate(() => {
    const lab = window.menuLab, area = lab.menu.center.areas.find(area => area.id === 'settings');
    return lab.point('center-panel', area.x + area.w / 2, area.y + area.h / 2);
  });
  await page.mouse.move(location.x, location.y);
  await page.waitForFunction(() => window.menuLab.menu.hover.surface.mesh.visible);
  const mouse = await page.evaluate(() => window.menuLab.measure());
  await page.mouse.click(location.x, location.y);
  await page.waitForFunction(() => window.menuLab.menu.view === 'settings');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.menuLab.menu.view === 'select');

  await page.evaluate(() => { window.menuQuest.stereoEnabled = true; });
  await page.getByRole('button', { name: 'VR 시작' }).click();
  await page.waitForFunction(() => window.menuLab.renderer.xr.isPresenting &&
    window.menuLab.renderer.xr.getCamera().cameras.length === 2);
  const aim = (hand, board, x, y) => page.evaluate(
    ([hand, board, x, y]) => window.menuLab.aimXR(hand, board, x, y), [hand, board, x, y]);
  await aim('left', 'left-panel', 205, 197);
  await aim('right', 'center-panel', 105, 477);
  await page.waitForFunction(() => window.menuLab.menu.pointers.right.hit.area?.id === 'settings');
  const stereo = await page.evaluate(() => window.menuLab.measureStereo());
  await page.evaluate(() => window.menuQuest.controllers.right.updateButtonValue('trigger', 1));
  await page.waitForFunction(() => window.menuLab.menu.view === 'settings');
  await page.evaluate(async () => {
    window.menuQuest.controllers.right.updateButtonValue('trigger', 0);
    await window.menuLab.setView('results');
    const { createUI } = await import('/src/ui/screen/index.ts');
    const { GameEvents } = await import('/src/game/events.ts');
    const lab = window.menuLab, root = new lab.player.constructor(), events = new GameEvents();
    lab.scene.add(root);
    const ui = createUI({ root, events, fx: 'high', eye: 1.6 });
    await ui.ready;
    events.emit('phase', { value: 'playing', time: 0 });
    events.emit('energy', { level: 4, previous: 3, time: 1 });
    events.emit('state', { score: 10000, combo: 100, multiplier: 4, progress: .8, nextMultiplier: 1, energy: 4, calories: 16.5 });
    ui.update(1.5, .4);
    window.uiarBudget = ui;
  });
  await page.waitForFunction(() => window.menuLab.menu.age > 1.3);
  await aim('left', 'center-panel', 143, 475);
  await aim('right', 'center-panel', 628, 472);
  await page.waitForFunction(() => window.menuLab.menu.pointers.right.hit.area?.id === 'retry');
  const both = await page.evaluate(() => window.menuLab.measureStereo());
  await page.evaluate(async () => {
    window.uiarBudget.dispose();
    await window.menuLab.renderer.xr.getSession().end();
  });
  assert(both.calls <= 90, `Stereo HUD and menu calls: ${both.calls}`);
  return { mouse, stereo, both };
}

const onlyInputs = process.argv.includes('--inputs-only');
const specified = process.argv.find(arg => arg.startsWith('--env='))?.split('=')[1];
try {
  for (const env of onlyInputs ? [] : reference ? ['lake'] : specified ? [specified] : environments) {
    report.scenes[env] = {};
    const views = reference ? ['hud', 'coach', 'select', 'settings', 'results', 'pause'] :
      ['hud', 'coach', 'hit', 'ready', 'countdown', 'play-results', 'select', 'settings', 'results', 'pause'];
    for (const name of views) {
      const hud = ['hud', 'coach', 'hit', 'ready', 'countdown', 'play-results'].includes(name);
      if (name === 'hud') await play(env);
      const png = base64(hud ? await playSetup(name) : await menu(env, name));
      if (reference) {
        await mkdir(before, { recursive: true });
        await writeFile(`${before}/${name}.png`, png);
        report.scenes[env][name] = await page.evaluate(() => {
          const p = window.uiarProbe;
          return p.menu ? window.menuLab.measure() : p.stats;
        });
        continue;
      }
      if (name === 'hud') await writeFile(`${out}/hud-${env}.png`, png);
      if (env === 'lake' && ['hud','coach','select','settings','results','pause'].includes(name)) {
        const reference = await readFile(`${before}/${name}.png`).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (reference) {
          const sizes = await Promise.all([reference,png].map(input => sharp(input).metadata()));
          const top = 0, height = Math.min(...sizes.map(size => size.height));
          const region = { left: 0, top, width: 1440, height };
          const panes = await Promise.all([reference, png].map(input => sharp(input).extract(region).png().toBuffer()));
          await sharp({ create: { width: 2880, height, channels: 3, background: '#071923' } })
            .composite(panes.map((input, i) => ({ input, left: 1440 * i, top: 0 })))
            .png().toFile(`${out}/cmp-${name}.png`);
        }
      }
      const stats = await page.evaluate(() => {
        const p = window.uiarProbe;
        return p.menu ? window.menuLab.measure() : p.stats;
      });
      const result = await audit(name);
      const required = { hud: 'score', coach: 'play speech', hit: 'judgment', ready: 'ready', countdown: 'countdown',
        'play-results': 'play results', select: 'center-panel', settings: 'center-panel', results: 'left-panel', pause: 'pause-panel' }[name];
      assert(result.rows.some(row => row.panel === required), `Missing ${required} in ${env}/${name}`);
      assert(result.panoramaCount > 0, `Missing frost texture in ${env}/${name}`);
      report.scenes[env][name] = { stats, ...result };
      console.log(env, name, result.rows.map(({panel,body,number}) => `${panel} ${body?.toFixed(2) ?? '–'}/${number?.toFixed(2) ?? '–'}`).join(', '));
    }
  }
  if (!specified && !reference) report.inputBudget = await inputBudget();
} finally {
  await browser.close();
  const path = reference ? `${before}/report-matched.json` : `${out}/${onlyInputs ? 'inputs.json' : specified ? 'report-' + specified + '.json' : 'report.json'}`;
  await writeFile(path, JSON.stringify(report,null,2));
}
assert.deepEqual(errors, []);
assert.deepEqual(missingGlyphs, []);
assert.deepEqual(failed, []);
for (const [env, scenes] of Object.entries(report.scenes)) {
  for (const [name, { rows = [] }] of Object.entries(scenes)) {
    for (const { panel, body, number } of rows) {
      const label = `${env}/${name}/${panel}`;
      if (body !== null) assert(body >= 4.5, `${label} body ${body.toFixed(2)}:1`);
      if (number !== null) assert(number >= 3, `${label} number ${number.toFixed(2)}:1`);
    }
  }
}
