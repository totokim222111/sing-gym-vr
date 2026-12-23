import { Scene,type Mesh,type MeshBasicMaterial,type Texture } from 'three';
import { createMenu } from './controller';
import { createRecordsStore } from '../records';
import { createFavorites } from '../songs/favorites';
import {housingOptions} from '../objects/orbs/housingRegistry';
import {shellStyles} from '../objects/swords/shells';
import {bladeChoices} from '../objects/swords/blades';
import {gloveShapes} from '../render/models';
import {defaultSettings,stepSetting,settingRows} from './settings';
import { afterEach, expect, it, vi } from 'vitest';
import { Board } from './boards';
import { listScrollbar, listScrollFromThumb, lobbyListBounds, lobbyRowAt, lobbyRowHeightFor, lobbyScrollbarId, lobbySongList } from './lobbySongs';
import { quickScrollbarId } from './quickList';
import { QuickChoices, cycleChoice, drawLobbySongList, lobbyBounds, lobbyHeight, lobbyWidth, makeLobbyListBoard } from './quickChoices';
import type { SongEntry } from './types';

vi.mock('../environments/catalog',async importOriginal=>{
  const catalog=await importOriginal<typeof import('../environments/catalog')>();
  const lake=catalog.environments.find(env=>env.id==='lake')!;
  const environments=Array.from({length:20},(_,i)=>({...lake,id:i===0?'lake':`venue-${i}`,title:`장소 ${i}`}));
  return {...catalog,environments};
});

const songs: SongEntry[] = Array.from({ length: 48 }, (_, index) => ({
  id: `local/${index}`, title: `곡 ${index}`, bpm: 128, duration: 200, charts: { normal: 'chart.json' },
}));

afterEach(() => vi.unstubAllGlobals());

function stubCanvas(){
  const rect = vi.fn(), clip = vi.fn(), fillText = vi.fn();
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({ rect, clip, fillText, measureText: () => ({ width: 48 }), createLinearGradient: () => gradient, createRadialGradient: () => gradient }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  class Canvas {
    getContext() { return ctx; }
  }
  vi.stubGlobal('HTMLCanvasElement', Canvas);
  vi.stubGlobal('document', { baseURI:'http://localhost/', createElement: () => new Canvas() });

  return {rect,clip,fillText};
}

it.each([false, true])('draws clipped hits with global song ids (favorites only: %s)', only => {
  const {rect,clip,fillText}=stubCanvas();
  const parent = new Board(lobbyWidth, lobbyHeight, 'lobby-test', lobbyBounds);
  const board = makeLobbyListBoard(parent);
  const favorites = { ids: new Set(songs.filter((_, index) => index % 2).map(song => song.id)), only };
  const selection = { songId: songs[1].id, difficulty: 'normal' } as const;
  drawLobbySongList(board, lobbySongList(songs, favorites), selection, 45, favorites, () => 'S');

  const { x, y, w, h } = lobbyListBounds;
  expect(rect).toHaveBeenCalledWith(0, 0, w, h);
  expect(clip).toHaveBeenCalledOnce();
  const rows = board.areas.filter(area => area.id.startsWith('song/'));
  const expected = Array.from({ length: 7 }, (_, i) => only ? i * 2 + 1 : i);
  expect(rows.map(row => row.id)).toEqual(expected.map(index => `song/${index}`));
  expect(fillText.mock.calls.filter(([title]) => /^곡 \d+$/.test(title)).map(([title]) => title))
    .toEqual(expected.map(index => songs[index].title));
  expect(rows[0]).toMatchObject({ y: 0, h: 27 });
  expect(rows.at(-1)).toMatchObject({ y: 387, h: 45 });
  expect(rows.every(row => y + row.y >= 92 && y + row.y + row.h <= 524 && x + row.x + row.w === 446)).toBe(true);
  expect(board.areas[0]).toEqual({ id: lobbyScrollbarId, x: 440 - x, y: 0, w: 26, h });
  const pageControls=board.areas.filter(area=>area.id.startsWith('libraryPage/'));
  expect(pageControls.map(a=>a.id)).toEqual(['libraryPage/-1','libraryPage/1']);
  expect(pageControls.every(a=>a.y>=h&&a.y+a.h<=508)).toBe(true);

  drawLobbySongList(board, lobbySongList(songs.slice(0, 3), favorites), selection, 45, favorites, () => null);
  expect(board.areas.map(area => area.id)).toEqual(only ? ['song/1'] : ['song/0', 'song/1', 'song/2']);
  board.dispose();
  parent.dispose();
});

it('draws the empty song library without selectable rows',()=>{
  const {fillText}=stubCanvas();
  const parent=new Board(lobbyWidth,lobbyHeight,'lobby-test',lobbyBounds);
  const board=makeLobbyListBoard(parent);
  const favorites={ids:new Set<string>(),only:false};
  drawLobbySongList(board,lobbySongList([],favorites),{songId:'',difficulty:'normal'},0,favorites,()=>null);
  expect(fillText.mock.calls.some(([label])=>label==='등록된 곡이 없어요')).toBe(true);
  expect(board.areas).toHaveLength(0);
  board.dispose();
  parent.dispose();
});

it('keeps taller favorites rows and their hit areas in the same global song order',()=>{
  const {fillText}=stubCanvas();
  const parent=new Board(lobbyWidth,lobbyHeight,'lobby-test',lobbyBounds);
  const board=makeLobbyListBoard(parent);
  const indices=[1,7,22,43];
  const favorites={ids:new Set(indices.map(index=>songs[index].id)),only:true};
  const list=lobbySongList(songs,favorites);
  drawLobbySongList(board,list,{songId:songs[22].id,difficulty:'normal'},200,favorites,()=>null);
  const height=lobbyRowHeightFor(indices.length);
  expect(board.areas.map(({id,y,h})=>[id,y,h])).toEqual(indices.map((index,i)=>[`song/${index}`,i*height,height]));
  for(const {id,y,h} of board.areas){
    const row=lobbyRowAt(y+h/2,0,indices.length);
    expect(id).toBe(`song/${list.visible[row].index}`);
    expect(fillText.mock.calls.some(([title])=>title===list.visible[row].song.title)).toBe(true);
  }
  board.dispose();parent.dispose();
});

it('fits all five interactive quick choices inside the 928 px strip',()=>{
  stubCanvas();
  vi.stubGlobal('Image',class{async decode(){}});
  const quick=new QuickChoices();
  const choices={venue:'lake',coach:'random',mood:'day',housing:'core',gear:'mechanical'} as const;
  quick.update(choices,0,true);
  const areas=quick.strip.areas;
  expect(areas).toHaveLength(15);
  for(const kind of ['venue','mood','coach','housing','gear']){
    for(const id of ['quickList/'+kind,'quickStep/'+kind+'/-1','quickStep/'+kind+'/1'])
      expect(areas.some(a=>a.id===id)).toBe(true);
  }
  expect(areas.every(a=>a.x>=5&&a.x+a.w<=933)).toBe(true);
  const board=new Board(lobbyWidth,lobbyHeight,'list',lobbyBounds);
  quick.drawList(board,'housing',choices,0);
  const picks=board.areas.filter(a=>a.id.startsWith('quickPick/'));
  expect(picks.map(a=>a.id.split('/')[2])).toEqual(housingOptions.map(h=>h.id));
  expect(picks.every(a=>a.y+a.h<=lobbyHeight)).toBe(true);
  // The cones of dual sword stay on the board as well.
  quick.drawList(board,'housing',{...choices,mode:'sword',housing:'steel',gear:'beam'},0);
  const cones=board.areas.filter(a=>a.id.startsWith('quickPick/'));
  expect(cones.map(a=>a.id.split('/')[2])).toEqual(['random',...shellStyles]);
  expect(cones.every(a=>a.y>=100&&a.y+a.h<=773)).toBe(true);
  // The strip steps through fists in boxing and blades in dual sword; neither has a random entry.
  for(const [mode,gear,ids] of [['boxing','mechanical',gloveShapes],['sword','beam',bladeChoices]] as const){
    quick.drawList(board,'gear',{...choices,mode,gear},0);
    expect(board.areas.filter(a=>a.id.startsWith('quickPick/')).map(a=>a.id.split('/')[2])).toEqual([...ids]);
    let id:string=gear;
    for(const expected of [...ids.slice(1),gear])expect(id=cycleChoice('gear',id,1,mode==='sword')).toBe(expected);
  }
  board.dispose();quick.strip.dispose();quick.dispose();
});

it('draws all 20 venues and the random choice with hit areas clipped to the board',()=>{
  const {rect,clip}=stubCanvas();
  const quick=new QuickChoices();
  const board=new Board(lobbyWidth,lobbyHeight,'venue-list',lobbyBounds);
  const choices={venue:'venue-19',coach:'random',mood:'day',housing:'core',gear:'mechanical'} as const;
  const layout=quick.listLayout('venue',choices),{bounds,content,height}=layout;
  const thumb=listScrollbar(0,content,bounds.h)!;
  const last='quickPick/venue/venue-19';
  quick.drawList(board,'venue',choices,quick.listStart('venue',choices,layout));
  expect(board.areas.find(area=>area.id===last)?.h).toBeCloseTo(height);
  expect(rect).toHaveBeenCalledWith(bounds.x,bounds.y,bounds.w,bounds.h);
  expect(clip).toHaveBeenCalled();
  const back=board.areas.find(area=>area.id==='quickBack');
  const reachable=new Set<string>();
  for(let step=0;step<=20;step++){
    const offset=listScrollFromThumb((bounds.h-thumb.height)*step/20,content,bounds.h);
    quick.drawList(board,'venue',choices,offset);
    expect(board.areas.find(area=>area.id==='quickBack')).toEqual(back);
    expect(board.areas.some(area=>area.id===quickScrollbarId)).toBe(true);
    const frame=board.silhouette;
    for(const area of board.areas){
      expect(area.x).toBeGreaterThanOrEqual(frame.x);
      expect(area.x+area.w).toBeLessThanOrEqual(frame.x+frame.w);
      expect(area.y).toBeGreaterThanOrEqual(frame.y);
      expect(area.y+area.h).toBeLessThanOrEqual(frame.y+frame.h);
      if(area.id.startsWith('quickPick/')){
        expect(area.y).toBeGreaterThanOrEqual(bounds.y);
        expect(area.y+area.h).toBeLessThanOrEqual(bounds.y+bounds.h);
        if(area.h===height)reachable.add(area.id);
      }
    }
  }
  expect(reachable.size).toBe(21);
  expect(reachable.has(last)).toBe(true);
  board.dispose();quick.strip.dispose();quick.dispose();
});

it('cycles registry titles and random in both directions in settings and the lobby',()=>{
  for(const art of ['new','legacy'] as const){
    const settings={...defaultSettings,art,housing:'random'};
    const row=settingRows('other',settings).find(r=>r.key==='housing')!;
    for(const {id,title} of housingOptions){
      expect(settings.housing).toBe(id);
      expect('format' in row&&row.format(settings)).toBe(title);
      const next=stepSetting(settings,'housing',1).housing!;
      expect(next).toBe(cycleChoice('housing',id,1));
      expect(stepSetting({...settings,housing:next},'housing',-1).housing).toBe(id);
      settings.housing=next;
    }
    expect(settings.housing).toBe('random');
  }
});

it('keeps keyboard focus, paging and favourites aligned with playable global indices',async()=>{
  stubCanvas();
  vi.stubGlobal('FontFace',class{async load(){return this;}});
  Object.assign(document,{fonts:{add(){},delete(){}}});
  vi.stubGlobal('Image',class{decode(){return new Promise(()=>{});}});
  vi.stubGlobal('Audio',class{pause(){} removeAttribute(){} load(){}});
  const imported:SongEntry['imported']={kind:'osu',id:'',url:'',mapper:'A',levels:{sword:{},boxing:{}}};
  const library=songs.map((song,i)=>({...song,charts:i===1?{}:{easy:'e',hard:'h'},imported:[2,33].includes(i)?imported:undefined}));
  const favorites=createFavorites(null);
  const menu=createMenu({
    scene:new Scene(),eyeHeight:()=>1.65,songs:library,records:createRecordsStore(null),favorites,
    profile:()=>({...defaultSettings}),lobbyChoices:()=>({mode:'boxing',venue:'lake',mood:'day',coach:'random',housing:'steel',gear:'beam'}),
    previewAvailable:()=>false,loadChart:()=>{throw Error('Unexpected chart load');},inputs:()=>[],haptic:()=>{},
  });
  const controls=menu as unknown as {activate(id:string):void;lobbyOffset:number};
  try{
    await menu.ready;
    menu.primeLobby({songId:songs[0].id,difficulty:'easy'});
    controls.activate('libraryPage/1');
    expect(controls.lobbyOffset).toBe(lobbyListBounds.h);
    expect(menu.selected.songId).toBe(songs[0].id);
    controls.activate('libraryPage/-1');
    expect(controls.lobbyOffset).toBe(0);
    expect(menu.lobbyKey('ArrowDown')).toBe(true);
    expect(menu.selected.songId).toBe(songs[2].id);
    menu.lobbyKey('ArrowRight');
    expect(menu.selected.difficulty).toBe('hard');
    menu.lobbyKey('KeyF');
    expect(menu.lobbyKey('KeyF',true)).toBe(false);
    menu.lobbyKey('PageDown');
    expect(menu.selected.songId).toBe(songs[8].id);
    controls.activate('favoritesOnly');
    expect(menu.selected.songId).toBe(songs[2].id);
    expect(favorites.only).toBe(true);
    menu.lobbyKey('KeyF');
    expect(favorites.only).toBe(false);
    menu.lobbyKey('End');
    expect(menu.selected.songId).toBe(songs.at(-1)!.id);
    expect(menu.lobbyKey('KeyI')).toBe(true);
    expect(menu.selected.songId).toBe(songs[2].id);
    menu.lobbyKey('KeyF');
    menu.lobbyKey('End');
    expect(menu.selected.songId).toBe(songs[33].id);
    controls.activate('randomSong');
    expect(menu.selected.songId).toBe(songs[2].id);
    expect(favorites.ids.has(songs[2].id)).toBe(true);
    menu.lobbyKey('KeyF');
    expect(favorites.ids.size).toBe(0);
    controls.activate('allSongs');
    menu.lobbyKey('End');
    expect(menu.selected.songId).toBe(songs.at(-1)!.id);
    favorites.toggle(songs[1].id,true);
    menu.showSelect();
    expect(favorites.only).toBe(false);
    expect(menu.selected.songId).toBe(songs.at(-1)!.id);
    menu.fold(0);
    expect(menu.lobbyKey('Enter')).toBe(false);
  }finally{menu.dispose();}
});

it('rebuilds settled alternate-mode pages for a changed library, selection and shown settings without switching',async()=>{
  const {fillText}=stubCanvas();
  vi.stubGlobal('FontFace',class{async load(){return this;}});
  Object.assign(document,{fonts:{add(){},delete(){}}});
  vi.stubGlobal('Image',class{decode(){return new Promise(()=>{});}});
  vi.stubGlobal('Audio',class{pause(){} removeAttribute(){} load(){}});
  const boxing=songs.slice(0,3).map(song=>({...song,charts:{...song.charts,hard:'hard.json'}}));
  let sword=boxing.map(song=>({...song,stats:{normal:{notes:40,hpm:20,peakHPM:30,kcalPerKg:1}}}));
  let weight=65;
  let housing='steel';
  const records=createRecordsStore(null);
  const selectMode=vi.fn();
  const menu=createMenu({
    scene:new Scene(), eyeHeight:()=>1.65, songs:boxing, modeSongs:()=>sword,
    profile:()=>({...defaultSettings,weight}), records,
    lobbyChoices:(mode='boxing')=>({mode,venue:'lake',mood:'day',coach:'random',housing,gear:'mechanical'}),
    selectMode, previewAvailable:()=>false, loadChart:()=>{throw Error('불필요한 채보 요청');}, inputs:()=>[], haptic:()=>{},
  });
  try{
    await menu.ready;
    menu.primeLobby({songId:boxing[0].id,difficulty:'normal'});
    const initial=menu.root.getObjectByName('menu:lobby-song-list')!;
    const currentMap=(initial as Mesh<never,MeshBasicMaterial>).material.map;
    const uploads:string[]=[];
    const upload=(texture:Texture)=>uploads.push(texture.name);
    const ready=()=>menu.prepareModePanels('sword',upload,false);
    const finish=()=>{
      let done=false;
      for(let i=0;!done&&i<100;i++)done=menu.prepareModePanels('sword',upload);
      expect(done).toBe(true);
      expect((initial as Mesh<never,MeshBasicMaterial>).material.map).toBe(currentMap);
      expect(selectMode).not.toHaveBeenCalled();
    };
    expect(ready()).toBe(false);
    finish();
    expect(uploads).toEqual(expect.arrayContaining(['menu:lobby-song-list','menu:song-selection','menu:quick-choices']));
    uploads.length=0;
    const changedTitle='교체한 곡';
    sword=sword.map((song,i)=>i===0?{...song,title:changedTitle}:song);
    expect(ready()).toBe(false);
    finish();
    expect(fillText.mock.calls.some(([title])=>title===changedTitle)).toBe(true);
    expect(uploads).toEqual(['menu:lobby-song-list','menu:song-selection']);
    uploads.length=0;
    weight=72;
    housing='stone';
    expect(ready()).toBe(false);
    finish();
    expect(uploads).toEqual(['menu:song-selection','menu:quick-choices']);
    expect(fillText.mock.calls.some(([text])=>text==='72.0')).toBe(true);

    uploads.length=0;
    const controls=menu as unknown as {activate(id:string):void};
    controls.activate('song/1');
    controls.activate('difficulty/hard');
    expect(menu.selected).toEqual({songId:boxing[1].id,difficulty:'hard'});
    expect(ready()).toBe(false);
    finish();
    expect(uploads).toEqual(['menu:lobby-song-list','menu:song-selection']);
  }finally{menu.dispose();}
});
