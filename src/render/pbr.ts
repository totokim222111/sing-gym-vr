import {moodGLSL} from './mood';
import {paintedLightingGLSL} from './sceneLook';
import * as T from 'three';

/** Use the renderer supplied to the skin; the panorama and UI receive their authored transfer. */
const renderers=new WeakMap<T.Scene,T.WebGLRenderer>();
const exposureOwners=new WeakMap<T.Scene,{count:number;release:()=>void}>();
export function objectExposure(scene:T.Scene,renderer:T.WebGLRenderer){
  let owner=exposureOwners.get(scene);
  if(!owner){
    renderers.set(scene,renderer);
    const before=scene.onBeforeRender,after=scene.onAfterRender,original=renderer.toneMapping;
    scene.onBeforeRender=function(...args){
      before.apply(this,args);
      renderer.toneMapping=args[2].layers.isEnabled(4)?T.ACESFilmicToneMapping:original;
    };
    scene.onAfterRender=function(...args){renderer.toneMapping=original;after.apply(this,args);};
    owner={count:0,release:()=>{
      scene.onBeforeRender=before;scene.onAfterRender=after;renderer.toneMapping=original;
      renderers.delete(scene);exposureOwners.delete(scene);
    }};
    exposureOwners.set(scene,owner);
  }
  owner.count++;
  return ()=>{if(--owner.count===0)owner.release();};
}

export function loadReflection(scene:T.Scene,id:string,slot:{value:T.Texture|null},owner:T.Group){
  if(typeof document==='undefined'||!['lake','coast','isles','classic'].includes(id))return;
  const start=performance.now();
  let released=false;
  let done!:()=>void,fail!:(reason:unknown)=>void;
  const ready=new Promise<void>((resolve,reject)=>{done=resolve;fail=reject;});
  const texture=new T.TextureLoader().load(new URL('environments/probes/'+id+'.png',document.baseURI).href,map=>{
    if(released){done();return;}
    slot.value=map;
    const loaded=performance.now(),renderer=renderers.get(scene);
    renderer?.initTexture(map);
    const submitted=performance.now();
    owner.userData.probe={loadMs:submitted-start,decodeReadyMs:loaded-start,uploadSubmitMs:renderer?submitted-loaded:null,width:map.image.width,height:map.image.height};
    done();
  },undefined,fail);
  texture.wrapS=T.RepeatWrapping;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  return {texture,ready,cancel:()=>{released=true;}};
}

export const pbrGLSL=`
${paintedLightingGLSL}
${moodGLSL}
uniform sampler2D lookProbe;
uniform float useProbe,authoredNightProbe;
const float pbrPI=3.14159265;
vec3 reflectionSample(vec2 uv,float level){
  vec4 encoded=texture2D(lookProbe,vec2(uv.x,(3.-level+clamp(uv.y,.004,.996))*.25));
  vec3 radiance=encoded.rgb*(8.*encoded.a);
  if(authoredNightProbe>.5)return radiance;
  return gradeNight(radiance,sin((uv.y-.5)*pbrPI),cos((uv.x-.5)*2.*pbrPI),1.);
}
vec2 skyUV(vec3 r){return vec2(.5+atan(r.x,-r.z)/(2.*pbrPI),.5+asin(clamp(r.y,-1.,1.))/pbrPI);}
vec3 reflectedSky(vec3 r,float rough){
  if(useProbe<.5)return mix(lookGround*.21,lookSky*.85,smoothstep(-.28,.6,r.y));
  vec2 uv=skyUV(r);
  float l=clamp(rough<.31?(rough-.09)/.22:rough<.57?1.+(rough-.31)/.26:2.+(rough-.57)/.29,0.,3.);
  float lo=floor(l);return mix(reflectionSample(uv,lo),reflectionSample(uv,min(3.,lo+1.)),fract(l));
}
// Display-referred shoulder for passive surfaces. Reserve the brightest
// portion of the 8-bit display for the lens, wrist emitters and AR interface.
vec3 reflectionShoulder(vec3 displayRGB){
  float y=dot(displayRGB,vec3(.2126,.7152,.0722));
  float excess=max(0.,y-.69);
  float limited=min(y,.69)+.09*(1.-exp(-excess/.09));
  return displayRGB*(y>.0001?limited/y:1.);
}
vec3 fresnel(vec3 f0,float nv){return f0+(1.-f0)*pow(1.-nv,5.);}
vec3 surfaceLight(vec3 pigment,vec3 n,vec3 v,float metal,float rough,float ao,float reflectionGain){
  vec3 l=normalize(lookKeyDirection),h=normalize(v+l);
  float nl=max(.0,dot(n,l)),nv=max(.001,dot(n,v)),nh=max(.001,dot(n,h)),vh=max(.001,dot(v,h));
  float a2=pow(rough,4.),d=nh*nh*(a2-1.)+1.;
  float distribution=a2/(pbrPI*d*d+.00001);
  float vis=.5/max(.001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
  vec3 f0=mix(vec3(.045),pigment,metal),f=fresnel(f0,nv);
  vec3 diffuse=pigment*(1.-metal)*wrappedIrradiance(n);
  vec3 ibl=reflectedSky(reflect(-v,n),rough)*f*(1.-.36*rough);
  ao=mix(ao,ao*ao,nightAmount);
  return (diffuse+ibl*reflectionGain)*ao+lookKey*fresnel(f0,vh)*distribution*vis*nl*.72
      +lookRim*pow(1.-nv,4.)*(.035+.38*nightAmount)*ao*reflectionGain;
}
vec3 surfaceLight(vec3 pigment,vec3 n,vec3 v,float metal,float rough,float ao){
  return surfaceLight(pigment,n,v,metal,rough,ao,1.);
}`; 

