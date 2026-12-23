import * as T from 'three';
import {beforeEach,expect,it,vi} from 'vitest';
import type {GloveShape} from '../../render/models';
import {Gloves} from './gloves';

const loaded=new Map<GloveShape,{geometry:T.BufferGeometry}>();
let compiled!:()=>void;
vi.mock('./common',()=>({HAND_COLORS:['#3fd6b0','#ff7a59'],additive:(color:string,opacity=1)=>new T.MeshBasicMaterial({color,opacity,transparent:true})}));
vi.mock('../../render/models',()=>({findGlove:(shape:GloveShape)=>loaded.get(shape)}));
vi.mock('../../render/modeWarm',()=>({warmModeMeshes:function*(){yield;yield new Promise<void>(resolve=>{compiled=resolve;});yield;}}));

const names={mechanical:'mechanical-fist',sport:'fitted-sport-glove',boxing:'boxing-glove',gauntlet:'steel-gauntlet'};
function load(shape:GloveShape){
  const geometry=new T.BoxGeometry(.1,.08,.12);
  geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count*4).fill(1),4));
  loaded.set(shape,{geometry});
}
const visible=(gloves:Gloves)=>gloves.roots.map(root=>root.children[0].children.filter(mesh=>mesh.visible).map(mesh=>mesh.name));
const both=(shape:GloveShape)=>[[names[shape]],[names[shape]]];
function draw(gloves:Gloves){
  for(const root of gloves.roots)for(const mesh of root.children[0].children as T.Mesh[])
    if(mesh.visible)mesh.onAfterRender({} as T.WebGLRenderer,new T.Scene(),new T.Camera(),mesh.geometry,mesh.material as T.Material,new T.Group());
}
beforeEach(()=>loaded.clear());

it('shows a loaded shape at once before the hands are first drawn',()=>{
  const gloves=new Gloves(new T.Group());
  for(const shape of ['mechanical','sport','boxing','gauntlet'] as const){
    load(shape);gloves.setArt('new',shape);expect(visible(gloves)).toEqual(both(shape));
  }
});

it('keeps the current hand on screen until the next shape is downloaded and compiled',async()=>{
  const gloves=new Gloves(new T.Group()),camera=new T.PerspectiveCamera();
  load('mechanical');gloves.setArt('new','mechanical');draw(gloves);
  gloves.setArt('new','boxing');expect(visible(gloves)).toEqual(both('mechanical'));
  load('boxing');gloves.setArt('new','boxing');
  for(let i=0;i<5;i++){gloves.update(i/72,camera);expect(visible(gloves)).toEqual(both('mechanical'));}
  compiled();await Promise.resolve();
  gloves.update(1,camera);gloves.update(1.02,camera);
  expect(visible(gloves)).toEqual(both('boxing'));
  // A change of mind drops the shape still being prepared.
  load('gauntlet');gloves.setArt('new','gauntlet');gloves.update(1.03,camera);gloves.setArt('new','boxing');
  for(let i=0;i<5;i++)gloves.update(1.04+i/72,camera);
  expect(visible(gloves)).toEqual(both('boxing'));
});

it('flashes and kicks the new shapes on a hit',()=>{
  const gloves=new Gloves(new T.Group()),camera=new T.PerspectiveCamera();
  for(const shape of ['boxing','gauntlet'] as const){
    load(shape);gloves.setArt('new',shape);gloves.hit('L',2);gloves.update(2,camera);
    const fit=gloves.roots[0].children[0],mesh=fit.children.find(child=>child.visible) as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
    expect(mesh.material.uniforms.strike.value).toBeCloseTo(.93);expect(fit.scale.x).toBeCloseTo(1.12);
    gloves.update(2.2,camera);expect(mesh.material.uniforms.strike.value).toBe(0);expect(fit.scale.x).toBe(1);
  }
});
