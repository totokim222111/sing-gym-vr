import * as T from 'three';
import type { HousingUniforms } from './housingMaterial';
import { orbTransformGLSL } from './housingMaterial';
/** One additive batch for the tint just outside the bezel and the escaping motes. */
export function faceLightGeometry(z:number,radius:number){
 const p:number[]=[],uv:number[]=[],kind:number[]=[],ids:number[]=[];
 const tri=(a:number[],b:number[],c:number[],mode:number,id:number,coords:number[][])=>{for(const [i,v] of [a,b,c].entries()){p.push(...v);uv.push(...coords[i]);kind.push(mode);ids.push(id);}};
 const quad=(a:number[],b:number[],c:number[],d:number[],mode:number,id:number)=>{tri(a,b,c,mode,id,[[0,0],[1,0],[1,1]]);tri(a,c,d,mode,id,[[0,0],[1,1],[0,1]]);};
 const r=radius*1.65;quad([-r,-r,z+.002],[r,-r,z+.002],[r,r,z+.002],[-r,r,z+.002],0,0);
 for(let j=0;j<4;j++)quad([-.004,-.004,z],[.004,-.004,z],[.004,.004,z],[-.004,.004,z],2,j);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('lightKind',new T.Float32BufferAttribute(kind,1));g.setAttribute('lightId',new T.Float32BufferAttribute(ids,1));return g;
}
export function faceLightMaterial(u:HousingUniforms & {nightAmount:{value:number}},z:number,scale={value:1}){return new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,uniforms:{nightAmount:u.nightAmount,clock:u.clock,pulse:u.pulse,faceZ:{value:z},orbScale:scale},vertexShader:`${orbTransformGLSL}
attribute float lightKind;attribute float lightId;varying vec2 vUv;varying vec3 vTint;varying float vKind;varying float vOpacity;uniform float clock;uniform float faceZ;uniform float pulse;uniform float orbScale,nightAmount;
void main(){vUv=uv;vTint=instanceColor;vKind=lightKind;vec3 p=position;float phase=clock*.65+orbState.w*3.+lightId;float reach=inversesqrt(orbScale);if(lightKind>1.5){float t=fract(clock*.6+lightId*.24+orbState.w);p.xy+=vec2(cos(phase*1.7),sin(phase*1.7))*(.08+t*.074);p.z=faceZ+t*.18*reach;}
float eyeDistance=length((modelViewMatrix*instanceMatrix[3]).xyz);float nearFade=mix(.30,1.,smoothstep(.45,1.75,eyeDistance));
vOpacity=orbState.x*orbState.z*(.83+.17*pulse)*(.78+.22*sin(phase))*mix(1.,reach,.55)*nearFade;gl_Position=projectionMatrix*modelViewMatrix*orbTransform(p);}`,
fragmentShader:`varying vec2 vUv;varying vec3 vTint;varying float vKind;varying float vOpacity;void main(){float a;if(vKind<.5){float r=length(vUv-.5)*2.;a=smoothstep(.63,.70,r)*(1.-smoothstep(.72,1.,r))*.13;}else a=(1.-smoothstep(.07,.47,length(vUv-.5)))*.46;gl_FragColor=vec4(mix(vTint,vec3(1.),.18),a*vOpacity);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});}
