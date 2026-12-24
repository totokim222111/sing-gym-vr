import * as T from 'three';
import {finish,seeded,type EnvironmentPart,type Motion} from '../kit';
import {BASE,LANTERNS,STATIONS} from './light';

/** Flames, their halos and rising sparks: camera-facing cards in one additive draw. */
export function fires(clock:Motion):EnvironmentPart{
  const random=seeded(31),at:number[]=[],corner:number[]=[],card:number[]=[];
  const add=(x:number,y:number,z:number,w:number,h:number,kind:number,seed:number,power:number)=>{
    for(const [u,v] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]){at.push(x,y,z);corner.push(u*w,v*h);card.push(kind,seed,power,u);}
  };
  for(const [z,x,s] of STATIONS)for(const side of [-1,1]){
    const y=BASE+1.03*s,q=side*x,far=T.MathUtils.smoothstep(Math.abs(z),20,60);
    add(q,y-.10*s,z,.40*s,1.02*s,0,random(),1-.35*far);
    add(q-.10*s,y-.10*s,z+.05,.24*s,.66*s,0,random(),.85-.35*far);
    add(q,y-.75*s,z,1.15*s,2.3*s,1,random(),1-.75*far);
    if(Math.abs(z)<20)for(let i=0;i<7;i++)add(q+(random()-.5)*.3,y+.2,z+(random()-.5)*.3,.011,.022,2,random(),1);
  }
  for(const [x,y,z] of LANTERNS)add(x,y-.75,z,.75,1.5,1,random(),.85);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setAttribute('corner',new T.Float32BufferAttribute(corner,2));g.setAttribute('card',new T.Float32BufferAttribute(card,4));
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{time:clock.time,beat:clock.beat},
    vertexShader:`attribute vec2 corner;attribute vec4 card;uniform float time;varying vec2 q;varying vec3 form;
      void main(){
        vec3 c=(modelMatrix*vec4(position,1.)).xyz;vec2 k=corner;float fade=card.z;
        if(card.x>1.5){ // Sparks climb a crooked path and go out.
          float t=fract(time*(.10+.07*card.y)+card.y*7.);
          c.y+=t*(1.5+card.y);c.x+=.22*sin(t*9.+card.y*30.)*t+.35*t*t;c.z+=.18*sin(t*7.+card.y*50.)*t-.14*t*t;
          fade*=smoothstep(0.,.08,t)*(1.-smoothstep(.45,1.,t));
        }
        vec3 side=normalize(vec3(cameraPosition.z-c.z,0.,c.x-cameraPosition.x));
        q=vec2(card.w,step(.0001,corner.y));form=vec3(card.xy,fade);
        gl_Position=projectionMatrix*viewMatrix*vec4(c+side*k.x+vec3(0.,k.y,0.),1.);
      }`,
    fragmentShader:`varying vec2 q;varying vec3 form;uniform float time,beat;
      void main(){
        vec3 c;float a;
        if(form.x<.5){
          float h=q.y,t=time*2.0+form.y*40.;
          float sway=h*h*(.34*sin(t-h*3.4)+.16*sin(t*2.3-h*8.));
          float tall=.80+.09*sin(t*1.3)+.05*sin(t*3.1)+.35*(beat-1.);
          float y=h/tall,wide=(.62*sqrt(max(0.,y))*(1.-y)*1.9+.10*(1.-y));
          float d=abs(q.x-sway)/max(.02,wide),edge=.16+.30*h;
          float body=(1.-smoothstep(1.-edge*2.,1.,d))*(1.-smoothstep(.72,1.,y))*smoothstep(0.,.10,h);
          float core=(1.-smoothstep(.0,.72,d))*(1.-smoothstep(.10,.74,y));
          c=mix(vec3(.92,.26,.045),vec3(1.,.66,.24),core);a=body*(.50+.50*core);
        }else if(form.x<1.5){
          vec2 e=vec2(q.x,q.y*2.-1.);float d=dot(e,e);c=vec3(1.,.44,.13);a=.115*exp(-4.2*d)*(1.-smoothstep(.55,1.,d))*(1.+1.2*(beat-1.));
        }else{c=vec3(1.,.52,.17);a=.9;}
        gl_FragColor=vec4(c,a*form.z);${finish}
      }`});
  const object=new T.Mesh(g,material);object.name='bowl-fires';object.frustumCulled=false;object.renderOrder=5;
  return {object,additiveMeshes:[object]};
}

/** Two birds of prey on wide, slow circles beyond the gate cliff. */
export function soaringBirds(clock:Motion):EnvironmentPart{
  const wing=[[0,0,-.42],[.50,.07,-.30],[1.10,.13,-.12],[1.62,.05,.16],[1.05,.10,.10],[.45,.05,.14],[0,0,.26]];
  const pos:number[]=[];
  for(const s of [-1,1])for(let i=1;i+1<wing.length;i++)for(const k of [0,i,i+1]){const [x,y,z]=wing[k];pos.push(s*x,y,z);}
  pos.push(-.06,0,.2,.06,0,.2,.16,0,.62,-.06,0,.2,.16,0,.62,-.16,0,.62);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const material=new T.ShaderMaterial({side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:{time:clock.time},
    vertexShader:`uniform float time;varying float far;
      void main(){
        float id=instanceMatrix[3].x,t=time*(.105+.018*id)+id*2.6,r=17.+6.*id;
        vec3 p=position;p.y+=abs(p.x)*(.10*sin(time*2.1+id*2.)*smoothstep(.55,.95,sin(time*.23+id*3.)));
        float bank=.36;p=vec3(p.x*cos(bank)-p.y*sin(bank),p.x*sin(bank)+p.y*cos(bank),p.z)*1.5;
        vec3 ahead=vec3(-sin(t),0.,cos(t)),side=vec3(cos(t),0.,sin(t));
        vec3 w=vec3(-46.+30.*id,43.+7.*id+1.5*sin(t*.7),-104.)+side*r+side*p.x-ahead*p.z+vec3(0.,p.y,0.);
        far=.5+.5*p.x;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`varying float far;void main(){vec3 c=mix(vec3(.060,.050,.062),vec3(.006,.010,.020),landscapeAmount);gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(g,material,2),pose=new T.Object3D();
  for(let i=0;i<2;i++){pose.position.set(i,0,0);pose.updateMatrix();object.setMatrixAt(i,pose.matrix);}
  object.name='soaring-birds';object.frustumCulled=false;return {object};
}
