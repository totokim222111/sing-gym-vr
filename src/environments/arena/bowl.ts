import * as T from 'three';
import {finish,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {FLOOR,houseLightGLSL,lightUniforms,type Show} from './light';

/** Bowl plan: straight sides, round corners. Every row is this line pushed outward. */
const HALF=14.5,FRONT=-108,BACK=25,CORNER=12;
export const LOWER={rows:13,y:.10,rise:.52,tread:.85,d:.35,low:.64},UPPER={rows:11,y:10.9,rise:.84,tread:.80,d:11.35,low:.42};
export const SEAT=.56,AISLE=9.1;
interface Station {x:number;z:number;nx:number;nz:number;base:number}
/** Closed line, starting behind the player and running up the right side. */
export const plan:Station[]=(()=>{
  const line:Station[]=[];
  const add=(x:number,z:number,nx:number,nz:number)=>{
    const last=line.at(-1);line.push({x,z,nx,nz,base:last?last.base+Math.hypot(x-last.x,z-last.z):0});};
  const corner=(cz:number,from:number)=>{for(let i=0;i<=8;i++){
    const a=from+i/8*Math.PI/2;add(HALF-CORNER+CORNER*Math.sin(a),cz+CORNER*Math.cos(a),Math.sin(a),Math.cos(a));}};
  add(0,BACK,0,1);
  corner(BACK-CORNER,0);
  for(let i=1;i<14;i++)add(HALF,BACK-CORNER+(FRONT-BACK+2*CORNER)*i/14,1,0);
  corner(FRONT+CORNER,Math.PI/2);
  // The left side mirrors the right one so both close on the same line.
  const right=line.slice();
  add(0,FRONT,0,-1);
  for(const p of right.slice(1).reverse())add(-p.x,p.z,-p.nx,p.nz);
  add(0,BACK,0,1);
  return line;
})();
export const PERIMETER=plan.at(-1)!.base;
/** Point on the bowl: metres along the base line, metres outward. */
export function onBowl(base:number,d:number){
  let i=1;while(i<plan.length-1&&plan[i].base<base)i++;
  const a=plan[i-1],b=plan[i],t=(base-a.base)/((b.base-a.base)||1);
  const nx=a.nx+(b.nx-a.nx)*t,nz=a.nz+(b.nz-a.nz)*t,l=Math.hypot(nx,nz)||1;
  return {x:a.x+(b.x-a.x)*t+nx/l*d,z:a.z+(b.z-a.z)*t+nz/l*d,nx:nx/l,nz:nz/l};
}

/** Every seated row is a real step with its own face. The people on it are drawn as soft
 * shapes in seat metres: no picture, so no repeated tile, and each edge is filtered. */
const crowdGLSL=`
  ${windowFilterGLSL}
  const float PITCH=${SEAT.toFixed(2)};
  vec3 clothes(float r){
    vec3 c=r<.24?vec3(.030,.038,.060):r<.42?vec3(.022,.022,.026):r<.56?vec3(.066,.064,.066):r<.68?vec3(.052,.040,.032):
      r<.78?vec3(.120,.118,.114):r<.86?vec3(.036,.050,.050):r<.93?vec3(.080,.050,.030):vec3(.050,.060,.088);
    return c;
  }
  // One spectator in a seat cell. x is metres from the seat, y is height over the row's floor.
  // Returns colour and coverage. The body is a soft volume, so an oblique view widens its outline.
  vec4 spectator(vec2 id,float x,float y,float turn,float px,float back,vec2 lean){
    float a=hash(id),b=hash(id+17.3),d=hash(id-41.7);
    if(b<.045)return vec4(0.);
    float stand=step(.90,b)*.30,top=1.245+stand+.10*a;
    x-=(d-.5)*.14+.018*sin(TURN*pulse/4.+a*TURN);
    y-=.010*sin(TURN*pulse/2.+d*TURN)*step(.4,a);
    vec2 r=vec2(min(.088/turn,.235),.128);
    vec2 q=vec2(x,y-top+.128)/r;
    float head=(length(q)-1.)*min(r.x,r.y);
    float wide=min(.245/turn,PITCH*.60);
    vec2 u=vec2(x,y-top+.62)/vec2(wide,.355);
    float body=(pow(pow(abs(u.x),2.7)+pow(abs(u.y),2.7),.37)-1.)*.23;
    float neck=max(abs(x)-.045/turn,abs(y-top+.28)-.08);
    body=min(body,neck);
    // A few people hold an arm up.
    float reach=step(.93,a);
    if(reach>.5){float t=clamp((y-top+.42)/.62,0.,1.);
      body=min(body,max(abs(x-mix(.19,.13+.05*sin(TURN*pulse/4.+d*9.),t)/max(turn,.6))-.036/turn,max(top-.42-y,y-top-.20)));}
    float edge=min(head,body),aa=px*.95;
    float cover=1.-smoothstep(-aa,aa,edge);
    vec3 hair=mix(vec3(.012,.010,.010),vec3(.062,.044,.028),step(.72,d)*b);
    vec3 skin=mix(vec3(.105,.066,.047),vec3(.034,.021,.016),d*d);
    float face=1.-smoothstep(.70-px*5.,.98+px*5.,length(vec2(q.x-lean.x*.42,(q.y+.36)*1.10)));
    vec3 c=mix(clothes(fract(a*7.7+d)),mix(hair,skin,face*(1.-back)),step(head,body));
    // The rig lights one side of every head and shoulder; chests and laps fall into the row's shade.
    vec2 m=head<body?q:vec2(u.x*.8,u.y);
    float toward=dot(m,lean),fall=(.34+.80*smoothstep(-.35,1.05,toward))*(head<body?1.:.25+.75*smoothstep(-.10,.95,u.y));
    float rim=smoothstep(-.034-px,-.004,edge)*smoothstep(.15,.95,toward);
    // House light is uneven: whole groups sit deeper in the dark than others.
    float group=.45+.85*noise(id*vec2(.21,.55)+5.);
    vec3 lit=(c*fall*1.15+vec3(.040,.034,.028)*rim*(.6+.8*d))*group;
    // Heads of a few pixels settle towards the tone of their group before they can sparkle.
    return vec4(mix(lit,vec3(.0165,.0160,.0180)*group,.80*smoothstep(.030,.115,px)),cover);
  }`;

export function stands(clock:Motion,show:Show){
  const pos:number[]=[],nor:number[]=[],chart:number[]=[],row:number[]=[],index:number[]=[];
  const face=(a:number[][],n:number[],c:number[][],r:number[][])=>{
    const at=pos.length/3;for(let i=0;i<4;i++){pos.push(...a[i]);nor.push(...n);chart.push(...c[i]);row.push(...r[i]);}
    index.push(at,at+1,at+2,at,at+2,at+3);};
  let id=0;
  for(const tier of [LOWER,UPPER])for(let j=0;j<tier.rows;j++,id++){
    const floor=tier.y+j*tier.rise,d=tier.d+j*tier.tread,low=j?tier.low:.60,high=tier.low+tier.rise+(j===tier.rows-1?.62:.12);
    let s=0,bend=0;
    for(let i=0;i+1<plan.length;i++){
      const swing=Math.acos(Math.min(1,plan[i].nx*plan[i+1].nx+plan[i].nz*plan[i+1].nz)),p=plan[i],q=plan[i+1],a=[p.x+p.nx*d,p.z+p.nz*d],b=[q.x+q.nx*d,q.z+q.nz*d];
      const long=Math.hypot(b[0]-a[0],b[1]-a[1]),grow=long/(q.base-p.base),m=[-(p.nx+q.nx),0,-(p.nz+q.nz)],l=Math.hypot(...m);
      // Seen from inside the bowl the line runs right to left.
      face([[b[0],floor+low,b[1]],[a[0],floor+low,a[1]],[a[0],floor+high,a[1]],[b[0],floor+high,b[1]]],m.map(v=>v/l),
        [[s+long,low],[s,low],[s,high],[s+long,high]],[[id,q.base,bend+swing],[id,p.base,bend],[id,p.base,bend],[id,q.base,bend+swing]].map(([k,base,angle])=>[k,base,grow,angle]));
      s+=long;bend+=swing;
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['normal',nor,3],['chart',chart,2],['row',row,4]] as const)
    geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
  geometry.setIndex(index);
  const material=new T.ShaderMaterial({uniforms:lightUniforms(clock,show),side:T.DoubleSide,
    vertexShader:`attribute vec2 chart;attribute vec4 row;varying vec2 q;varying vec4 line;varying vec3 vWorld,vNormal;
      void main(){q=chart;line=row;vWorld=position;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;varying vec4 line;varying vec3 vWorld,vNormal;${houseLightGLSL}${crowdGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
        float id=floor(line.x+.5),turn=max(.30,abs(dot(normalize(v.xz),normalize(n.xz))));
        vec2 step2=vec2(fwidth(q.x)*turn,fwidth(q.y));float px=max(max(step2.x,step2.y),.002);
        // Seat backs fill the gaps. Their pressed lip is the only edge that catches light.
        float cell=q.x/PITCH,seat=boxLine(cell,fwidth(cell),.5,.40);
        vec3 c=vec3(.0062,.0078,.0115)*(.5+.9*seat*(1.-smoothstep(.80,.95,q.y)));
        c+=vec3(.010,.012,.017)*seat*(1.-smoothstep(.012,.022+px,abs(q.y-.90)));
        vec3 rig=normalize(RIG+vec3(0.,16.,0.)-vWorld);
        vec2 lean=normalize(vec2(dot(rig,vec3(-n.z,0.,n.x)),max(.35,rig.y)));
        // Aisles keep a true width in metres on the round ends.
        float gap=${AISLE.toFixed(2)}*line.z,across=(fract(line.y/${AISLE.toFixed(2)})-.5)*gap,wide=fwidth(across);
        float aisle=1.-smoothstep(.58-wide,.62+wide,abs(across));
        // Stand entrances open through four rows, so their passages stay clear of people.
        if(id>3.5&&id<7.5&&abs(across)<1.46&&mod(floor(line.y/${AISLE.toFixed(2)}),2.)>.5&&abs(vWorld.x)>10.)discard;
        float tread=1.-smoothstep(.0,.03+step2.y,abs(q.y-1.02));
        vec3 stair=vec3(.0125,.0145,.0185)*(.55+.45*(1.-smoothstep(.86,1.02,q.y)))+vec3(.012,.013,.015)*tread;
        float lamp=stroke(across,wide,0.,.10)*stroke(q.y,step2.y,.90,.017);
        // Whoever rises over the row in front is drawn on this step, where the eye's own line meets
        // their plane. Their seats are counted along a shorter arc, by the angle turned so far.
        bool high=id>12.5;
        vec2 step1=high?vec2(${UPPER.tread.toFixed(2)},${UPPER.rise.toFixed(2)}):vec2(${LOWER.tread.toFixed(2)},${LOWER.rise.toFixed(2)});
        vec2 slip=vec2(dot(v,vec3(-n.z,0.,n.x)),v.y)*step1.x/max(.14,dot(v,n));
        for(int k=0;k<2;k++){
          float ahead=float(k);
          float lane=id-ahead,shift=(q.x+ahead*(slip.x-line.w*step1.x))/PITCH+.93*fract(lane*.5);
          vec2 who=vec2(floor(shift),lane);
          vec4 one=spectator(who,(fract(shift)-.5)*PITCH,q.y+ahead*(step1.y+slip.y),turn,px,0.,lean);
          // Modelled people sit in the first rows beside the stage.
          bool modelled=lane<1.5&&vWorld.z>-27.3&&vWorld.z<12.9;
          float clear=k==0?0.:1.-smoothstep(.58-wide,.62+wide,abs(mod(across+slip.x+gap*.5,gap)-gap*.5));
          if(!modelled&&(k==0||mod(id,13.)>.5))c=mix(c,one.rgb,one.a*(1.-clear));
          if(k==0)c=mix(c,stair,aisle);
        }
        // Search light and warm rig light rake over heads, never evenly.
        float far=length(cameraPosition-vWorld),sweep=pools(vWorld);
        vec3 lit=c*(vec3(.72,.80,1.02)+rigLight(vWorld,vec3(0.,.35,0.)+n*.9,.5)*6.+vec3(2.7,2.5,2.2)*sweep);
        lit+=vec3(.0016,.0021,.0032)*(1.+3.*sweep)*(1.-aisle);
        lit+=vec3(.42,.25,.10)*lamp*aisle*(.62-.40*smoothstep(40.,110.,far));
        // The overhang and the back rows of the lower tier lie in shade.
        lit*=mix(1.,.52,smoothstep(8.,12.,line.x)*step(line.x,12.5));
        // The far bank behind the ring stays quiet for whatever comes down the lane.
        lit*=mix(1.,.46,smoothstep(.962,.992,v.z));
        gl_FragColor=vec4(air(lit,vWorld),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='seated-rows';
  return {object};
}

/** Floor seats face the ring. Behind the modelled people every row is one upright card whose
 * outline is cut by coverage, so heads overlap the rows beyond them. */
export function floorRows(clock:Motion,show:Show,from:number,to:number){
  const pos:number[]=[],chart:number[]=[],row:number[]=[],index:number[]=[];
  let id=60;
  for(let z=from;z>to;z-=1.02,id++)for(const s of [-1,1]){
    const x0=s>0?7.1:-13.2,x1=s>0?13.2:-7.1,at=pos.length/3;
    for(const [x,y] of [[x0,.45],[x1,.45],[x1,1.80],[x0,1.80]]){pos.push(x,FLOOR+y,z);chart.push(x+20,y);row.push(id+(s>0?50:0));}
    index.push(at,at+1,at+2,at,at+2,at+3);
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['chart',chart,2],['row',row,1]] as const)
    geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
  geometry.setIndex(index);
  const material=new T.ShaderMaterial({uniforms:lightUniforms(clock,show),alphaToCoverage:true,side:T.DoubleSide,
    vertexShader:`attribute vec2 chart;attribute float row;varying vec2 q;varying float row0;varying vec3 vWorld;
      void main(){q=chart;row0=row;vWorld=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;varying float row0;varying vec3 vWorld;${houseLightGLSL}${crowdGLSL}
      void main(){
        float id=floor(row0+.5);
        float px=max(length(vec2(fwidth(q.x),fwidth(q.y)))*.7,.002),cell=q.x/PITCH+fract(id*.37);
        vec2 who=vec2(floor(cell),id);
        vec4 one=spectator(who,(fract(cell)-.5)*PITCH,q.y,1.,px,1.,normalize(vec2(-vWorld.x*.05,1.)));
        float seat=boxLine(cell,fwidth(cell),.5,.41)*(1.-smoothstep(.86-px,.86+px,q.y));
        vec3 c=mix(vec3(.007,.0085,.012),one.rgb,one.a);
        float cover=max(one.a,seat);
        if(cover<.02)discard;
        // Backs are against the ring: only shoulders and crowns keep an edge of warm light.
        c*=1.1+rigLight(vWorld,vec3(0.,.8,-.4),.4)*4.;
        gl_FragColor=vec4(air(c,vWorld),cover);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='floor-seat-rows';
  return {object};
}

/** Walls, box level, ribbon board and gangways around the bowl. */
export function bowlWalls(clock:Motion,show:Show){
  const pos:number[]=[],nor:number[]=[],chart:number[]=[],index:number[]=[];
  const topL=LOWER.y+LOWER.rows*LOWER.rise,topU=UPPER.y+UPPER.rows*UPPER.rise,dU=UPPER.d+UPPER.rows*UPPER.tread;
  // d, y at the foot and at the head, then the surface kind.
  const bands:[number,number,number,number,number][]=[
    [0,FLOOR,0,.62,0],[0,.62,.06,.76,1],[.06,.76,.34,.76,1],      // Padded wall and its cap rail.
    [11.40,topL+.72,11.40,topL+1.55,2],[11.40,topL+1.55,11.62,topL+1.55,1], // Parapet of the box walk.
    [12.6,topL+.6,12.6,10.05,3],[12.6,10.05,10.75,9.98,4],        // Glazed boxes and the soffit over them.
    [10.75,9.98,10.62,11.00,5],[10.62,11.00,10.62,11.62,2],[10.62,11.62,10.90,11.62,1], // Ribbon board, parapet and rail.
    [dU,topU+.60,dU,topU+2.0,6],[dU,topU+2.0,dU+1.5,topU+2.0,1],  // Gangway wall that carries the painted heights.
  ];
  for(const [d0,y0,d1,y1,kind] of bands){
    let s=0;
    for(let i=0;i+1<plan.length;i++){
      const p=plan[i],q=plan[i+1],at=pos.length/3,dm=(d0+d1)/2;
      const long=Math.hypot(q.x+q.nx*dm-p.x-p.nx*dm,q.z+q.nz*dm-p.z-p.nz*dm),run=Math.hypot(d1-d0,y1-y0);
      for(const [w,d,y,t] of [[q,d0,y0,0],[p,d0,y0,0],[p,d1,y1,1],[q,d1,y1,1]] as const){
        pos.push(w.x+w.nx*d,y,w.z+w.nz*d);
        const up=(d1-d0)/run,out=(y1-y0)/run;nor.push(-w.nx*out,up,-w.nz*out);
        chart.push(w===q?s+long:s,t*run,kind);
      }
      index.push(at,at+1,at+2,at,at+2,at+3);s+=long;
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data] of [['position',pos],['normal',nor],['chart',chart]] as const)geometry.setAttribute(name,new T.Float32BufferAttribute(data,3));
  geometry.setIndex(index);
  const material=new T.ShaderMaterial({uniforms:lightUniforms(clock,show),side:T.DoubleSide,
    vertexShader:`attribute vec3 chart;varying vec3 q,vWorld,vNormal;
      void main(){q=chart;vWorld=position;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 q,vWorld,vNormal;${houseLightGLSL}${windowFilterGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),glow=vec3(0.),pigment;
        float kind=floor(q.z+.5),wide=fwidth(q.x),tall=fwidth(q.y),gloss=.12;
        if(kind<.5){ // Padded ring-side wall: stitched panels over a kick plate.
          float joint=boxLine(q.x/2.4,wide/2.4,.5,.008),stitch=boxLine(q.x/.60,wide/.60,.5,.018);
          pigment=vec3(.056,.066,.090)*(1.-.7*joint)*(1.-.22*stitch);
          pigment*=.55+.45*smoothstep(0.,.9,q.y);
          float kick=1.-smoothstep(.16,.18+tall,q.y);pigment=mix(pigment,vec3(.030,.032,.036),kick);
          glow=vec3(.30,.18,.075)*stroke(q.y,tall,1.70,.016)*.50;gloss=.30;
        }else if(kind<1.5){pigment=vec3(.21,.225,.25);gloss=.75;
        }else if(kind<2.5){
          pigment=vec3(.050,.056,.070)*(1.-.6*boxLine(q.x/3.03,wide/3.03,.5,.006));
        }else if(kind<3.5){ // Boxes: warm rooms behind tinted glass, some of them dark.
          float bay=q.x/3.6,room=floor(bay),u=fract(bay),r=hash(vec2(room,3.)),aw=wide/3.6;
          // Follow the view into the room until it meets the ceiling or the back wall.
          vec3 ray=-v;float into=max(.08,-dot(ray,n)),deep=min(3.2/into,ray.y>.001?(2.62-q.y)/ray.y:99.);
          float z=deep*into,x3=q.x+dot(ray,vec3(-n.z,0.,n.x))*deep,h3=q.y+ray.y*deep,soft=.05+wide;
          vec3 warmth=mix(vec3(.150,.088,.038),vec3(.052,.064,.086),step(.72,r))*mix(.14,1.,smoothstep(.25,.60,r));
          float lid=step(2.60,h3);
          vec3 room3=warmth*mix(.34+.50*smoothstep(0.,2.4,h3),.30+.12*z,lid);
          room3+=warmth*5.*lid*boxLine(x3/1.2,soft/1.2,.5,.10)*(1.-smoothstep(.10,.10+soft,abs(z-1.5)));
          room3+=warmth*1.2*(1.-lid)*boxLine(x3/1.8,soft/1.8,.5,.20)*stroke(h3,soft,1.55,.34);
          // Guests at the glass, far enough away to stay outlines.
          float cell=q.x/.72,g=hash(vec2(floor(cell),9.)),x=(fract(cell)-.5)*.72,top=.98+.20*g,pxg=max(wide,tall);
          float guest=min((length(vec2(x,q.y-top)/vec2(.10,.13))-1.)*.10,(length(vec2(x,q.y-top+.62)/vec2(.24,.46))-1.)*.24);
          room3=mix(room3,vec3(.010,.010,.013),(1.-smoothstep(-pxg,pxg,guest))*step(.45,g)*step(.3,r));
          float mull=max(boxLine(bay,aw,.0,.022),max(boxLine(bay,aw,.5,.008),1.-smoothstep(.10,.10+tall,q.y)));
          float fresnel=pow(max(0.,1.-abs(dot(n,v))),4.);
          glow=room3*(1.-mull)*.95+vec3(.016,.024,.040)*fresnel*(1.-mull);
          pigment=vec3(.060,.066,.078)*mull;gloss=.5;
        }else if(kind<4.5){
          pigment=vec3(.060,.064,.074);float spot=boxLine(q.x/3.6,wide/3.6,.5,.045)*stroke(q.y,tall,.95,.08);
          glow=vec3(.95,.66,.36)*spot*.55;
          glow+=vec3(.050,.032,.016)*exp(-9.*pow(fract(q.x/3.6)-.5,2.))*exp(-pow(q.y-.95,2.)*1.6);
        }else if(kind<5.5){ // Ribbon board. Slow broken bars of amber, a few of ice blue.
          float h=q.y/1.03,s=q.x*.055,drift=pulse/32.;
          float wave=noise(vec2(s*2.1-drift*3.,1.7))*.6+noise(vec2(s*5.3+drift*4.,8.1))*.4;
          float cut=smoothstep(.36,.78,wave)*stroke(h,tall,.5,.10+.26*smoothstep(.42,.85,wave));
          float blue=smoothstep(.62,.72,noise(vec2(s*.9+drift*2.,21.)));
          vec3 ink=mix(vec3(.78,.45,.16),vec3(.23,.42,.62),blue);
          float dots=mix(.72,1.,(1.-smoothstep(.3,.9,wide/.10)));
          float ringward=smoothstep(.966,.992,-normalize(vWorld-cameraPosition).z);
          glow=(vec3(.010,.013,.020)+ink*cut*.50*dots)*step(.06,h)*step(h,.94)*(1.-.62*ringward);
          pigment=vec3(.02);gloss=.2;
        }else{ // Gangway wall under the painted upper reaches.
          pigment=vec3(.034,.040,.054)*(1.-.5*boxLine(q.x/4.55,wide/4.55,.5,.010));
          glow=vec3(.50,.29,.11)*boxLine(q.x/${AISLE.toFixed(1)}+.25,wide/${AISLE.toFixed(1)},.5,.022)*stroke(q.y,tall,.95,.045)*.6;
        }
        vec3 c=houseLight(pigment,n,v,gloss,vWorld)*(1.+1.6*pools(vWorld))+glow;
        gl_FragColor=vec4(air(c,vWorld),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='bowl-walls';
  return {object};
}
