import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';
const stone=['#9b9f8d',.94],cut=['#c8c1a3',.88],dark=['#67766e',.95],brass=['#a58a51',.40],oak=['#6e604a',.82];
function pillar(m){
  m.plate(.76,.14,.76,[0,.07,0],dark,.083);
  m.plate(.65,.13,.64,[0,.196,0],cut,.074);
  m.turn([[.355,.26],[.33,.36],[.245,.48],[.21,2.02],[.272,2.12],[.27,2.22],[.20,2.29],[0,2.29]],[0,0,0],stone,8);
  for(const y of [.42,1.82,2.14])m.turn([[.24,y],[.274,y+.022],[.264,y+.073],[.23,y+.083]],[0,0,0],brass,8);
  m.rod([0,2.19,0],[0,3.20,0],.061,.046,oak,8);
  m.rod([-.16,2.95,0],[1.42,2.95,0],.046,.036,brass,8);
  m.rod([0,2.51,0],[.51,2.93,0],.029,.030,brass,7);
  m.turn([[0,3.18],[.08,3.22],[0,3.44]],[0,0,0],brass,6);
}
function lantern(m){
  m.turn([[.39,0],[.41,.08],[.32,.14],[.26,.20],[.17,.28],[.15,.46],[.24,.52],[.38,.57],[.38,.63]],[0,0,0],stone,8);
  m.plate(.47,.31,.47,[0,.79,0],['#c8a978',.67,.70],.04);
  for(const x of [-.235,.235])for(const z of [-.235,.235])m.plate(.068,.36,.068,[x,.79,z],dark);
  m.turn([[.50,.946],[.51,1.00],[.39,1.052],[.18,1.19],[.11,1.22],[0,1.36]],[0,0,0],cut,6);
}
function floatingRock(m){
  const tiers=[[.62,.31],[.55,.69],[.38,.94],[.18,1.02],[-.14,.98],[-.51,.84],[-.86,.69],[-1.23,.47],[-1.47,.20],[-1.53,.041]];
  const strata=['#81934d','#748544','#65763c','#746345','#79654e','#75624c','#705d4c','#6e5b4b','#655345'];
  const count=m.far?11:17;
  const loops=tiers.map(([y,r],k)=>Array.from({length:count},(_,j)=>{
    const a=j*2*Math.PI/count,rad=r*(1+.13*Math.sin(a*3+.4)+.07*Math.cos(a*7+k*1.2));
    return [1.41*rad*Math.cos(a)-.24*y,y+r*(.095*Math.sin(a*2+k*.44)+.079*Math.cos(a)),rad*Math.sin(a)+.17*y];
  }));
  const base=new T.BufferGeometry(),indices=[];
  const points=loops.flat(2);
  points.push(-.10,.66,.11);
  for(let j=0;j<count;j++)indices.push(j,loops.length*count,(j+1)%count);
  for(let k=0;k<tiers.length-1;k++){
    for(let j=0;j<count;j++){
      const a=k*count+j,b=k*count+(j+1)%count;
      indices.push(a,b,a+count,b,b+count,a+count);
    }
  }
  base.setAttribute('position',new T.Float32BufferAttribute(points,3));base.setIndex(indices);base.computeVertexNormals();
  const expanded=base.toNonIndexed();
  for(let k=0;k<strata.length;k++){
    const start=k===0?0:(1+2*k)*count,end=(3+2*k)*count,g=new T.BufferGeometry();
    for(const attribute of ['position','normal']){
      g.setAttribute(attribute,new T.Float32BufferAttribute(expanded.attributes[attribute].array.slice(start*9,end*9),3));
    }
    m.part(g,[strata[k],.98]);
  }
  base.dispose();expanded.dispose();
  for(const [x,y,z,r] of [[.68,.47,-.22,.16],[-.46,.54,.29,.13],[.45,.53,-.38,.093]]){
    m.part(new T.DodecahedronGeometry(1,0).scale(r*1.34,r*.64,r),['#858168',.94],[x,y,z]);
  }
  for(let i=0;i<(m.far?3:7);i++){
    const j=(i*5+2)%count;
    const [x,y,z]=loops[2][j],end=.64+.16*(i%5);
    const points=[[x,y+.02,z],[x*1.06,.03,z*1.10],[x*.97+.10,-end*.56,z*.99],[x*.77+.21,-end,z*.85],[x*.69+.17,-end-.25,z*.73]];
    const r=.021+.007*(i%4),color=i%3?['#596b35',.94]:['#694d32',.94];
    for(let k=1;k<points.length;k++)m.rod(points[k-1],points[k],r*(1.2-k*.15),r*(1.06-k*.17),color,5);
    if(!m.far){
      const [a,b,c]=points[3];
      m.rod([a,b,c],[a+.12*Math.sin(i),b-.19,c+.12],.013,.002,['#827949',.95],5);
    }
  }
  const blades=[[],[],[]],tufts=m.far?13:36;
  for(let i=0;i<tufts;i++){
    const a=i*2.399,r=Math.sqrt((i+.5)/tufts)*.94,x=r*1.41*Math.cos(a)-.08,z=r*Math.sin(a);
    const y=.62-.28*r*r+.05*Math.sin(a*2)*r;
    for(let k=0;k<5;k++){
      const angle=k*2.391+i*.63,w=.015+.006*Math.sin(i+k),h=.083+.077*(.5+.5*Math.sin(i*5.1+k*2.3));
      const dx=Math.cos(angle),dz=Math.sin(angle),p=[x+dz*w,y,z-dx*w],q=[x-dz*w,y,z+dx*w],t=[x+dx*.077,y+h,z+dz*.077];
      blades[(i+k)%3].push(...p,...q,...t,...q,...p,...t);
    }
  }
  for(const [i,xyz] of blades.entries()){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals();
    m.part(g,[[ '#708847','#a4a952','#536c3e'][i],.91]);
  }
  const bushes=[[-.36,.51,.31,.21],[.50,.44,-.43,.25],[.79,.38,.24,.17],[-.70,.42,-.24,.16]];
  for(let i=0;i<(m.far?2:bushes.length);i++){
    const [x,y,z,r]=bushes[i];
    for(let j=0;j<4;j++){
      const offset=j*2.399+i,s=r*(.62+.37*Math.sin(j+1));
      const leaf=new T.IcosahedronGeometry(1,m.far?0:1),p=leaf.attributes.position;
      for(let k=0;k<p.count;k++){
        const vx=p.getX(k),vy=p.getY(k),vz=p.getZ(k),n=1+.13*Math.sin(vx*19+vy*21+vz*9);
        p.setXYZ(k,vx*n,vy*n,vz*n);
      }
      leaf.computeVertexNormals();
      m.part(leaf.scale(s*1.21,s*.68,s),[j%2?'#768946':'#627a40',.90],
        [x+Math.cos(offset)*r*.54,y+s*.67,z+Math.sin(offset)*r*.63]);
    }
  }
}
function arch(m){
  for(const x of [-2.08,2.08]){
    m.plate(1.1,.24,1.13,[x,.12,0],dark,.1);m.plate(.90,.21,.96,[x,.342,0],cut,.10);
    m.turn([[.54,.43],[.49,.68],[.39,.79],[.36,3.66],[.48,3.83],[.50,4.05]],[x,0,0],stone,8);
    for(const y of [.68,3.51])m.turn([[.40,y],[.45,y+.06],[.44,y+.15]],[x,0,0],brass,8);
  }
  m.profile([[-2.82,3.88],[2.86,3.88],[3.07,4.36],[1.8,4.26],[-1.84,4.29],[-3.04,4.45]],.78,[0,0,0],cut,.06);
  m.plate(4.72,.17,.34,[0,3.39,0],oak);m.plate(.37,.49,.45,[0,3.67,0],brass,.05);
}
await writeLibrary('isles',{pillar,lantern,floatingRock,arch});

