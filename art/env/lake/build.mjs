import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const oak=['#8c6945',.82],end=['#bea47b',.80],iron=['#495356',.36],rope=['#bca27b',.92];
const hull=['#446366',.78],inside=['#a77948',.80],white=['#dbcaa3',.73],brass=['#b89b61',.37];
function pile(m){
  m.turn([[.17,-1.3],[.175,-.04],[.15,.79],[.14,.86],[0,.87]],[0,0,0],oak,10);
  for(const y of [.09,.66])m.turn([[.159,y],[.17,y+.012],[.17,y+.064],[.159,y+.072]],[0,0,0],iron,10);
  m.turn([[.143,.852],[.137,.872],[0,.872]],[0,0,0],end,10);
}
function catenary(m,start,end,radius,slack){
  const at=t=>start.map((v,i)=>v+(end[i]-v)*t-(i===1?4*slack*t*(1-t):0));
  const pieces=m.far?4:8;
  for(let i=0;i<pieces;i++)m.rod(at(i/pieces),at((i+1)/pieces),radius,radius,rope,6);
}
function ropeBay(m){pile(m);catenary(m,[0,.69,0],[0,.69,-4.6],.032,.26);}
function light(m){
  // An iron standard with a crook: the lantern hangs over the boards, clear of the ropes.
  m.turn([[.17,0],[.17,.05],[.12,.09],[.105,.30],[.070,.36],[.052,.44],[.040,2.06],[.058,2.10],[.040,2.15]],[0,0,0],iron,10);
  m.turn([[.066,.98],[.074,1.01],[.066,1.04]],[0,0,0],iron,10);
  const crook=Array.from({length:m.far?5:9},(_,i,a)=>{const t=Math.PI*i/(m.far?4:8);return [.17-.17*Math.cos(t),2.14+.19*Math.sin(t),0];});
  for(let i=0;i+1<crook.length;i++)m.rod(crook[i],crook[i+1],.024,.022,iron,6);
  if(!m.far)m.rod([.04,1.74,0],[.27,2.29,0],.013,.013,iron,5);
  const x=.34,y=1.74;
  m.rod([x,2.10,0],[x,2.16,0],.014,.014,brass,5);
  m.turn([[0,.41],[.050,.385],[.155,.315],[.170,.285],[.150,.278]],[x,y,0],iron,m.far?6:4,[0,Math.PI/4,0]);
  m.turn([[.118,.015],[.128,.28]],[x,y,0],['#c9ab72',.43,.72],4,[0,Math.PI/4,0]);
  m.turn([[0,-.045],[.06,-.03],[.140,-.012],[.140,.018],[0,.018]],[x,y,0],iron,4,[0,Math.PI/4,0]);
  if(!m.far)for(const a of [-1,1])for(const b of [-1,1])m.rod([x+a*.094,y+.01,b*.094],[x+a*.101,y+.29,b*.101],.010,.010,iron,4);
}
function boat(m){
  const width=[.045,.48,.77,.85,.80,.62,.39],zs=[-2.65,-2.05,-1.13,0,.92,1.8,2.22];
  const heights=[.78,.63,.55,.52,.55,.59,.62];
  // Open lapstrake hull. Separate strakes catch daylight along their proud edges.
  for(const side of [-1,1]){
    for(let k=0;k<5;k++){
      const pos=[],idx=[];
      for(let i=0;i<zs.length;i++){
        for(const t of [k/5,(k+1)/5]){
          pos.push(side*width[i]*(.40+.60*Math.sin(t*1.57))*(t===k/5?.981:1),.06+heights[i]*t,zs[i]);
        }
        if(i>0){let j=i*2;idx.push(j-2,j-1,j,j-1,j+1,j);}
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(side===1?idx:idx.reverse());geo.computeVertexNormals();
      m.part(geo,k===4?white:k===3?hull:['#466b68',.78]);
      const lining=geo.clone();lining.scale(.976,.98,1);lining.setIndex([...lining.index.array].reverse());lining.computeVertexNormals();m.part(lining,inside);
    }
    for(let j=1;j<zs.length;j++)m.rod([side*width[j-1],heights[j-1]+.08,zs[j-1]],[side*width[j],heights[j]+.08,zs[j]],.042,.04,end);
  }
  m.plate(.75,.51,.08,[0,.36,2.20],inside,.06);
  m.plate(.63,.07,4.1,[0,.105,-.05],oak);
  for(const [z,w] of [[-1.48,1.15],[-.15,1.57],[1.26,1.24]])m.plate(w,.085,.33,[0,.50,z],end);
  for(const x of [-.31,.22]){
    m.rod([x,.57,-1.7],[x+.19,.62,.76],.032,.043,inside);
    m.plate(.146,.056,.74,[x+.23,.62,1.12],inside,.04,[0,.08,0]);
  }
  m.rod([-.79,.73,-.81],[.76,.82,.51],.038,.037,end,8);
  m.plate(.23,.06,.70,[.96,.83,.68],inside,.052,[0,.87,.04]);
  m.turn([[.032,.79],[.047,.84],[0,.86]],[0,0,-2.57],brass,8);
}
const dice=seed=>()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};
/** Half a barrel planted with daisies and lavender. */
function tub(m){
  const rnd=dice(37),leaf=['#6d8a45','#577a3f','#83994e'];
  m.turn([[.235,0],[.292,.15],[.310,.31],[.300,.44],[.272,.445],[.268,.40]],[0,0,0],oak,14);
  for(const [y,r] of [[.075,.268],[.335,.310]])m.turn([[r-.006,y],[r+.010,y+.008],[r+.010,y+.050],[r-.004,y+.058]],[0,0,0],iron,14);
  m.turn([[.272,.395],[0,.425]],[0,0,0],['#46382a',.94],10);
  for(let i=0;i<(m.far?14:34);i++){
    const a=i*2.39996,r=.25*Math.sqrt((i+.5)/(m.far?14:34)),x=r*Math.sin(a),z=r*Math.cos(a),h=.60+.20*(1-r/.25)+.10*rnd(),lean=1.35+.35*rnd();
    m.rod([x,.40,z],[x*lean,h-.05,z*lean],m.far?.030:.022,.004,[leaf[i%3],.92],3);
    if(i%3===1)m.turn([[0,h-.10],[.021,h-.07],[.016,h+.05],[0,h+.085]],[x*lean,0,z*lean],[['#8f86cc','#a79bdc'][i%2],.93],4);
    else if(i%3===2||i%6===0){
      m.turn([[0,h-.012],[.050,h+.010],[.018,h+.016]],[x*lean,0,z*lean],['#eee8d8',.93],6,[.35*z,0,-.35*x]);
      if(!m.far)m.turn([[.019,h+.012],[0,h+.030]],[x*lean,0,z*lean],['#dcb24b',.93],5,[.35*z,0,-.35*x]);
    }
  }
}
/** Freight waiting for the rowing boat: two crates, a cask and a coil of rope. */
function cargo(m){
  const crate=(w,h,d,[x,y,z],turn)=>{
    const s=Math.sin(turn),c=Math.cos(turn),at=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c],boards=m.far?1:3;
    for(let i=0;i<boards;i++){const b=h/boards;m.plate(w,b-.012,d,at(0,b*(i+.5),0),i%2?oak:inside,.012,[0,turn,0]);}
    if(m.far)return;
    for(const a of [-1,1])for(const e of [-1,1])m.plate(.075,h+.012,.075,at(a*(w/2-.015),h/2,e*(d/2-.015)),end,.010,[0,turn,0]);
    for(const e of [-1,1])m.plate(w+.02,.07,.03,at(0,h-.04,e*(d/2+.012)),end,.008,[0,turn,0]);
  };
  crate(.72,.50,.56,[-.18,0,.10],.14);crate(.50,.38,.44,[-.24,.505,.08],-.22);
  m.turn([[.205,0],[.250,.16],[.268,.36],[.250,.56],[.205,.71],[.180,.71],[.175,.685],[0,.685]],[.52,0,.02],oak,14);
  for(const [y,r] of [[.10,.236],[.25,.266],[.45,.266],[.60,.240]])m.turn([[r-.010,y],[r+.006,y+.006],[r+.006,y+.036],[r-.008,y+.044]],[.52,0,.02],iron,14);
  for(let i=0;i<3;i++){const r=.215-.018*i,y=.035+.058*i;m.turn([[r-.036,y],[r-.018,y-.026],[r+.018,y-.026],[r+.036,y],[r+.018,y+.028],[r-.018,y+.028],[r-.036,y]],[.28,0,.58],rope,14);}
}
function bench(m){
  for(const z of [-.78,.78]){for(const x of [-.24,.24])m.plate(.10,.42,.13,[x,.21,z],oak);m.plate(.70,.09,.16,[0,.40,z],iron);}
  for(const x of [-.22,0,.22])m.plate(.194,.093,2.1,[x,.50,0],end);
  for(const z of [-.79,.79])m.plate(.09,.59,.12,[.28,.63,z],iron);
  m.plate(.085,.22,2.05,[.295,.86,0],end,.025);
}
function shelter(m){
  for(const x of [-1.61,1.61])for(const z of [-.96,.96]){
    m.plate(.19,2.48,.19,[x,1.24,z],oak,.023);
    m.plate(.23,.26,.23,[x,.13,z],iron);
    m.rod([x,1.92,z],[x-Math.sign(x)*.48,2.45,z],.063,.063,end);
  }
  for(const z of [-.96,.96])m.plate(3.57,.21,.17,[0,2.42,z],oak);
  for(const side of [-1,1]){
    const roof=['#626d65',.55];
    m.plate(3.90,.099,1.49,[0,2.73,side*.65],roof,.022,[side*.38,0,0]);
    for(let i=0;i<9;i++)m.rod([-1.84+i*.46,3.034,0],[-1.84+i*.46,2.512,side*1.34],.018,.018,edgeMetal,6);
  }
  m.rod([-2.0,3.04,0],[2.0,3.04,0],.06,.06,edgeMetal);
  m.plate(3.41,.14,.18,[0,1.18,.96],oak);
  for(const x of [-.9,-.42,.06]){
    m.rod([x,.28,.84],[x+.13,1.86,.84],.029,.035,end,8);
    m.plate(.15,.49,.057,[x+.145,1.93,.84],inside,.065,[0,0,-.08]);
  }
}
const edgeMetal=['#88948b',.40];
await writeLibrary('lake',{shelter,ropeBay,pile,light,boat,bench,tub,cargo,mooring:m=>catenary(m,[0,.69,0],[1.71,.464,1.48],.022,.18)});

