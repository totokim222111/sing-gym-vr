import * as T from 'three';
import { color, finish, seeded } from '../kit';
import type { EnvironmentPart, Motion } from '../kit';

export function gulls(clock:Motion):EnvironmentPart {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    0,0,.2,-.32,.05,0,-.85,.19,-.09,0,0,.2,-.85,.19,-.09,-.38,-.035,.15,
    0,0,.2,.32,.05,0,.85,.19,-.09,0,0,.2,.85,.19,-.09,.38,-.035,.15,
    -.045,0,.24,.045,0,.24,0,-.02,-.28,
  ],3));
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:clock.time},vertexShader:`uniform float time;varying float wing;void main(){vec3 p=position;vec3 base=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float phase=base.y;p.y+=sin(time*.9+phase)*abs(p.x)*.09;wing=abs(p.x);vec4 w=instanceMatrix*vec4(p,1.);float a=time*.035+phase;w.x+=sin(a)*12.;w.z+=cos(a)*7.;w.y+=sin(a*.7)*1.4;gl_Position=projectionMatrix*modelViewMatrix*w;}`,fragmentShader:`varying float wing;void main(){vec3 c=wing>.64?vec3(.18,.19,.30):vec3(.85,.76,.72);gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,3),m=new T.Object3D();
  for(let i=0;i<3;i++){m.position.set(i===0?-20:21+i*3,6+i*1.7,-27-i*5);m.rotation.y=i===0?-.3:2.7;m.scale.setScalar(.7+i*.1);m.updateMatrix();object.setMatrixAt(i,m.matrix);}
  object.frustumCulled=false;object.name='three-near-gliding-gulls';return {object};
}

export function windSeeds(clock:Motion):EnvironmentPart {
  const rand=seeded(74),geo=new T.PlaneGeometry(.045,.09),count=56,phase=new Float32Array(count);
  for(let i=0;i<count;i++)phase[i]=rand()*20;
  geo.setAttribute('seedPhase',new T.InstancedBufferAttribute(phase,1));
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:clock.time},vertexShader:`uniform float time;attribute float seedPhase;varying vec2 q;varying float shade;void main(){q=uv;shade=fract(seedPhase);vec3 p=position;p.x+=sin(time+seedPhase)*position.y;vec4 w=instanceMatrix*vec4(p,1.);w.x=mod(w.x+time*.11+seedPhase+18.,36.)-18.;w.y+=sin(time*.43+seedPhase)*.3;w.z+=sin(time*.13+seedPhase)*.7;gl_Position=projectionMatrix*modelViewMatrix*w;}`,fragmentShader:`varying vec2 q;varying float shade;void main(){float s=pow(abs(q.x-.5)*2.,1.5)+pow(abs(q.y-.5)*2.,1.5);if(s>.95)discard;vec3 c=shade>.45?vec3(.75,.64,.38):vec3(.85,.48,.45);gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(geo,mat,count),m=new T.Object3D();for(let i=0;i<count;i++){m.position.set((rand()-.5)*32,.4+rand()*3.1,-3-rand()*22);m.rotation.set(rand(),rand()*6.28,rand()*3);m.updateMatrix();object.setMatrixAt(i,m.matrix);}object.frustumCulled=false;object.name='windborne-petals-and-grass-seeds';return {object};
}

/** Small moving beam geometry, never a screen-sized additive veil. */
export function lighthouse(clock:Motion):EnvironmentPart {
  const root=new T.Group();root.name='rotating-lighthouse-beacon';
  const lamp=new T.Mesh(new T.SphereGeometry(.19,8,6),new T.MeshBasicMaterial({color:'#ffdb9a',fog:false}));root.add(lamp);
  const beamGeo=new T.ConeGeometry(1.6,19,10,1,true);beamGeo.rotateZ(-Math.PI/2);beamGeo.translate(9.5,0,0);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{time:clock.time,tint:color('#ffd099')},vertexShader:`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform vec3 tint;varying vec3 p;void main(){float a=(1.-p.x/19.)*.047;gl_FragColor=vec4(tint,max(0.,a));${finish}}`});
  const beam=new T.Mesh(beamGeo,mat),opposite=new T.Mesh(beamGeo,mat);root.add(beam,opposite);
  const flare=new T.Mesh(new T.PlaneGeometry(1.5,1.5),new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{power:{value:0}},vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float power;varying vec2 q;void main(){float r=length(q-.5)*2.;gl_FragColor=vec4(vec3(1.,.65,.3),pow(max(0.,1.-r),3.)*power);${finish}}`}));
  root.add(flare);root.position.set(-57,10.4,-116.9);
  const power=(flare.material as T.ShaderMaterial).uniforms.power;
  return {object:root,update(t){beam.rotation.y=t*.46;opposite.rotation.y=t*.46+Math.PI;power.value=Math.pow(Math.abs(Math.cos(t*.46+1.117)),36)*.8;}};
}
