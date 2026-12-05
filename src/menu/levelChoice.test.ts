import { afterEach, expect, it, vi } from 'vitest';
import { createProgress, randomNext, recommendNext } from '../progress';
import { modeListing, type SongEntry as LibrarySong } from '../songs/library';
import type { Difficulty } from '../records';
import { canStart, hasLevels, LevelPreference, nearestLevel, randomLobbySong, resolveSelection } from './levelChoice';
import { Board } from './boards';
import { lobbySongList } from './lobbySongs';
import { drawLobbySongList, drawLobbySongs, lobbyBounds, lobbyHeight, lobbyWidth, makeLobbyListBoard } from './quickChoices';
import type { SongEntry } from './types';

const song = (id: string, levels: Difficulty[]): SongEntry => ({ id, title: '곡 ' + id, bpm: 120, duration: 90,
  charts: Object.fromEntries(levels.map((d) => [d, id + '/' + d + '.json'])) });
const levels: Difficulty[] = ['easy', 'normal', 'hard'];

it('없는 난이도는 고를 수도 시작할 수도 없고, 가장 가까운 난이도로 옮긴다 (같으면 쉬운 쪽)', () => {
  const songs = [song('none', []), song('ends', ['easy', 'hard']), song('hard', ['hard']), song('all', levels)];
  expect(nearestLevel(songs[1], 'normal')).toBe('easy');
  expect(nearestLevel(songs[2], 'easy')).toBe('hard');
  expect(nearestLevel(songs[0], 'normal')).toBeUndefined();
  expect(resolveSelection(songs, { songId: 'ends', difficulty: 'normal' })).toEqual({ songId: 'ends', difficulty: 'easy' });
  expect(resolveSelection(songs, { songId: 'hard', difficulty: 'easy' })).toEqual({ songId: 'hard', difficulty: 'hard' });
  // A song with no level in this mode is never the selection; the first song that has one is.
  expect(resolveSelection(songs, { songId: 'none', difficulty: 'normal' })).toEqual({ songId: 'ends', difficulty: 'easy' });
  expect(canStart(songs, { songId: 'ends', difficulty: 'normal' })).toBe(false);
  expect(canStart(songs, { songId: 'none', difficulty: 'easy' })).toBe(false);
  expect(canStart(songs, { songId: 'ends', difficulty: 'hard' })).toBe(true);
  const preference = new LevelPreference('normal');
  expect(preference.choose(songs, { songId: 'ends', difficulty: 'easy' }, 'normal')).toBeUndefined();
  expect(preference.preferred).toBe('normal');
});

it('저장된 선호 난이도가 없는 곡은 가까운 난이도를 보여 주되 선호는 바꾸지 않는다', () => {
  const songs = [song('ends', ['easy', 'hard']), song('normal', ['normal']), song('upper', ['normal', 'hard'])];
  const preference = new LevelPreference('normal');
  expect(preference.select(songs, 'ends')).toEqual({ songId: 'ends', difficulty: 'easy' });
  expect(preference.preferred).toBe('normal');
  expect(preference.select(songs, 'normal')).toEqual({ songId: 'normal', difficulty: 'normal' });
  // The player picks hard: that becomes the preference.
  expect(preference.choose(songs, { songId: 'upper', difficulty: 'normal' }, 'hard')).toEqual({ songId: 'upper', difficulty: 'hard' });
  expect(preference.preferred).toBe('hard');
  expect(preference.select(songs, 'normal')).toEqual({ songId: 'normal', difficulty: 'normal' });
  expect(preference.select(songs, 'ends')).toEqual({ songId: 'ends', difficulty: 'hard' });
  expect(preference.preferred).toBe('hard');
});

it('무작위·다음 곡은 1,000번 뽑아도 없는 난이도에 서지 않는다 (절반이 난이도가 빠진 곡 목록)', () => {
  const sets: Difficulty[][] = [levels, [], ['easy'], ['hard'], ['easy', 'hard'], ['normal']];
  const library: LibrarySong[] = Array.from({ length: 24 }, (_, i) => {
    const has = i % 2 ? sets[1 + ((i >> 1) % 5)] : levels;
    return { id: 'song-' + i, title: '곡 ' + i, artist: '', bpm: 100 + i, duration: 120, audioUrl: 'a.mp3', source: 'local',
      difficulties: has, chartUrl: { easy: undefined, normal: undefined, hard: undefined, ...Object.fromEntries(has.map((d) => [d, 'c.json'])) }, stats: {} };
  });
  const listing = modeListing(library, 'boxing');
  expect(listing).toHaveLength(24);
  const menu: SongEntry[] = listing.map((s) => ({ ...s, charts: s.chartUrl }));
  const visible = lobbySongList(menu, { ids: new Set(), only: false }).visible;
  const progress = createProgress();
  let seed = 7;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let draw = 0; draw < 1000; draw++) {
    const difficulty = levels[draw % 3];
    const last = listing[draw % listing.length];
    const pick = randomNext(listing, progress, last, { difficulty, random });
    if (pick) expect(pick.chartUrl[difficulty]).toBeTruthy();
    const next = recommendNext(listing, progress, last, { difficulty });
    if (next) expect(next.song.chartUrl[difficulty]).toBeTruthy();
    // The lobby's own random song, then the level the selection lands on.
    const preference = new LevelPreference(difficulty);
    const lobby = randomLobbySong(visible, last.id, pick?.id, random);
    expect(lobby && hasLevels(lobby)).toBe(true);
    const selection = preference.select(menu, lobby!.id);
    expect(canStart(menu, selection)).toBe(true);
    expect(preference.preferred).toBe(difficulty);
  }
});

// ---- drawing: greyed-out levels and songs ----------------------------------------------------

afterEach(() => vi.unstubAllGlobals());
function stubCanvas() {
  const fillText = vi.fn();
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({ fillText, measureText: () => ({ width: 48 }), createLinearGradient: () => gradient }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  class Canvas { getContext() { return ctx; } }
  vi.stubGlobal('HTMLCanvasElement', Canvas);
  vi.stubGlobal('document', { baseURI: 'http://localhost/', createElement: () => new Canvas() });
  return { fillText };
}

it('로비 난이도 선택: 없는 난이도는 "없음"으로 흐리게 그리고 누를 수 없다', () => {
  const { fillText } = stubCanvas();
  const board = new Board(lobbyWidth, lobbyHeight, 'lobby-test', lobbyBounds);
  const selected = song('one', ['hard']);
  const list = lobbySongList([selected], { ids: new Set(), only: false });
  drawLobbySongs(board, selected, { songId: 'one', difficulty: 'hard' }, list, { ids: new Set(), only: false }, undefined, 65);
  const marked = board.areas.map((a) => a.id).filter((id) => id.startsWith('difficulty/'));
  expect(marked).toEqual(['difficulty/hard']);
  const texts = fillText.mock.calls.map(([t]) => t);
  expect(texts).toEqual(expect.arrayContaining(['쉬움 없음', '보통 없음', '어려움']));
  board.dispose();
});

it('곡 목록: 이 모드 채보가 없는 곡은 남기되 흐리게 "이 모드 채보 없음"으로, 고를 수 없다', () => {
  const { fillText } = stubCanvas();
  const parent = new Board(lobbyWidth, lobbyHeight, 'lobby-test', lobbyBounds);
  const board = makeLobbyListBoard(parent);
  const songs = [song('a', levels), song('b', []), song('c', ['easy'])];
  const favorites = { ids: new Set<string>(), only: false };
  drawLobbySongList(board, lobbySongList(songs, favorites), { songId: 'a', difficulty: 'normal' }, 0, favorites, () => null);
  expect(board.areas.map((a) => a.id).filter((id) => id.startsWith('song/'))).toEqual(['song/0', 'song/2']);
  expect(fillText.mock.calls.map(([t]) => t)).toEqual(expect.arrayContaining(['곡 b', '이 모드 채보 없음']));
  board.dispose();
  parent.dispose();
});
