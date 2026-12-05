import { appendFileSync } from 'node:fs';
import { expect,it } from 'vitest';
import { Vector3 } from 'three';
import { GameEngine,prepareLayout } from './engine';
import { GameEvents } from './events';
import { coreFaceDepth,DIRECTIONS,openingAxis,SWEEP_DEPTH_TOLERANCE } from './judge';
import { PULLBACK_SPEED } from './punchMotion';
import { TrackedHand } from './trackedHand';
import type { Chart,Direction,Hand,PunchNote } from './types';

const cases=['alternating','repeats','early','late','cross-lane','same-lane','dropped','diagonal','intended','opposite','angled F',
  'rest','beside','withdraw','straight into shaped'] as const;
const contactCases=['short','short recoil','glance 30','glance 60','glance 75','glance 85','parallel','beyond 90'] as const;
type Scenario=typeof cases[number];
type ContactScenario=typeof contactCases[number];
const shaped:Direction[]=['R','L','U','UL','UR','D','DL','DR'];

function random(seed:number){
  return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
}
function simulate(kind:Scenario,hz:number){
  const rng=random(1347+hz),count=224,notes:PunchNote[]=[];
  const negative=kind==='rest'||kind==='beside';
  let t=2;
  for(let i=0;i<count;i++){
    const repeat=kind==='repeats',hand:Hand=repeat||i%2===0?'L':'R';
    const dir=kind==='straight into shaped'||['intended','diagonal','opposite'].includes(kind)?shaped[i%8]:'F';
    notes.push({t,b:t*2,k:'punch',hand,dir,row:'mid',col:kind==='cross-lane'?i%3-1:0});
    t+=repeat?1/(2+i%2):(kind==='cross-lane'||kind==='same-lane')?[.12,.25][i%2]:1/(4+i%4);
  }
  const events=new GameEvents(),chart={duration:t+2,bpm:120,difficulty:{id:'normal'},notes} as Chart;
  const profile={height:170,weight:65,reach:.68,offsetMs:0,maxSpeed:4.5};
  const layout=prepareLayout(chart,profile,1.6);
  // Controlled placements stress overlapping hand paths and identical lanes
  // independently of the chart layout's own overlap avoidance.
  for(const point of layout.points)if(point){
    if(kind==='cross-lane')point.x=-point.x;
    if(kind==='same-lane'){point.x=0;point.y=1.30;}
  }
  const engine=new GameEngine(chart,profile,events,layout);
  const strokes=notes.map((n,i)=>{
    const angle=kind==='angled F'?70*i/(count-1):kind==='diagonal'||kind==='opposite'?30+(i%31):
      kind==='intended'?Math.acos(-DIRECTIONS[n.dir][2])*180/Math.PI:kind==='cross-lane'?60:0;
    const rad=angle*Math.PI/180,d=DIRECTIONS[n.dir],side=kind==='opposite'?-1:1;
    const v=new Vector3(d[0]||(d[1]?0:n.hand==='L'?1:-1),d[1],0).normalize().multiplyScalar(side*Math.sin(rad));
    v.z=kind==='withdraw'?1:-Math.cos(rad);
    const speed=.8+2.2*rng(),length=Math.min(.1+.2*rng(),speed*(kind==='repeats'?.17:.14));
    const at=n.t+(kind==='early'?-.038:kind==='late'?.058:0);
    const anchor=new Vector3(engine.x(i),engine.y(i),engine.z(i,at)).addScaledVector(v,-.22);
    if(n.dir!=='F')anchor.z+=.16;
    if(kind==='withdraw')anchor.z=engine.z(i,at)+.20;
    if(kind==='rest')anchor.z=engine.beatAt(i)+.05;
    if(kind==='beside')anchor.x+=.50;
    const cruise=length/speed,ramp=.1*cruise;
    const start=at+.030-.65*cruise-ramp/2,base=anchor.clone().addScaledVector(v,-.65*length);
    if(kind==='rest')base.copy(anchor);
    return {i,start,end:start+cruise+ramp,ramp,base,v,speed,length};
  });
  const hands=[strokes.filter(s=>notes[s.i].hand==='L'),strokes.filter(s=>notes[s.i].hand==='R')];
  const cursors=[0,0],positions=[new Vector3(),new Vector3()];
  const tracked=[new TrackedHand(),new TrackedHand()];
  const reasons=notes.map(()=>new Set<string>()),hits=new Set<number>(),deflects=new Set<number>();
  let metal=0,outward=0,outwardHits=0,recentInwardHits=0;
  engine.trace=(i,hand,code)=>{
    if(hand!==notes[i].hand)return;
    reasons[i].add(code);
    if(kind==='withdraw'){
      const motion=tracked[Number(hand==='R')].motion;
      if(code==='outward')outward++;
      if(code==='hit'&&motion.currentInward<=-PULLBACK_SPEED+1e-9){
        if(motion.recentInward)recentInwardHits++;
        else outwardHits++;
      }
    }
  };
  events.on('hit',e=>{if(e.grade!=='MISS')hits.add(e.index);});
  events.on('deflect',e=>{
    if(e.hand===notes[e.index].hand)deflects.add(e.index);
    if(e.metal)metal++;
  });
  const expire=(i:number,score:number,x:number,y:number,z:number,miss:boolean)=>{engine.break(i,score,x,y,z,engine.time,miss);};
  let gapEnd=0,nextGap=0;
  for(let frame=0; ;frame++){
    const time=1+frame/hz;
    if(time>t+.4)break;
    if(kind==='dropped'&&nextGap<count&&time>=notes[nextGap].t-.036){
      // A burst spanning the whole face at each refresh rate.
      gapEnd=time+.072;nextGap+=4;
    }
    if(time<gapEnd||frame%47===13)continue;
    const duplicate=frame%71===20;
    engine.advance(time,time,false,expire,true);
    for(let h=0;h<2;h++){
      const queue=hands[h];if(!queue.length)continue;
      const prediction=.020+.020*(1+Math.sin(time*.7))/2,poseTime=time+prediction;
      while(cursors[h]+1<queue.length&&queue[cursors[h]+1].start<=poseTime)cursors[h]++;
      const s=queue[cursors[h]],next=queue[cursors[h]+1],p=positions[h];
      if(!duplicate){
        p.copy(kind==='rest'?queue[0].base:s.base);
        if(kind!=='rest'){
          if(poseTime<=s.end){
            const age=Math.max(0,poseTime-s.start),left=s.end-poseTime;
            const travel=age<s.ramp?s.speed*age*age/(2*s.ramp):left<s.ramp
              ?s.length-s.speed*left*left/(2*s.ramp):s.speed*(age-s.ramp/2);
            p.addScaledVector(s.v,travel);
          }
          else{
            const hold=kind==='withdraw'?.085:.015;
            const recovery=Math.max(.015,Math.min(.14,(next?next.start-s.end:.25)-hold-.025));
            const phase=Math.min(1,Math.max(0,(poseTime-s.end-hold)/recovery));
            const u=phase*phase*(3-2*phase);
            if(next)p.lerp(next.base,u);
            p.addScaledVector(s.v,s.length*(1-u));
          }
        }
        p.x+=(rng()-.5)*.006;p.y+=(rng()-.5)*.006;p.z+=(rng()-.5)*.006;
      }
      tracked[h].sample(p.x,p.y,p.z,time,time,engine.head.z);
    }
    for(let i=engine.first;i<count&&engine.appearAt(i)<=time;i++){
      for(let h=0;h<2&&!engine.states[i];h++)if(hands[h].length)
        engine.strikeTracked(i,h?'R':'L',tracked[h],time);
    }
    engine.resolveMisses(expire,tracked);
  }
  const counts:Record<string,number>={},misses:{index:number;reason:string}[]=[];
  for(let i=0;i<count;i++)if(!hits.has(i)){
    const key=[...reasons[i]].filter(r=>r!=='outside').join('+')||'outside';
    counts[key]=(counts[key]??0)+1;misses.push({index:i,reason:key});
  }
  return {hz,count,hits:hits.size,deflects:deflects.size,metal,negative,counts,misses,
    outward,outwardHits,recentInwardHits};
}
it.each(cases)('Quest pose replay: %s',kind=>{
  const rows=[72,90,120].map(hz=>simulate(kind,hz));
  if(process.env.HIT_REPORT)appendFileSync(process.env.HIT_REPORT,JSON.stringify({kind,rows})+'\n');
  for(const row of rows){
    const context=kind+' / '+row.hz+' Hz / '+JSON.stringify(row.counts);
    if(row.negative){
      expect(row.hits,context).toBe(0);
      expect(row.deflects,context).toBe(0);
    }else if(kind==='withdraw'){
      expect(row.outward,context).toBeGreaterThan(0);
      expect(row.outwardHits,context).toBe(0);
      // Moving back to set up the next stroke supplies real inward motion in
      // this replay. The existing short-recoil exception still accepts it.
      expect(row.recentInwardHits,context).toBeGreaterThan(0);
    }else if(kind==='opposite'){
      expect(row.hits,context).toBeGreaterThan(0);
      expect(row.hits+row.deflects,context).toBe(row.count);
      expect(row.metal,context).toBe(row.deflects);
    }else{
      expect(row.hits/row.count,context).toBeGreaterThanOrEqual(.995);
      if(kind==='angled F')expect(row.metal,context).toBe(row.count-row.hits);
      else expect(row.metal,context).toBe(0);
    }
  }
});

function simulateContact(kind:ContactScenario,hz:number){
  const rng=random(14571+hz),count=224;
  const angle=kind.startsWith('glance')?Number(kind.slice(7)):kind==='parallel'?90:kind==='beyond 90'?100:0;
  const short=kind.startsWith('short');
  const hitsByDir:Record<string,number>={},attemptsByDir:Record<string,number>={};
  const misses:{index:number;dir:Direction;speed:number;length:number;reasons:string[]}[]=[];
  let hits=0,metal=0,pullbacks=0;
  for(let i=0;i<count;i++){
    const side=new Vector3(i%4===0?1:i%4===1?-1:0,i%4===2?1:i%4===3?-1:0,0);
    const family=Math.floor(i/4)%4;
    // Each family sees all four azimuths. Where a pure cardinal approach to an
    // uppercut or hammer would be a straight, keep the azimuth's sign and add
    // a diagonal component before rotating by the requested incidence.
    const dir:Direction=family===0?'F':family===1?(side.x<0?'L':'R'):family===2?'U':'D';
    const hand=dir==='L'?'R':'L';
    const notes:PunchNote[]=[{k:'punch',t:1,b:2,hand,dir,row:'mid',col:0}];
    const chart={notes,bpm:120,duration:3,difficulty:{id:'normal'}} as Chart;
    const profile={height:170,weight:65,reach:.68,offsetMs:0,maxSpeed:4.5};
    const events=new GameEvents(),layout=prepareLayout(chart,profile,1.6);
    const point=layout.points[0]!;
    point.x=0;point.y=1.6;
    const engine=new GameEngine(chart,profile,events,layout),input=new TrackedHand();
    events.on('deflect',e=>{if(e.metal)metal++;});
    const at=notes[0].t+.045;
    const centre=new Vector3(engine.x(0),engine.y(0),engine.z(0,at));
    const axis=new Vector3();
    openingAxis(dir,0,0,1,axis);
    const tangent=side.clone().addScaledVector(axis,-side.dot(axis)).normalize();
    const radians=angle*Math.PI/180,inward=axis.clone().negate();
    const direction=inward.clone().multiplyScalar(Math.cos(radians)).addScaledVector(tangent,Math.sin(radians));
    if(dir!=='F'&&direction.z<-Math.cos(29*Math.PI/180)){
      const diagonal=side.x?new Vector3(0,.9165,0):new Vector3(.9165,0,0);
      direction.copy(inward).multiplyScalar(Math.cos(radians)).addScaledVector(
        tangent.multiplyScalar(.4).add(diagonal).normalize(),Math.sin(radians));
    }
    expect(direction.angleTo(inward)*180/Math.PI).toBeCloseTo(angle,5);
    if(dir!=='F')expect(-direction.z).toBeLessThan(Math.cos(25*Math.PI/180));
    const cap=dir==='F'?0:SWEEP_DEPTH_TOLERANCE;
    const radius=engine.radiusAt(0),fist=engine.fistRadius;
    const speed=short?.6+.9*rng():1.8+1.2*rng();
    const length=.05+.10*rng(),ramp=Math.min(.075,length/speed*.55);
    const duration=length/speed+ramp,start=at-duration;
    const relative=direction.clone().multiplyScalar(speed);
    relative.z-=engine.speed;
    const contact=centre.clone();
    contact.z+=cap;
    contact.addScaledVector(short?axis:relative.normalize().negate(),short?coreFaceDepth(radius)+fist-.004:radius+fist);
    const base=contact.clone().addScaledVector(direction,-length),p=new Vector3();
    const offset=rng()/hz;
    const reasons=new Set<string>();
    engine.trace=(_i,_h,code)=>{if(code!=='outside')reasons.add(code);};
    let struck=false;
    attemptsByDir[dir]=(attemptsByDir[dir]??0)+1;
    for(let frame=0; ;frame++){
      const time=.45+offset+frame/hz,age=time-start,left=at-time;
      if(time>1.22)break;
      if(frame%47===13)continue;
      if(frame%71!==20){
        if(short){
          const travel=age<=0?0:age<ramp?speed*age*age/(2*ramp):left>=ramp?speed*(age-ramp/2):
            left>=0?length-speed*left*left/(2*ramp):length;
          const recoil=kind==='short recoil'&&left<0?(.01+.01*(i%3)/2)*Math.min(1,-left/.035):0;
          p.copy(base).addScaledVector(direction,travel-recoil);
        }else{
          p.copy(contact).addScaledVector(direction,speed*Math.max(-.12,Math.min(.10,time-at)));
        }
        p.x+=(rng()-.5)*.006;p.y+=(rng()-.5)*.006;p.z+=(rng()-.5)*.006;
      }
      input.sample(p.x,p.y,p.z,time,time,0);
      engine.time=time;
      const result=engine.strikeTracked(0,hand,input,time);
      if(result!==null&&result!==-1){struck=true;break;}
    }
    if(struck){hits++;hitsByDir[dir]=(hitsByDir[dir]??0)+1;}
    else if(reasons.has('outward')&&kind==='beyond 90')pullbacks++;
    else misses.push({index:i,dir,speed,length,reasons:[...reasons]});
  }
  return {hz,count,hits,metal,pullbacks,hitsByDir,attemptsByDir,misses};
}

it.each(contactCases)('Quest contact replay: %s',kind=>{
  const rows=[72,90,120].map(hz=>simulateContact(kind,hz));
  if(process.env.HIT_REPORT)appendFileSync(process.env.HIT_REPORT,JSON.stringify({kind,rows})+'\n');
  for(const row of rows){
    const context=kind+' / '+row.hz+' Hz / '+JSON.stringify(row.misses);
    if(kind==='beyond 90'){
      expect(row.hits,context).toBeGreaterThan(0);
      expect(row.hits+row.pullbacks,context).toBe(row.count);
    }else{
      expect(row.hits/row.count,context).toBeGreaterThanOrEqual(.995);
      expect(row.metal,context).toBe(0);
    }
  }
});
