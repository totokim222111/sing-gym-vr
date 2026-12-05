import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from './server.mjs';
import { fixtureCharts } from '../src/chartgen/testCharts.ts';
import { noteStats } from '../src/songs/format.ts';

let root, server, url, cookie, fixture;
const call = (path, method = 'GET', body) =>
  fetch(url + path, {
    method,
    headers: { 'X-Note': '1', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'gym-source-'));
  const dist = join(root, 'site');
  fixture = fixtureCharts()[0];
  const folder = join(dist, 'songs', fixture.id);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'song.json'), JSON.stringify(fixture.meta));
  await writeFile(join(folder, 'chart.normal.json'), JSON.stringify(fixture.charts.normal));
  await writeFile(join(folder, 'audio.mp3'), Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00synthetic fixture'));
  await writeFile(join(dist, 'songs', 'index.json'), JSON.stringify([{ ...fixture.meta, id: fixture.id,
    audio: fixture.id + '/audio.mp3', charts: { normal: fixture.id + '/chart.normal.json' },
    stats: { normal: noteStats(fixture.charts.normal) } }]));
  server = await createServer({ root, dist, start: Date.now() - 3600000, codex: { autoInstall: false, request: async () => ({ ok: false }) } });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  url = 'http://127.0.0.1:' + server.address().port;
  const r = await call('/api/note/setup', 'POST', { password: 'test-note-123' });
  cookie = r.headers.get('set-cookie').split(';')[0];
}, 40000);
afterAll(async () => {
  if (server?.listening) await new Promise((ok) => server.close(ok));
  await server?.codexClosed;
  await rm(root, { recursive: true, force: true });
});

it('가져온 맵의 source를 검사하고 곡 정보에 남긴다', async () => {
  const id = 'bs-1a2b3', inbox = id + '.mp3';
  const source = { kind: 'beatsaver', id: '1a2b3', hash: 'ab'.repeat(20), mapper: '맵퍼', url: 'https://beatsaver.com/maps/1a2b3',
    levels: { boxing: { normal: { from: 'Expert', kept: 0.5, kind: 'thinned' } }, sword: {} } };
  const audio = await readFile(join(root, 'site', 'songs', fixture.id, 'audio.mp3'));
  expect((await fetch(url + '/api/note/inbox/' + inbox, { method: 'PUT', headers: { Cookie: cookie, 'X-Note': '1' }, body: audio })).status).toBe(201);
  const input = { meta: { ...fixture.meta, source }, source: inbox, analysis: { duration: fixture.meta.duration },
    charts: { normal: { ...fixture.charts.normal, songId: id } }, revision: 0, published: false };
  for (const bad of [{ ...source, kind: 'other' }, { ...source, url: 'https://example.com/x' },
    { ...source, levels: { boxing: { normal: { from: 'Expert', kept: 2, kind: 'as-is' } } } }])
    expect((await call('/api/note/songs/' + id, 'PUT', { ...input, meta: { ...fixture.meta, source: bad } })).status).toBe(400);
  expect((await call('/api/note/songs/' + id, 'PUT', input)).status).toBe(200);
  const saved = async () => (await call('/api/note/songs/' + id + '/song.json')).json();
  expect((await saved()).source).toEqual(source);
  expect((await (await call('/api/note/inbox')).json()).find((f) => f.name === inbox)).toMatchObject({ id });
  // Saving again without the field keeps it.
  expect((await call('/api/note/songs/' + id, 'PUT', { ...input, meta: fixture.meta, source: undefined, revision: 1 })).status).toBe(200);
  expect((await saved()).source).toEqual(source);
  expect((await (await call('/api/note/songs')).json()).find((s) => s.id === id).source).toEqual(source);
  await call('/api/note/songs/' + id, 'PATCH', { revision: 2, published: true });
  const row = (await (await call('/songs/index.json')).json()).find((s) => s.id === id);
  expect(row.source).toMatchObject({ kind: 'beatsaver', id: '1a2b3' });
  const own = (await (await call('/songs/index.json')).json()).find((s) => s.id === fixture.id);
  expect(own.source).toBeUndefined();
});
