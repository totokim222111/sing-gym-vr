import {readFile, stat} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {afterEach, expect, it, vi} from 'vitest';
import {ambientBackdropAsset} from '../flow/backdrop';
import {environments} from './catalog';
import {environments as registeredEnvironments, loadEnvironment} from './registry';
import {sceneryAssets} from './prefetchAssets';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('lists every registered venue in the catalog and prefetch manifest',()=>{
  const catalogIds=environments.map(({id})=>id).sort();
  expect(registeredEnvironments.map(({id})=>id).sort()).toEqual(catalogIds);
  expect(Object.keys(sceneryAssets).sort()).toEqual(catalogIds);
});

it.each(environments)('$id prefetch exactly covers runtime assets and lobby thumbnails',async ({id,thumb,fixedMood})=>{
  const requested = new Set<string>();
  vi.stubGlobal('document',{
    baseURI:'http://localhost/play.html',
    createElement:()=>({getContext:()=>({drawImage(){}})}),
  });
  const record = (url:string) => {
    const path = new URL(url,document.baseURI).pathname.slice(1);
    requested.add(path);
    return path;
  };
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((url,onLoad)=>{
    record(url);
    const texture = new T.Texture({width:1,height:1} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(texture));
    return texture;
  });
  vi.spyOn(T.ImageLoader.prototype,'loadAsync').mockImplementation(async url=>{
    record(url);
    return {} as HTMLImageElement;
  });
  vi.stubGlobal('fetch',async (url:URL)=>{
    return new Response(Uint8Array.from(await readFile('public/'+record(url.href))));
  });
  vi.spyOn(GLTFLoader.prototype,'loadAsync').mockImplementation(async function(this:GLTFLoader,url){
    const bytes=await readFile('public/'+record(url));
    return this.parseAsync(Uint8Array.from(bytes).buffer,'');
  });

  for(const mood of fixedMood?[fixedMood]:['day','night']){
    const scene = new T.Scene(), camera = new T.PerspectiveCamera();
    scene.userData.mood=mood;
    const env = loadEnvironment(id,{scene,quality:'high'});
    try{
      env.update(0,0,camera);
      await env.ready;
      env.update(1,0,camera);
    }finally{env.dispose();}
  }
  if(!thumb)throw Error(id+' is missing a catalog thumbnail');
  requested.add(thumb);
  if(!fixedMood)requested.add('environments/'+id+'/thumb-night.webp');
  const ambient=ambientBackdropAsset(id);
  if(ambient)requested.add(ambient);

  const files=sceneryAssets[id];
  expect([...files].sort()).toEqual([...requested].sort());
  for(const path of files)expect((await stat('public/'+path)).isFile(),path).toBe(true);
});
