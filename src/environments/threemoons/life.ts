import * as T from 'three';
import {finish,seeded,type EnvironmentPart,type Motion} from '../kit';
import {duskGLSL,plan} from './light';

/** Low veils of dust beside the lane, and the thin fall of sand down the cliff: one blended draw. */
export function driftingDust(clock:Motion):EnvironmentPart{
  const pos:number[]=[],chart:number[]=[],sort:number[]=[];
  const card=(x:number,y:number,z:number,w:number,h:number,yaw:number,kind:number,phase:number)=>{
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){pos.push(x+(u-.5)*w*Math.cos(yaw),y+v*h,z+(u-.5)*w*Math.sin(yaw));chart.push(u,v);sort.push(kind,phase);}};
  for(const [x,z,w,h,yaw,p] of [[-13,-21,15,1.5,.32,0],[12.4,-24,9,1.3,-.5,2.1],[-12,-46,14,2.2,.2,4.4],[11.5,-58,12,2.2,-.25,1.2],[-19,-3,13,1.2,.9,3.2],[-21,-92,26,3.4,.1,5.1],[21,-90,24,3.2,-.1,.7]])
    card(x,-.55,z,w,h,yaw,0,p);
  const {x,z,top}=plan.sand;
  card(x,.7,z,.62,top-.7,1.25,1,0);card(x-.06,.7,z+.16,.36,top-.9,1.7,1,2.6);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('chart',new T.Float32BufferAttribute(chart,2));g.setAttribute('sort',new T.Float32BufferAttribute(sort,2));
  const material=new T.ShaderMaterial({uniforms:{time:clock.time},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute vec2 chart,sort;varying vec2 q,s;varying vec3 vWorld;void main(){q=chart;s=sort;vWorld=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q,s;varying vec3 vWorld;uniform float time;${duskGLSL}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition),c;float a;
        if(s.x<.5){
          vec2 p=vec2(q.x*5.+s.y*9.-time*.11,q.y*1.6);
          float n=noise(p)*.62+noise(p*vec2(2.7,2.2)+4.)*.38,rise=.16+.50*noise(vec2(p.x*.7,3.));
          a=smoothstep(rise+.42,rise-.12,q.y)*smoothstep(.0,.10,q.y)*smoothstep(.28,.74,n)*sin(3.14159*q.x)*.34;
          c=hazeAt(vec3(ray.x,.02,ray.z))*1.28;
        }else{
          float fall=q.y+q.y*q.y*.25,u=(q.x-.5)*2.;
          float n=noise(vec2(u*5.+s.y,fall*7.+time*1.15+s.y))*.6+noise(vec2(u*13.,fall*15.+time*1.9))*.4;
          float w=mix(1.,.42,q.y);
          a=smoothstep(w,w*.25,abs(u+.16*sin(q.y*3.+time*.21)))*smoothstep(.22,.72,n)*smoothstep(1.,.96,q.y)*smoothstep(0.,.12,q.y)*.62;
          c=vec3(.50,.235,.118);
        }
        gl_FragColor=vec4(c,a);${finish}}`});
  const object=new T.Mesh(g,material);object.name='low-drifting-crater-dust';object.renderOrder=20;object.frustumCulled=false;
  return {object};
}

/** Halos of the work lamps and beacons, and pale seeds that sail high over the plateau. */
export function lightsAndSeeds(clock:Motion):EnvironmentPart{
  const random=seeded(33),row=plan.stakes,lampCount=plan.lamps.length+plan.beacons.length+row.count*2,SEEDS=46,n=lampCount+SEEDS;
  const at=new Float32Array(n*4),look=new Float32Array(n*3);
  plan.lamps.forEach((l,i)=>{at.set([...l.at,.62],i*4);look.set([0,l.glow*.62,random()*6],i*3);});
  plan.beacons.forEach((b,i)=>{const j=plan.lamps.length+i;at.set([...b,i<5?1.15:.34],j*4);look.set([1,i<5?.95:.7,i*1.3],j*3);});
  for(let i=0;i<row.count*2;i++){const j=lampCount-row.count*2+i;at.set([i&1?row.x:-row.x,plan.causeway+.87,row.z-row.step*(i>>1),.10],j*4);look.set([0,.55,0],j*3);}
  for(let i=0;i<SEEDS;i++){
    const j=lampCount+i,a=random()*6.283,r=9+30*Math.sqrt(random());
    at.set([r*Math.sin(a),7+13*random(),-r*Math.cos(a),.075+.075*random()],j*4);look.set([2,.42+.4*random(),random()*6.283],j*3);
  }
  const g=new T.InstancedBufferGeometry();g.instanceCount=n;
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
  g.setAttribute('at',new T.InstancedBufferAttribute(at,4));g.setAttribute('look',new T.InstancedBufferAttribute(look,3));
  const material=new T.ShaderMaterial({uniforms:{time:clock.time},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec4 at;attribute vec3 look;uniform float time;varying vec2 q;varying vec2 s;
      void main(){
        vec3 p=at.xyz;q=position.xy;s=look.xy;float t=time*.16+look.z;
        if(look.x>1.5){ // Slow circles on a light wind; a seed never comes down to the lane.
          p+=vec3(2.6*sin(t)+1.1*sin(t*2.3+1.),.9*sin(t*1.4+look.z*3.),2.6*cos(t*.8));
          float c=cos(t*1.7),k=sin(t*1.7);q=position.xy;p+=vec3(0.);s.y*=.72+.28*c*k;
        }
        vec4 e=viewMatrix*vec4(p,1.);e.xyz+=normalize(-e.xyz)*min(.25,at.w*.4)*step(look.x,.5);e.xy+=position.xy*at.w;gl_Position=projectionMatrix*e;
      }`,
    fragmentShader:`varying vec2 q,s;
      void main(){
        float d=length(q);if(d>1.)discard;vec3 c;
        if(s.x>1.5){ // A tuft: soft crown of hairs over a tiny kernel.
          float a=atan(q.y,q.x),hair=.82+.18*cos(a*9.);
          c=vec3(.62,.50,.44)*(smoothstep(.95,.30,d)*smoothstep(-.35,.25,q.y)*hair*.5+smoothstep(.16,.05,length(q+vec2(0.,.30))));
        }else{float f=1.-d;c=vec3(1.,.60,.27)*(f*f*f*.55+(s.x>.5?1.6*smoothstep(.16,.04,d):0.));}
        gl_FragColor=vec4(c*s.y,1.);${finish}}`});
  const object=new T.Mesh(g,material);object.name='lamp-halos-and-floating-seeds';object.renderOrder=21;object.frustumCulled=false;
  return {object,additiveMeshes:[object]};
}
