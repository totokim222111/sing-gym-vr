import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const metal=['#727679',.42],ceramic=['#c2b39c',.55],rubber=['#35343a',.70],brass=['#ab8257',.44],glass=['#354c59',.18];
function column(m,x,z,h,r,a,seed,tilt=1){
  const pos=[],idx=[],corners=[];
  const sides=seed%7===4?5:6;
  for(let j=0;j<sides;j++){
    const theta=j*2*Math.PI/sides+a,rad=r*(1+.12*Math.sin(j*13.1+seed));
    corners.push([Math.cos(theta)*rad,Math.sin(theta)*rad]);
  }
  const ring=corners.flatMap(([x,z],j)=>{
    const [u,v]=corners[(j+1)%sides];
    return (m.far?[0]:[.035,.965]).map(t=>[x+(u-x)*t,z+(v-z)*t]);
  });
  const n=ring.length,levels=[-.11,h-.085-r*.12,h];
  for(let k=0;k<levels.length;k++)for(let j=0;j<n;j++){
    const [a,b]=ring[j],t=k===2?.81:1,crown=k>0?.24*a-.25*b+.068*Math.cos(j*1.8+seed):0;
    const bend=h*tilt*(k===0?0:k===1?.075:.085);
    pos.push(a*t+bend*Math.sin(seed),levels[k]+crown,b*t+bend*Math.cos(seed));
    if(k<2){const i=k*n+j,q=k*n+(j+1)%n;idx.push(i,i+n,q,q,i+n,q+n);}
    if(k===2&&j>0&&j<n-1)idx.push(k*n,k*n+j+1,k*n+j);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);
  const g=geo.toNonIndexed();g.computeVertexNormals();
  m.part(g,[['#454753','#595253','#565052','#4e4f58'][seed%4],.92],[x,0,z]);
}
function basalt(m,variant){
  const profiles=[
    [[0,.1,2.2,.55],[-.84,.06,1.46,.49],[.76,-.31,1.76,.43],[.39,.87,.69,.48],[-.63,.84,1.02,.40],[.1,-.83,1.18,.46],[1.10,.50,.51,.39]],
    [[-.22,0,3.61,.54],[.53,-.3,2.63,.48],[.89,.42,1.94,.45],[-.83,.26,2.85,.47],[-.77,-.72,1.65,.40],[.31,.69,1.23,.39],[-1.11,.91,.70,.32]],
    [[-.94,.20,2.51,.44],[-.26,0,1.86,.52],[.41,-.15,1.25,.44],[.96,-.26,.84,.39],[.24,.62,.68,.43],[-.63,.83,1.16,.44],[-1.05,-.51,1.67,.38]],
  ];
  for(const [j,[x,z,h,r]] of profiles[variant].entries()){
    column(m,x,z,h,r,.22+.32*Math.sin(j+variant*4),j+variant*7,j===3?2.2:j===5?-1.7:.38);
  }
  for(let j=0;j<(m.far?2:7);j++){
    const a=j*2.40+variant*1.6,dist=1.02+.75*(.5+.5*Math.cos(j*1.9));
    const r=.15+.10*Math.sin(1.2+j*.8)**2;
    const talus=new T.DodecahedronGeometry(r,0).scale(1.28,.66,1.);
    m.part(talus,[['#695859','#504951','#5e5553'][j%3],.93],
      [Math.cos(a)*dist,.052,Math.sin(a)*dist],[.35*j,a,.4*Math.sin(j)]);
  }
}
function survey(m){
  m.turn([[.26,0],[.26,.08],[.18,.13],[.13,.16]],[0,0,0],rubber);
  m.rod([0,.12,0],[.035,1.52,.02],.049,.028,metal);
  for(const h of [.28,.76,1.40])m.turn([[.051,0],[.051,.055]],[.024,h,.012],brass,9);
  m.plate(.31,.22,.23,[.035,.95,.02],metal,.034,[0,.21,-.08]);
  m.plate(.18,.048,.021,[.065,.984,.149],['#dfb674',.32,.92],.009,[0,.21,-.08]);
  m.rod([.035,1.45,.02],[.57,1.47,.035],.015,.012,metal,5);
  const flag=new T.PlaneGeometry(.52,.25,5,2);
  const p=flag.attributes.position;
  for(let i=0;i<p.count;i++){
    const t=p.getX(i)/.52+.5;
    p.setXYZ(i,p.getX(i),p.getY(i)-.038*t*t,p.getZ(i)+.048*Math.sin(t*7)+.018*Math.sin(t*11+p.getY(i)*8));
  }
  flag.computeVertexNormals();m.part(flag,['#b8955f',.72],[.306,1.326,.046]);
  const back=flag.clone();back.setIndex(Array.from(flag.index.array).reverse());back.computeVertexNormals();m.part(back,['#91734c',.72]);
}
function capsule(m){
  // Pressure cabin, brass service collar and a recessed, smoked observation blister.
  for(const [profile,paint] of [
    [[[1.46,.75],[1.94,.94],[2.11,1.28],[2.12,1.44]],rubber],
    [[[2.11,1.37],[2.08,1.56],[1.80,1.91],[1.68,2.05]],ceramic],
    [[[1.73,1.98],[1.72,2.11],[1.62,2.14]],brass],
    [[[1.62,2.12],[1.47,2.43],[.96,2.78],[.68,2.83]],glass],
    [[[.71,2.79],[.69,2.91],[0,2.93]],metal],
  ])m.turn(profile,[0,0,0],paint,32);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4,x=Math.cos(a),z=Math.sin(a);
    m.rod([x*1.68,2.10,z*1.68],[x*.85,2.84,z*.85],.039,.029,metal,6);
    m.rod([x*2.11,1.47,z*2.11],[x*1.76,1.98,z*1.76],.031,.021,rubber,6);
    if(j%2===0){
      const foot=[x*2.24,.15,z*2.24];m.turn([[.34,0],[.34,.08],[.22,.13]],[foot[0],0,foot[2]],metal,10);
      m.rod([x*1.45,1.03,z*1.45],foot,.17,.09,metal);m.rod([x*1.82,.76,z*1.82],foot,.057,.048,brass);
    }
    m.plate(.30,.058,.035,[x*2.09,1.48,z*2.09],['#c6a66c',.34,.4],.012,[0,Math.PI/2-a,0]);
  }
  m.plate(.80,.67,.18,[0,1.53,2.00],rubber,.12);
  m.plate(.62,.55,.15,[0,1.53,2.115],metal,.10);
  for(let j=0;j<4;j++)m.plate(.45,.037,.05,[0,1.36+j*.095,2.209],rubber,.009);
  m.rod([.51,2.75,0],[.60,3.52,.07],.044,.022,metal);
  m.turn([[0,.04],[.17,.056],[.35,.17],[.39,.20],[.39,.23],[.18,.11],[0,.09]],[.6,3.42,.07],ceramic,18,[.45,0,-.32]);
  for(const x of [-.26,.26])m.rod([x,1.30,2.18],[x,.13,2.65],.036,.028,metal);
  for(let i=0;i<6;i++)m.rod([-.26,.22+.18*i,2.61-.071*i],[.26,.22+.18*i,2.61-.071*i],.028,.028,brass);
  for(const s of [-1,1]){
    m.plate(.26,.17,.09,[s*.62,1.75,1.99],metal,.034);
    m.plate(.19,.084,.037,[s*.62,1.75,2.05],['#dcc19a',.38,.93],.016);
  }
}
await writeLibrary('threemoons',{basalt:m=>basalt(m,0),organ:m=>basalt(m,1),rampart:m=>basalt(m,2),survey,capsule});
