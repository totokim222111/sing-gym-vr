import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {GameEngine} from './engine';
import {GameEvents} from './events';
import {allowedDirection,contactAngles,coreFaceDepth,DIRECTIONS,openingAxis,SWEEP_DEPTH_TOLERANCE,sweepContact} from './judge';
import {TrackedHand} from './trackedHand';
import type {ContactMargin} from './judge';
import type {Chart,Direction,Hand} from './types';

const directions=Object.keys(DIRECTIONS) as Direction[];
const margins=Object.keys(contactAngles) as ContactMargin[];
const housings=['core','pad','gem','plate','turbine','gyro','forge','optic','drum','speaker'];
function setup(dir:Direction,margin:ContactMargin){
  const hand:Hand=allowedDirection('L',dir)?'L':'R';
  const chart={duration:3,bpm:120,difficulty:{id:'normal'},notes:[
    {t:1,b:2,k:'punch',hand,dir,row:'mid',col:0}
  ]} as Chart;
  const events=new GameEvents(),e=new GameEngine(chart,
    {height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0,housing:'core',contactMargin:margin},events);
  e.time=1;e.stats.combo=12;
  const centre=new Vector3(e.x(0),e.y(0),e.z(0));
  const toHead=new Vector3(0,e.eye,0).sub(centre);
  Object.assign(e.head,{x:.30,y:e.eye-.25,z:.04});
  const punch=new Vector3(...DIRECTIONS[dir]),axis=toHead.clone().normalize();
  if(dir!=='F')axis.multiplyScalar(.75).sub(punch).normalize();
  return {events,e,hand,centre,toHead,punch,axis};
}
describe.each(directions)('%s core opening',dir=>{
  it('aims the opening from the actual note centre toward the calibrated standing origin',()=>{
    const {toHead,axis}=setup(dir,'normal');
    const actual=new Vector3();openingAxis(dir,toHead.x,toHead.y,toHead.z,actual);
    expect(actual.distanceTo(axis)).toBeLessThan(1e-12);
    openingAxis(dir,0,0,1,actual);
    const [x,y,z]=DIRECTIONS[dir];
    expect(actual.z).toBeCloseTo(dir==='F'?1:(.75-z)/Math.hypot(x,y,.75-z),12);
  });
  it.each(margins)('judges the motion through the face with saved margin %s',margin=>{
    for(const degrees of [0,24.99,25,25.01,30,60,70,90]){
      for(const sign of [-1,1]){
        const {e,events,hand,centre,axis}=setup(dir,margin);
        const a=degrees*Math.PI/180,v=new Vector3(sign*Math.sin(a),0,-Math.cos(a)).multiplyScalar(3);
        const normal=v.clone().normalize().multiplyScalar(-e.radiusAt(0));
        const metal:boolean[]=[];
        events.on('deflect',event=>metal.push(!!event.metal));
        const result=e.strike(0,hand,normal.length(),v.x,v.y,v.z,1,centre.z,normal.x,normal.y,normal.z);
        if(normal.dot(axis)<-1e-9){
          expect(result).toBeNull();expect(metal).toEqual([]);
          expect(e.strike(0,hand,e.radiusAt(0)+e.fistRadius+1,0,0,0,1.01)).toBe(-1);
          expect(metal).toEqual([true]);
        }
        else{expect(result).toBeGreaterThan(0);expect(e.stats.combo).toBe(13);}
      }
    }
  });
});

function trackedSwing(e:GameEngine,hand:Hand,from:Vector3,to:Vector3,time=1){
  const previous=time-1/90,input=new TrackedHand();
  for(const [offset,at] of [[from,previous],[to,time]] as const){
    const x=e.x(0,at)+offset.x,y=e.y(0,at)+offset.y,z=e.z(0,time)+offset.z;
    input.sample(x,y,z,at,at,e.head.z);
  }
  e.time=time;
  return e.strikeTracked(0,hand,input,time);
}

it.each([['R',-.12],['R',.12],['U',-.12],['U',.12],['D',.12]] as const)(
  'scores a tracked %s swing at %s m from the orb centre in depth',(dir,depth)=>{
    const {e,hand}=setup(dir,'wide');
    const [x,y]=DIRECTIONS[dir];
    const side=new Vector3(-x,-y,0).normalize(),reach=e.radiusAt(0)+e.fistRadius;
    const start=side.clone().multiplyScalar(reach+.08),end=side.multiplyScalar(reach-.01);
    start.z=end.z=depth;
    expect(trackedSwing(e,hand,start,end)).toMatchObject({grade:'PERFECT'});
  });

it.each(['R','U','F'] as const)('misses a %s grazing sweep outside the rounded hit volume',dir=>{
  const {e,hand}=setup(dir,'wide');
  const reach=e.radiusAt(0)+e.fistRadius;
  const depth=(dir==='F'?0:SWEEP_DEPTH_TOLERANCE)+.12;
  const side=dir==='U'?new Vector3(0,-1,0):new Vector3(-1,0,0);
  const start=side.clone().multiplyScalar(reach+.08),end=side.multiplyScalar(reach-.01);
  start.z=end.z=depth;
  expect(trackedSwing(e,hand,start,end)).toBeNull();
  expect(e.states[0]).toBe(0);
});

it('deflects the wrong hand on the open side of the hook capsule',()=>{
  const {e,events,hand}=setup('R','wide');
  const metal:(boolean|undefined)[]=[];
  events.on('deflect',event=>metal.push(event.metal));
  expect(trackedSwing(e,hand==='L'?'R':'L',new Vector3(-.35,0,-.12),new Vector3(-.18,0,-.12))).toBe(-1);
  expect(metal).toEqual([false]);
  expect(e.stats.score).toBe(0);
});

it('rejects a held guard after 300 ms even if it moved quickly into position',()=>{
  const {e,events,hand,centre}=setup('R','wide');
  const deflects:boolean[]=[];
  events.on('deflect',event=>deflects.push(!!event.metal));
  const input=new TrackedHand(),dt=1/90;
  const x=centre.x-.1,z=centre.z-.04;
  input.sample(x-.12,centre.y,z,.50,.50,0);
  for(let j=44;j>=0;j--)input.sample(x,centre.y,z,1-j*dt,1-j*dt,0);
  const reasons:string[]=[];
  e.trace=(_i,_h,reason)=>reasons.push(reason);
  expect(e.strikeTracked(0,hand,input,1)).toBeNull();
  expect(reasons).toEqual(['resting']);
  expect(deflects).toEqual([]);
  expect(e.stats.score).toBe(0);
});

it.each([30,60,75,85,85.01,90,100])('scores a front touch and logs the %.2f° incidence',degrees=>{
  const {e,hand,axis}=setup('F','wide');
  const inward=axis.clone().negate(),tangent=new Vector3(1,0,0).addScaledVector(axis,-axis.x).normalize();
  const angle=degrees*Math.PI/180;
  const v=inward.multiplyScalar(Math.cos(angle)).addScaledVector(tangent,Math.sin(angle)).multiplyScalar(2);
  const r=e.radiusAt(0),contact=axis.multiplyScalar(coreFaceDepth(r));
  let measured:number|undefined,code:string|undefined;
  e.trace=(_i,_h,reason,_vx,_vy,_vz,_offset,_x,_y,_z,_speed,incidence)=>{code=reason;measured=incidence;};
  const score=e.strike(0,hand,contact.length(),v.x,v.y,v.z,1,e.z(0),contact.x,contact.y,contact.z);
  expect(measured).toBeCloseTo(degrees,8);
  expect(code).toBe('hit');
  expect(score).toBeGreaterThan(0);
});

const approaches=[-1,0,1].flatMap(x=>[-1,0,1].flatMap(y=>[-1,0,1]
  .filter(z=>x||y||z).map(z=>new Vector3(x,y,z).normalize())));
it.each(directions)('judges %s hemisphere contacts at 2 m/s from the 26 approach directions',dir=>{
  const {e,hand,centre,axis}=setup(dir,'wide');
  const r=e.radiusAt(0)+e.fistRadius,depth=dir==='F'?0:SWEEP_DEPTH_TOLERANCE;
  const tangent=new Vector3(1,0,0).cross(axis).normalize(),bitangent=axis.clone().cross(tangent);
  const normals=[...approaches,axis,axis.clone().negate(),tangent,bitangent,tangent.clone().negate(),bitangent.clone().negate()];
  let front=0,rear=0,pullbacks=0;
  for(const approach of approaches)for(const normal of normals){
    if(approach.dot(normal)>=-1e-9)continue;
    e.states[0]=0;e.contacts.fill(0);
    const input=new TrackedHand();
    const contact=centre.clone().addScaledVector(normal,r);
    contact.z+=Math.sign(normal.z)*depth;
    for(let i=-6;i<=1;i++){
      const p=contact.clone().addScaledVector(approach,i*.04);
      input.sample(p.x,p.y,p.z,1+i*.02,1,e.head.z);
    }
    let reason:string|undefined;
    e.trace=(_i,_h,code)=>{if(code!=='outside')reason=code;};
    const result=e.strikeTracked(0,hand,input,1);
    if(normal.dot(axis)<-1e-9){rear++;}
    else if(approach.z*2>=.4-1e-9&&approach.dot(axis)*2>=.4-1e-9){
      expect(result).toBeNull();expect(reason).toBe('outward');pullbacks++;
    }else{expect(result).toMatchObject({grade:'PERFECT'});front++;}
  }
  expect(front).toBeGreaterThan(0);expect(rear).toBeGreaterThan(0);expect(pullbacks).toBeGreaterThan(0);
});

function samplePass(e:GameEngine,hand:Hand,input:TrackedHand,entry:Vector3,velocity:Vector3,from:number,to:number,start=1){
  for(let frame=from;frame<=to;frame++){
    const time=start+frame*.02,p=entry.clone().addScaledVector(velocity,frame*.02);
    input.sample(p.x,p.y,p.z,time,e.time,e.head.z);
    e.strikeTracked(0,hand,input,time);
  }
}

describe.each(directions)('%s back-to-front pass',dir=>{
  it.each([5,15,30])('scores after entering %d° behind the equator at 2 m/s',degrees=>{
    const {e,hand,centre,axis}=setup(dir,'wide'),input=new TrackedHand();
    const head=new Vector3(e.head.x,e.head.y,e.head.z).sub(centre).normalize();
    const tangent=head.clone().addScaledVector(axis,-head.dot(axis)).normalize();
    const angle=degrees*Math.PI/180,depth=dir==='F'?0:SWEEP_DEPTH_TOLERANCE;
    const normal=tangent.clone().multiplyScalar(Math.cos(angle)).addScaledVector(axis,-Math.sin(angle));
    const entry=centre.clone().addScaledVector(normal,e.radiusAt(0)+e.fistRadius);
    entry.z+=Math.sign(normal.z)*depth;
    const crossing=angle/2+.04;
    const velocity=tangent.multiplyScalar(-2*Math.cos(crossing)).addScaledVector(axis,2*Math.sin(crossing));
    expect(normal.dot(axis)).toBeCloseTo(-Math.sin(angle));
    expect(normal.dot(velocity)).toBeLessThan(0);
    expect(velocity.dot(head)).toBeLessThan(.4);
    samplePass(e,hand,input,entry,velocity,-8,0);
    expect(e.states[0]).toBe(0);expect(e.deflects).toBe(0);
    samplePass(e,hand,input,entry,velocity,1,35);
    expect(e.states[0]).toBe(1);expect(e.deflects).toBe(0);
  });
});

it('deflects once on leaving the back half and scores on a later pass',()=>{
  const {e,events,hand,centre,axis}=setup('F','wide'),input=new TrackedHand();
  const bounce:boolean[]=[];
  events.on('deflect',event=>bounce.push(!!event.metal));
  const tangent=new Vector3(1,0,0).cross(axis).normalize(),r=e.radiusAt(0)+e.fistRadius;
  const entry=centre.clone().addScaledVector(axis,-.7*r).addScaledVector(tangent,r*Math.sqrt(1-.7*.7));
  samplePass(e,hand,input,entry,tangent.multiplyScalar(-2),-8,3);
  expect(bounce).toEqual([]);
  samplePass(e,hand,input,entry,tangent,4,20);
  expect(bounce).toEqual([true]);expect(e.states[0]).toBe(0);
  e.strikeTracked(0,hand,input,1.41);
  expect(bounce).toEqual([true]);
  input.reset();
  samplePass(e,hand,input,centre.clone().addScaledVector(axis,r),axis.clone().multiplyScalar(-2),-8,4,2);
  expect(e.states[0]).toBe(1);expect(bounce).toEqual([true]);
});

it('deflects a back-only pass once when the note expires during tracking loss',()=>{
  const {e,hand,axis}=setup('F','wide'),r=e.radiusAt(0),rear=axis.clone().multiplyScalar(-r);
  expect(e.strike(0,hand,r,2,0,0,1,e.z(0),rear.x,rear.y,rear.z)).toBeNull();
  expect(e.deflects).toBe(0);
  e.time=2;
  e.resolveMisses((i,score,vx,vy,vz,miss)=>e.break(i,score,vx,vy,vz,2,miss));
  expect(e.states[0]).toBe(2);expect(e.deflects).toBe(1);
});

it('deflects once when both ends of a rear-only sweep are outside',()=>{
  const {e,hand,centre,axis}=setup('F','wide'),input=new TrackedHand();
  const tangent=new Vector3(1,0,0).cross(axis).normalize(),r=e.radiusAt(0)+e.fistRadius;
  const midpoint=centre.clone().addScaledVector(axis,-.99*r);
  const a=midpoint.clone().addScaledVector(tangent,.10),b=midpoint.clone().addScaledVector(tangent,-.10);
  input.sample(a.x,a.y,a.z,.90,1,e.head.z);
  input.sample(b.x,b.y,b.z,1,1,e.head.z);
  expect(e.strikeTracked(0,hand,input,1)).toBe(-1);
  expect(e.strikeTracked(0,hand,input,1)).toBeNull();
  expect(e.deflects).toBe(1);expect(e.states[0]).toBe(0);
});

describe.each(['R','U','D'] as const)('%s target',dir=>{
  it.each(housings)('scores angled straight punches on %s',housing=>{
    for(const degrees of [0,15,30,45]){
      const {e,hand,centre,axis}=setup(dir,'wide');
      e.profile.housing=housing;
      const angle=degrees*Math.PI/180,side=new Vector3(axis.x,axis.y,0).normalize();
      const velocity=side.multiplyScalar(2*Math.sin(angle));velocity.z=-2*Math.cos(angle);
      const normal=new Vector3(0,0,1).lerp(axis,.3).normalize();
      const entry=centre.clone().addScaledVector(normal,e.radiusAt(0)+e.fistRadius);
      entry.z+=SWEEP_DEPTH_TOLERANCE;
      expect(axis.dot(normal)).toBeGreaterThan(0);
      expect(normal.dot(velocity)).toBeLessThan(0);
      samplePass(e,hand,new TrackedHand(),entry,velocity,-8,6);
      expect(e.states[0],`${degrees}°`).toBe(1);expect(e.deflects).toBe(0);
    }
  });
});

it.each(housings)('scores a down strike tilted 30° toward the body on %s',housing=>{
  const {e,hand,centre,axis}=setup('D','wide'),input=new TrackedHand();
  e.profile.housing=housing;
  const velocity=new Vector3(0,-Math.sqrt(3),1);
  const entry=centre.clone().addScaledVector(axis,e.radiusAt(0)+e.fistRadius);
  entry.z+=SWEEP_DEPTH_TOLERANCE;
  expect(velocity.dot(axis)).toBeLessThan(-.3);
  for(let frame=-8;frame<=6;frame++){
    const elapsed=frame*.02,time=1+elapsed,p=entry.clone().addScaledVector(velocity,elapsed);
    p.z+=4*elapsed*elapsed;
    input.sample(p.x,p.y,p.z,time,e.time,e.head.z);
    e.strikeTracked(0,hand,input,time);
  }
  expect(e.states[0]).toBe(1);expect(e.deflects).toBe(0);
});

it('rejects a straight +Z pull-back through an F target after 120 ms without inward motion',()=>{
  const {e,hand,centre}=setup('F','wide'),input=new TrackedHand();
  const pullback=new Vector3(0,0,2),turn=centre.clone().addScaledVector(pullback,-.28);
  const reasons:string[]=[];
  e.trace=(_i,_hand,reason)=>reasons.push(reason);
  samplePass(e,hand,input,turn,pullback.clone().negate(),-4,0,.56);
  for(let frame=1;frame<=8;frame++){
    input.sample(turn.x,turn.y,turn.z,.56+frame*.02,1,e.head.z);
  }
  expect(e.states[0]).toBe(0);
  reasons.length=0;
  samplePass(e,hand,input,centre,pullback,-14,15);
  expect(reasons).toContain('outward');
  expect(e.states[0]).toBe(0);expect(e.deflects).toBe(0);
});

it.each(directions.filter(dir=>dir!=='F'))('scores a straight punch into the %s front half',dir=>{
  const {e,hand,axis}=setup(dir,'narrow'),r=e.radiusAt(0)+e.fistRadius;
  const contact=axis.multiplyScalar(r);
  expect(e.strike(0,hand,r,0,0,-2,1,e.z(0),contact.x,contact.y,contact.z)).toBeGreaterThan(0);
});

it.each([
  ['D',35,0,-1],['D',0,0,-1],['R',15,1,0],['U',15,0,1],
] as const)('scores a %s swing tilted %s° through the narrow opening', (dir,degrees,x,y)=>{
  const {e,hand,centre,axis}=setup(dir,'narrow');
  const tilt=degrees*Math.PI/180;
  const velocity=new Vector3(x*Math.cos(tilt),y*Math.cos(tilt),-Math.sin(tilt)).multiplyScalar(5);
  const incoming=velocity.clone().normalize().negate();
  expect(incoming.angleTo(axis)*180/Math.PI).toBeLessThan(contactAngles.narrow-5);
  const radius=e.radiusAt(0),fist=e.fistRadius;
  const start=incoming.clone().multiplyScalar(radius+fist+.1),motion=velocity.clone().multiplyScalar(.06);
  const t=sweepContact(start.x,start.y,start.z,motion.x,motion.y,motion.z,centre.z,centre.z,e.reach,radius,centre.z,axis,fist,true);
  expect(t).not.toBeNull();
  const contact=start.addScaledVector(motion,t!);
  expect(e.strike(0,hand,contact.length(),velocity.x,velocity.y,velocity.z,1,centre.z,contact.x,contact.y,contact.z)).toBeGreaterThan(0);
  expect(e.stats.counts.PERFECT).toBe(1);
});

it.each([72,90,120])('registers a last-window reversal whose four-frame secant is zero at %d Hz',hz=>{
  const {e,hand}=setup('F','wide'),input=new TrackedHand(),dt=1/hz;
  const at=1+(.4-e.beatAt(0))/e.speed;
  const fistZ=.4+e.radiusAt(0)+e.fistRadius-.01,step=2.4*dt;
  for(let j=0;j<4;j++){
    const t=at+(j-3)*dt,z=fistZ+(j===1||j===2?step:0);
    input.sample(e.x(0),e.y(0),z,t,t,0);e.head.z=0;e.time=t;
    const result=e.strikeTracked(0,hand,input,t);
    if(j<3)expect(result).toBeNull();
    else{expect(input.pose.vz).toBe(0);expect(result).toMatchObject({hand});}
  }
});

it.each([72,90,120])('accepts a sustained 0.6 m/s entry at %d Hz',hz=>{
  const {e,hand}=setup('F','wide'),input=new TrackedHand(),fistZ=e.z(0)+e.radiusAt(0)+e.fistRadius-.02;
  for(let j=0;j<=6;j++){
    const time=1+(j-6)/hz;input.sample(e.x(0),e.y(0),fistZ+.6*(1-time),time,time,0);
    e.time=time;e.strikeTracked(0,hand,input,time);
  }
  expect(e.states[0]).toBe(1);
});

it.each([72,90,120])('registers first contact after a short punch has started recoiling at %d Hz',hz=>{
  const {e,hand,axis}=setup('F','wide'),input=new TrackedHand();
  const at=1.06,turn=at-.032,velocity=.6;
  const contact=new Vector3(e.x(0),e.y(0),e.z(0,at))
    .addScaledVector(axis,coreFaceDepth(e.radiusAt(0))+e.fistRadius-.001);
  const tip=contact.clone().addScaledVector(axis,-velocity*(at-turn));
  const p=new Vector3();
  for(let j=12;j>=0;j--){
    const t=at-j/hz;
    const offset=t<=turn?Math.min(.10,turn-t):velocity*(t-turn);
    p.copy(tip).addScaledVector(axis,offset);
    input.sample(p.x,p.y,p.z,t,t,0);
    e.time=t;
    const result=e.strikeTracked(0,hand,input,t);
    if(j>0)expect(result).toBeNull();
    else{
      expect(result).toMatchObject({hand});
      expect(input.motion.currentInward).toBeLessThan(-.4);
      expect(input.motion.recentInward).toBe(true);
    }
  }
});

it('bridges a missing grip pose but never sweeps a tracking snap on reacquisition',()=>{
  const {e,hand}=setup('F','wide'),input=new TrackedHand(),x=e.x(0),y=e.y(0),z=e.z(0)+.22;
  input.sample(x,y,z+.06,.96,.96,0);input.missing(.98);
  input.sample(x,y,z,1,1,0);
  expect(e.strikeTracked(0,hand,input,1)).toMatchObject({hand});
  input.reset();e.states[0]=0;
  input.sample(x+.8,y,z,.96,.96,0);input.missing(.98);
  input.sample(x,y,z,1,1,0);
  expect(e.strikeTracked(0,hand,input,1)).toBeNull();
});
