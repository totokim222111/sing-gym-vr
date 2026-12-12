import type { FavoritesState } from '../songs/favorites';
import type { SongEntry } from './types';
import {hasLevels} from './levelChoice';

// Keep full two-line targets and leave room for paging by trigger in a large library.
export const lobbyRowHeight = 72;
export const lobbyPageSize = 6;
export const lobbyListBounds = { x: 25, y: 92, w: 433, h: lobbyRowHeight*lobbyPageSize };
export const lobbyPaneHeight = 508;
// 94 board units project to roughly 56 px in the wide lobby view.
const maxRowHeight = 94;
export const lobbyScrollbarId = 'lobbyScrollbar';

export function lobbyRowHeightFor(count: number) {
  const fit = Math.floor(lobbyListBounds.h / Math.max(1, count));
  return Math.max(lobbyRowHeight, Math.min(maxRowHeight, fit));
}

export const orders=['library','short','slow','fast'] as const;
export type LibraryOrder=typeof orders[number];
export type LibraryView='all'|'recent'|'favorites'|'imports';
export const orderLabels:Record<LibraryOrder,string>={library:'기본 순서',short:'짧은 순',slow:'낮은 BPM',fast:'높은 BPM'};

export interface LibraryOptions {
  order?: LibraryOrder;
  recent?: readonly string[];
  showRecent?: boolean;
  showImports?: boolean;
}

/** Keep library indices in the filtered projection so a row always activates the right audio. */
export function lobbySongList(songs: readonly SongEntry[], favorites: FavoritesState, options: LibraryOptions = {}) {
  const entries = songs.map((song, index) => ({ song, index }));
  const present = entries.filter(({ song }) => favorites.ids.has(song.id));
  const recentIds = new Map<string,number>();
  for(const id of options.recent??[])if(!recentIds.has(id))recentIds.set(id,recentIds.size);
  const recent=entries.filter(({song})=>recentIds.has(song.id));
  const maps=entries.filter(({song})=>song.imported!==undefined);
  const hasImports=maps.some(({song})=>hasLevels(song));
  const hasFavorites = present.length > 0, hasRecent=recent.length>0;
  const only = favorites.only && hasFavorites;
  const latest = !!options.showRecent && hasRecent && !only;
  const imports=!!options.showImports&&hasImports&&!latest&&!only;
  const visible = only ? present : latest ? recent : imports ? maps : entries;
  const order = options.order??'library';
  if(latest)visible.sort((a,b)=>recentIds.get(a.song.id)!-recentIds.get(b.song.id)!);
  else if(order!=='library')visible.sort((a,b)=>{
    const delta=order==='short'?a.song.duration-b.song.duration:
      (a.song.bpm-b.song.bpm)*(order==='fast'?-1:1);
    return delta||a.index-b.index;
  });
  return { visible, hasFavorites, hasRecent, hasImports, only, latest, imports, order, total:songs.length };
}

export function sourceLabel(song:SongEntry|undefined,mode:string|undefined,level: keyof SongEntry['charts']){
  const map=song?.imported;
  if(!map)return;
  const from=map.levels[mode==='sword'?'sword':'boxing'][level];
  const name=map.kind==='osu'?'osu!':'BeatSaver';
  if(!from)return name;
  if(from.kind==='auto')return name+' · 자동 채보';
  const treatment=from.kind==='thinned'?'간소화':from.kind==='approx'?'근사 변환':'원본';
  return name+' · '+treatment+' '+from.from;
}

export function stepOrder(order:LibraryOrder){
  return orders[(orders.indexOf(order)+1)%orders.length];
}

export type LobbySongList = ReturnType<typeof lobbySongList>;

/** Keep the list the player started from through the results and next song.
 * A direct launch outside that list has no filter to carry over. */
export function workoutLibrary(list:LobbySongList,all:readonly SongEntry[],current:string){
  const label=list.imports?'외부 맵':list.only?'즐겨찾기':list.latest?'최근':'';
  if(!label||!list.visible.some(({song})=>song.id===current))return {songs:all,label:'',allowed:undefined};
  const songs=list.visible.map(row=>row.song);
  return {songs,label,allowed:new Set(songs.map(song=>song.id))};
}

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
  return Math.sign(stickY) * strength ** 2 * (16 * lobbyRowHeight);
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
