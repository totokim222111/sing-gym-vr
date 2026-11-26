import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:5209';
const output = 'tools/shots/rig6';
const coaches = Object.entries({
  chatjip: '지피짱', gemhwang: '젬짱', grok: '그록짱', deepseek: '딥시크짱', claude: '클로드짱',
});
const faces = [
  ['neutral', '기본'], ['smile', '미소'], ['laugh', '웃음'], ['pout', '삐짐'],
  ['shock', '놀람'], ['sleepy', '졸림'], ['shy', '수줍음'],
];
const signatureB = { chatjip: .94, gemhwang: .69, grok: .64, deepseek: .79, claude: 1.37 };
const data = (buffer, mime = 'webp') => 'data:image/' + mime + ';base64,' + buffer.toString('base64');
const decode = (url) => Buffer.from(url.split(',')[1], 'base64');
const save = (url, file) => sharp(decode(url)).flatten({ background: '#25343a' })
  .webp({ lossless: true }).toFile(file);
async function handCoverage(id, frame) {
  const path = 'public/assets/coach/' + id + '/rig/';
  const definition = JSON.parse(await readFile(path + 'rig.json', 'utf8'));
  const hand = definition.layers.find(layer => layer.name === 'hand');
  const [x, top, width, height] = hand.tile;
  const alpha = await sharp(path + 'portrait.webp')
    .extract({ left: x + frame * hand.stride, top, width, height })
    .extractChannel(3).raw().toBuffer();
  let opaque = 0, covered = 0;
  for (const value of alpha) {
    if (value >= 32) covered++;
    if (value === 255) opaque++;
  }
  return Number((opaque / covered).toFixed(3));
}
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11'] });
const errors = [];
const glyphWarnings = new Set();
const records = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning' && message.text().startsWith('[screen] Missing atlas glyph'))
      glyphWarnings.add(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  const compare = [];
  const callRows = [];
  for (const [id, name] of coaches) {
    const dir = output + '/' + id;
    const script = JSON.parse(await readFile('src/coach/voice/script/' + id + '.json', 'utf8'));
    const line = script.lines.find(entry => entry.situation === 'praise_section').ko;
    const waveOpaque = await handCoverage(id, 0);
    const claspOpaque = id === 'deepseek' ? await handCoverage(id, 3) : undefined;
    if (id !== 'chatjip') assert.ok(waveOpaque > .8, id + ' wave silhouette');
    if (claspOpaque !== undefined) assert.ok(claspOpaque > .9, 'clasp silhouette');
    await mkdir(dir, { recursive: true });
    await page.goto(origin + '/coach-rig-lab.html?coach=' + id);
    await page.waitForFunction(() => !!window.rigStudio);
    assert.equal(await page.locator('#line').inputValue(), line);
    const signature = [
      ['signature-a', null, 'signatureA', .57],
      ['signature-b', null, 'signatureB', signatureB[id]],
      ...(id === 'grok' ? [['signature-b-nod', null, 'signatureB', 1.55]] : []),
      ...(id === 'claude' ? [['signature-b-doze', null, 'signatureB', 1.01]] : []),
    ];
    const studio = await page.evaluate(entries => {
      return {
        frames: entries.map(([, face, motion, age]) =>
          rigStudio.sample(face ? rigStudio.expressions[face] : {}, motion, age)),
        poses: rigStudio.expressions,
        turn: [-15, 15].map(yaw => rigStudio.sample({
          ...rigStudio.expressions[yaw < 0 ? '삐짐' : '놀람'], yaw, pitch: -11, roll: yaw * .68,
        })),
      };
    }, [...faces, ...signature]);
    await Promise.all([...faces, ...signature].map(([file], i) => save(studio.frames[i], dir + '/' + file + '.webp')));
    await save(studio.turn[0], dir + '/turn-left.webp');
    await save(studio.turn[1], dir + '/turn-right.webp');
    compare.push({
      name, after: studio.frames[0],
      before: data(await readFile('tools/shots/rig5/' + id + '/neutral.webp')),
    });

    await page.goto(origin + '/play.html?ui=screen&env=lake&mood=night&demo=ui&coach=' + id);
    await page.waitForFunction(() => window.vrgym?.ui().diagnostics().rig === 'ready');
    await page.evaluate(async () => {
      await Promise.all([vrgym.environment().ready, vrgym.artReady]);
      vrgym.demo().seek(2.42);
    });
    await page.waitForFunction(() => vrgym.ui().portrait.mesh.visible);
    const call = await page.evaluate(entries => {
      const { camera, renderer, scene } = vrgym;
      const ui = vrgym.ui(), t = vrgym.demo().time;
      const mesh = ui.portrait.mesh, canvas = renderer.domElement;
      const { clientWidth, clientHeight } = canvas;
      const projected = (x, y) => {
        const p = mesh.position.clone().set(x, y, 0);
        mesh.localToWorld(p).project(camera);
        return [(p.x + 1) * clientWidth / 2, (1 - p.y) * clientHeight / 2];
      };
      const half = mesh.material.uniforms.framing.value.z;
      const corners = [[-half, -.5], [-half, .5], [half, -.5], [half, .5]].map(([x, y]) => projected(x, y));
      const left = Math.floor(Math.min(...corners.map(p => p[0])));
      const top = Math.floor(Math.min(...corners.map(p => p[1])));
      const width = Math.ceil(Math.max(...corners.map(p => p[0]))) - left;
      const height = Math.ceil(Math.max(...corners.map(p => p[1]))) - top;
      const face = Math.round(projected(.212, 0)[0] - projected(-.212, 0)[0]);
      const crop = document.createElement('canvas');
      crop.width = width;
      crop.height = height;
      const ctx = crop.getContext('2d');
      const images = [];
      ui.actor.idle = false;
      for (const [pose, motion, age] of entries) {
        ui.actor.reset();
        for (const key of Object.keys(ui.actor.controls)) delete ui.actor.controls[key];
        Object.assign(ui.actor.controls, pose);
        if (motion) ui.actor.play(motion, t - age);
        ui.update(t, 0);
        renderer.render(scene, camera);
        const sx = canvas.width / clientWidth, sy = canvas.height / clientHeight;
        ctx.drawImage(canvas, left * sx, top * sy, width * sx, height * sy, 0, 0, width, height);
        images.push(crop.toDataURL('image/png'));
      }
      return { width, height, face, images };
    }, [
      ...faces.map(([, label]) => [studio.poses[label]]),
      [{}, 'signatureA', .57], [{}, 'signatureB', signatureB[id]],
    ]);
    assert.ok(call.width > 50 && call.height > 50);
    callRows.push({ name, images: call.images });
    await page.evaluate(text => {
      const ui = vrgym.ui(), t = vrgym.demo().time;
      for (const key of Object.keys(ui.actor.controls)) delete ui.actor.controls[key];
      ui.actor.reset();
      ui.actor.play('greet', t - .65);
      ui.speak(text, 'neutral', t - .65, true);
      ui.update(t, 0);
    }, line);
    const gain = () => page.evaluate(() => vrgym.ui().portrait.mesh.material.uniforms.artGain.value);
    const fullWave = await page.evaluate(() => vrgym.ui().portrait.mesh.material.uniforms.hand.value.x);
    assert.equal(fullWave, 1, id + ' full wave');
    assert.equal(await gain(), .80, id + ' night');
    const shot = (mood) => page.locator('#stage').screenshot().then(buffer =>
      sharp(buffer).webp({ quality: 93 }).toFile(dir + '/game-call-' + mood + '.webp'));
    await shot('night');
    await page.evaluate(async () => await vrgym.selectMood('day'));
    await page.waitForFunction(() => vrgym.ui().portrait.mesh.material.uniforms.artGain.value === 1);
    await shot('day');
    records[id] = {
      line, callPixels: [call.width, call.height], estimatedFacePixels: call.face, fullWave,
      atlasOpaqueFraction: { wave: waveOpaque, clasp: claspOpaque },
    };
    console.log(id, records[id]);
  }

  const sheets = await browser.newPage({ deviceScaleFactor: 1 });
  const base = '<meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;color:#ebf2f4;' +
    'background:#25343a;font:600 16px system-ui}img{display:block}figure{margin:0;text-align:center}' +
    'figcaption{padding-top:6px}</style>';
  const render = async (name, width, height, style, html) => {
    await sheets.setViewportSize({ width, height });
    await sheets.setContent(base + '<style>' + style + '</style>' + html);
    await sharp(await sheets.screenshot()).webp({ lossless: true }).toFile(output + '/' + name + '.webp');
  };
  const cast = (key) => compare.map(entry =>
    '<figure><div class="portrait"><img src="' + entry[key] + '"></div><figcaption>' +
      entry.name + '</figcaption></figure>').join('');
  const grid = '.cast{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:12px 20px}' +
    '.cast img{width:100%;height:315px;object-fit:contain}.revised .portrait{height:249px;overflow:hidden}';
  await render('sheet', 1270, 309, grid, '<div class="cast revised">' + cast('after') + '</div>');
  await render('compare', 1270, 728, grid + 'h2{margin:14px 20px 0;font-size:19px}', [
    '<h2>RIG-5</h2><div class="cast">' + cast('before') + '</div>',
    '<h2>RIG-6</h2><div class="cast revised">' + cast('after') + '</div>',
  ].join(''));
  const labels = [...faces.map(([, label]) => label), '고유 동작 A', '고유 동작 B'];
  await render('call-size', 1030, 654,
    'table{margin:14px auto;border-spacing:8px 9px}td,th{padding:3px 6px;text-align:center;font-size:14px}' +
    'td img{margin:auto}tbody th{text-align:left;white-space:nowrap}', '<table><thead><tr><th></th>' +
    labels.map(label => '<th>' + label + '</th>').join('') + '</tr></thead><tbody>' +
    callRows.map(row => '<tr><th>' + row.name + '</th>' +
      row.images.map(image => '<td><img src="' + image + '"></td>').join('') + '</tr>').join('') +
    '</tbody></table>');
  await writeFile(output + '/review.json',
    JSON.stringify({ records, errors, glyphWarnings: [...glyphWarnings] }, null, 2) + '\n');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
