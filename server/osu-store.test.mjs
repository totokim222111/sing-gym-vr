import { expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { storage } from './store.mjs';
import { importedSong, readSongSource } from './song-format.mjs';

// An osu! set (OSU-IMPORT): its provenance, missing levels and preview start survive a save and come back as written.
it('osu! 비트맵의 출처·빠진 난이도·미리듣기 시작을 저장하고 그대로 읽는다', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gym-osu-'));
  try {
    const release = join(root, 'release'), id = 'osu-332532';
    await mkdir(join(release, 'songs'), { recursive: true });
    await writeFile(join(release, 'songs', 'index.json'), '[]');
    const store = await storage(root, () => release);
    await writeFile(join(root, 'inbox', id + '.mp3'), 'ID3 audio');
    const base = { songId: id, format: 2, audio: 'audio.mp3', title: 'Highscore', bpm: 110, duration: 10, offset: 0.383364 };
    const punch = (d) => ({ ...base, difficulty: { id: d }, notes: [{ k: 'punch', t: 5, b: 8.4, col: 0, row: 'mid', hand: 'L', dir: 'F' }] });
    const slash = (d) => ({ ...base, mode: 'sword', difficulty: { id: d }, notes: [{ k: 'slash', t: 5.5, b: 9.3, col: -2, row: 1, hand: 'L', dir: 'D' }] });
    const source = {
      kind: 'osu', id: '332532', mapper: 'Fort', url: 'https://osu.ppy.sh/beatmapsets/332532',
      levels: { boxing: { normal: { from: "LGV's Insane", kept: 0.5984, kind: 'as-is' }, hard: { from: 'Another', kept: 0.9304, kind: 'thinned' } },
        sword: { easy: { from: 'Hyper', kept: 0.6545, kind: 'as-is' } } },
    };
    expect(readSongSource(source)).toEqual(source);
    expect(importedSong({ source })).toBe(true);
    const meta = { title: 'Highscore', artist: 'Panda Eyes & Teminite', bpm: 110, duration: 10, offset: 0.383364, source, preview: 95.292 };
    // The inbox audio is matched to the imported song by its id before the save, as the studio's import does.
    expect((await store.pending()).find((p) => p.name === id + '.mp3')).toMatchObject({ id: undefined });
    await store.save(id, { source: id + '.mp3', analysis: {}, published: false, revision: 0, meta,
      charts: { normal: punch('normal'), hard: punch('hard') }, sword: { charts: { easy: slash('easy') } } }, { createDraft: true });
    const [row] = await store.rows(true);
    expect(row).toMatchObject({ id, audio: id + '/audio.mp3', preview: 95.292, published: false });
    expect(Object.keys(row.charts)).toEqual(['normal', 'hard']);
    expect(Object.keys(row.sword.charts)).toEqual(['easy']);
    expect(row.source).toEqual(source);
    expect((await store.pending()).find((p) => p.name === id + '.mp3')).toMatchObject({ id });
    const file = await store.songFile(id, 'song.json', true);
    try {
      const saved = JSON.parse(await file.readFile('utf8'));
      expect([saved.source, saved.preview]).toEqual([source, 95.292]);
    } finally { await file.close(); }
    // A published osu! song carries its source in the public list (so the Pages staging leaves it out).
    await store.save(id, { analysis: {}, published: true, revision: 1, meta: { ...meta, preview: undefined },
      charts: { normal: punch('normal'), hard: punch('hard') }, sword: { charts: { easy: slash('easy') } } });
    const [shown] = await store.rows(false);
    expect(shown.source).toEqual(source);
    expect(shown.preview).toBe(95.292);
    // A malformed osu! record is refused: the url must name the set id.
    const bad = { ...source, url: 'https://osu.ppy.sh/beatmapsets/1' };
    await expect(store.save(id, { analysis: {}, published: true, revision: 2, meta: { ...meta, source: bad }, charts: { normal: punch('normal') } }))
      .rejects.toMatchObject({ status: 400 });
  } finally { await rm(root, { recursive: true, force: true }); }
});
