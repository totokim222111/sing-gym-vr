import * as T from 'three';
import {imageAsset,type Motion} from '../kit';
import {exposurePair} from '../kit/assets';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';
import {bearing,FLOOR,GROUND,MACHINE,MOON,PIT,SUN,TERRACE} from './plan';

export const sun=bearing(SUN.azimuth,SUN.elevation),moon=bearing(MOON.azimuth,MOON.elevation);
/** Shaping light for gloves and targets: the sun's bearing, a little higher than the painted disk. */
const key=bearing(SUN.azimuth,26);
const overPit=(x:number,z:number)=>{
  const c=Math.cos(MACHINE.yaw),s=Math.sin(MACHINE.yaw),a=x-MACHINE.x,b=z-MACHINE.z,u=a*c-b*s,w=a*s+b*c;
  return u>PIT.x0&&u<PIT.x1&&w>PIT.z0&&w<PIT.z1;
};
export const settings:EnvironmentSettings={
  laneContrast:.8,exposure:1,probe:skyProbe('clockwork'),
  lighting:{direction:key,key:'#ffd59c',sky:'#a7bcbf',ground:'#8a7a5e',rim:'#ffce8c',fog:'#b99c72',
    deck:{material:'stone',pigment:'#9a8d76',ring:'#a98445'}},
  lights:{direction:key,ambient:'#c6c8be',tint:'#ffdcab'},
  fog:{color:'#b99c72',near:60,far:340},
  floor:(x,z)=>Math.abs(x)<TERRACE.half&&z>TERRACE.front&&z<TERRACE.back&&!overPit(x,z)?FLOOR:undefined,
};

/** Two authored lights. Moods only swap these numbers, so nothing compiles while playing. */
const moods={
  day:{key:[2.95,1.62,.66],up:[.235,.305,.330],side:[.440,.330,.205],bounce:[.150,.118,.076],haze:[.430,.335,.205],glow:[.800,.440,.155],lamp:.55,room:.55},
  night:{key:[.29,.39,.62],up:[.034,.062,.128],side:[.034,.058,.112],bounce:[.017,.023,.038],haze:[.020,.058,.128],glow:[.050,.115,.215],lamp:4.6,room:1.30},
};

export function daylight(clock:Motion){
  const plate=exposurePair(backgroundPath('environments/clockwork/panorama.webp'),backgroundPath('environments/clockwork/night.webp'),true);
  const ground=exposurePair('environments/clockwork/ground.webp','environments/clockwork/ground-night.webp',true);
  const surface=imageAsset('environments/clockwork/surface.webp'),plants=imageAsset('environments/clockwork/plants.webp');
  plate.day.wrapS=T.RepeatWrapping;
  for(const texture of [ground.day,surface.texture,plants.texture])texture.colorSpace=T.NoColorSpace;
  for(const texture of [surface.texture,plants.texture])texture.wrapS=texture.wrapT=T.RepeatWrapping;
  surface.texture.anisotropy=4;plants.texture.anisotropy=4;ground.day.anisotropy=4;
  const vector=()=>({value:new T.Vector3()});
  const uniforms={time:clock.time,beat:clock.beat,night:{value:0},keyDir:vector(),discDir:vector(),
    keyLight:vector(),skyUp:vector(),skySide:vector(),bounce:vector(),haze:vector(),glow:vector(),lamp:{value:1},room:{value:1}};
  const mood=(night:boolean)=>{
    const m=night?moods.night:moods.day;
    uniforms.night.value=Number(night);uniforms.discDir.value.set(...(night?moon:sun));
    uniforms.keyDir.value.set(...(night?bearing(MOON.azimuth,30):bearing(SUN.azimuth,16)));
    for(const [slot,value] of [[uniforms.keyLight,m.key],[uniforms.skyUp,m.up],[uniforms.skySide,m.side],[uniforms.bounce,m.bounce],[uniforms.haze,m.haze],[uniforms.glow,m.glow]] as const)
      slot.value.set(value[0],value[1],value[2]);
    uniforms.lamp.value=m.lamp;uniforms.room.value=m.room;
    plate.mood?.(night);ground.mood?.(night);
  };
  mood(false);
  return {uniforms,mood,plate:plate.day,ground:ground.day,surface:surface.texture,plants:plants.texture,
    ready:Promise.all([plate.ready,ground.ready,surface.ready,plants.ready]).then(()=>{})};
}
export type Daylight=ReturnType<typeof daylight>;

export const lightGLSL=`
  uniform float time,beat,night,lamp,room;
  uniform vec3 keyDir,discDir,keyLight,skyUp,skySide,bounce,haze,glow;
  const vec3 LAMPLIGHT=vec3(1.,.545,.215);
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float toward(vec3 ray){return max(0.,dot(normalize(ray.xz+vec2(1e-4)),normalize(discDir.xz)));}
  // Air is brightest under the disk and cooler behind the player.
  vec3 airlight(vec3 ray){float t=toward(ray);return mix(haze*(1.-.22*max(0.,ray.z)),glow,.62*t*t*t*t*t*t+.16*t*t);}
  vec3 aerial(vec3 c,vec3 p){
    vec3 ray=p-cameraPosition;float d=length(ray);
    float air=1.-exp((-d*.0006-pow(max(0.,d-24.)*.0050,1.6))*(1.-.35*max(0.,ray.z/max(d,.01))));
    return mix(c,airlight(ray/max(d,.01)),min(.80,air));
  }
  vec3 roll(vec3 c){return c*(1.+.10*c)/(1.+.42*c);} // Film shoulder for sunlit stone, before the air is added.
  vec3 fill(vec3 n){
    float t=dot(n,vec3(discDir.x,0.,discDir.z));
    return mix(bounce,skyUp,.5+.5*n.y)+skySide*(1.-abs(n.y)*.6)*(.58+.42*max(0.,t));
  }
  // Pigment under the low sun, the whole sky, the lamps and a warm reflected fill.
  vec3 shade(vec3 pigment,vec3 n,vec3 v,float open,float ao,float warm,float gloss){
    float lit=max(0.,(dot(n,keyDir)+.10)/1.10)*open;
    vec3 h=normalize(v+discDir);float s=pow(max(0.,dot(n,h)),mix(14.,150.,gloss));
    float edge=pow(1.-max(0.,dot(n,v)),4.);
    return pigment*(keyLight*lit+fill(n)*ao+LAMPLIGHT*lamp*warm)
      +keyLight*s*open*gloss*(.10+.9*edge)*1.7+(skySide+skyUp)*edge*gloss*ao*.55;
  }
  // The sky by direction alone, for iron and glass.
  vec3 dome(vec3 r){
    float t=toward(r),up=clamp(r.y,0.,1.);
    vec3 low=mix(haze*1.15,glow*1.2,t*t*t);
    return mix(low,skyUp*.75,smoothstep(0.,.62,up))*(r.y<0.?.34:1.);
  }`;
/** The venue seen from its own middle, in four grades of sharpness. */
export const probeGLSL=`uniform sampler2D lookProbe;uniform float useProbe;
  vec3 probeRow(vec2 uv,float level){vec4 e=texture2D(lookProbe,vec2(uv.x,(3.-level+clamp(uv.y,.004,.996))*.25));return e.rgb*e.a*8.;}
  vec3 mirrored(vec3 r,float rough){
    vec2 uv=vec2(atan(r.x,-r.z)*.15915494+.5,asin(clamp(r.y,-1.,1.))*.31830989+.5);
    float level=clamp(rough,0.,1.)*3.,a=floor(level);
    return useProbe<.5?dome(r):mix(probeRow(uv,a),probeRow(uv,min(3.,a+1.)),level-a);
  }`;
export const plateGLSL=`uniform sampler2D plate;${backgroundGLSL('clockwork/panorama')}
  vec3 skyAt(vec3 ray,float bias){
    float v=(degrees(asin(clamp(ray.y,-1.,1.)))+14.)/60.;
    return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.004,.996)),bias).rgb;
  }`;
const chart=([x,z,w,d]:readonly number[],p:string)=>`((${p}-vec2(${x.toFixed(2)},${z.toFixed(2)}))/vec2(${w.toFixed(2)},${d.toFixed(2)})*vec2(1.,-1.)+vec2(0.,1.))`;
/** Baked maps are written north up, so v is flipped against z. */
export const groundUV=(p:string)=>chart(GROUND,p);
