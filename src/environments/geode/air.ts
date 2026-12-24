import * as T from 'three';
import {finish,seeded,type EnvironmentPart,type Motion} from '../kit';
import {plan,sun,WATER,type Show} from './light';

/** Everything thin and bright in one draw: curtains of daylight under the crack, flame halos, falling drops. */
export function shafts(show:Show):EnvironmentPart{
  const pos:number[]=[],chart:number[]=[],look:number[]=[],index:number[]=[];
  const quad=(p:number[][],uv:number[][],a:number[],width?:number[])=>{const at=pos.length/3;p.forEach((q,i)=>{pos.push(...q);chart.push(...uv[i]);look.push(a[0],width?width[i]:a[1],a[2]);});index.push(at,at+1,at+2,at,at+2,at+3);};
  const fall=(plan.vault-WATER)/sun[1],drop=([x,z]:number[])=>[x-sun[0]*fall,WATER,z-sun[2]*fall];
  // One sheet down the middle of the opening: a second one doubled the largest overdraw of the venue.
  let run=0;
  for(let i=0;i+1<plan.crack.length;i++){
    const [ax,az,aw]=plan.crack[i],[bx,bz,bw]=plan.crack[i+1],l=Math.hypot(bx-ax,bz-az);
    quad([[ax,plan.vault,az],[bx,plan.vault,bz],drop([bx,bz]),drop([ax,az])],[[run,1],[run+l,1],[run+l,0],[run,0]],[0,1,0],[aw,bw,bw,aw].map(w=>w/5.5));run+=l;
  }
  for(const {at,glow} of plan.lamps)if(glow)for(const [size,power] of [[.95,.42],[.26,.9]])quad([at,at,at,at],[[-1,-1],[1,-1],[1,1],[-1,1]],[1,glow*power,size]);
  plan.drips.forEach(([x,z],i)=>quad([[x,WATER,z],[x,WATER,z],[x,WATER,z],[x,WATER,z]],[[-1,-1],[1,-1],[1,1],[-1,1]],[2,.5,i*11]));
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('chart',new T.Float32BufferAttribute(chart,2));g.setAttribute('look',new T.Float32BufferAttribute(look,3));g.setIndex(index);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,uniforms:{pulse:show.pulse},
    vertexShader:`attribute vec2 chart;attribute vec3 look;uniform float pulse;varying vec2 q;varying vec3 vWorld;varying float power;flat varying vec3 s;
      void main(){
        q=chart;power=look.y;s=look;vec4 eye=viewMatrix*vec4(position,1.);
        if(look.x>1.5){float t=mod(pulse-look.z+960.,32.);float h=t<3.?15.*(1.-t*t/9.):-9.;eye=viewMatrix*vec4(position+vec3(0.,h,0.),1.);eye.xy+=chart*vec2(.012,.10+.05*t);}
        else if(look.x>.5){eye.xy+=chart*look.z;eye.z+=.15;}
        vWorld=position;gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`const float RUN=${run.toFixed(2)};varying vec2 q;varying vec3 vWorld;varying float power;flat varying vec3 s;uniform float pulse;
      float hash(float x){return fract(sin(x*127.1)*43758.5);}
      float wave(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(hash(i),hash(i+1.),f);}
      void main(){
        vec3 c;
        if(s.x<.5){
          // Streaks follow the ragged rim; clouds outside let them breathe over 64 beats.
          float t=pulse*.0981748,streak=wave(q.x*.42+.6*sin(t))*.70+wave(q.x*1.2-.4*sin(t*.5)+3.)*.30;
          float a=smoothstep(.22,.85,streak)*power*power*(1.+.12*sin(t+q.x*.2));
          a*=smoothstep(0.,7.,q.x)*smoothstep(RUN,RUN-7.,q.x);a*=smoothstep(1.,.90,q.y)*smoothstep(-.02,.22,q.y)*(.55+.45*q.y);
          // Dim where targets appear.
          vec3 ray=normalize(vWorld-cameraPosition);a*=1.-.75*exp(-pow(ray.x/.10,2.))*(1.-smoothstep(.06,.20,ray.y));
          c=vec3(1.,.80,.56)*a*.112;
        }else{
          float r=max(0.,1.-dot(q,q));c=vec3(1.,.55,.22)*power*r*r*(.25+.75*r*r)*.55;
          if(s.x>1.5)c=vec3(.42,.42,.48)*r*power;
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(g,material);object.name='daylight-shafts';object.renderOrder=70;object.frustumCulled=false;
  return {object,additiveMeshes:[object]};
}

/** Dust that shows only where the sun passes, and a little of it near the flames. */
export function motes(clock:Motion,show:Show):EnvironmentPart{
  const random=seeded(77),at:number[]=[],look:number[]=[];
  for(let i=0;i<260;i++){
    const k=Math.floor(random()*(plan.crack.length-1)),f=random(),[ax,az,aw]=plan.crack[k],[bx,bz,bw]=plan.crack[k+1],w=aw+(bw-aw)*f;if(w<2)continue;
    const y=WATER+1+random()**1.5*26,t=(plan.vault-y)/sun[1];
    at.push(ax+(bx-ax)*f+(random()-.5)*w*1.4-sun[0]*t,y,az+(bz-az)*f+(random()-.5)*w*1.4-sun[2]*t);look.push(.35+.65*random(),random()*6.283);
  }
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(at,3)).setAttribute('look',new T.Float32BufferAttribute(look,2));
  const material=new T.ShaderMaterial({uniforms:{time:clock.time,pulse:show.pulse},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec2 look;uniform float time,pulse;varying float a;void main(){
      float t=time*.07+look.y;vec3 p=position+vec3(.6*sin(t),.5*sin(t*.7+look.y*2.),.6*cos(t*.9));vec4 eye=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(46./-eye.z,1.3,3.4);a=look.x*(.45+.55*sin(pulse*.3927+look.y*3.)*sin(t*2.));a*=.5*smoothstep(2.,7.,-eye.z);}`,
    fragmentShader:`varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.82,.58)*max(0.,a)*(1.-smoothstep(.1,.5,r)),1.);${finish}}`});
  const object=new T.Points(g,material);object.name='dust-in-daylight';object.renderOrder=71;object.frustumCulled=false;
  return {object};
}
