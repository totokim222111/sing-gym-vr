import * as T from 'three';
import { color, finish, fogGLSL, fogUniforms } from './core';
import type { EnvironmentPart, Motion } from './core';
import type { EnvironmentSettings } from '../types';

export interface WaterOptions { y?:number; size?:number; deep?:string; reflectedSky?:string; sunDirection:readonly [number,number,number]; waveHeight?:number; flow?:number; compact?:boolean }
export function water(o:WaterOptions,settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const size=o.size??1400,geometry=new T.PlaneGeometry(2,2,56,56);geometry.rotateX(-Math.PI/2);
  const positions=geometry.getAttribute('position');
  const spread=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),2.55)*size*.5;
  for(let i=0;i<positions.count;i++)positions.setXYZ(i,spread(positions.getX(i)),0,spread(positions.getZ(i)));
  // The coarse grid is enough for centimetre displacement in XR and at night.
  // Keep reflection, ripples and fog per fragment.
  const dayIndices=geometry.index!.array,nightIndices:number[]=[];
  for(let z=0;z<56;z+=2)for(let x=0;x<56;x+=2){
    const a=z*57+x,b=a+114;nightIndices.push(a,b,a+2,b,b+2,a+2);
  }
  const indices=new Uint16Array(dayIndices.length+nightIndices.length);
  indices.set(dayIndices);indices.set(nightIndices,dayIndices.length);
  geometry.setIndex(new T.BufferAttribute(indices,1));
  const grid=(night:boolean)=>{
    const compact=night||o.compact;
    geometry.setDrawRange(compact?dayIndices.length:0,compact?nightIndices.length:dayIndices.length);
  };
  grid(false);
  const material=new T.ShaderMaterial({depthWrite:false,uniforms:{...fogUniforms(settings),time:clock.time,pulse:clock.beat,deep:color(o.deep??'#208b9d'),sky:color(o.reflectedSky??'#83cbea'),sun:{value:new T.Vector3(...o.sunDirection).normalize()},wave:{value:o.waveHeight??.018},flow:{value:o.flow??1}},vertexShader:`uniform float time,wave;varying vec3 vWorld;varying vec3 vNormal;
void main(){vec3 p=position;float nearWave=1.-smoothstep(8.,70.,length(p.xz));p.y+=sin(p.x*.9+time*.65)*sin(p.z*1.2+time*.3)*wave*nearWave;vec4 world=modelMatrix*vec4(p,1.);vWorld=world.xyz;vNormal=vec3(0.,1.,0.);gl_Position=projectionMatrix*viewMatrix*world;}`,fragmentShader:`${fogGLSL}
uniform float time,pulse,flow;uniform vec3 deep,sky,sun;
float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec3 view=normalize(cameraPosition-vWorld);float fresnel=pow(1.-clamp(view.y,0.,1.),2.);vec3 c=mix(deep,sky,.18+.77*fresnel);
vec2 q=vWorld.xz;float phase=q.y*2.8+sin(q.x*.33+time*.24)+time*.7*flow;
float ripple=smoothstep(.963,.995,sin(phase))*(1.-smoothstep(.18,1.,fwidth(phase)))*(1.-smoothstep(20.,260.,length(q)));
c=mix(c,sky,ripple*.16);vec2 toSun=normalize(sun.xz);vec2 v=q/max(length(q),.001);float align=dot(v,toSun);float width=.996-.007*smoothstep(2.,220.,length(q));
// Anchor glints to the water. Fade subpixel highlights instead of
// advancing a hard noise threshold independently under each eye.
float path=smoothstep(width,1.,align);vec2 cells=q*vec2(2.8,5.);
float seed=hash(floor(cells));vec2 uv=fract(cells)-.5;
float sparkle=smoothstep(.84,.96,seed)*(1.-smoothstep(.04,.24,dot(uv,uv)))*
  (1.-smoothstep(.27,.95,length(fwidth(cells))))*pow(max(0.,sin(time*1.8+seed*19.)),4.);
c+=vec3(1.,.65,.2)*path*(.11+sparkle*.7)*pulse*(.4+.6*fresnel);
gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const surface=new T.Mesh(geometry,material);surface.position.y=o.y??-.5;surface.renderOrder=-50;surface.name='opaque-toon-water';
  // A narrow, clipped glint path is drawn after the painted reflection. No full
  // screen pass or reflection target; only the path's fragments survive.
  const glintMat=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms:{time:clock.time,pulse:clock.beat,sun:{value:new T.Vector3(...o.sunDirection).normalize()}},vertexShader:`varying vec3 vWorld;void main(){vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,fragmentShader:`uniform float time,pulse;uniform vec3 sun;varying vec3 vWorld;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec2 q=vWorld.xz;float path=pow(max(0.,dot(normalize(q),normalize(sun.xz))),180.);if(path<.03||length(q)<5.)discard;
float row=sin(q.y*15.+sin(q.x*2.)+time*.7);float dots=step(.72,hash(floor(q*vec2(3.,7.))))*pow(max(0.,sin(time*2.+hash(floor(q))*25.)),3.);
float glint=path*(.025+max(0.,row-.5)*.26+dots*.25)*pulse;gl_FragColor=vec4(vec3(1.,.70,.26),glint);${finish}}`});
  const glintGeometry=new T.PlaneGeometry(o.size??1400,o.size??1400);glintGeometry.rotateX(-Math.PI/2);
  const highlight=new T.Mesh(glintGeometry,glintMat);highlight.position.y=(o.y??-.5)+.005;highlight.renderOrder=-20;highlight.name='narrow-golden-sun-path';highlight.userData.largeAdditiveSurface=true;
  const object=new T.Group();object.add(surface,highlight);return {object,additiveMeshes:[highlight],mood:grid};
}

export interface WaterfallOptions { x:number; z:number; top:number; bottom:number; width:number; mist?:boolean }
export function waterfall(o:WaterfallOptions,clock:Motion):EnvironmentPart {
  const object=new T.Group();object.position.set(o.x,o.bottom,o.z);object.name='waterfall';const h=o.top-o.bottom;
  for(let layer=0;layer<3;layer++){
    const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:layer>0,depthWrite:layer===0,uniforms:{time:clock.time,tint:color(layer===0?'#6bc9e4':layer===1?'#d5f7ff':'#ffffff'),layer:{value:layer}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float time,layer;uniform vec3 tint;varying vec2 vUv;
void main(){float edge=.05+.025*sin(vUv.y*44.+time*1.8+layer);if(vUv.x<edge||vUv.x>1.-edge)discard;
float stripes=sin(vUv.x*83.+sin(vUv.y*18.+time*6.)*.7);float streak=step(.3,stripes);float rush=.83+.17*sin(vUv.y*80.+time*14.+vUv.x*22.);float a=layer<.5?1.:streak*(layer<1.5?.6:.65);gl_FragColor=vec4(tint*rush,a);${finish}}`});
    const curtain=new T.Mesh(new T.PlaneGeometry(o.width*(1-layer*.15),h,12,30),material);curtain.position.set(layer*.12,h/2,layer*.12);object.add(curtain);
  }
  const puffGeo=new T.SphereGeometry(1,10,7),puffMat=new T.MeshBasicMaterial({color:'#dff9ff',fog:true});
  const spray=new T.InstancedMesh(puffGeo,puffMat,12);const m=new T.Object3D();object.add(spray);spray.frustumCulled=false;
  const update=(time:number)=>{for(let i=0;i<12;i++){const phase=time*1.15+i*1.7,s=.8+.2*Math.sin(phase);m.position.set(Math.sin(i*2.4)*o.width*.65,Math.abs(Math.sin(phase))*.85,Math.cos(i*2.4)*o.width*.35+.6);m.scale.set(s*(.9+i%3*.25),s*.7,s*.7);m.updateMatrix();spray.setMatrixAt(i,m.matrix);}spray.instanceMatrix.needsUpdate=true;};update(0);
  if(o.mist!==false){const mist=mistRibbon({x:0,y:1.2,z:1,width:o.width*3,height:3,opacity:.12},clock);object.add(mist.object);}
  return {object,update};
}

export interface MistOptions { x?:number;y:number;z:number;width:number;height:number;opacity?:number;color?:string }
export function mistRibbon(o:MistOptions,clock:Motion):EnvironmentPart {
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{time:clock.time,tint:color(o.color??'#d3eef8'),alpha:{value:o.opacity??.09}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float time,alpha;uniform vec3 tint;varying vec2 vUv;void main(){float edge=pow(max(0.,sin(vUv.x*3.14159)),.7)*pow(max(0.,sin(vUv.y*3.14159)),1.5);float w=.55+.2*sin(vUv.x*42.+time*.04)+.2*sin(vUv.x*17.-time*.03);gl_FragColor=vec4(tint,alpha*edge*w);${finish}}`});
  const object=new T.Mesh(new T.PlaneGeometry(o.width,o.height),material);object.position.set(o.x??0,o.y,o.z);object.renderOrder=2;return {object};
}
