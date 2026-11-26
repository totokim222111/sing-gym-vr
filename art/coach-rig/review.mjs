import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin = 'http://127.0.0.1:5209';
const output = 'tools/shots/rig5';
const coaches = ['chatjip', 'gemhwang', 'grok', 'deepseek', 'claude'];
const names = ['지피짱', '젬짱', '그록짱', '딥시크짱', '클로드짱'];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [],
  timings = {},
  brightness = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const sheet = [];
  for (const [index, id] of coaches.entries()) {
    const dir = output + '/' + id;
    await mkdir(dir, { recursive: true });
    await page.goto(origin + '/coach-rig-lab.html?coach=' + id);
    await page.waitForFunction(() => !!window.rigStudio);
    for (const [file, face, motion, age] of [
      ['neutral', '기본'],
      ['smile', '미소'],
      ['laugh', '웃음'],
      ['sleepy', '졸림'],
      ['blink', '깜빡'],
      ['shock', '놀람'],
      ['pout', '삐짐'],
      ['shy', '수줍음'],
      ['signature-a', null, 'signatureA', 0.57],
      ['signature-b', null, 'signatureB', id === 'claude' ? 1.22 : id === 'chatjip' ? 0.92 : 0.65],
    ]) {
      const url = await page.evaluate(
        ([face, motion, age]) => rigStudio.sample(face ? rigStudio.expressions[face] : {}, motion, age),
        [face, motion, age],
      );
      if (file === 'neutral') sheet.push(url);
      await sharp(Buffer.from(url.split(',')[1], 'base64'))
        .webp({ quality: 95 })
        .toFile(dir + '/' + file + '.webp');
    }
    timings[id] = await page.evaluate(async () => {
      const { RigAnimator } = await import('/src/coach/rig/animator.ts');
      const { Portrait } = await import('/src/coach/rig/portrait.ts');
      const actor = new RigAnimator(),
        portrait = new Portrait();
      await portrait.ready;
      try {
        for (let i = 0; i < 2000; i++) portrait.apply(actor.update(i / 90));
        const batches = [];
        for (let b = 0; b < 7; b++) {
          const start = performance.now();
          for (let i = 0; i < 10000; i++) portrait.apply(actor.update((2000 + 10000 * b + i) / 90));
          batches.push((performance.now() - start) / 10000);
        }
        return batches.sort((a, b) => a - b)[3];
      } finally {
        portrait.dispose();
      }
    });
    await page.goto(origin + '/play.html?ui=screen&env=lake&mood=night&demo=ui&coach=' + id);
    await page.waitForFunction(() => window.vrgym?.ui().diagnostics().rig === 'ready');
    await page.evaluate(async () => {
      await Promise.all([vrgym.environment().ready, vrgym.artReady]);
      vrgym.demo().seek(2.42);
      const ui = vrgym.ui(),
        t = vrgym.demo().time;
      ui.actor.reset();
      ui.actor.play('greet', t - 0.56);
      ui.speak('좋아요, 이대로 가요.', 'neutral', t - 0.56, true);
      ui.update(t, 0);
    });
    await page.waitForTimeout(150);
    const verifyGain = () => page.evaluate(() => vrgym.ui().portrait.mesh.material.uniforms.artGain.value);
    const night = await verifyGain();
    assert.equal(night, 0.8, id + ' night');
    const portraitURL = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .filter((url) => url.endsWith('/rig/rig.json')),
    );
    assert.ok(portraitURL.includes(origin + '/assets/coach/' + id + '/rig/rig.json'));
    const shot = await page.locator('#stage').screenshot();
    await sharp(shot)
      .webp({ quality: 93 })
      .toFile(dir + '/game-call.webp');
    await page.evaluate(() => {
      vrgym.scene.userData.mood = 'day';
    });
    await page.waitForFunction(() => vrgym.ui().portrait.mesh.material.uniforms.artGain.value === 1);
    const day = await verifyGain();
    brightness[id] = { night, day };
    assert.equal(day, 1, id + ' day');
    console.log(id, timings[id], errors);
  }
  await page.setViewportSize({ width: 1350, height: 392 });
  await page.setContent(
    '<meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#243638;color:#edf6f1;display:flex;font:600 18px system-ui}figure{width:20%;margin:0;text-align:center;padding:9px 2px 12px}img{width:100%;height:340px;object-fit:contain}figcaption{margin-top:6px}</style>' +
      sheet
        .map((u, i) => '<figure><img src="' + u + '"><figcaption>' + names[i] + '</figcaption></figure>')
        .join(''),
  );
  await sharp(await page.screenshot())
    .webp({ quality: 95 })
    .toFile(output + '/sheet.webp');
  if (process.argv.includes('--example')) {
    await page.setViewportSize({ width: 1120, height: 800 });
    await page.goto(origin + '/packages/rig2d/example/');
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.ready === 'true');
    await sharp(await page.screenshot())
      .webp({ quality: 94 })
      .toFile(output + '/engine-example.webp');
    const loadedThree = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .some((e) => /\/three(?:\.js|\.module|\.core)/.test(new URL(e.name).pathname)),
    );
    assert.equal(loadedThree, false, 'Canvas example must run without Three');
    // A short in-memory calibration tone exercises real media playback and RMS silence.
    const rate = 16000,
      wav = Buffer.alloc(44 + rate * 4);
    wav.write('RIFF');
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24);
    wav.writeUInt32LE(rate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    for (let i = 0; i < rate; i++)
      wav.writeInt16LE(Math.round(10000 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
    await page.setInputFiles('#audioFile', { name: 'calibration.wav', mimeType: 'audio/wav', buffer: wav });
    await page.locator('audio').evaluate((el) => el.play());
    await page.waitForFunction(() => rigStudio.state().pose.mouth === 3);
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 1.15 && rigStudio.state().pose.mouth === 0,
    );
    await page.locator('audio').evaluate((el) => el.pause());
    for (const backend of ['canvas', 'three']) {
      if (backend === 'three') await page.selectOption('#coach', 'three');
      await page.waitForFunction(() => document.querySelector('canvas')?.dataset.ready === 'true');
      await page.check('#useVolume');
      await page.locator('#volume').evaluate((el) => {
        el.value = '0.8';
        el.dispatchEvent(new Event('input'));
      });
      await page.waitForFunction(() => window.rigStudio.state().pose.mouth === 3);
      await page.uncheck('#useVolume');
      await page.getByRole('button', { name: '인사', exact: true }).click();
      await page.waitForFunction(() => window.rigStudio.state().motion === 'greet');
    }
  }
  await writeFile(
    output + '/review.json',
    JSON.stringify({ cpuUpdateAndApplyMedianMs: timings, brightness, errors }, null, 2),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
