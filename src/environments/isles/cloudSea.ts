import {backgroundGLSL} from '../kit/background';
import * as T from 'three';
import { color, finish } from '../kit/core';
import type { EnvironmentPart, Motion } from '../kit/core';
import { asset, panoramaLayout } from './painting';
import {cloudLightGLSL} from './cloudLight';

const noise=`float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}`;

/** The ocean is OPAQUE, with drifting rounded fields and cloud shadows in the
 * same pass. Real cloud banks above it provide binocular and positional depth. */
export function cloudSea(clock:Motion,backdrop:EnvironmentPart):EnvironmentPart {
  const object=new T.Group();object.name='layered-cloud-ocean';
  let resolve!:()=>void,reject!:(e:unknown)=>void;const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(asset('cloud-floor'),()=>resolve(),undefined,reject);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  const pano=(backdrop.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material.uniforms.map.value as T.Texture;
  const oceanGeo=new T.PlaneGeometry(1800,1800,32,32);
  const base=new T.Mesh(oceanGeo,new T.ShaderMaterial({depthWrite:false,defines:{AUTHORED_NIGHT:1},uniforms:{time:clock.time,map:{value:map},pano:{value:pano},seaBottom:color('#83b7dc'),panoHaze:color('#9dc5d8'),panoShape:{value:new T.Vector3(panoramaLayout.radius,panoramaLayout.height,panoramaLayout.centerY)}},
    vertexShader:`varying vec3 world;void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`uniform float time;uniform sampler2D map,pano;uniform vec3 seaBottom,panoHaze,panoShape;varying vec3 world;${noise}${cloudLightGLSL}${backgroundGLSL('isles/daylight')}
void main(){vec2 p=world.xz*.027+vec2(time*.0017,time*.0008);float n=noise(p)+.38*noise(p*2.2);
float d=length(world.xz);if(d>540.+noise(world.xz*.007)*120.)discard;
vec3 c=texture2D(map,world.xz*.003+vec2(time*.0003,time*.0001)).rgb;
c*=.94+.06*smoothstep(.3,1.1,n);
float shadow=smoothstep(.54,.8,noise(world.xz*.009+vec2(time*.0024,0.)));
c*=1.-shadow*.11;c=mix(c,vec3(.44,.68,.84),smoothstep(320.,800.,d)*.45);
// At long, grazing angles the illustration takes over, keeping billowing cloud
// silhouettes rather than stretching a horizontal texture into visible bands.
// This is still a single opaque floor pass, never a translucent ocean sheet.
vec3 ray=normalize(world-cameraPosition);float a=max(.00001,dot(ray.xz,ray.xz)),b=dot(cameraPosition.xz,ray.xz);
float t=(-b+sqrt(b*b-a*(dot(cameraPosition.xz,cameraPosition.xz)-panoShape.x*panoShape.x)))/a;
vec3 hit=cameraPosition+ray*t;vec2 q=vec2(fract(atan(hit.x,hit.z)/6.283185),(hit.y-panoShape.z+panoShape.y*.5)/panoShape.y);
vec3 farCloud=mix(seaBottom,sampleBackground(pano,q,0.).rgb,smoothstep(0.,.12,q.y));
c=mix(c,farCloud,smoothstep(100.,210.,d));c*=1.-shadow*.07;
if(landscapeAmount>.5){
  // Match the painted dusk at the ocean's far edge, keeping moonlight on the nearer banks.
  float horizonV=.5-panoShape.z/panoShape.y;
  vec3 sky=mix(farCloud,panoHaze,(1.-smoothstep(.008,.14,abs(q.y-horizonV)))*.16);
  float forward=-ray.z/max(.001,length(ray.xz));
  vec3 skyNight=gradeNight(sky,ray.y,forward,.47)*vec3(.86,.95,1.04);
  c=mix(moonlitCloud(c,ray),skyNight,smoothstep(190.,520.,d));
}
gl_FragColor=vec4(c,1.);${finish}}`}));
  base.rotation.x=-Math.PI/2;base.position.y=-42;base.renderOrder=-90;object.add(base);
  const banks=paintedCloudBanks(clock);object.add(banks.object);const m=new T.Object3D();
  // Only three small soft pieces, in one draw; never an ocean-sized alpha sheet.
  const mistGeo=new T.PlaneGeometry(1,1),mistMat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:clock.time},
    vertexShader:`uniform float time;varying vec2 q;void main(){q=uv;vec4 p=instanceMatrix*vec4(position,1.);p.x+=sin(time*.04+p.z)*2.;gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`uniform float time;varying vec2 q;void main(){vec2 p=(q-.5)*2.;float a=pow(max(0.,1.-dot(p,p)),2.)*.075;gl_FragColor=vec4(.76,.88,1.,a);${finish}}`});
  const wisps=new T.InstancedMesh(mistGeo,mistMat,3);
  for(let j=0;j<3;j++){m.position.set(j===0?-38:j===1?47:-67,-28+j*3,j===2?43:-65);m.rotation.set(-.18,0,0);m.scale.set(26,8,1);m.updateMatrix();wisps.setMatrixAt(j,m.matrix);}
  wisps.frustumCulled=false;wisps.name='three-small-cloud-wisps';object.add(wisps);
  return {object,quality(q){wisps.visible=q==='high';},ready:Promise.all([ready,banks.ready]).then(()=>{})};
}

/** Painted opaque cutouts at real distances provide cloud-ocean parallax. No
 * polygonal sphere clumps and no large translucent screen coverage. */
function paintedCloudBanks(clock:Motion):EnvironmentPart {
  let resolve!:()=>void,reject!:(e:unknown)=>void;const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(asset('cloud-bank-v2'),()=>resolve(),undefined,reject);map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  const geo=new T.PlaneGeometry(1,1,16,1),p=geo.getAttribute('position');
  for(let i=0;i<p.count;i++)p.setZ(i,-p.getX(i)*p.getX(i)*.12);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:{time:clock.time,map:{value:map},haze:color('#8fc9eb')},
    vertexShader:`uniform float time;attribute float cloudPhase,cloudFlip,cloudHaze;varying vec2 q;varying vec3 world;varying float air;void main(){vec4 p=instanceMatrix*vec4(position,1.);p.x+=sin(time*.018+cloudPhase)*.8;p.y+=sin(time*.055+cloudPhase)*.3;world=p.xyz;q=vec2(mix(uv.x,1.-uv.x,cloudFlip),uv.y);air=cloudHaze;gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`uniform sampler2D map;uniform float time;uniform vec3 haze;varying vec2 q;varying vec3 world;varying float air;${cloudLightGLSL}
    void main(){vec4 c=texture2D(map,q);if(c.a<.45)discard;float shadow=.015+.015*sin(world.x*.025+world.z*.018-time*.07);c.rgb*=1.-shadow;c.rgb=mix(c.rgb,haze,air);
      vec3 ray=normalize(world-cameraPosition);
      if(landscapeAmount>.5)c.rgb=moonlitCloud(c.rgb,ray);
      gl_FragColor=vec4(c.rgb,1.);${finish}}`});
  const banks=[
    [-34,-36,-37,68,40,0], [38,-37,-47,80,44,0], [0,-47,-64,95,43,0],
    [-60,-42,-92,120,58,.025], [82,-46,-128,146,68,.035], [0,-49,-185,220,55,.05],
    [-140,-35,-235,190,70,.07], [160,-37,-250,190,70,.07],
    [-75,-41,40,100,48,.01], [78,-39,26,96,50,.01], [0,-42,110,150,60,.025],
    // The side towers sit beyond the central card's farthest corner: their
    // planes cannot intersect and produce a straight vertical overlap seam.
    [0,42,285,310,154,.07], [-230,34,320,310,180,.08], [230,24,320,310,170,.08],
  ];
  const object=new T.InstancedMesh(geo,mat,banks.length),m=new T.Object3D(),phase=new Float32Array(banks.length),flip=new Float32Array(banks.length),haze=new Float32Array(banks.length);
  banks.forEach(([x,y,z,w,h,air],i)=>{m.position.set(x,y,z);m.rotation.y=Math.atan2(-x,-z);m.scale.set(w,h,w);m.updateMatrix();object.setMatrixAt(i,m.matrix);phase[i]=i*1.73;flip[i]=z>0?1:i%2;haze[i]=air;});
  geo.setAttribute('cloudPhase',new T.InstancedBufferAttribute(phase,1));geo.setAttribute('cloudFlip',new T.InstancedBufferAttribute(flip,1));geo.setAttribute('cloudHaze',new T.InstancedBufferAttribute(haze,1));
  object.name='painted-layered-cumulus';object.frustumCulled=false;return {object,ready};
}

/** Three narrow shafts share one mesh; all stay above/left of gameplay. */
export function sunShafts(clock:Motion):EnvironmentPart {
  const p:number[]=[],uv:number[]=[],ix:number[]=[];
  for(let i=0;i<3;i++){
    const x=-93+i*10,y=135+i*3,z=-105-i*4,w=1.9+i*.4,endX=x+77,endY=17;
    p.push(x-w,y,z,x+w,y,z,endX+6,endY,z,endX-6,endY,z);uv.push(0,1,1,1,1,0,0,0);
    const n=i*4;ix.push(n,n+1,n+2,n,n+2,n+3);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(ix);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,uniforms:{pulse:clock.beat},
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float pulse;void main(){float edge=1.-smoothstep(0.,.5,abs(q.x-.5));float a=edge*edge*sin(q.y*3.14159)*.053*pulse;gl_FragColor=vec4(.98,.95,.76,a);${finish}}`});
  const object=new T.Mesh(geo,material);object.name='three-narrow-high-sun-shafts';return {object,daylightObjects:[object],additiveMeshes:[object]};
}
