import {writeLibrary} from '../model-kit.mjs';

const limestone=['#c7bcb0',.93], ivory=['#e0d4bf',.91], aged=['#9d9691',.94];
const bronze=['#645142',.44], brass=['#b29560',.37], wick=['#ffc177',.40,1];
const stones=[limestone,ivory,['#cfc5b6',.89],['#b9b1aa',.90],['#d5cbb8',.94]];

function column(m,x,h){
  m.plate(.98,.24,.99,[x,.12,0],aged,.08);
  m.plate(.85,.18,.86,[x,.32,0],ivory,.06);
  const course=(h-.84)/4;
  for(let i=0;i<4;i++){
    const d=.71-.018*i;
    m.plate(d,course-.018,.72,[x,.42+(i+.5)*course,0],stones[(i+(x>0?2:0))%5],.046);
  }
  m.plate(.80,.26,.82,[x,h-.3,0],aged,.04);
  m.plate(.98,.18,.96,[x,h-.08,0],ivory,.05);
}

function arch(m,h=3.75,inner=1.39,outer=2.03){
  for(const sign of [-1,1])column(m,sign*(inner+outer)/2,h);
  const count=m.far?11:17;
  for(let i=0;i<count;i++){
    const a=Math.PI*i/count+.005,b=Math.PI*(i+1)/count-.005;
    const keystone=i===Math.floor(count/2),r=outer+(keystone?.15:0);
    const middle=(a+b)/2;
    const sector=[[inner,a],[r-.035,a],[r,middle],[r-.064,b],[inner,b]]
      .map(([radius,t])=>[Math.cos(t)*radius,Math.sin(t)*radius]);
    m.profile(sector,keystone?1.32:outer>3?1.19:.81,[0,h,0],keystone?ivory:stones[(i*3)%5],.033);
  }
}
function doorway(m){
  for(const s of [-1,1])column(m,s*1.18,4.9);
  m.plate(3.26,.53,.94,[0,5.17,0],limestone,.09);
  m.plate(3.53,.16,1.03,[0,5.52,0],ivory,.06);
  m.profile([[-1.7,0],[1.7,0],[.15,.56],[-.15,.56]],.83,[0,5.60,0],aged,.035);
}
function stair(m,broken=false){
  for(let i=0;i<32;i++){
    if(broken&&i>22&&i%4===0)continue;
    const wear=.035*Math.sin(i*1.9);
    const end=broken?Math.max(0,(i-16)/16):0;
    const width=2.25+wear-end*(.33+.28*Math.sin(i*2.2));
    const tone=broken?['#b7afba',.98]:stones[i%5];
    const riser=broken?['#8f899b',.98]:['#827c7e',.92];
    m.plate(width,.153,.62,[end*.16*Math.sin(i),i*.26,i*-.58],tone,.044);
    if(i%2===0&&i<30)m.plate(width*.82,.32-end*.20,1.11,[0,i*.26-.18,i*-.58-.29],riser,.04);
  }
}
function fallenSill(m){
  for(const s of [-1,1]){
    m.profile([[-.43,.09],[.44,.09],[.39,-.24],[.11,-.46],[-.04,-.40],[-.27,-.63],[-.40,-.28]],
      .75,[s*1.58,-.09,0],aged,.052,[0,0,s*.06]);
    m.plate(.28,.30,.30,[s*1.60,-.68,-.08],stones[3],.09,[.14,s*.59,.43]);
    if(!m.far)m.plate(.17,.15,.21,[s*1.26,-.90,.16],stones[2],.06,[.62,s*.42,.28]);
  }
}
function lantern(m){
  m.turn([[.37,0],[.38,.14],[.27,.21],[.23,.52],[.29,.57]], [0,0,0],aged,8);
  m.turn([[.26,.55],[.27,.62],[.23,.65]], [0,0,0],bronze,8);
  m.turn([[.145,.63],[.17,.69],[.16,1.01],[.11,1.08]], [0,0,0],wick,8);
  for(const s of [-1,1])for(const z of [-.135,.135])m.rod([s*.14,.62,z],[s*.14,1.06,z],.018,.018,bronze,5);
  m.turn([[.13,1.04],[.27,1.09],[.15,1.18],[.036,1.30]], [0,0,0],brass,8);
}
await writeLibrary('mirror',{arch,monument:m=>arch(m,6.10,2.37,3.37),doorway,stair:m=>stair(m),
  brokenStair:m=>stair(m,true),fallenSill,lantern});
