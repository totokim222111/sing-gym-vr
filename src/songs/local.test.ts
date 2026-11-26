import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import type { SongPackage } from './format';
import { saveLocal, localUsage, localLibrary, deleteLocal } from './local';

it('stores songs atomically, resolves playable blobs and frees space on deletion', async () => {
  const meta = { audio: 'audio.wav', title: 'Local', artist: 'artist', bpm: 120, duration: 5, offset: 0 };
  const pkg: SongPackage = {
    id: 'local-test',
    meta,
    audio: new Blob(['pcm']),
    charts: {
      easy: {
        format: 2,
        songId: 'local-test',
        ...meta,
        difficulty: { id: 'easy', avgHPM: 12, peakHPM: 6, focus: 'full' },
        notes: [{ k: 'punch', hand: 'L', col: -1, row: 'mid', dir: 'F', b: 1, t: 0.5 }],
      },
    },
  };
  await saveLocal(pkg);
  await expect(saveLocal(pkg)).rejects.toThrow();
  const [s] = await localLibrary();
  expect(s.source).toBe('local');
  expect(s.id).toBe('local:local-test');
  const chart = await (await fetch(s.chartUrl.easy!)).json();
  expect(chart.songId).toBe(s.id);
  expect(await (await fetch(chart.audio)).text()).toBe('pcm');
  expect(s.stats?.easy?.hpm).toBe(12);
  expect(s.chartUrl.hard).toBeUndefined();
  expect((await localLibrary())[0].audioUrl).toBe(s.audioUrl);
  expect((await localUsage())[0].size).toBeGreaterThan(pkg.audio.size);
  await saveLocal(
    { ...pkg, meta: { ...meta, artist: '새 아티스트' }, audio: new Blob(['replacement']) },
    true,
  );
  const replaced = await localLibrary();
  expect(replaced).toHaveLength(1);
  expect(replaced[0].artist).toBe('새 아티스트');
  expect(await (await fetch(replaced[0].audioUrl)).text()).toBe('replacement');
  await deleteLocal(pkg.id);
  expect(await localLibrary()).toEqual([]);
  expect(await localUsage()).toEqual([]);
  await expect(fetch(s.audioUrl)).rejects.toThrow();
});
