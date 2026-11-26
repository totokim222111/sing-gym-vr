import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const snow=['#cddae4',.94],frost=['#a2bdcf',.66],steel=['#798996',.40],dark=['#454e5b',.59];
const windowLight=['#e5bd82',.21,.92],markerLight=['#b7d5ed',.28,.81];
function slab(m,x,z,h,w,d,yaw,lean,seed){
  const outline=[[-.93,-.42],[-.54,-1],[.60,-.87],[1,-.27],[.86,.69],[.26,.96],[-.80,.64]];
  const levels=[-.11,.12,h-.12,h],pos=[],idx=[],n=outline.length;
  for(let k=0;k<4;k++)for(const [j,[a,b]] of outline.entries()){
    const chip=.085*Math.sin(j*4.04+seed),t=k===3?.82:k===2?.94:1;
    const height=k<2?levels[k]:levels[k]+h*(a*.19-b*.15+chip);
    pos.push(a*w*t+lean*k/3,height,b*d*t-.09*k);
    const u=k*n+j,v=k*n+(j+1)%n;
    if(k<3)idx.push(u,u+n,v,v,u+n,v+n);
    if(k===3&&j>0&&j<n-1)idx.push(3*n,3*n+j+1,3*n+j);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setIndex(idx);
  const sides=geometry.toNonIndexed();sides.computeVertexNormals();
  m.part(sides,[['#588ab3','#6299c0','#427cac','#6694b6'][seed%4],.24],[x,0,z],[0,yaw,0]);
  const lip=[],faces=[];
  for(let k=0;k<3;k++)for(let j=0;j<n;j++){
    const i=(3*n+j)*3,f=k===0?.96:k===1?1.02:.82;
    lip.push((pos[i]-lean)*f+lean,pos[i+1]+[.012,.071,.118][k]+.028*Math.sin(j+seed), 
      (pos[i+2]+.27)*f-.27);
    const u=k*n+j,v=k*n+(j+1)%n;
    if(k<2)faces.push(u,u+n,v,v,u+n,v+n);
    if(k===2&&j>0&&j<n-1)faces.push(2*n,2*n+j+1,2*n+j);
  }
  const cap=new T.BufferGeometry();
  cap.setAttribute('position',new T.Float32BufferAttribute(lip,3));cap.setIndex(faces);cap.computeVertexNormals();
  m.part(cap,snow,[x,0,z],[0,yaw,0]);
}
function drift(m,x,z,sx,sy,sz,yaw,seed){
  const pos=[.14*sx,sy,0],idx=[],sides=m.far?9:16,rings=4;
  for(let i=1;i<=rings;i++)for(let j=0;j<sides;j++){
    const a=j*2*Math.PI/sides,r=i/rings,edge=1+.15*Math.sin(a*3+seed)+.077*Math.cos(a*5-seed);
    const downwind=.5+.5*Math.cos(a),slope=Math.pow(1-r*r,1.25+downwind*1.4);
    pos.push(Math.cos(a)*sx*r*edge+.14*sx*(1-r),sy*slope-.055*r,
      Math.sin(a)*sz*r*edge+.26*Math.sin(a)*r*r);
    const u=1+(i-1)*sides+j,v=1+(i-1)*sides+(j+1)%sides;
    if(i===1)idx.push(0,v,u);
    else idx.push(u-sides,v,u,v-sides,v,u-sides);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  m.part(g,['#a9c1d3',.95],[x,0,z],[0,yaw,0]);
}
function pressure(m,variant){
  const silhouettes=[
    [[-.66,.1,1.1,.83,.36,.69,.21],[.22,-.22,1.9,.68,.43,.38,-.54],[.74,.35,.74,.63,.32,.05,-.18]],
    [[-.24,.05,2.10,.66,.51,.52,-.44],[.59,.16,1.56,.38,.40,-.55,.28],[-.72,.52,.76,.55,.29,.31,-.50]],
    [[-.60,-.25,.75,.93,.31,1.13,.66],[.57,.05,1.11,1.08,.40,.67,.52],[.26,.55,.55,.85,.36,.41,.33]],
    [[-.67,.46,1.61,.48,.35,-.72,.43],[.24,-.15,1.04,.82,.38,-.47,-.63],[.71,.57,1.55,.48,.36,-.10,.50]],
  ];
  silhouettes[variant].forEach((spec,i)=>slab(m,...spec,variant*5+i));
  if(!m.far)slab(m,.09,.74,.45,.71,.24,-.4,.36,variant+7);
}
function flag(m){
  m.rod([0,0,0],[.11,.75,0],.049,.030,steel);
  m.turn([[.088,0],[.09,.09],[.076,.12]],[.11,.59,0],markerLight,9);
  m.turn([[.10,0],[.11,.035],[.08,.063]],[.11,.708,0],dark,9);
  m.rod([.039,.29,0],[.044,.43,0],.052,.046,dark);
  for(const direction of [-1,1]){
    const fabric=new T.BufferGeometry();
    fabric.setAttribute('position',new T.Float32BufferAttribute([
      .075,.65,0,.10,.43,0,.48,.55,-.06,.52,.70,.045,
    ],3));
    fabric.setIndex(direction>0?[0,1,2,2,3,0]:[0,2,1,2,0,3]);
    fabric.computeVertexNormals();m.part(fabric,['#9d8a72',.86]);
  }
}
function observatory(m){
  const darkGlass=['#243851',.20],white=['#9aaaba',.43];
  m.turn([[1.66,.12],[1.95,.16],[2.03,.31],[2.03,1.21],[2.11,1.26],[2.11,1.42],[2.05,1.49]],
    [0,0,0],steel,28);
  for(const y of [.29,1.16,1.34])m.turn([[2.05,0],[2.11,.026],[2.11,.069],[2.05,.10]],[0,y,0],dark,26);
  m.part(new T.SphereGeometry(1.99,18,9,0,Math.PI*2,0,Math.PI/2),darkGlass,[0,1.40,0]);
  const panels=12,steps=m.far?3:5,rows=m.far?3:6;
  for(let i=0;i<panels;i++){
    const start=i*2*Math.PI/panels+(i===0?.161:.014);
    const end=(i+1)*2*Math.PI/panels-(i===panels-1?.161:.014);
    const pos=[],idx=[];
    for(let r=0;r<=rows;r++)for(let j=0;j<=steps;j++){
      const a=start+(end-start)*j/steps,el=(r/rows)*1.49;
      const radius=2.08+(i%3)*.013;
      pos.push(Math.sin(a)*Math.cos(el)*radius,1.46+Math.sin(el)*radius,Math.cos(a)*Math.cos(el)*radius);
      if(r&&j){
        const q=r*(steps+1)+j,u=q-steps-1;
        idx.push(u-1,u,q-1,u,q,q-1);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
    m.part(g,i%3===0?frost:white);
  }
  for(const side of [-1,1]){
    m.rod([side*.35,1.58,2.02],[side*.30,2.67,1.73],.039,.043,dark);
    m.rod([side*.30,2.67,1.73],[side*.17,3.27,.94],.043,.034,frost);
  }
  m.rod([0,2.28,1.24],[0,2.89,1.89],.159,.142,darkGlass,12);
  m.rod([0,2.89,1.89],[0,2.95,1.97],.144,.144,steel,12);
  m.rod([0,2.95,1.97],[0,2.971,1.995],.102,.094,['#c4a774',.20,.44],12);
  m.plate(.78,1.07,.18,[0,.68,2.04],dark,.085);
  m.plate(.61,.91,.11,[0,.67,2.13],white,.070);
  m.plate(.25,.21,.03,[0,.83,2.20],windowLight,.028);
  m.plate(.11,.037,.022,[.21,.53,2.20],dark,.007);
  m.plate(.92,.10,.56,[0,.12,2.20],steel,.040);
  for(const side of [-1,1])for(let j=0;j<4;j++){
    const a=side*(.56+j*.35);
    m.rod([Math.sin(a)*2.04,.37,Math.cos(a)*2.04],[Math.sin(a)*2.04,1.16,Math.cos(a)*2.04],
      .047,.047,frost,5);
  }
  m.rod([1.60,.12,-1.46],[1.60,4.79,-1.46],.116,.025,steel);
  m.rod([-.67,2.91,-1.65],[1.60,4.26,-1.46],.017,.013,steel,5);
  for(const y of [3.85,4.16,4.43])m.rod([1.11,y,-1.46],[2.06,y,-1.46],.026,.016,dark);
  m.turn([[.076,0],[.077,.102],[.045,.143],[0,.155]],[1.60,4.76,-1.46],['#be3e32',.23,.72],10);
  drift(m,-1.54,.31,1.64,.26,1.45,.37,12);
}
function supplies(m){
  drift(m,0,0,1.35,.27,1.08,.40,9);
  m.plate(1.59,.20,.81,[0,.19,0],dark,.12);
  m.plate(1.12,.54,.75,[-.13,.54,.01],steel,.07);
  for(const z of [-.32,.32]){
    m.rod([-.89,.07,z],[.96,.11,z],.044,.042,dark);
    m.rod([.96,.11,z],[1.14,.30,z],.042,.031,steel);
  }
  for(const x of [-.40,.17])m.plate(.08,.57,.80,[x,.55,0],dark,.015);
}
await writeLibrary('aurora',{pressure:m=>pressure(m,0),serac:m=>pressure(m,1),
  shelf:m=>pressure(m,2),fracture:m=>pressure(m,3),flag,observatory,supplies});
