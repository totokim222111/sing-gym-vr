import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { songFolders } from './plugin.ts';

const shots = resolve('tools/shots/chart2');
const url = 'http://127.0.0.1:5219/chart-maker.html';
const audio = { name: 'Bloodstained Bus Ride.mp3', mimeType: 'audio/mpeg',
  buffer: await readFile('public/songs/bloodstained-bus-ride/audio.mp3') };
const errors = [];
let server, browser;
await mkdir(shots, { recursive: true });

function monitorErrors(page) {
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
}

const workspace = (page) => page.waitForFunction(() =>
  !document.querySelector('#workspace').hidden && !document.querySelector('#zip').disabled);
const drawing = (page) => page.locator('#timeline').evaluate((canvas) => canvas.toDataURL());

async function comparePresets(context, previews) {
  const page = await context.newPage({});
  try {
    await page.setViewportSize({ width: 1612, height: 1550 });
    await page.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8"><title>프리셋 비교</title><style>
      body{background:#0b1322;color:#f1f6ff;margin:20px;font:15px "Malgun Gothic",sans-serif}
      main{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:10px}figure{min-width:0;margin:0}
      figcaption{font-size:18px;font-weight:700;margin:0 0 8px}img{display:block;width:100%;height:auto}</style>
      <main>${previews.map(([name, capture]) => `<figure><figcaption>${name}</figcaption>
      <img alt="${name} 프리셋 타임라인" src="data:image/png;base64,${capture.toString('base64')}"></figure>`).join('')}</main>`);
    await page.locator('main').screenshot({ path: `${shots}/preset-comparison.png` });
  } finally { await page.close(); }
}

async function verifyLayout(page) {
  const violations = await page.evaluate(() => {
    const failures = [];
    const width = window.innerWidth;
    if (document.documentElement.scrollWidth > width) failures.push('page overflow');
    for (const node of document.querySelectorAll('.monitor, .mix, .preset-row, .tuning fieldset, .tuning-fields label, .meter span, .zoom button, .scenes label')) {
      const rect = node.getBoundingClientRect();
      if (!rect.width) continue;
      if (rect.left < 0 || rect.right > width + 1 || node.scrollWidth > node.clientWidth + 2)
        failures.push(node.className || node.textContent);
    }
    const timeline = document.querySelector('#timeline');
    if (timeline.clientWidth !== document.querySelector('#scroll').clientWidth) failures.push('canvas width');
    return failures;
  });
  assert.deepEqual(violations, []);
}

async function seek(page, time) {
  await page.locator('#wave').evaluate((canvas, time) => {
    // Use keyboard playhead controls when composing repeatable comparisons.
    const count = Math.round(time);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    for (let i = 0; i < count; i++) canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  }, time);
  await page.waitForFunction((second) => Number(document.querySelector('#wave').getAttribute('aria-valuenow')) === second, time);
}

try {
  server = await createServer({ configFile: false, base: './', cacheDir: resolve('.local/chart2-vite'),
    logLevel: 'error', plugins: [songFolders()],
    server: { host: '127.0.0.1', port: 5219, strictPort: true, watch: { ignored: ['**/.local/**', '**/release/**'] } },
    optimizeDeps: { entries: ['chart-maker.html'], include: ['fft.js', 'fflate'] } });
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const widths = [
    ['desktop', { viewport: { width: 1440, height: 1000 } }],
    ['quest', { viewport: { width: 1024, height: 768 }, hasTouch: true }],
    ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ];
  for (const [name, options] of widths) {
    const context = await browser.newContext(options);
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      monitorErrors(page);
      if (name === 'quest') await page.addInitScript(() => Object.defineProperty(navigator, 'xr', {
        value: { isSessionSupported: async (mode) => mode === 'immersive-vr' },
      }));
      await page.goto(url);
      await page.locator('#library-list li').first().waitFor();
      await page.locator('#drop input[type=file]').setInputFiles(audio);
      await workspace(page);
      await page.evaluate(() => document.fonts.ready);
      await seek(page, 24);
      await verifyLayout(page);
      await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

      await page.locator('.tuning summary').click();
      await verifyLayout(page);
      if (name === 'desktop') {
        await page.locator('.mix').screenshot({ path: `${shots}/details.png` });
        await page.locator('.tuning summary').click();
        await page.locator('#tab-hard').click();
        assert.equal(await page.locator('#hpm-hard').inputValue(), '148.5');
        await page.locator('.zoom [data-bars="16"]').click();
        await seek(page, 39);
        const previews = new Set();
        const captures = [];
        for (const [preset, label] of [['balanced', '기본'], ['lower-body', '하체 강조'], ['upper-body', '상체 집중'], ['endurance', '지구력']]) {
          await page.locator('#preset').selectOption(preset);
          await workspace(page);
          previews.add(await drawing(page));
          const capture = await page.locator('.monitor').screenshot({ path: `${shots}/preset-${preset}.png` });
          captures.push([label, capture]);
        }
        assert.equal(previews.size, 4);
        await comparePresets(context, captures);

        const before = await drawing(page);
        const values = await page.locator('.mix input, #preset').evaluateAll((inputs) => inputs.map((input) => input.value));
        await page.locator('#reroll').click();
        await workspace(page);
        assert.notEqual(await drawing(page), before);
        assert.deepEqual(await page.locator('.mix input, #preset').evaluateAll((inputs) => inputs.map((input) => input.value)), values);

        await page.locator('.tuning summary').click();
        assert.equal(await page.locator('#tune-repeats').inputValue(), '3');
        const pacing = await page.locator('#intensity-curve').evaluate((canvas) => canvas.toDataURL());
        await page.locator('#tune-midRest').fill('20');
        await workspace(page);
        assert.notEqual(await page.locator('#intensity-curve').evaluate((canvas) => canvas.toDataURL()), pacing);

        await page.locator('#body').focus();
        await page.keyboard.press('Home');
        await workspace(page);
        assert.equal(await page.locator('#moves').textContent(), '0.0');
        await page.locator('#play').click();
        await page.waitForFunction(() => document.querySelector('#play').textContent.includes('일시정지'));
        await page.locator('#play').click();
      }
    } finally { await context.close(); }
  }
  assert.deepEqual(errors, []);
  console.log('Studio checks passed at 1440, 1024 and 390 px, with zero console errors.');
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}
