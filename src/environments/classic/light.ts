import * as T from 'three';
import {imageAsset,type Motion} from '../kit';
import {exposurePair} from '../kit/assets';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import type {EnvironmentSettings} from '../types';
import {bearing,DECK,FLOOR,GROUND,LANDING,MOON,SEA,SHADE,SUN} from './plan';

export const sun=bearing(SUN.azimuth,SUN.elevation),moon=bearing(MOON.azimuth,MOON.elevation);

export const settings:EnvironmentSettings={
  laneContrast:.8,exposure:1,probe:'environments/classic/probe.png',
  lighting:{direction:sun,key:'#ffe3bd',sky:'#9fbfe8',ground:'#8f98a6',rim:'#ffe9c8',fog:'#a5b4ca',
    deck:{material:'timber',pigment:'#7d5f42',ring:'#c9a86a'}},
  lights:{direction:sun,ambient:'#c4d2e6',tint:'#ffe6c4'},
  fog:{color:'#a5b4ca',near:80,far:420},
  floor:(x,z)=>x>DECK.left&&x<DECK.right&&z>DECK.front&&z<DECK.back?FLOOR:
    x>LANDING.left&&x<LANDING.right&&z>LANDING.front&&z<LANDING.back?FLOOR+LANDING.y:undefined,
};

/** Two authored lights. Moods only swap these numbers, so nothing compiles while playing. */
const moods={
  day:{key:[1.95,1.60,1.16],up:[.185,.285,.480],side:[.200,.255,.345],bounce:[.270,.290,.330],haze:[.330,.430,.600],glow:[.720,.640,.520],lamp:.28,room:.07},
  night:{key:[.270,.385,.620],up:[.030,.056,.125],side:[.030,.052,.108],bounce:[.034,.056,.104],haze:[.030,.076,.172],glow:[.082,.150,.270],lamp:2.5,room:1.35},
};

/** A place without a document (tests, tools) gets blank pictures and no files. */
export const bare=()=>typeof document==='undefined';
const blank=()=>({texture:new T.Texture(),ready:Promise.resolve()});
export const picture=(path:string)=>bare()?blank():imageAsset(path);
const pair=(day:string,night:string)=>{
  if(!bare())return exposurePair(day,night,true);
  const {texture,ready}=blank();return {day:texture,ready,mood:undefined};
};

export function daylight(clock:Motion){
  const plate=pair(backgroundPath('environments/classic/panorama.webp'),backgroundPath('environments/classic/night.webp'));
  const ground=pair('environments/classic/ground.webp','environments/classic/ground-night.webp'),surface=picture('environments/classic/surface.webp');
  plate.day.wrapS=T.RepeatWrapping;
  ground.day.colorSpace=surface.texture.colorSpace=T.NoColorSpace;ground.day.anisotropy=surface.texture.anisotropy=4;
  surface.texture.wrapS=surface.texture.wrapT=T.RepeatWrapping;
  const vector=()=>({value:new T.Vector3()});
  const uniforms={time:clock.time,beat:clock.beat,night:{value:0},keyDir:vector(),
    keyLight:vector(),skyUp:vector(),skySide:vector(),bounce:vector(),haze:vector(),glow:vector(),lamp:{value:1},room:{value:1}};
  const mood=(night:boolean)=>{
    const m=night?moods.night:moods.day;
    uniforms.night.value=Number(night);uniforms.keyDir.value.set(...(night?moon:sun));
    for(const [slot,value] of [[uniforms.keyLight,m.key],[uniforms.skyUp,m.up],[uniforms.skySide,m.side],[uniforms.bounce,m.bounce],[uniforms.haze,m.haze],[uniforms.glow,m.glow]] as const)
      slot.value.set(value[0],value[1],value[2]);
    uniforms.lamp.value=m.lamp;uniforms.room.value=m.room;
    plate.mood?.(night);ground.mood?.(night);
  };
  mood(false);
  return {uniforms,mood,plate:plate.day,ground:ground.day,surface:surface.texture,
    ready:Promise.all([plate.ready,ground.ready,surface.ready]).then(()=>{})};
}
export type Daylight=ReturnType<typeof daylight>;

export const lightGLSL=`
  uniform float time,beat,night,lamp,room;
  uniform vec3 keyDir,keyLight,skyUp,skySide,bounce,haze,glow;
  const vec3 LAMPLIGHT=vec3(1.,.56,.235);
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // Morning air: pale gold under the sun, blue opposite to it.
  vec3 airlight(vec3 ray){float t=max(0.,dot(normalize(ray.xz+vec2(1e-4)),normalize(keyDir.xz)));return mix(haze,glow,.50*t*t*t);}
  vec3 aerial(vec3 c,vec3 p){
    vec3 ray=p-cameraPosition;float d=length(ray);
    return mix(c,airlight(ray/max(d,.01)),1.-exp(-max(0.,d-14.)*.00135));
  }
  vec3 roll(vec3 c){return c*(1.+.12*c)/(1.+.36*c);} // Film shoulder for sunlit white paint and cloth.
  // The cloud sea is a second, softer light from below.
  vec3 fill(vec3 n){return mix(bounce,skyUp,.5+.5*n.y)+skySide*(1.-abs(n.y)*.6)*(.62+.38*dot(n.xz,keyDir.xz));}
  vec3 shade(vec3 pigment,vec3 n,vec3 v,float open,float ao,float warm,float gloss){
    float lit=max(0.,(dot(n,keyDir)+.06)/1.06)*open;
    float s=pow(max(0.,dot(n,normalize(v+keyDir))),mix(14.,150.,gloss)),edge=pow(1.-max(0.,dot(n,v)),4.);
    return pigment*(keyLight*lit+fill(n)*ao+LAMPLIGHT*lamp*warm)
      +keyLight*s*open*gloss*(.12+.9*edge)*1.5+(skySide+skyUp)*edge*gloss*ao*.5;
  }
  // The sky by direction alone, for brass, varnish and glass.
  vec3 dome(vec3 r){
    vec3 c=mix(airlight(r)*1.05,skyUp*.75,smoothstep(0.,.62,r.y));
    return mix(c,bounce*1.35,smoothstep(.04,-.18,r.y));
  }
  // Burners fire one after another and die away slowly: one round takes eight seconds.
  float burner(float phase){return pow(.5+.5*cos(6.2831853*(time*.125+phase)),3.);}`;

export const plateGLSL=`uniform sampler2D plate;${backgroundGLSL('classic/panorama')}
  vec3 skyAt(vec3 ray,float bias){
    float v=(degrees(asin(clamp(ray.y,-1.,1.)))+7.)/51.;
    return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.004,.996)),bias).rgb;
  }`;
const f=(n:number)=>n.toFixed(3);
const chart=([x,z,w,d]:readonly number[],p:string)=>`((${p}-vec2(${f(x)},${f(z)}))/vec2(${f(w)},${f(d)})*vec2(1.,-1.)+vec2(0.,1.))`;
/** Baked maps are written north up, so v is flipped against z. */
export const groundUV=(p:string)=>chart(GROUND,p),shadeUV=(p:string)=>chart(SHADE,p);
/** How far the sea tile lifts the surface. The tile holds 23.5 m; its steep flanks would smear a picture laid
 * on from above, so the ground only swells and the traced light carries the rest. .388 is the mean height. */
export const PUFF={rise:9.5,base:SEA.y-.388*9.5};
