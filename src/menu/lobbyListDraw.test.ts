import {housingOptions} from '../objects/orbs/housingRegistry';
import {defaultSettings,stepSetting,settingRows} from './settings';
import { afterEach, expect, it, vi } from 'vitest';
import { Board } from './boards';
import { listScrollbar, listScrollFromThumb, lobbyListBounds, lobbyScrollbarId, lobbySongList } from './lobbySongs';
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
  const ctx = new Proxy({ rect, clip, fillText, measureText: () => ({ width: 48 }), createLinearGradient: () => gradient }, {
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
  const expected = Array.from({ length: 18 }, (_, i) => only ? (i + 1) * 2 + 1 : i + 1);
  expect(rows.map(row => row.id)).toEqual(expected.map(index => `song/${index}`));
  expect(fillText.mock.calls.filter(([title]) => /^곡 \d+$/.test(title)).map(([title]) => title))
    .toEqual(expected.map(index => songs[index].title));
  expect(rows[0]).toMatchObject({ y: 0, h: 15 });
  expect(rows.at(-1)).toMatchObject({ y: 495, h: 13 });
  expect(rows.every(row => y + row.y >= 92 && y + row.y + row.h <= 600 && x + row.x + row.w === 446)).toBe(true);
  expect(board.areas[0]).toEqual({ id: lobbyScrollbarId, x: 440 - x, y: 0, w: 26, h });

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

it('fits all four interactive quick choices inside the 928 px strip',()=>{
  stubCanvas();
  vi.stubGlobal('Image',class{async decode(){}});
  const quick=new QuickChoices();
  const choices={venue:'lake',coach:'random',mood:'day',housing:'core'} as const;
  quick.update(choices,0,true);
  const areas=quick.strip.areas;
  expect(areas).toHaveLength(12);
  for(const kind of ['venue','mood','coach','housing']){
    for(const id of ['quickList/'+kind,'quickStep/'+kind+'/-1','quickStep/'+kind+'/1'])
      expect(areas.some(a=>a.id===id)).toBe(true);
  }
  expect(areas.every(a=>a.x>=5&&a.x+a.w<=933)).toBe(true);
  const board=new Board(lobbyWidth,lobbyHeight,'list',lobbyBounds);
  quick.drawList(board,'housing',choices,0);
  const picks=board.areas.filter(a=>a.id.startsWith('quickPick/'));
  expect(picks.map(a=>a.id.split('/')[2])).toEqual(housingOptions.map(h=>h.id));
  expect(picks.every(a=>a.y+a.h<=lobbyHeight)).toBe(true);
  board.dispose();quick.strip.dispose();quick.dispose();
});

it('draws all 20 venues and the random choice with hit areas clipped to the board',()=>{
  const {rect,clip}=stubCanvas();
  const quick=new QuickChoices();
  const board=new Board(lobbyWidth,lobbyHeight,'venue-list',lobbyBounds);
  const choices={venue:'venue-19',coach:'random',mood:'day',housing:'core'} as const;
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
