import * as T from 'three';
import {imageAsset,type Motion} from '../kit';
import {exposurePair} from '../kit/assets';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';
import {BASTION,bearing,FLOOR,GROUND,LEDGE,MOON,SEA,SUN,WALK} from './plan';

export const sun=bearing(SUN.azimuth,SUN.elevation),moon=bearing(MOON.azimuth,MOON.elevation);
/** The painted disk sits on the horizon. Shaping light comes from the same bearing, a little higher. */
const key=bearing(SUN.azimuth,24);

export const settings:EnvironmentSettings={
  laneContrast:.8,exposure:1,probe:skyProbe('coast'),
  lighting:{direction:key,key:'#ffd2a0',sky:'#a9b4c4',ground:'#7d7268',rim:'#ffc88e',fog:'#b39a8c',
    deck:{material:'stone',pigment:'#8b8278',ring:'#a98a5c'}},
  lights:{direction:key,ambient:'#c3c6cc',tint:'#ffd9ae'},
  fog:{color:'#b39a8c',near:60,far:340},
  floor:(x,z)=>z<WALK.end||z>WALK.back?undefined:
    z>BASTION.front&&z<BASTION.back?(x>BASTION.left&&x<BASTION.right?FLOOR:undefined):
    x>WALK.left&&x<WALK.right?FLOOR:x>LEDGE.left&&x<=WALK.left&&z<LEDGE.back&&z>LEDGE.end?LEDGE.y+FLOOR:undefined,
};

/** Two authored lights. Moods only swap these numbers, so nothing compiles while playing. */
const moods={
  day:{key:[2.35,1.22,.50],up:[.215,.270,.365],side:[.40,.275,.215],bounce:[.120,.088,.066],haze:[.300,.215,.185],glow:[.86,.40,.155],lamp:.62,room:.62},
  night:{key:[.33,.445,.68],up:[.040,.070,.140],side:[.040,.066,.125],bounce:[.016,.022,.038],haze:[.019,.052,.112],glow:[.060,.125,.215],lamp:2.7,room:1.35},
};

export function daylight(clock:Motion){
  const plate=exposurePair(backgroundPath('environments/coast/panorama.webp'),backgroundPath('environments/coast/night.webp'),true);
  const ground=exposurePair('environments/coast/ground.webp','environments/coast/ground-night.webp',true);
  const sea=exposurePair('environments/coast/sea.webp','environments/coast/sea-night.webp',true);
  const surface=imageAsset('environments/coast/surface.webp'),water=imageAsset('environments/coast/water.webp');
  plate.day.wrapS=T.RepeatWrapping;
  for(const texture of [ground.day,sea.day,surface.texture,water.texture])texture.colorSpace=T.NoColorSpace;
  for(const texture of [surface.texture,water.texture])texture.wrapS=texture.wrapT=T.RepeatWrapping;
  surface.texture.anisotropy=4;water.texture.anisotropy=2;ground.day.anisotropy=4;
  const vector=()=>({value:new T.Vector3()});
  const uniforms={time:clock.time,beat:clock.beat,night:{value:0},keyDir:vector(),discDir:vector(),
    keyLight:vector(),skyUp:vector(),skySide:vector(),bounce:vector(),haze:vector(),glow:vector(),lamp:{value:1},room:{value:1}};
  const mood=(night:boolean)=>{
    const m=night?moods.night:moods.day,disc=night?moon:sun;
    uniforms.night.value=Number(night);uniforms.discDir.value.set(...disc);
    uniforms.keyDir.value.set(...(night?bearing(MOON.azimuth,30):bearing(SUN.azimuth,13)));
    for(const [slot,value] of [[uniforms.keyLight,m.key],[uniforms.skyUp,m.up],[uniforms.skySide,m.side],[uniforms.bounce,m.bounce],[uniforms.haze,m.haze],[uniforms.glow,m.glow]] as const)
      slot.value.set(value[0],value[1],value[2]);
    uniforms.lamp.value=m.lamp;uniforms.room.value=m.room;
    plate.mood?.(night);ground.mood?.(night);sea.mood?.(night);
  };
  mood(false);
  return {uniforms,mood,plate:plate.day,ground:ground.day,sea:sea.day,surface:surface.texture,water:water.texture,
    ready:Promise.all([plate.ready,ground.ready,sea.ready,surface.ready,water.ready]).then(()=>{})};
}
export type Daylight=ReturnType<typeof daylight>;

export const lightGLSL=`
  uniform float time,beat,night,lamp,room;
  uniform vec3 keyDir,discDir,keyLight,skyUp,skySide,bounce,haze,glow;
  const vec3 LAMPLIGHT=vec3(1.,.545,.215);
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float toward(vec3 ray){return max(0.,dot(normalize(ray.xz+vec2(1e-4)),normalize(discDir.xz)));}
  // Air is brightest under the disk and cool behind the player.
  vec3 airlight(vec3 ray){float t=toward(ray);return mix(haze*(1.-.28*max(0.,ray.z)),glow,.62*t*t*t*t*t*t+.16*t*t);}
  vec3 aerial(vec3 c,vec3 p){
    vec3 ray=p-cameraPosition;float d=length(ray);
    // Thinner over the harbour behind the player, away from the glare.
    float air=1.-exp((-d*.0021-pow(max(0.,d-14.)*.0046,1.6))*(1.-.55*max(0.,ray.z/max(d,.01))));
    return mix(c,airlight(ray/max(d,.01)),min(.86,air));
  }
  vec3 roll(vec3 c){return c*(1.+.10*c)/(1.+.42*c);} // Film shoulder for sunlit stone, before the air is added.
  vec3 fill(vec3 n){
    float t=dot(n,vec3(discDir.x,0.,discDir.z));
    return mix(bounce,skyUp,.5+.5*n.y)+skySide*(1.-abs(n.y)*.6)*(.34+.66*max(0.,t));
  }
  // Pigment under the low sun, the whole sky, the lamps and a warm reflected fill.
  vec3 shade(vec3 pigment,vec3 n,vec3 v,float open,float ao,float warm,float gloss){
    float lit=max(0.,(dot(n,keyDir)+.10)/1.10)*open;
    vec3 h=normalize(v+discDir);float s=pow(max(0.,dot(n,h)),mix(14.,150.,gloss));
    float edge=pow(1.-max(0.,dot(n,v)),4.);
    return pigment*(keyLight*lit+fill(n)*ao+LAMPLIGHT*lamp*warm)
      +keyLight*s*open*gloss*(.10+.9*edge)*1.7+(skySide+skyUp)*edge*gloss*ao*.55;
  }
  // The sky by direction alone, for paint, iron and glass.
  vec3 dome(vec3 r){
    float t=toward(r),up=clamp(r.y,0.,1.);
    vec3 low=mix(haze*1.15,glow*1.1,t*t*t);
    return mix(low,skyUp*.62,smoothstep(0.,.62,up))*(r.y<0.?.30:1.);
  }`;
export const plateGLSL=`uniform sampler2D plate;${backgroundGLSL('coast/panorama')}
  vec3 skyAt(vec3 ray,float bias){
    float v=(degrees(asin(clamp(ray.y,-1.,1.)))+3.)/48.;
    return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.004,.996)),bias).rgb;
  }
  // What the sea shows where single waves are lost. Sky and water share it, so they meet without a line.
  vec3 farSea(vec3 ray){
    vec3 low=skyAt(normalize(vec3(ray.x,.105*length(ray.xz),ray.z)),5.4);
    return low*.68+mix(vec3(.006,.026,.036),vec3(.001,.008,.020),night);
  }`;
const chart=([x,z,w,d]:readonly number[],p:string)=>`((${p}-vec2(${x.toFixed(2)},${z.toFixed(2)}))/vec2(${w.toFixed(2)},${d.toFixed(2)})*vec2(1.,-1.)+vec2(0.,1.))`;
/** Baked maps are written north up, so v is flipped against z. */
export const groundUV=(p:string)=>chart(GROUND,p),seaUV=(p:string)=>chart(SEA,p);
