import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {GameEngine} from './engine';
import {GameEvents} from './events';
import {allowedDirection,contactAngles,coreFaceDepth,CORE_OPENING_DEG,DIRECTIONS,FistHistory,HOOK_CONTACT_EXTRA_DEG,openingAxis,SWEEP_DEPTH_TOLERANCE,sweepContact} from './judge';
import {ControllerPowerHistory} from './punchPower';
import type {ContactMargin} from './judge';
import type {Chart,Direction,Hand} from './types';

const directions=Object.keys(DIRECTIONS) as Direction[];
const margins=Object.keys(contactAngles) as ContactMargin[];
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
  it.each(margins)('judges the centre, lip, inclusive tolerance and metal (%s)',margin=>{
    const limit=contactAngles[margin]+(dir==='L'||dir==='R'?HOOK_CONTACT_EXTRA_DEG:0);
    for(const angle of [0,CORE_OPENING_DEG,limit,limit+.01]){
      const {events,e,hand,centre,punch}=setup(dir,margin);
      const fromZ=centre.z-.10,toZ=centre.z+.10;
      const contactZ=fromZ+(toZ-fromZ)*.11/.39;
      const axis=new Vector3();
      openingAxis(dir,-centre.x,e.eye-centre.y,-contactZ,axis);
      const normal=axis.clone().applyAxisAngle(axis.clone().cross(new Vector3(0,0,1)).normalize(),angle*Math.PI/180);
      const radius=e.radiusAt(0),distance=angle===0?coreFaceDepth(radius)+e.fistRadius:radius+e.fistRadius;
      const entry=normal.clone().multiplyScalar(distance+.11),motion=normal.clone().multiplyScalar(-.39);
      const t=sweepContact(entry.x,entry.y,entry.z,motion.x,motion.y,motion.z,fromZ,toZ,e.reach,radius,centre.z,axis,e.fistRadius,true)!;
      expect(t).toBeCloseTo(.11/.39,9);
      const z=fromZ+(toZ-fromZ)*t,contact=entry.addScaledVector(motion,t);
      // The tracked head is displaced while the contact angle stays in the course frame.
      let sparks:Vector3|undefined;
      events.on('deflect',event=>{expect(event.metal).toBe(true);sparks=new Vector3(event.x,event.y,event.z);});
      const swing=(v:Vector3,time:number)=>e.strike(0,hand,v.length(),punch.x*10,punch.y*10,punch.z*10,time,z,v.x,v.y,v.z);
      expect(swing(contact,1)).toBe(angle<=limit?80:-1);
      expect(e.stats.combo).toBe(angle<=limit?13:12);
      if(angle>limit){
        expect(sparks!.distanceTo(new Vector3(centre.x,centre.y,z).addScaledVector(normal,radius))).toBeLessThan(1e-8);
        expect(e.stats.score).toBe(0);
        expect(swing(axis.clone().multiplyScalar(coreFaceDepth(radius)+e.fistRadius),1.1)).toBeNull();
        swing(axis.clone().multiplyScalar(distance+.10),1.2);
        expect(swing(axis.clone().multiplyScalar(coreFaceDepth(radius)+e.fistRadius),1.3)).toBe(80);
      }
    }
  });
});

describe.each([['R',-1],['L',1]] as const)('%s hook contact', (dir,side)=>{
  it.each([
    ['front on the striking side',35,1,true],
    ['wide front edge',-62,1,true],
    ['back on the striking side',140,1,true],
    ['opposite side',-90,1,false],
    ['backhand from the opposite side',-90,-1,false],
    ['the opening with reversed lateral motion',0,-1,true],
  ] as const)('judges %s',(_name,yaw,motion,hit)=>{
    const {e,events,hand,centre}=setup(dir,'wide');
    const angle=yaw*Math.PI/180,radius=coreFaceDepth(e.radiusAt(0))+e.fistRadius;
    const normal=new Vector3(side*Math.sin(angle),0,Math.cos(angle)).multiplyScalar(radius);
    const metal:boolean[]=[];
    events.on('deflect',event=>metal.push(!!event.metal));
    const result=e.strike(0,hand,normal.length(),-side*motion*8,0,0,1,centre.z,normal.x,normal.y,normal.z);
    if(hit)expect(result).toBeGreaterThan(0);
    else expect(result).toBe(-1);
    expect(metal).toEqual(hit?[]:[true]);
  });
});

const zeroRecoil={x:0,y:0,z:0};
function trackedSwing(e:GameEngine,hand:Hand,from:Vector3,to:Vector3,time=1){
  const previous=time-1/90,history=new FistHistory(),power=new ControllerPowerHistory();
  for(const [offset,at] of [[from,previous],[to,time]] as const){
    const x=e.x(0,at)+offset.x,y=e.y(0,at)+offset.y,z=e.z(0,at)+offset.z;
    history.sample(x,y,z,at);power.sample(x,y,z,at);
  }
  e.time=time;
  return e.strikeTracked(0,hand,history,time,previous,e.head,zeroRecoil,zeroRecoil,power);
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

it('keeps a far-side hook metallic until the fist withdraws from the capsule',()=>{
  const {e,events,hand}=setup('R','wide');
  const metal:(boolean|undefined)[]=[];
  events.on('deflect',event=>metal.push(event.metal));
  const r=e.radiusAt(0)+e.fistRadius,depth=.12;
  function swing(from:number,to:number,time:number){
    return trackedSwing(e,hand,new Vector3(from,0,depth),new Vector3(to,0,depth),time);
  }
  expect(swing(r+.05,r-.02,.7)).toBe(-1);
  expect(swing(r+.005,r-.03,.8)).toBeNull();
  expect(metal).toEqual([true]);
  expect(swing(r+.05,r+.06,.9)).toBeNull();
  expect(swing(-r-.05,-r+.04,1)).toMatchObject({grade:'PERFECT'});
});

it.each([[0,0],[0,.12],[.59,.12]])('rejects %s m/s inside a passing capsule after %s m of prior motion',(speed,priorMotion)=>{
  const {e,hand,centre}=setup('R','wide');
  const history=new FistHistory(),power=new ControllerPowerHistory(),dt=1/90;
  const x=centre.x-.1,z=centre.z-.04;
  history.sample(x-priorMotion,centre.y,z,1-2*dt);
  history.sample(x-speed*dt,centre.y,z,1-dt);
  history.sample(x,centre.y,z,1);
  if(priorMotion)expect(Math.hypot(history.vx,history.vy,history.vz)).toBeGreaterThan(.6);
  expect(e.strikeTracked(0,hand,history,1,1-dt,e.head,zeroRecoil,zeroRecoil,power)).toBeNull();
  expect(e.stats.score).toBe(0);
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
