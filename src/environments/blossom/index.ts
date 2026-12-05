import {backgroundGLSL} from '../kit/background';
import * as T from 'three';
import {assemble,contactShadows,coverageAsset,finish,fogGLSL,fogUniforms,imageAsset,motion,pairedRow,seeded} from '../kit';
import type {Motion} from '../kit';
import {pavement} from '../kit/neogym-scenery';
import {fadeGroundGLSL,horizonView} from '../kit/fadeGround';
import {fixtureLight,lightStations} from '../kit/fixtureLight';
import type {LightCard} from '../kit/fixtureLight';
import {weatheredRoute} from '../kit/weatheredRoute';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
export const meta={id:'blossom',title:'밤 벚꽃 정원',description:'꽃비가 흩날리는 돌길 옆, 종이등과 나무다리의 불빛이 연못에 번지는 정원',thumb:'environments/blossom/thumb.webp'};
const direction=[-.56,.75,.43] as const,base=-.18;
const haze='#3a4d66';
const settings:EnvironmentSettings={lighting:{direction,key:'#c5cedd',sky:'#8f9db9',ground:'#806d5b',rim:'#d4b791',fog:haze,deck:{material:'timber',pigment:'#574a43',ring:'#957c5c'}},
  lights:{direction,ambient:'#9cacc5',tint:'#e2d8c4'},fog:{color:haze,near:22,far:105},exposure:.98,laneContrast:1,probe:'environments/blossom/probe.png',floor:()=>base};
const lanterns=pairedRow(-10,43,6.2,(d,s,i)=>[{model:'lantern',x:s*(4.16+(d>-6&&d<11?1.92:0)+(s>0&&i===3?.90:0)+Math.max(0,d-25)*.24),
  y:base,z:-d+(d>5&&d<11?.71:0)+(i%2?s*.43:0),yaw:s>0?Math.PI:0,contact:[.55,.58]}]);
const lampGain=(z:number)=>1-T.MathUtils.smoothstep(-z,24,43);
const paperCenters=lanterns.map(({x,z})=>({x:x-Math.sign(x)*.55,z}));
const lighting=lightStations(paperCenters);
const lanternGLSL=`
  uniform vec2 lightsAt[${paperCenters.length}];
  vec2 nearestLamp(vec2 p){
    int station=int(clamp(floor((10.-p.y)/6.2+.5),0.,${paperCenters.length/2-1}.))*2;
    return lightsAt[station+int(step(0.,p.x))];
  }
  float lampGain(float z){return 1.-smoothstep(24.,43.,-z);}`;
function orchard(clock:Motion){
  const asset=coverageAsset('environments/blossom/cherry.webp',2048,768),rand=seeded(1253);
  const geo=new T.PlaneGeometry(1,1,12,10).translate(0,.5,0);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,alphaToCoverage:true,uniforms:{tree:{value:asset.texture},time:clock.time,...lighting,...fogUniforms(settings)},
    vertexShader:`uniform float time;attribute float habit;varying vec2 tex;varying vec3 world;varying float variation;
    void main(){vec3 origin=instanceMatrix[3].xyz;variation=fract(abs(origin.z*.183));
      float species=step(.53,fract(origin.x*1.29+origin.z*.23));
      tex=vec2((clamp(variation>.5?1.-uv.x:uv.x,.001,.999)+species)*.50,uv.y);
      vec3 p=position;float crown=smoothstep(.14,.64,p.y);
      float umbrella=1.-step(.5,habit),upright=step(1.5,habit),lean=1.-umbrella-upright;
      // Each atlas sprite is 1024 × 768. Keep the weeping sprite at that
      // aspect through the instance transform so flower clusters stay round.
      float cardAspect=(4./3.)*length(instanceMatrix[1].xyz)/length(instanceMatrix[0].xyz);
      float crownShape=1.+crown*(.24*umbrella-.08*upright);
      p.x*=mix(crownShape,cardAspect,species);
      p.x+=crown*(.063*sin(p.y*5.+origin.z)+lean*.20*sin(origin.z*.56))*(1.-.66*species);
      p.y+=crown*(-.075*umbrella*abs(p.x)*2.+upright*.06*(1.-abs(p.x)*1.9))*(1.-species);
      p.z+=crown*(.15*cos(p.x*5.+variation*2.)+.11*sin(p.y*4.))*(1.-.70*species);
      vec4 w=instanceMatrix*vec4(p,1.);world=w.xyz;world.x+=.037*crown*sin(time*.59+w.z*.47);
      if(origin.z<20.)world.x=sign(origin.x)*max(2.70,sign(origin.x)*world.x);
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`uniform sampler2D tree;varying vec2 tex;varying vec3 world;varying float variation;
      uniform vec3 haze;
      ${lanternGLSL}
      void main(){vec4 c=texture2D(tree,tex);float aa=clamp(fwidth(c.a)*.55,.015,.16);
        if(c.a<.37-aa)discard;
        float h=clamp(world.y/8.,0.,1.);
        vec2 lamp=nearestLamp(world.xz),offset=world.xz-lamp;
        float height=world.y-1.68;
        float gold=exp(-.19*dot(offset,offset)-.13*height*height)*smoothstep(-.13,.62,height)*lampGain(lamp.y);
        vec3 light=mix(vec3(.25,.28,.38),vec3(.47,.50,.64),h)+vec3(.84,.44,.16)*gold;
        float corridor=(1.-smoothstep(3.7,7.6,abs(world.x)))*(1.-smoothstep(2.12,2.44,world.y))*smoothstep(.58,.92,world.y);
        vec3 pigment=mix(c.rgb,vec3(dot(c.rgb,vec3(.2126,.7152,.0722))),corridor*.87);
        vec3 lit=pigment*light*(.85+.23*variation)*(1.-.29*corridor);
        float distant=smoothstep(18.,93.,length(world.xz));
        lit=mix(lit,haze,distant*.88);
        if(world.z>20.)lit*=.70;
        gl_FragColor=vec4(lit,smoothstep(.37-aa,.37+aa,c.a));${finish}}`});
  // The staggered rear grove interrupts the wrap of the landscape high above the trail.
  const rear=[[-3.4,28.4,11.9],[1.2,38.9,14.7],[7.1,30.5,9.6],[-11.2,39.5,12.4],[12.4,37.8,10.2]];
  const n=52,mesh=new T.InstancedMesh(geo,mat,n+rear.length),pose=new T.Object3D(),shadows=[];
  const habits=new Float32Array(mesh.count);
  for(let i=0;i<n;i++){
    const s=i%2?1:-1,outer=i>=28,station=Math.floor(i/2)%(outer?12:14),z=17-station*(outer?6.1:4.8)+rand()*1.9;
    const x=s*((outer?14:7.70)+rand()*(outer?8:2.7)),h=(outer?7.4:6.15)+2.15*rand();
    const variant=(station*2+(s>0?1:0)+(outer?1:0))%3;
    habits[i]=variant;
    pose.position.set(x,base,z);pose.rotation.set(0,Math.atan2(-x,-z)+(rand()-.5)*.88,variant===1?s*.09:0);
    pose.scale.set(Math.min(10.6,h*(1.06+rand()*.26)),h*[.90,1,1.14][variant],h);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    shadows.push({x,y:base,z,contact:[1.4,1.07] as const});
  }
  for(const [i,[x,z,h]] of rear.entries()){
    habits[n+i]=i%3;
    pose.position.set(x,base,z);pose.rotation.set(0,Math.PI+(i%2?-.28:.32),i%2?.067:-.05);
    pose.scale.set(h*(1.16+i*.017),h,h);pose.updateMatrix();mesh.setMatrixAt(n+i,pose.matrix);
    shadows.push({x,y:base,z,contact:[1.65,1.42] as const});
  }
  geo.setAttribute('habit',new T.InstancedBufferAttribute(habits,1));
  const object=new T.Group();mesh.name='flowering-cherries';object.add(mesh,contactShadows(shadows));
  return {object,ready:asset.ready};
}
function pondGrass(){
  const card=new T.PlaneGeometry(1,1).translate(0,.5,0);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,alphaToCoverage:true,uniforms:fogUniforms(settings),
    vertexShader:`
      varying vec2 q;varying vec3 vWorld,vNormal;varying float seed;
      void main(){
        q=uv;seed=fract(instanceMatrix[3].x*.832+instanceMatrix[3].z*.31);
        vWorld=(instanceMatrix*vec4(position,1.)).xyz;vNormal=vec3(0.,1.,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:`${fogGLSL}varying vec2 q;varying float seed;
      void main(){
        float coverage=0.,lit=0.;
        for(int i=0;i<8;i++){
          float s=float(i),r=fract(s*.618+seed),h=.34+.64*r;
          float v=q.y/h;
          float spread=(fract(s*.721+seed*.4)-.5);
          float x=.5+spread*(.27+1.27*v*v)+.04*sin(v*3.14+r*6.28);
          float width=.043*(.67+.43*r)*sqrt(max(0.,1.-v));
          float aa=max(fwidth(q.x),.002);
          float leaf=(1.-smoothstep(max(0.,width-aa),width+aa,abs(q.x-x)))*(1.-smoothstep(.89,1.,v));
          coverage=max(coverage,leaf);lit=max(lit,leaf*(.72+.32*r));
        }
        if(coverage<.37)discard;
        vec3 c=mix(vec3(.023,.031,.017),vec3(.106,.119,.062),q.y*.72+.24*seed)*lit;
        gl_FragColor=vec4(aerial(c),smoothstep(.37,.88,coverage));${finish}
      }`});
  const rand=seeded(901),n=81,mesh=new T.InstancedMesh(card,mat,n*3),pose=new T.Object3D();
  for(let i=0;i<n;i++){
    const a=rand()*6.283,dist=.92+.13*rand(),x=-9+Math.cos(a)*4.4*dist,z=-3+Math.sin(a)*9.1*dist;
    const size=.55+.73*rand(),spin=rand()*6.28;
    for(let j=0;j<3;j++){
      pose.position.set(x,base-.01,z);pose.rotation.y=spin+j*Math.PI/3;
      pose.scale.set(size,.29+size*.43,1);pose.updateMatrix();mesh.setMatrixAt(i*3+j,pose.matrix);
    }
  }
  mesh.name='pond-grass-cards';return {object:mesh};
}
function petalsOnPath(){
  const pos:number[]=[],colors:number[]=[],rand=seeded(901),tint=new T.Color();
  const tri=(a:number[],b:number[],c:number[],paint:string,gain:number)=>{
    tint.set(paint).multiplyScalar(gain);
    pos.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tint.r,tint.g,tint.b);
  };
  for(let i=0;i<950;i++){
    const side=i%2?1:-1,z=14-rand()*54,x=side*(2.05+rand()*(1.6+.8*Math.sin(z*.72)));
    const y=base+.006,dx=.014+rand()*.031,dz=.007+rand()*.018;
    tri([x-dx,y,z],[x+.4*dx,y+.004,z+dz],[x+dx,y,z-dz],i%3?'#aa939a':'#c2a9a6',.62+rand()*.24);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const object=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  return {object};
}
function petals(clock:Motion){
  const geo=new T.CircleGeometry(.057,7);geo.scale(.78,1,.7);const p=geo.attributes.position;
  for(let k=0;k<p.count;k++)p.setZ(k,.008-Math.abs(p.getX(k))*.26);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:clock.time},vertexShader:`uniform float time;varying float face;
    void main(){vec3 o=instanceMatrix[3].xyz;float phase=o.z+time*(.8+fract(o.x));
    float h=mod(o.y-time*(.30+.17*fract(o.x)),6.);
    o.x+=.44*sin(phase*.76);o.z+=.23*cos(phase*.91);o.y=h;
    vec3 p=position;p.x*=cos(phase);p.z+=position.x*sin(phase);p.y*=.79+.21*cos(phase*1.3);
    face=.59+.41*abs(cos(phase));gl_Position=projectionMatrix*modelViewMatrix*vec4(o+p*smoothstep(.0,.3,h)*(1.-smoothstep(5.7,6.,h)),1.);}`,
    fragmentShader:`varying float face;void main(){gl_FragColor=vec4(vec3(.53,.42,.44)*face,1.);${finish}}`});
  const n=104,mesh=new T.InstancedMesh(geo,mat,n),rand=seeded(441),m=new T.Matrix4();
  for(let i=0;i<n;i++){m.makeTranslation((i%2?1:-1)*(3.45+rand()*7),rand()*6,12-rand()*48);mesh.setMatrixAt(i,m);}
  mesh.frustumCulled=false;mesh.name='falling-cherry-petals';return {object:mesh};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),sky=horizonView(meta.id,'#1b3459',haze,.34,1.49,settings,[-.037,.043]);
  const stone=imageAsset('environments/blossom/stone.webp'),soil=imageAsset('environments/blossom/ground.webp');
  for(const {texture} of [stone,soil]){
    texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;
  }
  const places=[...lanterns];
  places.push({model:'pavilion',x:0,y:base,z:-79,scale:2.2,contact:[4,3]},
    {model:'bridge',x:-7.7,y:base,z:-4,yaw:.36,contact:[1.2,2.8]},
    {model:'pavilion',x:9.3,y:base,z:13,yaw:-.77,scale:.88,contact:[3,2.4]});
  const rng=seeded(29);
  for(let i=0;i<49;i++){
    const s=i%2?1:-1,scale=.32+rng()*.60;
    const z=12-Math.floor(i/2)*1.85+rng()*1.43;
    const x=Math.max(3.03+rng()*.65,Math.sqrt(Math.max(0,5.69**2-(z-1.5)**2)));
    places.push({model:['stone','pebble','riverStone'][i%3],x:s*x,y:base-.065,z,scale,yaw:rng()*6,contact:[.72,.49]});
  }
  const floor=pavement(settings,clock,155,155,-19,fadeGroundGLSL+lanternGLSL+`
  uniform sampler2D stone,land,loam; ${backgroundGLSL('blossom/distance')}
  vec3 surface(vec2 p){
    float n=softNoise(p*1.38),width=abs(p.x+.11*sin(p.y*.61))+.33*n;
    float path=1.-smoothstep(2.48,3.17,width);
    vec3 a=texture2D(loam,p*.42).rgb;
    vec3 b=texture2D(loam,mat2(.72,.69,-.69,.72)*p*.28+vec2(.37,.60)).rgb;
    vec3 gravel=texture2D(loam,mat2(.94,-.34,.34,.94)*p*.99+vec2(.62,.17)).rgb;
    vec3 soil=mix(a,b,.21+.57*n)*vec3(.43,.49,.40)*(.77+.39*softNoise(p*.35));
    float stones=dot(texture2D(stone,p*.61+vec2(.12,.06)).rgb,vec3(.333));
    float pebbles=dot(gravel,vec3(.2126,.7152,.0722));
    vec3 trail=mix(vec3(.054,.043,.035),vec3(.19,.16,.13),smoothstep(.083,.265,pebbles+.05*stones));
    trail*=.78+.29*smoothstep(0.,.85,softNoise(p*vec2(.85,.38)));
    vec3 c=mix(soil,trail,path);
    vec2 lamp=nearestLamp(p),d=p-lamp;
    float light=exp(-.79*dot(d*vec2(.90,.74),d*vec2(.90,.74)))*lampGain(lamp.y);
    c+=vec3(.30,.125,.032)*light*(.57+1.9*dot(c,vec3(.333)));
    float pond=1.-smoothstep(.84,1.,length((p-vec2(-9.,-3.))/vec2(4.4,9.1))+.09*n);
    c*=1.-.45*smoothstep(.0,.44,pond);
    vec3 eye=normalize(vec3(p.x,-.18,p.y)-cameraPosition);
    float wave=p.x*22.+p.y*12.+time*.78+5.*softNoise(p*1.2);
    float ripples=sin(wave)*(1.-smoothstep(.72,3.,fwidth(wave)));
    vec3 r=reflect(eye,normalize(vec3(.018*(n-.5),1.,.012*ripples)));
    vec2 uv=vec2(.5+atan(r.x,-r.z)/6.283,.34+asin(r.y)/1.49);
    vec3 water=sampleBackground(land,uv,0.).rgb*vec3(.37,.48,.56)*pow(1.-abs(eye.y),1.85)+vec3(.012,.019,.024);
    water+=vec3(.135,.074,.038)*exp(-abs(p.y+2.4)*.87)*(.29+.22*ripples);
    return meetHorizon(mix(c,water,smoothstep(.18,.91,pond)),p,32.,56.);
  }`,{stone:{value:stone.texture},land:{value:sky.texture},loam:{value:soil.texture},...lighting},base);
  const cards:LightCard[]=paperCenters.flatMap(({x,z})=>[0,Math.PI/2].map(angle=>({
    center:[x-.225*Math.sign(x)*Math.sin(angle),base+1.81,z+.229*Math.cos(angle)] as const,
    across:[.51*Math.cos(angle),0,.51*Math.sin(angle)] as const,up:[0,.57,0] as const,
    color:[.85*lampGain(z),.47*lampGain(z),.18*lampGain(z)] as const,shape:2,
  })));
  const props=weatheredRoute(meta.id,settings,places,21,stone,lighting,`
    ${lanternGLSL}
    vec3 finishRoute(vec3 lit,vec3 pigment,vec3 n,float emission,vec3 world,vec3 local){
      float paper=exp(-4.0*pow((local.y-1.81)/.43,2.));
      vec3 glow=vec3(.62,.287,.078)*emission*(.64+.36*paper)*lampGain(world.z);
      vec2 lamp=nearestLamp(world.xz),d=world.xz-lamp;
      float bounce=exp(-1.8*dot(d,d)-pow(world.y-1.65,2.))*lampGain(lamp.y);
      return lit+glow+pigment*vec3(.72,.27,.08)*bounce*.52;
    }`);
  return assemble(meta,context,settings,clock,[sky,{...floor,ready:soil.ready},orchard(clock),pondGrass(),petalsOnPath(),petals(clock),props,fixtureLight(cards,settings,clock)]);
}
