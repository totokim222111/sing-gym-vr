import * as T from 'three';
import {imageAsset} from './assets';

/** A baked canopy mask shared by every receiver. Project along the authored sun direction. */
export function canopyLight(path:string,sun:readonly [number,number,number],period:number){
  const {texture,ready}=imageAsset(path);
  texture.colorSpace=T.NoColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=4;
  return {ready,uniforms:{canopyMap:{value:texture},canopyProjection:{value:new T.Vector3(sun[0]/sun[1],sun[2]/sun[1],1/period)}}};
}

export const canopyGLSL=`
uniform sampler2D canopyMap;
uniform vec3 canopyProjection;
float canopySun(vec3 world){
  vec2 ground=world.xz-world.y*canopyProjection.xy;
  return texture2D(canopyMap,ground*canopyProjection.z).r;
}
vec3 canopyLightAt(vec3 world){
  return mix(vec3(.30,.39,.53),vec3(1.54,1.24,.88),canopySun(world));
}`;

/** Broad cool reflection and narrow warm edge catches, driven by look uniforms. */
export const alloyGLSL=`
vec3 alloyLight(vec3 base,vec3 n,vec3 v,float rough){
  vec3 key=lookKeyDirection;
  vec3 fill=normalize(vec3(-key.x,.48,-key.z));
  float facing=max(0.,dot(n,key));
  float cool=max(0.,dot(n,fill));
  float rim=pow(1.-max(0.,dot(n,v)),3.);
  float gloss=1.-rough;
  float warmSpec=pow(max(0.,dot(n,normalize(v+key))),mix(54.,9.,rough));
  float coolSpec=pow(max(0.,dot(n,normalize(v+fill))),mix(36.,6.,rough));
  vec3 light=.20+lookKey*facing*.95+lookSky*(.14+.75*cool);
  return base*light+gloss*(mix(lookKey,vec3(.69,.70,.73),.62)*warmSpec*facing*.125+lookSky*coolSpec*.15
    +lookRim*rim*(.025+.10*facing));
}`;

/** World-scale joints and wear shared between the ship's floor and player inset. */
export const hullPlatesGLSL=`
float plateHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec2 hullPanels(vec2 metres){return metres*vec2(.66,.40)+vec2(0.,.5*mod(floor(metres.x*.66),2.));}
vec3 hullPlating(vec2 metres,vec3 pigment){
  vec2 cell=hullPanels(metres),tile=fract(cell),edge=min(tile,1.-tile);
  float seam=min(edge.x,edge.y),aa=max(.001,length(fwidth(metres*vec2(.66,.4))));
  float panel=smoothstep(.004,.009+aa,seam);
  float wear=exp(-120.*abs(seam-.015))*(1.-smoothstep(.006,.055,aa));
  vec2 bolt=min(abs(tile-.048),abs(tile-.952));
  float collar=1.-smoothstep(.008,.013+aa,length(bolt));
  float pin=1.-smoothstep(.002,.005+aa,length(bolt));
  float brush=sin(metres.x*156.+metres.y*3.)*sin(metres.y*41.+metres.x*203.);
  return pigment*((.65+.24*plateHash(floor(cell)))*(.24+.76*panel)
    +wear*(.24+.45*plateHash(floor(metres*9.)))+.18*collar-.49*pin
    +brush*.07*(1.-smoothstep(.005,.03,aa)));
}`;
