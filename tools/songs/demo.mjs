import { chromium } from '@playwright/test';
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:5192',
  out = resolve('tools/shots/songs1');
const id = 'songs1-studio-demo',
  title = 'SONGS1 Studio Demo',
  root = resolve('public/songs'),
  folder = join(root, id);
const scratch = await mkdtemp(join(tmpdir(), 'songs1-'));
await mkdir(out, { recursive: true });
assert(!(await stat(folder).catch(() => null)), 'demo id already exists');
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, deviceScaleFactor: 1 });
const errors = [],
  report = {};
let created = false;
page.on('pageerror', (e) => errors.push(e.message));
const shot = async (name, options = {}) => page.screenshot({ path: join(out, name + '.png'), ...options });
async function inList(n) {
  await page.waitForFunction(
    ({ title, n }) =>
      [...document.querySelectorAll('#library-list li b')].filter((e) => e.textContent === title).length ===
      n,
    { title, n },
    { timeout: 15000 },
  );
}
try {
  await page.goto(base + '/chart-maker.html');
  await page.locator('#library-list li').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await shot('01-import');
  const before = await page.evaluate(() => performance.timeOrigin);
  const start = performance.now();
  await page.locator('.pick').first().setInputFiles('public/songs/bloodstained-bus-ride/audio.mp3');
  await page.locator('#progress-panel').waitFor();
  await shot('02-analysis');
  await page.locator('#workspace').waitFor({ timeout: 45000 });
  report.decodeAnalysisChartsSeconds = +((performance.now() - start) / 1000).toFixed(3);
  report.duration = +(await page.locator('#wave').getAttribute('aria-valuemax'));
  report.detectedBPM = await page.locator('#bpm').inputValue();
  await page.locator('#title').fill(title);
  await page.locator('#artist').fill('VR Gym');
  await page.locator('#environment label').filter({ hasText: '호수' }).click();
  await page.locator('#tab-hard').click();
  await page.locator('#disk:enabled').waitFor();
  const wave = page.locator('#wave'),
    box = await wave.boundingBox();
  await wave.click({ position: { x: (box.width * 23.2) / report.duration, y: 20 } });
  const startTime = Number(await wave.getAttribute('aria-valuenow'));
  await page.locator('.switch').click();
  await page.locator('#play').click();
  await page.waitForTimeout(350);
  assert(Number(await wave.getAttribute('aria-valuenow')) > startTime);
  await page.locator('#play').click();
  await shot('03-editor');
  await page.locator('.monitor').screenshot({ path: join(out, '04-timeline.png') });
  await page.locator('#device').click();
  await inList(1);
  const local = await page.evaluate(async () => {
    const { loadLibrary } = await import('/src/songs/library.ts');
    const s = (await loadLibrary()).find((s) => s.source === 'local');
    return {
      source: s.source,
      difficulties: s.difficulties,
      bytes: (await (await fetch(s.audioUrl)).blob()).size,
      chart: (await (await fetch(s.chartUrl.hard)).json()).difficulty.id,
    };
  });
  report.indexedDB = local;
  const download = page.waitForEvent('download');
  await page.locator('#zip').click();
  const file = await download,
    zip = join(scratch, file.suggestedFilename());
  await file.saveAs(zip);
  const files = unzipSync(await readFile(zip));
  report.exportFiles = Object.keys(files);
  const extracted = join(scratch, id);
  await mkdir(extracted);
  for (const [key, bytes] of Object.entries(files)) {
    assert(key.startsWith(id + '/') && !key.slice(id.length + 1).includes('/') && !key.includes('..'));
    await writeFile(join(extracted, key.slice(id.length + 1)), bytes);
  }
  const saving = page.waitForResponse((r) => r.url().endsWith('/__songs/save'));
  await page.locator('#disk').click();
  const response = await saving;
  assert.equal(response.status(), 201, await response.text());
  assert.equal((await page.request.post(base + '/__songs/save')).status(), 403);
  created = true;
  await inList(2);
  assert.equal(await page.evaluate(() => performance.timeOrigin), before);
  const manifest = async () =>
    (await (await page.request.get(base + '/songs/index.json')).json()).find((x) => x.id === id);
  report.saved = await manifest();
  assert(report.saved.stats.hard);
  await shot('05-export', { fullPage: true });
  await page.getByRole('button', { name: title + ' 기기에서 삭제' }).click();
  await page.locator('#confirm-yes').click();
  await inList(1);
  // Only our fresh demonstration folder is touched. The exported folder is copied back while Vite runs.
  assert.equal(
    await readFile(join(folder, 'song.json'), 'utf8'),
    await readFile(join(extracted, 'song.json'), 'utf8'),
  );
  await rm(folder, { recursive: true });
  created = false;
  await inList(0);
  assert.equal(await manifest(), undefined);
  await cp(extracted, folder, { recursive: true, errorOnExist: true, force: false });
  created = true;
  await inList(1);
  assert(await manifest());
  report.copyDetectedWithoutReload = (await page.evaluate(() => performance.timeOrigin)) === before;
  assert(report.copyDetectedWithoutReload);
  await page.locator('.library').screenshot({ path: join(out, '06-library.png') });
  const game = await browser.newPage();
  await game.goto(base + '/play.html');
  const gameTitle = game.getByText(title, { exact: true }).first();
  await gameTitle.waitFor({ state: 'attached', timeout: 20000 });
  report.gameSelection = await gameTitle.textContent();
  await game.close();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot('07-mobile', { fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.argv.includes('--pack')) {
    const started = Date.now();
    const run = await promisify(execFile)(
      process.platform === 'win32' ? 'cmd.exe' : 'npm',
      process.platform === 'win32' ? ['/d', '/c', 'npm run pack'] : ['run', 'pack'],
      {
        env: { ...process.env, SONGS_OUT_DIR: '.local/dist-songs' },
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8',
      },
    );
    const path = run.stdout.match(/release[\\/][^\r\n|]+\.zip/)?.[0];
    assert(path, run.stdout.slice(-300));
    const key = 'songs/' + id + '/';
    const entries = unzipSync(await readFile(path), {
      filter: (f) =>
        f.name.startsWith(key) || f.name === 'songs/index.json' || f.name === 'chart-maker.html',
    });
    assert(entries['chart-maker.html']);
    assert(JSON.parse(new TextDecoder().decode(entries['songs/index.json'])).some((r) => r.id === id));
    assert(Object.keys(files).every((n) => entries['songs/' + n]));
    report.pack = { path, files: Object.keys(entries), seconds: (Date.now() - started) / 1000 };
    const hosted = await browser.newContext(),
      prefix = '/nested/gym/',
      dist = resolve('.local/dist-songs');
    await hosted.route(base + prefix + '**', async (route) => {
      const resource = decodeURIComponent(new URL(route.request().url()).pathname.slice(prefix.length));
      const file = resolve(dist, resource);
      const rel = relative(dist, file);
      if (rel.startsWith('..') || isAbsolute(rel)) return route.abort();
      if (!(await stat(file).catch(() => null))?.isFile()) return route.fulfill({ status: 404, body: '' });
      await route.fulfill({ path: file });
    });
    const deployed = await hosted.newPage();
    deployed.on('pageerror', (e) => errors.push(e.message));
    await deployed.goto(base + prefix + 'chart-maker.html');
    await deployed.locator('#library-list').getByText(title, { exact: true }).waitFor();
    await deployed.locator('.pick').first().setInputFiles('public/songs/boogie-till-dawn/audio.mp3');
    await deployed.locator('#workspace').waitFor({ timeout: 45000 });
    assert(await deployed.locator('#disk').isDisabled());
    const prodDownload = deployed.waitForEvent('download');
    await deployed.locator('#zip').click();
    assert.equal((await prodDownload).suggestedFilename(), 'audio.zip');
    report.production = { subpath: prefix, worker: true, download: true, serverSaveHidden: true };
    await hosted.close();
  }
  assert.deepEqual(errors, []);
  report.browserErrors = errors;
  await writeFile(join(out, 'demo.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  if (
    created &&
    resolve(folder) === join(root, id) &&
    JSON.parse(await readFile(join(folder, 'song.json'), 'utf8')).title === title
  )
    await rm(folder, { recursive: true });
  if (scratch.startsWith(join(tmpdir(), 'songs1-'))) await rm(scratch, { recursive: true });
}
