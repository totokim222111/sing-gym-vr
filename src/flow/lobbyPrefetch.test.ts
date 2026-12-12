import { afterEach, expect, it, vi } from 'vitest';
import { LobbyPrefetch } from './lobbyPrefetch';
import type { SongEntry } from '../songs/library';
vi.mock('../environments/prefetchAssets',()=>({sceneryAssets:{}}));

afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const base='https://example.test/';
const song:SongEntry={id:'song',title:'song',source:'bundled',artist:'artist',audioUrl:base+'a.ogg',duration:20,bpm:120,
  mode:'boxing',difficulties:['hard'],chartUrl:{hard:'notes.json',normal:undefined,easy:undefined}};
const choices={venue:'random',mood:'random',coach:'random',housing:'steel'} as const;
function setup(){
  vi.useFakeTimers();
  vi.stubGlobal('document',{baseURI:base});
  vi.stubGlobal('location',new URL(base));
  vi.stubGlobal('window',globalThis);
  const fetch=vi.fn(async()=>new Response('[]'));
  vi.stubGlobal('fetch',fetch);
  return {p:new LobbyPrefetch(),fetch};
}

it('revalidates a reused chart filename and shares only a completed fetch within this page',async()=>{
  const {p,fetch}=setup();
  expect(p.chartCache(base+'notes.json')).toBe('no-cache');
  expect(p.chartCache('blob:x')).toBe('force-cache');
  p.select(song,'hard',choices);
  await vi.advanceTimersByTimeAsync(1010);
  expect(fetch).toHaveBeenNthCalledWith(1,base+'notes.json',expect.objectContaining({cache:'no-cache'}));
  expect(fetch).toHaveBeenNthCalledWith(2,base+'a.ogg',expect.objectContaining({cache:'force-cache'}));
  expect(p.chartCache(base+'notes.json')).toBe('force-cache');
  p.select({...song,mode:'sword',chartUrl:{...song.chartUrl,hard:base+'sword.json'}},'hard',choices);
  await vi.advanceTimersByTimeAsync(1010);
  expect(fetch).toHaveBeenNthCalledWith(3,base+'sword.json',expect.objectContaining({cache:'no-cache'}));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(new LobbyPrefetch().chartCache(base+'notes.json')).toBe('no-cache');
});

it('never trusts an old copy when a lobby prefetch fails or is interrupted',async()=>{
  const {p,fetch}=setup();
  fetch.mockResolvedValueOnce(new Response('no',{status:503}));
  p.select(song,'hard',choices);
  await vi.advanceTimersByTimeAsync(1010);
  expect(p.chartCache(base+'notes.json')).toBe('no-cache');
  p.cancel();
  fetch.mockImplementationOnce(async()=>{
    p.cancel();
    return new Response('unfinished');
  });
  p.select(song,'hard',choices);
  await vi.advanceTimersByTimeAsync(1010);
  expect(p.chartCache(base+'notes.json')).toBe('no-cache');
});
