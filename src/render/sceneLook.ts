import {copyMood,moodUniforms,nightPalette} from './mood';
import * as T from 'three';

export interface LightingPalette {
  deck?: {material:'hull'|'timber'|'stone'; pigment:string; ring:string};
  direction: readonly [number, number, number];
  key: string;
  sky: string;
  ground: string;
  rim: string;
  fog: string;
}

export type LookQuality = 'low' | 'mid' | 'high';
export type FloorHeight = (x: number, z: number) => number | undefined;

export const daylight: LightingPalette = {
  direction: [-.45, .72, -.5], key: '#fff1d7', sky: '#d9ebff',
  ground: '#a39ac2', rim: '#a8dfff', fog: '#dff3ff',
};

export function lightingUniforms(palette = daylight) {
  return {
    ...moodUniforms(),
    lookProbe: {value: null as T.Texture|null}, useProbe:{value:0}, authoredNightProbe:{value:0},
    lookKeyDirection: {value: new T.Vector3(...palette.direction).normalize()},
    lookKey: {value: new T.Color(palette.key)},
    lookSky: {value: new T.Color(palette.sky)},
    lookGround: {value: new T.Color(palette.ground)},
    lookRim: {value: new T.Color(palette.rim)},
  };
}

interface SceneLook {
  lighting: ReturnType<typeof lightingUniforms>;
  palette: LightingPalette;
  quality: LookQuality;
  floor?: FloorHeight;
}

const fallback: SceneLook = {lighting: lightingUniforms(), palette: daylight, quality: 'high'};
const lobbyLook: SceneLook = {
  lighting: lightingUniforms({...daylight, key:'#c3e5ff',sky:'#7792b5',ground:'#44446a',rim:'#c0f7ff'}),
  palette: daylight, quality:'high',
};
const looks = new WeakMap<T.Scene, SceneLook>();

export function setSceneLook(scene: T.Scene, palette: LightingPalette, quality: LookQuality, floor?: FloorHeight) {
  const look: SceneLook = {lighting: lightingUniforms(palette), palette, quality, floor};
  looks.set(scene, look);
  return {look, release() { if (looks.get(scene) === look) looks.delete(scene); }};
}

export function applyMood(look:SceneLook,id:string,night:boolean,subduedObjects=night){
  const u=look.lighting,p=look.palette,n=nightPalette(id);
  u.nightGain.value=n.gain;u.landscapeAmount.value=Number(night);u.nightAmount.value=Number(subduedObjects);u.nightTint.value.set(n.tint);u.nightHorizon.value.set(n.horizon);
  u.lookKey.value.set(night?'#b2bfd4':p.key);
  u.lookSky.value.set(night?'#536580':p.sky);
  u.lookGround.value.set(night?'#312947':p.ground);
  u.lookRim.value.set(night?n.horizon:p.rim);
}

export function getSceneLook(node: T.Object3D): SceneLook {
  for (let current: T.Object3D | null = node; current; current = current.parent) {
    if (current instanceof T.Scene) return current.userData.lobby ? lobbyLook : looks.get(current) ?? fallback;
  }
  return fallback;
}

export function copyLighting(target: SceneLook['lighting'], source: SceneLook['lighting']) {
  copyMood(target,source);
  target.lookProbe.value=source.lookProbe.value;target.useProbe.value=source.useProbe.value;
  target.authoredNightProbe.value=source.authoredNightProbe.value;
  target.lookKeyDirection.value.copy(source.lookKeyDirection.value);
  target.lookKey.value.copy(source.lookKey.value);
  target.lookSky.value.copy(source.lookSky.value);
  target.lookGround.value.copy(source.lookGround.value);
  target.lookRim.value.copy(source.lookRim.value);
}

export const lookFinish = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

export const lookNormalGLSL = `
vec3 lookNormal(mat3 transform, vec3 n) {
  vec3 scaleSquared = vec3(dot(transform[0], transform[0]), dot(transform[1], transform[1]), dot(transform[2], transform[2]));
  return transform * (n / max(scaleSquared, vec3(.000001)));
}
`;

/** Shared, continuous lighting for painted terrain. Glossy foreground materials extend it with IBL. */
export const paintedLightingGLSL = `
uniform vec3 lookKeyDirection,lookKey,lookSky,lookGround,lookRim;
vec3 wrappedIrradiance(vec3 n){
  vec3 hemi=mix(lookGround*vec3(.55,.54,.70),lookSky,n.y*.5+.5);
  float wrap=max(0.,(dot(n,lookKeyDirection)+.30)/1.30);
  return .23+.43*hemi+.74*lookKey*wrap;
}
vec3 paintedDiffuse(vec3 base,vec3 n,float ao){return base*wrappedIrradiance(n)*ao;}
float paintedRim(vec3 n,vec3 viewDir){return pow(1.-max(0.,dot(n,viewDir)),4.);}
vec3 paintedLight(vec3 base,vec3 n,vec3 v,float ao,float gloss){
  vec3 h=normalize(v+lookKeyDirection);
  float spec=pow(max(0.,dot(n,h)),32.)*max(0.,dot(n,lookKeyDirection));
  return paintedDiffuse(base,n,ao)+lookRim*paintedRim(n,v)*.055+lookKey*spec*gloss;
}`;

export function bakeHeightAO(geometry: T.BufferGeometry, darkest: number) {
  const positions = geometry.getAttribute('position');
  geometry.computeBoundingBox();
  const {min, max} = geometry.boundingBox!;
  const height = Math.max(.001, max.y - min.y);
  const ao = new Float32Array(positions.count);
  for (let i = 0; i < ao.length; i++) {
    const y = T.MathUtils.smoothstep((positions.getY(i) - min.y) / height, 0, .65);
    ao[i] = T.MathUtils.lerp(darkest, 1, y);
  }
  geometry.setAttribute('lookAO', new T.BufferAttribute(ao, 1));
}
