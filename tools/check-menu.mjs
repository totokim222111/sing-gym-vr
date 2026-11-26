import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin = process.env.MENU_LAB_URL ?? 'http://127.0.0.1:5186';
const out = 'tools/shots/menu';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 1800, height: 1125 } });
const errors = [], failed = [], captures = [];
const report = { device: 'Chrome / ANGLE SwiftShader · 1800×1125', captures, errors, failed };
await context.addInitScript(() => {
  window.__menuPreview = undefined;
  window.Audio = class extends Audio {
    constructor(...args) { super(...args); window.__menuPreview = this; }
  };
});
const page = await context.newPage();
function watch(tab) {
  tab.on('pageerror', error => errors.push(error.stack));
  tab.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  tab.on('response', response => { if (response.status() >= 400) failed.push([response.status(), response.url()]); });
}
watch(page);
const view = async (tab, value) => tab.waitForFunction(value => window.menuLab?.menu.view === value, value);
function settled(tab, panel = 'center') {
  return tab.waitForFunction(panel => {
    const menu = window.menuLab.menu;
    const board = menu.root.getObjectByName('menu:' + panel + '-panel').parent;
    return menu.age >= .25 && Math.abs(board.position.y - 1.55) < .002;
  }, panel);
}
async function loaded(tab, search = '') {
  await tab.goto(origin + '/menu-lab.html' + search);
  await tab.waitForFunction(() => window.menuLab);
  await tab.evaluate(() => document.documentElement.classList.add('capture'));
}
async function point(panel, x, y) {
  const projected = await page.evaluate(([panel, x, y]) => window.menuLab.point(panel + '-panel', x, y), [panel, x, y]);
  return [projected.x, projected.y];
}
async function click(panel, x, y) {
  await settled(page, panel);
  const where = await point(panel, x, y);
  await page.mouse.move(...where);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await page.mouse.click(...where);
}
async function screenshot(name, mode = 'wide', hover) {
  await page.evaluate(mode => window.menuLab.cameraMode(mode), mode);
  if (hover) {
    await settled(page, hover[0]);
    await page.mouse.move(...await point(...hover));
  }
  else await page.mouse.move(30, 20);
  await page.waitForTimeout(340);
  const stats = await page.evaluate(() => window.menuLab.measure());
  await page.screenshot({ path: `${out}/${name}.png` });
  assert(stats.calls <= 20 && stats.triangles <= 10000 && stats.textureBytes <= 32_000_000, JSON.stringify(stats));
  captures.push({ name, stats });
}

try {
  await loaded(page);
  assert.equal(await page.evaluate(() => window.menuLab.songs.length), 4);
  await page.waitForFunction(() => window.menuLab.menu.punchTargets()[0]?.id === 'start');
  assert.equal(await page.evaluate(() => window.menuLab.menu.root.getObjectByName('menu:punch-labels-sprites').geometry.drawRange.count), 6);
  await screenshot('01-select-hover', 'wide', ['left', 200, 199]);
  await page.waitForFunction(() => window.__menuPreview?.volume > .53 && !window.__menuPreview.paused);
  report.preview = await page.evaluate(async () => {
    const media = window.__menuPreview;
    const { previewStart } = await import('/src/menu/preview.ts');
    const data = await fetch('songs/bittersweet-echoes/analysis.json').then(response => response.json());
    const start = previewStart(media.duration, data.sections);
    const volume = media.volume;
    const firstTime = media.currentTime;
    media.currentTime = start + 14.05;
    return { start, firstTime, volume, preload: media.preload, src: new URL(media.src).pathname };
  });
  assert(report.preview.firstTime >= report.preview.start && report.preview.firstTime < report.preview.start + 14);
  assert.equal(report.preview.preload, 'none');
  assert.match(report.preview.src, /bittersweet-echoes\/audio\.mp3$/);
  await page.waitForFunction(start => !window.__menuPreview.seeking && window.__menuPreview.currentTime >= start &&
    window.__menuPreview.currentTime < start + 3, report.preview.start);
  report.preview.loop = true;
  await page.keyboard.press('KeyR');
  await view(page, 'results');
  assert.equal(await page.evaluate(() => window.__menuPreview.paused && !window.__menuPreview.hasAttribute('src')), true);
  await page.waitForFunction(() => window.menuLab.menu.age >= 1.2);
  await screenshot('04-results-s');
  assert.equal(await page.evaluate(() => window.menuLab.menu.root.getObjectByName('menu:punch-labels-sprites').geometry.drawRange.count), 12);
  assert.equal(await page.evaluate(() => window.menuLab.records.runs(1)[0].rank), 'S');
  await page.keyboard.press('Digit1');
  await view(page, 'select');
  await screenshot('02-select-record');
  await click('left', 205, 200);
  await page.waitForFunction(() => window.menuLab.menu.selected.songId === 'bloodstained-bus-ride');
  await screenshot('02b-select-new');
  await click('center', 104, 477);
  await view(page, 'settings');
  await screenshot('03-settings');
  await click('center', 708, 354);
  await page.waitForFunction(() => window.menuLab.settings.offsetMs === 10);
  await page.keyboard.press('Digit2');
  await page.waitForFunction(() => window.menuLab.reportEvents.at(-1)?.event === '연습');
  await page.keyboard.press('Escape');
  await view(page, 'select');
  await page.waitForFunction(() => window.menuLab.menu.punchTargets()[0]?.id === 'start');
  await click('center', 100, 199);
  await page.waitForFunction(() => window.menuLab.menu.selected.difficulty === 'easy');
  await click('center', 430, 199);
  assert.equal(await page.evaluate(() => window.menuLab.menu.selected.difficulty), 'easy');
  await page.waitForFunction(() => window.menuLab.menu.punchTargets()[0]?.id === 'start');
  await page.keyboard.press('Digit2');
  await view(page, null);
  report.hidden = await page.evaluate(() => window.menuLab.measure());
  assert.equal(report.hidden.calls, 0);
  await page.keyboard.press('Escape');
  await view(page, 'pause');
  await screenshot('06-pause');
  await click('pause', 204, 93);
  await view(page, null);
  assert.equal(await page.evaluate(() => window.menuLab.reportEvents.at(-1)?.event), '계속');
  await page.keyboard.press('KeyR');
  await view(page, 'results');
  await page.waitForFunction(() => window.menuLab.menu.age >= 1.2);
  await screenshot('05-results-c');
  await screenshot('07c-results-deep-mip', 'mip');
  await page.evaluate(() => window.menuLab.cameraMode('wide'));
  const recentRun = await page.evaluate(() => window.menuLab.records.runs(1)[0]);
  assert.equal(recentRun.rank, 'C');
  assert(recentRun.accuracy >= 50 && recentRun.accuracy < 65);
  await click('center', 330, 475);
  await view(page, null);
  assert.deepEqual(await page.evaluate(() => window.menuLab.reportEvents.at(-1)), {
    event: '다음 곡', value: { songId: 'boogie-till-dawn', difficulty: 'easy' },
  });
  await page.evaluate(() => window.menuLab.setView('select'));
  await view(page, 'select');
  await screenshot('07-close-2x', 'close');
  await screenshot('07b-deep-mip', 'mip');
  await screenshot('08-quest-eye-90deg', 'eye');

  for (const name of ['select', 'settings', 'results', 'pause']) {
    const query = '?view=' + name + (name === 'results' ? '&rank=C' : '');
    await loaded(page, query);
    await view(page, name);
  }
  const xr = await context.newPage();
  watch(xr);
  await loaded(xr, '?emulate=quest');
  await xr.evaluate(() => {
    window.menuQuest.stereoEnabled = true;
    document.documentElement.classList.remove('capture');
  });
  await xr.getByRole('button', { name: 'VR 시작' }).click();
  await xr.waitForFunction(() => window.menuLab.renderer.xr.isPresenting &&
    window.menuLab.renderer.xr.getCamera().cameras.length === 2);
  const aimXR = (hand, panel, x, y) => xr.evaluate(
    ([hand, panel, x, y]) => window.menuLab.aimXR(hand, panel + '-panel', x, y), [hand, panel, x, y]);
  async function button(hand, name) {
    await xr.evaluate(([hand, name]) => window.menuQuest.controllers[hand].updateButtonValue(name, 1), [hand, name]);
    await xr.waitForTimeout(280);
    await xr.evaluate(([hand, name]) => window.menuQuest.controllers[hand].updateButtonValue(name, 0), [hand, name]);
  }
  await settled(xr);
  await aimXR('left', 'left', 210, 195);
  await aimXR('right', 'center', 105, 477);
  await xr.waitForTimeout(500);
  report.xrSelect = await xr.evaluate(() => window.menuLab.measureStereo());
  await button('right', 'trigger');
  await view(xr, 'settings');
  await button('right', 'b-button');
  await view(xr, 'select');
  await settled(xr);
  await aimXR('left', 'left', 210, 195);
  await xr.waitForTimeout(160);
  await button('left', 'trigger');
  await xr.waitForFunction(() => window.menuLab.menu.selected.songId === 'bloodstained-bus-ride');
  await xr.evaluate(() => window.menuLab.setView('results'));
  await view(xr, 'results');
  await settled(xr);
  await aimXR('left', 'center', 150, 475);
  await aimXR('right', 'center', 605, 468);
  await xr.waitForTimeout(1400);
  report.xrResults = await xr.evaluate(() => window.menuLab.measureStereo());
  for (const stats of [report.xrSelect, report.xrResults]) assert(stats.calls <= 20 && stats.triangles <= 10000, JSON.stringify(stats));
  await button('right', 'trigger');
  await view(xr, null);
  await xr.evaluate(() => window.menuLab.renderer.xr.getSession().end());
  assert.deepEqual(errors, [], errors.join('\n'));
  assert.deepEqual(failed, []);
} catch (error) {
  report.error = String(error);
  report.desktopState = await page.evaluate(() => ({ view: window.menuLab?.menu.view, selected: window.menuLab?.menu.selected, events: window.menuLab?.reportEvents }));
  throw error;
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
