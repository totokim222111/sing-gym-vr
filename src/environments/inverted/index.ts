import * as T from 'three';
import { assemble, birds, finish, imageAsset, motion, pairedRow, vertexWorld } from '../kit';
import type { Motion, Placement } from '../kit';
import { nightProps, paintedVault } from '../kit/paintedVault';
import {useZenithCap,skyProbe} from '../zenithAssets';
import {vaultCapGLSL,vaultPlatesGLSL,type vaultCap} from '../kit/zenith';
import {windowFilterGLSL} from '../kit/windowFilter';
import type { EnvironmentContext, EnvironmentSettings } from '../types';

export const meta={id:'inverted',title:'거꾸로 선 도시',description:'구름 바다 위의 현수교에서 거꾸로 매달린 도심과 하늘로 흐르는 폭포를 올려다봅니다.',thumb:'environments/inverted/thumb.webp'};
const direction=[-.78,.29,-.55] as const;
const settings:EnvironmentSettings={lights:{direction,ambient:'#a5b9d0',tint:'#f7eee2'},
  lighting:{direction,key:'#ffe0b9',sky:'#a9c7e1',ground:'#929baa',rim:'#ffdbab',fog:'#c2cedd',
    deck:{material:'hull',pigment:'#626e77',ring:'#a7b3b7'}},
  fog:{color:'#c2cedd',near:31,far:195},exposure:.96,laneContrast:1,probe:'environments/inverted/probe.png',
  floor:(x,z)=>Math.abs(x)<5.35&&z<40&&z>-131?-.22:undefined,
};

type CityCap=ReturnType<typeof vaultCap>|undefined;

function reflectedCity(cap:CityCap,uv:string,bias:string){
  return cap
    ? `landscapeAmount>.5?skySample(night,nightCap,${uv},r,${bias},true).rgb:skySample(day,dayCap,${uv},r,${bias},false).rgb`
    : `landscapeAmount>.5?texture2D(night,${uv},${bias}).rgb:texture2D(day,${uv},${bias}).rgb`;
}

function bridge(clock:Motion,day:T.Texture,night:T.Texture,cap:CityCap){
  const shadow=imageAsset('environments/inverted/deck-light.webp');
  shadow.texture.colorSpace=T.NoColorSpace;
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{time:clock.time,day:{value:day},night:{value:night},shadowMap:{value:shadow.texture},...cap?.uniforms},
    vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld,vNormal;uniform float time;uniform sampler2D shadowMap,day,night;
      ${cap?vaultCapGLSL('inverted'):vaultPlatesGLSL('inverted')}
      float rule(float p,float w){float aa=max(.001,fwidth(p));return 1.-smoothstep(w,w+aa,p);}
      float random(vec2 p){return fract(sin(dot(p,vec2(11.3,72.1)))*4213.2);}
      vec2 skyUV(vec3 r){return vec2(atan(r.x,-r.z)*.15915494+.5,clamp(.371+asin(r.y)/2.88,.005,.995));}
      void main(){
        vec2 p=vWorld.xz;float x=abs(p.x),z=p.y;
        bool dark=landscapeAmount>.5;
        float eyeDistance=length(vWorld-cameraPosition);
        float bay=abs(fract((z-1.)/3.2+.5)-.5)*3.2;
        float expansion=rule(abs(fract((z-1.)/12.8+.5)-.5)*12.8,.052);
        float frame=rule(bay,.067);
        float grain=sin(z*154.+3.8*sin(p.x*91.))*(1.-smoothstep(.006,.032,fwidth(z)));
        float panel=random(vec2(floor(abs(p.x)*.82),floor((z-1.)/3.2)));
        vec3 c=vec3(.115,.144,.177)*(.83+.28*panel+.065*grain);
        float centreJoint=rule(abs(fract((p.x+.6)/1.2+.5)-.5)*1.2,.013)*(1.-smoothstep(2.25,2.32,x));
        c*=1.-.57*max(centreJoint,frame*.48);
        float glass= smoothstep(2.68,2.75,x)*(1.-smoothstep(4.42,4.49,x))*(1.-frame);
        if(glass>.001){
          vec3 v=normalize(vWorld-cameraPosition);
          // Trace through a finite layer below the deck. Keep the painted cloud
          // horizon and its fine structure as the eye moves across a pane.
          vec2 below=p+v.xz*18./max(.13,-v.y);
          vec3 through=normalize(vec3(below.x,-18.,below.y));
          vec2 uv=skyUV(through);
          uv.y=.09+.19*(1.+through.y);
          uv.x+=time*.00036;
          vec3 clouds=dark?nightSample(night,uv,0.).rgb:daySample(day,uv,0.).rgb;
          vec3 r=reflect(v,vec3(0.,1.,0.));
          vec2 sky=skyUV(r);
          vec3 city=${reflectedCity(cap,'sky','0.')};
          float fres=.10+.54*pow(1.-abs(v.y),3.);
          vec3 laminate=mix(clouds*vec3(.44,.78,.89)+vec3(.021,.052,.075),city,fres);
          laminate+=vec3(.16,.22,.24)*smoothstep(.951,.998,dot(r,normalize(vec3(.77,.29,-.55))));
          c=mix(c,laminate,glass);
        }
        float channel=smoothstep(4.46,4.52,x),gasket=rule(abs(x-2.68),.042)+rule(abs(x-4.48),.040);
        float drain=rule(abs(x-4.74),.092)*rule(abs(fract(z*5.2)-.5),.108);
        float bolt=rule(length(vec2(min(abs(x-2.61),abs(x-4.57)),abs(bay-.108))),.028);
        c=mix(c,vec3(.19,.22,.25)*(.86+.15*grain+.24*panel),channel);
        c*=1.-min(.84,.67*expansion+.48*gasket+.79*drain);
        c=mix(c,vec3(.34,.38,.40),bolt*.85);
        float railFoot=exp(-pow((x-5.11)*7.,2.)-pow(abs(fract((z+38.)/2.4+.5)-.5)*12.,2.));
        c*=1.-.58*railFoot;
        if(vNormal.y<.5){
          float flange=max(rule(abs(vWorld.y+.25),.083),rule(abs(vWorld.y+1.05),.077));
          float stiffener=rule(bay,.087);
          float fastener=rule(length(vec2(bay-.16,abs(vWorld.y+.65)-.19)),.048);
          c=mix(vec3(.066,.086,.111),vec3(.18,.223,.264),max(flange,stiffener*.83));
          c+=vec3(.14,.16,.17)*fastener;
        }
        if(dark)c=c*vec3(.19,.30,.43)+vec3(.006,.010,.018);
        else{
          float shade=texture2D(shadowMap,vec2((p.x+5.35)/10.7,(40.-z)/171.)).r;
          c*=mix(vec3(1.13,1.08,.99),vec3(.56,.68,.80),shade);
        }
        float steel=max(rule(min(abs(x-2.70),abs(x-4.46)),.033),
          rule(bay,.035)*step(2.70,x)*(1.-step(4.46,x)));
        c=mix(c,dark?vec3(.11,.17,.23):vec3(.42,.53,.59),steel*step(.5,vNormal.y));
        if(dark)c+=vec3(.039,.064,.085)*exp(-1.6*pow(x-4.97,2.)-1.6*pow(abs(fract((z-.71)/3.2)-.5)*3.2,2.));
        float guide=rule(abs(x-4.990),.024)*rule(abs(fract((z-.71)/3.2)-.5),.128);
        float distanceFade=1.-smoothstep(22.,84.,eyeDistance);
        c+=max(vNormal.y,0.)*guide*distanceFade*vec3(.68,.75,.85)*(dark?.87:.43);
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Group();object.name='skybridge-deck';
  const floor=new T.Mesh(new T.BoxGeometry(10.65,.18,171),material);
  floor.position.set(0,-.31,-45.5);object.add(floor);
  for(const side of [-1,1]){
    const girder=new T.Mesh(new T.BoxGeometry(.35,.86,171),material);
    girder.position.set(side*5.23,-.65,-45.5);object.add(girder);
  }
  return {object,ready:shadow.ready};
}
function glassRails(rails:Placement[],clock:Motion,day:T.Texture,night:T.Texture,cap:CityCap){
  const material=new T.ShaderMaterial({side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
    defines:{AUTHORED_NIGHT:1},uniforms:{pulse:clock.beat,day:{value:day},night:{value:night},...cap?.uniforms},
    vertexShader:`varying vec2 q;varying vec3 world;void main(){q=uv;vec4 w=instanceMatrix*vec4(position,1.);world=w.xyz;gl_Position=projectionMatrix*modelViewMatrix*w;}`,
    fragmentShader:`varying vec2 q;varying vec3 world;uniform float pulse;uniform sampler2D day,night;
      ${cap?vaultCapGLSL('inverted'):vaultPlatesGLSL('inverted')}
      void main(){
        vec3 v=normalize(cameraPosition-world);
        float fresnel=pow(1.-abs(v.x),3.);
        float edge=smoothstep(.948,.985,q.y)+1.-smoothstep(.012,.038,q.y);
        float glint=exp(-abs(q.y-.66-.14*sin(world.z*.13))*13.);
        vec3 r=reflect(-v,vec3(1.,0.,0.));
        vec2 uv=vec2(atan(r.x,-r.z)*.15915494+.5,clamp(.371+asin(r.y)/2.88,.003,.997));
        vec3 c=${reflectedCity(cap,'uv','1.5')};
        gl_FragColor=vec4(c+vec3(.055,.075,.100)*glint+edge*.11,.18+.49*fresnel+.27*edge*pulse);${finish}}`});
  const object=new T.InstancedMesh(new T.PlaneGeometry(4.51,.87).rotateY(Math.PI/2),material,rails.length);
  rails.forEach((p,i)=>object.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y+.64,p.z)));
  object.name='skybridge-laminated-glass';return {object};
}

function upwardFall(clock:Motion){
  const geometry=new T.PlaneGeometry(1,1,8,28);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    defines:{AUTHORED_NIGHT:1},uniforms:{time:clock.time},
    vertexShader:`varying vec2 q;uniform float time;void main(){q=uv;vec3 p=position;
      p.x=p.x*(.7+.3*q.y)+.085*sin(q.y*5.7+time*.13)*(1.-q.y);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec2 q;uniform float time;void main(){
      float streak=.5+.5*sin(q.x*84.+2.*sin(q.y*12.-time*1.3+q.x*18.));
      float spray=.5+.5*sin(q.x*111.+q.y*23.-time*3.6);
      float edge=1.-smoothstep(.24,.51,abs(q.x-.5)+.032*sin(q.y*41.-time*2.));
      float fade=smoothstep(0.,.18,q.y)*(1.-smoothstep(.94,1.,q.y));
      vec3 water=landscapeAmount>.5?mix(vec3(.18,.30,.51),vec3(.54,.68,.89),streak*spray):vec3(.76,.85,.91);
      gl_FragColor=vec4(water,edge*fade*(.19+.33*streak+.24*spray));${finish}}`});
  const object=new T.Mesh(geometry,mat);
  object.position.set(34,14,-55);object.scale.set(3.9,74,1);object.rotation.y=-.35;
  object.name='ascending-waterfall';return {object};
}

export function createEnvironment(context:EnvironmentContext){
  const capped=useZenithCap();
  const clock=motion(),rails=pairedRow(-38,130,4.8,(d,s)=>[{model:'rail',x:s*5.13,y:-.22,z:-d}]);
  const places:Placement[]=[...rails];
  for(const [i,z] of [26,8,-15,-46,-84,-121].entries())for(const s of [-1,1]){
    places.push({model:'pylon',x:s*4.92,y:-.22,z,yaw:s<0?Math.PI:0,scale:[1.03,.83,1.05,1.34,1.55,2.06][i],contact:[.74,.87]});
  }
  places.push({model:'crossbeam',x:0,y:13.40,z:-121},{model:'crossbeam',x:0,y:10.14,z:-84});
  for(const [s,z] of [[1,-9],[-1,-33],[-1,11],[1,-73]])places.push({model:'gantry',x:s*5.1,y:-.22,z,yaw:s<0?Math.PI:0});
  for(const [x,y,z,scale,yaw] of [[-36,89,-48,4.19,.18],[34,102,-55,3.65,-.26],[49,84,19,4.29,-.62],
    [-23,80,33,2.58,.62],[-45,104,-107,3.70,.12],[53,117,-99,3.90,.32]]){
    places.push({model:'tower',x,y,z,scale,yaw});
  }
  const windowGrid=`vec3 localDx=dFdx(local),localDy=dFdy(local);
    vec3 localFace=normalize(cross(localDx,localDy));
    bool side=abs(localFace.x)>.65;
    float along=side?local.z:local.x;
    vec2 bay=vec2(along/.39,local.y/.47);
    vec2 bayDx=vec2(side?localDx.z:localDx.x,localDx.y)/vec2(.39,.47);
    vec2 bayDy=vec2(side?localDy.z:localDy.x,localDy.y)/vec2(.39,.47);
    float fw=max(length(bayDx),length(bayDy));
    // At grazing angles a pixel can span several thin mullions. Widen the
    // filter as their spacing approaches the sampling limit.
    vec2 width=(abs(bayDx)+abs(bayDy))*(1.+1.5*smoothstep(.05,.24,fw));
    vec2 clear=boxBand(bay,max(width,vec2(.02,.037)),vec2(.065,.1235),vec2(.935,.8765));
    float windows=clear.x*clear.y*float(rough>.225&&rough<.25&&abs(n.y)<.24);`;
  const props=nightProps(meta.id,settings,places,windowGrid+`
    if(vWorld.y>25.&&local.y<0.){
      float key=smoothstep(-.45,.82,dot(n,lookKeyDirection));
      float rim=pow(1.-abs(dot(n,v)),2.);
      vec3 metal=mix(vec3(.125,.112,.119),vec3(.79,.54,.281),key);
      if(rough>.46&&rough<.51)metal+=vec3(.22,.14,.061);
      vec3 r=reflect(-v,n);
      float cloud=.5+.5*sin(3.8*r.x+8.*r.y+2.2*r.z+.48*sin(along*1.8));
      vec2 envUV=vec2(.5+atan(r.x,-r.z)*.15915494,.68+.19*r.y);
      vec3 city=${capped?'skySample(cityPlate,dayCap,envUV,r,1.6,false)':'texture2D(cityPlate,envUV,1.6)'}.rgb;
      vec3 glass=mix(vec3(.025,.085,.175),vec3(.12,.30,.47),cloud*.72+rim*.22);
      glass+=city*vec3(.47,.41,.35);
      glass=mix(glass,vec3(.67,.40,.17),.75*pow(key,2.8));
      lit=mix(metal*(.74+.26*clear.y),glass,windows);
      if(abs(n.y)>.6)lit=mix(vec3(.036,.051,.076),metal*.57,smoothstep(-1.,.8,n.y));
    }else if(rough>.88&&rough<.90){
      float joint=abs(fract(local.y*.5+.12)-.5)*2.;
      float tie=length(vec2(abs(fract((along+.22)/.46)-.5)*.46,joint-.115));
      lit=base*(.43+.56*max(0.,dot(n,lookKeyDirection)))*(.94+.06*grain.g)*
        (.70+.3*smoothstep(.1,1.2,local.y))*(.78+.22*smoothstep(.008,.027,joint))*
        (.53+.47*smoothstep(.018,.039,tie));
    }`,`
    float occupancy=fract(sin(dot(floor(bay),vec2(21.71,49.21)))*3421.6);
    vec3 glow=smoothstep(.48,.73,occupancy)*mix(vec3(.28,.38,.54),vec3(.91,.59,.28),smoothstep(.71,.87,occupancy));
    c+=windows*mix(glow,vec3(.242,.190,.158),smoothstep(.36,1.15,fw))*.62;
    c*=1.-response.y*.53*smoothstep(27.,111.,length(vWorld-cameraPosition));`);
  // Retain edge contrast at the hanging crowns and match the value of the distant roots.
  const facade=(props.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>).material;
  facade.fragmentShader=windowFilterGLSL+(capped?vaultCapGLSL('inverted'):vaultPlatesGLSL('inverted'))+'uniform sampler2D cityPlate;'+facade.fragmentShader.replace('if(landscapeAmount>.5){',`
    if(vWorld.y>25.&&local.y<0.)c=mix(lit,vec3(.26,.32,.39),.09+.37*smoothstep(-7.,0.,local.y));
    if(landscapeAmount>.5){`);
  const vault=paintedVault(meta.id,settings,clock,{zenith:true,horizon:.371,verticalSpan:2.88,plateColor:`
    if(landscapeAmount>.5){
      vec3 moon=normalize(vec3(.68,.32,-.64));
      float angle=length(ray-moon);
      float shelf=exp(-32.*pow(ray.y+.105,2.))*(1.-smoothstep(.02,.22,ray.y));
      if(ray.y<.013){
        vec3 cloudDeck=nightSample(nightPlate,uv-vec2(0.,.043),.55).rgb;
        c=mix(c,cloudDeck,.69*smoothstep(-.013,.076,-ray.y)*(1.-smoothstep(.29,.51,-ray.y)));
      }
      c*=1.+.82*smoothstep(.03,.32,ray.y);
      float roadGrid=smoothstep(.70,.92,uv.y)*smoothstep(.013,.24,c.r-c.b);
      c=mix(c,c*vec3(.46,.71,1.20)+vec3(.018,.042,.076),roadGrid*.75);
      c+=shelf*vec3(.018,.032,.059);
      float cloudLuma=dot(c,vec3(.21,.72,.07));
      c+=shelf*vec3(.13,.19,.29)*smoothstep(.028,.14,cloudLuma)*(.22+.78*pow(max(0.,dot(ray,moon)),4.));
      c+=vec3(.66,.73,.85)*(1.-smoothstep(.010,.014,angle))+
        vec3(.065,.094,.15)*exp(-12.*angle)*(1.-smoothstep(.45,.71,ray.y));
    }`});
  const {dayPlate,nightPlate}=vault.object.material.uniforms;
  facade.uniforms.cityPlate=dayPlate;
  Object.assign(facade.uniforms,vault.cap?.uniforms);
  return assemble(meta,context,{...settings,probe:skyProbe('inverted')},clock,[vault,
    bridge(clock,dayPlate.value,nightPlate.value,vault.cap),props,glassRails(rails,clock,dayPlate.value,nightPlate.value,vault.cap),upwardFall(clock),
    birds({distance:106,altitude:19,spread:52,count:21,color:'#606e82'},clock)],
    {probe:skyProbe('inverted',true)});
}
