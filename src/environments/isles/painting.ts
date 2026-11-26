import * as T from 'three';
import { color, finish, fogGLSL, fogUniforms } from '../kit/core';
import type { EnvironmentPart, Motion } from '../kit/core';
import type { EnvironmentSettings } from '../types';
import {islesMoon} from './cloudLight';

export function asset(name:string) {
  const sized=['panorama','left','right','far','cloud-bank-v2','tufts-v2'].includes(name)?name+'-quest':name;
  return new URL(`environments/isles/${sized}.webp`, typeof document === 'undefined' ? 'http://localhost/' : document.baseURI).href;
}
export const panoramaLayout={radius:340,height:330,centerY:65};

export interface CardOptions {
  name:string; image:string; x:number; y:number; z:number; width:number; height:number;
  phase:number; period:number; water?:readonly [number,number,number,number]; haze?:number; flip?:boolean;
}
export type PaintingCache=Map<string,{map:T.Texture;ready:Promise<void>}>;

/** Static curved painting; only the water pixels flow. Opaque alpha-test means
 * the sky between waterfalls never incurs full-card alpha overdraw. */
export function painting(o:CardOptions, settings:EnvironmentSettings, clock:Motion, cache:PaintingCache):EnvironmentPart {
  let loaded=cache.get(o.image);
  if(!loaded){
    let resolve!:()=>void,reject!:(error:unknown)=>void;
    const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
    const map=new T.TextureLoader().load(asset(o.image),()=>resolve(),undefined,reject);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;loaded={map,ready};cache.set(o.image,loaded);
  }
  const {map,ready}=loaded;
  const geo=new T.PlaneGeometry(o.width,o.height,20,1),p=geo.getAttribute('position');
  for(let i=0;i<p.count;i++)p.setZ(i,-Math.pow(p.getX(i)/o.width,2)*o.width*.11);
  geo.computeVertexNormals();
  const material=new T.ShaderMaterial({side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:{...fogUniforms(settings),map:{value:map},time:clock.time,
    water:{value:new T.Vector4(...(o.water??[0,0,0,0]))},extraHaze:{value:o.haze??0},archipelago:{value:o.image==='far'?1:0},flip:{value:o.flip?1:0}},
    vertexShader:`varying vec2 vUv;varying vec3 vWorld;varying vec3 vNormal;void main(){vUv=uv;vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`${fogGLSL}
uniform sampler2D map;uniform float time,extraHaze,archipelago,flip;uniform vec4 water;varying vec2 vUv;
float strand(float x,float c,float w){if(w<.0001)return 0.;return 1.-smoothstep(w*.6,w,abs(x-c));}
void main(){vec2 base=vec2(mix(vUv.x,1.-vUv.x,flip),vUv.y);float phase=base.x<.5?.3:2.5;
if(base.x>.2&&base.x<.34&&base.y>.61)phase=1.5;
if(base.x<.13&&base.y<.4)phase=3.4;
if(base.x>.78&&base.y<.4)phase=4.8;
base.y+=archipelago*.00205*sin(time*(.33+phase*.018)+phase);
vec4 original=texture2D(map,base);if(original.a<.48)discard;
float m=max(strand(base.x,water.x,water.y),strand(base.x,water.z,water.w));
m*=(1.-smoothstep(.68,.82,base.y))*smoothstep(.02,.12,base.y);
m*=smoothstep(.28,.72,original.b)*smoothstep(.2,.65,original.g)*(1.-smoothstep(.04,.3,original.r-original.b));
vec2 q=base;q.y+=m*.0035*sin(base.x*151.+time*1.8);q.x+=m*.0006*sin(base.y*38.-time*.9);
vec3 c=texture2D(map,q).rgb;
float flow=sin(vUv.y*77.+sin(vUv.x*91.)*4.+time*2.6)*sin(vUv.x*247.+vUv.y*13.-time*.32);
c+=vec3(.035,.055,.065)*m*flow;
c=mix(aerial(c),haze,extraHaze);
if(landscapeAmount>.5){
  vec3 ray=normalize(vWorld-cameraPosition);
  float moonFace=.42+.58*max(0.,dot(-normalize(ray.xz),normalize(vec2(${islesMoon[0]},${islesMoon[2]}))));
  float value=dot(original.rgb,vec3(.2126,.7152,.0722));
  float rim=smoothstep(.26,.73,value)*smoothstep(.37,.78,base.y);
  float falls=m*(.64+.36*flow);
  vec3 moonlit=vec3(.009,.017,.030)+value*vec3(.042,.068,.100)*moonFace;
  moonlit+=vec3(.053,.09,.15)*(rim*moonFace+falls*.72);
  c=mix(moonlit,vec3(.032,.053,.089),extraHaze*.75+archipelago*.54);
}
gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(geo,material);object.name=o.name;object.position.set(o.x,o.y,o.z);
  object.rotation.y=Math.atan2(-o.x,-o.z);
  return {object,ready,update(time){object.position.y=o.y+Math.sin(time*Math.PI*2/o.period+o.phase)*(o.image==='far'?.2:.6);}};
}
