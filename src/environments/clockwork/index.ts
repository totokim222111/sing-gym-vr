import * as T from 'three';
import { assemble, finish, motion, pairedRow, vertexWorld } from '../kit';
import type { EnvironmentPart, Motion, Placement } from '../kit';
import {skyProbe,useZenithCap} from '../zenithAssets';
import {vaultCapGLSL,vaultPlatesGLSL,type vaultCap} from '../kit/zenith';
import { nightProps, paintedVault } from '../kit/paintedVault';
import type { EnvironmentContext, EnvironmentSettings } from '../types';
import { parterres } from './parterres';
import { getSceneLook } from '../../render/sceneLook';

export const meta={id:'clockwork',title:'멈춘 시간의 정원',description:'허공에 걸린 황동 톱니와 바늘 없는 시계 아래로 회양목 정원이 펼쳐집니다.',thumb:'environments/clockwork/thumb.webp'};
const direction=[.69,.35,-.63] as const;
const settings:EnvironmentSettings={lights:{direction,ambient:'#a2b4b4',tint:'#ffe7c2'},
  lighting:{direction,key:'#ffdc9f',sky:'#abc0c3',ground:'#8b8780',rim:'#ffe3a6',fog:'#cfb58b',
    deck:{material:'timber',pigment:'#82715e',ring:'#b39d70'}},
  fog:{color:'#b3a997',near:46,far:270},laneContrast:.56,probe:skyProbe('clockwork'),
  floor:(x,z)=>Math.abs(x)<12.5&&z>-66&&z<26?-.29:undefined,
};

function terrace(lamps:Placement[]){
  const mat=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{lampAt:{value:lamps.map(p=>new T.Vector2(p.x,p.z))}},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld,vNormal;uniform vec2 lampAt[${lamps.length}];
    float line(float d,float width){return 1.-smoothstep(width,width+fwidth(d)+.002,d);}
    float hash(vec2 i){return fract(sin(dot(i,vec2(73.19,21.37)))*3461.53);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec2 p=vWorld.xz;float x=abs(p.x),y=p.y;
      vec2 tile=p*vec2(1.3,.95);tile.x+=mod(floor(tile.y+.5),2.)*.5;
      vec2 grout=abs(fract(tile+.5)-.5);
      float mortar=max(line(grout.x,.006),line(grout.y,.008));
      float vein=sin(p.x*1.4+p.y*.93+1.7*sin(p.x*1.7-p.y*.65));
      float grain=fract(sin(dot(floor(tile+vec2(41,70)),vec2(12.91,7.81)))*3851.);
      vec3 c=vec3(.46,.383,.282)*(.89+.14*grain+.046*vein);
      // Three rows of staggered basalt flags. Unequal lengths leave a stepped boundary.
      float row=floor((p.y+.39)/.81);
      float halfWidth=1.51+.12*hash(vec2(row,8.));
      float px=(p.x+.42*mod(row,2.)+.17*hash(vec2(row,9.)))/1.05;
      float slab=hash(vec2(floor(px),row));
      vec2 edge=vec2(.5-abs(fract(px)-.5),.5-abs(fract((p.y+.39)/.81)-.5))*vec2(1.05,.81);
      float chip=noise(p*12.)*.012;
      float joint=min(min(edge.x,edge.y),abs(x-halfWidth))-chip;
      float inside=1.-smoothstep(halfWidth-.018,halfWidth+.022,x);
      float mottling=.62*noise(p*2.3)+.27*noise(p*8.7)+.11*noise(p*26.);
      vec3 basalt=mix(vec3(.105,.129,.138),vec3(.243,.259,.252),slab*.62+mottling*.38);
      basalt*=.69+.61*mottling;
      float shine=pow(1.-abs(normalize(cameraPosition-vWorld).y),3.)*(.30+.70*mottling);
      basalt+=vec3(.034,.038,.038)*shine;
      basalt=mix(vec3(.073,.067,.052),basalt,smoothstep(.003,.023+fwidth(joint)*.45,joint));
      basalt+=vec3(.035,.036,.031)*exp(-abs(joint-.032)*74.);
      c=mix(c,basalt,inside);
      mortar*=1.-inside;
      float moss=mortar*smoothstep(.48,.84,grain)*smoothstep(1.48,4.6,x);
      c=mix(c*(1.-mortar*.32),vec3(.091,.123,.075),moss*.62);
      float stripe=line(abs(x-3.65),.033)+line(abs(x-3.94),.02);
      float vine=abs(x-3.80+.073*cos(y*4.1));
      c=mix(c,vec3(.245,.201,.122),min(1.,stripe+line(vine,.012)));
      float course=(smoothstep(2.84,2.89,x)-smoothstep(3.40,3.45,x))*(1.-.39*line(abs(fract(y*1.9)-.5),.025));
      c=mix(c,vec3(.29,.25,.183)*(.88+.15*grain),course*.82);
      c+=vec3(.29,.17,.063)*line(abs(p.x-3.13),.018)*(.49+.51*grain);
      // Planted beds are inset into the side galleries; the centre stays quiet behind the notes.
      vec2 bed=abs(vec2(x-8.8,mod(y+5.3,10.6)-5.3))-vec2(2.10,4.10);
      float sdf=length(max(bed,0.))+min(max(bed.x,bed.y),0.)-.45;
      float foliage=.5+.5*sin(p.x*8.+sin(y*7.))*sin(y*11.4+p.x*2.9);
      float mowing=smoothstep(-.28,.28,sin(y*1.92+.14*p.x));
      c=mix(c,vec3(.115,.17,.075)*(.62+.51*mowing+.21*foliage+.13*vein),1.-smoothstep(-.08,.06,sdf));
      c*=1.-line(abs(sdf-.17),.066)*.45;
      float shadow=.5+.5*sin(y*.61+x*.47+.4*sin(y*.9));
      c*=mix(vec3(.78,.84,.86),vec3(1.07,1.02,.94),shadow);
      if(landscapeAmount>.5){
        c*=vec3(.13,.19,.32);
        float pool=0.;for(int i=0;i<${lamps.length};i++){
          vec2 d=p-lampAt[i];pool+=exp(-.40*dot(d,d))*(1.-smoothstep(37.,63.,length(lampAt[i])));
        }
        c+=vec3(.18,.087,.025)*pool*(1.-mortar*.24);
      }
      gl_FragColor=vec4(c*(.63+.37*max(0.,vNormal.y)),1.);${finish}}`});
  const object=new T.Group();
  const terrace=new T.Mesh(new T.BoxGeometry(25,1.17,92),mat);
  terrace.position.set(0,-.875,-20);object.add(terrace);
  const plinth=new T.Mesh(new T.BoxGeometry(25.65,.28,92.6),mat);
  plinth.position.set(0,-1.40,-20);object.add(plinth);
  const keel=new T.Mesh(new T.CylinderGeometry(1,.80,3.1,4).rotateY(Math.PI/4),mat);
  keel.scale.set(17.4,1,64.8);keel.position.set(0,-3.06,-20);object.add(keel);
  return {object};
}

interface Wheel { model:'wheel'|'pinion'|'pendulum'; x:number; y:number; z:number; scale:number; yaw:number; speed:number; phase:number }
const wheels:Wheel[]=[
  {model:'wheel',x:-34,y:17,z:-47,scale:15,yaw:.32,speed:.012,phase:.32},
  {model:'pinion',x:-18.6,y:27.9,z:-47.7,scale:5.3,yaw:.32,speed:-.034,phase:.18},
  {model:'wheel',x:62,y:33,z:-96,scale:28,yaw:-.46,speed:-.009,phase:.75},
  {model:'pinion',x:21,y:16,z:-26,scale:6.8,yaw:-.63,speed:.016,phase:.11},
  {model:'wheel',x:-50,y:-3,z:7,scale:22,yaw:1.11,speed:-.008,phase:.80},
  {model:'pinion',x:29,y:12,z:26,scale:11,yaw:-2.15,speed:-.011,phase:.29},
  {model:'wheel',x:14,y:30,z:54,scale:16,yaw:2.92,speed:.012,phase:.18},
  {model:'pendulum',x:-33,y:47,z:-86,scale:5.65,yaw:.40,speed:.21,phase:.55},
];
function escapement(part:EnvironmentPart){
  const pose=new T.Object3D();pose.rotation.order='YXZ';
  const slots=new Map<string,number>();
  const drives=wheels.map(w=>{
    const key=w.model+(Math.hypot(w.x,w.z)>27?'_far':'');
    const index=slots.get(key)??0;slots.set(key,index+1);
    const batch=part.object.getObjectByName(key) as T.InstancedMesh;
    batch.frustumCulled=false;batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    return {w,index,batch};
  });
  part.update=(time,beat)=>{
    const tick=.007*Math.pow(1-beat,3);
    for(let i=0;i<drives.length;i++){
      const {w,index,batch}=drives[i];
      const turn=w.model==='pendulum'?.20*Math.sin(time*w.speed+w.phase):w.phase+time*w.speed+Math.sign(w.speed)*tick;
      pose.position.set(w.x,w.y,w.z);pose.scale.setScalar(w.scale);
      pose.rotation.set(0,w.yaw,turn,'YXZ');pose.updateMatrix();batch.setMatrixAt(index,pose.matrix);batch.instanceMatrix.needsUpdate=true;
    }
  };
}
function basinWater(clock:Motion,fountains:Placement[],sky:T.Texture,night:T.Texture,cap?:ReturnType<typeof vaultCap>):EnvironmentPart{
  const material=new T.ShaderMaterial({uniforms:{time:clock.time,sky:{value:sky},night:{value:night},...cap?.uniforms},
    defines:{AUTHORED_NIGHT:1},vertexShader:`varying vec3 world;varying vec2 bowl;
      void main(){bowl=position.xz;vec4 w=instanceMatrix*vec4(position,1.);world=w.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*w;}`,
    fragmentShader:`varying vec3 world;varying vec2 bowl;uniform float time;uniform sampler2D sky,night;
      ${cap?vaultCapGLSL('clockwork'):vaultPlatesGLSL('clockwork')}
      void main(){float l=length(bowl);
        vec2 waves=bowl/max(l,.01)*.028*cos(l*19.-time*.9);
        vec3 v=normalize(world-cameraPosition),r=reflect(v,normalize(vec3(waves.x,1.,waves.y)));
        vec2 uv=vec2(.5+atan(r.x,-r.z)*.159155,.477+asin(clamp(r.y,-1.,1.))/2.68);
        vec3 reflected=landscapeAmount>.5?
          ${cap?'skySample(night,nightCap,uv,r,0.,true)':'nightSample(night,uv,0.)'}.rgb:
          ${cap?'skySample(sky,dayCap,uv,r,0.,false)':'daySample(sky,uv,0.)'}.rgb;
        vec3 c=mix(vec3(.034,.051,.046),reflected,.17+.54*pow(1.-abs(v.y),3.));
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(new T.CircleGeometry(1.94,36).rotateX(-Math.PI/2),material,fountains.length);
  const pose=new T.Object3D();
  fountains.forEach((p,i)=>{pose.scale.setScalar(p.scale??1);pose.position.set(p.x,p.y+.398*(p.scale??1),p.z);
    pose.updateMatrix();object.setMatrixAt(i,pose.matrix);});
  object.name='fountain-waterlines';return {object};
}
function fallingSand(clock:Motion){
  const material=new T.ShaderMaterial({uniforms:{time:clock.time},defines:{AUTHORED_NIGHT:1},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;uniform float time;void main(){
      float grain=.5+.5*cos(vWorld.y*11.+time*9.1+sin(vWorld.y*3.));
      vec3 c=mix(vec3(.33,.20,.082),vec3(.77,.59,.31),grain);
      if(landscapeAmount>.5)c*=vec3(.39,.43,.55);
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.CylinderGeometry(.068,.065,5.50,7),material);
  object.position.set(19,6+2.59*3.2-2.75,-82);object.name='sand-through-broken-glass';const group=new T.Group();group.add(object);
  const profile=[[.85,.34],[.94,.61],[.93,1.02],[.74,1.50],[.36,2.07],[.09,2.51],
    [.10,2.65],[.45,3.06],[.84,3.65],[.98,4.08],[.92,4.60],[.83,4.83]];
  const bulbs=new T.Mesh(new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),32),
    new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:vertexWorld,
      fragmentShader:`varying vec3 vWorld,vNormal;
        void main(){vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
          float fres=pow(1.-abs(dot(n,v)),2.7);
          float glint=pow(max(0.,dot(reflect(-v,n),normalize(vec3(.46,.51,-.73)))),18.);
          gl_FragColor=vec4(vec3(.65,.78,.78)+glint*.36,.065+.59*fres+.39*glint);${finish}}`}));
  bulbs.position.set(19,6,-82);bulbs.scale.setScalar(3.2);group.add(bulbs);
  return {object:group};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  const places=pairedRow(-24,64,4,(d,s)=>[{model:'rail',x:s*12.1,y:-.29,z:-d}]);
  const lamps:Placement[]=[];
  for(const s of [-1,1]){
    for(const [i,z] of [17,4,-9,-22,-37,-55].entries()){
      const model=(i+(s>0?1:0))%3===0?'urn':'topiary';
      places.push({model,x:s*(model==='urn'?5.88:8.8),z:z+s*.71,y:-.29,scale:.82+(i%3)*.18,contact:[.61,.61]});
    }
    for(const z of [13,-6,-30,-51]){
      const distant=z< -40;
      lamps.push({model:distant?'lampUnlit':'lamp',x:s*(distant?10.85:z< -24?7.25:5.32),y:-.29,z,contact:[.52,.52]});
    }
  }
  places.push(...lamps,...wheels,
    {model:'fountain',x:-8.4,y:-.29,z:-5,scale:1.16,contact:[2.35,2.35]},
    {model:'fountain',x:8.5,y:-.29,z:16,scale:.85,contact:[2.3,2.3]},
    {model:'dial',x:26,y:15,z:-52,scale:7.9,yaw:-.41},
    {model:'dial',x:-15,y:15,z:32,scale:6.9,yaw:2.71},
    {model:'stair',x:-14,y:3,z:-31,scale:1.91,yaw:.95},
    {model:'stair',x:16,y:5,z:14,scale:1.68,yaw:-2.34},
    {model:'hourglass',x:19,y:6,z:-82,scale:3.2,yaw:-.32});
  const props=nightProps(meta.id,settings,places,`
    if(rough<.36){
      float radius=length(local.xy);
      float angle=atan(local.y,local.x);

      float toolmark=sin(radius*590.)*(1.-smoothstep(.001,.009,fwidth(radius)));
      float shoulder=smoothstep(.76,.84,radius)*(1.-smoothstep(.97,1.,radius));
      float curved=shoulder*.25*sin((radius-.751)*23.)+.028*toolmark;
      vec3 radial=cos(angle)*wheelX+sin(angle)*wheelY;
      vec3 crossArm=-sin(angle)*wheelX+cos(angle)*wheelY;
      float arm=smoothstep(.18,.25,radius)*(1.-smoothstep(.72,.79,radius));
      float ribSlope=arm*.26*sin(angle*14.+.7)+.014*sin(local.y*53.);
      vec3 axisN=normalize(n+curved*radial+ribSlope*crossArm);
      vec3 r=reflect(-v,axisN);
      float tip=1.-smoothstep(.19,.30,rough);
      float distant=smoothstep(8.,27.,length(cameraPosition-vWorld));
      vec3 env=brassRadiance(r,rough,distant);
      float recess=exp(-abs(radius-.177)*60.)+exp(-abs(radius-.776)*80.);
      float lower=smoothstep(.0,.72,-local.y);
      float oxide=clamp(recess*(.25+.56*lower)*(.69+.31*sin(radius*73.+local.x*9.)),0.,1.);
      float bore=1.-smoothstep(.12,.24,radius);
      float oily=clamp(.66*recess+.28*bore+.22*arm,0.,.72);
      vec3 metal=mix(vec3(.76,.51,.28),vec3(1.,.85,.56),tip);
      float light=max(0.,dot(axisN,lookKeyDirection));
      float sun=pow(max(0.,dot(reflect(-lookKeyDirection,axisN),v)),mix(42.,112.,tip));
      // The polished bevels reflect the sky above, the terrace below and the solar disc.
      float luma=dot(env,vec3(.213,.715,.072));
      float contrast=mix(mix(.39,1.62,smoothstep(.065,.39,luma)),1.,distant);
      vec3 etched=metal*(.015+.044*light+env*contrast*(1.23+.62*tip))*(1.-oily);
      etched+=vec3(.102,.072,.047)*pow(1.-abs(dot(v,axisN)),3.);
      etched+=vec3(1.,.83,.49)*sun*1.8;
      lit=mix(etched,vec3(.030,.076,.063),oxide);
    }
    if(rough>.94){
      float leaves=sin(42.*local.y+12.*local.x)*sin(37.*local.z+local.x*13.);
      lit*=.79+.24*smoothstep(.2,1.2,local.y)+.17*leaves;
    }
    if(rough>.89&&rough<.91){
      float tide=smoothstep(.315,.337,local.y)*(1.-smoothstep(.375,.396,local.y));
      float moss=(1.-smoothstep(.18,.47,local.y))*(.79+.21*grain.g);
      lit=mix(base*(.62+.41*max(0.,dot(n,lookKeyDirection)))*(.88+.12*grain.r),vec3(.088,.103,.073),moss*.67);
      lit*=1.-.33*tide;
    }
  `,`
    if(rough<.36){
      vec3 r=reflect(-v,n);
      float moonCatch=pow(max(0.,dot(n,normalize(v+moon))),31.);
      c+=brassRadiance(r,rough,smoothstep(8.,27.,length(cameraPosition-vWorld)))*vec3(.85,.79,.62)+vec3(.50,.62,.79)*moonCatch;
    }
    c+=vec3(.16,.24,.34)*(1.-rough)*pow(1.-max(0.,dot(n,v)),2.4);
    c*=1.-.82*response.y*smoothstep(38.,57.,length(vWorld.xz-cameraPosition.xz));`);
  const brass=(props.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>).material;
  brass.vertexShader='varying vec3 wheelX,wheelY;'+brass.vertexShader.replace('local=position;',`
    local=position;wheelX=normalize(mat3(modelMatrix)*instanceMatrix[0].xyz);
    wheelY=normalize(mat3(modelMatrix)*instanceMatrix[1].xyz);`);
  brass.fragmentShader=`
    varying vec3 wheelX,wheelY;
    uniform sampler2D gardenProbe;
    uniform float hasGardenProbe;
    vec3 brassRadiance(vec3 r,float rough,float distant){
      vec2 uv=vec2(.5+atan(r.x,-r.z)*.15915494,.5+asin(clamp(r.y,-1.,1.))*.31830989);
      if(hasGardenProbe<.5)return mix(vec3(.06,.10,.10),vec3(.56,.47,.31),smoothstep(-.16,.38,r.y));
      // Distant bevels span less than one pixel. Integrate the reflected sky over
      // their footprint using two adjacent prefiltered bands, even as a gear turns.
      float level=max(smoothstep(.15,.34,rough),1.50*distant);
      float band=floor(level);
      float y=clamp(uv.y,.004,.996);
      vec4 sharp=texture2D(gardenProbe,vec2(uv.x,(3.-band+y)*.25));
      vec4 soft=texture2D(gardenProbe,vec2(uv.x,(2.-band+y)*.25));
      vec3 radiance=mix(sharp.rgb*sharp.a,soft.rgb*soft.a,fract(level))*8.;
      return min(radiance,vec3(1.15));
    }`+brass.fragmentShader;
  escapement(props);
  const vault=paintedVault(meta.id,settings,clock,{
    zenith:true,horizon:.477,verticalSpan:2.68,plateColor:`
    if(landscapeAmount<.5 ${useZenithCap()?'&&ray.y<.44':''}){
      float az=atan(ray.x,-ray.z),elev=asin(clamp(ray.y,-1.,1.));
      // A distant photographed cloud shelf supplies the internal shadow and billows.
      vec2 sampleUV=vec2(.291+az*.23,.275+elev*.66);
      vec3 billows=daySample(dayPlate,sampleUV,0.).rgb;
      float cloud=dot(billows,vec3(.2126,.7152,.0722));
      float crest=.159+.038*sin(az*10.1+.7)+.029*sin(az*21.-.6)+.086*(cloud-.25);
      float breadth=1.-smoothstep(.28,.86,abs(az+.035));
      float bank=breadth*(1.-smoothstep(crest-.088,crest+.082,elev))*smoothstep(-.27,-.055,elev);
      float localL=dot(c,vec3(.2126,.7152,.0722));
      c=mix(c,mix(c,vec3(localL*.92,localL,localL*1.035),.52),breadth*(1.-smoothstep(.13,.45,elev)));
      vec3 shade=vec3(.107,.155,.174)+vec3(.23,.26,.26)*(cloud-.23);
      c=mix(c,shade,bank*.97);
    }`});
  const {dayPlate,nightPlate}=vault.object.material.uniforms;
  const water=basinWater(clock,places.filter(p=>p.model==='fountain'),dayPlate.value,nightPlate.value,vault.cap);
  const environment=assemble(meta,context,settings,clock,[vault,terrace(lamps),parterres(settings),water,props,fallingSand(clock)],{probe:skyProbe('clockwork',true)});
  const {lookProbe,useProbe}=getSceneLook(context.scene).lighting;
  brass.uniforms.gardenProbe=lookProbe;brass.uniforms.hasGardenProbe=useProbe;
  return environment;
}
