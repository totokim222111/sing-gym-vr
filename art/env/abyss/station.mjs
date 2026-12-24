// Everything people built: the glass dome's frame and furniture, the tunnel, the main station and its submersible.
import {readFileSync} from 'node:fs';
import {add,cross,lerp,paint,seeded,unit} from './kit.mjs';
export const plan=JSON.parse(readFileSync('src/environments/abyss/plan.json','utf8'));
const {floor:F,dome:{r:R,ribs:RIBS,rings:RINGS},tunnel,station}=plan,PI=Math.PI,D=PI/180;
const P={
  rib:paint('#86735a','rib'),dark:paint('#4a443c','rib'),frame:paint('#6d604f','panel'),panel:paint('#8d8f8a','panel'),deep:paint('#3b3f42','panel'),
  steel:paint('#9a968d','metal'),brass:paint('#c39a50','metal'),copper:paint('#b87345','metal'),iron:paint('#55575a','metal'),
  rubber:paint('#16191c','rubber'),hose:paint('#8a6a2c','rubber'),black:paint('#0c0f12','rubber'),
  amber:paint('#ffb45e','lamp',.9),warm:paint('#ffd9a0','lamp',.75),dim:paint('#ffbe74','lamp',.35),screen:paint('#1b2f38','screen',.5),
  canvas:paint('#b79d6c','canvas'),leather:paint('#6d4b31','canvas'),grille:paint('#5d5f60','grille'),glass:paint('#12222b','glass'),
  white:paint('#c8c6bb','panel'),ochre:paint('#b5842f','panel'),leaf:paint('#5f8a3c','leaf'),leaf2:paint('#8aa24a','leaf'),pot:paint('#7b6a58','panel'),
  room:paint('#e9b878','room',.6),ceil:paint('#ffcf8f','room',.9),slab:paint('#6a6459','room',.35),wall:paint('#a28a4c','room',.42),
  window:paint('#ffcf90','window',.8),hull:paint('#77776f','plain'),hullDark:paint('#43474a','plain'),hullPale:paint('#a9a698','plain'),yellow:paint('#c49433','plain'),
};
/** Point of the glass shell. Azimuth in degrees from straight ahead, positive to the right. */
export const shell=(az,el,r=R)=>[r*Math.cos(el*D)*Math.sin(az*D),r*Math.sin(el*D),-r*Math.cos(el*D)*Math.cos(az*D)];
const at=(az,r,y=F)=>({at:[r*Math.sin(az*D),y,-r*Math.cos(az*D)],yaw:-az*D}); // Local +z looks at the player.
const range=(n,f)=>Array.from({length:n},(_,i)=>f(i));

// ---------------------------------------------------------------- dome
const RIB=360/RIBS,isPortal=i=>i===0,isLock=i=>i===RIBS/2;
/** Rolled section carried along the shell. Points are (across, inwards) in metres. */
function bar(k,path,inward,section,m,crease=.9){
  const rings=path.map((p,i)=>{
    const d=unit(add(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)],-1)),n=inward(p),side=unit(cross(d,n));
    return section.map(([x,y])=>add(add(p,side,x),n,y));
  });
  let run=0;const way=path.map((p,i)=>i?run+=Math.hypot(...add(p,path[i-1],-1)):0);
  k.loft(rings,m,{crease,chart:(i,j)=>[way[i],j]});
}
const toCentre=p=>unit(p.map(v=>-v));
const BEAM=[[-.055,-.02],[.055,-.02],[.055,.035],[.018,.05],[.018,.255],[.078,.275],[.078,.305],[-.078,.305],[-.078,.275],[-.018,.255],[-.018,.05],[-.055,.035]];
const SLIM=[[-.045,0],[.045,0],[.045,.05],[.020,.12],[-.020,.12],[-.045,.05]];
/** The ribs of azimuth a to b. */
export function domeFrame(k,from,to){
  for(let i=0;i<RIBS;i++){
    const az=((i*RIB+180)%360)-180;if(az<from||az>=to)continue;
    const low=isPortal(i)?RINGS[0]:isLock(i)?26:.4,n=isPortal(i)||isLock(i)?7:10;
    const path=range(n+1,j=>shell(az,lerp(low,RINGS[3],j/n)));
    bar(k,path,toCentre,BEAM,(ii,j)=>j===0||j===1||j===11||j===10?P.rubber:P.rib);
    for(const el of RINGS.slice(0,3)){ // Node plates.
      const p=shell(az,el,R-.315),s=el>60?.16:.22;
      k.put({at:p,yaw:-az*D,pitch:el*D},k=>{k.box(s*1.35,s,.022,[0,0,0],P.frame,{bevel:.006,bottom:true});
        if(el<40)for(const x of [-.105,.105])for(const y of [-.065,.065])k.put({at:[x,y,.011],pitch:PI/2},k=>k.lathe([[.019,0],[.017,.014],[0,.015]],[0,0,0],P.steel,6));});
    }
    if(!isPortal(i)&&!isLock(i)){ // Cast shoe on the kerb.
      k.put(at(az,R-.20,.06),k=>{
        k.box(.40,.10,.52,[0,.05,0],P.dark,{bevel:.02});k.box(.22,.42,.34,[0,.28,-.02],P.rib,{bevel:.03,taper:.72});
        for(const s of [-1,1]){k.box(.05,.22,.40,[s*.13,.20,0],P.dark,{bevel:.012,taper:.6});for(const z of [-.16,.18])k.lathe([[.028,.10],[.028,.128],[.018,.134],[0,.134]],[s*.17,0,z],P.steel,6);}
      });
      k.put(at(az,9.86,F+.46),k=>{k.box(.40,.05,.16,[0,.05,0],P.dark,{bevel:.012,bottom:true});k.box(.32,.03,.03,[0,.012,.03],P.warm,{bevel:.006,bottom:true});}); // Low lamp that washes the floor.
      if(i%2)k.tube(range(7,j=>shell(az+.95,lerp(2.5,RINGS[0],j/6),R-.06)),.016,P.black,5,[false,false]);
      if(i%4===1||i%4===3)k.put({...at(az,R-.33,1.98)},k=>{ // Junction box with one small lamp.
        k.box(.20,.30,.11,[0,0,0],P.panel,{bevel:.018,bottom:true});k.box(.13,.05,.02,[0,.07,.06],P.deep,{bevel:.006});k.box(.045,.024,.02,[0,-.06,.06],P.amber,{bevel:.004});
        k.rod([0,-.15,0],[0,-.45,-.05],.013,P.black,{sides:5});
      });
    }
  }
  for(const [q,el] of RINGS.entries())for(let i=0;i<RIBS;i++){
    const a=((i*RIB+180)%360)-180;if(a<from||a>=to)continue;
    const n=q<2?3:2;bar(k,range(n+1,j=>shell(a+RIB*j/n,el)),toCentre,q===3?BEAM.map(([x,y])=>[x*1.7,y*1.25]):SLIM.map(([x,y])=>[x*(q?1:1.35),y*(q?1:1.35)]),q===3?P.dark:P.rib);
  }
}
/** Spokes and hatch that close the crown. */
export function crown(k){
  const top=shell(0,81)[1];
  for(let i=0;i<8;i++){const a=(i+.5)*45;bar(k,[shell(a,81),shell(a,86.2)],toCentre,SLIM.map(([x,y])=>[x*.9,y]),P.rib);}
  k.put({at:[0,top+.12,0],pitch:PI},k=>k.lathe([[.70,-.05],[.70,.16],[.60,.24],[.50,.24],[.47,.14],[.22,.12],[.18,.20],[0,.20]],[0,0,0],P.dark,18));
}
/** Kerb, sill and the drain lip round the floor. Gaps are left for the tunnel and the airlock. */
export function kerb(k,from,to){
  const section=[[9.72,F],[9.72,F+.17],[9.78,F+.21],[9.98,F+.23],[10.06,F+.29],[10.44,F+.31]],n=Math.round((to-from)/7.5);
  const rings=range(n+1,i=>{const a=lerp(from,to,i/n);return section.map(([r,y])=>[r*Math.sin(a*D),y,-r*Math.cos(a*D)]);});
  for(let i=0;i<n;i++)for(let j=0;j+1<section.length;j++){
    const q=[rings[i][j],rings[i+1][j],rings[i+1][j+1],rings[i][j+1]],a=lerp(from,to,i/n)*D*9.7,b=lerp(from,to,(i+1)/n)*D*9.7,c=(from+to)/2;
    const up=section[j+1][0]-section[j][0],out=section[j+1][1]-section[j][1],mid=lerp(from,to,(i+.5)/n)*D;
    k.quad(...q,j===0?P.dark:P.frame,[[a,j*.2],[b,j*.2],[b,j*.2+.2],[a,j*.2+.2]],[-out*Math.sin(mid),up,out*Math.cos(mid)]);
  }
}
/** Brass handrail in front of the glass. */
export function rail(k,from,to){
  const r=9.42,n=Math.round((to-from)/5.6),p=a=>[r*Math.sin(a*D),.80,-r*Math.cos(a*D)];
  k.tube(range(n+1,i=>p(lerp(from,to,i/n))),.024,P.brass,7);
  k.tube(range(Math.ceil(n/2)+1,i=>{const q=p(lerp(from,to,i/Math.ceil(n/2)));q[1]=.32;return q;}),.012,P.steel,4);
  const posts=Math.round((to-from)/11.25);
  for(let i=0;i<=posts;i++){const [x,,z]=p(lerp(from,to,i/posts));k.rod([x,F,z],[x,.79,z],.017,P.steel,{sides:6});k.lathe([[.055,F],[.05,F+.02],[.024,F+.03]],[x,0,z],P.brass,8);k.lathe([[.018,.74],[.034,.775],[.018,.80]],[x,0,z],P.brass,7);}
}
/** Low upholstered bench following the wall. */
export function bench(k,from,to){
  const n=Math.max(3,Math.round((to-from)/7)),ring=(r,y,a)=>[r*Math.sin(a*D),y,-r*Math.cos(a*D)];
  const sect=(pts,m,crease=.8)=>k.loft(range(n+1,i=>pts.map(([r,y])=>ring(r,y,lerp(from,to,i/n)))),m,{crease});
  sect([[8.44,.06],[8.42,.12],[8.46,.19],[8.56,.225],[8.94,.225],[9.02,.19],[9.04,.12],[9.02,.06]],P.leather,.5);
  sect([[8.46,.02],[8.46,.06],[9.02,.06],[9.02,.02]],P.frame);
  for(let i=0;i<=n;i+=1.5){const a=lerp(from+1,to-1,i/n);k.put({...at(a,8.74)},k=>{k.box(.06,.25,.40,[0,.125,0],P.dark,{bevel:.012});});}
}

// ---------------------------------------------------------------- furniture
const lampDots=(k,x,y,z,n,step,m=P.amber)=>{for(let i=0;i<n;i++)k.box(.026,.012,.026,[x+i*step,y,z],m,{bevel:.004});};
/** Sloping console with dark screens, dials and a few lit keys. Faces the player with its back; the seat stands on our side. */
export function desk(k,seed=1){
  const rnd=seeded(seed*97);
  const side=[[-.42,0],[.30,0],[.34,.10],[.34,.62],[.42,.74],[.40,.79],[-.02,.96],[-.12,1.20],[-.24,1.22],[-.42,1.02]];
  for(const x of [-1.22,1.22])k.put({at:[x,0,0],yaw:PI/2},k=>k.slab(side.map(([z,y])=>[-z,y]),.05,[0,0,0],P.frame,{bevel:.012}));
  k.put({at:[0,.875,.19],pitch:.385},k=>{ // Desk top.
    k.box(2.40,.035,.47,[0,0,0],P.panel,{bevel:.01});
    for(const [x,w] of [[-.80,.62],[.80,.62]]){k.box(w,.02,.32,[x,.024,-.02],P.black,{bevel:.008});k.box(w-.06,.012,.26,[x,.034,-.02],P.screen,{bevel:.003});}
    for(let i=0;i<5;i++)for(let j=0;j<3;j++)k.box(.052,.018,.045,[-.18+i*.085,.028,-.10+j*.075],rnd()<.16?P.dim:P.deep,{bevel:.008});
    lampDots(k,-.34,.026,.18,3,.05);lampDots(k,.24,.026,.18,4,.05,P.dim);
    for(const x of [.36,.42])k.rod([x,.02,-.06],[x,.09,-.09],.007,P.steel,{sides:5});
  });
  k.put({at:[0,1.085,-.075],pitch:1.17},k=>{ // Upright strip with dials.
    k.box(2.40,.03,.25,[0,0,0],P.deep,{bevel:.008});
    for(let i=0;i<7;i++){const x=-.99+i*.33;k.lathe([[.088,.014],[.088,.034],[.074,.038],[.070,.026]],[x,0,0],P.brass,14);k.lathe([[.071,.026],[0,.027]],[x,0,0],P.glass,14);k.put({at:[x,.031,0],yaw:rnd()*4-2},k=>k.box(.007,.004,.055,[0,0,-.02],P.white,{bevel:0}));}
  });
  k.box(2.40,.86,.03,[0,.45,-.38],P.frame,{bevel:.008});k.box(2.36,.05,.30,[0,.98,-.25],P.frame,{bevel:.015});
  k.box(2.36,.56,.03,[0,.34,.28],P.panel,{bevel:.01});for(const x of [-.6,.6])k.box(.80,.40,.02,[x,.34,.30],P.grille,{bevel:.006});
  // Bent-neck lamp.
  k.tube([[1.0,.98,-.24],[1.0,1.30,-.26],[.96,1.43,-.18],[.90,1.44,-.06]],.010,P.brass,6);
  k.put({at:[.88,1.43,-.02],pitch:.3},k=>{k.lathe([[.025,.05],[.05,.02],[.085,-.05],[.078,-.05],[.04,.01]],[0,0,0],P.brass,12);k.lathe([[.07,-.045],[0,-.046]],[0,0,0],P.warm,10);});
}
export function stool(k){
  k.lathe([[.24,0],[.24,.02],[.05,.05],[.035,.08],[.035,.42]],[0,0,0],P.steel,14);k.lathe([[.0,.42],[.17,.42],[.19,.45],[.19,.49],[.16,.52],[0,.525]],[0,0,0],P.leather,16);
}
/** Brass depth gauge on a cast column: ticks and a needle, no figures. */
export function depthGauge(k){
  k.lathe([[.25,0],[.25,.035],[.19,.06],[.085,.13],[.062,.22],[.055,.80],[.075,.84],[.075,.88],[.05,.90]],[0,0,0],P.brass,16);
  k.put({at:[0,1.20,0],pitch:PI/2-.12},k=>{
    k.lathe([[0,-.10],[.24,-.10],[.31,-.06],[.33,0],[.33,.045],[.305,.065],[.285,.045],[.280,.02]],[0,0,0],P.brass,28);
    k.lathe([[.281,.02],[0,.021]],[0,0,0],paint('#cfc7ae','plain'),28);
    for(let i=0;i<25;i++){const a=-2.3+i*4.6/24,l=i%4?.022:.045;k.put({at:[.255*Math.sin(a),.024,-.255*Math.cos(a)],yaw:-a},k=>k.box(i%4?.005:.009,.003,l,[0,0,l/2],P.black,{bevel:0}));}
    k.put({at:[0,.030,0],yaw:-.75},k=>{k.box(.012,.004,.21,[0,0,-.085],paint('#7d2f1c','plain'),{bevel:0});k.lathe([[.024,0],[.018,.012],[0,.013]],[0,0,0],P.brass,10);});
  });
  k.tube([[0,.9,-.06],[0,.98,-.16],[.0,1.10,-.17]],.03,P.copper,8);k.tube([[.06,.12,0],[.30,.03,.1],[.55,.02,-.2],[.8,.02,-.9]],.018,P.copper,6);
}
/** Long brass telescope in a fork on a pedestal. Points away from the player, upwards. */
export function telescope(k){
  k.lathe([[.30,0],[.30,.05],[.22,.08],[.10,.16],[.075,.30],[.07,.95],[.11,1.0],[.11,1.06],[.05,1.08]],[0,0,0],P.iron,16);
  for(let i=0;i<3;i++)k.put({yaw:i*2.094},k=>k.box(.07,.09,.36,[0,.05,.26],P.iron,{bevel:.02,taper:.7}));
  for(const s of [-1,1]){k.tube([[0,1.06,0],[s*.13,1.12,0],[s*.16,1.24,0],[s*.16,1.40,0]],.024,P.iron,7);k.put({at:[s*.175,1.40,0],roll:PI/2},k=>k.lathe([[0,-.03],[.045,-.03],[.045,.03],[0,.03]],[0,0,0],P.brass,12));}
  k.put({at:[0,1.40,0],pitch:-PI/2+.30},k=>{
    k.lathe([[0,-.62],[.030,-.62],[.036,-.57],[.026,-.55],[.026,-.42],[.045,-.40],[.045,-.10],[.058,-.08],[.062,.0],[.062,.04],[.074,.06],[.074,.60],[.088,.62],[.092,.92],[.102,.94],[.102,.985],[.088,.985],[.084,.93]],[0,0,0],P.brass,18);
    k.lathe([[.086,.95],[0,.955]],[0,0,0],P.glass,16);k.lathe([[.0745,.20],[.080,.21],[.080,.25],[.0745,.26]],[0,0,0],P.iron,16);
    k.rod([.10,-.3,0],[.10,.18,0],.014,P.brass,{sides:7});k.box(.05,.02,.02,[.08,-.2,0],P.brass);k.box(.05,.02,.02,[.08,.1,0],P.brass);
  });
  k.put({at:[.20,1.18,.06],yaw:.4,roll:PI/2},k=>{k.lathe([[.085,-.008],[.095,0],[.085,.008]],[0,0,0],P.brass,14);k.rod([-.08,0,0],[.08,0,0],.006,P.brass,{sides:4});k.rod([0,0,-.08],[0,0,.08],.006,P.brass,{sides:4});});
}
/** Canvas diving dress with a copper helmet, hung on a stand. About 1.9 m tall. */
export function suit(k){
  const cloth=P.canvas,ring=(y,rx,rz,x=0,z=0,n=14)=>range(n,i=>{const a=2*PI*i/n,w=1+.05*Math.sin(a*3+y*9)+.04*Math.sin(a*5-y*14);return [x+rx*w*Math.sin(a),y,z+rz*w*Math.cos(a)];});
  k.lathe([[.34,0],[.34,.04],[.30,.06],[.06,.07]],[0,0,-.08],P.iron,16);k.rod([0,.05,-.12],[0,1.5,-.12],.022,P.iron,{sides:7});
  for(const s of [-1,1]){
    k.loft([ring(.10,.085,.11,s*.13,.03,10),ring(.24,.095,.10,s*.135,.0,10),ring(.34,.088,.095,s*.13,.0,10),ring(.52,.108,.115,s*.125,.01,10),ring(.72,.112,.125,s*.115,0,10),ring(.94,.125,.145,s*.095,0,10)],cloth,{crease:.2,caps:[true,false]});
    k.put({at:[s*.14,.06,.06],yaw:s*.18},k=>{ // Weighted boot.
      k.loft([[.10,-.12],[.115,-.02],[.11,.10],[.07,.19]].map(([w,z])=>[[-w,0,z],[w,0,z],[w*.95,.09,z],[w*.55,.15-.25*Math.max(0,z),z],[-w*.55,.15-.25*Math.max(0,z),z],[-w*.95,.09,z]]),P.leather,{crease:.6});
      k.box(.25,.035,.36,[0,.0,.03],P.iron,{bevel:.01,bottom:true});k.box(.23,.03,.05,[0,.11,.03],P.brass,{bevel:.01,bottom:true});
    });
    // Arm hangs a little away from the body.
    const arm=[[s*.225,1.36,-.01],[s*.31,1.22,0],[s*.345,1.04,.03],[s*.345,.88,.09],[s*.33,.76,.15]];
    k.tube(arm,t=>[.088,.092,.080,.076,.066][Math.round(t*4)],cloth,10);
    k.lathe([[.066,-.02],[.074,-.01],[.074,.02],[.066,.03]],[s*.33,.76,.15],P.brass,12);
    k.put({at:[s*.33,.70,.17],pitch:.3},k=>{k.loft([[.045,.05],[.062,0],[.058,-.06],[.036,-.12]].map(([w,y])=>range(8,i=>{const a=PI*i/4;return [w*.72*Math.sin(a),y,w*Math.cos(a)];})),P.leather,{crease:.2});k.tube([[-s*.02,.0,.05],[-s*.055,-.04,.07],[-s*.05,-.09,.06]],.018,P.leather,6);});
  }
  k.loft([ring(.88,.215,.155),ring(1.0,.205,.15),ring(1.14,.215,.16),ring(1.30,.235,.165),ring(1.42,.21,.15),ring(1.49,.15,.125)],cloth,{crease:.2,caps:[true,false]});
  k.loft([ring(.985,.215,.162),ring(1.03,.215,.162)],P.leather,{caps:[true,true]});k.box(.07,.06,.03,[0,1.005,.168],P.brass,{bevel:.01,bottom:true});
  for(const s of [-1,1])k.box(.13,.16,.05,[s*.10,.90,.165],P.iron,{bevel:.015,bottom:true}); // Lead weights.
  k.lathe([[.245,1.40],[.250,1.42],[.20,1.50],[.155,1.525],[.150,1.56]],[0,0,0],P.copper,20,{squash:.86});
  for(let i=0;i<8;i++){const a=i*PI/4+.39;k.lathe([[.014,0],[.014,.018],[0,.02]],[.225*Math.sin(a),1.45,.225*.86*Math.cos(a)],P.brass,6);}
  k.lathe([[.150,1.555],[.165,1.57],[.165,1.585],[.152,1.60],[.176,1.66],[.186,1.73],[.176,1.81],[.140,1.875],[.075,1.912],[0,1.922]],[0,0,0],P.copper,22);
  const port=(yaw,pitch,r)=>k.put({at:[0,1.735,0],yaw,pitch},k=>k.put({at:[0,0,.165],pitch:PI/2},k=>{k.lathe([[r*1.28,-.02],[r*1.28,.018],[r*1.05,.034],[r,.022]],[0,0,0],P.brass,16);k.lathe([[r,.012],[0,.018]],[0,0,0],P.glass,14);
    for(let i=0;i<3;i++)k.box(.008,.008,r*2.1,[(i-1)*r*.55,.036,0],P.brass,{bevel:0,bottom:true});for(let i=0;i<6;i++){const a=i*PI/3;k.lathe([[.009,.016],[.009,.036],[0,.037]],[r*1.17*Math.sin(a),0,r*1.17*Math.cos(a)],P.steel,5);}}));
  port(0,0,.068);port(1.35,0,.050);port(-1.35,0,.050);port(0,-.95,.040);
  k.put({at:[0,1.80,-.15],pitch:-.7},k=>k.lathe([[.032,0],[.032,.05],[.042,.055],[.042,.08],[.02,.085]],[0,0,0],P.brass,10));
  k.tube([[0,1.86,-.20],[.04,1.90,-.32],[.20,1.55,-.42],[.32,.85,-.40],[.45,.18,-.35],[.62,.03,-.12],[.55,.03,.25],[.75,.03,.42]],.022,P.hose,7);
}
/** Coil of hose; flat on the floor or hung up by its owner's `put`. */
export function coil(k,r=.34,turns=4,m=P.hose){
  const n=turns*13;k.tube(range(n+1,i=>{const a=i/13*2*PI,q=r+.030*Math.sin(i*.9)+.018*(i%26>13?1:-1);return [q*Math.sin(a),.030+i/n*turns*.048,q*Math.cos(a)];}),.026,m,6);
}
/** Air bottle with its valve. */
function bottle(k,m,h=.86){
  k.lathe([[.0,0],[.085,0],[.098,.03],[.098,h-.16],[.082,h-.07],[.038,h-.02],[.030,h+.02]],[0,0,0],m,12);
  k.lathe([[.030,h],[.030,h+.05],[.020,h+.06],[0,h+.06]],[0,0,0],P.brass,8);k.rod([-.06,h+.03,0],[.06,h+.03,0],.012,P.brass,{sides:6});k.lathe([[.102,h*.34],[.106,h*.35],[.106,h*.40],[.102,h*.41]],[0,0,0],P.iron,12);
}
function helmet(k,m=P.copper){
  k.lathe([[.15,0],[.17,.02],[.17,.05],[.150,.06],[.172,.13],[.180,.20],[.165,.28],[.12,.345],[.05,.375],[0,.378]],[0,0,0],m,16);
  k.put({at:[0,.20,.155],pitch:PI/2},k=>{k.lathe([[.088,-.02],[.088,.018],[.072,.030],[.068,.02]],[0,0,0],P.brass,14);k.lathe([[.068,.012],[0,.016]],[0,0,0],P.glass,12);});
  for(const s of [-1,1])k.put({at:[s*.155,.20,.03],roll:-s*PI/2},k=>{k.lathe([[.062,0],[.062,.03],[.050,.036],[.048,.026]],[0,0,0],P.brass,10);k.lathe([[.048,.022],[0,.024]],[0,0,0],P.glass,8);});
}
/** Rack bay: bottles below, helmets on the shelf, gear on hooks. Origin on the floor, +z to the room. */
export function rack(k,seed){
  const r=seeded(seed),w=2.3,h=2.35;
  for(const x of [-w/2,0,w/2]){k.box(.06,h,.08,[x,h/2,-.26],P.frame,{bevel:.012});k.box(.06,h,.06,[x,h/2,.24],P.frame,{bevel:.012});}
  for(const y of [.10,1.18,1.78,h])k.box(w+.06,.045,.56,[0,y,-.01],y===.10?P.grille:P.frame,{bevel:.010,bottom:true});
  k.box(w,h,.03,[0,h/2,-.31],P.deep,{bevel:.005});
  for(let i=0;i<8;i++){const x=-w/2+.17+i*.28;if(i===5&&seed%2)continue;k.put({at:[x,.12,-.02],yaw:r()*3},k=>bottle(k,[P.ochre,P.white,P.panel,P.ochre][Math.floor(r()*4)],.80+.07*(i%2)));}
  k.box(w,.03,.03,[0,.62,.24],P.steel,{bevel:.006,bottom:true});
  for(let i=0;i<4;i++)k.put({at:[-w/2+.32+i*.56,1.205,0],yaw:(r()-.5)*.6},k=>helmet(k,i%3===1?P.brass:P.copper));
  for(let i=0;i<4;i++){const x=-w/2+.36+i*.54;if(i===2){k.put({at:[x,1.80,0]},k=>coil(k,.18,3,P.rubber));continue;}
    k.box(.42,.30+.10*r(),.40,[x,1.98,-.02],[P.panel,P.ochre,P.canvas][i%3],{bevel:.03});k.box(.12,.03,.02,[x,1.98,.19],P.steel,{bevel:.005});}
}
/** Round pressure door in its bulkhead, pipes and the lamp over it. Origin on the floor, +z to the room. */
export function airlock(k){
  const c=1.36,n=32;
  // Bulkhead skin with a round opening, following the vault above.
  const top=x=>Math.min(4.62,Math.sqrt(Math.max(.1,9.6*9.6-x*x-8.6*8.6)))+.1;
  const edge=a=>{const dx=Math.sin(a),dy=Math.cos(a);let t=.1;while(t<6&&Math.abs(dx*t)<3.86&&c+dy*t>0&&c+dy*t<top(dx*t))t+=.02;return [dx*t,c+dy*t];};
  for(let i=0;i<48;i++){const a=2*PI*i/48,b=2*PI*(i+1)/48,[x0,y0]=edge(a),[x1,y1]=edge(b),q=[[1.40*Math.sin(a),c+1.40*Math.cos(a),0],[1.40*Math.sin(b),c+1.40*Math.cos(b),0],[x1,y1,0],[x0,y0,0]];k.quad(...q,P.frame,q.map(p=>[p[0]+20,p[1]]),[0,0,1]);}
  k.put({at:[0,c,0],pitch:PI/2},k=>{
    k.lathe([[1.52,0],[1.52,.14],[1.46,.20],[1.24,.20],[1.18,.14],[1.18,-.06]],[0,0,0],P.frame,n);
    k.lathe([[1.19,-.05],[1.17,.05],[1.10,.10],[.80,.17],[.74,.17],[.70,.13],[.36,.15],[0,.15]],[0,0,0],P.panel,n); // Dished door leaf.
  });
  for(let i=0;i<8;i++){const a=i*PI/4+PI/8;k.put({at:[0,c,0],roll:-a},k=>{k.box(.15,.32,.10,[0,1.22,.23],P.iron,{bevel:.025,bottom:true});k.box(.07,.52,.05,[0,.90,.20],P.steel,{bevel:.012,bottom:true});k.put({at:[0,1.31,.28],pitch:PI/2},k=>k.lathe([[.035,0],[.035,.03],[0,.032]],[0,0,0],P.brass,6));});}
  k.put({at:[0,c,.14],pitch:PI/2},k=>{ // Handwheel.
    k.lathe([[.13,0],[.13,.05],[.06,.08],[.05,.20],[.07,.21],[.07,.25],[0,.26]],[0,0,0],P.iron,14);
    k.tube(range(21,i=>[.40*Math.sin(i*PI/10),.22,.40*Math.cos(i*PI/10)]),.026,P.brass,8,[false,false]);for(let i=0;i<5;i++)k.rod([0,.22,0],[.40*Math.sin(i*1.2566),.22,.40*Math.cos(i*1.2566)],.016,P.brass,{sides:6});});
  k.put({at:[0,c+.88,.17],pitch:PI/2},k=>{k.lathe([[.125,-.02],[.125,.02],[.10,.035],[.095,.02]],[0,0,0],P.brass,16);k.lathe([[.095,.012],[0,.014]],[0,0,0],P.glass,14);});
  for(const y of [.62,2.05])k.put({at:[-1.32,y,.20]},k=>{k.box(.46,.16,.10,[-.05,0,0],P.iron,{bevel:.03,bottom:true});k.lathe([[.06,-.16],[.06,.16],[0,.17]],[-.26,0,.03],P.steel,10);});
  // Ribs, pipes and valves on the bulkhead.
  for(const s of [-1,1]){
    k.box(.16,3.6,.16,[s*2.0,1.8,.05],P.rib,{bevel:.03});k.box(.12,2.9,.12,[s*3.55,1.4,.05],P.rib,{bevel:.03});
    for(const [i,x,r,m] of [[0,2.42,.060,P.copper],[1,2.62,.045,P.steel],[2,2.82,.075,P.iron],[3,3.06,.035,P.brass]]){
      const h=[2.9,3.05,2.75,2.55][i];k.tube([[s*x,.0,.16],[s*x,h-.25,.16],[s*(x-.08),h-.04,.16],[s*(x-.28),h,.16],[s*1.9,h+.12-.03*i,.16]],r,m,8);
      for(const y of [.5,1.7])k.box(.02+r*2.6,.05,.06,[s*x,y,.14],P.dark,{bevel:.01,bottom:true});
    }
    k.put({at:[s*2.42,1.25,.24],pitch:PI/2},k=>{k.lathe([[.03,0],[.03,.08],[0,.09]],[0,0,0],P.brass,8);k.tube(range(13,i=>[.095*Math.sin(i*PI/6),.075,.095*Math.cos(i*PI/6)]),.012,P.brass,5,[false,false]);k.rod([-.09,.075,0],[.09,.075,0],.009,P.brass,{sides:4});});
    k.put({at:[s*2.82,1.72,.24],pitch:PI/2},k=>{k.lathe([[.10,-.02],[.10,.04],[.085,.05],[.08,.035]],[0,0,0],P.brass,14);k.lathe([[.08,.036],[0,.037]],[0,0,0],P.white,12);});
    k.box(.42,.58,.14,[s*1.72+s*.9*0,2.95,.10],P.panel,{bevel:.02,bottom:true});k.box(.05,.03,.03,[s*1.72,3.10,.18],P.amber,{bevel:.006});
  }
  k.box(1.20,.10,.30,[0,3.10,.16],P.dark,{bevel:.03,bottom:true}); // Lamp under its hood.
  k.put({at:[0,3.0,.20],roll:PI/2},k=>k.lathe([[0,-.40],[.05,-.38],[.055,-.30],[.055,.30],[.05,.38],[0,.40]],[0,0,0],P.warm,10));
  for(let i=0;i<5;i++)k.tube([[-.36+i*.18,3.06,.13],[-.36+i*.18,2.93,.17],[-.36+i*.18,2.93,.24],[-.36+i*.18,3.06,.29]],.007,P.steel,4);
  k.box(2.6,.06,.60,[0,.02,.34],P.grille,{bevel:.015});k.box(2.6,.03,.08,[0,.05,.62],P.ochre,{bevel:.006});
}
export function toolTrolley(k){
  for(const x of [-.36,.36])for(const z of [-.22,.22]){k.rod([x,.08,z],[x,.82,z],.014,P.steel,{sides:6});k.put({at:[x,.05,z],roll:PI/2},k=>k.lathe([[0,-.018],[.05,-.018],[.05,.018],[0,.018]],[0,0,0],P.rubber,10));}
  for(const y of [.22,.52,.80]){k.box(.78,.02,.50,[0,y,0],P.panel,{bevel:.006,bottom:true});for(const z of [-.24,.24])k.box(.78,.05,.012,[0,y+.03,z],P.frame,{bevel:0,bottom:true});}
  k.put({at:[-.16,.82,.02],yaw:.3},k=>helmet(k,P.brass));k.box(.26,.16,.20,[.20,.90,-.05],P.ochre,{bevel:.02});k.tube([[.12,.985,-.05],[.14,1.03,-.05],[.26,1.03,-.05],[.28,.985,-.05]],.010,P.iron,5);
  k.put({at:[.05,.545,0]},k=>coil(k,.17,3,P.rubber));k.put({at:[-.2,.24,0]},k=>bottle(k,P.white,.24));
}
/** Specimen table: a shallow glass case with shells and a chart under a lamp. */
export function table(k){
  k.box(1.70,.06,.80,[0,.80,0],P.frame,{bevel:.015,bottom:true});for(const x of [-.76,.76])for(const z of [-.32,.32])k.box(.06,.78,.06,[x,.39,z],P.dark,{bevel:.012});
  k.box(1.60,.03,.10,[0,.22,0],P.dark,{bevel:.01,bottom:true});k.box(.92,.008,.62,[-.30,.836,0],paint('#b9ac8a','plain'),{bevel:0});
  for(let i=0;i<5;i++)k.tube(range(6,j=>[-.72+j*.17,.842,-.24+i*.10+.035*Math.sin(j*1.3+i*.7)]),.0025,P.deep,3,[false,false]);
  k.put({at:[.50,.83,.0]},k=>{k.box(.50,.02,.62,[0,.01,0],P.deep,{bevel:.005});k.lathe([[.10,.02],[.085,.07],[.03,.11],[0,.115]],[-.1,0,-.14],P.white,11);k.put({at:[.09,.05,.10],roll:1.3},k=>k.lathe([[0,-.10],[.05,-.05],[.06,0],[.035,.06],[0,.13]],[0,0,0],P.canvas,9));});
  k.put({at:[-.62,.84,.22],roll:PI/2},k=>k.lathe([[0,0],[.028,0],[.028,-.34],[0,-.34]],[0,.028,0],P.white,8));
  k.lathe([[.06,.83],[.06,.86],[.012,.87]],[.16,0,-.28],P.brass,10);k.tube([[.16,.86,-.28],[.16,1.22,-.28],[.12,1.32,-.18],[.04,1.33,-.06]],.009,P.brass,6);
  k.put({at:[.02,1.32,-.03]},k=>{k.lathe([[.02,.05],[.05,.02],[.10,-.05],[.092,-.05],[.04,.01]],[0,0,0],P.brass,12);k.lathe([[.085,-.045],[0,-.046]],[0,0,0],P.warm,10);});
}

// ---------------------------------------------------------------- tunnel
const {half:H,spring:S}=tunnel;
/** Tunnel section from the right foot over the crown to the left foot. */
export const arch=(n,r=H,foot=F)=>[[r,foot],...range(n+1,i=>{const a=PI*i/n;return [r*Math.cos(a),S+r*Math.sin(a)];}),[-r,foot]];
export function hoop(k,z,lod){
  const pts=arch([18,12,8][lod]).map(([x,y])=>[x,y,z]),inward=p=>p[1]<S+.01?[-Math.sign(p[0]),0,0]:unit([-p[0],S-p[1],0]);
  bar(k,pts,inward,lod?[[-.055,0],[.055,0],[.055,.15],[-.055,.15]]:[[-.045,0],[.045,0],[.045,.03],[.014,.04],[.014,.13],[.058,.145],[.058,.17],[-.058,.17],[-.058,.145],[-.014,.13],[-.014,.04],[-.045,.03]],P.rib,.86);
  for(const s of [-1,1]){
    k.box(.24,.34,.30,[s*(H-.10),F+.17,z],P.dark,{bevel:.03,taper:.8});
    k.box(.03,.05,lod?.22:.16,[s*(H-.235),F+.20,z],P.dim,{bevel:.006,bottom:true}); // Low lamp, turned to the floor.
    if(!lod)k.box(.06,.025,.24,[s*(H-.25),F+.245,z],P.dark,{bevel:.008,bottom:true});
  }
}
export function tunnelRuns(k){
  const {from,to}=tunnel,cuts=[from,-24,-46,to];
  for(let c=0;c<3;c++){
    const z0=cuts[c],z1=cuts[c+1],mid=(z0+z1)/2,l=z0-z1;k.lod=c;
    for(const deg of [38,90,142]){const a=deg*D,x=H*Math.cos(a),y=S+H*Math.sin(a);k.put({at:[x,y,mid],roll:a-PI/2},k=>k.box(.07,.10,l,[0,-.05,0],P.rib,{bevel:.012,bottom:true}));}
    for(const s of [-1,1]){
      k.box(.05,.09,l,[s*(H-.04),S,mid],P.rib,{bevel:.012,bottom:true});k.box(.20,.16,l,[s*(H-.10),F+.08,mid],P.frame,{bevel:.03});
      k.rod([s*(H-.34),.76,z0],[s*(H-.34),.76,z1],.022,P.brass,{sides:7});
      if(c<2)for(let z=z0-1.2;z>z1;z-=3.7)k.rod([s*(H-.34),F,z],[s*(H-.34),.76,z],.014,P.steel,{sides:5});
    }
  }
  k.lod=0;
}
/** Heavy collar where the tunnel leaves the dome, with the plate that closes the bay around it. */
export function portal(k){
  const n=22,z0=-8.98,z1=-10.35;
  const sect=[[3.42,z1],[3.42,z0-.08],[3.50,z0],[3.84,z0],[3.92,z0-.08],[3.92,-9.75]];
  const rings=arch(n,1).map(([x,y],i)=>sect.map(([r,z])=>[x*r,i===0||i===n+2?F:S+(y-S)*r,z]));
  let run=0;const way=rings.map((r,i)=>i?run+=Math.hypot(...add(r[2],rings[i-1][2],-1)):0);
  for(let i=0;i+1<rings.length;i++)for(let j=0;j+1<sect.length;j++){
    const q=[rings[i][j],rings[i+1][j],rings[i+1][j+1],rings[i][j+1]],m=q.reduce((s,p)=>add(s,p,.25),[0,0,0]),rad=[m[0],Math.max(0,m[1]-S)],l=Math.hypot(...rad);
    const away=[-1,-1,0,1,1][j],forth=[0,1,1,1,0][j]; // Reveal, chamfer, face, chamfer, outside.
    k.quad(...q,j===2?P.rib:P.frame,[[way[i],j],[way[i+1],j],[way[i+1],j+1],[way[i],j+1]],[rad[0]/l*away,rad[1]/l*away,forth]);
  }
  // Spandrel plate, out to the two ribs and up to the first ring.
  const az=RIB,el=RINGS[0];
  const rim=t=>{ // The bay's outline by the same way run as the arch.
    const u=t*2-1,s=Math.sign(u)||1,a=Math.abs(u);
    if(a>.52){const e=lerp(el,.4,(a-.52)/.48);return shell(-s*az,e,R-.05);}
    return shell(-s*az*a/.52,el,R-.05);
  };
  const out=arch(n,3.88);
  for(let i=0;i+1<out.length;i++){
    const f=i/(out.length-1),g=(i+1)/(out.length-1),z=p=>-Math.sqrt(Math.max(1,(R-.05)**2-p[0]**2-p[1]**2));
    // Rows of their own away from both edges: a corner inside a rib would bake the whole plate black.
    const row=(p,q,t)=>{const m=[lerp(p[0],q[0],t),lerp(p[1],q[1],t)];return [...m,z(m)];},a=out[i],b=out[i+1],c=rim(g),d=rim(f),T=[0,.16,.5,.84,1];
    for(let s=0;s<4;s++){const q=[row(a,d,T[s]),row(b,c,T[s]),row(b,c,T[s+1]),row(a,d,T[s+1])];k.quad(...q,P.panel,q.map(p=>[p[0]+20,p[1]]),[0,0,1]);}
  }
  for(let i=1;i<n+2;i+=2){const [x,y]=arch(n,3.67)[i];k.put({at:[x,y,z0],pitch:PI/2},k=>k.lathe([[.034,0],[.034,.022],[.022,.03],[0,.03]],[0,0,0],P.steel,6));}
  // Drop-gate housing over the arch, two pilot lamps at its ends.
  k.put({at:[0,4.93,-8.86]},k=>{k.box(2.5,.34,.42,[0,.06,-.08],P.panel,{bevel:.05,bottom:true});k.box(2.1,.03,.02,[0,.06,.14],P.deep,{bevel:0});for(const s of [-1,1]){k.box(.12,.05,.03,[s*1.02,-.04,.14],P.dim,{bevel:.008,bottom:true});k.rod([s*.7,.2,-.1],[s*.7,.7,-.05],.05,P.iron,{sides:8});}});
}

// ---------------------------------------------------------------- main station at the end of the tunnel
function shrub(k,h,seed,n=16){
  const r=seeded(seed);for(let i=0;i<n;i++){const a=r()*6.28,l=h*(.6+.5*r()),out=.35+.5*r(),b=[Math.sin(a)*l*out,l,Math.cos(a)*l*out],w=.10*h,s=[Math.cos(a)*w,0,-Math.sin(a)*w],m=[b[0]*.45,l*.62,b[2]*.45];
    k.tri([0,.1,0],add(m,s),b,i%3?P.leaf:P.leaf2);k.tri([0,.1,0],b,add(m,s,-1),i%3?P.leaf:P.leaf2);}
}
export function mainStation(k){
  const {z:Z,y:Y,r:Q}=station,half=(y,r=Q)=>Math.sqrt(Math.max(0,r*r-(y-Y)**2));
  const c=(r,a,y)=>[r*Math.sin(a),y,Z-r*Math.cos(a)],front=range(25,i=>PI/2+i*PI/24); // The half that faces us: a from 90 to 270 degrees.
  const arcBand=(r0,y0,r1,y1,m,n=24,a0=PI/2,a1=PI*1.5)=>{for(let i=0;i<n;i++){const a=lerp(a0,a1,i/n),b=lerp(a0,a1,(i+1)/n),q=[c(r0,a,y0),c(r0,b,y0),c(r1,b,y1),c(r1,a,y1)],mid=(a+b)/2,dr=r1-r0,dy=y1-y0;
    k.quad(...q,m,q.map((_,v)=>[(v===0||v===3?a:b)*r0,v<2?0:Math.hypot(dr,dy)]),[dy*Math.sin(mid),-dr,-dy*Math.cos(mid)]);}};
  // Decks: a bright soffit, a thin dark edge, a rail; the core tower stands behind them.
  for(const [y,inset,open] of [[3.6,1.0,6.6],[9.2,1.4,7.4],[14.4,1.8,99]]){
    const r=half(y)-inset;
    arcBand(open>20?0:open,y-.45,r,y-.45,P.ceil,24);arcBand(r,y-.45,r+.05,y+.10,P.slab,24);arcBand(r+.02,y+1.0,r+.02,y+1.08,P.hullDark,24);
    for(let i=0;i<13;i++){const a=PI/2+(i+.5)*PI/13,p=c(r,a,y);k.box(.07,1,.07,[p[0],y+.55,p[2]],P.hullDark,{bevel:0});}
    for(let i=0;i<11;i++){const a=PI/2+(i+.5)*PI/11,p=c(r-2.2,a,y);k.rod([p[0],y-5.3,p[2]],[p[0],y-.4,p[2]],.16,P.wall,{sides:5});}
  }
  arcBand(6.5,Y,6.5,17.5,P.wall,12);
  for(let j=0;j<4;j++)for(let i=0;i<7;i++){const a=PI*.62+(i+.5)*PI*.76/7,p=c(6.56,a,0);if(j===0&&i>1&&i<5)continue;k.put({at:[p[0],1.1+j*4.6-(j?.6:0),p[2]],yaw:PI-a},k=>k.box(1.25,1.9,.12,[0,0,0],P.window,{bevel:0,bottom:true}));}
  // A lit wall closes the rooms, so the reef does not show through the station.
  for(let i=0;i<20;i++){const a=PI*i/20,b=PI*(i+1)/20,r=Q-.9,at=a=>[r*Math.cos(a),Y+r*Math.sin(a),Z+.4];k.tri([0,Y,Z+.4],at(a),at(b),paint(i%2?'#7c652e':'#6f5a2a','room',.17),undefined,[0,0,1]);}
  // Garden on the ground floor and planters along the decks. Low and dark in the middle, where the notes come from.
  const rnd=seeded(17);
  for(let i=0;i<26;i++){const a=PI/2+rnd()*PI,s=Math.sin(a);if(Math.abs(s)<.22)continue;const r=10+rnd()*8,p=c(r,a,0);k.put({at:[p[0],Y+.4,p[2]]},k=>shrub(k,2.2+2.6*rnd(),i+3,12));}
  for(const [y,ins] of [[3.6,1.7],[9.2,2.1]])for(let i=0;i<9;i++){const a=PI/2+(i+.35+.3*rnd())*PI/9,p=c(half(y)-ins,a,0);k.put({at:[p[0],y+.1,p[2]]},k=>{k.box(1.1,.5,.6,[0,.25,0],P.pot,{bevel:0});shrub(k,1.3+.8*rnd(),i*7+y|0,9);});}
  // Shell ribs, rings and the plinth.
  const N=20;
  for(let i=0;i<N;i++){const a=PI/2+(i+.5)*PI/N,n=9;const path=range(n+1,j=>{const e=j/n*83*D;return [Q*Math.cos(e)*Math.sin(a),Y+Q*Math.sin(e),Z-Q*Math.cos(e)*Math.cos(a)];});
    bar(k,path,p=>unit([-p[0],Y-p[1],Z-p[2]]),[[-.16,-.12],[.16,-.12],[.13,.34],[-.13,.34]],P.hull,.8);}
  for(const e of [17,34,52,70,83]){const n=e>60?14:20,r=Q*Math.cos(e*D),y=Y+Q*Math.sin(e*D);bar(k,range(n+1,i=>c(r,PI/2+PI*i/n,y)),p=>unit([-p[0],Y-p[1],Z-p[2]]),[[-.13,-.10],[.13,-.10],[.1,.26],[-.1,.26]],P.hull,.8);}
  arcBand(Q+.5,Y-1.2,Q+.5,Y+.9,P.hull,28);arcBand(Q+.5,Y+.9,Q-.4,Y+1.2,P.hullPale,28);arcBand(Q+1.8,Y-3.5,Q+1.8,Y-1.2,P.hullDark,28);arcBand(Q+1.8,Y-1.2,Q+.5,Y-1.2,P.hullDark,28);
  for(let i=0;i<16;i++){const a=PI/2+(i+.5)*PI/16;if(Math.abs(Math.sin(a))<.24)continue;const p=c(Q+.56,a,0);k.put({at:[p[0],Y-.1,p[2]],yaw:PI-a},k=>k.box(1.1,.34,.10,[0,0,0],P.window,{bevel:0,bottom:true}));}
  // Entrance lock that receives the tunnel.
  k.put({at:[0,0,Z+Q-1.2]},k=>{
    const ring=(r,z)=>arch(12,r,Y-1).map(([x,y])=>[x,y,z]);
    k.loft([ring(3.6,2.5),ring(4.7,2.4),ring(4.9,1.9),ring(4.9,-1.4)],P.hull,{caps:[false,false],crease:.8});
    k.put({at:[0,0,2.0]},k=>{const p=arch(12,3.62);for(let i=0;i+1<p.length;i++)k.tri([0,1,0],[...p[i],0],[...p[i+1],0],P.hullDark,undefined,[0,0,1]);k.box(2.7,2.9,.2,[0,1.2,.05],P.hullPale,{bevel:.05});k.box(.06,2.9,.06,[0,1.2,.17],P.black,{bevel:0});for(const s of [-1,1])k.box(.5,.32,.06,[s*.62,1.75,.17],P.window,{bevel:0});k.box(3.3,.10,.10,[0,2.86,.16],P.dim,{bevel:0,bottom:true});});
  });
  // Mast, dishes and lamps on the crown.
  k.put({at:[0,Y+Q-.4,Z]},k=>{
    k.lathe([[3.2,-.2],[3.0,.8],[1.5,1.4],[1.2,3.2],[0,3.3]],[0,0,0],P.hull,14);k.rod([0,3,0],[0,14.5,0],.30,P.hullPale,{r1:.08,sides:6});
    for(const [y,w] of [[6,4.4],[8.8,3.2],[11.2,2.0]]){k.box(w,.16,.16,[0,y,0],P.hull,{bevel:0,bottom:true});for(const s of [-1,1])k.rod([s*w/2,y,0],[0,y+1.6,0],.05,P.hull,{sides:4});}
    k.put({at:[1.0,5.0,.8],pitch:1.0,yaw:.5},k=>k.lathe([[0,0],[.9,.18],[1.3,.5],[1.2,.52],[0,.12]],[0,0,0],P.hullPale,12));k.box(.24,.24,.24,[0,14.6,0],P.amber,{bevel:0,bottom:true});
    for(const s of [-1,1])for(const f of [-1,1])k.rod([s*9,-4.2,f*2],[0,9,0],.04,P.hullDark,{sides:3});
  });
  // Modules on either side.
  const module=(x,z,l,r,yaw)=>k.put({at:[x,Y+r-.4,z],yaw},k=>{k.put({roll:PI/2},k=>k.lathe([[0,-l/2-r*.5],[r*.6,-l/2-r*.42],[r*.95,-l/2],[r,-l/2+.3],[r,l/2-.3],[r*.95,l/2],[r*.6,l/2+r*.42],[0,l/2+r*.5]],[0,0,0],P.hull,14));
    for(let i=0;i<4;i++)k.put({at:[-l*.36+i*l*.24,0,0],roll:PI/2},k=>k.lathe([[r+.02,-.18],[r+.22,-.12],[r+.22,.12],[r+.02,.18]],[0,0,0],P.hullDark,14));
    for(let i=0;i<3;i++)k.put({at:[-l*.24+i*l*.24,r*.25,r*.96]},k=>{k.put({pitch:PI/2-.24},k=>k.lathe([[.62,-.1],[.62,.12],[.46,.14]],[0,0,0],P.hullPale,10));k.put({at:[0,0,.10],pitch:-.24},k=>k.box(.8,.8,.06,[0,0,0],P.window,{bevel:0,bottom:true}));});
    for(const x of [-l*.3,l*.3])for(const q of [-1,1])k.rod([x,-r*.7,q*r*.6],[x,-r-2,q*r*1.1],.18,P.hullDark,{sides:4});});
  module(-32,-99,15,3.3,.22);module(-46,-112,13,3.0,.5);k.rod([-24,.5,-101],[-20,.5,-102],1.5,P.hull,{sides:8});
  // Docking arm and the submersible at its berth.
  k.rod([20.5,2.2,-101],[25.6,2.2,-97.4],1.25,P.hull,{sides:10});k.rod([25.2,2.2,-97.7],[26.2,2.2,-97.0],1.7,P.hullPale,{sides:12});
  k.put({at:[31.2,2.4,-93.4],yaw:.95},k=>submersible(k));
}
function submersible(k){ // Nose along +x.
  const oval=(x,ry,rz,y=0,n=14)=>range(n,i=>{const a=2*PI*i/n;return [x,y+ry*Math.cos(a),rz*Math.sin(a)];});
  k.loft([oval(-5.6,.25,.25,.2),oval(-4.8,.75,.75,.1),oval(-3.2,1.35,1.4),oval(-1,1.65,1.7),oval(2.0,1.65,1.7),oval(3.4,1.45,1.5),oval(4.1,1.2,1.25)],(i,j)=>i===3&&j>3&&j<10?P.hullPale:P.yellow,{crease:.3});
  k.loft([oval(3.9,1.18,1.22),oval(4.7,1.05,1.08),oval(5.3,.70,.72),oval(5.55,.25,.25)],P.window,{crease:.2,caps:[false,true]});
  k.put({at:[3.95,0,0],roll:PI/2},k=>k.lathe([[1.24,-.12],[1.42,-.08],[1.42,.10],[1.20,.14]],[0,0,0],P.hullDark,16));
  k.loft([[-1.7,.9],[-.9,1.0],[.9,1.0],[1.6,.6]].map(([x,w])=>[[x,1.4,-.55*w],[x,1.4,.55*w],[x,2.55,.42*w],[x,2.55,-.42*w]]),P.yellow,{crease:.8});k.rod([-.3,2.5,0],[-.3,4.0,0],.07,P.hullDark,{sides:5});
  for(const s of [-1,1]){k.put({at:[-3.4,.4,s*1.9]},k=>{k.put({roll:PI/2},k=>k.lathe([[.55,-.6],[.62,0],[.55,.6],[.45,.6],[.45,-.6]],[0,0,0],P.hullDark,12));k.box(.2,.12,1.1,[0,0,-s*.5],P.hull,{bevel:0,bottom:true});});
    k.rod([-2.6,-2.0,s*1.2],[3.2,-2.0,s*1.2],.16,P.hullDark,{sides:6});for(const x of [-1.8,2.2])k.rod([x,-1.2,s*.9],[x,-2.0,s*1.2],.10,P.hullDark,{sides:5});
    k.put({at:[2.6,1.75,s*.95]},k=>k.box(.35,.30,.34,[0,0,0],P.warm,{bevel:0,bottom:true}));k.box(1.8,.08,1.5,[-4.3,.3,s*1.3],P.yellow,{bevel:0,bottom:true});}
  for(const x of [-.6,.6,1.8])k.put({at:[x,.35,1.66],pitch:PI/2-.2},k=>{k.lathe([[.40,-.05],[.40,.08],[.28,.10]],[0,0,0],P.hullDark,10);k.lathe([[.29,.07],[0,.08]],[0,0,0],P.window,8);});
  k.box(2.0,1.7,.10,[-4.6,1.0,0],P.yellow,{bevel:0,bottom:true});
}

// ---------------------------------------------------------------- the whole set, by the direction it is seen in
export function buildStation(kits){
  const {front,left,right,back,rackLeft,rackRight,far}=kits;
  domeFrame(front,-46,46);domeFrame(left,-136,-46);domeFrame(right,46,136);domeFrame(back,136,181);domeFrame(back,-181,-136);crown(front);
  kerb(front,22.5,45);kerb(front,-45,-22.5);kerb(left,-135,-45);kerb(right,45,135);kerb(back,135,157.5);kerb(back,-157.5,-135);
  rail(left,-133,-47);rail(right,47,133);for(const s of [-1,1])rail(front,s<0?-46:26,s<0?-26:46);
  bench(front,-45,-28);bench(right,20+8,28+16);bench(left,-128,-104);bench(right,112,130);
  portal(front);
  front.put(at(-27.5,8.1),depthGauge);front.put({...at(38,7.5)},k=>k.put({yaw:.35},telescope));
  left.put(at(-67,7.7),k=>desk(k,1));left.put(at(-66,6.75),stool);left.put({...at(-93,7.9),yaw:93*D+.3},toolTrolley);left.put(at(-80,8.1),k=>coil(k,.36,4));
  right.put({...at(68,7.0),yaw:-68*D-.2},suit);right.put({...at(93,7.6)},table);right.put(at(97,6.75),stool);right.put(at(80.5,8.3),k=>coil(k,.30,5,P.rubber));
  back.put({at:[0,F,8.95],yaw:PI},airlock);
  rackLeft.lod=rackRight.lod=1;
  rackRight.put({...at(180-38.5,7.9)},k=>rack(k,3));rackLeft.put({...at(180+38.5,7.9)},k=>rack(k,8));rackRight.put({...at(180-57,8.1)},k=>coil(k,.32,5));rackLeft.put({...at(180+56,8.2),yaw:-236*D+.5},toolTrolley);
  // Glazed roof of the corridor beyond the airlock.
  back.put({at:[0,1.4,9.3],pitch:PI/2},k=>k.lathe([[3.9,0],[3.9,14],[3.2,15],[0,15.4]],[0,0,0],P.hull,20));
  tunnelRuns(front);
  let i=0;for(let z=tunnel.first;z>tunnel.to+1;z-=tunnel.step,i++){front.lod=i<1?0:i<3?1:2;hoop(front,z,front.lod);}front.lod=0;
  far.lod=1;mainStation(far);
}
/** Lamps for the trace: place, direction, power, reach. */
export function lamps(){
  const list=[],lamp=(p,n,power,reach)=>list.push({p,n:unit(n),power,reach});
  const local=(az,r,[x,y,z])=>{const a=-az*D;return [r*Math.sin(az*D)+x*Math.cos(a)+z*Math.sin(a),F+y,-r*Math.cos(az*D)-x*Math.sin(a)+z*Math.cos(a)];};
  lamp([0,F+2.92,8.70],[0,-.55,-1],3.4,9);
  for(let i=1;i<RIBS;i++)if(!isLock(i))lamp(local(i*RIB,9.32,[0,.50,0]),local(i*RIB,1,[0,0,2]).map((v,c)=>c===1?-.7:v-local(i*RIB,1,[0,0,1])[c]),1.15,4.6);
  lamp(local(-67,7.7,[.88,1.36,-.0]),[0,-1,0],.55,2.6);lamp(local(93,7.6,[.02,1.25,-.03]),[0,-1,0],.60,2.8);
  for(let z=tunnel.first;z>tunnel.to+1;z-=tunnel.step)for(const s of [-1,1])lamp([s*(H-.27),F+.20,z],[-s,-.35,0],.46,3.4);
  for(const s of [-1,1])lamp([s*1.02,4.86,-8.68],[0,-.6,1],.5,5);
  return list;
}
