import * as T from 'three';
import { C } from './atlas';
const vertex=`
uniform float time,enabled;attribute vec3 origin,target,velocity;attribute vec4 life;attribute vec3 ink;varying vec4 tint;varying float mode;varying float spin;
void main(){float a=time-life.x;float p=clamp(a/life.y,0.,1.);vec3 q=origin;mode=life.w;
  if(mode<.5){q=mix(origin,target,p)+velocity*sin(p*3.14159265);}
  else if(mode<1.5){q+=velocity*a;q.y-=1.3*a*a;}
  else{q+=velocity*a;q.x+=sin(a*3.+origin.x)*.12;q.y-=.35*a*a;}
  spin=a*3.+origin.x*7.;vec4 eye=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*eye;
  gl_PointSize=clamp(life.z*650./max(.1,-eye.z),1.,18.);tint=vec4(ink,enabled*step(0.,a)*step(a,life.y)*(1.-pow(p,5.)));
  if(tint.a<.001){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;}
}`;
const fragment=`varying vec4 tint;varying float mode,spin;void main(){vec2 q=gl_PointCoord-.5;if(mode>1.5){q=mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*q;if(abs(q.x)>.18||abs(q.y)>.42)discard;gl_FragColor=tint;}else{float d=length(q);if(d>.5)discard;float alpha=1.-smoothstep(.10,.5,d);vec3 c=mix(tint.rgb,vec3(1.),1.-smoothstep(.0,.13,d));gl_FragColor=vec4(c,tint.a*alpha);}
#include <colorspace_fragment>
}`;
/** One fixed GPU point pool: embers, fireworks and confetti, one draw. */
export class ScreenParticles {
  readonly capacity=768;readonly geometry=new T.BufferGeometry();readonly material:T.ShaderMaterial;readonly mesh:T.Points;
  readonly born=new Float32Array(this.capacity*4).fill(-100);private origins=new Float32Array(this.capacity*3);private targets=new Float32Array(this.capacity*3);private velocities=new Float32Array(this.capacity*3);private colors=new Float32Array(this.capacity*3);private cursor=0;private dirty=false;private latest=-100;private color=new T.Color();
  constructor(root:T.Group){
    this.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(this.capacity*3),3));
    for(const [key,array,size] of [['origin',this.origins,3],['target',this.targets,3],['velocity',this.velocities,3],['life',this.born,4],['ink',this.colors,3]] as const)this.geometry.setAttribute(key,new T.BufferAttribute(array,size).setUsage(T.DynamicDrawUsage));
    this.material=new T.ShaderMaterial({uniforms:{time:{value:0},enabled:{value:1}},vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
    this.mesh=new T.Points(this.geometry,this.material);this.mesh.name='screen:pooled-small-particles';this.mesh.renderOrder=2;this.mesh.frustumCulled=false;root.add(this.mesh);
  }
  put(time:number,duration:number,x:number,y:number,z:number,tx:number,ty:number,tz:number,vx:number,vy:number,vz:number,color:string,size=.07,mode=0){
    const i=this.cursor++%this.capacity;this.origins.set([x,y,z],i*3);this.targets.set([tx,ty,tz],i*3);this.velocities.set([vx,vy,vz],i*3);this.born.set([time,duration,size,mode],i*4);this.color.set(color);this.colors.set([this.color.r,this.color.g,this.color.b],i*3);this.latest=Math.max(this.latest,time+duration);this.dirty=true;
  }
  fireworks(time:number,eye:number,count:number){for(let i=0;i<count;i++){const x=(i%2?1:-1)*(2.1+i*.7),y=eye+2.5+(i%3)*.55,z=-11-i*.6;for(let j=0;j<32;j++){const yy=1-2*(j+.5)/32,a=j*2.39996,r=Math.sqrt(1-yy*yy),s=1.7+(j%5)*.16;this.put(time+i*.09,1.25,x,y,z,0,0,0,Math.cos(a)*r*s,yy*s,Math.sin(a)*r*s,[C.gold,C.mint,C.coral,C.lavender][i%4],.09,1);}}}
  confetti(time:number,eye:number){for(let i=0;i<80;i++)this.put(time+(i%10)*.07,3,(i%17-8)*.44,eye+2.2+(i%4)*.2,-4.5-(i%5)*.3,0,0,0,Math.sin(i*7)*.2,-.28-(i%5)*.09,0,[C.gold,C.mint,C.coral][i%3],.055,2);}
  update(time:number,on:boolean){this.material.uniforms.time.value=time;this.material.uniforms.enabled.value=on?1:0;this.mesh.visible=on&&time<=this.latest;if(this.dirty){for(const name of ['origin','target','velocity','life','ink'])this.geometry.getAttribute(name).needsUpdate=true;this.dirty=false;}}
  reset(){this.born.fill(-100);this.latest=-100;this.dirty=true;this.cursor=0;}
  dispose(){this.geometry.dispose();this.material.dispose();this.mesh.removeFromParent();}
}
