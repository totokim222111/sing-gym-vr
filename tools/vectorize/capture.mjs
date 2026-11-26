import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.VECTOR_LAB_URL ?? 'http://127.0.0.1:5188/vector-lab.html';
const output = 'tools/shots/vector1';
const writeCaptures = !process.argv.includes('--check-only');
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'chrome' : undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const viewport = { width: 1680, height: 744 };
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  await page.goto(base);
  const state = () => page.evaluate(() => window.vectorLabState());
  const waitFor = minimum => page.waitForFunction(min =>
    window.vectorLabState?.().ready && Object.keys(window.vectorLabState().slots).length === min, minimum);
  const flush = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const slider = (id, value) => page.locator(id).evaluate((element, next) => {
    element.value = String(next);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const capture = async name => {
    const metrics = await state();
    if (writeCaptures) await page.screenshot({ path: `${output}/${name}.png` });
    return { screenshot: `${name}.png`, ...metrics };
  };
  if (writeCaptures) await mkdir(output, { recursive: true });
  await waitFor(4);
  await page.waitForFunction(() => window.vectorLabState().blink, null, { timeout: 9000 });
  const blink = await state();
  assert.equal(blink.slots.layers.calls, 1);
  await page.locator('#animate').uncheck();
  await page.locator('#outline').uncheck();
  await flush();
  assert.equal((await state()).slots.flat.calls, 1);
  await page.locator('#outline').check();
  const coaches = [];
  for (const pose of (writeCaptures ? ['front', 'demoGuard', 'cheer'] : ['front', 'demoGuard'])) {
    await page.locator('#pose').selectOption(pose);
    await waitFor(4);
    for (const distance of (writeCaptures ? ['0.8', '2.5'] : ['0.8'])) {
      await page.locator('#distance').selectOption(distance);
      for (const angle of (writeCaptures ? [0, 20, 40] : [40])) {
        await slider('#angle', angle);
        await flush();
        const result = await capture(`${pose}-${distance.replace('.', '_')}m-${String(angle).padStart(2, '0')}deg`);
        assert.ok(Object.values(result.slots).every(slot => slot.calls === 1 && slot.triangles > 0));
        assert.ok(result.slots.flat.triangles <= 8000);
        coaches.push(result);
      }
    }
  }
  await page.locator('#mode').selectOption('pillow');
  await waitFor(1);
  assert.deepEqual(Object.keys((await state()).slots), ['pillow']);
  await page.locator('[data-scene=lake]').click();
  await waitFor(2);
  const lakeViewHeight = await page.locator('.view').first().evaluate(el => el.clientHeight);
  const lake = [];
  for (const [location, shift] of [['center', 0], ['right', .45]]) {
    await slider('#shift', shift);
    await flush();
    const result = await capture(`lake-${location}`);
    assert.equal(result.slots.vector.calls, 4);
    assert.equal(result.slots.webp.calls, 4);
    lake.push(result);
  }
  await page.locator('[data-scene=coach]').click();
  await page.locator('#mode').selectOption('all');
  await waitFor(4);
  const samples = (await state()).msaa;
  assert.ok(samples >= 2, `Expected multisampling, saw ${samples}`);
  const coachViewHeight = await page.locator('.view').first().evaluate(el => el.clientHeight);
  await page.setViewportSize({ width: 390, height: 844 });
  await flush();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  const report = { viewport, coachViewHeight, lakeViewHeight, samples, renderer: 'Chrome / ANGLE SwiftShader', coaches, lake, errors };
  if (writeCaptures) await writeFile(`${output}/capture-report.json`, JSON.stringify(report, null, 2) + '\n');
  console.log(`PASS: ${coaches.length} coach views, ${lake.length} lake views, blink, outline, mode, mobile, MSAA ${samples}x, zero browser errors`);
} finally {
  await browser.close();
}
