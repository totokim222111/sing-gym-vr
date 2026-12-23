import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';

const requested:string[]=[];
beforeEach(()=>{
  vi.resetModules();requested.length=0;
  vi.stubGlobal('document',{baseURI:'https://gym.test/'});
  vi.spyOn(GLTFLoader.prototype,'loadAsync').mockImplementation(async url=>{
    requested.push(url.split('/').at(-1)!);
    const scene=new T.Group();scene.add(new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial()));
    return {scene} as unknown as Awaited<ReturnType<GLTFLoader['loadAsync']>>;
  });
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('reads every saved fist shape and falls back to the mechanical hand',async()=>{
  const {readGloveShape}=await import('./models');
  for(const shape of ['mechanical','sport','boxing','gauntlet'])expect(readGloveShape(shape)).toBe(shape);
  for(const other of [undefined,null,'','robot',1])expect(readGloveShape(other)).toBe('mechanical');
});

it('downloads only the chosen fist before play and each other one once',async()=>{
  const {preloadModels,preloadGlove,findGlove}=await import('./models');
  await preloadModels(false,'boxing');
  expect(requested).toEqual(['boxing-glove.glb','deck.glb']);
  expect(findGlove('boxing')).toBeDefined();expect(findGlove('mechanical')).toBeUndefined();
  await preloadGlove('gauntlet');await preloadGlove('gauntlet');
  expect(requested).toEqual(['boxing-glove.glb','deck.glb','steel-gauntlet.glb']);
});
