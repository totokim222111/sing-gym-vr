import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import {assemble,finish,fogGLSL,fogUniforms,imageAsset,motion,pairedRow,seeded,vertexWorld} from '../kit';
import {Architecture} from '../kit/rooftop-architecture';
import {pavement,pavingGLSL} from '../kit/neogym-scenery';
import {fadeGroundGLSL,horizonView} from '../kit/fadeGround';
import {fixtureLight,lightStations} from '../kit/fixtureLight';
import type {LightCard} from '../kit/fixtureLight';
import {weatheredRoute} from '../kit/weatheredRoute';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {sandstoneGLSL} from './sandstone';
import {nightSky} from '../classic/nightSky';
export const meta={id:'ruins',title:'사막 유적의 황혼',description:'저녁빛을 받은 사암 아치와 작은 화로를 따라 모래 속 문루로 이어지는 행렬길',thumb:'environments/ruins/thumb.webp'};
const direction=[-.95,.28,.38] as const, base=-.19;
const haze='#836776';
const moon=[-.51,.35,-1] as const;
const moonDirection=`normalize(vec3(${moon.map(axis=>axis.toFixed(3)).join(',')}))`;
const nightHaze='#384863';
const settings:EnvironmentSettings={lighting:{direction,key:'#ffd2a1',sky:'#929bbd',ground:'#7e6473',rim:'#bc9981',fog:haze,deck:{material:'hull',pigment:'#423d3d',ring:'#917051'}},
  lights:{direction,ambient:'#9b9bb2',tint:'#e4c5ab'},fog:{color:haze,near:27,far:166},exposure:.94,laneContrast:1,probe:'environments/ruins/probe.png',floor:()=>base};
const sandGLSL=`
  float rippleAt(vec2 p){
    float wave=p.x*22.+p.y*7.1+9.*softNoise(p*.35)+2.7*softNoise(p*1.28);
    float crest=sin(wave)+.38*sin(wave*2.01+.72);
    return crest*(1.-smoothstep(.5,3.5,fwidth(wave)));
  }
  vec3 sandAt(vec2 p,float sun){
    float dunes=softNoise(p*.21+.4),grain=softNoise(p*41.);
    float small=1.-smoothstep(.23,1.2,length(fwidth(p))*41.);
    vec3 c=mix(vec3(.22,.12,.092),vec3(.43,.263,.159),sun);
    return c*(.83+.31*dunes+.086*rippleAt(p)+.19*(grain-.50)*small);
  }`;
const pillars=pairedRow(-12,49,8.8,(d,s,i)=>[{model:(i===2&&s<0)||(i===5&&s>0)?'stump':(i+(s>0?1:0))%3===0?'quarried':'pillar',
  x:s*4.52,y:base,z:-d,yaw:i*.79+s*.32,contact:[1.65,1.68]}]);
const shadowLength={value:pillars.map(p=>p.model==='stump'?5.8:14.4)};
const shadowGLSL=`
  uniform float shadowLength[${pillars.length}];
  float columnShadows(vec2 p,float elevation,float slope,float span){
    float shadow=0.;
    for(int i=0;i<2;i++){
      float dx=p.x-(float(i)*2.-1.)*4.52;
      float projected=(12.-p.y+dx*slope)/8.8;
      int station=int(clamp(floor(projected+.5),0.,${pillars.length/2-1}.));
      float reach=shadowLength[station*2+i]*span-max(0.,elevation)*3.39*span;
      float dz=abs((projected-float(station))*8.8);
      float penumbra=.12+max(0.,dx)*(.033+.075*(1.-span));
      shadow=max(shadow,smoothstep(-1.25,.19,dx)*(1.-smoothstep(reach-1.6,reach+.5,dx))*
        (1.-smoothstep(.86-penumbra,1.12+penumbra,dz)));
    }
    return shadow;
  }`;
const fireFadeGLSL=`
  float hearthStrength(float z){
    return 1.-.95*smoothstep(33.,53.,-z);
  }`;
function duneField(){
  const g=new T.PlaneGeometry(186,164,94,66).rotateX(-Math.PI/2),p=g.attributes.position;
  const swells=[[-12,-19,4.8,6.9,.94],[15,-24,6.4,5.8,1.30],[10,-13,3.9,5,.78],[-25,3,6.8,7.1,1.18]];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)-13;
    const margin=Math.max(Math.abs(x)*.89-6.8,z-15,-z-72);
    const edge=T.MathUtils.smoothstep(margin,0,14);
    const wave=.52+.48*Math.sin(.20*x+.092*z+2.5*Math.sin(.071*z));
    const hill=.6+2.2*Math.sin(z*.051+x*.037)**2;
    let nearDrift=0;
    for(const [cx,cz,width,length,crest] of swells){
      const dx=(x-cx)/width,dz=(z-cz)/length,q=dx*dx+dz*dz;
      nearDrift+=crest*Math.max(0,1-q)**2;
    }
    p.setXYZ(i,x,base-.07+edge*(.25+hill*(wave**1.75)+1.2*Math.sin(x*.116+z*.057)**2)+nearDrift,z);
  }
  g.computeVertexNormals();
  const m=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms:{...fogUniforms(settings),shadowLength},vertexShader:vertexWorld,
    fragmentShader:fogGLSL+pavingGLSL+fadeGroundGLSL+sandGLSL+shadowGLSL+`
  void main(){
    float l=dot(normalize(vNormal),normalize(vec3(-.95,.28,.38)));
    vec2 p=vWorld.xz;
    vec3 c=sandAt(p,smoothstep(-.26,.52,l))*mix(vec3(.57,.62,.79),vec3(1.06,1.,.96),smoothstep(-.1,.51,l));
    c*=1.-columnShadows(p,vWorld.y+.19,-.40,1.)*.38;
    if(landscapeAmount>.5){
      float lit=max(0.,dot(normalize(vNormal),${moonDirection}));
      float pigment=dot(sandAt(p,.36),vec3(.2126,.7152,.0722));
      c=vec3(.45,.61,.91)*(.008+pigment*(.08+lit*.28));
    }
    gl_FragColor=vec4(aerial(meetHorizon(c,p,42.,74.)),1.);${finish}}`});
  return {object:new T.Mesh(g,m),mood(night:boolean){m.uniforms.haze.value.set(night?nightHaze:haze);}};
}
function gate(){
  const a=new Architecture();
  for(const s of [-1,1]){
    for(let k=0;k<8;k++){
      a.panel(s*(5.67-k*.077),k*.97+.34,-55,5.74-k*.16,.947,5.6-k*.17,['#7f6b66','#8a7369','#947f73'][k%3],.12,3);
    }
    a.panel(s*5.11,8.03,-55,5.57,.51,5.18,'#c79e72',.13);
    a.panel(s*10.28,1.34,-55,4.1,3.1,2.9,'#997154',.15,3);
  }
  a.panel(0,6.28,-55,6.77,1.45,4.23,'#78665e',.18,3);
  a.panel(0,3.0,-75,8,6.8,.79,'#29272e',.12);
  const gate=a.build(settings,`if(kind>2.5){c*=.85+.22*softNoise(vWorld.xy*2.+vec2(vWorld.z*.18,0.));
    c*=.92+.08*sin(vWorld.y*14.+softNoise(vWorld.xz*1.8)*3.);}
    if(landscapeAmount>.5){
      float l=dot(c,vec3(.2126,.7152,.0722));
      float moon=max(0.,dot(n,${moonDirection}));
      c=vec3(.47,.65,.95)*(.006+l*(.13+.39*moon));
    }`);
  gate.object.material.defines.AUTHORED_NIGHT=1;
  return {...gate,mood(night:boolean){gate.object.material.uniforms.haze.value.set(night?nightHaze:haze);}};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),stone=imageAsset('environments/ruins/stone.webp');
  stone.texture.wrapS=stone.texture.wrapT=T.RepeatWrapping;stone.texture.anisotropy=4;
  const sandstone=imageAsset('environments/ruins/weathered-stone.webp');
  sandstone.texture.colorSpace=T.NoColorSpace;
  sandstone.texture.wrapS=sandstone.texture.wrapT=T.RepeatWrapping;sandstone.texture.anisotropy=4;
  const places=[...pillars];
  for(let i=0;i<7;i++){
    if(i===2||i===5)continue;
    places.push({model:i===1||i===4?'brokenArch':'arch',x:0,y:base+6.32,z:12-i*8.8,yaw:i===4?Math.PI:0});
  }
  const random=seeded(196);
  for(let i=0;i<20;i++){
    const side=i%2?1:-1;
    places.push({model:'fallen',x:side*(6.45+random()*7.),z:14-i*3.05+random()*2.7,
      y:base-.24,scale:.65+random()*.64,yaw:random()*6,contact:[1.36,1.]});
  }
  const fires=pairedRow(-8,48,8.8,(d,s,i)=>[{model:'firepit',
    x:s*(3.48+(d>=0&&d<12?1.75:0)+T.MathUtils.smoothstep(d,25,46)*4.4+(s>0?.24:.12)*Math.cos(i*2.51)),
    y:base,z:-d+(d>4&&d<12?1.1:0)+(s>0?.49:.19)+.31*Math.sin(i*3.4),yaw:i*1.9,contact:[.76,.77]}]);
  const cards:LightCard[]=fires.flatMap(({x,z},i)=>[i*.79,i*.79+1.57].map((angle,j)=>({
    center:[x,base+1.43-j*.044,z] as const,across:[.36*Math.cos(angle),0,.36*Math.sin(angle)] as const,
    up:[0,.392-j*.053,0] as const,color:j===0?[.91,.62,.26] as const:[.76,.47,.164] as const,shape:1,
  })));
  const stations=lightStations(fires);
  const ground=pavement(settings,clock,220,184,-24,fadeGroundGLSL+sandGLSL+shadowGLSL+fireFadeGLSL+`
  uniform sampler2D stone;uniform vec2 lightsAt[${fires.length}];
  vec3 surface(vec2 p){
    float n=softNoise(p*.83),dust=softNoise(p*.17);float width=abs(p.x+.10*sin(p.y*.51));
    float warped=p.y+.21*sin(p.y*1.37)+.13*sin(p.y*.79);
    float row=floor(warped/1.30+.5);
    float rowWidth=1.14+.68*hash21(vec2(row,27.));
    vec2 cell=vec2(p.x/rowWidth+.78*hash21(vec2(row,19.)),warped/1.30);
    vec2 key=floor(cell+.5);
    float tile=hash21(key);
    // The continuous beds survive a change in slab width. Asymmetrical chips
    // expose the sand below, especially at the unsupported outside stones.
    float chip=softNoise(p*8.1)*softNoise(p*3.3+9.);
    float scratch=softNoise(p*6.+12.);
    vec2 seam=joint(cell+.5+.015*vec2(scratch-.5,n-.5));
    float jointAO=max(stripe(seam.x,.011+.029*chip),stripe(seam.y,.013+.034*chip));
    float bed=max(stripe(seam.x,.016+.10*chip),stripe(seam.y,.016+.12*chip));
    float missing=step(.87,tile)*smoothstep(2.56,3.16,width)*.54;
    float shoulder=smoothstep(2.43,3.62,width);
    float path=1.-smoothstep(3.14,3.76,width+.30*n+missing);
    vec2 surfaceUV=p*vec2(.51,.60)+vec2(tile*.6,tile*.4);
    float rockGrain=dot(textureGrad(stone,surfaceUV,dFdx(p)*vec2(.51,.60),dFdy(p)*vec2(.51,.60)).rgb,vec3(.333));
    vec3 limestone=mix(vec3(.17,.113,.076),vec3(.29,.205,.139),tile);
    vec3 rock=limestone*(.71+1.10*rockGrain+.12*scratch);
    vec3 soil=sandAt(p,.83);
    float ingress=smoothstep(.46,.71,dust*.64+n*.36+shoulder*.30);
    rock=mix(rock,soil,clamp(bed*(.26+.72*ingress)+shoulder*ingress*.64,0.,1.));
    rock*=1.-jointAO*(.57-.44*ingress);
    float shadow=columnShadows(p,0.,-.40,1.);
    vec3 glow=vec3(0.);
    int station=int(clamp(floor((8.3-p.y)/8.8+.5),0.,${fires.length/2-1}.))*2;
    for(int side=0;side<2;side++){
      vec2 hearth=lightsAt[station+side],d=p-hearth;float q=dot(d,d);
      glow+=hearthStrength(hearth.y)*vec3(.26,.136,.054)*exp(-.75*q)*(.94+.06*sin(time*2.7+float(station)));
    }
    vec3 c=mix(soil,rock,path)*mix(vec3(1.),vec3(.47,.51,.63),shadow*.65)+glow;
    if(landscapeAmount>.5){
      float dust=dot(sandAt(p,.36),vec3(.2126,.7152,.0722));
      float tile=dot(rock,vec3(.2126,.7152,.0722));
      float moon=mix(.005+dust*.158,.006+tile*.23,path);
      vec3 bounced=vec3(0.);
      for(int side=0;side<2;side++){
        vec2 hearth=lightsAt[station+side],d=p-hearth;
        bounced+=hearthStrength(hearth.y)*vec3(.32,.160,.057)*exp(-.28*dot(d,d))*(.94+.06*sin(time*2.7+float(station)));
      }
      c=moon*vec3(.53,.70,.96)+bounced;
    }
    return meetHorizon(c,p,42.,74.);
  }`,{stone:{value:stone.texture},...stations,shadowLength},base);
  ground.object.material.defines.AUTHORED_NIGHT=1;
  const props=weatheredRoute(meta.id,settings,places.concat(fires),24,sandstone,{...stations,time:clock.time},`
    ${sandstoneGLSL}
    ${fireFadeGLSL}
    uniform vec2 lightsAt[${fires.length}];
    uniform float time;
    vec3 finishRoute(vec3 lit,vec3 pigment,vec3 n,float emission,vec3 world,vec3 local){
      vec3 color=pigment;
      if(response.x>.875){
        vec4 bed=sediment(local);
        float windward=smoothstep(-.36,.76,dot(normalize(localNormal),normalize(vec3(.64,.03,.77))));
        float pitting=1.-smoothstep(.24,.57,bed.a);
        float erosion=windward*bed.b;
        n=erodedNormal(n,world,mix(.56,bed.a,.53+.47*windward));
        color=base*(.73+.46*bed.g+.22*erosion)*(1.-pitting*(.21+.34*windward));
        color=mix(color,vec3(.52,.38,.265),erosion*.19);
        lit=paintedLight(color,n,normalize(cameraPosition-world),.94,.03);
        lit=sandSky(lit,color,normalize(localNormal),response.x);
      }
      float sun=smoothstep(-.20,.48,dot(n,lookKeyDirection));
      vec3 shade=mix(vec3(.46,.47,.62),vec3(1.12,1.005,.89),sun);
      float range=smoothstep(10.,48.,-world.z)*(1.-smoothstep(4.,10.,abs(world.x)));
      lit=mix(lit,vec3(dot(lit,vec3(.2126,.7152,.0722))),.63*range);
      float bowl=(1.-smoothstep(.43,.56,length(local.xz)))*smoothstep(.95,1.10,local.y)*smoothstep(.24,.7,emission);
      if(landscapeAmount>.5){
        float incidence=dot(n,${moonDirection});
        float moon=smoothstep(-.12,.70,incidence);
        vec3 view=normalize(cameraPosition-world);
        float rim=pow(1.-max(0.,dot(n,view)),2.7)*smoothstep(-.22,.38,incidence);
        float albedo=dot(color,vec3(.2126,.7152,.0722));
        float sky=.53+.47*max(0.,n.y);
        vec3 stone=vec3(.48,.65,1.)*(.006+albedo*(.16*sky+.76*moon));
        stone+=vec3(.110,.168,.296)*rim*(.45+.55*albedo);
        stone+=color*.039;
        int station=int(clamp(floor((8.3-world.z)/8.8+.5),0.,${fires.length/2-1}.))*2;
        float bounce=0.;
        for(int side=0;side<2;side++){
          vec2 hearth=lightsAt[station+side],xz=hearth-world.xz;
          vec3 toFire=vec3(xz.x,1.24-world.y,xz.y);
          float wrap=max(0.,dot(n,normalize(toFire))*.76+.24);
          bounce+=hearthStrength(hearth.y)*wrap*exp(-.23*dot(toFire,toFire));
        }
        bounce*=.95+.05*sin(time*2.7+float(station));
        lit=stone*(1.-.55*range)+bounce*(.36+albedo)*vec3(.37,.170,.062)+bowl*hearthStrength(world.z)*vec3(.48,.27,.089);
      }else{
        lit=shade*lit*mix(1.,.67,range)+bowl*hearthStrength(world.z)*vec3(.37,.20,.066);
      }
      return lit;
    }`);
  const route=props.object.getObjectByName('pillar') as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  route.material.defines.AUTHORED_NIGHT=1;
  const fire=fixtureLight(cards,settings,clock);
  fire.object.material.defines.AUTHORED_NIGHT=1;
  fire.object.material.fragmentShader=fire.object.material.fragmentShader.replace('gl_FragColor=vec4(c,alpha);',`
    if(landscapeAmount>.5)c*=vec3(.91,1.28,1.36);
    alpha*=1.-.95*smoothstep(33.,53.,-world.z);
    gl_FragColor=vec4(c,alpha);`);
  const sunset=horizonView(meta.id,'#163349',haze,.36,1.35,settings,[-.011,.045]);
  return assemble(meta,context,settings,clock,[
    {...sunset,mood(night){sunset.object.visible=!night;}},
    nightSky(moon,2.35,true),
    {...ground,mood(night){ground.object.material.uniforms.haze.value.set(night?nightHaze:haze);}},
    gate(),duneField(),{...props,mood(night){route.material.uniforms.haze.value.set(night?nightHaze:haze);}},fire,
  ],{probe:skyProbe('ruins',true),direction:moon});
}
