import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const origin = 'http://127.0.0.1:5209';
const output = 'tools/shots/rig7';
const coaches = Object.entries({
  chatjip: '지피짱', gemhwang: '젬짱', grok: '그록짱', deepseek: '딥시크짱', claude: '클로드짱',
});
const faces = [
  ['neutral', '기본'], ['smile', '미소'], ['laugh', '웃음'], ['pout', '삐짐'],
  ['shock', '놀람'], ['sleepy', '졸림'], ['shy', '수줍음'],
];
const signatureB = { chatjip: 0.94, gemhwang: 0.69, grok: 0.41, deepseek: 0.79, claude: 1.37 };
const decode = (url) => Buffer.from(url.split(',')[1], 'base64');
const save = (url, file) => sharp(decode(url)).webp({ lossless: true }).toFile(file);
const data = (buffer) => 'data:image/webp;base64,' + buffer.toString('base64');
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11'] });
const errors = [];
const calls = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  page.on('console', message => {
    if (message.type() === 'error') errors.push({ url: page.url(), error: message.text() });
  });
  page.on('pageerror', error => errors.push({ url: page.url(), error: error.message }));
  const rows = [];
  for (const [id, name] of coaches) {
    const dir = output + '/' + id;
    await mkdir(dir, { recursive: true });
    await page.goto(origin + '/coach-rig-lab.html?coach=' + id);
    await page.waitForFunction(() => !!window.rigStudio);
    const signatures = [
      ['signature-a', null, 'signatureA', 0.57],
      ['signature-b', null, 'signatureB', signatureB[id]],
      ...(id === 'grok' ? [
        ['signature-b-bent', null, 'signatureB', 0.60],
        ['signature-b-nod', null, 'signatureB', 1.52],
      ] : []),
      ...(id === 'claude' ? [['signature-b-doze', null, 'signatureB', 1.01]] : []),
    ];
    const entries = [...faces, ...signatures];
    const studio = await page.evaluate(samples => ({
      frames: samples.map(([, face, motion, age]) =>
        rigStudio.sample(face ? rigStudio.expressions[face] : {}, motion, age)),
      poses: rigStudio.expressions,
    }), entries);
    await Promise.all(entries.map(([file], index) => save(studio.frames[index], dir + '/' + file + '.webp')));
    rows.push({ id, name, neutral: studio.frames[0], poses: studio.poses });
    console.log(id + ' studio captured');
  }

  const sheets = await browser.newPage({ deviceScaleFactor: 1 });
  const base = '<meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;color:#edf6f1;' +
    'background:#243638;font:600 18px system-ui}img{display:block}figure{margin:0;text-align:center}' +
    'figcaption{margin-top:6px}</style>';
  const render = async (name, width, height, style, html) => {
    await sheets.setViewportSize({ width, height });
    await sheets.setContent(base + '<style>' + style + '</style>' + html);
    await sheets.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
    await sharp(await sheets.screenshot()).webp({ lossless: true }).toFile(output + '/' + name + '.webp');
  };
  await render('sheet', 1350, 392,
    '.cast{display:flex}figure{width:20%;padding:9px 2px 12px}img{width:100%;height:340px;object-fit:contain}',
    '<div class="cast">' + rows.map(row =>
      '<figure><img src="' + row.neutral + '"><figcaption>' + row.name + '</figcaption></figure>').join('') +
    '</div>');
  const comparison = await Promise.all([
    readFile('tools/shots/rig5/sheet.webp'), readFile(output + '/sheet.webp'),
  ]);
  await render('compare', 2700, 435,
    'main{display:flex}h2{margin:10px 20px 4px;font-size:19px}img{width:1350px;height:392px}',
    '<main>' + comparison.map((buffer, index) =>
      '<section><h2>RIG-' + (index === 0 ? 5 : 7) + '</h2><img src="' + data(buffer) + '"></section>').join('') +
    '</main>');

  const probes = [
    ...faces.map(([, label]) => [label]),
    ['고유 동작 A', 'signatureA', 0.57],
    ['고유 동작 B', 'signatureB'],
  ];
  for (const row of rows) {
    const { id, poses } = row;
    await page.goto(origin + '/play.html?ui=screen&env=lake&mood=night&demo=ui&coach=' + id);
    await page.waitForFunction(() => window.vrgym?.ui().diagnostics().rig === 'ready');
    await page.evaluate(async () => {
      await Promise.all([vrgym.environment().ready, vrgym.artReady]);
      vrgym.demo().seek(2.42);
    });
    await page.waitForFunction(() => vrgym.ui().portrait.mesh.visible);
    const call = await page.evaluate(entries => {
      const { camera, renderer, scene } = vrgym;
      const ui = vrgym.ui();
      const t = vrgym.demo().time;
      const mesh = ui.portrait.mesh;
      const canvas = renderer.domElement;
      const { clientWidth, clientHeight } = canvas;
      scene.updateMatrixWorld();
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
      const crop = document.createElement('canvas');
      crop.width = width;
      crop.height = height;
      const ctx = crop.getContext('2d');
      const images = [];
      ui.actor.idle = false;
      const sx = canvas.width / clientWidth;
      const sy = canvas.height / clientHeight;
      for (const [pose, motion, age] of entries) {
        ui.actor.reset();
        for (const key of Object.keys(ui.actor.controls)) delete ui.actor.controls[key];
        Object.assign(ui.actor.controls, pose);
        if (motion) {
          ui.actor.play(motion, t - age);
          for (let step = 0; step < age; step += 1 / 72) ui.actor.update(t - age + step);
        }
        ui.update(t, 0);
        renderer.render(scene, camera);
        ctx.drawImage(canvas, left * sx, top * sy, width * sx, height * sy, 0, 0, width, height);
        images.push(crop.toDataURL('image/png'));
      }
      return { width, height, images };
    }, probes.map(([label, motion, age]) => [poses[label] ?? {}, motion, age ?? signatureB[id]]));
    assert.ok(call.width > 50 && call.height > 50, id + ' call bounds');
    calls[id] = { width: call.width, height: call.height };
    row.callImages = call.images;
    await save(call.images[0], output + '/' + id + '/game-call.webp');
    console.log(id + ' call captured', calls[id]);
  }
  await render('call-size', 1030, 654,
    'table{margin:14px auto;border-spacing:8px 9px}td,th{padding:3px 6px;text-align:center;font-size:14px}' +
    'td img{margin:auto}tbody th{text-align:left;white-space:nowrap}', '<table><thead><tr><th></th>' +
    probes.map(([label]) => '<th scope="col">' + label + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(row => '<tr><th scope="row">' + row.name + '</th>' +
      row.callImages.map(image => '<td><img src="' + image + '"></td>').join('') + '</tr>').join('') +
    '</tbody></table>');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await writeFile(output + '/review.json', JSON.stringify({ calls, errors }, null, 2) + '\n');
}
