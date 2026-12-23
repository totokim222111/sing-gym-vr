import { Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createMenu } from './controller';
import { createRecordsStore } from '../records';
import { createFavorites } from '../songs/favorites';
import { workout } from '../flow/workout';
import { recommendSet } from '../progress';
import { defaultSettings } from './settings';
import type { Selection, SongEntry } from './types';

const library: SongEntry[] = Array.from({ length: 9 }, (_, i) => ({
  id: `song/${i}`, title: `곡 ${i}`, bpm: 120 + i, duration: 180,
  charts: i === 8 ? { easy: 'e' } : { easy: 'e', normal: 'n', hard: 'h' },
}));

function stub() {
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({ measureText: () => ({ width: 48 }), createLinearGradient: () => gradient, createRadialGradient: () => gradient }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  class Canvas { getContext() { return ctx; } }
  vi.stubGlobal('HTMLCanvasElement', Canvas);
  vi.stubGlobal('document', { baseURI: 'http://localhost/', createElement: () => new Canvas(), fonts: { add() {}, delete() {} } });
  vi.stubGlobal('FontFace', class { async load() { return this; } });
  vi.stubGlobal('Image', class { decode() { return new Promise(() => {}); } });
  vi.stubGlobal('Audio', class { pause() {} removeAttribute() {} load() {} });
}
afterEach(() => vi.unstubAllGlobals());

async function choices(songs: SongEntry[], played: Selection) {
  stub();
  const prefetched = vi.fn(), cue = vi.fn();
  const menu = createMenu({
    scene: new Scene(), eyeHeight: () => 1.65, songs, records: createRecordsStore(null), favorites: createFavorites(null), workout,
    profile: () => ({ ...defaultSettings }), lobbyChoices: () => ({ mode: 'boxing', venue: 'lake', mood: 'day', coach: 'random', housing: 'core', gear: 'mechanical' }),
    recommendSet: (selected, options) => recommendSet(songs.map(song => ({ ...song, difficulties: Object.keys(song.charts) })) as never, workout.progress, selected.songId, { ...selected, ...options }),
    lobbySelection: prefetched, cue, previewAvailable: () => false, loadChart: () => { throw Error('Unexpected chart load'); }, inputs: () => [], haptic: () => {},
  });
  await menu.ready;
  const started: Selection[] = [];
  menu.on('next', selected => { started.push({ ...selected }); });
  const controls = menu as unknown as {
    selection: Selection; offers: { songs: { id: string }[]; picked: number }; activate(id: string): void; overview(view: 'choices'): void;
  };
  controls.selection = { ...played };
  controls.overview('choices');
  return { menu, started, controls, prefetched, cue, offered: () => controls.offers.songs.map(song => song.id) };
}

it('starts the picked song at the chosen level and keeps the offers while choosing', async () => {
  const { menu, started, controls, prefetched, offered } = await choices(library, { songId: 'song/0', difficulty: 'normal' });
  try {
    const first = offered();
    expect(first).toHaveLength(3);
    expect(first).not.toContain('song/0');
    expect(prefetched).toHaveBeenLastCalledWith({ songId: first[0], difficulty: 'normal' });
    controls.activate('pick/2');
    expect(offered()).toEqual(first);
    expect(prefetched).toHaveBeenLastCalledWith({ songId: first[2], difficulty: 'normal' });
    controls.activate('next');
    expect(started).toEqual([{ songId: first[2], difficulty: 'normal' }]);

    controls.activate('nextDifficulty/hard');
    expect(menu.selected).toMatchObject({ songId: 'song/0', difficulty: 'hard' });
    expect(prefetched.mock.lastCall![0]).toMatchObject({ difficulty: 'hard' });
    expect(offered()[controls.offers.picked]).toBe(offered().includes(first[2]) ? first[2] : offered()[0]);
    controls.activate('next');
    expect(started[1].difficulty).toBe('hard');
  } finally { menu.dispose(); }
});

it('brings new songs for "more" and only songs that have the level', async () => {
  const { menu, controls, offered } = await choices(library, { songId: 'song/0', difficulty: 'normal' });
  try {
    const first = offered();
    controls.activate('nextMore');
    const second = offered();
    expect(second).toHaveLength(3);
    expect(second.some(id => first.includes(id))).toBe(false);
    expect([...first, ...second]).not.toContain('song/8');
    controls.activate('nextMore');
    expect(offered()).toHaveLength(3);
    controls.activate('nextDifficulty/easy');
    controls.activate('nextMore');
    controls.activate('nextMore');
    expect(offered()).toHaveLength(3);
  } finally { menu.dispose(); }
});

it('keeps changing the offers after every song of a short list was shown', async () => {
  const { menu, controls, offered } = await choices(library, { songId: 'song/0', difficulty: 'normal' });
  try {
    const shown = new Set(offered());
    for (let i = 0; i < 9; i++) {
      const before = offered();
      controls.activate('nextMore');
      expect(offered()).toHaveLength(3);
      expect(new Set(offered())).not.toEqual(new Set(before));
      for (const id of offered()) shown.add(id);
    }
    expect(shown.size).toBe(7);
  } finally { menu.dispose(); }
});

it('offers the same song again when nothing else is left', async () => {
  const { menu, started, controls, offered } = await choices(library.slice(0, 1), { songId: 'song/0', difficulty: 'easy' });
  try {
    expect(offered()).toEqual([]);
    controls.activate('next');
    expect(started).toEqual([]);
    const retried = vi.fn();
    menu.on('retry', retried);
    controls.activate('retry');
    expect(retried).toHaveBeenCalledOnce();
  } finally { menu.dispose(); }
});
