import { expect, it } from 'vitest';
import {
  clampLobbyScroll, ensureLobbyRowVisible, lobbyContentHeight, lobbyListBounds, lobbyRowAt, lobbyRowHeightFor,
  lobbyScrollbar, lobbyScrollFromThumb, lobbySongList, lobbyStickDelta, lobbyStickVelocity,
} from './lobbySongs';
import type { SongEntry } from './types';

const songs: SongEntry[] = Array.from({ length: 7 }, (_, index) => ({
  id: `local/${index}`, title: `곡 ${index}`, bpm: 120, duration: 90, charts: { normal: 'chart.json' },
}));

it('filters present favorites in library order with their global indices', () => {
  const ids = new Set(['missing', songs[6].id, songs[1].id]);
  expect(lobbySongList(songs, { ids, only: true })).toEqual({
    visible: [{ song: songs[1], index: 1 }, { song: songs[6], index: 6 }], hasFavorites: true, only: true,
  });
  expect(lobbySongList(songs, { ids, only: false }).visible.map(entry => entry.song)).toEqual(songs);
  expect(lobbySongList(songs, { ids: new Set(['missing']), only: true })).toMatchObject({
    visible: songs.map((song, index) => ({ song, index })), hasFavorites: false, only: false,
  });
});

it('clamps to the content edges and resets when the list fits', () => {
  expect(lobbyContentHeight(106)).toBe(3180);
  expect(clampLobbyScroll(-15, 106)).toBe(0);
  expect(clampLobbyScroll(100, 106)).toBe(100);
  expect(clampLobbyScroll(9000, 106)).toBe(2672);
  expect(clampLobbyScroll(9000, 0)).toBe(0);
  expect(clampLobbyScroll(9000, 16)).toBe(0);
});

it('grows rows only while all songs fit, up to the sparse-list cap', () => {
  expect(lobbyContentHeight(0)).toBe(0);
  for (const count of [1, 2, 3, 4, 5]) expect(lobbyRowHeightFor(count)).toBe(94);
  expect(lobbyRowHeightFor(6)).toBe(84);
  expect(lobbyRowHeightFor(16)).toBe(31);
  expect(lobbyRowHeightFor(17)).toBe(30);
  expect(lobbyRowHeightFor(106)).toBe(30);
  for (let count = 1; count <= 16; count++) expect(lobbyContentHeight(count)).toBeLessThanOrEqual(lobbyListBounds.h);
});

it('keeps a fully visible selection steady and reveals a clipped row a third from the top', () => {
  expect(ensureLobbyRowVisible(301, 11, 106)).toBe(301);
  expect(ensureLobbyRowVisible(301, 10, 106)).toBeCloseTo(300 - 508 / 3);
  expect(ensureLobbyRowVisible(301, 26, 106)).toBeCloseTo(780 - 508 / 3);
  expect(ensureLobbyRowVisible(300, 0, 106)).toBe(0);
  expect(ensureLobbyRowVisible(0, 105, 106)).toBe(2672);
  expect(ensureLobbyRowVisible(500, -1, 2)).toBe(0);
});

it('maps viewport y to a visible row, including partial rows and excluding blank space', () => {
  expect(lobbyRowAt(-1, 45, 106)).toBe(-1);
  expect(lobbyRowAt(0, 45, 106)).toBe(1);
  expect(lobbyRowAt(14.99, 45, 106)).toBe(1);
  expect(lobbyRowAt(15, 45, 106)).toBe(2);
  expect(lobbyRowAt(507.99, 45, 106)).toBe(18);
  expect(lobbyRowAt(508, 45, 106)).toBe(-1);
  expect(lobbyRowAt(93.99, 0, 3)).toBe(0);
  expect(lobbyRowAt(94, 0, 3)).toBe(1);
  expect(lobbyRowAt(281.99, 0, 3)).toBe(2);
  expect(lobbyRowAt(282, 0, 3)).toBe(-1);
});

it('uses a quadratic stick curve and integrates the same distance at different frame rates', () => {
  for (const y of [-.18, -.1, 0, .1, .18]) expect(lobbyStickVelocity(y)).toEqual(0);
  expect(lobbyStickVelocity(.59)).toBeCloseTo(120);
  expect(lobbyStickVelocity(-.59)).toBeCloseTo(-120);
  expect(lobbyStickVelocity(1)).toBe(480);
  expect(lobbyStickVelocity(-1)).toBe(-480);
  for (const fps of [30, 72, 120]) {
    let offset = 0;
    for (let i = 0; i < fps; i++) offset = clampLobbyScroll(offset + lobbyStickDelta(.59, 1 / fps), 106);
    expect(offset).toBeCloseTo(120);
  }
});

it('sizes and moves the thumb proportionally and maps its drag back to the scroll range', () => {
  const view = lobbyListBounds.h;
  const proportional = view * view / 3180;
  expect(lobbyScrollbar(0, 16)).toBeUndefined();
  expect(lobbyScrollbar(0, 106)).toEqual({ y: 0, height: proportional });
  expect(lobbyScrollbar(1336, 106)).toEqual({ y: (view - proportional) / 2, height: proportional });
  expect(lobbyScrollbar(2672, 106)).toEqual({ y: view - proportional, height: proportional });
  expect(lobbyScrollbar(0, 1000)?.height).toBe(36);
  expect(lobbyScrollFromThumb((view - proportional) / 2, 106)).toBeCloseTo(1336);
  expect(lobbyScrollFromThumb(-30, 106)).toBe(0);
  expect(lobbyScrollFromThumb(view, 106)).toBe(2672);
  expect(lobbyScrollFromThumb(view, 16)).toBe(0);
});
