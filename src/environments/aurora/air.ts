import * as T from 'three';
import {finish,seeded,type Motion} from '../kit';
import {lightUniforms,SHIP,type Show} from './light';

const place=(x:number,z:number,yaw:number)=>([px,py,pz]:readonly number[],y=0):[number,number,number]=>
  [x+px*Math.cos(yaw)+pz*Math.sin(yaw),y+py,z-px*Math.sin(yaw)+pz*Math.cos(yaw)];
const hut=place(16.2,-6.4,-1.15),dome=place(22.4,-24.5,-.98),lab=place(24.5,3.4,-1.45),carrier=place(9.6,-17.2,-.42),camp=place(-10.6,-3.4,.4),ship=place(SHIP.x,SHIP.z,SHIP.yaw);
/** Lamps as bake.py placed them: position, halo radius, strength. */
const halos:[[number,number,number],number,number][]=[
  [hut([.25,3.95,3.05],.45),.75,.62],[hut([2.95,3.17,2.75],.45),1.7,.16],[hut([-3.4,3.17,2.75],.45),1.8,.16],
  [dome([2.55,2.05,3.75],.6),.8,.55],[lab([1.7,2.68,1.5],.5),.8,.5],
  [carrier([.62,1.28,2.5],.3),.95,.75],[carrier([-.62,1.28,2.5],.3),.95,.75],[camp([.30,1.71,0],.1),1.05,.85],
  ...([-12.6,-7.5,-2.4,2.0].flatMap(z=>[-1,1].map(s=>[ship([s*4.3,5.0,z],-.22),1.3,.30] as [[number,number,number],number,number]))),
  [ship([0,9.4,14.9],-.22),1.9,.5],[ship([2.4,10.3,2.6],-.22),1.6,.4],[ship([-2.4,10.3,2.6],-.22),1.6,.4],
];
/** Everything thin and bright, in one draw: lamp halos, stove steam, and snow that runs over the ice. */
export function thinAir(clock:Motion,show:Show){
  const pos:number[]=[],corner:number[]=[],kind:number[]=[],index:number[]=[],random=seeded(41);
  const quad=(p:readonly number[],a:readonly [number,number,number,number])=>{
    const at=pos.length/3;for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){pos.push(p[0],p[1],p[2]);corner.push(u,v);kind.push(...a);}
    index.push(at,at+1,at+2,at,at+2,at+3);
  };
  for(const [p,size,power] of halos)quad(p,[0,size,power,random()]);
  const pipe=hut([-3.4,6.15,-.4],.45),funnel=ship([.0,11.9,-7.8],-.22);
  for(let i=0;i<7;i++)quad(pipe,[1,1.0,.11,i/7]);
  for(let i=0;i<7;i++)quad(funnel,[1,2.6,.16,i/7]);
  // Ribbons of drift lie a hand above the ground, off the lane, and stream down the wind.
  for(let i=0;i<34;i++){
    const side=i%2?1:-1,z=26-random()*92,x=side*(4.6+random()*random()*20);
    quad([x,-.10+.10*random()+(Math.abs(x)>7?.34:0),z],[2,2.6+random()*3.4,.035+random()*.04,random()]);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('corner',new T.Float32BufferAttribute(corner,2));geometry.setAttribute('kind',new T.Float32BufferAttribute(kind,4));geometry.setIndex(index);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,uniforms:lightUniforms(clock,show),
    vertexShader:`attribute vec2 corner;attribute vec4 kind;uniform float pulse;varying vec2 q;varying vec3 tone;flat varying float form,seed;
      void main(){
        q=corner;form=kind.x;seed=kind.w;vec3 p=position;vec4 eye;
        if(form<.5){tone=vec3(1.,.50,.17)*kind.z;eye=viewMatrix*vec4(p,1.);eye.xy+=corner*kind.y;eye.z+=.25;}
        else if(form<1.5){ // Steam leans with the wind and thins as it climbs.
          float t=fract(seed+pulse/32.),size=kind.y*(.22+1.1*t);
          p+=vec3(2.6*t*t+.5*t,2.5*t-.5*t*t,1.2*t*t)*kind.y;eye=viewMatrix*vec4(p,1.);eye.xy+=corner*size;
          tone=vec3(.17,.24,.31)*kind.z*smoothstep(0.,.12,t)*(1.-t)*(1.-t)*2.6;
        }else{
          float t=fract(seed*7.+pulse/40.);vec2 wind=vec2(.91,.41),cross1=vec2(-.41,.91);
          p.xz+=wind*((t-.5)*9.+corner.x*kind.y)+cross1*corner.y*kind.y*.16;
          tone=vec3(.30,.50,.62)*kind.z*smoothstep(0.,.25,t)*(1.-smoothstep(.7,1.,t))*smoothstep(3.4,4.6,abs(p.x));
          eye=viewMatrix*vec4(p,1.);
        }
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying vec2 q;varying vec3 tone;flat varying float form,seed;uniform float pulse;
      float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        float r=dot(q,q),s=max(0.,1.-r);
        if(form<.5)s=s*s*(.22+.78*s*s*s);
        else if(form<1.5)s*=s*(.62+.6*noise(q*1.5+seed*31.+pulse*.05));
        else s*=s*smoothstep(.30,.85,noise(vec2(q.x*2.2-pulse*.10+seed*9.,q.y*4.+seed*23.)*vec2(1.,1.6)));
        gl_FragColor=vec4(tone*s,1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='halos-steam-and-drift';object.renderOrder=70;object.frustumCulled=false;
  return {object,additiveMeshes:[object] as T.Object3D[]};
}
