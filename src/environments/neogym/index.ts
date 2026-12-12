import {assemble,motion,pairedRow,routeProps} from '../kit';
import {Architecture} from '../kit/rooftop-architecture';
import {distanceView,pavement,pavingGLSL} from '../kit/neogym-scenery';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {gateLighting} from './gates';
import {equipmentLighting,pendants} from './pendants';
import {nightPalette} from '../../render/mood';
export const meta={id:'neogym',title:'미래 체육관',description:'해안 도시의 낮빛이 높은 창을 지나 고무 레인 위로 길게 드는 훈련 홀',thumb:'environments/neogym/thumb.webp'};
const direction=[-.91,.205,.26] as const, bay=6;
const hallEnd=-75;
const nightHaze=nightPalette(meta.id).fog;
const gates=Array.from({length:11},(_,i)=>10.23-i*bay);
const settings:EnvironmentSettings={lighting:{direction,key:'#fff1db',sky:'#afc4d7',ground:'#78797e',rim:'#eed8b7',fog:'#7799aa',deck:{material:'hull',pigment:'#303b43',ring:'#8e9697'}},
  lights:{direction,ambient:'#b5c8d7',tint:'#fff1de'},fog:{color:'#7799aa',near:59,far:150},laneContrast:.90,exposure:.98,probe:'environments/neogym/probe.png',floor:()=>-.17};

const windowProjection=`
  float windowLight(vec3 world){
    float crossing=(world.x+9.70)/${Math.abs(direction[0])};
    vec2 window=world.yz+crossing*vec2(${direction[1]},${direction[2]});
    float panel=abs(fract((window.y-10.23)/6.+.5)-.5)*6.;
    float glass=smoothstep(1.48,1.72,window.x)*(1.-smoothstep(5.91,6.22,window.x));
    float high=smoothstep(2.72,3.01,window.x);
    float mullion=smoothstep(.12,.30,panel)*(1.-.82*exp(-pow((window.x-4.98)*9.,2.)));
    return glass*mullion*mix(.65,1.,high)*(1.-.54*smoothstep(36.,68.,-window.y));
  }
  float windowFloorSpill(vec2 p){
    // The lower panes admit a steeper wash of sky from the same azimuth.
    float crossing=(p.x+9.70)/${Math.abs(direction[0])};
    float paneY=-.17+.56*crossing;
    float paneZ=p.y+${direction[2]}*crossing;
    float bay=abs(fract((paneZ-10.23)/6.+.5)-.5)*6.;
    float glass=smoothstep(1.44,1.68,paneY)*(1.-smoothstep(3.05,3.38,paneY));
    float frames=smoothstep(.14,.33,bay)*smoothstep(.055,.13,abs(bay-1.49));
    return glass*frames*(1.-smoothstep(25.,49.,-p.y));
  }`;
function cityView(){
  const part=distanceView(meta.id,'#7cafcf','#7799aa',.095,1.42),m=part.object.material;
  m.defines.AUTHORED_NIGHT=1;
  m.fragmentShader=pavingGLSL+m.fragmentShader.replace('gl_FragColor=vec4(c,1.);',`
    if(landscapeAmount>.5){
      float painted=dot(c,vec3(.2126,.7152,.0722));
      float water=1.-smoothstep(.10,.148,v);
      float shore=softNoise(vec2(uv.x*62.,2.6));
      float skyline=smoothstep(.100,.146,v)*(1.-smoothstep(.16,.235+shore*.055,v));
      float hill=smoothstep(.14,.24,v)*(1.-smoothstep(.245,.32,v));
      vec3 sky=vec3(.003,.007,.019)+vec3(.013,.022,.040)*exp(-pow((v-.22)*4.1,2.));
      c=sky*(.78+.32*painted)*(1.-.43*hill);
      c=mix(c,vec3(.007,.014,.029)*(.54+.71*painted),water);
      c=mix(c,vec3(.008,.014,.026)+painted*vec3(.019,.025,.040),skyline*.85);
      vec2 blocks=uv*vec2(1550.,450.);
      vec2 cell=floor(blocks),j=abs(fract(blocks)-.5);
      float seed=hash21(cell);
      float facade=hash21(vec2(cell.x,4.4));
      float pixel=max(length(fwidth(blocks)),.001);
      float lit=1.-smoothstep(.14,.39,j.y);
      lit*=1.-smoothstep(.18,.46,j.x);
      lit*=step(.54,seed)*smoothstep(.21,.56,painted)*mix(.23,1.,facade);
      vec3 lamp=mix(vec3(.60,.39,.164),vec3(.29,.43,.64),step(.65,facade));
      c+=lamp*lit*skyline/(1.+.50*pixel);
      float quay=exp(-pow((v-.122-shore*.009)*115.,2.));
      c+=vec3(.11,.076,.043)*quay*(.19+.81*softNoise(vec2(uv.x*392.,6.)));
      c+=vec3(.026,.020,.012)*water*exp(max(-.13,v-.126)*36.)*softNoise(vec2(uv.x*433.,v*70.));
    }
    gl_FragColor=vec4(c,1.);`);
  return part;
}

function hall(){
  const a=new Architecture(true);
  const wall=9.8;
  for(let i=0;i<11;i++){
    const z=13-i*bay;
    a.panel(0,6.54,z,20.2,.35,5.94,'#aeb5b8',.065,3);
    for(const s of [-1,1]){
      a.panel(s*5.83,5.89,z,.33,.46,5.95,'#344049',.07,1);
      a.panel(s*5.83,5.65,z,.15,.045,5.68,'#acb7b9',.018,2);
      a.panel(s*wall,.46,z,.32,1.22,5.95,'#333f47',.06,4);
      a.panel(s*wall,1.09,z,.44,.075,5.96,'#92a0a2',.03,1);
      a.panel(s*wall,3.64,z-2.87,.38,5.81,.19,'#434f58',.055,1);
      a.panel(s*wall,4.98,z,.19,.1,5.90,'#515c65',.025,1);
      a.panel(s*7.77,2.12,z-2.77,.25,4.58,.32,'#4c5a60',.055,1);
      a.panel(s*7.72,4.5,z-2.77,.46,.33,.42,'#535f64',.055);
      a.panel(s*3.02,5.99,z,.94,.065,5.13,'#434d55',.024,7);
    }
    a.panel(0,4.63,gates[i],15.76,.22,.34,'#26323b',.07,1);
    a.panel(0,4.505,gates[i],11.22,.035,.18,'#8a9daa',.008,2);
    a.panel(wall,3.70,z,.21,5.13,5.91,'#e3e0d6',.04,3);
    a.panel(9.62,1.26,z,.18,2.72,5.35,'#263036',.07,4);
    if(i%3===1){
      a.panel(9.49,1.24,z,.13,2.45,5.02,'#8b6348',.053,6);
      a.panel(9.393,1.16,z-.48,.12,.52,2.18,'#393c3e',.033,7);
      a.panel(9.39,.18,z,.12,.12,4.87,'#3f494f',.022,1);
    }else{
      for(const dz of [-1.28,1.28]){
        a.panel(9.50,1.28,z+dz,.12,2.50,2.49,i%3===0?'#cbc7bd':'#414c54',.055,5);
        a.panel(9.421,1.24,z+dz+.95,.027,.40,.085,'#52606a',.012,1);
      }
    }
    a.panel(9.55,4.86,z,.24,1.77,4.83,'#253740',.06,8);
    a.panel(9.41,4.15,z,.045,.055,4.53,'#887055',.015,1);
    a.panel(0,6.27,z,4.30,.14,5.43,'#414b53',.06,10);
    for(const x of [-1.86,1.86])a.panel(x,6.17,z,.082,.046,5.08,'#bcc4c6',.017,2);
    a.panel(-9.56,1.31,z,.18,.23,5.96,'#586872',.04,1);
    a.panel(8.6,3.04,z,2.5,.25,5.96,'#4b5861',.06);
    a.panel(7.41,3.09,z,.12,.27,5.93,'#936a4d',.028,6);
    for(const h of [3.56,4.06])a.panel(7.48,h,z,.057,.057,5.96,'#a6a8a6',.017,1);
    a.panel(7.51,3.57,z-2.53,.056,.99,.056,'#647276',.014,1);
    a.panel(-5.75,4.4,z,.29,.28,6,'#899496',.045,1);
  }
  // Continue the shell past the last lit gate to the distant end wall.
  const lastBayEdge=13-10*bay-bay/2;
  const extension=lastBayEdge-hallEnd;
  const center=(lastBayEdge+hallEnd)*.5;
  a.panel(0,6.54,center,20.2,.35,extension,'#68757b',.065,3);
  a.panel(wall,3.25,center,.32,6.8,extension,'#333f47',.06,4);
  a.panel(-wall,.75,center,.32,1.79,extension,'#333f47',.06,4);
  a.panel(-wall,5.55,center,.32,2.12,extension,'#333f47',.06,4);
  for(let z=lastBayEdge;z>hallEnd;z-=bay){
    a.panel(-wall,3.07,z,.32,3.03,.23,'#434f58',.04,1);
    a.panel(-wall,3.08,z-2.9,.19,2.92,.10,'#515c65',.02,1);
  }
  for(const [z,shade] of [[hallEnd,'#141d24'],[16,'#9ba2a3']] as const){
    a.panel(0,3.25,z,20,7,.46,shade,.12,4);
    for(const s of [-1,1])a.panel(s*6.95,2.6,z+(z<0?.3:-.3),2.39,5.32,.23,z<0?'#212a30':'#52616a',.15,7);
    if(z>0){
      a.panel(0,1.74,z-.30,5.24,3.85,.22,'#4f636a',.13,1);
      for(const s of [-1,1]){
        a.panel(s*1.18,1.67,z-.43,2.29,3.52,.081,'#788b8d',.075,5);
        a.panel(s*1.18,2.09,z-.49,1.79,1.34,.045,'#42565d',.14,1);
        a.panel(s*1.18,3.67,z-.47,1.67,.047,.05,'#d1c2a0',.016,2);
      }
    }
  }
  // Reception, lockers and a refill station frame the rear access doors.
  a.panel(-6.43,.53,13.45,3.32,1.36,.91,'#735740',.07,6);
  a.panel(-6.43,1.22,13.44,3.48,.12,1.04,'#555f66',.034,1);
  a.panel(-6.98,1.43,13.53,.49,.36,.13,'#3d4955',.027,8);
  a.panel(-6.13,2.54,15.59,2.39,.62,.09,'#263341',.048,9);
  for(let i=0;i<5;i++){
    const x=4.8+i*.55;
    a.panel(x,.96,15.29,.535,2.23,.76,i===3?'#69747a':'#697886',.041,5);
    a.panel(x+.14,1.15,14.885,.058,.22,.062,'#a9b0b6',.014,1);
    for(const y of [1.63,1.70,1.77])a.panel(x-.05,y,14.882,.27,.018,.034,'#4c5963',.008);
  }
  a.panel(8.63,.42,14.64,.89,1.16,.70,'#5e6c78',.083,1);
  a.panel(8.63,1.02,14.59,.91,.081,.80,'#9faab0',.04,1);
  a.panel(8.84,1.13,14.77,.11,.18,.095,'#8e9fa9',.031,1);
  a.panel(8.76,1.77,15.51,1.36,.62,.26,'#46505c',.032,1);
  for(let i=0;i<4;i++)a.panel(8.31+i*.29,1.58+.04*Math.sin(i*2),15.31,.21,.49,.13,i===2?'#afa99b':'#c7bfae',.033,6);
  const hall=a.build(settings,`if(kind>2.5&&kind<3.5){
    c*=1.-.12*stripe(joint(vec2(vWorld.x*.52+vWorld.y*.66)).x,.013);
  }else if(kind>3.5&&kind<4.5){
    float jointWidth=stripe(joint(vec2(vWorld.x*.56+vWorld.z*.72)).x,.008);
    float pores=softNoise(vWorld.xy*163.+vWorld.zx*58.);
    c*=.74+.35*pores-.25*jointWidth;
    if(vWorld.z<-48.)c*=.48;
  }else if(kind>4.5&&kind<5.5){
    c*=mix(.65,1.,smoothstep(.10,1.82,vWorld.y));
    c+=vec3(.036,.048,.055)*pow(1.-abs(dot(v,n)),4.);
  }else if(kind>5.5&&kind<6.5){
    float fibers=softNoise(vec2(vWorld.z*1.4+vWorld.x*.9,vWorld.y*68.));
    c*=.71+.40*fibers+.09*softNoise(vWorld.zy*6.);
    c*=1.-.55*stripe(joint(vec2(vWorld.y*3.3)).x,.037);
  }else if(kind>6.5&&kind<7.5){
    float louvres=stripe(joint(vec2((vWorld.y+vWorld.x*.44)*18.)).x,.24);
    c*=1.-.69*louvres;c+=vec3(.027,.032,.034)*louvres*max(.2,n.y);
  }else if(kind>7.5&&kind<8.5){
    c+=vec3(.12,.20,.28)*pow(1.-abs(dot(v,n)),2.);
    c+=vec3(.026,.035,.043)*smoothstep(.65,.95,fract(vWorld.z*.39+vWorld.y*.88));
  }
  if(landscapeAmount<.5){
    float ceiling=smoothstep(4.55,6.33,vWorld.y);
    float baseJoint=smoothstep(-.16,.75,vWorld.y);
    float roomEnd=smoothstep(28.,69.,-vWorld.z);
    float side=smoothstep(.52,.99,-n.x);
    float endWall=step(vWorld.z,-74.)*max(0.,n.z);
    float warm=windowLight(vWorld)*(side+endWall*.85);
    c*=mix(vec3(.49,.53,.58),vec3(.82,.86,.90),baseJoint);
    c*=mix(vec3(1.),vec3(.36,.45,.56),ceiling)*(1.-.50*roomEnd);
    c=c*(1.+.84*warm)+vec3(.23,.139,.062)*warm;
    c+=vec3(.017,.024,.038)*ceiling*(1.-.61*roomEnd);
  }else{
    float end=smoothstep(16.,49.,-vWorld.z);
    float l=dot(c,vec3(.2126,.7152,.0722));
    float atCeiling=smoothstep(4.8,6.29,vWorld.y);
    float rail=min(abs(abs(vWorld.x)-1.86),abs(abs(vWorld.x)-5.83));
    float ceilingSpill=exp(-rail*rail*6.)*atCeiling;
    vec3 steel=vec3(.23,.40,.77)*(.012+l*.127+.018*ceilingSpill);
    c=(steel+c*.021)*(1.-.50*end);
    if(kind>1.5&&kind<2.5){
      float ceilingStrip=step(5.58,vWorld.y);
      c+=vec3(.36,.48,.66)*ceilingStrip*(.88+.12*softNoise(vWorld.xz*45.))*(1.-.69*end);
    }
    if(kind>.5&&kind<1.5){
      float wallCap=1.-smoothstep(.033,.053,abs(vWorld.y-1.09));
      float sill=wallCap*smoothstep(9.48,9.65,abs(vWorld.x));
      float upper=1.-smoothstep(.031,.050,min(abs(vWorld.y-3.56),abs(vWorld.y-4.06)));
      upper*=1.-smoothstep(.040,.081,abs(vWorld.x-7.48));
      vec3 edgeLight=mix(vec3(.22,.34,.53),vec3(.45,.34,.22),step(0.,vWorld.x));
      c+=(edgeLight*sill*.84+vec3(.29,.39,.55)*upper*.80)*(1.-.66*end);
    }
    if(kind>4.5&&kind<7.5&&vWorld.x>9.2){
      float bounce=exp(-pow((vWorld.y-1.09)*3.8,2.))*.24+.035*max(0.,n.y);
      c+=pigment*vec3(.73,.54,.33)*bounce*(1.-.76*end);
    }
  }
  // Frosted skylights, milled dividers and a soft reflection of the louvres.
  if(kind>9.5){
    vec2 panel=vec2(abs(vWorld.x),abs(mod(vWorld.z+2.,6.)-3.));
    float glass=(1.-smoothstep(1.64,1.72,panel.x))*(1.-smoothstep(2.39,2.49,panel.y));
    float mullion=stripe(panel.x,.035)+stripe(panel.y,.046);
    float bar=abs(fract(panel.y*1.9+.5)-.5);
    float louvre=1.-.14*(1.-smoothstep(.016,.089,bar))*(1.-smoothstep(.10,.46,fwidth(panel.y)));
    float tint=.65+.31*softNoise(vWorld.xz*.57);
    float edge=smoothstep(1.,1.74,panel.x);
    vec3 pane=mix(vec3(.39,.78,.941),vec3(.029,.104,.154),landscapeAmount);
    vec3 fill=pane*mix(tint,1.18,edge)*louvre;
    fill*=1.-.76*smoothstep(12.,43.,-vWorld.z);
    c=mix(c,fill,glass*(1.-clamp(mullion,0.,1.)));
  }else if(kind>8.5){
    vec2 q=vec2(-vWorld.x-6.13,vWorld.y-2.54);
    vec2 a=q+vec2(.26,0.),b=q-vec2(.235,0.);
    float ring=stripe(length((a-vec2(-.08,.09))*vec2(1.,1.13))-.079,.015);
    float stem=stripe(a.x-.084,.015)*(1.-smoothstep(.127,.167,abs(a.y-.072)));
    stem+=stripe(a.y-.087,.015)*(1.-smoothstep(.04,.07,abs(a.x-.14)));
    float lower=stripe(a.y+.169,.016)*(1.-smoothstep(.10,.13,abs(a.x+.002)));
    lower+=stripe(a.x+.115,.015)*(1.-smoothstep(.041,.058,abs(a.y+.13)));
    float second=stripe(b.x+.123,.015)*(1.-smoothstep(.086,.113,abs(b.y-.022)));
    second+=stripe(b.y+.080,.015)*(1.-smoothstep(.051,.084,abs(b.x+.061)));
    second+=(stripe(b.x-.038,.015)+stripe(b.x-.131,.015))*(1.-smoothstep(.145,.174,abs(b.y)));
    second+=stripe(b.y-.007,.015)*(1.-smoothstep(.030,.052,abs(b.x+.007)));
    float label=clamp(ring+stem+lower+second,0.,1.);
    c=vec3(.025,.038,.052)+vec3(.54,.435,.26)*label*(landscapeAmount>.5?.75:1.);
  }
  if(kind>.5&&kind<1.5&&abs(vWorld.x)>7.52&&abs(vWorld.x)<7.95&&vWorld.y<3.15){
    float zone=1.-smoothstep(1.78,1.82,vWorld.y);
    float edge=abs(vWorld.y-1.55-abs(vWorld.x)*.14+1.08);
    vec3 pad=mix(vec3(.028,.179,.204),vec3(.012,.047,.064),landscapeAmount);
    float seam=1.-.37*stripe(joint(vec2(vWorld.y*4.)).x,.029);
    c=mix(c,pad*seam*(.55+.55*abs(n.z)),zone*.84);
    c+=vec3(.948,.429,.090)*stripe(edge,.055)*zone*(1.-.82*smoothstep(15.,47.,-vWorld.z));
  }`);
  hall.object.material.fragmentShader=windowProjection+hall.object.material.fragmentShader;
  hall.object.material.fragmentShader=hall.object.material.fragmentShader.replace('vec4(aerial(c),1.)',`
    vec4(landscapeAmount<.5?mix(aerial(c),c,smoothstep(34.,72.,-vWorld.z)*.66):aerial(c),1.)`);
  hall.object.material.defines.AUTHORED_NIGHT=1;
  return {...hall,mood(night:boolean){hall.object.material.uniforms.haze.value.set(night?nightHaze:settings.fog.color);}};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  const places=pairedRow(-9,44,6,(d,s,i)=>{
    const model=(s<0?['bag','rack','rower']:['rower','rack','console','planter'])[i%(s<0?3:4)];
    const move=d>=0&&d<11?(model==='planter'?1.92:1.44):0;
    return [{model,x:s*((model==='bag'?5.75:5.05)+move+.21*Math.sin(i*1.47+s)),z:-d+.44*Math.sin(i*1.71+s)+(move&&model==='planter'?1.18:0),y:-.17,
      yaw:model==='rack'?s*Math.PI/2+s*.055*i:s*.30+i*.12,scale:model==='bag'?1:.96+.08*Math.cos(i*2.17+s),contact:[.9,1.2]}];
  });
  places.push(...pairedRow(-10.23,46,6,(d,s)=>[{model:'haunch',x:s*7.76,y:2.08,z:-d,yaw:s>0?Math.PI:0}]));
  const floorStart=hallEnd-.5, floorEnd=16.5;
  const floor=pavement(settings,clock,20,floorEnd-floorStart,(floorEnd+floorStart)*.5,windowProjection+`vec3 surface(vec2 p){
    float x=abs(p.x);vec2 cell=p/vec2(1.45,2.2);cell.y+=.5*mod(floor(cell.x),2.);
    vec2 seam=joint(cell);float grout=max(stripe(seam.x,.007),stripe(seam.y,.005));
    float grain=softNoise(p*3.4),speck=mix(softNoise(p*78.),.50,smoothstep(.21,.95,length(fwidth(p))*78.));
    float batch=hash21(floor(cell+.5));
    vec3 tile=mix(vec3(.20,.226,.238),vec3(.36,.365,.342),batch*.63+grain*.37);
    tile*=.87+.21*speck-.42*grout;
    float windowZ=(p.y+(p.x+9.8)*.285-10.23)/6.;
    float mullion=smoothstep(.016,.054,abs(fract(windowZ+.5)-.5));
    float sun=max(windowLight(vec3(p.x,-.17,p.y)),.79*windowFloorSpill(p))*mix(.84,1.,softNoise(p*.28));
    float wallAO=exp(-pow((x-9.63)*2.25,2.));
    float columnAO=exp(-pow((x-7.77)*2.8,2.)-pow(joint(vec2((p.y-10.23)/6.)).x*11.,2.));
    tile*=.51+sun*1.24;tile+=sun*vec3(.205,.141,.079);
    tile*=1.-.45*wallAO-.34*columnAO;
    float trackEdge=smoothstep(1.68,2.62,x);
    vec3 rubber=vec3(.029,.038,.049)*(.76+.43*speck+.17*grain)*(.86+.60*sun);
    rubber+=vec3(.093,.057,.028)*sun*trackEdge;
    float offTrack=smoothstep(2.73,2.77,x);
    vec3 c=mix(rubber,tile,offTrack);
    vec3 eye=normalize(cameraPosition-vec3(p.x,-.17,p.y));
    vec2 slope=(p-cameraPosition.xz)/max(.3,cameraPosition.y+.17);
    vec2 reflected=p+slope*4.635;
    float shoulder=smoothstep(5.28,7.55,abs(reflected.x));
    reflected-=slope*shoulder*1.12;
    float station=clamp(floor((10.23-reflected.y)/6.+.5),0.,10.);
    float source=10.23-6.*station;
    float gateZ=reflected.y-source;
    float inside=1.-smoothstep(7.17,7.68,abs(reflected.x));
    float blur=mix(2.6,9.3,offTrack);
    float gate=exp(-gateZ*gateZ*blur)*inside*(1.-.78*smoothstep(14.,49.,-source));
    float nearZ=p.y-(10.23-6.*clamp(floor((10.23-p.y)/6.+.5),0.,10.));
    float nearby=exp(-nearZ*nearZ*.47)*(1.-smoothstep(4.65,8.1,x))*(1.-.83*smoothstep(17.,48.,-p.y));
    float laneDistance=smoothstep(10.,36.,-p.y);
    c+=vec3(.23,.25,.35)*(gate*pow(1.-eye.y,2.)*mix(.19,.41,offTrack)+nearby*.065)*(1.-.93*laneDistance);
    float mark=stripe(x-2.49,.016)+stripe(x-2.66,.009);
    mark+=stripe(joint(p.yy).x,.014)*smoothstep(2.21,2.25,x)*(1.-smoothstep(2.46,2.49,x));
    if(landscapeAmount>.5){
      vec3 track=vec3(.005,.009,.021)*(.76+.43*speck+.17*grain);
      vec3 ceramic=vec3(.012,.022,.042)*(.70+.23*batch+.15*grain-.37*grout);
      c=mix(track,ceramic,offTrack);
      float fresnel=pow(1.-eye.y,2.);
      float roughness=mix(.58,1.,offTrack)*(.83+.17*grain)*(1.-.49*grout);
      c+=vec3(.080,.125,.212)*gate*fresnel*roughness*(1.-.89*laneDistance);
      float washAcross=exp(-.18*pow(x-1.78,2.));
      c+=vec3(.039,.060,.108)*nearby*washAcross*(.73+.32*speck);
      vec2 innerRay=p+slope*6.32,outerRay=p+slope*5.82;
      vec2 stripDistance=vec2(abs(innerRay.x)-1.86,abs(outerRay.x)-5.83);
      vec2 stripBreak=1.-smoothstep(vec2(2.28,2.60),vec2(2.59,2.89),
        abs(fract((vec2(innerRay.y,outerRay.y)-13.)/6.+.5)-.5)*6.);
      vec2 stripImage=exp(-stripDistance*stripDistance*mix(3.5,21.,offTrack))*stripBreak;
      float reflection=(stripImage.x*.68+stripImage.y*.36)*mix(.52,1.,offTrack);
      c+=vec3(.077,.132,.221)*reflection*fresnel*roughness;
      float bayMark=1.-smoothstep(.17,.22,abs(fract((p.y-1.1)/2.4+.5)-.5)*2.4);
      float guide=stripe(x-2.57,.033)*bayMark;
      float wash=exp(-pow((x-2.57)*6.5,2.))*bayMark;
      float reflectedGuide=exp(-pow((abs(p.x+slope.x*.074)-2.57)*43.,2.))*bayMark;
      float windowSpill=exp(-.13*pow(p.x+7.1,2.))*mullion;
      float wallReflection=exp(-pow((abs(p.x+slope.x*1.09)-9.62)*1.48,2.));
      c+=vec3(.27,.38,.52)*(guide*.81+.092*wash+.085*reflectedGuide);
      c+=vec3(.024,.039,.070)*windowSpill*.41;
      vec3 trim=mix(vec3(.063,.112,.20),vec3(.18,.112,.064),step(0.,p.x));
      c+=trim*wallReflection*.77*fresnel;
      vec2 entry=(p-vec2(-6.3,12.4))*vec2(.64,.94);
      c+=vec3(.057,.036,.014)*exp(-dot(entry,entry));
      c+=vec3(.016,.031,.055)*clamp(mark,0.,1.);
      c*=1.-.52*smoothstep(17.,49.,-p.y);
    }else{
      c=mix(c,vec3(.142,.158,.205),clamp(mark,0.,1.)*.54*(1.-laneDistance));
      c*=1.-.55*smoothstep(27.,66.,-p.y);
    }
    // Continuous lane trim reads at oblique angles without strobing on a step.
    float distanceFade=1.-smoothstep(10.,31.,abs(p.y));
    float laneEdge=abs(x-2.53);
    float insert=1.-smoothstep(.052,.052+max(.003,fwidth(x)),laneEdge);
    float ticks=abs(mod(p.y+3.8,6.)-3.);
    float gold=1.-smoothstep(.185,.235,ticks);
    vec3 ink=mix(vec3(.018,.448,.506),vec3(.932,.413,.067),gold);
    c+=distanceFade*ink*(insert*.78+.111*exp(-laneEdge*6.));
    float lampZ=abs(mod(p.y+2.,6.)-3.);
    vec2 cone=vec2((x-3.92)*.70,lampZ*.48);
    float pool=exp(-dot(cone,cone))*(1.-.72*laneDistance);
    c+=mix(vec3(.068,.041,.016),vec3(.084,.043,.011),landscapeAmount)*pool;
    return c;}`);
  floor.object.material.defines.AUTHORED_NIGHT=1;
  const pavementPart={...floor,mood(night:boolean){floor.object.material.uniforms.haze.value.set(night?nightHaze:settings.fog.color);}};
  const equipment=routeProps(meta.id,settings,places,19,undefined,{nightFinish:equipmentLighting,nightHaze});
  return assemble(meta,context,settings,clock,[cityView(),pavementPart,hall(),pendants(settings,clock),...gateLighting(gates,settings,clock),equipment],
    {probe:'environments/neogym/probe-night.png',direction:[-.65,.55,.38]});
}
