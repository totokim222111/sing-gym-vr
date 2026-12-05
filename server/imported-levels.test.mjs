import { expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { storage } from './store.mjs';

// An imported map may lack levels in either mode (they are absent, not auto-filled).
it('가져온 맵의 빠진 난이도와 근사 표시를 저장하고 그대로 읽는다', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gym-imported-'));
  try {
    const release = join(root, 'release'), id = 'bs-abc12';
    await mkdir(join(release, 'songs'), { recursive: true });
    await writeFile(join(release, 'songs', 'index.json'), '[]');
    const store = await storage(root, () => release);
    await writeFile(join(root, 'inbox', id + '.ogg'), 'OggS audio');
    const base = { songId: id, format: 2, audio: 'audio.ogg', title: '가져온 곡', bpm: 120, duration: 10, offset: 0 };
    const punch = (d) => ({ ...base, difficulty: { id: d }, notes: [{ k: 'punch', t: 5, b: 10, col: 0, row: 'mid', hand: 'L', dir: 'F' }] });
    const slash = (d) => ({ ...base, mode: 'sword', difficulty: { id: d }, notes: [{ k: 'slash', t: 5, b: 10, col: -2, row: 1, hand: 'L', dir: 'UR' }] });
    const source = (levels) => ({ kind: 'beatsaver', id: 'abc12', hash: 'ab'.repeat(20), mapper: '맵퍼', url: 'https://beatsaver.com/maps/abc12', levels });
    const meta = (levels) => ({ title: '가져온 곡', artist: '', bpm: 120, duration: 10, offset: 0, source: source(levels) });
    const data = { source: id + '.ogg', analysis: {}, published: false };
    // First import, saved the old way: every level filled (auto where the map had none).
    const auto = { from: '자동 채보', kept: 0, kind: 'auto' };
    await store.save(id, { ...data, revision: 0, meta: meta({ boxing: { easy: auto, normal: auto, hard: { from: 'Expert', kept: 0.5, kind: 'as-is' } },
      sword: { easy: auto, normal: auto, hard: { from: 'Expert', kept: 1, kind: 'as-is' } } }),
      charts: { easy: punch('easy'), normal: punch('normal'), hard: punch('hard') },
      sword: { charts: { easy: slash('easy'), normal: slash('normal'), hard: slash('hard') } } });
    // Re-import: only the levels the map gives, one of them approximated.
    const levels = { boxing: { hard: { from: 'Expert+', kept: 0.5, kind: 'approx', approx: { dropped: 3, snapped: 4 } } },
      sword: { normal: { from: 'Lawless Hard', kept: 1, kind: 'as-is' } } };
    await store.save(id, { ...data, revision: 1, meta: meta(levels), charts: { hard: punch('hard') }, sword: { charts: { normal: slash('normal') } } });
    const [row] = await store.rows(true);
    expect(Object.keys(row.charts)).toEqual(['hard']);
    expect(Object.keys(row.sword.charts)).toEqual(['normal']);
    expect(Object.keys(row.stats)).toEqual(['hard']);
    expect(row.source).toEqual(source(levels));
    const file = await store.songFile(id, 'song.json', true);
    try {
      expect(JSON.parse(await file.readFile('utf8')).source).toEqual(source(levels));
    } finally { await file.close(); }
    // The old auto levels are gone, not left behind.
    await expect(store.songFile(id, 'chart.easy.json', true)).rejects.toBeTruthy();
    await expect(store.songFile(id, 'chart.sword.hard.json', true)).rejects.toBeTruthy();
    // An approximation record only goes with an approximated level.
    const bad = { boxing: { hard: { from: 'Expert+', kept: 0.5, kind: 'as-is', approx: { dropped: 3, snapped: 4 } } }, sword: {} };
    await expect(store.save(id, { ...data, revision: 2, meta: meta(bad), charts: { hard: punch('hard') } })).rejects.toMatchObject({ status: 400 });
  } finally { await rm(root, { recursive: true, force: true }); }
});
