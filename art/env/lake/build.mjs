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
  m.turn([[.18,0],[.18,.04],[.12,.075],[.092,.42],[.15,.46]],[0,0,0],iron,10);
  m.turn([[.125,.45],[.125,.64]],[0,0,0],['#c9ab72',.43,.72],8);
  for(let i=0;i<4;i++){let a=i*Math.PI/2;m.rod([.128*Math.sin(a),.44,.128*Math.cos(a)],[.128*Math.sin(a),.65,.128*Math.cos(a)],.015,.015,iron,5);}
  m.turn([[.173,.64],[.17,.67],[.05,.732],[0,.74]],[0,0,0],iron,10);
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
function buoy(m){
  m.turn([[.18,-.15],[.27,.08],[.29,.18],[.22,.28],[.12,.4]],[0,0,0],['#a47c36',.64],12);
  m.turn([[.225,.275],[.12,.395],[.065,.44],[.058,.74],[0,.76]],[0,0,0],white,10);
  m.turn([[.063,.52],[.066,.61]],[0,0,0],iron,8);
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
await writeLibrary('lake',{shelter,ropeBay,pile,light,boat,buoy,bench,mooring:m=>catenary(m,[0,.69,0],[1.71,.464,1.48],.022,.18)});

