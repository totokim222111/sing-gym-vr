import * as T from 'three';
import { assemble, finish, motion, reflection } from '../kit';
import type { EnvironmentPart, Motion, Placement } from '../kit';
import { nightProps, paintedVault } from '../kit/paintedVault';
import {useZenithCap,skyProbe} from '../zenithAssets';
import type { EnvironmentContext, EnvironmentSettings } from '../types';

export const meta={id:'mirror',title:'하늘 거울',description:'발밑에 비친 새벽 하늘 위로 석회암 문들이 구름까지 이어집니다.',thumb:'environments/mirror/thumb.webp'};
const direction=[-.494,.156,-.855] as const;
const waterY=-.32;
const settings:EnvironmentSettings={
  lights:{direction,ambient:'#b3beda',tint:'#fff0de'},
  lighting:{direction,key:'#ffe1b9',sky:'#c1cee6',ground:'#a397ac',rim:'#f4d7bc',fog:'#b7afc8',
    deck:{material:'hull',pigment:'#716d7b',ring:'#aba2ad'}},
  fog:{color:'#b7afc8',near:28,far:214},laneContrast:.45,
  probe:'environments/mirror/probe.png',floor:()=>waterY,
};
function procession(){
  const places:Placement[]=[];
  // Each floating sill has its own clearance above the stationary water plane.
  const doors=[
    [-8.8,-8,.0,1.16,.46],[12,-15,1.72,1.32,-.48],[-15,-28,2.24,1.46,.27],
    [7.8,-36,0,.98,-.46],[-10,-53,.65,1.2,.12],[22,-69,2.88,1.41,-.68],
    [-26,-85,0,1.12,.36],[16,-104,.80,.95,-.29],[17,8,.70,1.48,-1.24],
    [-12,11,2.46,1.31,2.50],[-5,23,0,1.05,3.05],[29,27,0,1.29,-1.95],
  ];
  doors.forEach(([x,z,clearance,scale,yaw],i)=>{
    places.push({model:i%3===1?'doorway':'arch',x,y:waterY+clearance,z,scale,yaw});
    if(clearance>0)places.push({model:'fallenSill',x,y:waterY+clearance,z,scale,yaw});
    if(i%2===0||clearance===0){
      const dx=2.46*scale*Math.cos(yaw),dz=-2.46*scale*Math.sin(yaw);
      places.push({model:'lantern',x:x+dx,y:waterY,z:z+dz,scale:.85,contact:[.42,.4]});
    }
  });
  places.push({model:'monument',x:-50,y:waterY,z:-153,scale:5.1,yaw:.20},
    {model:'stair',x:25,y:2.3,z:-60,scale:2.2,yaw:-1.07},
    {model:'brokenStair',x:60.8,y:20.6,z:-79.6,scale:2.2,yaw:-1.07});
  return places;
}

function reflectedStone(part:EnvironmentPart,clock:Motion):EnvironmentPart{
  const object=new T.Group();
  for(const source of part.object.children){
    if(!(source instanceof T.InstancedMesh)||source.name==='baked-contact-footprints')continue;
    const surface=source.material as T.ShaderMaterial;
    const mirrored=reflection(source,waterY,clock);
    const material=(mirrored.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material;
    // Keep the original normal and world position for sunlight. Reflect only the
    // projected vertex so the joints, lantern cores and their images match.
    material.uniforms={...surface.uniforms,time:clock.time};
    material.vertexColors=true;material.defines.AUTHORED_NIGHT=1;
    material.vertexShader=surface.vertexShader.replace('projectionMatrix*viewMatrix*w',`
      projectionMatrix*viewMatrix*vec4(w.x+.011*sin(w.z*.8+w.y*6.+time*.55),${2*waterY}-w.y,w.z,1.)`);
    material.vertexShader='uniform float time;'+material.vertexShader;
    material.fragmentShader=surface.fragmentShader.replace('gl_FragColor=vec4(c,1.);',
      `if(vWorld.y<${waterY}-.011)discard;
       gl_FragColor=vec4(c*vec3(.79,.82,.92),.82);`);
    material.forceSinglePass=true;
    const copy=new T.InstancedMesh(source.geometry,material,source.count);
    copy.instanceMatrix=source.instanceMatrix;
    copy.name='water-image-'+source.name;copy.renderOrder=-35;copy.frustumCulled=false;
    object.add(copy);
  }
  object.visible=false;
  return {object,ready:part.ready?.then(()=>{object.visible=true;})};
}

function ripples(places:Placement[],clock:Motion){
  const feet=places.filter(p=>(p.model==='arch'||p.model==='doorway'||p.model==='monument')&&p.y===waterY);
  const material=new T.ShaderMaterial({uniforms:{time:clock.time,pulse:clock.beat},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 q;void main(){q=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time,pulse;varying vec2 q;void main(){
      float r=length(q)*2.,wave=.5+.5*cos(r*73.-time*.81);
      float rim=pow(wave,7.)*smoothstep(.12,.23,r)*(1.-smoothstep(.40,.98,r));
      float contact=exp(-pow((r-.24)/.028,2.));
      gl_FragColor=vec4(.58,.58,.69,(rim*.22+contact*.17)*pulse);${finish}}`});
  const object=new T.InstancedMesh(new T.PlaneGeometry(4.7,4.7).rotateX(-Math.PI/2),material,feet.length*2);
  const pose=new T.Object3D();
  feet.forEach((p,i)=>{for(let j=0;j<2;j++){
    const radius=p.model==='doorway'?1.18:p.model==='monument'?2.88:1.71;
    const d=(j?1:-1)*radius*(p.scale??1),yaw=p.yaw??0;
    pose.scale.setScalar(p.scale??1);
    pose.position.set(p.x+Math.cos(yaw)*d,waterY+.004,p.z-Math.sin(yaw)*d);
    pose.updateMatrix();object.setMatrixAt(i*2+j,pose.matrix);
  }});
  return {object};
}

function stairCloud(clock:Motion):EnvironmentPart{
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,defines:{AUTHORED_NIGHT:1},
    uniforms:{time:clock.time},vertexShader:`varying vec2 q;void main(){
      q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(37.1,63.4)))*4375.31);}
      float cloud(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec2 p=vec2(q.x*4.-time*.018,q.y*2.8);
        float mist=.65*cloud(p)+.35*cloud(p*2.13);
        float envelope=1.-smoothstep(.24,1.,length(vec2(q.x,q.y+.23*sin(q.x*5.))));
        float alpha=envelope*smoothstep(.19,.77,mist)*.86;
        vec3 c=mix(vec3(.29,.30,.43),vec3(.92,.75,.73),mist);
        if(landscapeAmount>.5)c*=vec3(.26,.32,.50);
        gl_FragColor=vec4(c,alpha);${finish}}`});
  const object=new T.Mesh(new T.PlaneGeometry(43,9),material);
  object.position.set(94,38,-97);object.rotation.y=-.68;object.name='stair-cloud-bank';
  const reflection=object.clone();
  reflection.position.y=2*waterY-object.position.y;reflection.scale.y=-1;
  reflection.renderOrder=-34;
  const group=new T.Group();group.add(object,reflection);return {object:group};
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),places=procession();
  const props=nightProps(meta.id,settings,places,`
    float bedding=sin(local.y*14.+.9*sin(local.x*3.)+.78*sin(local.z*7.));
    float stone=smoothstep(.82,.91,rough);
    float damp=(1.-smoothstep(.055,.56,vWorld.y-(${waterY})+.035*bedding))*stone;
    lit*=mix(vec3(1.),vec3(.55,.62,.65),damp);
    lit*=1.-.13*smoothstep(.43,.94,bedding)*stone;
    lit+=stone*(.06*max(n.y,0.)*vec3(.59,.76,1.)+.16*max(dot(n,lookKeyDirection),0.)*vec3(1.,.67,.34));
    if(rough>.82&&rough<.96)lit*=vec3(.65,.63,.62);
    if(rough>.96)lit=mix(lit,vec3(.35,.35,.46),.68*smoothstep(-10.,17.,-local.z));
  `,`c*=.71+.45*grain.r+.09*sin(local.y*17.+sin(local.x*7.));
    c+=base*vec3(.08,.13,.20)*lunar*smoothstep(.82,.91,rough);
    c+=base*vec3(.83,.37,.107)*exp(-length(local-vec3(2.46,.78,0.))*.99);`);
  // The giant gate is an individual batch. Its reflected copy inherits this material.
  const monument=props.object.getObjectByName('monument_far') as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  const source=monument.material;
  const limestone=new T.ShaderMaterial({uniforms:source.uniforms,defines:{...source.defines},
    vertexShader:source.vertexShader,fragmentShader:source.fragmentShader,vertexColors:true});
  limestone.fragmentShader=limestone.fragmentShader.replace('if(landscapeAmount>.5){',`
    float sunFace=max(0.,dot(n,lookKeyDirection)),soffit=max(0.,-n.y);
    float block=clamp(dot(pigment,vec3(.24,.66,.10)),.10,.72);
    c=vec3(.128,.131,.189)+vec3(.10,.084,.076)*(sunFace+.55*block)+
      vec3(.077,.069,.077)*smoothstep(1.,45.,vWorld.y)-.039*soffit;
    if(landscapeAmount>.5){`);
  monument.material=limestone;
  return assemble(meta,context,{...settings,probe:skyProbe('mirror')},clock,[
    paintedVault(meta.id,settings,clock,{zenith:true,horizon:.468,verticalSpan:2.39,registration:-.083,waterY,plateColor:`
      if(landscapeAmount<.5){
        float forward=dot(ray.y>.999999?vec2(0.):normalize(ray.xz),vec2(0.,-1.));
        float lane=smoothstep(.86,.978,forward)*(1.-smoothstep(.19,.85,ray.y));
        float luma=dot(c,vec3(.2126,.7152,.0722));
        float pink=smoothstep(.035,.24,c.r-c.g)*(1.-smoothstep(.22,.55,c.r-c.b));
        vec3 softened=${useZenithCap()?'skySample(dayPlate,dayCap,uv,capDir,1.75,false)':'daySample(dayPlate,uv,1.75)'}.rgb*mix(vec3(1.),vec3(.85,.87,.94),water);
        c=mix(c,softened,.30*pink*(1.-smoothstep(.94,.999,alignment)));
        c=mix(c,vec3(luma),.16*pink);
        vec3 cool=vec3(.214,.232,.365)+vec3(.38,.40,.46)*(luma-.32);
        c=mix(c,cool,lane*.83*(.91+.09*(1.-water)));
      }`}),
    props,reflectedStone(props,clock),ripples(places,clock),stairCloud(clock),
  ],{probe:skyProbe('mirror',true)});
}
