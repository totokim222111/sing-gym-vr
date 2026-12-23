import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

export type ArtMode = 'new' | 'legacy';
export const readArtMode = (value: unknown): ArtMode => value === 'legacy' ? 'legacy' : 'new';
export const gloveShapes = ['mechanical','sport','boxing','gauntlet'] as const;
export type GloveShape = typeof gloveShapes[number];
export const gloveLabels: Record<GloveShape,string> = {mechanical:'기계팔',sport:'스포츠 장갑',boxing:'복싱 글러브',gauntlet:'강철 건틀릿'};
export const readGloveShape = (value: unknown): GloveShape => gloveShapes.find(shape=>shape===value) ?? 'mechanical';
type ModelName = 'mechanical-hand' | 'glove' | 'boxing-glove' | 'steel-gauntlet' | 'deck' | 'lake-near' | 'lake-isles';
interface ModelMesh {
  geometry: T.BufferGeometry;
  map: T.Texture | null;
}
const cache = new Map<ModelName, ModelMesh>();
const downloads = new Map<ModelName,Promise<void>>();
const url = (name: string) => new URL(`models/${name}`, document.baseURI).href;

const gloveModels: Record<GloveShape,ModelName> = {
  mechanical:'mechanical-hand',sport:'glove',boxing:'boxing-glove',gauntlet:'steel-gauntlet',
};

export const findModel = (name: ModelName) => cache.get(name);
export const findGlove = (shape: GloveShape) => cache.get(gloveModels[shape]);

async function loadObject(loader: GLTFLoader, name: ModelName) {
  const gltf = await loader.loadAsync(url(name+'.glb'));
  let model: T.Mesh<T.BufferGeometry,T.MeshBasicMaterial|T.MeshStandardMaterial> | undefined;
  gltf.scene.traverse(node => { if (node instanceof T.Mesh && !model) model = node; });
  if (!model || Array.isArray(model.material) || !model.geometry.hasAttribute('position')) return;
  gltf.scene.updateMatrixWorld(true);
  for(const name of ['position','normal']){
    const source=model.geometry.getAttribute(name);
    if(!source||source instanceof T.BufferAttribute&&source.array instanceof Float32Array)continue;
    const expanded=new T.Float32BufferAttribute(source.count*3,3);
    for(let i=0;i<source.count;i++)expanded.setXYZ(i,source.getX(i),source.getY(i),source.getZ(i));
    model.geometry.setAttribute(name,expanded);
  }
  model.geometry.applyMatrix4(model.matrixWorld);
  cache.set(name,{geometry:model.geometry,map:model.material.map});
}

/** Cache each optional asset independently, including hands requested in the XR lobby. */
function preload(names:ModelName[]):Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return Promise.allSettled(names.map(name=>{
    let pending=downloads.get(name);
    if(!pending){pending=loadObject(loader,name);downloads.set(name,pending);}
    return pending;
  })).then(()=>{});
}

export function preloadGlove(shape:GloveShape){
  return preload([gloveModels[shape]]);
}

/** Pass the hand in use so the others stay on the server until they are chosen. */
export function preloadModels(includeLegacyLake=true,shape?:GloveShape) {
  const names:ModelName[]=[...shape?[gloveModels[shape]]:['glove','mechanical-hand'] as const,'deck'];
  if(includeLegacyLake)names.push('lake-near','lake-isles');
  return preload(names);
}
