import * as T from 'three';
import {finish} from '../kit';
import type {Daylight} from './light';
import {sun} from './light';
import {FLOOR,HALL} from './plan';

/** Morning light standing in the air behind the lower panes. It dies out before the lane begins. */
export function shafts(light:Daylight){
  const pos:number[]=[],uv:number[]=[],seed:number[]=[],low=.2,high=3.75,x0=HALL.left+.45;
  for(let z=11.25;z>-46;z-=1.5){
    const at=(y:number,t:number)=>[x0-sun[0]*t,y-sun[1]*t,z-sun[2]*t],reach=(high-FLOOR)/sun[1],id=Math.abs(Math.sin(z*12.9898)*43758.5)%1;
    const q=[at(low,0),at(low,reach),at(high,reach),at(high,0)],c=[[0,0],[1,0],[1,1],[0,1]];
    for(const i of [0,1,2,0,2,3]){pos.push(...q[i]);uv.push(...c[i]);seed.push(id);}
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['uv',uv,2],['seed',seed,1]] as const)geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
  const flat=Math.hypot(sun[0],sun[2]),side=[sun[2]/flat,-sun[0]/flat].map(v=>v.toFixed(4));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,defines:{AUTHORED_NIGHT:1},
    uniforms:{time:light.uniforms.time},
    vertexShader:`attribute float seed;varying vec2 q;varying float id;varying vec3 ray;void main(){q=uv;id=seed;ray=position-cameraPosition;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;varying float id;varying vec3 ray;uniform float time;void main(){
      float d=length(ray),turn=abs(dot(ray,vec3(${side[0]},0.,${side[1]})))/d;
      // Edge-on sheets and sheets at arm's length fade, so no hard line ever crosses the view.
      float a=smoothstep(0.,.10,q.y)*smoothstep(1.,.80,q.y)*smoothstep(1.,.35,q.x)*smoothstep(0.,.03,q.x);
      a*=smoothstep(.04,.45,turn)*smoothstep(1.5,5.,d)*(1.-smoothstep(26.,52.,d));
      a*=(.45+.55*id)*(.80+.20*sin(q.y*9.+id*20.+time*.11)*sin(q.x*7.-time*.07+id*9.));
      gl_FragColor=vec4(1.,.83,.58,a*.085);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='morning-shafts';object.renderOrder=6;object.frustumCulled=false;
  return {object,additiveMeshes:[object],mood(night:boolean){object.visible=!night;}};
}
