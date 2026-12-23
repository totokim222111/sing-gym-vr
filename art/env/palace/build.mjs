// 달빛 궁궐: Joseon courtyard furniture, corridor bays and the two-tier throne hall.
// Run from the repo root: node art/env/palace/build.mjs
import {paint,writeLibrary} from './masonry.mjs';

const lerp=(a,b,t)=>a+(b-a)*t;
const granite=paint('#a3a29c'),pale=paint('#b4b2aa'),shadeStone=paint('#8b8c8a'),joint=paint('#54565a');
const column=light=>paint('#6e3a30','timber',light),green=light=>paint('#48645a','timber',light),beam=light=>paint('#56675f','dancheong',light);
const tile=paint('#565c66','tile'),capTile=paint('#4a5059','timber'),plaster=paint('#c9c6bc','plaster');
const lattice=light=>paint('#ffffff','lattice',light),rafter=light=>paint('#6d4a3c','rafter',light);
const bronze=paint('#4d463a','metal'),lacquer=paint('#4a241f','timber',.1);

// ---- Courtyard furniture -------------------------------------------------------------

/** Rank stone: a clipped granite stele with a sunken inscription panel on a low plinth. */
function rankStone(k){
  k.box(.66,.15,.46,[0,.055,0],shadeStone,{bevel:.028});
  k.slab([[-.215,0],[.215,0],[.215,.80],[.155,.885],[-.155,.885],[-.215,.80]],.19,[0,.125,0],granite,{bevel:.022});
  if(k.far)return;
  for(const s of [-1,1]){
    k.quad([-.118,.30,s*.0962],[.118,.30,s*.0962],[.118,.90,s*.0962],[-.118,.90,s*.0962],joint,undefined,[0,0,s]);
    k.quad([-.106,.312,s*.0970],[.106,.312,s*.0970],[.106,.888,s*.0970],[-.106,.888,s*.0970],shadeStone,undefined,[0,0,s]);
  }
}

/** 청사초롱: blue and red silk between turned caps, hung from a lacquered crook. */
function silkLantern(k){
  k.lathe([[.27,0],[.27,.13],[.23,.17],[.15,.20],[.13,.34],[.10,.37],[0,.37]],[0,-.02,0],granite,8,{facet:true,turn:Math.PI/8});
  k.lathe([[.040,.30],[.034,1.5],[.031,2.98]],[0,0,0],lacquer,8);
  k.lathe([[.046,0],[.052,.03],[.046,.06]],[0,.36,0],bronze,8);
  k.lathe([[.043,0],[.05,.04],[.042,.08]],[0,2.36,0],bronze,8);
  const crook=Array.from({length:k.far?5:10},(_,i)=>{const a=Math.PI*i/(k.far?4:9);return [.25-.25*Math.cos(a),2.96+.27*Math.sin(a),0];});
  k.sweep(crook,.052,.052,lacquer,{sides:k.far?4:6,lift:-.026});
  k.lathe([[0,-.045],[.034,-.02],[.034,.02],[0,.045]],[.5,2.94,0],bronze,6);
  if(!k.far)k.lathe([[.006,0],[.006,.13]],[.5,2.80,0],bronze,4);
  const y=2.10,at=[.5,y,0],n=k.far?8:16;
  // The upper silk is red, the lower silk is blue. A hidden flame lights the seam between them.
  const red=paint('#8e1722','silk',.80),blue=paint('#1b3a7d','silk',.78);
  k.lathe([[.118,.0],[.155,.045],[.172,.16],[.176,.305]],at,blue,n);
  k.lathe([[.176,.305],[.172,.45],[.155,.555],[.118,.60]],at,red,n);
  k.lathe([[0,.595],[.150,.595],[.156,.625],[.118,.665],[.05,.70],[0,.71]],at,lacquer,n);
  k.lathe([[0,-.07],[.045,-.065],[.118,-.035],[.150,-.018],[.146,.008],[0,.008]],at,lacquer,n);
  k.lathe([[.1785,.294],[.1815,.305],[.1785,.316]],at,paint('#6a5a35','timber',.55),n);
  if(k.far)return;
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4+.2,rib=[[.121,0],[.158,.045],[.1755,.16],[.1795,.305],[.1755,.45],[.158,.555],[.121,.60]].map(([r,h])=>[.5+r*Math.sin(a),y+h,r*Math.cos(a)]);
    for(let j=0;j<6;j++){const w=.0045,[c,s]=[Math.cos(a)*w,-Math.sin(a)*w],p=rib[j],q=rib[j+1];
      k.quad([p[0]-c,p[1],p[2]-s],[p[0]+c,p[1],p[2]+s],[q[0]+c,q[1],q[2]+s],[q[0]-c,q[1],q[2]-s],lacquer,undefined,[Math.sin(a),0,Math.cos(a)]);}
  }
  k.lathe([[0,0],[.024,.02],[.018,.05],[0,.07]],[.5,y-.135,0],paint('#8a2630','timber',.35),6);
  k.lathe([[.026,0],[.021,.13],[.006,.17]],[.5,y-.30,0],paint('#8a2630','timber',.25),7);
}

/** Octagonal Korean stone lantern: lotus plinth, slim shaft, four-window fire chamber, eared roof. */
function stoneLantern(k){
  const o={facet:true,turn:Math.PI/8},ring=(r,a)=>[r*Math.sin(a),r*Math.cos(a)];
  k.box(1.20,.20,1.20,[0,.06,0],shadeStone,{bevel:.035});
  k.lathe([[.50,.15],[.50,.27],[.47,.30]],[0,0,0],granite,8,o);
  k.lathe([[.47,.30],[.485,.37],[.42,.46],[.30,.52],[.235,.545],[.235,.575],[.175,.60]],[0,0,0],granite,k.far?8:16,{smooth:!k.far});
  if(!k.far)for(let i=0;i<8;i++){ // Lotus petals turned out over the plinth.
    const a=i*Math.PI/4,[x,z]=ring(.44,a);
    k.slab([[-.135,0],[.135,0],[.12,.085],[0,.155],[-.12,.085]],.05,[x,.315,z],pale,{yaw:a,bevel:.017});
  }
  k.lathe([[.165,.59],[.155,1.02],[.165,1.42]],[0,0,0],granite,8,o);
  k.lathe([[.185,1.38],[.205,1.42],[.30,1.47],[.41,1.56],[.445,1.645],[.445,1.70],[.37,1.72],[0,1.72]],[0,0,0],granite,k.far?8:16,{smooth:!k.far});
  const wide=.295,h0=1.72,h1=2.22;
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,half=Math.PI/8,p=[a-half,a+half].map(t=>ring(wide/Math.cos(half),t)),out=[Math.sin(a),0,Math.cos(a)];
    const point=(u,y,d=0)=>[lerp(p[0][0],p[1][0],u)-out[0]*d,y,lerp(p[0][1],p[1][1],u)-out[2]*d];
    if(i%2){k.quad(point(0,h0),point(1,h0),point(1,h1),point(0,h1),granite,undefined,out);continue;}
    // Dressed frame, splayed reveal and a glowing paper screen set back in the opening.
    const l=.19,r=.81,b=h0+.075,t=h1-.065,frame=paint('#a3a29c','stone',.55);
    k.quad(point(0,h0),point(l,h0),point(l,h1),point(0,h1),granite,undefined,out);k.quad(point(r,h0),point(1,h0),point(1,h1),point(r,h1),granite,undefined,out);
    k.quad(point(l,h0),point(r,h0),point(r,b),point(l,b),granite,undefined,out);k.quad(point(l,t),point(r,t),point(r,h1),point(l,h1),granite,undefined,out);
    const side=[p[1][0]-p[0][0],0,p[1][1]-p[0][1]];
    k.quad(point(l,b),point(l,t),point(l+.05,t,.055),point(l+.05,b,.055),frame,undefined,side);
    k.quad(point(r,b),point(r,t),point(r-.05,t,.055),point(r-.05,b,.055),frame,undefined,side.map(v=>-v));
    k.quad(point(l,b),point(r,b),point(r-.05,b+.01,.055),point(l+.05,b+.01,.055),frame,undefined,[0,1,0]);
    k.quad(point(l,t),point(r,t),point(r-.05,t-.01,.055),point(l+.05,t-.01,.055),frame,undefined,[0,-1,0]);
    k.quad(point(l+.04,b,.054),point(r-.04,b,.054),point(r-.04,t,.054),point(l+.04,t,.054),paint('#d8913c','silk',.78),undefined,out);
  }
  k.lathe([[.30,2.20],[.60,2.235],[.625,2.26],[.612,2.315],[.44,2.375],[.29,2.455],[.17,2.555],[.13,2.58]],[0,0,0],granite,8,o);
  for(let i=0;i<8;i++){ // Raised hips end in small upturned ears.
    const a=(i+.5)*Math.PI/4,path=[[.17,2.565],[.29,2.468],[.46,2.385],[.635,2.33],[.675,2.415]].map(([r,y])=>{const [x,z]=ring(r,a);return [x,y,z];});
    k.sweep(k.far?[path[0],path[3],path[4]]:path,t=>.045+.035*t,t=>.035+.03*t,pale);
  }
  k.lathe([[.15,2.57],[.17,2.60],[.12,2.64],[.085,2.66],[.115,2.70],[.125,2.76],[.09,2.83],[.02,2.90],[0,2.91]],[0,0,0],granite,k.far?6:12);
}

// ---- Tiled corridor ------------------------------------------------------------------

export const BAY=4.2;
/** One bay of the open 행각. Its colonnade faces +Z and its floor sits on a dressed stone base. */
function corridorBay(k){
  const L=BAY,f=.72,eaveY=4.42,eaveZ=1.62,ridgeY=6.72,ridgeZ=-2.55,backZ=-6.7;
  k.box(L-.02,f-.17,.5,[0,(f-.17)/2,1.02],shadeStone,{bevel:.02});
  k.box(L-.015,.17,6.6,[0,f-.085,-2.0],granite,{bevel:.028});
  if(!k.far)for(let i=0;i<3;i++)k.box(.012,f-.18,.02,[-L/2+L*(i+.5)/3,(f-.17)/2,1.275],joint,{bevel:0});
  k.box(.62,.16,.62,[-L/2,f+.05,.52],pale,{bevel:.03});
  k.lathe([[.205,f+.12],[.215,f+.7],[.185,4.0]],[-L/2,0,.52],column(.10),k.far?7:12);
  k.box(L,.30,.17,[0,3.80,.52],beam(.12),{bevel:.02,bottom:true});
  k.box(L,.10,.27,[0,4.00,.52],green(.12),{bevel:.015,bottom:true});
  // 익공 wing brackets on the columns, small bearing blocks between them.
  k.slab([[-.55,.10],[.30,.10],[.70,.30],[.62,.37],[.34,.33],[.26,.48],[-.55,.48]],.15,[-L/2,3.62,.62],green(.14),{yaw:-Math.PI/2,bevel:.016});
  if(!k.far)for(let i=1;i<4;i++)k.slab([[-.13,0],[.13,0],[.24,.15],[.24,.21],[-.24,.21],[-.24,.15]],.13,[-L/2+L*i/4,4.05,.52],i===2?green(.12):column(.12),{bevel:.012});
  k.sweep([[-L/2,4.24,.52],[L/2,4.24,.52]],.24,.24,green(.1),{sides:k.far?4:8,cap:false});
  // Curved tile roof with a deep shadowed eave.
  const roof=v=>[lerp(eaveY,ridgeY,.74*v+.26*v*v),lerp(eaveZ,ridgeZ,v)],back=v=>[lerp(eaveY-.35,ridgeY,.74*v+.26*v*v),lerp(backZ,ridgeZ,v)];
  const length=5.0,n=k.far?3:5;
  k.sheet((u,v)=>{const [y,z]=roof(v);return [(u-.5)*L,y,z];},1,n,tile,(u,v)=>[(u-.5)*L,v*length],[0,1,.6]);
  k.sheet((u,v)=>{const [y,z]=back(v);return [(u-.5)*L,y,z];},1,2,tile,(u,v)=>[(u-.5)*L,v*length],[0,1,-.6]);
  k.quad([-L/2,eaveY-.20,eaveZ-.02],[L/2,eaveY-.20,eaveZ-.02],[L/2,eaveY+.01,eaveZ],[-L/2,eaveY+.01,eaveZ],tile,[[-L/2,-1],[L/2,-1],[L/2,-.01],[-L/2,-.01]],[0,0,1]);
  k.quad([-L/2,eaveY-.32,eaveZ-.09],[L/2,eaveY-.32,eaveZ-.09],[L/2,eaveY-.20,eaveZ-.07],[-L/2,eaveY-.20,eaveZ-.07],column(.05),undefined,[0,0,1]);
  k.quad([-L/2,eaveY-.31,eaveZ-.10],[L/2,eaveY-.31,eaveZ-.10],[L/2,4.56,.45],[-L/2,4.56,.45],rafter(.10),[[-L/2,0],[L/2,0],[L/2,1],[-L/2,1]],[0,-1,.2]);
  if(!k.far){
    const pitch=.35,rows=L/pitch;
    for(let i=0;i<rows;i++){ // Round end tiles stand proud of the eave and scallop its outline.
      const x=-L/2+(i+.5)*pitch,z=eaveZ+.035,disc=Array.from({length:8},(_,j)=>{const a=j*Math.PI/4+Math.PI/8;return [x+.088*Math.sin(a),eaveY+.015+.088*Math.cos(a),z];});
      for(let j=1;j<7;j++)k.tri(disc[0],disc[j],disc[j+1],capTile,undefined,[0,0,1]);
      const arc=[-1,-.4,.4,1].map(s=>s*1.35);
      for(let j=0;j<3;j++){const p=(a,v)=>{const [y,zz]=roof(v);return [x+.088*Math.sin(a),y+.015+.088*Math.cos(a),v?zz:z];};
        k.quad(p(arc[j],0),p(arc[j+1],0),p(arc[j+1],.16),p(arc[j],.16),capTile,undefined,[Math.sin((arc[j]+arc[j+1])/2),1,0]);}
      if(i%2===0){const cx=-L/2+(i+.5)*L/rows; // Round rafters below, painted ends towards the court.
        k.sweep([[cx,4.50,.30],[cx,eaveY-.42,eaveZ-.16]],.115,.115,green(.13),{sides:6,lift:-.09,bottom:true});}
    }
  }
  // White lime ridge under a row of dark cover tiles: the palace finish.
  k.box(L,.40,.32,[0,ridgeY+.13,ridgeZ],plaster,{bevel:.02});
  k.sweep([[-L/2,ridgeY+.32,ridgeZ],[L/2,ridgeY+.32,ridgeZ]],.30,.17,capTile,{sides:k.far?4:8,cap:false,bottom:true});
  // Lamplit rear wall: dressed stone below, slatted windows and plaster above.
  k.quad([-L/2,f,-4.9],[L/2,f,-4.9],[L/2,1.75,-4.9],[-L/2,1.75,-4.9],paint('#7d766c','stone',.22),undefined,[0,0,1]);
  k.quad([-L/2,1.75,-4.9],[L/2,1.75,-4.9],[L/2,3.75,-4.9],[-L/2,3.75,-4.9],lattice(-.42),[[0,0],[3,0],[3,2],[0,2]],[0,0,1]);
  k.box(L,.20,.18,[0,1.80,-4.83],column(.24),{bevel:.015});
  k.box(L,.26,.18,[0,3.86,-4.83],green(.2),{bevel:.015,bottom:true});
  k.box(.30,3.1,.26,[-L/2,2.25,-4.80],column(.24),{bevel:.02});
  k.quad([-L/2,3.98,.36],[L/2,3.98,.36],[L/2,4.60,.36],[-L/2,4.60,.36],paint('#3b2b25','timber',.10),undefined,[0,0,1]);
  k.quad([-L/2,4.0,-4.9],[L/2,4.0,-4.9],[L/2,4.0,.5],[-L/2,4.0,.5],paint('#3a2c27','timber',.16),undefined,[0,-1,0]);
}

// ---- Halls ---------------------------------------------------------------------------

/** Roof charts share the same height law, so side and front tiles meet on the hips. */
function roofChart({A,B,y,rise,lift,dip,a,b,vg=1}){
  const w=v=>v<vg?lerp(A,a,v/vg):a,d=v=>lerp(B,b,v);
  const height=(s,v)=>y+rise*(.70*v+.30*v*v)+lift*Math.abs(s)**3.2*Math.max(0,1-v)**1.7;
  const front=(u,v)=>{const s=2*u-1;return [s*w(v),height(s,v),d(v)-dip*(1-s*s)*(1-v)];};
  const side=(u,v,t)=>{const s=2*u-1;return [t*(w(v)-dip*(1-s*s)*(1-v)),height(s,v),s*d(v)];};
  return {front,side,length:Math.hypot(B-b,rise)};
}
function eaves(k,chart,wall,o){
  const {thick=.30,light=.3}=o,n=o.steps??16;
  const edge=[['front',u=>chart.front(u,0),u=>[lerp(-wall.a,wall.a,u),wall.y,wall.b],[0,0,1]],
    ...[-1,1].map(t=>['side',u=>chart.side(u,0,t),u=>[t*wall.a,wall.y,lerp(-wall.b,wall.b,u)],[t,0,0]])];
  for(const [name,line,inner,out] of edge){
    const along=u=>name==='front'?line(u)[0]:line(u)[2],m=name==='front'?n:Math.round(n*.6);
    const drop=(u,y,inset)=>{const p=line(u);return [p[0]-out[0]*inset,p[1]-y,p[2]-out[2]*inset];};
    k.sheet((u,v)=>drop(u,thick*(1-v),.02*(1-v)),m,1,tile,(u,v)=>[along(u),v-1],out);
    k.sheet((u,v)=>drop(u,thick+.24*(1-v),.10),m,1,column(light*.25),(u,v)=>[along(u),v],out);
    k.sheet((u,v)=>{const p=drop(u,thick+.22,.12),q=inner(u);return p.map((x,i)=>lerp(x,q[i],v));},m,3,rafter(light),(u,v)=>[along(u),v],[out[0]*.2,-1,out[2]*.2]);
  }
}
function hipRidge(k,point,{wide=.62,tall=.52,steps=7,from=0,to=1,beasts=0}){
  const path=Array.from({length:steps+1},(_,i)=>{const p=point(lerp(from,to,i/steps));return [p[0],p[1]-.10,p[2]];});
  k.sweep(path,wide,tall,plaster);
  k.sweep(path.map(p=>[p[0],p[1]+tall,p[2]]),wide*.62,.17,capTile);
  // 잡상: a short procession of guardian figures above the corner.
  for(let i=0;i<beasts;i++){
    const p=point(lerp(from,to,.05+.062*i)),y=p[1]+tall+.02,s=i===0?1.15:1;
    k.lathe([[.20*s,0],[.17*s,.34*s],[.11*s,.50*s],[.15*s,.60*s],[.13*s,.75*s],[0,.88*s]],[p[0],y,p[2]],capTile,5,{smooth:false,facet:true});
  }
}
/** Stepped 공포: three tongues climb outward from the wall and carry the eave. */
function bracket(k,x,y,z,yaw,h,light){
  const co=Math.cos(yaw),si=Math.sin(yaw),out=(d,s=0)=>[x+si*d+co*s,z+co*d-si*s];
  for(let i=0;i<3;i++){
    const reach=.55+.48*i,t=h/3.2,yy=y+i*t;
    k.slab([[-.2,.02],[reach*.72,.02],[reach+.42,t*.52],[reach+.28,t*.66],[reach*.72,t*.60],[-.2,t*.60]],.20,[x,yy,z],i%2?column(light*.8):green(light),{yaw:yaw-Math.PI/2});
    const [ax,az]=out(reach*.62);
    k.box(.95+.24*i,t*.30,.17,[ax,yy+t*.72,az],green(light*.9),{bevel:0,yaw,bottom:true});
  }
}
function storey(k,o){
  const {a,b,y,H,bays,leaves,light,brackets,h,sideBays=3,doors=true,inset=.18}=o,top=y+H;
  const low=o.rows===1?4:0,high=low+o.rows;
  const xs=[-a];for(const w of bays)xs.push(xs.at(-1)+w);
  for(const x of xs){
    if(doors)k.box(1.25,.30,1.25,[x,y+.10,b],pale,{bevel:.05});
    k.lathe([[o.r,y+.2],[o.r*1.04,y+H*.4],[o.r*.93,top]],[x,0,b],column(light*.34),k.far?8:10);
  }
  for(let i=0;i<bays.length;i++){
    const x0=xs[i],x1=xs[i+1],glow=light*o.glow[i],zz=b-inset,yy=y+(doors?.36:.08);
    k.quad([x0,yy,zz],[x1,yy,zz],[x1,top-.5,zz],[x0,top-.5,zz],lattice(glow),[[0,low],[leaves[i],low],[leaves[i],high],[0,high]],[0,0,1]);
    if(doors){
      k.box(bays[i],.34,.42,[(x0+x1)/2,y+.17,zz+.05],column(light*.3),{bevel:.03});
      k.box(bays[i],.26,.26,[(x0+x1)/2,y+H*.70,zz+.08],column(light*.38),{bevel:.03,bottom:true});
    }
  }
  const zb=b+.03;
  k.box(2*a+.7,.60,.42,[0,top-.30,zb],beam(light*.42),{bevel:.03,bottom:true});
  k.box(2*a+1.1,.26,.74,[0,top+.12,zb],green(light*.36),{bevel:.03,bottom:true});
  k.quad([-a,top+.2,b-.02],[a,top+.2,b-.02],[a,top+h,b-.02],[-a,top+h,b-.02],paint('#57463a','timber',light*.5),undefined,[0,0,1]);
  for(let i=0;i<brackets;i++)bracket(k,lerp(-a,a,i/(brackets-1)),top+.25,b,0,h-.3,light*.5);
  for(const s of [-1,1]){
    // End walls: columns, lit side doors and a simplified bracket tier.
    for(let i=1;i<=sideBays;i++)k.lathe([[o.r,y+.2],[o.r*.93,top]],[s*a,0,b-2*b*i/sideBays],column(light*.25),7);
    k.quad([s*(a-inset),y,b],[s*(a-inset),y,-b],[s*(a-inset),top-.5,-b],[s*(a-inset),top-.5,b],lattice(light*.45),[[0,low],[sideBays*3,low],[sideBays*3,high],[0,high]],[s,0,0]);
    k.box(.42,.60,2*b,[s*a,top-.30,0],beam(light*.3),{bevel:0,bottom:true});
    k.box(.74,.26,2*b+1,[s*a,top+.12,0],green(light*.3),{bevel:0,bottom:true});
    k.quad([s*a,top+.2,b],[s*a,top+.2,-b],[s*a,top+h,-b],[s*a,top+h,b],paint('#57463a','timber',light*.35),undefined,[s,0,0]);
    const n=Math.max(3,Math.round(brackets*b/a*.8));
    if(!o.plainEnds)for(let i=1;i<n;i++)bracket(k,s*a,top+.25,b-2*b*i/n,s*Math.PI/2,h-.3,light*.3);
  }
  return top+h;
}
const beastCount=5;
function skirtRoof(k,o,wallTop,wall){
  const chart=roofChart(o),n=o.steps??16;
  eaves(k,chart,{a:wall.a,b:wall.b,y:wallTop},o);
  k.sheet(chart.front,n,5,tile,(u,v)=>[chart.front(u,v)[0],v*chart.length],[0,1,.5]);
  for(const t of [-1,1]){
    k.sheet((u,v)=>chart.side(u,v,t),Math.round(n*.6),5,tile,(u,v)=>[chart.side(u,v,t)[2],v*chart.length],[t*.5,1,0]);
    hipRidge(k,v=>{const p=chart.front(1,v);return [t*p[0],p[1],p[2]];},{beasts:o.beasts??0,to:.985});
  }
  const y=o.y+o.rise;
  k.box(2*o.a+.5,.55,.5,[0,y+.12,o.b],plaster,{bevel:.04});
  for(const t of [-1,1])k.box(.5,.55,2*o.b,[t*o.a,y+.12,0],plaster,{bevel:.04});
}
/** 팔작 roof: hipped skirt, upright gable ends, limed ridges and owl-tail finials. */
function hipAndGable(k,o,wallTop,wall){
  const chart=roofChart({...o,b:0}),{vg}=o,n=o.steps??16,g=o.a;
  eaves(k,chart,{a:wall.a,b:wall.b,y:wallTop},o);
  k.sheet((u,v)=>chart.front(u,v*vg),n,4,tile,(u,v)=>[chart.front(u,v*vg)[0],v*vg*chart.length],[0,1,.5]);
  k.sheet((u,v)=>chart.front(u,vg+v*(1-vg)),8,4,tile,(u,v)=>[chart.front(u,vg+v*(1-vg))[0],(vg+v*(1-vg))*chart.length],[0,1,.5]);
  // The rear slope only closes the silhouette under the ridge.
  k.sheet((u,v)=>{const p=chart.front(u,v);return [p[0],p[1],-p[2]];},8,3,tile,(u,v)=>[chart.front(u,v)[0],v*chart.length],[0,1,-.5]);
  for(const t of [-1,1]){
    k.sheet((u,v)=>chart.side(u,v*vg,t),Math.round(n*.6),4,tile,(u,v)=>[chart.side(u,v*vg,t)[2],v*vg*chart.length],[t*.5,1,0]);
    const foot=chart.front(1,vg),peak=chart.front(1,1),x=t*(g-.55);
    k.tri([x,foot[1]-.1,foot[2]],[x,foot[1]-.1,-foot[2]],[x,peak[1],0],paint('#6b3b30','timber'),undefined,[t,0,0]);
    hipRidge(k,v=>{const p=chart.front(1,v);return [t*p[0],p[1],p[2]];},{to:vg,beasts:o.beasts??0});
    hipRidge(k,v=>{const p=chart.front(1,v);return [t*(p[0]-.1),p[1],p[2]];},{from:vg-.03,to:.98,steps:5,wide:.6,tall:.5});
  }
  // The main ridge settles gently at the middle and lifts towards both finials.
  const ridge=Array.from({length:11},(_,i)=>{const s=i/5-1;return [s*(g+.15),o.y+o.rise-.12+.34*o.scale*s*s,0];}),tall=1.02*o.scale;
  k.sweep(ridge,.62,tall,plaster);
  k.sweep(ridge.map(([x,y,z])=>[x,y+tall,z]),.46,.22,capTile);
  const tail=[[-.62,0],[.62,0],[.70,.62],[.46,1.02],[.60,1.46],[.34,1.86],[-.02,1.98],[.10,1.62],[-.06,1.34],[-.52,1.16],[-.70,.60]].map(p=>p.map(v=>v*o.scale));
  for(const t of [-1,1])k.slab(tail.map(([x,y])=>[-t*x,y]),.62,[t*(g+.05),o.y+o.rise+.10,0],capTile);
}
/** Two dressed terraces with cloud-post balustrades and the carved royal ramp between the stairs. */
function terrace(k,{half,front,y,h,back,stair=4.3}){
  const light=.10,stone=paint('#a8a7a0','stone',light),dark=paint('#8d8e8c','stone',light*.7);
  k.box(2*half,h-.24,front-back,[0,y+(h-.24)/2,(front+back)/2],dark,{bevel:.03});
  k.box(2*half+.34,.26,front-back+.34,[0,y+h-.12,(front+back)/2],stone,{bevel:.06});
  k.box(2*half+.2,.24,front-back+.2,[0,y+.10,(front+back)/2],stone,{bevel:.05});
  for(let i=0;i<9;i++)for(const s of [-1,1])k.box(.05,h-.5,.05,[s*lerp(stair+1.4,half-1.4,i/8),y+h/2-.05,front+.005],joint,{bevel:0});
  const span=half-.35-stair,n=Math.round(span/2.55),z=front-.30;
  for(const s of [-1,1]){
    for(let i=0;i<=n;i++){
      const x=s*(stair+span*i/n);
      k.box(.34,1.12,.34,[x,y+h+.55,z],stone,{bevel:.035});
      k.lathe([[.15,0],[.22,.10],[.20,.24],[.08,.40],[0,.45]],[x,y+h+1.10,z],stone,6);
      if(i<n){
        const xx=x+s*span/n/2;
        k.box(span/n-.34,.17,.20,[xx,y+h+.86,z],stone,{bevel:.03,bottom:true});
        k.box(.30,.50,.16,[xx,y+h+.56,z],stone,{bevel:0});
        k.box(span/n-.34,.16,.24,[xx,y+h+.12,z],stone,{bevel:0});
      }
    }
    // Returns along the terrace ends.
    for(let i=1;i<=4;i++)k.box(.34,1.12,.34,[s*(half-.35),y+h+.55,z-i*2.6],stone,{bevel:0});
    k.box(.2,.17,10.4,[s*(half-.35),y+h+.86,z-5.2],stone,{bevel:0,bottom:true});
  }
  const steps=Math.round(h/.21),run=.40,deep=steps*run;
  for(let i=0;i<steps;i++)for(const s of [-1,1]){
    const height=h*(i+1)/(steps+1),z0=front+deep-i*run;
    k.box(2.35,height,run+.02,[s*2.62,y+height/2,z0-run/2],i%2?stone:pale,{bevel:.025});
  }
  const wedge=[[0,0],[deep,0],[deep,.22],[.1,h+.05],[0,h+.05]];
  for(const [x,w,m] of [[0,2.35,pale],[-1.32,.26,stone],[1.32,.26,stone],[-3.95,.36,stone],[3.95,.36,stone]])
    k.slab(wedge.map(([zz,yy])=>[zz,yy*(w>2?.93:1.06)]),w,[x,y,front],m,{yaw:-Math.PI/2,bevel:.03});
  // Low relief on the ramp. Real carving is finer than a headset pixel at this range.
  for(let i=0;i<3;i++){const t=(i+.5)/3.2;k.box(1.75,.07,deep*.22,[0,y+lerp(h,.2,t)*.93+.05,front+deep*t],dark,{pitch:Math.atan2(h,deep),bevel:.03});}
}
function throneHall(k){
  terrace(k,{half:27,front:27,back:-4,y:0,h:1.75});
  terrace(k,{half:23.4,front:20.6,back:-6,y:1.75,h:1.75});
  k.box(39.6,.95,29,[0,3.95,-.2],paint('#a3a29b','stone',.22),{bevel:.06});
  for(let i=0;i<4;i++)k.box(8.4,.24*(4-i),.42,[0,3.5+.12*(4-i),14.5+.42*i],pale,{bevel:.03});
  const y=4.42,bays=[6.2,7,8.4,7,6.2],H=6.0,a=17.4,b=12;
  // The royal bay stays dimmer: approaching targets cross it.
  const wallTop=storey(k,{a,b,y,H,r:.44,bays,leaves:[4,4,4,4,4],rows:3,light:1,glow:[1,.82,.52,.82,1],plainEnds:true,brackets:21,h:2.1});
  skirtRoof(k,{A:22,B:16.6,y:y+H+1.62,rise:4.5,lift:1.45,dip:.75,a:13.7,b:8.5,steps:22,beasts:beastCount,light:.42},wallTop,{a,b});
  const y2=y+H+1.62+4.5+.3,a2=13.4,b2=8.2,bays2=[4.4,5.6,6.8,5.6,4.4];
  const top2=storey(k,{a:a2,b:b2,y:y2,H:2.75,r:.36,bays:bays2,leaves:[5,6,7,6,5],rows:1,light:.8,glow:[.62,.86,.70,.86,.62],plainEnds:true,brackets:17,h:1.95,doors:false});
  hipAndGable(k,{A:18,B:12.8,y:y2+2.75+1.48,rise:8.4,lift:1.5,dip:.7,a:11.7,vg:.5,scale:1.12,steps:20,beasts:beastCount,light:.34},top2,{a:a2,b:b2});
}
/** 근정문: the two-tier gate closes the court behind the player. */
function gate(k){
  terrace(k,{half:12.5,front:8.2,back:-6,y:0,h:1.05,stair:4.3});
  const y=1.05,bays=[5.2,6.4,5.2],a=8.4,b=4.4,H=4.5;
  const wallTop=storey(k,{a,b,y,H,r:.32,bays,leaves:[2,2,2],rows:2,light:.42,glow:[-.5,-.5,-.5],brackets:12,h:1.45,sideBays:2});
  skirtRoof(k,{A:11.5,B:7.5,y:y+H+1.05,rise:2.35,lift:.95,dip:.45,a:7.4,b:3.3,steps:14,beasts:3,light:.26},wallTop,{a,b});
  const y2=y+H+1.05+2.35+.2;
  const top2=storey(k,{a:7.1,b:3.1,y:y2,H:1.75,r:.26,bays:[4.4,5.4,4.4],leaves:[4,5,4],rows:1,light:.34,glow:[.55,.55,.55],brackets:10,h:1.3,doors:false,sideBays:2});
  hipAndGable(k,{A:10,B:5.9,y:y2+1.75+.95,rise:4.3,lift:1.0,dip:.4,a:7.0,vg:.5,scale:.72,steps:14,beasts:3,light:.2},top2,{a:7.1,b:3.1});
}
/** Single-storey council halls whose roofs step up behind the corridors. */
function annex(k){
  const y=1.5,a=9.8,b=5.4,H=4.4;
  // Only the roof, its eaves and the lintel line clear the corridor in front.
  const top=y+H+1.4;
  k.box(2*a,2.6,2*b,[0,top-1.3,0],paint('#4a332b','timber',.10),{bevel:0});
  k.box(2*a+.7,.6,2*b+.7,[0,top-1.9,0],beam(.16),{bevel:0,bottom:true});
  hipAndGable(k,{A:13.2,B:8.8,y:y+H+1.0,rise:5.8,lift:1.1,dip:.5,a:8.6,vg:.5,scale:.85,steps:14,beasts:3,light:.24},top,{a,b});
}

await writeLibrary('palace',{
  rankStone:{make:rankStone,reach:.6},
  silkLantern:{make:silkLantern,reach:.35},
  stoneLantern:{make:stoneLantern,reach:.6},
  bay:{make:corridorBay,reach:2.6,depth:.95},
  hall:{make:throneHall,reach:3.2,depth:.95,only:'far'},
  gate:{make:gate,reach:2.6,depth:.95,only:'far'},
  annex:{make:annex,reach:2.6,depth:.95,only:'far'},
});
