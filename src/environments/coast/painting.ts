import {backgroundGLSL,backgroundPath} from '../kit/background';
import * as T from 'three';
import { color, finish, fogUniforms, heightFogGLSL, panorama } from '../kit';
import type { EnvironmentPart, Motion } from '../kit';
import type { EnvironmentSettings } from '../types';

import {blendSky,zenithProjection} from '../kit/zenith';
import {useZenithCap} from '../zenithAssets';

export const asset=(file:string)=>new URL(backgroundPath(`environments/coast/${file}`),document.baseURI).href;

export function paintedTexture(file:string,repeat=false){
  let resolve!:()=>void,reject!:(e:unknown)=>void;
  const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(asset(file),resolve,undefined,reject);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  if(repeat)map.wrapS=map.wrapT=T.RepeatWrapping;
  return {map,ready};
}

/** Opaque alpha-tested paintings: one depth sample, no stacked alpha veils. */
export function painting(file:string,radius:number,angle:number,span:number,bottom:number,height:number,settings:EnvironmentSettings):EnvironmentPart {
  let resolve!:()=>void,reject!:(e:unknown)=>void;
  const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(asset(file),resolve,undefined,reject);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  const geometry=new T.PlaneGeometry(1,height,48,1),p=geometry.attributes.position,uv=geometry.attributes.uv;
  for(let i=0;i<p.count;i++){
    const a=T.MathUtils.degToRad(angle+(uv.getX(i)-.5)*span);
    const rear=file.startsWith('rear-'),u=uv.getX(i),outer=file==='left-coast.webp'?1-T.MathUtils.smoothstep(u,0,.25):file==='right-cape.webp'?T.MathUtils.smoothstep(u,.72,1):Math.max(1-T.MathUtils.smoothstep(u,0,.16),T.MathUtils.smoothstep(u,.84,1));
    p.setXYZ(i,Math.sin(a)*radius,bottom+uv.getY(i)*height*(1-outer*(rear?1:.6)),-Math.cos(a)*radius);
  }
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const material=new T.ShaderMaterial({side:T.DoubleSide,alphaToCoverage:true,defines:{AUTHORED_NIGHT:1},uniforms:{...fogUniforms(settings),map:{value:map},distanceFade:{value:Math.max(0,(radius-65)/900)}},vertexShader:`varying vec2 vUv;varying vec3 world;void main(){vUv=uv;vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,fragmentShader:`${heightFogGLSL}uniform sampler2D map;uniform float distanceFade;varying vec2 vUv;varying vec3 world;
void main(){vec4 c=texture2D(map,vUv);if(c.a<.45||world.y< -1.65)discard;
vec3 paint=mix(vec3(dot(c.rgb,vec3(.26,.60,.14))),c.rgb,.63);
vec3 cliff=mix(heightFog(paint,world),haze,distanceFade);
float foot=(1.-smoothstep(0.,9.,world.y+1.65));
vec3 seaHaze=vec3(.082,.189,.225);
cliff=mix(cliff,seaHaze,foot*.79);
if(landscapeAmount>.5){
  vec3 ray=normalize(nightRay);
  cliff=gradeNight(cliff,ray.y,-ray.z/max(.001,length(ray.xz)),0.);
  cliff=mix(cliff,vec3(.004,.008,.016),foot*.68);
}
gl_FragColor=vec4(cliff,1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name=`matte-${file}`;
  return {object,ready};
}

export function paintedSky(settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const part=panorama({url:asset('afternoon.webp'),radius:330,height:260,centerY:90,top:'#3e428c',bottom:'#7e7eaf'},clock);
  const mesh=part.object as T.Mesh,mat=mesh.material as T.ShaderMaterial;
  // A continuous sphere replaces the finite cylinder. No cap, top edge or
  // screen-sized oval can appear when the player looks up.
  mesh.geometry.dispose();mesh.geometry=new T.SphereGeometry(570,64,32);mesh.position.y=0;
  Object.assign(mat.uniforms,{zenith:color('#789db6'),violet:color('#abbbc0'),coral:color('#dbc4ac'),orange:color('#e4c296'),haze:color(settings.lighting?.fog??settings.fog.color)});
  mat.vertexShader=`varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  mat.fragmentShader=`uniform sampler2D map;uniform vec3 zenith,violet,coral,orange,haze;uniform float time,pulse;varying vec3 direction;
${useZenithCap()?zenithProjection('coast'):''}
${backgroundGLSL('coast/afternoon')}
vec3 sunsetPlate(vec3 d){
float h=d.y,elevation=atan(h,length(d.xz));
float u=.5+atan(d.x,-d.z)/6.2831853;float v=clamp(.115+elevation/.95*.885,.12,1.);
float drift=time*.000005*smoothstep(.14,.6,v)+sin(time*.018+v*9.)*.0005*smoothstep(.15,.5,v);
return sampleBackground(map,vec2(u+drift,v),0.).rgb;
}
void main(){vec3 d=normalize(direction);float h=d.y;
vec3 gradient=mix(orange,coral,smoothstep(-.08,.18,h));gradient=mix(gradient,violet,smoothstep(.08,.65,h));gradient=mix(gradient,zenith,smoothstep(.48,1.,h));
// Match the top pigment gently over forty degrees, rather than fading to a
// constant dome color at a hard cylindrical elevation.
vec3 c=${useZenithCap()?blendSky('d','mix(sunsetPlate(d),gradient,smoothstep(.52,1.,h)*.92)','gradient'):'mix(sunsetPlate(d),gradient,smoothstep(.52,1.,h)*.92)'};
// The finite sea plane meets a matching painted sea haze below the horizon,
// not the source image's flat magenta footer.
float lower=1.-smoothstep(-.04,.012,h);c=mix(c,haze,lower);
float glow=(1.-smoothstep(0.,.23,abs(h)))*(.17+.13*smoothstep(.70,.995,-d.z));
c=mix(c,haze,glow*pulse);
gl_FragColor=vec4(c,1.);${finish}}`;
  part.object.name='sunset-painted-cloud-strata';return part;
}
