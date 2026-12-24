// The bridge floor: large worn blocks with a soft arris and tight joints, laid in uneven courses.
// Stones under the player's own platform are left out. sway = 1 marks joints, light and seed vary the stone.
import {Kit,paint,seeded,unit} from './kit.mjs';

export function layPaving({DECK,X,C,Z0,Z1}){
  const k=new Kit(),random=seeded(727),m=paint('#ffffff','stone');
  function slab(c,fine,kind=0){
    const cx=c.reduce((s,p)=>s+p[0],0)/4,cz=c.reduce((s,p)=>s+p[1],0)/4,q={...m,kind,seed:random(),light:random()};
    if(Math.hypot(cx,cz-1.5)<3.9)return;
    const inset=d=>c.map(([x,z],i)=>{
      const a=c[(i+3)%4],b=c[(i+1)%4],u=unit([a[0]-x,0,a[1]-z]),v=unit([b[0]-x,0,b[1]-z]);return [x+(u[0]+v[0])*d,z+(u[2]+v[2])*d];
    });
    const tilt=c.map(()=>(random()-.5)*(fine?.012:.004)),crown=inset(fine?.034:.012),rim=inset(.006);
    k.quad(...crown.map(([x,z],i)=>[x,DECK+tilt[i],z]),q,crown.map(([x,z])=>[x-cx,z-cz]),[0,1,0]);
    if(!fine)return;
    for(let i=0;i<4;i++){
      const j=(i+1)%4,out=unit([(rim[i][0]+rim[j][0])/2-cx,1,(rim[i][1]+rim[j][1])/2-cz]);
      k.quad([rim[i][0],DECK-.05,rim[i][1]],[rim[j][0],DECK-.05,rim[j][1]],[crown[j][0],DECK+tilt[j],crown[j][1]],[crown[i][0],DECK+tilt[i],crown[i][1]],
        {...q,sway:.6},[rim[i],rim[j],crown[j],crown[i]].map(p=>[p[0]-cx,p[1]-cz]),out);
    }
  }
  const half=z=>z>11.43?X:z>6.82?X+(C-X)*(11.43-z)/4.61:z>Z1?C:z>Z0?X+(C-X)*(z-Z0)/(Z1-Z0):X,kerb=.42,inner=1.52,border=.30;
  // Two fields of pale slabs beside a dark runner. Kinds: 0 field, 1 runner, 2 carved border.
  let z=15.2,held=z,bound=z;
  for(let row=0;z>-78;row++){
    const fine=z>-36,end=Math.max(-78,z-(fine?.86+random()*.62:1.7+random()*.8)),a=half(z)-kerb,b=half(end)-kerb,from=inner+border;
    for(const s of [-1,1]){
      const n=Math.max(1,Math.round(((a+b)/2-from)/(fine?1.40:1.8))),cut=Array.from({length:n+1},(_,i)=>(i+(i&&i<n?(random()-.5)*.5:0))/n),at=(t,w)=>s*(from+(w-from)*t);
      for(let i=0;i<n;i++)slab([[at(cut[i],a),z],[at(cut[i+1],a),z],[at(cut[i+1],b),end],[at(cut[i],b),end]],fine);
    }
    const split=[-inner,...(row%2?[(random()-.5)*.3]:[-.52+(random()-.5)*.2,.52+(random()-.5)*.2]),inner];
    for(let i=0;i+1<split.length;i++)slab([[split[i],z],[split[i+1],z],[split[i+1],end],[split[i],end]],fine,1);
    if(row%2||end<=-78){ // Kerb and border stones span two courses.
      for(const s of [-1,1]){
        slab([[s*(half(held)-kerb),held],[s*(half(held)+.1),held],[s*(half(end)+.1),end],[s*(half(end)-kerb),end]],fine);
        slab([[s*inner,bound],[s*from,bound],[s*from,end],[s*inner,end]],fine,2);
      }
      held=bound=end;
    }
    z=end;
  }
  const bed={...m,sway:1,seed:.5,light:.5},e=.001;
  for(const [a,b] of [[15.2,11.43],[11.43,6.82],[6.82,Z1],[Z1,Z0],[Z0,-40],[-40,-78]]){
    const u=half(a-e)+.1,v=half(b+e)+.1;k.quad([-u,DECK-.045,a],[u,DECK-.045,a],[v,DECK-.045,b],[-v,DECK-.045,b],bed,[[0,0],[0,0],[0,0],[0,0]],[0,1,0]);
  }
  return k;
}
