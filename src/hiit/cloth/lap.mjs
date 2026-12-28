// Four rows of pleat bones are enough to resolve a short skirt. The belt moves
// with the pelvis. Each strip keeps its bind length, even on a deep squat.
const sat=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{const u=sat(x);return u*u*(3-2*u);};
const mix=(a,b,t)=>a+(b-a)*t;

// One vertical air mode for the garment, projected onto each free fold.
// Velocity is measured in model metres/s. A reset or teleport carries no momentum.
export class HemAir {
  last=0;lift=0;speed=0;
  update(y,scale,dt,reset){
    if(reset||dt<=0||dt>.1){this.last=y;this.lift=this.speed=0;return 0;}
    const fall=Math.min(2.6,Math.max(-2.6,(this.last-y)/scale/dt));
    this.last=y;
    const count=Math.ceil(dt*144),h=dt/count;
    for(let i=0;i<count;i++){
      this.speed+=(fall*1.45-this.lift*315-this.speed*11)*h;
      this.lift+=this.speed*h;
    }
    return this.lift;
  }
}
export function createLap(T,legs,panels){
  const v=()=>new T.Vector3();
  const up=v(),right=v(),front=v(),point=v(),start=v(),heading=v(),target=v(),drift=v(),axis=v(),p=v();
  const supports=legs.map(()=>({u:v(),v:v(),bend:0}));
  const air=new HemAir();
  for(const col of panels){
    col.sideWeight=Math.min(col.i,24-col.i);
    for(const b of col.cells)b.span=b.j?b.p.distanceTo(col.cells[b.j-1].p):0;
  }
  function level(out,q){return out.set(q.dot(right),q.dot(up),q.dot(front));}
  function prepare(gravity,y,scale,dt,snap){
    up.copy(gravity).normalize().negate();
    right.set(1,0,0).addScaledVector(up,-up.x).normalize();
    front.crossVectors(right,up);
    for(let i=0;i<2;i++){
      const leg=legs[i],s=supports[i];
      level(s.u,leg.u);level(s.v,leg.v);
      s.bend=smooth((1+(s.v.y-s.u.y)/leg.len-.10)/.62);
    }
    air.update(y,scale,dt,snap);
  }
  function fit(col){
    const k=col.sideWeight,i=col.i<=12?0:1,sign=legs[i].sign;
    const own=supports[i],other=supports[1-i];
    const bridge=(1-smooth(k/3))*.5;
    const bend=mix(own.bend,other.bend,bridge);
    const both=Math.max(own.bend,other.bend);
    const weight=mix(bend,both,smooth((k-5)/3));
    const cells=col.cells,amount=air.lift*(1+.19*Math.cos(col.i*Math.PI/3));
    const size=legs[i].len/.385;
    level(start,cells[0].p);
    const over=1-smooth((k-3)/4);
    // The waistband stays in place. Front folds gather a little immediately below it.
    start.y+=bend*over*.018*size;
    start.x+=sign*.012*weight*smooth(k/3)*(1-smooth((k-7)/3));
    // Aim down the raised thigh, never at a prescribed distance beyond the knee.
    const cross=mix((own.v.x+other.v.x)*.5,own.v.x,smooth(k/4));
    const fx=cross+sign*.082*size*smooth((k-2)/4);
    const fz=mix(own.v.z,other.v.z,bridge);
    const fy=mix(own.v.y,other.v.y,bridge);
    heading.set(fx-start.x,0,Math.max(.045,fz-start.z)).normalize();
    const pitch=Math.atan2(fy-start.y+.102*size,Math.max(.12,Math.hypot(fx-start.x,fz-start.z)));
    for(const b of cells){
      const r=b.j/3;
      if(b.j===0){
        point.copy(start);
      }else{
        const hanging=smooth((k-3)/4);
        // Past the line of thigh support the centre folds fall into the gap
        // between the knees. Keep the side folds on the two raised thighs.
        const slope=pitch+.405-.455*r-bridge*(.47+.92*r*r);
        const outward=col.e.x*(.48-.21*r),back=Math.min(-.03,col.e.z)*(.72-.25*r);
        drift.set(mix(heading.x*Math.cos(slope),outward,hanging),
                  mix(Math.sin(slope),-.91,hanging),
                  mix(heading.z*Math.cos(slope),back,hanging));
        point.addScaledVector(drift.normalize(),b.span);
      }
      target.copy(right).multiplyScalar(point.x).addScaledVector(up,point.y).addScaledVector(front,point.z);
      b.pos.lerp(target,weight);
      // A falling waist leaves the hem behind. On the rebound the damping
      // lets it cross its neutral angle and settle without moving the belt.
      const free=amount*r*r*(1-.55*over*bend);
      b.pos.addScaledVector(up,free).addScaledVector(col.e,free*1.22);
      if(!b.j)continue;
      const prev=cells[b.j-1].pos;
      // Project each strip away from both thigh capsules. Support is local to
      // the contact, so the opposite side of a lunge continues to hang down.
      for(const leg of legs){
        axis.subVectors(leg.v,leg.u);
        const t=sat(p.subVectors(b.pos,leg.u).dot(axis)/axis.lengthSq());
        p.copy(b.pos).sub(leg.u).addScaledVector(axis,-t);
        const radius=(.132-.028*t)*size;
        if(p.lengthSq()<radius*radius){
          if(p.dot(up)<0&&over>.55&&weight>.4)p.addScaledVector(up,-p.dot(up)+.036);
          b.pos.copy(leg.u).addScaledVector(axis,t).addScaledVector(p.normalize(),radius);
        }
      }
      // Gravity can redirect a segment, never stretch it into a longer skirt.
      p.subVectors(b.pos,prev).setLength(b.span);
      b.pos.copy(prev).add(p);
    }
  }
  return {prepare,fit};
}
