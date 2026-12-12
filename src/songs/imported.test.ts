import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { packageFiles, readSongSource, type SongPackage, type SongSource } from './format';
import { deleteLocal, localLibrary, saveLocal } from './local';
import { modeLibrary, modeListing } from './library';
import { draftSword } from '../../tools/songs/sword-draft';
import type { Chart } from '../game/types';

// An imported map may lack levels in either mode: they are absent from the package, not auto-filled.
it('빠진 난이도가 있는 가져온 곡을 저장하고 다시 읽는다 (근사 표시 포함)', async () => {
  const id = 'bs-abc12';
  const meta = { title: '가져온 곡', artist: '', bpm: 120, duration: 10, offset: 0, audio: 'audio.ogg' };
  const chart = (d: 'easy' | 'normal' | 'hard'): Chart => ({ ...meta, format: 2, songId: id, difficulty: { id: d, avgHPM: 6, peakHPM: 6, focus: '' },
    notes: [{ k: 'punch', row: 'mid', hand: 'R', dir: 'F', col: 0, t: 5, b: 10 }] });
  const source: SongSource = { kind: 'beatsaver', id: 'abc12', hash: 'ab'.repeat(20), mapper: '맵퍼', url: 'https://beatsaver.com/maps/abc12',
    levels: { boxing: { hard: { from: 'Expert+', kept: 0.42, kind: 'approx', approx: { dropped: 12, snapped: 30 } } },
      sword: { normal: { from: 'Lawless Hard', kept: 1, kind: 'as-is' } } } };
  const pkg: SongPackage = { id, meta: { ...meta, source }, audio: new Blob(['OggS-test']), charts: { hard: chart('hard') },
    sword: { charts: { normal: { ...draftSword(chart('normal')) } } } };
  expect(Object.keys(packageFiles(pkg)).sort()).toEqual(['audio.ogg', 'chart.hard.json', 'chart.sword.normal.json', 'song.json']);
  expect(readSongSource(JSON.parse(JSON.stringify(source)))).toEqual(source);
  expect(() => readSongSource({ ...source, levels: { boxing: { hard: { from: 'Expert', kept: 1, kind: 'as-is', approx: { dropped: 1, snapped: 1 } } }, sword: {} } }))
    .toThrow();
  try {
    await saveLocal(pkg);
    const library = await localLibrary();
    const [entry] = library;
    expect(entry.imported).toEqual(source);
    expect(modeListing(library,'sword')[0].imported?.levels.sword.normal?.from).toBe('Lawless Hard');
    expect(entry.difficulties).toEqual(['hard']);
    expect(entry.sword?.difficulties).toEqual(['normal']);
    expect(modeLibrary(library, 'sword')[0].chartUrl).toMatchObject({ easy: undefined, normal: expect.any(String), hard: undefined });
    expect((await (await fetch(modeLibrary(library, 'boxing')[0].chartUrl.hard!)).json()).difficulty.id).toBe('hard');
    // A song with no level in a mode is still listed for that mode, with none.
    const boxingOnly = { ...entry, id: 'local:other', sword: undefined };
    expect(modeListing([boxingOnly], 'sword')[0]).toMatchObject({ id: 'local:other', difficulties: [], mode: 'sword' });
    expect(modeLibrary([boxingOnly], 'sword')).toEqual([]);
  } finally {
    await deleteLocal(id);
  }
});
