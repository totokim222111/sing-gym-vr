import {backgroundGLSL} from '../kit/background';
import * as T from 'three';
import {assemble,finish,motion,pairedRow,seeded} from '../kit';
import {lightPatches,revisedGround,revisedRoute,revisedSky} from '../kit/env4a-surfaces';
import type {LightPatch} from '../kit/env4a-surfaces';
import type {Motion,Placement} from '../kit';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {blendSky,zenithProjection} from '../kit/zenith';
import {skyProbe,useZenithCap} from '../zenithAssets';
import {kelp,pelagicLife} from './fauna';

export const meta={id:'abyss',title:'심해 관측 돔',description:'물결 빛이 스치는 유리 터널 위로 고래가 헤엄칩니다.',thumb:'environments/abyss/thumb.webp'};
const direction=[-.52,.86,-.26] as const;
const settings:EnvironmentSettings={
  lighting:{direction,key:'#dacfb2',sky:'#799ab4',ground:'#39484d',rim:'#b0cede',fog:'#132b3b',
    deck:{material:'hull',pigment:'#3c505e',ring:'#718496'}},
  lights:{direction,ambient:'#52677e',tint:'#bed2dc'},fog:{color:'#132b3b',near:15,far:75},
  floor:(x,z)=>Math.abs(x)<5&&z<19&&z>-101?-.22:undefined,exposure:.93,laneContrast:1,probe:skyProbe('abyss')
};
const ribs:Placement[]=Array.from({length:20},(_,i)=>({
  model:['rib','conduit','service','conduit','rib'][i%5],
  x:0,y:-.22,z:-96+i*6+(i>0&&i<19?.63*Math.sin(i*1.87):0),scale:.987+.014*Math.sin(i*1.26),
}));

const waterSurface=`
  vec3 upperSky(vec3 d){
    vec2 p=d.xz/d.y;
    vec2 q=mat2(.93,.37,-.37,.93)*p;
    float wave=sin(q.y*14.+1.7*sin(q.x*6.+time*.09)+time*.19)
      +.44*sin(q.y*27.-q.x*4.+time*.16);
    float light=exp(-dot(p-vec2(-.22,-.52),p-vec2(-.22,-.52))*2.2);
    float ripples=exp(-abs(wave)*3.)*(.65+.35*cos(q.x*5.-time*.13));
    return vec3(.008,.034,.061)+light*(vec3(.032,.096,.115)+vec3(.15,.115,.060)*ripples);
  }`;
const causticFunctions=`
  float waterCaustic(vec3 p,float time){
    vec2 q=p.xz*1.48+vec2(p.y*.64,p.y*.97);
    float a=sin(q.x*1.9+q.y+time*.49)+.46*cos(q.y*3.3-q.x*.41-time*.55);
    float b=sin(q.y*1.4-q.x*.78-time*.41)+.71*cos(q.x*2.9+q.y*.67+time*.60);
    float f=a*b+.18*sin(q.x*4.5+q.y*3.7-time*.35);
    float filtering=smoothstep(.09,.56,max(fwidth(q.x),fwidth(q.y)));
    return (1.-smoothstep(.023,.26,abs(f)))*(.34+.66*abs(sin(q.x*.16+q.y*.17+time*.23)))*(1.-filtering*.77);
  }`;
function glazing(clock:Motion,painting:T.Texture){
  const p:number[]=[],indices:number[]=[],uv:number[]=[];
  const sections=32;
  for(let bay=0;bay<ribs.length-1;bay++)for(let i=0;i<=sections+2;i++){
    const theta=Math.PI*T.MathUtils.clamp((i-1)/sections,0,1);
    const wall=i===0||i===sections+2, x=5.04*Math.cos(theta),y=wall?-.17:1.26+5.04*Math.sin(theta);
    const n=p.length/3;
    p.push(x,y,ribs[bay].z,x,y,ribs[bay+1].z);uv.push(i/(sections+2),0,i/(sections+2),1);
    if(i<sections+2)indices.push(n,n+1,n+2,n+2,n+1,n+3);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
  const object=new T.Mesh(g,new T.ShaderMaterial({transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false,
    uniforms:{time:clock.time,painting:{value:painting}},
    vertexShader:`varying vec2 q;varying vec3 w;void main(){q=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;varying vec3 w;uniform float time;uniform sampler2D painting;
    ${backgroundGLSL('abyss/panorama')}
    ${useZenithCap()?zenithProjection('abyss')+waterSurface:''}
    void main(){
      vec3 n=normalize(vec3(w.x,max(0.,w.y-1.26),0)),v=normalize(cameraPosition-w);
      float grazing=pow(1.-abs(dot(n,v)),3.4);
      float edge=min(q.y,1.-q.y);
      float seal=.22*exp(-abs(edge-.055)*84.);
      float rift=.019*sin(w.z*.11)+.009*sin(w.z*.48+q.x*11.);
      vec2 ribbons=vec2(q.x-.22-rift,q.x-.70+rift)*vec2(27.,39.);
      float sheet=exp(-ribbons.x*ribbons.x)*.18+exp(-ribbons.y*ribbons.y)*.13;
      float flare=(q.x-.42-rift)*10.;
      float light=.074*exp(-flare*flare);
      vec3 r=reflect(-v,n);
      vec3 reflected=${useZenithCap()?blendSky('r', 'sampleBackground(painting,vec2(.5+atan(r.x,-r.z)/6.2831853,.32+asin(r.y)/1.52),0.).rgb','upperSky(r)'):
        'sampleBackground(painting,vec2(.5+atan(r.x,-r.z)/6.2831853,.32+asin(r.y)/1.52),0.).rgb'};
      float ripple=.68+.18*sin(w.z*.79+time*.4)+.14*sin(w.z*.204+q.x*8.);
      float range=1.-.91*smoothstep(25.,71.,length(cameraPosition-w));
      float sealEdge=exp(-abs(edge-.015)*145.);
      float abrasion=sin(q.x*934.+12.*sin(w.z*3.9)+w.z*.69);
      float scratches=smoothstep(.981,.999,abrasion)*smoothstep(.39,.87,sin(w.z*4.92+q.x*180.));
      scratches*=1.-smoothstep(.25,.88,fwidth(q.x)*934.);
      float mist=pow(max(0.,sin(w.z*1.9+q.x*49.+sin(w.z*.38)*4.)),3.)*(1.-smoothstep(.36,1.79,w.y));
      vec3 c=vec3(.075,.155,.229)+reflected*.67+vec3(.06,.09,.123)*(sheet+grazing);
      c+=vec3(.22,.29,.31)*(sealEdge*.45+scratches*.49);
      gl_FragColor=vec4(c,(.035+.17*grazing+seal+sheet*ripple*.81+light+.16*sealEdge+.105*scratches+.10*mist)*range);${finish}
    }`}));
  object.name='laminated-tunnel-glass';object.renderOrder=2;return {object};
}

function ribGlow(){
  const p:number[]=[],uv:number[]=[],index:number[]=[],steps=36;
  for(let i=0;i<=steps;i++){
    const a=.145+(Math.PI-.29)*i/steps;
    for(const [j,r] of [4.37,4.80].entries()){
      p.push(r*Math.cos(a),1.26+r*Math.sin(a),.25);uv.push(j,i/steps);
    }
    if(i<steps){const n=2*i;index.push(n,n+1,n+2,n+1,n+3,n+2);}
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(index);
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 q;varying float range;void main(){
      q=uv;vec4 world=instanceMatrix*vec4(position,1.);
      range=1.-smoothstep(18.,44.,length(world.xyz-cameraPosition));
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
    fragmentShader:`varying vec2 q;varying float range;void main(){
      float extent=smoothstep(0.,.018,q.y)*smoothstep(0.,.018,1.-q.y);
      float glow=exp(-abs(q.x-.49)*7.4)*smoothstep(0.,.16,q.x)*smoothstep(0.,.16,1.-q.x);
      gl_FragColor=vec4(.14,.27,.43,.45*range*extent*glow);${finish}
    }`,
  });
  const lit=ribs.filter(p=>p.model==='rib'&&p.z>=-53);
  const object=new T.InstancedMesh(geometry,mat,lit.length),pose=new T.Object3D();
  lit.forEach(({z,scale},i)=>{pose.position.z=z;pose.scale.setScalar(scale!);pose.updateMatrix();object.setMatrixAt(i,pose.matrix);});
  object.name='linear-arch-light-cards';object.renderOrder=1;
  return {object};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),places=pairedRow(3,93,6,(d,s)=>[{model:'sill',x:s*4.91,y:-.22,z:-d,yaw:s>0?Math.PI:0}]);
  places.push(...ribs);
  const pools:LightPatch[]=[],cards:LightPatch[]=[];
  for(const {z,model} of ribs){
    for(const s of [-1,1]){
      if(z>0)places.push({model:'sill',x:s*4.91,y:-.22,z:Math.round(z/6)*6-3,yaw:s>0?Math.PI:0});
      if(z>=-54){
        const lit=model==='rib';
        pools.push({x:s*4.20,y:-.203,z:z+.35,width:lit?.92:.72,length:lit?1.54:1.02,strength:lit?.57:.32});
        if(lit)cards.push({x:s*4.40,y:.01,z:z+.22,width:.26,length:.12,strength:.34});
      }
    }
  }
  places.push({model:'pressureDoor',x:0,y:-.22,z:-97,yaw:0,scale:1.62},
    {model:'pressureDoor',x:0,y:-.22,z:18.50,yaw:Math.PI,scale:1.58});
  const random=seeded(52);
  for(const side of [-1,1])for(let i=0;i<11;i++){
    const x=side*(6.3+random()*4.0),z=13.7-i*5.35+random()*3.46;
    places.push({model:['scree','fan','anemones','scree','fan'][i%5],x,y:-1.015,z,yaw:random()*6.28,scale:.64+random()*.80});
  }
  const sky=revisedSky(meta.id,'#183448',clock,`
    float fan=az+.38-.27*elevation+.025*sin(4.*elevation);
    float rays=.32+.23*cos(18.*fan)+.19*cos(37.*fan+.46)+.14*cos(58.*fan);
    float surface=smoothstep(.07,.85,elevation);
    c*=mix(vec3(.38,.59,.74),vec3(.80,.91,.95),surface);
    c+=vec3(.27,.161,.048)*max(0.,rays)*exp(-3.8*fan*fan)*surface;`,.32,1.52,'',waterSurface);
  const deck=revisedGround(meta.id,clock,settings,sky,`
    vec2 panels=p*vec2(.74,.49)+vec2(.51,.24);
    vec2 tile=fract(panels),edge=min(tile,1.-tile);
    float seam=min(edge.x,edge.y),aa=max(.001,fwidth(seam));
    float frame=smoothstep(.006,.016+aa,seam)*(1.-smoothstep(.050,.075+aa,seam));
    float joints=(1.-smoothstep(.004,.012+aa,seam));
    float catchLight=exp(-abs(seam-.023)*115.)*(1.-smoothstep(.003,.04,aa));
    vec2 grating=vec2(p.x*10.4,p.y*6.8);
    vec2 metalEdge=abs(fract(grating)-.5),filterWidth=max(fwidth(grating),vec2(.001));
    vec2 rib=1.-smoothstep(vec2(.08),vec2(.13)+filterWidth,metalEdge);
    float lattice=max(rib.x,.72*rib.y);
    float slots=(1.-frame)*(1.-joints)*smoothstep(.58,.97,abs(p.x));
    lattice=mix(lattice,.45,smoothstep(.13,.75,max(filterWidth.x,filterWidth.y)));
    float wireEdge=exp(-abs(metalEdge.x-.12)*17.)*(1.-smoothstep(.08,.63,filterWidth.x));
    float variation=surfaceHash(floor(panels));
    vec3 graphite=vec3(.035,.057,.077)*(.72+.34*variation+.25*fine.r)+vec3(.007,.016,.023)*grain.a;
    c=graphite*(.60+slots*.07+frame*.76+catchLight*.75);
    c=mix(c,graphite*(.24+lattice*1.47+wireEdge*.52),slots*.87);
    c*=1.-.73*joints;
    float track=abs(abs(p.x)-4.39),along=abs(fract((p.y-.26)/6.+.5)-.5);
    float locator=(1.-smoothstep(.054,.082+fwidth(track),track))*(1.-smoothstep(.067,.081,along));
    c+=vec3(.045,.087,.127)*locator*(1.-smoothstep(32.,64.,distanceXZ));
    float column=abs(fract(p.y/6.+.5)-.5)*6.;
    float foot=exp(-pow((abs(p.x)-4.70)*2.45,2.)-pow(column*1.4,2.));
    c*=1.-.65*foot;
    float shaft=.40+.60*exp(-pow((p.x+.27*p.y-1.6)*.21,2.));
    c+=vec3(.095,.118,.106)*waterCaustic(vWorld,time)*shaft*(1.-.59*foot)*(.25+.75*lattice);
    c*=1.-.56*exp(-p.x*p.x*.075)*smoothstep(14.,78.,-p.y);`,
    {width:9.93,length:115.8,z:-39.15,fade:false},causticFunctions);
  const seabed=revisedGround(meta.id,clock,settings,sky,`
    float sediment=texture2D(surface,rotateTile(p*.064,-.38)+.35).a;
    float bank=smoothstep(.49,.70,sediment)*exp(-pow((abs(p.x)-10.)*.15,2.));
    c=vec3(.017,.031,.044)*(.60+grain.a*.54+fine.g*.41);
    c+=vec3(.054,.056,.042)*bank*(.45+.55*fine.r);`,{y:-1.01});
  const fittings=revisedRoute(meta.id,settings,places,22,`
    c=alloyLight(base*(.66+1.6*detail.rgb),n,v,rough);
    float elevation=smoothstep(-.15,5.6,vWorld.y);
    float face=max(0.,dot(n,normalize(vec3(-.52,.86,-.26))));
    c*=mix(vec3(.39,.53,.69),vec3(.96,1.03,1.04),elevation)*(.75+.49*face);
    c+=base*vec3(.39,.35,.24)*face+vec3(.034,.043,.052)*pow(1.-max(0.,dot(n,v)),3.);
    // Project the same moving ripples at sub-metre scale along the curved ribs.
    float caustic=waterCaustic(vWorld*3.65,waterTime)*(.22+.78*elevation);
    c+=vec3(.015,.021,.025)*caustic*(.42+.58*face)*(1.-smoothstep(12.,38.,length(vWorld-cameraPosition)));
    emissionScale*=.49+.51*(1.-smoothstep(15.,56.,-instanceOrigin.y));
  `,`uniform float waterTime;${causticFunctions}`,{waterTime:clock.time});
  return assemble(meta,context,settings,clock,[sky,deck,seabed,fittings,
    kelp(clock),pelagicLife(clock),glazing(clock,sky.texture),ribGlow(),
    lightPatches('arch-light-on-walkway',pools,'#5c85ac',true),
    lightPatches('low-guide-glow',cards,'#83a8c9',false)]);
}
