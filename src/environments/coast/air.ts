import * as T from 'three';
import {finish,seeded,type Motion} from '../kit';
import {fixtureLight,type LightCard} from '../kit/fixtureLight';
import {lightGLSL,settings,type Daylight} from './light';
import {GAPS,HEAD,LAMP_Y,LAMPS,TOWER,WALK,WATER} from './plan';

/** One slow beam high over the pier head and the soft burn of its lens. Night only. */
export function beam(clock:Motion){
  const pos:number[]=[],uv:number[]=[];
  const quad=(a:number[],b:number[],c:number[],d:number[],u:number[][])=>{for(const i of [0,1,2,0,2,3]){pos.push(...[a,b,c,d][i]);uv.push(...u[i]);}};
  for(const s of [-1,1])for(const flat of [0,1]){ // Two crossed sheets a side give the shaft a body.
    const e=flat?[0,1.6,0]:[0,0,1.6],f=flat?[0,15,0]:[0,0,15],x0=s*1.2,x1=s*210;
    quad([x0,-e[1],-e[2]],[x1,-f[1],-f[2]],[x1,f[1],f[2]],[x0,e[1],e[2]],[[0,-1],[1,-1],[1,1],[0,1]]);
  }
  quad([-8,-8,0],[8,-8,0],[8,8,0],[-8,8,0],[[3,-1],[5,-1],[5,1],[3,1]]);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,defines:{AUTHORED_NIGHT:1},
    uniforms:{time:clock.time},
    vertexShader:`varying vec2 q;varying float side;void main(){q=uv;
      vec4 view=q.x>2.?modelViewMatrix[3]+vec4(position.xy,2.4,0.):modelViewMatrix*vec4(position,1.);
      // A sheet seen edge on would flicker as it turns, so it hands over to the other one.
      vec3 across=normalize((modelViewMatrix*vec4(0.,abs(position.y)>.01?1.:0.,abs(position.y)>.01?0.:1.,0.)).xyz);
      side=q.x>2.?1.:1.-pow(abs(dot(across,normalize(view.xyz))),2.);
      gl_Position=projectionMatrix*view;}`,
    fragmentShader:`varying vec2 q;varying float side;uniform float time;void main(){
      float a;
      if(q.x>2.){vec2 p=vec2(q.x-4.,q.y);float d=dot(p,p);a=(.80*exp(-150.*d)+.20*exp(-14.*d)+.05*exp(-4.*d))*(1.-smoothstep(.6,1.,d));}
      else a=exp(-4.2*q.y*q.y)*(1.-smoothstep(.80,1.,abs(q.y)))*smoothstep(.0,.02,q.x)*pow(1.-q.x,2.2)*.150*side*(.90+.10*sin(q.x*31.-time*.4));
      gl_FragColor=vec4(vec3(1.,.80,.52),a);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='coast-lighthouse-beam';object.position.set(TOWER.x,TOWER.lamp+.6,TOWER.z);object.renderOrder=6;object.frustumCulled=false;
  // One turn takes 32 beats at 120 BPM, always well above eye level.
  return {object,additiveMeshes:[object],mood(night:boolean){object.visible=night;},update(time:number){object.rotation.y=time*Math.PI*2/32;}};
}

/** Faint glow in the damp air around each lantern. */
export function halos(clock:Motion){
  const cards:LightCard[]=LAMPS.map(([x,z])=>{
    const y=LAMP_Y+(z<WALK.end?.5:0),range=Math.hypot(x,z)||1,fade=1-T.MathUtils.smoothstep(range,45,95)*.6,size=.95;
    return {center:[x,y,z] as const,across:[size*z/range,0,-size*x/range] as const,up:[0,size,0] as const,color:[1.35*fade,.72*fade,.27*fade] as const,shape:2};
  });
  const part=fixtureLight(cards,settings,clock);part.object.name='coast-lamp-halos';part.object.renderOrder=6;
  part.object.material.defines={AUTHORED_NIGHT:1};
  return part;
}

/** Spray thrown up where the swell runs into the armour stones. Soft cards, a few at a time. */
export function spray(light:Daylight){
  const random=seeded(61),pos:number[]=[],seed:number[]=[],uv:number[]=[];
  const spots:number[][]=[];
  for(const [z,w] of GAPS.slice(0,3))for(let i=0;i<7;i++)spots.push([WALK.right+5.6+random()*2.6,z+(random()*2-1)*(w+4.5)]);
  for(let i=0;i<9;i++){const a=(-20+i*17)*Math.PI/180;spots.push([HEAD.x+Math.sin(a)*(HEAD.radius+3.4),HEAD.z+Math.cos(a)*(HEAD.radius+3.4)]);}
  for(const [x,z] of spots){const s=random(),size=.8+random()*1.1;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){pos.push(x,WATER+.1,z);uv.push(u,v);seed.push(s,size);}}
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setAttribute('seed',new T.Float32BufferAttribute(seed,2));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,defines:{AUTHORED_NIGHT:1},uniforms:{...light.uniforms,surface:{value:light.surface}},
    vertexShader:`attribute vec2 seed;uniform float time;varying vec2 q;varying float life,id;varying vec3 vWorld;void main(){
      q=uv;id=seed.x;float t=fract(time*.099+seed.x+position.z*.017);life=t;
      // Each card rises and falls once, then waits for the next set of swell.
      float fly=clamp(t/.24,0.,1.),h=fly*(1.-fly)*4.;
      vec4 view=viewMatrix*vec4(position+vec3(-fly*.5,h*1.05*seed.y,0.),1.);
      view.xy+=uv*seed.y*(.35+.85*fly)*step(t,.24);vWorld=position;gl_Position=projectionMatrix*view;}`,
    fragmentShader:`varying vec2 q;varying float life,id;varying vec3 vWorld;uniform sampler2D surface;${lightGLSL}void main(){
      float fly=clamp(life/.24,0.,1.),d=dot(q,q);
      float drops=texture2D(surface,q*.34+id*3.).b*.42+texture2D(surface,q*.71+id).g*.86;
      float a=smoothstep(.20+.42*fly,1.05,drops*(1.3-d))*(1.-smoothstep(.55,1.,d))*sin(fly*3.1416)*.50;
      vec3 c=vec3(.86)*(skyUp+skySide*.8+keyLight*.24);
      gl_FragColor=vec4(aerial(c,vWorld),a);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='coast-spray';object.renderOrder=5;object.frustumCulled=false;
  return {object};
}

/** Gulls sail on the updraught over the parapet and out by the pier head. */
export function gulls(light:Daylight){
  const wing=(s:number)=>[0,.02,.10,s*.42,.10,.02,s*.38,.07,-.10, 0,.02,.10,s*.38,.07,-.10,0,.01,-.10, s*.42,.10,.02,s*.98,.03,-.16,s*.38,.07,-.10];
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([...wing(-1),...wing(1),-.055,.02,.06,.055,.02,.06,0,.045,.30,-.055,.02,.06,0,.02,-.34,.055,.02,.06,-.06,.015,-.36,.06,.015,-.36,0,.02,-.16],3));
  const material=new T.ShaderMaterial({side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:light.uniforms,
    vertexShader:`uniform float time;varying float span;varying vec3 vWorld;void main(){
      vec3 at=instanceMatrix[3].xyz;float phase=at.y*2.3,turn=time*(.05+.012*fract(phase))+phase,r=length(instanceMatrix[0].xyz);
      vec3 p=position;float beatWing=pow(.5+.5*sin(time*.21+phase*1.7),3.);
      p.y+=abs(p.x)*(.10+.34*beatWing*sin(time*5.6+phase));span=abs(position.x);
      // Bank into a wide circle.
      p.y+=p.x*.26;float c=cos(turn),s=sin(turn);p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)*r;
      vWorld=at+p+vec3(-c*15.,sin(turn*.7)*1.6,s*11.);gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying float span;varying vec3 vWorld;${lightGLSL}void main(){
      vec3 pigment=span>.80?vec3(.05,.052,.06):vec3(.62,.61,.58);
      gl_FragColor=vec4(aerial(pigment*(skyUp+skySide+keyLight*.18),vWorld),1.);${finish}}`});
  const spots=[[23,8.2,-30,1],[27,11.4,-40,1.05],[-21,9.6,-52,1],[31,6.4,8,.95],[-26,12.6,24,1],[4,25,-96,1.1]];
  const object=new T.InstancedMesh(geometry,material,spots.length),pose=new T.Object3D();
  spots.forEach(([x,y,z,s],i)=>{pose.position.set(x,y,z);pose.scale.setScalar(s);pose.updateMatrix();object.setMatrixAt(i,pose.matrix);});
  object.name='coast-gulls';object.frustumCulled=false;
  return {object};
}
