import * as T from 'three';
import { color, finish, fogGLSL, fogUniforms, seeded } from '../kit/core';
import type { EnvironmentPart, Motion } from '../kit/core';
import type { EnvironmentSettings } from '../types';
import { asset } from './painting';
import { bakeHeightAO, paintedLightingGLSL, lightingUniforms } from '../../render/sceneLook';

/** The deck sits at the nose of a cape: short ahead and on both sides, long
 * behind. This footprint is shared by the mesh and vegetation placement. */
export function capeBoundary(a:number):readonly [number,number] {
  const c=Math.cos(a),s=Math.sin(a),ripple=1+.018*Math.sin(a*7);
  return [s*(c>0?5.5+c*1.1:5.5)*ripple,c*(c>0?15.5:4.7)*ripple];
}
const topY=(f:number,x:number,z:number)=>-.24+.025*Math.sin(x*.7+z*.3)-.43*T.MathUtils.smoothstep(f,.84,1);
export function capeFloor(x:number,z:number) {
  const a=Math.atan2(x/5.5,z/(z>0?15.5:4.7));
  const c=Math.cos(a),ripple=1+.018*Math.sin(a*7);
  const f=Math.hypot(x/((c>0?5.5+c*1.1:5.5)*ripple),z/((c>0?15.5:4.7)*ripple));
  return f<.88?topY(f,x,z):undefined;
}

export function meadow(settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const object=new T.Group();object.name='near-island-meadow';
  let resolve!:()=>void,reject!:(e:unknown)=>void;const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(asset('meadow-v2'),()=>resolve(),undefined,reject);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const pos:number[]=[],idx:number[]=[],lip:number[]=[],segments=128,rings=16;
  for(let r=0;r<=rings;r++)for(let i=0;i<=segments;i++){
    const a=i/segments*Math.PI*2,f=r/rings,b=capeBoundary(a),x=b[0]*f,z=b[1]*f;
    pos.push(x,topY(f,x,z),z);lip.push(f);
    if(r<rings&&i<segments){const n=r*(segments+1)+i;idx.push(n,n+segments+1,n+1,n+1,n+segments+1,n+segments+2);}
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('capeRim',new T.Float32BufferAttribute(lip,1));geo.setIndex(idx);geo.computeVertexNormals();
  const lighting=lightingUniforms(settings.lighting);
  const material=new T.ShaderMaterial({uniforms:{...fogUniforms(settings),...lighting,map:{value:map},soil:color('#8b704f')},side:T.DoubleSide,
    vertexShader:`attribute float capeRim;varying float rim;varying vec3 vWorld;varying vec3 vNormal;void main(){rim=capeRim;vWorld=position;vNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${fogGLSL}${paintedLightingGLSL}uniform sampler2D map;uniform vec3 soil;varying float rim;
void main(){vec2 q=vec2(vWorld.x/15.+.5,(vWorld.z+5.5)/22.);vec3 c=texture2D(map,q).rgb;c=mix(c,soil,smoothstep(.82,.87,rim)*.82);
vec3 n=normalize(vNormal);n*=n.y<0.?-1.:1.;c=mix(c,paintedDiffuse(c,n,.96),.52);gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const top=new T.Mesh(geo,material);top.name='cape-grass-top';object.add(top);

  // A rolled grass lip blends into a smoothly rounded soil/stone section.
  const edgeP:number[]=[],edgeI:number[]=[],scales=[1,1.008,.99,.95,.88,.77],heights=[-.67,-.86,-1.1,-1.45,-1.95,-2.65];
  for(let r=0;r<scales.length;r++)for(let i=0;i<=segments;i++){
    const a=i/segments*Math.PI*2,b=capeBoundary(a),x=b[0]*scales[r],z=b[1]*scales[r];
    edgeP.push(x,heights[r]+.025*Math.sin(x*.7+z*.3),z);
    if(r<scales.length-1&&i<segments){const n=r*(segments+1)+i;edgeI.push(n,n+1,n+segments+1,n+1,n+segments+2,n+segments+1);}
  }
  const edgeGeo=new T.BufferGeometry();edgeGeo.setAttribute('position',new T.Float32BufferAttribute(edgeP,3));edgeGeo.setIndex(edgeI);edgeGeo.computeVertexNormals();
  bakeHeightAO(edgeGeo,.57);
  const edgeMat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...fogUniforms(settings),...lighting,grass:color('#71983e'),soil:color('#8b704f'),rock:color('#527484')},
    vertexShader:`attribute float lookAO;varying float ao;varying vec3 vWorld;varying vec3 vNormal;void main(){ao=lookAO;vWorld=position;vNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${fogGLSL}${paintedLightingGLSL}uniform vec3 grass,soil,rock;varying float ao;
    void main(){vec3 n=normalize(vNormal)*(gl_FrontFacing?1.:-1.);vec3 c=mix(rock,soil,smoothstep(-1.9,-.9,vWorld.y));c=mix(c,grass,smoothstep(-1.,-.63,vWorld.y));
    c=paintedLight(c,n,normalize(cameraPosition-vWorld),ao,.045);gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const edge=new T.Mesh(edgeGeo,edgeMat);edge.name='cape-rounded-edge';object.add(edge);
  const tufts=vegetation(settings,clock);object.add(tufts.object);
  return {object,quality:tufts.quality,ready:Promise.all([ready,tufts.ready]).then(()=>{})};
}

function vegetation(settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  let resolve!:()=>void,reject!:(e:unknown)=>void;const ready=new Promise<void>((a,b)=>{resolve=a;reject=b;});
  const map=new T.TextureLoader().load(asset('tufts-v2'),()=>resolve(),undefined,reject);map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0,0,0,-.5,0,0,.5,0,1,-.5,0,1,.5],3));
  geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1],2));geo.setIndex([0,1,2,1,3,2,4,5,6,5,7,6]);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...fogUniforms(settings),...lightingUniforms(settings.lighting),time:clock.time,map:{value:map}},
    vertexShader:`uniform float time;attribute float tuftTile,tuftTint;varying vec2 q;varying float tint,ao;varying vec3 vWorld;varying vec3 vNormal;void main(){vec3 p=position;vec4 centre=instanceMatrix*vec4(0,0,0,1);p.x+=sin(time*1.2+centre.x*.8+centre.z*.5)*p.y*p.y*.078;vec4 world=modelMatrix*instanceMatrix*vec4(p,1.);vWorld=world.xyz;vNormal=vec3(0,1,0);q=(clamp(uv,vec2(.002),vec2(.998))+vec2(mod(tuftTile,2.),1.-floor(tuftTile/2.)))*.5;tint=tuftTint;ao=mix(.69,1.,position.y);gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`${fogGLSL}${paintedLightingGLSL}uniform sampler2D map;varying vec2 q;varying float tint,ao;void main(){vec4 c=texture2D(map,q);if(c.a<.45)discard;vec3 lit=paintedDiffuse(c.rgb*tint,vec3(0,1,0),ao);gl_FragColor=vec4(aerial(mix(c.rgb,lit,.62)),1.);${finish}}`});
  const count=820,object=new T.InstancedMesh(geo,mat,count),m=new T.Object3D(),rand=seeded(456),tile=new Float32Array(count),tint=new Float32Array(count);
  for(let i=0;i<count;i++){
    let x:number,z:number,f:number;
    do{const a=rand()*Math.PI*2,b=capeBoundary(a);f=Math.sqrt(rand())*.93;x=b[0]*f;z=b[1]*f;}while(Math.hypot(x,z)<2.9||(z<1.6&&Math.abs(x)<2.85));
    m.position.set(x,topY(f,x,z)-.02,z);m.rotation.y=rand()*Math.PI*2;
    const w=.30+rand()*.23;m.scale.set(w,.38+rand()*.22,w);m.updateMatrix();object.setMatrixAt(i,m.matrix);
    const flowerPatch=Math.sin(x*1.5+z*.43)+Math.cos(z*1.17-x*.2)>1.1;
    tile[i]=flowerPatch?(i%3===0?3:i%3===1?2:0):1;tint[i]=.87+rand()*.13;
  }
  geo.setAttribute('tuftTile',new T.InstancedBufferAttribute(tile,1));geo.setAttribute('tuftTint',new T.InstancedBufferAttribute(tint,1));
  object.name='painted-grass-and-flower-tufts';object.frustumCulled=false;
  return {object,ready,quality(q){object.count=q==='high'?count:q==='mid'?530:270;}};
}
