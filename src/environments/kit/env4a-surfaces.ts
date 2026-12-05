import {backgroundGLSL} from './background';
import * as T from 'three';
import type {EnvironmentSettings} from '../types';
import {imageAsset} from './assets';
import {color,finish,fogGLSL,vertexWorld} from './core';
import type {EnvironmentPart,Motion} from './core';
import {lookNormalGLSL,paintedLightingGLSL} from '../../render/sceneLook';
import {landscape} from './dreamwood-landscape';
import {routeProps} from './route';
import type {Placement} from './route';
import {alloyGLSL} from './surfaces';

const uvVariation=`
  float surfaceHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  vec2 rotateTile(vec2 p,float angle){
    float s=sin(angle),c=cos(angle);return mat2(c,s,-s,c)*p;
  }`;

export function revisedRoute(id:string,settings:EnvironmentSettings,places:Placement[],lod:number,response:string,
  functions='',uniforms:Record<string,T.IUniform>={},options?:{alphaToCoverage?:boolean}){
  const detail=imageAsset('environments/'+id+'/material.webp');
  const {texture}=detail;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=4;
  const part=routeProps(id,settings,places,lod,detail);
  const mesh=part.object.children.find(child=>child instanceof T.InstancedMesh) as T.InstancedMesh;
  const mat=mesh.material as T.ShaderMaterial;
  if(options?.alphaToCoverage)mat.alphaToCoverage=true;
  delete mat.uniforms.surfaceAtlas;
  Object.assign(mat.uniforms,uniforms,{detailMap:{value:texture}});
  mat.vertexShader=`${lookNormalGLSL}${uvVariation}
    varying vec3 vWorld,vNormal,base,local,localNormal;varying vec2 response;
    flat varying vec2 instanceOrigin;flat varying vec3 tileSeed;
    void main(){
      mat4 frame=modelMatrix*instanceMatrix;
      vec4 w=frame*vec4(position,1.);
      vWorld=w.xyz;vNormal=lookNormal(mat3(frame),normal);
      base=color;response=uv;local=position;localNormal=normal;
      instanceOrigin=instanceMatrix[3].xz;
      tileSeed=vec3(surfaceHash(instanceOrigin),surfaceHash(instanceOrigin+8.7),surfaceHash(instanceOrigin-3.4));
      gl_Position=projectionMatrix*viewMatrix*w;
    }`;
  mat.fragmentShader=`${fogGLSL}${paintedLightingGLSL}${alloyGLSL}${uvVariation}${functions}
    varying vec3 base,local,localNormal;varying vec2 response;flat varying vec2 instanceOrigin;flat varying vec3 tileSeed;
    uniform sampler2D detailMap;
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
      vec3 weights=pow(abs(normalize(localNormal)),vec3(5.));weights/=max(.001,weights.x+weights.y+weights.z);
      float rough=response.x,grainAxis=step(.788,rough)*(1.-step(.866,rough));
      float turn=mix(tileSeed.x*6.2831853,(tileSeed.x-.5)*.58,grainAxis);
      vec2 shift=tileSeed.yz;
      vec3 p=local*.69+vec3(.23,.11,.41);
      vec2 yz=rotateTile(p.zy,turn)+shift;
      vec2 xz=rotateTile(p.xz,turn)+shift.yx;
      vec2 xy=rotateTile(p.xy,turn)+shift;
      vec3 detail=texture2D(detailMap,yz).rgb*weights.x+
        texture2D(detailMap,xz).rgb*weights.y+texture2D(detailMap,xy).rgb*weights.z;
      float luminance=dot(detail,vec3(.25,.60,.15)),emissionScale=1.;
      ${options?.alphaToCoverage?'float alpha=1.;':''}
      vec3 c=paintedLight(base,n,v,1.,(1.-rough)*.45);
      ${response}
      // Cap the authored emissive layer in linear Rec.709, before exposure and distance haze.
      vec3 emitter=base*1.20;
      emitter*=min(1.,.225/max(.0001,dot(emitter,vec3(.2126,.7152,.0722))));
      c=mix(c,emitter*emissionScale,response.y);
      gl_FragColor=vec4(aerial(c),${options?.alphaToCoverage?'alpha':'1.'});${finish}
    }`;
  return part;
}

export function revisedSky(id:string,top:string,clock:Motion,code:string,horizon:number,span:number,functions='',upper=''){
  return {...landscape(id,top,clock,code,horizon,span,functions,upper),horizon,span};
}
type Sky=ReturnType<typeof revisedSky>;

export function revisedGround(id:string,clock:Motion,settings:EnvironmentSettings,sky:Sky,fragment:string,
  {width=192,length=208,y=-.22,z=-12,fade=true,horizonFinish=''}: {
    width?:number;length?:number;y?:number;z?:number;fade?:boolean;horizonFinish?:string
  }={},
  functions=''):EnvironmentPart{
  const {texture,ready}=imageAsset('environments/'+id+'/surface.webp');
  texture.colorSpace=T.NoColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=4;
  const material=new T.ShaderMaterial({
    transparent:fade,depthWrite:!fade,
    uniforms:{surface:{value:texture},skyMap:{value:sky.texture},time:clock.time,air:color(settings.fog.color)},
    vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;
    uniform sampler2D surface,skyMap;uniform float time;uniform vec3 air;
    ${uvVariation}${backgroundGLSL(id+'/panorama')}${functions}
    void main(){
      vec2 p=vWorld.xz;float distanceXZ=length(p-cameraPosition.xz);
      vec4 grain=texture2D(surface,rotateTile(p*.227,.39)+vec2(.29,.45));
      vec4 fine=texture2D(surface,rotateTile(p*.69,-1.10)+vec2(.61,.05));
      vec3 c;{${fragment}}
      vec3 ray=normalize(vWorld);
      vec2 horizonUV=vec2(.5+atan(ray.x,-ray.z)/6.2831853,${sky.horizon}+asin(ray.y)/${sky.span});
      vec3 skyBase=sampleBackground(skyMap,horizonUV,0.).rgb;
      ${horizonFinish}
      float mist=smoothstep(${settings.fog.near.toFixed(2)}*.7,${settings.fog.far.toFixed(2)}*.79,distanceXZ);
      c=mix(c,mix(air,skyBase,${fade?'.77':'.15'}),mist*${fade?'1.':'.84'});
      gl_FragColor=vec4(c,${fade?'1.-smoothstep(48.,85.,distanceXZ)':'1.'});${finish}
    }`,
  });
  const object=new T.Mesh(new T.PlaneGeometry(width,length).rotateX(-Math.PI/2),material);
  object.position.set(0,y,z);
  object.name=id+'-ground';
  if(fade)object.renderOrder=-5;
  return {object,ready};
}

export interface LightPatch {
  x:number; y:number; z:number; width:number; length:number;
  yaw?:number; strength?:number;
}

// Small decals and upright haze cards share a falloff, without lights or bloom passes.
export function lightPatches(name:string,patches:LightPatch[],tint:string,ground:boolean):EnvironmentPart{
  const geometry=new T.PlaneGeometry(2,2);
  const gains=new Float32Array(patches.length);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{tint:color(tint)},
    vertexShader:`attribute float gain;varying vec2 q;varying float intensity;
      void main(){
        q=uv*2.-1.;vec4 w=instanceMatrix*vec4(position,1.);
        intensity=gain*(1.-smoothstep(13.,57.,length(cameraPosition-w.xyz)));
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`uniform vec3 tint;varying vec2 q;varying float intensity;
      void main(){
        float r=dot(q,q);
        float a=exp(-3.75*r)*(1.-smoothstep(.41,.98,r));
        gl_FragColor=vec4(tint,intensity*a);${finish}
      }`,
  });
  const object=new T.InstancedMesh(geometry,material,patches.length);
  const pose=new T.Object3D();
  pose.rotation.order='YXZ';
  patches.forEach((p,i)=>{
    pose.position.set(p.x,p.y,p.z);
    pose.rotation.set(ground?-Math.PI/2:0,p.yaw??0,0);
    pose.scale.set(p.width,p.length,1);
    pose.updateMatrix();object.setMatrixAt(i,pose.matrix);gains[i]=p.strength??.30;
  });
  geometry.setAttribute('gain',new T.InstancedBufferAttribute(gains,1));
  object.name=name;object.renderOrder=ground?-4:1;
  return {object};
}
