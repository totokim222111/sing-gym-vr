import {backgroundGLSL} from '../kit/background';
import * as T from 'three';
import {assemble,finish,motion,pairedRow,routeProps,seeded} from '../kit';
import type {Motion,Placement} from '../kit';
import {Architecture} from '../kit/rooftop-architecture';
import {pavement} from '../kit/neogym-scenery';
import {fadeGroundGLSL,horizonView} from '../kit/fadeGround';
import {fixtureLight,lightStations} from '../kit/fixtureLight';
import type {LightCard} from '../kit/fixtureLight';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {billboards,signReflectionGLSL} from './billboards';
import {canopy,canopyReflections} from './canopy';
import type {Billboard} from './billboards';
export const meta={id:'rooftop',title:'네온 옥상',description:'빗물 고인 옥상 너머로 푸른 간판과 야근 중인 사무실의 창빛이 겹치는 밤',thumb:'environments/rooftop/thumb.webp'};
const direction=[-.54,.81,-.31] as const;
const settings:EnvironmentSettings={lighting:{direction,key:'#b1c9df',sky:'#7f99b6',ground:'#394254',rim:'#d4b388',fog:'#26384c',deck:{material:'hull',pigment:'#2e3743',ring:'#788e9a'}},
  lights:{direction,ambient:'#8da7bd',tint:'#cad9dc'},fog:{color:'#26384c',near:32,far:140},exposure:.93,laneContrast:1,probe:'environments/rooftop/probe.png',floor:(x,z)=>Math.abs(x)<9&&z<13&&z>-56?-.17:undefined};
function city(cards:LightCard[],signs:Billboard[]){
  const a=new Architecture(true),rng=seeded(424);
  function sign(spec:Billboard){
    signs.push(spec);
    const {center:[x,y,z],halfWidth:w,halfHeight:h,side,emission:[r,g,b]}=spec;
    if(side)a.panel(x+Math.sign(x)*.13,y,z,.24,h*2+.17,w*2+.19,'#25313a',.055,1);
    else a.panel(x,y,z-.13,w*2+.19,h*2+.17,.24,'#25313a',.055,1);
    cards.push({center:[x,y,z],across:[(1-side)*w*1.13,0,side*w*1.13],up:[0,h*1.18,0],
      color:[r*.36,g*.36,b*.36],shape:2});
  }
  for(const s of [-1,1]){
    a.panel(s*8.8,.12,-20,.29,.65,69,'#4c5964',.065,5);
    a.panel(s*8.8,.47,-20,.37,.085,69.1,'#89919b',.032,5.2);
    for(let z=13;z>=-54;z-=3.5)a.panel(s*8.8,.85,z,.075,.84,.075,'#6d7983',.016,1);
    for(const h of [.84,1.23])a.panel(s*8.8,h,-20,.055,.05,69,'#80929c',.014,1);
    for(let i=0;i<10;i++){
      const x=s*(23+rng()*23),z=24-i*10+rng()*4,w=5+rng()*5,d=6+rng()*6,top=2+rng()*18;
      if(i===4||i===5)continue;
      const setback=i%4===3?2.7:i%4===0?1.55:0;
      const rhythm=3+((i+(s>0?1:0))%3-1)*.34;
      a.panel(x,top-23-setback*.5,z,w,46-setback,d,i%3===0?'#465463':'#2e3e4d',.26,rhythm);
      if(setback){
        a.panel(x-.42,top-setback*.5,z+.48,w*.77,setback,d*.75,'#3b4e5c',.18,rhythm);
        a.panel(x,top-setback+.05,z,w+.13,.24,d+.18,'#536776',.06,1);
        for(const gap of [-.35,-.12,.13,.37])
          a.panel(x+w*.50+.09,top-6.3,z+gap*d,.19,5.63,.15,'#546877',.025,1);
        for(const y of [top-4.15,top-5.83,top-8.12])
          a.panel(x+w*.50+.11,y,z,.24,.10,d*.94,'#56717d',.025,1);
      }
      // Curtain wall mullions and mechanical floor bands break the mass at three scales.
      for(const f of [-.34,.34])a.panel(x-w*.50*s,top-12,z+f*d,.19,24,.22,'#485b68',.045,1);
      for(const k of [2.6,7.9,14.5])a.panel(x,top-k,z,w+.22,.19,d+.22,'#52616b',.045,1);
      a.panel(x,top+.23,z,w*.81,.54,d*.85,'#41505f',.11,1);
      if(i<6){
        const front=x-(w/2+.31)*s;
        a.panel(front,top-6.9,z+d*.11,.53,12.4,d*.38,'#344551',.12,3);
        a.panel(front-.22*s,top-1.58,z-d*.31,.61,3.2,d*.29,'#3d4a53',.055,7);
        for(const offset of [-.32,.04,.40])a.panel(front-.34*s,top-6.0,z+d*.32*offset,.12,8.64,.13,'#536476',.025,1);
        if(i%2===1){
          const cz=z-d*.28,cy=top-2.04,halfWidth=d*.165;
          a.panel(front-.37*s,cy,cz,.24,2.34,halfWidth*2,'#202b36',.09,1);
          cards.push({center:[front-.51*s,cy,cz],across:[0,0,halfWidth*1.28],up:[0,1.47,0],
            color:i===3?[.81,.44,.132]:s>0?[.21,.44,.88]:[.81,.71,.54],shape:i===1?4:3});
        }
        if(i===3){
          sign({center:[front-.79*s,s<0?6.8:7.65,z+d*.12],halfWidth:s<0?2.26:2.55,
            halfHeight:s<0?1.22:.89,side:1,motif:s<0?3:1,
            emission:s<0?[.53,.238,.047]:[.33,.32,.26]});
        }
      }
      a.panel(x,top+1.12,z,w*.48,1.5,d*.48,'#364452',.09,3);
      if(i<6){
        a.panel(x+s*w*.19,top+.92,z+d*.34,w*.27,1.25,d*.21,'#475560',.064,7);
        a.panel(x-s*w*.27,top+1.63,z+.28,.08,2.42,.08,'#727e86',.02,1);
      }
      if(i%3===0){
        a.panel(x,top*.55,z+d/2+.08,w*.44,3.38,.18,'#222e3a',.08,1);
        cards.push({center:[x,top*.55,z+d/2+.187],across:[w*.27,0,0],up:[0,2.05,0],
          color:i%2?[.78,.50,.22]:[.32,.52,.83],shape:4});
      }
    }
  }
  // Four street-facing neighbours with individually stepped rooflines. They
  // share the city draw and the window shader, with one finish per address.
  const neighbours=[
    {x:-16.9,z:-14.9,w:9.6,d:10.2,top:13.5,shoulder:7.2,kind:10,paint:'#46627a',trim:'#6e8ba0',shift:-.8},
    {x:-19.0,z:-25.9,w:9.9,d:8.7,top:21.2,shoulder:13.7,kind:11,paint:'#514b41',trim:'#827663',shift:.4},
    {x:16.6,z:-16.8,w:10.7,d:12.5,top:16.0,shoulder:10.3,kind:12,paint:'#344c62',trim:'#8097a6',shift:1.15},
    {x:21.1,z:-28.4,w:10.8,d:9.0,top:23.1,shoulder:15.8,kind:13,paint:'#444f55',trim:'#697982',shift:-.45},
  ];
  for(const {x,z,w,d,top,shoulder,kind,paint,trim,shift} of neighbours){
    const side=Math.sign(x),inward=x-side*w*.5,front=z+d*.5;
    a.panel(x,shoulder-18,z,w,36,d,paint,.21,kind);
    a.panel(x,shoulder-.24,z,w+.54,.43,d+.52,trim,.085,1);
    a.panel(x+shift,(top+shoulder)*.5,z-.67,w*.67,top-shoulder,d*.76,paint,.15,kind);
    a.panel(x+shift,top-.02,z-.67,w*.70,.32,d*.79,trim,.062,1);
    for(const dz of [-1,1])a.panel(x+shift,top+.36,z-.67+dz*d*.368,w*.69,.53,.23,trim,.04,1);
    for(const dx of [-1,1])a.panel(x+shift+dx*w*.333,top+.36,z-.67,.23,.53,d*.75,trim,.04,1);
    a.panel(x+shift+w*.12,top+.71,z-1.5,w*.33,1.34,d*.27,'#394956',.095,7);
    if(kind===10||kind===13){
      const shaft=kind===10?1:2.4;
      a.panel(x+shift-w*.16,top+shaft*.5,z-.25,.36,shaft,.43,trim,.04,1);
      a.panel(x+shift-w*.16,top+shaft,z-.25,.90,.15,.78,trim,.035,1);
      for(const y of [shoulder-3.17,shoulder-6.81])
        a.panel(x,y,z,w+.24,.18,d+.24,trim,.035,1);
    }else{
      for(const n of [-1,0,1]){
        a.panel(inward-side*.075,shoulder*.52,z+n*d*.30,.21,shoulder+.55,.29,trim,.035,1);
        a.panel(x+n*w*.30,shoulder*.52,front+.065,.29,shoulder+.55,.21,trim,.035,1);
      }
      a.panel(x+shift-.55,top+1.23,z-.96,.13,2.46,.13,trim,.018,1);
    }
    const sideSign=kind===10||kind===12;
    sign({center:sideSign?[inward-side*.26,shoulder-2.12,z+1.0]:[x,shoulder-2.43,front+.23],
      halfWidth:sideSign?1.93:1.65,halfHeight:kind===10?.82:1.07,side:sideSign?1:0,
      motif:kind-10,emission:side<0?[.54,.42,.28]:[.26,.44,.65]});
  }
  // Two stepped office towers frame the final approach; their signs face the roof.
  for(const s of [-1,1]){
    const x=s*(s<0?20.5:24.6),z=s<0?-26.1:-31.4,top=s<0?10.4:14.8;
    if(s<0){
      a.panel(x,top-20.94,z,6.30,38.12,6.6,'#344b5a',.31,3);
      a.panel(x-.14,top-.94,z-.35,5.66,1.88,5.67,'#3f5360',.22,3);
      a.panel(x-.06,top-1.90,z+.03,6.48,.24,6.63,'#536772',.07,1);
      a.panel(x-1.15,top+2.18,z-.68,1.5,1.41,2.9,'#41555e',.12,7);
      a.panel(x+.88,top+2.23,z+.39,.11,2.34,.11,'#677682',.018,1);
      for(const dx of [-2.54,-1.38,-.22,.94,2.10])
        a.panel(x+dx,top-5.97,z+3.349,.114,6.72,.15,'#475d6c',.029,1);
      for(const y of [top-2.80,top-5.61,top-8.31])
        a.panel(x,y,z+3.41,6.11,.14,.25,'#536674',.045,1);
    }else a.panel(x,top-20,z,6.3,40,6.6,'#344b5a',.37,3);
    a.panel(x,top+.49,z,5.42,.97,5.77,'#3c5666',.20,1);
    a.panel(x,top+1.53,z,3.86,1.12,4.04,'#405561',.18,3);
    const signX=x+s*.77,signY=top-2.96,signZ=z+3.55;
    a.panel(signX,signY,z+3.40,4.26,2.94,.27,'#202a38',.14,1);
    cards.push({center:[signX,signY,signZ],across:[2.76,0,0],up:[0,2.22,0],
      color:s>0?[.94,.41,.10]:[.30,.53,.90],shape:s>0?3:4});
    a.panel(x-s*2.38,top-8.92,z+3.43,.14,13.3,.13,'#526276',.034,1);
    a.panel(x+s*.31,top-8.6,z+3.49,5.03,.25,.24,'#4c6173',.042,1);
    sign({center:[x+(s<0?-.18:1.36),s<0?4.48:6.12,z+3.67],
      halfWidth:s<0?1.02:1.93,halfHeight:s<0?1.40:.94,side:0,motif:s<0?0:2,
      emission:s<0?[.49,.215,.040]:[.15,.32,.54]});
  }
  // Backlit mechanical floors and a pair of setbacks hide the panorama wrap behind the roof.
  for(const [x,z,w,top] of [[-4.6,42,10.9,14.3],[3.57,50,8.4,21.2],[9.8,46,6.2,10.1]]){
    a.panel(x,top-23,z,w,46,7.9,'#2c3a4b',.34,3);
    a.panel(x+.48,top+.52,z,w*.81,1.03,6.1,'#3e4d5a',.21,1);
    a.panel(x+w*.19,top+1.36,z,2.21,1.67,3.41,'#3b4c5c',.13,7);
    for(const y of [top-1.81,top-7.85,top-13.6])
      a.panel(x,y,z,w+.31,.19,8.11,'#45576a',.058,1);
  }
  a.panel(2.0,10.6,45.86,4.9,2.49,.36,'#263241',.14,1);
  cards.push({center:[2.0,10.6,45.67],across:[3.06,0,0],up:[0,1.74,0],color:[.73,.64,.52],shape:4});
  a.panel(0,.14,-54.5,17.65,.58,.30,'#56636b',.05);
  a.panel(0,.29,14.3,17.65,.88,.30,'#56636b',.05);
  // Sealed service entry, cable runs and ribbed skylight on the side strips.
  a.panel(6.79,1.15,4.10,3.31,2.66,3.12,'#364651',.10,5);
  a.panel(6.79,2.52,4.10,3.46,.13,3.23,'#4e6572',.035,1);
  a.panel(6.33,.97,2.49,1.19,2.20,.20,'#242c3b',.06,1);
  a.panel(6.33,.96,2.37,.96,2.02,.075,'#485561',.043,5);
  a.panel(6.66,.96,2.304,.15,.04,.066,'#a2a49b',.013,1);
  a.panel(6.33,2.05,2.30,.74,.12,.10,'#c0a781',.019,2);
  cards.push({center:[6.33,2.05,2.23],across:[.49,0,0],up:[0,.23,0],color:[.58,.42,.25],shape:2});
  a.panel(-6.22,.04,-16.1,2.72,.40,3.50,'#455664',.10,1);
  for(const dz of [-1.09,0,1.09])a.panel(-6.22,.29,-16.1+dz,2.36,.14,1.04,'#405b72',.06,6);
  for(const [x,z,len] of [[-7.55,-5.1,10.9],[7.96,-20.1,14.5],[-7.78,-31.5,8.4]]){
    a.panel(x,-.012,z,.41,.13,len,'#555f68',.026,7);
    for(const off of [-.19,.19])a.panel(x+off,.068,z,.047,.09,len,'#82919d',.016,1);
    for(let offset=-len*.45;offset<len*.45;offset+=1.4)
      a.panel(x,-.105,z+offset,.62,.125,.14,'#37424d',.022);
  }
  return a.build(settings,`
  bool side=abs(n.x)>.65;
  vec2 wall=vec2(side?vWorld.z:vWorld.x,vWorld.y);
  vec3 worldDx=dFdx(vWorld),worldDy=dFdy(vWorld);
  vec2 wallDx=vec2(side?worldDx.z:worldDx.x,worldDx.y);
  vec2 wallDy=vec2(side?worldDy.z:worldDy.x,worldDy.y);
  vec2 wallWidth=abs(wallDx)+abs(wallDy);
  // Only the city lies beyond the parapet. Keep the roof fixtures on their own finish.
  if(abs(vWorld.x)>10.){
    float rivulet=softNoise(wall*vec2(3.8,.16));
    float grazing=pow(1.-abs(dot(v,n)),3.);
    c=c*.52+vec3(.013,.025,.041)*smoothstep(.53,.85,rivulet)*(.14+.86*grazing);
  }
  if(kind>9.5&&abs(n.y)<.3){
    float style=kind-10.;
    vec2 pitch=vec2(.87+style*.11,1.36+style*.11);
    vec2 cell=wall/pitch+vec2(kind*.61,kind*.47);
    vec2 width=wallWidth/pitch;
    float fw=max(length(wallDx/pitch),length(wallDy/pitch));
    float floorId=floor(cell.y);
    vec2 f=fract(cell);
    vec2 jamb=boxBand(cell,max(width,vec2(.014)),vec2(.09,.16),vec2(.91,.84));
    float recess=jamb.x*jamb.y;
    float pane=(jamb.x-boxLine(cell.x,width.x,.51,.025+style*.007))*jamb.y;
    float suite=hash21(vec2(floor((cell.x+style*.4)/(2.+mod(style,2.))),floorId+kind*5.));
    float vacancy=hash21(floor(cell)+kind*7.);
    float floorLight=hash21(vec2(floorId,kind));
    float on=smoothstep(.45,.65,.64*suite+.13*vacancy+.23*floorLight);
    float shade=boxBand(cell,width,vec2(.0,.46+.22*vacancy),vec2(1.)).y*step(.67,suite);
    vec3 warm=vec3(.62,.41,.20),white=vec3(.43,.57,.65),blue=vec3(.18,.32,.53);
    vec3 lamp=mix(mix(white,blue,step(.69,suite)),warm,step(vacancy,.20+.15*mod(style,2.)));
    // Preserve the hashed lamps while individual panes resolve. Their average
    // contributes once several windows can fall inside the same pixel.
    vec3 glow=lamp*on*(1.-.87*shade)*(.51+.24*f.y);
    glow=mix(glow,vec3(.125,.130,.128),smoothstep(.36,1.15,fw));
    c=mix(c,c*.24+vec3(.008,.017,.037)+glow,clamp(pane,0.,1.));
    c+=vec3(.031,.046,.058)*recess*boxLine(cell.y,width.y,.19,.021);
    c*=1.-.29*boxLine(cell.y,width.y,0.,.045);
  }else if(kind>2.5&&kind<3.5&&abs(n.y)<.3){
    float broad=step(3.16,kind),narrow=1.-step(2.84,kind);
    vec2 pitch=vec2(.50+.27*broad-.14*narrow,.88+.30*broad+.20*narrow);
    vec2 width=wallWidth/pitch;
    float fw=max(length(wallDx/pitch),length(wallDy/pitch));
    vec2 cell=wall/pitch;
    float story=floor(cell.y);
    cell.x+=narrow*.23*mod(story,2.);
    vec2 f=fract(cell);
    vec2 inset=boxBand(cell,max(width,vec2(.034,.05)),vec2(.084,.205),vec2(.922,.885));
    vec2 glass=boxBand(cell,max(width,vec2(.05,.045)),vec2(.155,.30),vec2(.835,.815));
    float recess=inset.x*inset.y,glazing=glass.x*glass.y;
    float h=hash21(floor(cell)+floor(vWorld.xz*.012));float sector=hash21(floor(cell/vec2(3.,2.)));
    vec3 lamp=mix(vec3(.074,.127,.22),vec3(.48,.29,.128),h);
    float blinds=1.-.39*boxLine(cell.y*11.,width.y*11.,.5,.22)*step(.55,h);
    float sill=boxLine(cell.y,width.y,.20,.023);
    c*=1.-.66*recess;
    float occupied=smoothstep(.43,.83,h*.59+sector*.41)*(1.-.87*step(.82,fract(story*.226+broad*.43)));
    vec3 glow=lamp*occupied*(.37+.40*f.y)*blinds;
    glow=mix(glow,vec3(.080,.064,.064),smoothstep(.36,1.15,fw));
    c=mix(c,c*.42+vec3(.008,.018,.034)+glow,glazing);
    c+=vec3(.024,.038,.052)*sill*recess;
    c*=1.-.24*boxLine(cell.y,width.y,0.,.055);
    }else if(kind>4.5&&kind<5.5){
    float panels=max(boxLine(wall.x/1.2,wallWidth.x/1.2,0.,.011),boxLine(wall.y/1.4,wallWidth.y/1.4,0.,.012));
    float rain=softNoise(wall*vec2(8.9,.67));
    float spores=mix(softNoise(wall*91.),.5,smoothstep(.4,1.5,max(length(wallDx),length(wallDy))*91.));
    c*=.91+.09*rain+.07*spores-.41*panels;
    }else if(kind>5.5&&kind<6.5){
      c+=vec3(.051,.077,.104)*(.35+.65*pow(1.-abs(dot(v,n)),3.));
    }else if(kind>6.5&&abs(n.y)<.3){
      float bars=boxLine(vWorld.y*12.,wallWidth.y*12.,.5,.24);
      c*=1.-.63*bars;
    }`);
}
function weather(clock:Motion){
  const geometry=new T.PlaneGeometry(.014,.49),count=156,rng=seeded(87);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,uniforms:{time:clock.time},
    vertexShader:`uniform float time;varying float fade;void main(){vec3 p=instanceMatrix[3].xyz;
    float y=mod(p.y-time*5.3,12.);p.x+=y*.12;p.y=y; p.xy+=position.xy+vec2(position.y*.12,0);
    fade=smoothstep(0.,.5,y)*(1.-smoothstep(11.,12.,y));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying float fade;void main(){gl_FragColor=vec4(.32,.43,.51,fade*.23);${finish}}`});
  const rain=new T.InstancedMesh(geometry,mat,count),m=new T.Matrix4();
  for(let i=0;i<count;i++){m.makeTranslation((i%2?1:-1)*(4.6+rng()*13),rng()*12,14-rng()*59);rain.setMatrixAt(i,m);}
  rain.frustumCulled=false;rain.name='rain-outside-roof-lane';
  const aircraft=new T.Mesh(new T.BoxGeometry(.76,.12,.22),new T.MeshBasicMaterial({color:'#b3a285'}));
  const group=new T.Group();group.add(rain,aircraft);
  return {object:group,update(t:number){aircraft.position.set(66+7*Math.sin(t*.031),25+Math.sin(t*.06),-43+9*Math.cos(t*.031));}};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),sky=horizonView(meta.id,'#112339','#26384c',.46,1.48,settings,[-.120,.015]);
  const places=pairedRow(-9,50,5.1,(d,s,i)=>[{model:i%3===2?'beacon':'bollard',
    x:s*((i%3===2?4.3:3.65)+(d>-5&&d<8?1.48:0)),y:-.17,
    z:-d+(i%2===1?s*.32:0),yaw:i%3===2?Math.PI+.11*s:0,contact:[.43,.43]}]);
  const gear:Placement[]=[{model:'tank',x:-7.05,z:-10.5},{model:'tank',x:6.5,z:10,yaw:.9,scale:.88},
    {model:'mast',x:6.9,z:-18},{model:'mast',x:-6.9,z:8,scale:.88},
    {model:'vent',x:-7.46,z:-1.3,yaw:.30},{model:'vent',x:7.01,z:-12.8,yaw:1.4,scale:1.24},
    ...[-31,-7,-2.9].map((z,i)=>({model:'hvac',x:i%2?-7.12:6.76,z,yaw:.32+i*.68,scale:1-i*.085}))].map(p=>({...p,y:-.17,contact:[1.3,1.3]}));
  const cards:LightCard[]=[],signs:Billboard[]=[],buildings=city(cards,signs),neon=billboards(signs,settings);
  const arches=canopy(settings,clock,cards);
  for(const p of places){
    const high=p.model==='beacon';
    for(const angle of [0,Math.PI/2])
      cards.push({center:[p.x+(angle?-.136*Math.sign(p.x):0),high?2.69:.648,p.z+(angle?0:.128)],
        across:[Math.cos(angle)*.30,0,Math.sin(angle)*.30],up:[0,high?.40:.30,0],
        color:high?[.90,.51,.20]:[.46,.62,.87],shape:2});
  }
  const ground=pavement(settings,clock,17.85,69,-20,fadeGroundGLSL+canopyReflections+signReflectionGLSL(signs.length)+`uniform sampler2D land; ${backgroundGLSL('rooftop/distance')}uniform vec2 lightsAt[${places.length}];
  vec3 surface(vec2 p){
    vec2 cell=p/vec2(1.65,2.7);cell.y+=.50*mod(floor(cell.x+.5),2.);
    vec2 j=joint(cell);float edge=max(stripe(j.x,.0045),stripe(j.y,.0035));float n=softNoise(p*1.15);
    float trough=softNoise(p*vec2(.83,.48)+vec2(.7,-.2));
    float wet=.30*n+.55*trough+.22*softNoise(p*vec2(2.8,.55));
    float puddle=smoothstep(.42,.73,wet);
    vec3 v=normalize(vec3(p.x,-.17-cameraPosition.y,p.y)-vec3(cameraPosition.x,0,cameraPosition.z));
    float wave=p.y*27.+p.x*14.+7.*softNoise(p*1.2)+time*1.32;
    float micro=sin(wave)*(1.-smoothstep(.66,3.,fwidth(wave)));
    vec3 r=reflect(v,normalize(vec3(.009*micro*puddle+.012*(n-.5),1.,.035*(trough-.5))));
    vec2 uv=vec2(atan(r.x,-r.z)/6.28318+.5,.46+asin(r.y)/1.48);
    vec3 reflection=sampleBackground(land,uv+vec2(.0035*sin(p.y*21.+p.x*6.),0.)*(1.-puddle),0.).rgb;
    vec3 spill=vec3(0.);
    float localZ=(9.-p.y)/5.1;
    float iceZ=(9.-(p.y+(p.y-cameraPosition.z)*.46))/5.1;
    float highZ=(9.-(p.y+(p.y-cameraPosition.z)*1.65))/5.1;
    for(int side=0;side<2;side++){
      int local=int(clamp(floor(localZ+.5),0.,${places.length/2-1}.));
      vec2 delta=p-lightsAt[2*local+side];
      float high=1.-step(.1,abs(mod(float(local),3.)-2.));
      float glow=exp(-dot(delta*vec2(1.0,.71),delta*vec2(1.0,.71))*1.13);
      spill+=mix(vec3(.072,.158,.245),vec3(.23,.105,.034),high)*glow*.36;
      int ice=int(clamp(floor(iceZ+.5),0.,${places.length/2-1}.));
      int bronze=int(clamp(floor((highZ-2.)/3.+.5)*3.+2.,2.,${places.length/2-2}.));
      vec2 blue=p+(p-cameraPosition.xz)*.46-lightsAt[ice*2+side];
      vec2 gold=p+(p-cameraPosition.xz)*1.65-lightsAt[bronze*2+side];
      blue*=vec2(3.7,.50);gold*=vec2(3.8,.48);
      float pale=exp(-dot(blue,blue))*step(.1,abs(mod(float(ice),3.)-2.));
      spill+=(vec3(.072,.158,.245)*pale+vec3(.23,.105,.034)*exp(-dot(gold,gold)))*(.10+.43*puddle);
    }
    float expansion=stripe(joint(p.yy/6.5).x,.0022)*(1.-smoothstep(6.3,8.4,abs(p.x)));
    float outside=smoothstep(2.4,4.8,abs(p.x));
    float stain=outside*smoothstep(.57,.79,wet);
    vec3 c=vec3(.011,.027,.053)*(.91+.17*n-.14*stain);
    float grazing=pow(1.-abs(v.y),1.6);
    vec3 bounce=reflection*(.22+.67*puddle)*grazing
      +spill+signReflection(vec3(p.x,-.17,p.y),r,puddle);
    float reflectedLight=dot(bounce,vec3(.2126,.7152,.0722));
    float film=.85+.15*softNoise(p*vec2(5.2,.35));
    c+=mix(vec3(.33,.82,1.56)*reflectedLight,bounce,.30)*film*1.23;
    c+=arcReflection(p,r,puddle,.26*micro+2.3*trough+.65*n-1.475)*film;
    c*=1.-max(edge*.38,expansion*.25);
    float drainSide=sign(p.x);
    vec2 drain=vec2(abs(p.x)-7.67,fract((p.y+drainSide*2.6)/7.6+.5)*7.6-3.8);
    float trench=(1.-smoothstep(.20,.25,abs(drain.x)))*(1.-smoothstep(.39,.43,abs(drain.y)));
    float grate=stripe(joint(vec2(drain.y*16.)).x,.16)*(1.-smoothstep(.156,.194,abs(drain.x)));
    c=mix(c,vec3(.010,.015,.019)+vec3(.038,.041,.047)*grate,trench*.96);
    float bulkheadAO=exp(-1.2*dot((p-vec2(6.79,3.7))*vec2(.58,.63),(p-vec2(6.79,3.7))*vec2(.58,.63)));
    float lightPool=exp(-dot((p-vec2(6.33,1.73))*vec2(1.05,.66),(p-vec2(6.33,1.73))*vec2(1.05,.66)));
    c=c*(1.-.51*bulkheadAO)+vec3(.033,.056,.089)*lightPool;
    c*=.93+.15*softNoise(p*89.)*(1.-smoothstep(.4,2.,length(fwidth(p))*89.));
    return meetHorizon(c,p,43.,67.);
  }`,{land:{value:sky.texture},...lightStations(places),...neon.uniforms});
  const props=routeProps(meta.id,settings,places.concat(gear),23,undefined,{metal:true});
  const mesh=props.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  mesh.material.fragmentShader=mesh.material.fragmentShader.replace('gl_FragColor=vec4',`
    if(rough>.79&&rough<.83&&local.y>2.2){
      float a=atan(local.z,local.x);
      float plank=a*3.81972;
      float groove=smoothstep(.39,.49,abs(fract(plank+.5)-.5));
      float rain=sin(a*43.+sin(a*81.)*2.+local.y*.27)*.5+.5;
      float streak=smoothstep(.61,.97,rain)*(1.-smoothstep(.01,.30,mod(4.20-local.y,.62)));
      lit*=.78+.26*fract(sin(floor(plank+.5)*57.1)*4173.)-.33*groove;
      lit=mix(lit,vec3(.116,.055,.025),streak*.29);
      float wetShine=pow(max(0.,dot(normalDetail,normalize(v+lookKeyDirection))),38.);
      lit+=lookSky*(wetShine*.19+pow(1.-abs(dot(v,n)),4.)*.069);
    }
    gl_FragColor=vec4`);
  return assemble(meta,context,settings,clock,[sky,ground,buildings,arches,neon,fixtureLight(cards,settings,clock),weather(clock),props]);
}
