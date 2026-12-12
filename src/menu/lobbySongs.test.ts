import { expect, it } from 'vitest';
import {
  clampLobbyScroll, ensureLobbyRowVisible, lobbyContentHeight, lobbyListBounds, lobbyRowAt, lobbyRowHeightFor,
  lobbyScrollbar, lobbyScrollFromThumb, lobbySongList, lobbyStickDelta, lobbyStickVelocity, sourceLabel, stepOrder, workoutLibrary,
} from './lobbySongs';
import type { SongEntry } from './types';

const songs: SongEntry[] = Array.from({ length: 7 }, (_, index) => ({
  id: `local/${index}`, title: `곡 ${index}`, bpm: 120, duration: 90, charts: { normal: 'chart.json' },
}));

it('keeps the original level names separate per mode in the imported view',()=>{
  const imported:SongEntry['imported']={kind:'osu',id:'',url:'',mapper:'A',levels:{
    sword:{normal:{from:'Insane',kind:'as-is',kept:.9}},
    boxing:{normal:{from:'Hard',kind:'thinned',kept:.5},easy:{from:'auto',kind:'auto',kept:0}},
  }};
  const map={...songs[1],imported};
  const fav={ids:new Set<string>(),only:false};
  const view=lobbySongList([songs[0],map,songs[2],{...songs[3],imported,bpm:142}],fav,{showImports:true,order:'fast'});
  expect(view.imports).toBe(true);
  expect(view.visible.map(row=>row.index)).toEqual([3,1]);
  expect(sourceLabel(map,'sword','normal')).toBe('osu! · 원본 Insane');
  expect(sourceLabel(map,'boxing','normal')).toBe('osu! · 간소화 Hard');
  expect(sourceLabel(map,'boxing','easy')).toBe('osu! · 자동 채보');
  expect(sourceLabel(songs[0],'boxing','easy')).toBeUndefined();
  const empty=lobbySongList([songs[0],{...map,charts:{}}],fav,{showImports:true});
  expect(empty.hasImports).toBe(false);
  expect(empty.visible).toHaveLength(2);
});

it('keeps imports, favorites and recent lists for subsequent songs but never restricts a direct launch',()=>{
  const imported:SongEntry['imported']={kind:'osu',id:'',url:'',mapper:'A',levels:{sword:{},boxing:{}}};
  const library=[songs[0],{...songs[1],imported},{...songs[2],imported},songs[3]];
  const ids=new Set([songs[0].id,songs[1].id]);
  const fav={ids,only:false};
  const maps=lobbySongList(library,fav,{showImports:true});
  expect(workoutLibrary(maps,library,songs[1].id)).toMatchObject({
    label:'외부 맵',allowed:new Set([songs[1].id,songs[2].id]),songs:library.slice(1,3),
  });
  expect(workoutLibrary(maps,library,songs[0].id)).toEqual({songs:library,label:'',allowed:undefined});
  const favorites=workoutLibrary(lobbySongList(library,{ids,only:true}),library,songs[1].id);
  expect(favorites.allowed).toEqual(ids);
  expect(favorites.label).toBe('즐겨찾기');
  const recent=workoutLibrary(lobbySongList(library,fav,{recent:[songs[0].id],showRecent:true}),library,songs[0].id);
  expect(recent.songs).toEqual([songs[0]]);
  expect(recent.label).toBe('최근');
  expect(workoutLibrary(lobbySongList(library,fav),library,songs[0].id).songs).toBe(library);
});

it('filters present favorites in library order with their global indices', () => {
  const ids = new Set(['missing', songs[6].id, songs[1].id]);
  expect(lobbySongList(songs, { ids, only: true })).toEqual({
    visible: [{ song: songs[1], index: 1 }, { song: songs[6], index: 6 }], hasFavorites: true, only: true, latest:false, order:'library', hasRecent:false,hasImports:false,imports:false,total:7,
  });
  expect(lobbySongList(songs, { ids, only: false }).visible.map(entry => entry.song)).toEqual(songs);
  expect(lobbySongList(songs, { ids: new Set(['missing']), only: true })).toMatchObject({
    visible: songs.map((song, index) => ({ song, index })), hasFavorites: false, only: false,
  });
});

it('clamps to the content edges and resets when the list fits', () => {
  expect(lobbyContentHeight(106)).toBe(7632);
  expect(clampLobbyScroll(-15, 106)).toBe(0);
  expect(clampLobbyScroll(100, 106)).toBe(100);
  expect(clampLobbyScroll(9000, 106)).toBe(7200);
  expect(clampLobbyScroll(9000, 0)).toBe(0);
  expect(clampLobbyScroll(9000, 6)).toBe(0);
});

it('grows rows only while all songs fit, up to the sparse-list cap', () => {
  expect(lobbyContentHeight(0)).toBe(0);
  for (const count of [1, 2, 3, 4]) expect(lobbyRowHeightFor(count)).toBe(94);
  expect(lobbyRowHeightFor(5)).toBe(86);
  expect(lobbyRowHeightFor(6)).toBe(72);
  expect(lobbyRowHeightFor(7)).toBe(72);
  expect(lobbyRowHeightFor(8)).toBe(72);
  expect(lobbyRowHeightFor(106)).toBe(72);
  for (let count = 1; count <= 6; count++) expect(lobbyContentHeight(count)).toBeLessThanOrEqual(lobbyListBounds.h);
});

it('keeps a fully visible selection steady and reveals a clipped row a third from the top', () => {
  expect(ensureLobbyRowVisible(301, 8, 106)).toBe(301);
  expect(ensureLobbyRowVisible(301, 4, 106)).toBeCloseTo(288 - 432 / 3);
  expect(ensureLobbyRowVisible(301, 26, 106)).toBeCloseTo(1872 - 432 / 3);
  expect(ensureLobbyRowVisible(300, 0, 106)).toBe(0);
  expect(ensureLobbyRowVisible(0, 105, 106)).toBe(7200);
  expect(ensureLobbyRowVisible(500, -1, 2)).toBe(0);
});

it('maps viewport y to a visible row, including partial rows and excluding blank space', () => {
  expect(lobbyRowAt(-1, 45, 106)).toBe(-1);
  expect(lobbyRowAt(0, 45, 106)).toBe(0);
  expect(lobbyRowAt(26.99, 45, 106)).toBe(0);
  expect(lobbyRowAt(27, 45, 106)).toBe(1);
  expect(lobbyRowAt(431.99, 45, 106)).toBe(6);
  expect(lobbyRowAt(432, 45, 106)).toBe(-1);
  expect(lobbyRowAt(93.99, 0, 3)).toBe(0);
  expect(lobbyRowAt(94, 0, 3)).toBe(1);
  expect(lobbyRowAt(281.99, 0, 3)).toBe(2);
  expect(lobbyRowAt(282, 0, 3)).toBe(-1);
});

it('uses a quadratic stick curve and integrates the same distance at different frame rates', () => {
  for (const y of [-.18, -.1, 0, .1, .18]) expect(lobbyStickVelocity(y)).toEqual(0);
  expect(lobbyStickVelocity(.59)).toBeCloseTo(288);
  expect(lobbyStickVelocity(-.59)).toBeCloseTo(-288);
  expect(lobbyStickVelocity(1)).toBe(1152);
  expect(lobbyStickVelocity(-1)).toBe(-1152);
  for (const fps of [30, 72, 120]) {
    let offset = 0;
    for (let i = 0; i < fps; i++) offset = clampLobbyScroll(offset + lobbyStickDelta(.59, 1 / fps), 106);
    expect(offset).toBeCloseTo(288);
  }
});

it('sizes and moves the thumb proportionally and maps its drag back to the scroll range', () => {
  const view = lobbyListBounds.h;
  const proportional = view * view / 3600;
  expect(lobbyScrollbar(0, 6)).toBeUndefined();
  expect(lobbyScrollbar(0, 50)).toEqual({ y: 0, height: proportional });
  expect(lobbyScrollbar(1584, 50)).toEqual({ y: (view - proportional) / 2, height: proportional });
  expect(lobbyScrollbar(3168, 50)).toEqual({ y: view - proportional, height: proportional });
  expect(lobbyScrollbar(0, 1000)?.height).toBe(36);
  expect(lobbyScrollFromThumb((view - proportional) / 2, 50)).toBeCloseTo(1584);
  expect(lobbyScrollFromThumb(-30, 106)).toBe(0);
  expect(lobbyScrollFromThumb(view, 106)).toBe(7200);
  expect(lobbyScrollFromThumb(view, 6)).toBe(0);
});

it('sorts by duration and tempo, preserving global indices, tie order and the host library',()=>{
  const records=songs.slice(0,4).map((s,i)=>({...s,duration:[165,90,90,200][i],bpm:[120,136,85,95][i]}));
  const fav={ids:new Set([records[2].id,records[0].id]),only:false};
  const order=(v:Parameters<typeof lobbySongList>[2])=>lobbySongList(records,fav,v).visible.map(e=>e.index);
  expect(order({order:'short'})).toEqual([1,2,0,3]);
  expect(order({order:'slow'})).toEqual([2,3,0,1]);
  expect(order({order:'fast'})).toEqual([1,0,3,2]);
  expect(order({order:'library'})).toEqual([0,1,2,3]);
  expect(stepOrder('fast')).toBe('library');
  expect(records.map(s=>s.id)).toEqual(songs.slice(0,4).map(s=>s.id));
  const recent=[records[3].id,records[1].id,records[3].id,'gone'];
  expect(order({recent,showRecent:true,order:'short'})).toEqual([3,1]);
  expect(order({recent:['gone'],showRecent:true})).toEqual([0,1,2,3]);
  fav.only=true;
  expect(order({recent,showRecent:true,order:'short'})).toEqual([2,0]);
});
