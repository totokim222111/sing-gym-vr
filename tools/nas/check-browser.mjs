import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from '@playwright/test';

const root = await mkdtemp(join(tmpdir(), 'gym-nas-qa-')),
  base = 'http://127.0.0.1:5237';
const output = 'tools/shots/nas1';
await mkdir(output, { recursive: true });
const server = spawn(process.execPath, ['server/server.mjs'], {
  env: {
    ...process.env,
    NAS_ROOT: root,
    NAS_DIST: resolve('.local/dist-nas'),
    PORT: '5237',
    HOST: '127.0.0.1',
  },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
});
const closed = once(server, 'exit');
let browser;
try {
  await Promise.race([
    once(server.stdout, 'data'),
    closed.then(() => {
      throw Error('검증용 서버가 시작되지 않았어요.');
    }),
  ]);
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(),
    errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text() + ' ' + msg.location().url);
  });
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(45000);
  const shot = async (name) => {
    await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
    console.log(name);
  };
  const click = (id) => page.locator('#' + id).click();
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 65000 });
  const sign = async () => {
    await page.locator('input[name=password]').fill('local-qa-only-2026');
    await page.locator('form button').click();
    await page.locator('#inbox-pane').waitFor();
  };
  await page.goto(base + '/note');
  await shot('01-password-setup');
  await sign();
  await click('logout');
  await page.getByRole('heading', { name: '로그인', exact: true }).waitFor();
  await shot('02-login');
  await sign();
  const names = ['00 Night Drive', '01 Morning Pulse'];
  const files = await Promise.all(
    ['bittersweet-echoes', 'boulevard-fever'].map(async (id, i) => ({
      name: names[i] + '.mp3',
      mimeType: 'audio/mpeg',
      buffer: await readFile('public/songs/' + id + '/audio.mp3'),
    })),
  );
  await page.locator('.pick-upload').setInputFiles(files);
  await wait(() => document.querySelectorAll('#inbox-rows input').length === 2);
  await page.locator('#pick-all').check();
  await shot('03-inbox-selected');
  await click('make-batch');
  await page.locator('#progress-panel').waitFor();
  await wait(
    () =>
      document.querySelector('progress').value > 10 && document.querySelector('progress').value < 100,
  );
  await shot('04-batch-progress');
  await page.locator('#songs-pane').waitFor({ timeout: 120000 });
  assert.match(await page.locator('#file-status').innerText(), /2곡을 초안/);
  const song = page.locator('#nas-songs article').filter({ hasText: names[0] });
  await shot('05-song-library');
  await song.getByRole('button', { name: '편집' }).click();
  await page.locator('#workspace').waitFor();
  await page.locator('#bar-snap').uncheck();
  await page.locator('#range-unit').selectOption('sec');
  await page.locator('#range-start').fill('0:01');
  await page.locator('#range-length').fill('6');

  await page.evaluate(() => document.querySelector('.console').scrollIntoView({ block: 'start' }));
  await shot('06-range-before');
  await click('make-range');
  assert.equal(
    await page.locator('#range-history li').count(),
    1,
    await page.locator('#range-status').innerText(),
  );
  await page.evaluate(() => document.querySelector('.console').scrollIntoView({ block: 'start' }));
  await shot('07-range-after');
  await page.locator('#range-start').fill('1:58');
  await page.locator('#range-length').fill('14');
  await page.locator('#focus-choices label').filter({ hasText: '잽' }).click();
  await page.locator('#focus-choices label').filter({ hasText: '스트레이트' }).click();
  await page.locator('#focus-choices label').filter({ hasText: '훅' }).click();
  await page.locator('#focus-choices label').filter({ hasText: '어퍼컷' }).click();
  await page.locator('#range-levels').selectOption({ label: '모든 난이도' });
  await click('make-range');
  assert.equal(
    await page.locator('#range-history li').count(),
    2,
    await page.locator('#range-status').innerText(),
  );
  await click('undo-range');
  assert.equal(await page.locator('#range-history li').count(), 1);
  await click('redo-range');
  await page.locator('#range-history li').first().getByRole('button', { name: '되돌리기' }).click();
  assert.equal(await page.locator('#range-history li').count(), 1);
  await click('undo-range');
  assert.equal(await page.locator('#range-history li').count(), 2);
  await click('range-loop');
  await wait(() => document.querySelector('#range-loop').getAttribute('aria-pressed') === 'true');
  await click('range-loop');
  await page.locator('#workspace').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('.console').scrollIntoView({ block: 'start' }));
  await shot('08-editor');
  await click('publish-edit');
  await wait(() => document.getElementById('status').textContent.includes('게임에 추가했어요'));
  await click('songs-tab');
  await song.getByRole('button', { name: '편집' }).click();
  await page.locator('#workspace').waitFor();
  assert.equal(await page.locator('#range-history li').count(), 2);
  const game = await ctx.newPage(),
    requests = [];
  game.on('request', (r) => requests.push(r.url()));
  game.on('pageerror', (e) => errors.push(e.stack));
  game.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text() + ' ' + m.location().url);
  });
  await game.addInitScript(() => {
    localStorage.setItem('vrgym.flow.opening', '1');
    localStorage.setItem('vrgym.flow.setup', '1');
    localStorage.setItem('vrgym.profile', JSON.stringify({ voiceEnabled: false, venue: 'lake' }));
  });
  async function enter() {
    await game.goto(base + '/');
    await game.locator('#launch').waitFor({ timeout: 60000 });
    await game.locator('#launch').click();
    await game.waitForFunction(() => document.body.dataset.flow === 'lobby', null, { timeout: 60000 });
    await game.waitForTimeout(1800);
  }
  async function start() {
    await game.keyboard.press('1');
    await game.waitForFunction(
      () => ['songIntro', 'countdown', 'playing'].includes(document.body.dataset.flow),
      null,
      { timeout: 20000 },
    );
    await game.waitForFunction(() => document.body.dataset.flow === 'playing', null, { timeout: 65000 });
  }
  await enter();
  assert.equal(await game.locator('input[name=song][value="00-night-drive"]').count(), 1);
  await game.screenshot({ path: join(output, '09-game-lobby.png') });
  await start();
  assert(requests.some((url) => url.includes('/00-night-drive/audio.mp3')));
  await click('songs-tab');
  await song.getByRole('button', { name: '게임에서 내리기' }).click();
  await song.getByRole('button', { name: '게임에 공개' }).waitFor();
  await enter();
  assert.equal(await game.locator('input[name=song][value="00-night-drive"]').count(), 0);
  await start();
  const pages = (await readdir('.local/dist-public', { recursive: true })).filter((f) =>
    f.endsWith('.html'),
  );
  const chunks = (await readdir('.local/dist-public/assets')).filter((f) =>
    /chartmaker.*\.js$/i.test(f),
  );
  assert.deepEqual(pages, ['index.html']);
  assert.deepEqual(chunks, []);
  await page.setContent(
    '<html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:100px;background:#101a29;color:#e4effb;font:24px system-ui}h1{font-size:40px}code{display:block;padding:24px;background:#1c2e43;width:700px}p{color:#bacee1}</style><h1>공개판 빌드 검사</h1><p>.local/dist-public · HTML ' +
      pages.length +
      '개</p><code>' +
      pages.join('<br>') +
      '</code><p>채보 스튜디오 JavaScript 청크 ' +
      chunks.length +
      '개</p></html>',
  );
  await shot('10-public-pages');
  assert.deepEqual(errors, []);
  console.log('브라우저 검증 통과 · 콘솔 오류 0');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  await closed;
  await rm(root, { recursive: true, force: true });
}
