import * as T from 'three';
import {finish,type Motion} from '../kit';
import {invertedLightGLSL} from './light';
import plan from './plan.json';

/** Where the falls leave the clouds, and how wide they are. The river, the lake and the quay behind take them up. */
export const FALLS=[[-86,-92,19],[82,-66,16],[-27,126,20]] as const;
const FOOT=plan.clouds-6,TOP=plan.ceiling-.4;

/** Water that rises: three falls and the mist at both ends, one blended draw. uv.x runs across, uv.y counts metres. */
export function risingWater(clock:Motion){
  const at:number[]=[],uv:number[]=[],info:number[]=[],index:number[]=[];
  const quad=(p:number[][],q:number[][],kind:number,seed:number,wide:number)=>{const n=at.length/3;p.forEach((v,i)=>{at.push(...v);uv.push(...q[i]);info.push(kind,seed,wide);});index.push(n,n+1,n+2,n,n+2,n+3);};
  FALLS.forEach(([x,z,w],f)=>{
    const r=Math.hypot(x,z),side=[-z/r,x/r],face=[-x/r,-z/r],rows=10;
    for(let i=0;i<rows;i++){
      const ring=(j:number)=>{const t=j/rows,y=FOOT+(TOP-FOOT)*t,half=w*(.62+.95*(2*t-1)**4+.10*Math.sin(t*9+f))*.5;return {y,half};},a=ring(i),b=ring(i+1);
      for(const s of [-1,1]){ // Two leaves with a fold between them, so the sheet has a front.
        const P=(q:{y:number;half:number},u:number)=>[x+side[0]*q.half*u+face[0]*(1-Math.abs(u))*2.2,q.y,z+side[1]*q.half*u+face[1]*(1-Math.abs(u))*2.2];
        quad([P(a,s<0?-1:0),P(a,s<0?0:1),P(b,s<0?0:1),P(b,s<0?-1:0)],[[s<0?-1:0,a.y],[s<0?0:1,a.y],[s<0?0:1,b.y],[s<0?-1:0,b.y]],0,f*.31+.17,w);
      }
    }
    for(const [y,h,k] of [[FOOT+9,13,1.7],[FOOT+4,9,2.6],[TOP-9,11,1.8],[TOP-3,6,2.8]]){
      const half=w*k*.5,o=3.2,P=(u:number,v:number)=>[x+side[0]*half*u+face[0]*o,y+h*v,z+side[1]*half*u+face[1]*o];
      quad([P(-1,-1),P(1,-1),P(1,1),P(-1,1)],[[-1,-1],[1,-1],[1,1],[-1,1]],1,f*.37+k*.21,w);
    }
  });
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(at,3)).setAttribute('uv',new T.Float32BufferAttribute(uv,2)).setAttribute('info',new T.Float32BufferAttribute(info,3));geometry.setIndex(index);
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:{time:clock.time},
    vertexShader:`attribute vec3 info;varying vec3 vWorld,vInfo;varying vec2 vUv;void main(){vInfo=info;vUv=uv;vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld,vInfo;varying vec2 vUv;${invertedLightGLSL}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        float up=(vWorld.y-(${FOOT.toFixed(1)}))/${(TOP-FOOT).toFixed(1)},seed=vInfo.y*40.,a;vec3 c;
        float w=max(0.,.5+.5*sunward(vWorld-cameraPosition));
        if(vInfo.x<.5){
          // Strands climb; they part in the middle of the way and gather again under the river.
          float x=vUv.x*vInfo.z*.5,slow=noise(vec2(x*.55+seed,vUv.y*.035-time*.21)),mid=noise(vec2(x*1.5+seed*2.,vUv.y*.075-time*.42)),fine=noise(vec2(x*3.6+seed*3.,vUv.y*.16-time*.80));
          float strand=slow*.42+mid*.36+fine*.22,side=abs(vUv.x),thin=1.-4.*(up-.5)*(up-.5);
          a=smoothstep(.30+.10*thin,.62,strand)*smoothstep(1.02,.45,side+(slow-.5)*.7)*(.96-.14*thin);
          a*=smoothstep(0.,.07,up);
          vec3 light=mix(vec3(.62,.76,.93),vec3(1.10,1.02,.94),smoothstep(.45,.70,strand+.12*fine));
          light=mix(light,light*vec3(1.10,.96,.80),w*.7);
          c=night()?mix(vec3(.100,.130,.200),vec3(.420,.440,.500),smoothstep(.40,.72,strand+.12*fine))*(.75+.6*up*up)+vec3(.22,.13,.05)*up*up*up:light;
        }else{
          float r=length(vUv),puff=noise(vUv*1.7+vec2(seed,-time*.05))*.62+noise(vUv*4.+vec2(seed*2.,-time*.09))*.38;
          a=smoothstep(1.,.10,r)*smoothstep(.22,.78,puff)*.62;
          c=night()?mix(vec3(.110,.130,.185),vec3(.330,.250,.170),up):mix(vec3(.88,.92,1.),vec3(1.06,.95,.82),w);
        }
        gl_FragColor=vec4(cityAir(c,vWorld),a);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='rising-water';object.renderOrder=3;return {object};
}
