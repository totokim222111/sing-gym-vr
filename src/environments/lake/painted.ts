import * as T from 'three';
import { color, finish, fogUniforms, heightFogGLSL } from '../kit/core';
import type { EnvironmentPart, Motion } from '../kit/core';
import type { EnvironmentSettings } from '../types';

export interface CardOptions {
  name:string; url:string; yaw:number; radius:number; width:number; height:number;
  base?:number; haze?:number; flip?:boolean; waterfall?:boolean;
}

/** Cylindrical matte cards retain slight head-motion parallax. Their mirrored
 * copies share both geometry and sampler, including the silhouette alpha. */
type CardMap={map:T.Texture;ready:Promise<void>};
function cardMap(url:string):CardMap{
  let resolve!:()=>void,reject!:(reason:unknown)=>void;
  const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(url,resolve,undefined,reject);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  return {map,ready};
}
export function paintedCard(o:CardOptions,settings:EnvironmentSettings,clock:Motion,cache?:Map<string,CardMap>):EnvironmentPart{
  const image=cache?.get(o.url)??cardMap(o.url);
  cache?.set(o.url,image);const {map,ready}=image;
  const geometry=new T.PlaneGeometry(o.width,o.height,32,1);
  const p=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  const angle=T.MathUtils.degToRad(o.yaw),base=o.base??-.5;
  for(let i=0;i<p.count;i++){
    const theta=angle+p.getX(i)/o.radius;
    p.setXYZ(i,Math.sin(theta)*o.radius,p.getY(i)+o.height/2+base,-Math.cos(theta)*o.radius);
    if(o.flip)uv.setX(i,1-uv.getX(i));
  }
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const group=new T.Group();group.name=o.name;
  for(let mirror=0;mirror<2;mirror++){
    const material=new T.ShaderMaterial({side:T.DoubleSide,alphaToCoverage:true,depthWrite:true,
      uniforms:{...fogUniforms(settings),map:{value:map},time:clock.time,mirror:{value:mirror},pigmentHaze:{value:o.haze??.04},
        water:color('#69b6d2'),flow:{value:o.waterfall?1:0}},
      vertexShader:`uniform float time,mirror;varying vec2 vUv;varying float vHeight;varying vec3 world;
      void main(){vUv=uv;vHeight=position.y+.5;vec3 p=position;
      if(mirror>.5){p.y=-1.-p.y;p.x+=sin(p.y*1.1+time*.65)*.095+sin(p.y*3.7-time*.32)*.035;}
      world=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
      fragmentShader:`${heightFogGLSL}uniform sampler2D map;uniform float time,mirror,pigmentHaze,flow;uniform vec3 water;
      varying vec2 vUv;varying float vHeight;varying vec3 world;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
      void main(){vec2 q=vUv;if(mirror>.5)q.x+=sin(vHeight*1.8+time*.7)*.00065;
      vec4 tex=texture2D(map,q);if(tex.a<.48)discard;vec3 c=tex.rgb;
      // Only the painted white/cyan fall moves: no separate striped curtain.
      float channel=smoothstep(.34,.48,q.x)*(1.-smoothstep(.82,.92,q.x));
      float white=smoothstep(.46,.76,c.b)*smoothstep(.38,.66,c.g)*(1.-smoothstep(.04,.2,c.r-c.b));
      float mask=flow*channel*white*(1.-smoothstep(.73,.91,q.y));
      if(mask>.003){
      float rush=noise(vec2(q.x*175.,q.y*37.+time*1.45));
      float veins=noise(vec2(q.x*73.+noise(q*16.)*1.4,q.y*15.+time*.77));
      c=mix(c,c*(.85+.19*rush)+vec3(.08,.12,.14)*veins,mask*.72);
      }
      c=mix(heightFog(c,world),haze,pigmentHaze);
      if(mirror>.5){float ripple=.975+.025*sin(vHeight*1.4+time*.8);c=mix(c,water,.21)*ripple;}
      gl_FragColor=vec4(c,tex.a);${finish}}`});
    const mesh=new T.Mesh(geometry,material);mesh.renderOrder=mirror===0?-29:-34;
    mesh.name=`${o.name}${mirror?'-reflection':''}`;group.add(mesh);
  }
  return {object:group,ready};
}

/** Painted cumulus patches: one instanced draw, slow continuous drift. */
export function paintedClouds(url:string,clock:Motion):EnvironmentPart {
  let resolve!:()=>void,reject!:(reason:unknown)=>void;
  const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(url,resolve,undefined,reject);map.colorSpace=T.SRGBColorSpace;
  const geometry=new T.PlaneGeometry(1,1);
  const material=new T.ShaderMaterial({side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
    uniforms:{map:{value:map},time:clock.time},
    vertexShader:`uniform float time;varying vec2 vUv;void main(){vUv=uv;vec4 p=instanceMatrix*vec4(position,1.);p.x+=sin(time*.006+p.z)*2.8;gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`uniform sampler2D map;varying vec2 vUv;void main(){vec4 c=texture2D(map,vUv);if(c.a<.02)discard;gl_FragColor=vec4(c.rgb,smoothstep(.12,.86,c.a));${finish}}`});
  const object=new T.InstancedMesh(geometry,material,5),m=new T.Object3D();
  const patches=[[-104,92,-210,69,30],[126,95,-212,76,32],[-170,60,140,65,26],[155,73,180,77,30],[212,83,20,58,26]];
  for(let i=0;i<patches.length;i++){
    const [x,y,z,w,h]=patches[i];m.position.set(x,y,z);m.lookAt(0,y,0);m.scale.set(w,h,1);m.updateMatrix();object.setMatrixAt(i,m.matrix);
  }
  object.frustumCulled=false;object.name='painted-drifting-cumulus';object.renderOrder=-28;
  return {object,ready};
}
