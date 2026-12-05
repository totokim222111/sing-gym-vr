import type { FavoritesState } from '../songs/favorites';
import type { SongEntry } from './types';

export const lobbyListBounds = { x: 25, y: 92, w: 433, h: 508 };
export const lobbyRowHeight = 30;
// 94 board units project to roughly 56 px in the wide lobby view.
const maxRowHeight = 94;
export const lobbyScrollbarId = 'lobbyScrollbar';

export function lobbyRowHeightFor(count: number) {
  const fit = Math.floor(lobbyListBounds.h / Math.max(1, count));
  return Math.max(lobbyRowHeight, Math.min(maxRowHeight, fit));
}

export function lobbySongList(songs: readonly SongEntry[], favorites: FavoritesState) {
  const entries = songs.map((song, index) => ({ song, index }));
  const present = entries.filter(({ song }) => favorites.ids.has(song.id));
  const hasFavorites = present.length > 0;
  const only = favorites.only && hasFavorites;
  return { visible: only ? present : entries, hasFavorites, only };
}

export type LobbySongList = ReturnType<typeof lobbySongList>;

export const lobbyContentHeight = (count: number) => count * lobbyRowHeightFor(count);
const maxScroll = (content: number, view: number) => Math.max(0, content - view);

export function clampListScroll(offset: number, content: number, view: number) {
  return Math.min(maxScroll(content, view), Math.max(0, offset));
}

export const clampLobbyScroll = (offset: number, count: number) =>
  clampListScroll(offset, lobbyContentHeight(count), lobbyListBounds.h);

export function ensureListItemVisible(offset: number, top: number, height: number, content: number, view: number) {
  offset = clampListScroll(offset, content, view);
  if (top < 0 || top >= content || (top >= offset && top + height <= offset + view)) return offset;
  const leadingSpace = Math.max(0, Math.min(view / 3, view - height));
  return clampListScroll(top - leadingSpace, content, view);
}

export function ensureLobbyRowVisible(offset: number, index: number, count: number) {
  const height = lobbyRowHeightFor(count);
  return ensureListItemVisible(offset, index * height, height, lobbyContentHeight(count), lobbyListBounds.h);
}

/** y is relative to the top of the list viewport. */
export function lobbyRowAt(y: number, offset: number, count: number) {
  if (y < 0 || y >= lobbyListBounds.h) return -1;
  const index = Math.floor((y + clampLobbyScroll(offset, count)) / lobbyRowHeightFor(count));
  return index < count ? index : -1;
}

export function lobbyStickVelocity(stickY: number) {
  const deadZone = .18;
  const magnitude = Math.abs(stickY);
  if (magnitude <= deadZone) return 0;
  const strength = (Math.min(1, magnitude) - deadZone) / (1 - deadZone);
  return Math.sign(stickY) * strength ** 2 * 16 * lobbyRowHeight;
}

export const lobbyStickDelta = (stickY: number, dt: number) => lobbyStickVelocity(stickY) * Math.max(0, dt);

export function listScrollbar(offset: number, content: number, view: number) {
  const max = maxScroll(content, view);
  if (!max) return undefined;
  const height = Math.max(36, view * view / content);
  return { y: clampListScroll(offset, content, view) / max * (view - height), height };
}

export function listScrollFromThumb(top: number, content: number, view: number) {
  const thumb = listScrollbar(0, content, view);
  return thumb ? clampListScroll(top / (view - thumb.height) * maxScroll(content, view), content, view) : 0;
}

export const lobbyScrollbar = (offset: number, count: number) =>
  listScrollbar(offset, lobbyContentHeight(count), lobbyListBounds.h);
export const lobbyScrollFromThumb = (top: number, count: number) =>
  listScrollFromThumb(top, lobbyContentHeight(count), lobbyListBounds.h);
