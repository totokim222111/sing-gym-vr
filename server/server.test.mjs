import { beforeAll, afterAll, it, expect } from 'vitest';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from './server.mjs';
import { checked, component } from './files.mjs';
import { fixtureCharts } from '../src/chartgen/testCharts.ts';
import { noteStats } from '../src/songs/format.ts';

let root, dist, server, url, cookie, original;
const call = (path, method = 'GET', body, withSession = true, extra = {}) =>
  fetch(url + path, {
    method,
    headers: {
      'X-Note': '1',
      'Content-Type': 'application/json',
      ...(withSession && cookie ? { Cookie: cookie } : {}),
      ...extra,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'gym-store-'));
  dist = join(root, 'site');
  const { id, meta, charts } = fixtureCharts()[0];
  const folder = join(dist, 'songs', id);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'song.json'), JSON.stringify(meta));
  await writeFile(join(folder, 'chart.normal.json'), JSON.stringify(charts.normal));
  // The server treats the bytes as an opaque asset for hash, upload and range checks.
  await writeFile(join(folder, 'audio.mp3'), Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00synthetic fixture'));
  original = [{ ...meta, id, audio: id + '/audio.mp3', charts: { normal: id + '/chart.normal.json' },
    stats: { normal: noteStats(charts.normal) } }];
  await writeFile(join(dist, 'songs', 'index.json'), JSON.stringify(original));
  await mkdir(join(dist, 'hiit'));
  await writeFile(join(dist, 'hiit', 'index.html'), '<title>HIIT</title>');
  server = await createServer({
    root, dist, start: Date.now() - 3600000,
    codex: { autoInstall: false, request: async () => ({ ok: false }) },
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  url = 'http://127.0.0.1:' + server.address().port;
}, 40000);
afterAll(async () => {
  if (server?.listening) await new Promise((ok) => server.close(ok));
  await server?.codexClosed;
  await rm(root, { recursive: true, force: true });
});
it('기본 목록 호환, 비공개 API와 폴더 경계', async () => {
  expect(await (await call('/songs/index.json')).json()).toEqual(original);
  expect((await call('/api/note/inbox')).status).toBe(401);
  expect((await call('/chart-maker.html')).status).toBe(404);
  // The HIIT trial is a plain page next to the game: no sign-in, with or without a trailing slash.
  for (const path of ['/hiit', '/hiit/']) expect(await (await call(path)).text()).toContain('HIIT');
  await expect(checked(root, '..')).rejects.toMatchObject({ status: 403 });
  expect(() => component('..')).toThrow();
  expect(() => component('a/b')).toThrow();
  const ext = { 'X-Real-IP': '203.0.113.8' };
  expect((await call('/api/note/setup', 'POST', { password: 'test-note-123' }, false, ext)).status).toBe(
    403,
  );
  expect(await (await call('/note', 'GET', undefined, false, ext)).text()).toContain(
    '집에서 연결해 주세요',
  );
});
it('비밀번호 설정, 쿠키, 로그아웃, 시도 제한과 변경', async () => {
  const post = (op, value, ip) =>
    call('/api/note/' + op, 'POST', value, true, ip ? { 'X-Real-IP': ip } : {});
  let r = await post('setup', { password: 'test-note-123' });
  expect(r.status).toBe(200);
  expect(r.headers.get('set-cookie')).toMatch(/Secure; HttpOnly; SameSite=Strict/);
  cookie = r.headers.get('set-cookie').split(';')[0];
  await post('logout', {});
  expect((await call('/api/note/session')).status).toBe(401);
  for (let i = 0; i < 5; i++)
    expect((await post('login', { password: 'wrong' }, '192.168.0.2')).status).toBe(401);
  expect((await post('login', { password: 'test-note-123' }, '192.168.0.2')).status).toBe(429);
  r = await post('login', { password: 'test-note-123' });
  cookie = r.headers.get('set-cookie').split(';')[0];
  r = await post('password', { current: 'test-note-123', password: 'changed-note-456' });
  expect((await call('/api/note/session')).status).toBe(401);
  cookie = r.headers.get('set-cookie').split(';')[0];
  expect(await readFile(join(root, 'data/note-auth.json'), 'utf8')).not.toContain('changed-note');
});
it('업로드 키의 발급, 교체, 해지와 수신 범위', async () => {
  const manage = '/api/note/upload-key';
  const remote = (path, key, method = 'GET', body, ip = '192.168.0.30', withSession = false) =>
    call('/api/upload/' + path, method, body, withSession, { Authorization: `Bearer ${key}`, 'X-Real-IP': ip });
  const noKey = { exists: false, createdAt: null, lastUsedAt: null };
  expect(await (await call(manage)).json()).toEqual(noKey);
  expect((await call(manage, 'POST', undefined, false)).status).toBe(401);
  expect((await fetch(url + manage, { headers: { Cookie: cookie } })).status).toBe(403);
  const response = await call(manage, 'POST');
  expect(response.status).toBe(201);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const { key, ...info } = await response.json();
  expect(key).toMatch(/^vgu_[A-Za-z0-9_-]{43}$/);
  expect(info).toEqual({ exists: true, createdAt: expect.any(String), lastUsedAt: null });
  expect(await (await call(manage)).json()).toEqual(info);
  const keyFile = join(root, 'data', 'upload-key.json');
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  expect(JSON.parse(await readFile(keyFile, 'utf8'))).toEqual({
    createdAt: info.createdAt, lastUsedAt: null, sha256: hash(key),
  });
  if (process.platform !== 'win32') expect((await stat(keyFile)).mode & 0o777).toBe(0o600);
  expect((await call('/data/upload-key.json')).status).toBe(404);
  const staticRoot = await createServer({ root, dist: root, codex: { autoInstall: false } });
  try {
    await new Promise((ok) => staticRoot.listen(0, '127.0.0.1', ok));
    expect((await fetch(`http://127.0.0.1:${staticRoot.address().port}/data/upload-key.json`)).status).toBe(404);
  } finally {
    await new Promise((ok) => staticRoot.close(ok));
    await staticRoot.codexClosed;
  }

  expect((await remote('check', 'wrong')).status).toBe(401);
  expect((await call('/api/upload/check')).status).toBe(401);
  const list = await remote('check', key);
  expect(list.headers.get('access-control-allow-origin')).toBeNull();
  expect(list.headers.get('set-cookie')).toBeNull();
  const songs = (await list.json()).songs;
  const fixture = original[0], dir = join(dist, 'songs', fixture.id) + '/';
  const originalBytes = await readFile(dir + 'audio.mp3');
  expect(songs.find((song) => song.id === fixture.id)).toEqual({
    id: fixture.id, title: fixture.title, size: originalBytes.length, sha256: hash(originalBytes),
  });
  expect(await (await call(manage)).json()).toEqual({ ...info, lastUsedAt: expect.any(String) });

  const bearer = { Authorization: 'Bearer ' + key };
  for (const [path, method] of [
    ['session', 'GET'], ['upload-key', 'GET'], ['upload-key', 'POST'], ['upload-key', 'DELETE'],
    ['songs', 'GET'], ['songs/' + fixture.id + '/audio.mp3', 'GET'], ['songs/' + fixture.id, 'PUT'],
    ['songs/' + fixture.id, 'PATCH'], ['songs/' + fixture.id, 'DELETE'], ['inbox', 'GET'],
    ['inbox/test.mp3', 'PUT'], ['ai/status', 'GET'],
  ]) expect((await call('/api/note/' + path, method, undefined, false, bearer)).status).toBe(401);
  for (const [path, method] of [['songs', 'GET'], ['songs/foo', 'PATCH'], ['audio/foo.mp3', 'GET'], ['audio/foo.mp3', 'DELETE']])
    expect((await remote(path, key, method)).status).toBe(404);

  const id = 'upload-draft', source = 'send-테스트.mp3';
  const meta = JSON.parse(await readFile(dir + 'song.json', 'utf8'));
  const chart = JSON.parse(await readFile(dir + 'chart.normal.json', 'utf8'));
  const input = { meta, source, charts: { normal: { ...chart, songId: id } }, analysis: { source: 'stems' }, published: true, revision: 0 };
  const putSong = (value) => remote('songs/' + id, key, 'PUT', value);
  expect((await putSong(input)).status).toBe(404);
  const upload = (name, bytes) => fetch(url + '/api/upload/audio/' + encodeURIComponent(name), {
    method: 'PUT', headers: bearer, body: bytes,
  });
  expect((await upload('bad.exe', originalBytes)).status).toBe(400);
  expect((await upload(source, originalBytes)).status).toBe(201);
  expect((await upload(source, originalBytes)).status).toBe(409);
  expect((await putSong({ ...input, charts: {} })).status).toBe(400);
  expect((await Promise.all([putSong(input), putSong(input)])).map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await putSong({ ...input, revision: 1 })).status).toBe(409);
  const draftPath = '/api/note/songs/' + id;
  expect((await (await call(draftPath + '/song.json')).json()).published).toBe(false);
  expect((await call('/songs/' + id + '/audio.mp3', 'GET', undefined, false, bearer)).status).toBe(404);
  const getDraft = async () => (await (await remote('check', key)).json()).songs.find((song) => song.id === id);
  expect(await getDraft()).toEqual({ id, title: meta.title, size: originalBytes.length, sha256: hash(originalBytes) });
  const changedAudio = Buffer.concat([originalBytes, Buffer.from('updated')]);
  await writeFile(join(root, 'data', 'songs', id, 'audio.mp3'), changedAudio);
  expect(await getDraft()).toMatchObject({ size: changedAudio.length, sha256: hash(changedAudio) });
  await call(draftPath, 'DELETE', { revision: 1 });
  await call('/api/note/inbox/' + encodeURIComponent(source), 'DELETE');

  const replaced = await (await call(manage, 'POST')).json();
  expect(replaced.key).not.toBe(key);
  expect(replaced.lastUsedAt).toBeNull();
  expect((await remote('check', key)).status).toBe(401);
  expect((await remote('check', replaced.key)).status).toBe(200);
  for (let i = 0; i < 5; i++)
    expect((await remote('check', 'wrong', 'GET', undefined, '192.168.0.31')).status).toBe(401);
  expect((await remote('check', replaced.key, 'GET', undefined, '192.168.0.31')).status).toBe(429);
  expect(await (await call(manage, 'DELETE')).json()).toEqual(noKey);
  expect((await remote('check', replaced.key)).status).toBe(401);
  expect((await remote('check', replaced.key, 'GET', undefined, '192.168.0.30', true)).status).toBe(401);
  expect(await (await call(manage)).json()).toEqual(noKey);
  await expect(stat(keyFile)).rejects.toMatchObject({ code: 'ENOENT' });
});
it('초안, 음원 복사, 동시 저장, 공개 상태, Range, 휴지통', async () => {
  const id = original[0].id,
    folder = join(dist, 'songs', id) + '/',
    meta = JSON.parse(await readFile(folder + 'song.json'));
  const source = '테스트.mp3',
    key = 'nas-test';
  const blob = await readFile(folder + meta.audio);
  expect(
    (
      await fetch(url + '/api/note/inbox/' + encodeURIComponent(source), {
        method: 'PUT',
        headers: { Cookie: cookie, 'X-Note': '1' },
        body: blob,
      })
    ).status,
  ).toBe(201);
  const c = JSON.parse(await readFile(folder + 'chart.normal.json'));
  c.songId = key;
  const path = '/api/note/songs/' + key,
    data = {
      meta,
      source,
      analysis: { duration: meta.duration },
      charts: { normal: c },
      revision: 0,
      published: false,
    };
  const results = await Promise.all([call(path, 'PUT', data), call(path, 'PUT', data)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await (await call('/songs/index.json')).json()).toHaveLength(original.length);
  expect((await call('/songs/' + key + '/audio.mp3')).status).toBe(404);
  expect((await (await call('/api/note/inbox')).json())[0]).toMatchObject({ id: key, published: false });
  await call('/api/note/inbox/' + encodeURIComponent(source), 'DELETE');
  expect((await readdir(join(root, 'inbox/.trash'))).some((name) => name.endsWith(source))).toBe(true);
  await call(path, 'PATCH', { revision: 1, published: true });
  expect(await (await call('/songs/index.json')).json()).toHaveLength(original.length + 1);
  const range = await call('/songs/' + key + '/audio.mp3', 'GET', undefined, false, {
    Range: 'bytes=0-15',
  });
  expect(range.status).toBe(206);
  expect(Buffer.from(await range.arrayBuffer())).toEqual(blob.subarray(0, 16));
  await call(path, 'PATCH', { revision: 2, published: false });
  expect(await (await call('/songs/index.json')).json()).toHaveLength(original.length);
  await call(path, 'DELETE', { revision: 3 });
  expect((await readdir(join(root, 'data/.trash'))).some((name) => name.endsWith(key))).toBe(true);
});
