// Run with an existing `npm run dev` server, or `--built` to serve dist in a
// nested directory. Uses local Chrome on Windows, Playwright Chromium elsewhere.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname } from 'node:path';

await mkdir('.local/qa', { recursive: true });
let server;
let base = process.env.LAB_URL ?? 'http://localhost:5173/';
if (process.argv.includes('--built')) {
  const root = resolve('dist');
  const prefix = '/nested/gym/';
  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith(prefix)) { res.writeHead(404).end(); return; }
      const path = resolve(root, decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html');
      if (!path.startsWith(root + '\\') && !path.startsWith(root + '/')) { res.writeHead(403).end(); return; }
      const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png' };
      res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
      res.end(await readFile(path));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}${prefix}`;
}
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'chrome' : undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width:1440, height:1000 } });
  const errors = [], failures = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
  page.on('request', request => requests.push(request.url()));
  await page.goto(base);
  await page.getByRole('link', { name:'코치 캐릭터 비교 · 스카이 덱' }).click();
  await page.waitForFunction(() => document.querySelector('#status')?.textContent === '');
  await page.waitForTimeout(300);
  await page.screenshot({ path:'.local/qa/browser-desktop.png' });
  assert.equal(await page.locator('#actions button').count(), 8);
  assert.equal(await page.locator('#expressions button').count(), 12);
  for (const action of ['인사','응원','경고','칭찬','잽 시범','가드 시범','마무리','기본']) {
    await page.getByRole('button', { name:action, exact:true }).click();
    await page.waitForTimeout(180);
    assert.equal(await page.getByRole('button', { name:action, exact:true }).getAttribute('aria-pressed'), 'true');
  }
  await page.getByRole('button', { name:'응원', exact:true }).click();
  await page.waitForTimeout(280);
  await page.screenshot({ path:'.local/qa/browser-reaction.png' });
  for (const expression of ['무표정','활짝','잘난 척','삐침','화남','놀람','눈물','졸림','의심','깨달음','당황','사과']) {
    await page.getByRole('button', { name:expression, exact:true }).click();
    await page.waitForTimeout(80);
  }
  await page.getByLabel('말하는 중', { exact:true }).check();
  await page.getByRole('button', { name:'기본', exact:true }).click();
  // Every full body must load for both independently selectable slots. Other
  // characters use fallback gestures because no pose library is required for them.
  for (const id of ['gemhwang','claude','grok','deepseek','chatjip']) {
    await page.getByLabel('B 치비 캐릭터', { exact:true }).selectOption(id);
    await page.getByLabel('C 원화 캐릭터', { exact:true }).selectOption(id);
    await page.waitForTimeout(180);
  }
  await page.getByLabel('자동 시연', { exact:true }).check();
  const before = await page.locator('#actions [aria-pressed="true"]').getAttribute('data-value');
  await page.waitForFunction(before => document.querySelector('#actions [aria-pressed="true"]')?.getAttribute('data-value') !== before, before, { timeout:10_000 });
  const after = await page.locator('#actions [aria-pressed="true"]').getAttribute('data-value');
  assert.notEqual(before, after, 'Automatic demonstration advances every three seconds');
  await page.getByLabel('자동 시연', { exact:true }).uncheck();
  await page.setViewportSize({ width:390, height:844 });
  await page.getByRole('button', { name:'응원', exact:true }).click();
  await page.waitForTimeout(280);
  await page.screenshot({ path:'.local/qa/browser-mobile.png' });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Mobile has no horizontal overflow');
  assert(await page.locator('#stage').evaluate(el => el.clientHeight > 180), 'Stage remains usable above controls');
  assert.equal(errors.length, 0, `Console/page errors: ${errors.join('\n')}`);
  assert.equal(failures.length, 0, `Failed required requests: ${failures.join('\n')}`);
  assert(requests.some(url => url.endsWith('/chibi/pose/cheer.png')), 'Existing cheer pose was loaded');
  assert(requests.some(url => url.endsWith('/chibi/expr/apology.png')), 'Expression panel texture was loaded');
  console.log(`PASS ${base}: hub, 8 actions, 12 expressions, 5 characters x 2 styles, talking, autoplay, mobile; zero console errors/HTTP failures`);

  // Isolated optional-library case: force a real 404 without touching another
  // agent's files. The browser may log the expected HTTP 404; no JS exception or
  // secondary pose-image request is allowed, and all interactions keep working.
  const fallback = await browser.newPage();
  const fallbackErrors = [], fallbackRequests = [];
  fallback.on('pageerror', error => fallbackErrors.push(error.message));
  fallback.on('request', request => fallbackRequests.push(request.url()));
  await fallback.route('**/chibi/pose/manifest.json', route => route.fulfill({ status:404, body:'' }));
  await fallback.goto(new URL('lab/coach-sample.html', base).href);
  await fallback.waitForFunction(() => document.querySelector('#status')?.textContent === '');
  await fallback.getByRole('button', { name:'응원', exact:true }).click();
  await fallback.waitForTimeout(260);
  await fallback.screenshot({ path:'.local/qa/browser-no-poses.png' });
  assert.equal(fallbackErrors.length,0);
  assert(!fallbackRequests.some(url => /\/chibi\/pose\/[^/]+\.png$/.test(url)));
  console.log('PASS optional pose manifest 404: fallback gesture, no exception or pose image request');
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
