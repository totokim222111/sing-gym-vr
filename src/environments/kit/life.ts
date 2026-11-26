import * as T from 'three';
import { color, finish, fogGLSL, fogUniforms, seeded } from './core';
import type { EnvironmentPart, Motion } from './core';
import type { EnvironmentSettings } from '../types';

export interface CloudOptions { clusters:readonly (readonly [number,number,number,number])[]; color?:string; shade?:string; seed?:number }
export function clouds(o:CloudOptions,clock:Motion):EnvironmentPart {
  const rand=seeded(o.seed??91),geo=new T.SphereGeometry(1,16,10),pos=geo.getAttribute('position');
  for(let i=0;i<pos.count;i++)pos.setY(i,Math.max(-.24,pos.getY(i)));geo.computeVertexNormals();
  const material=new T.ShaderMaterial({uniforms:{time:clock.time,lit:color(o.color??'#fff5dc'),shade:color(o.shade??'#b7b9d8')},vertexShader:`uniform float time;varying vec3 vN;varying float h;void main(){vec4 p=instanceMatrix*vec4(position,1.);p.x+=sin(time*.008+p.z*.02)*2.;vN=normal;h=position.y;gl_Position=projectionMatrix*modelViewMatrix*p;}`,fragmentShader:`uniform vec3 lit,shade;varying vec3 vN;varying float h;void main(){float n=dot(normalize(vN),normalize(vec3(-.5,.8,.2)));float r=n<-.2?0.:n<.45?.6:1.;vec3 c=mix(shade,lit,r);c=mix(shade,c,smoothstep(-.25,.12,h));gl_FragColor=vec4(c,1.);${finish}}`});
  const count=o.clusters.length*9,object=new T.InstancedMesh(geo,material,count),m=new T.Object3D();let i=0;
  for(const [x,y,z,s] of o.clusters)for(let p=0;p<9;p++){
    const r=s*(.75+rand()*.4);m.position.set(x+(p-4)*s*.5,y+(1-Math.abs(p-4)/4)*s*.55,z+(rand()-.5)*s*.7);m.scale.set(r,r*(.8+rand()*.2),r*.7);m.updateMatrix();object.setMatrixAt(i++,m.matrix);
  }object.frustumCulled=false;object.name='flat-bottom-toon-clouds';return {object};
}

export interface BirdOptions { count?:number; distance?:number; altitude?:number; color?:string; spread?:number; seed?:number }
export function birds(o:BirdOptions,clock:Motion):EnvironmentPart {
  const count=o.count??24,rand=seeded(o.seed??31),geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,.16,-.55,.12,-.12,-.16,.02,-.04,0,0,.16,.16,.02,-.04,.55,.12,-.12],3));geometry.computeVertexNormals();
  const phase=new Float32Array(count),group=new Float32Array(count),m=new T.Object3D();
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:clock.time,tint:color(o.color??'#294f75'),distance:{value:Math.max(40,o.distance??95)},altitude:{value:o.altitude??30},spread:{value:o.spread??125}},vertexShader:`uniform float time,distance,altitude,spread;attribute float birdPhase,flock;void main(){vec3 p=position;p.y+=sin(time*4.2+birdPhase)*abs(p.x)*.65;vec4 v=instanceMatrix*vec4(p,1.);float t=time*.022+flock*3.14159;v.x+=sin(t)*spread;v.z-=distance+cos(t)*15.;v.y+=altitude+sin(t*.7)*4.;gl_Position=projectionMatrix*modelViewMatrix*v;}`,fragmentShader:`uniform vec3 tint;void main(){gl_FragColor=vec4(tint,1.);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,count);
  for(let i=0;i<count;i++){phase[i]=rand()*Math.PI*2;group[i]=i<count*.65?0:1;const j=i%Math.ceil(count*.65);m.position.set((j%2?1:-1)*j*1.7,Math.sin(i)*1.1,j*1.9);m.scale.setScalar(.7+rand()*.4);m.updateMatrix();object.setMatrixAt(i,m.matrix);}
  geometry.setAttribute('birdPhase',new T.InstancedBufferAttribute(phase,1));geometry.setAttribute('flock',new T.InstancedBufferAttribute(group,1));object.frustumCulled=false;object.name='distant-flapping-flocks';return {object,daylightObjects:[object]};
}

export interface GrassOptions { patches:readonly (readonly [number,number,number,number])[]; count?:number; color?:string; seed?:number }
export function grass(o:GrassOptions,settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const rand=seeded(o.seed??19),geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute([-.12,0,0,.12,0,0,0,1,0,0,0,-.12,0,0,.12,0,1,0],3));geometry.computeVertexNormals();
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...fogUniforms(settings),time:clock.time,tint:color(o.color??'#71ad59')},vertexShader:`uniform float time;varying vec3 vWorld;varying vec3 vNormal;void main(){vec3 p=position;vec4 centre=instanceMatrix*vec4(0.,0.,0.,1.);p.x+=sin(time*1.2+centre.x*.6+centre.z*.4)*p.y*p.y*.22;vec4 world=modelMatrix*instanceMatrix*vec4(p,1.);vWorld=world.xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*world;}`,fragmentShader:`${fogGLSL}uniform vec3 tint;void main(){gl_FragColor=vec4(aerial(tint),1.);${finish}}`});
  const count=o.count??180,object=new T.InstancedMesh(geometry,material,count),m=new T.Object3D();
  for(let i=0;i<count;i++){const p=o.patches[i%o.patches.length];m.position.set(p[0]+(rand()-.5)*p[3],p[1],p[2]+(rand()-.5)*p[3]);m.rotation.y=rand()*Math.PI;m.scale.setScalar(.6+rand()*1.1);m.updateMatrix();object.setMatrixAt(i,m.matrix);}object.frustumCulled=false;object.name='wind-grass';return {object};
}

export interface TreeOptions { trees:readonly (readonly [number,number,number,number])[]; color?:string; shape?:'cone'|'round' }
export function trees(o:TreeOptions,settings:EnvironmentSettings):EnvironmentPart {
  const geometry=o.shape==='round'?new T.SphereGeometry(1,9,6):new T.ConeGeometry(1,2,8),material=new T.ShaderMaterial({uniforms:{...fogUniforms(settings),tint:color(o.color??'#388e68')},vertexShader:`varying vec3 vWorld;varying vec3 vNormal;void main(){vec4 p=instanceMatrix*vec4(position,1.);vWorld=(modelMatrix*p).xyz;vNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*p;}`,fragmentShader:`${fogGLSL}uniform vec3 tint;void main(){float d=dot(normalize(vNormal),normalize(vec3(-.6,.7,.3)));float s=d<-.2?.58:d<.5?.8:1.;gl_FragColor=vec4(aerial(tint*s),1.);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,o.trees.length*3),m=new T.Object3D();let i=0;
  for(const [x,y,z,s] of o.trees)for(let j=0;j<3;j++){m.position.set(x+(j-1)*s*.35,y+s*(.65+j*.45),z);m.scale.set(s*(1-j*.2),s*.8,s*(1-j*.2));m.updateMatrix();object.setMatrixAt(i++,m.matrix);}object.name='toon-tree-clumps';return {object};
}

export function particles(clock:Motion,options:{count?:number;color?:string;seed?:number}={}):EnvironmentPart {
  const count=options.count??100,rand=seeded(options.seed??13),p=new Float32Array(count*3),geometry=new T.BufferGeometry();for(let i=0;i<count;i++)p.set([(rand()-.5)*25,.5+rand()*6,-3-rand()*25],i*3);geometry.setAttribute('position',new T.BufferAttribute(p,3));
  const material=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms:{time:clock.time,tint:color(options.color??'#fff1bb')},vertexShader:`uniform float time;varying float fade;void main(){vec3 p=position;p.x+=sin(time*.08+p.z)*.7;p.y+=sin(time*.13+p.x)*.35;vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(12./-v.z,1.,3.);fade=.14+.12*sin(time*.9+p.x*3.);}`,fragmentShader:`uniform vec3 tint;varying float fade;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;gl_FragColor=vec4(tint,(1.-r)*fade);${finish}}`});
  const object=new T.Points(geometry,material);object.name='light-pollen';return {object,additiveMeshes:[object]};
}
