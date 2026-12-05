/** Run from the repository root: npx tsx tools/sword-judge-table.ts */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Vector3} from 'three';
import {TrackedBlade} from '../src/game/bladeSweep';
import {GameEngine} from '../src/game/engine';
import {GameEvents} from '../src/game/events';
import {hittable} from '../src/game/judge';
import {DEFAULT_ORB_SCALE,ORB_SCALES} from '../src/game/punchLayout';
import {cutAxes} from '../src/game/swordLayout';
import type {Hand,SlashNote,SwordChart} from '../src/game/types';
import {BLADE_RADIUS} from '../src/objects/swords/blades';

const version=process.argv[2]??'field';
if(version!=='before'&&version!=='after'&&version!=='thick'&&version!=='field')throw Error('before, after, thick, field 중 하나를 지정해 주세요.');
const bladeRadius=version==='thick'||version==='field'?BLADE_RADIUS:0;
const out='.local/review/sword-judge';
mkdirSync(out,{recursive:true});
const directions=['L','R','U','D','UL','UR','DL','DR'] as const;
const angles=[0,-20,20,-45,45,-70,70,-100,100,-150,150,180];
const offsets=[0,-4,4,-8,8,-12,12,-16,16,-20,20,-24,24,-28,28,-32,32];
const positions=[.2,.4,.6,.8,.95];
const speeds=[1,3,8,20,30];
const phases=[-.08,-.04,0,.04,.08];
const rates=[72,90,120,-72];
const attitudes=['정면','위 45°','바깥 30°','와이퍼'] as const;
const scales=[ORB_SCALES[0],DEFAULT_ORB_SCALE,ORB_SCALES[ORB_SCALES.length-1]];
const lanes=[-2,-1,1,2] as const;
const rows=[0,1,2] as const;
const cells=rows.flatMap(row=>lanes.map(col=>({col,row})));
const profile={height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0,swordSpread:100};
const note:SlashNote={t:5,b:10,k:'slash',hand:'L',dir:'R',col:-1,row:1};
type SlashChart=SwordChart&{notes:SlashNote[]};
const source:SlashChart={format:2,mode:'sword',duration:9,songId:'table',title:'판정 표',audio:'',bpm:120,offset:0,
  difficulty:{id:'normal',avgHPM:60,peakHPM:120,focus:'베기'},notes:[]};
const make=(notes:SlashNote[],orbScale=DEFAULT_ORB_SCALE)=>new GameEngine({...source,notes},{...profile,orbScale},new GameEvents());
const radians=Math.PI/180,arc=110*radians;
const groupNames=['세로','가로','대각'];
const group=(dir:SlashNote['dir'])=>dir==='U'||dir==='D'?0:dir==='L'||dir==='R'?1:2;

interface Frame {t:number;bx:number;by:number;bz:number;tx:number;ty:number;tz:number;dropped:boolean}
interface Arc {frames:Frame[];x:number;y:number;aim:Vector3}

/** Translation and rotation are linear in angle. Solve angular speed from the full tip velocity at crossing. */
function swing(dir:SlashNote['dir'],e:number,attitude:number,speed:number,hz:number,hand:Hand='L'):Arc{
  const [dx,dy]=cutAxes[dir],c=Math.cos(e*radians),s=Math.sin(e*radians);
  const x=dx*c-dy*s,y=dx*s+dy*c;
  const travel=new Vector3(x,y,0);
  const aim=attitude===3?new Vector3(-y,x,0).multiplyScalar(x<0?-1:1):
    attitude===1?new Vector3(0,Math.SQRT1_2,-Math.SQRT1_2):
    attitude===2?new Vector3(hand==='L'?-.5:.5,0,-Math.sqrt(.75)):new Vector3(0,0,-1);
  const tangent=travel.clone();
  if(aim.z)tangent.z=-(aim.x*x+aim.y*y)/aim.z;
  tangent.normalize();
  const drift=.30/arc,omega=speed/tangent.clone().addScaledVector(travel,drift).length();
  const step=1/Math.abs(hz),side=Math.ceil(arc/(2*omega*step))+1;
  const frames:Frame[]=[];
  for(let frame=-side;frame<=side;frame++){
    const t=frame*step,theta=Math.max(-arc/2,Math.min(arc/2,omega*t));
    const base=travel.clone().multiplyScalar(theta*drift);
    const tip=base.clone().addScaledVector(aim,Math.cos(theta)).addScaledVector(tangent,Math.sin(theta));
    frames.push({t,bx:base.x,by:base.y,bz:base.z,tx:tip.x,ty:tip.y,tz:tip.z,dropped:hz<0&&frame===0});
  }
  return {frames,x,y,aim};
}
const base=new Vector3(),tip=new Vector3();
function sample(input:TrackedBlade,frame:Frame,time:number,x:number,y:number,z:number){
  if(frame.dropped){input.missing(time);return false;}
  base.set(x+frame.bx,y+frame.by,z+frame.bz);
  tip.set(x+frame.tx,y+frame.ty,z+frame.tz);
  input.sample(base,tip,time,time,0);
  return true;
}
const newCounts=()=>({total:0,hits:0,clangs:0,empty:0,good:0,goodFail:0,reverse:0,reverseHit:0,
  core:0,coreFail:0,margin:0,marginFail:0,extraClangs:0});
type Counts=ReturnType<typeof newCounts>;
function tally(v:Counts,hit:boolean,clang:number,e:number,o:number,r:number,inside:boolean,weight:number){
  v.total+=weight;
  if(hit)v.hits+=weight;
  if(clang)v.clangs+=weight*clang;
  if(!hit&&!clang)v.empty+=weight;
  if(clang>1)v.extraClangs+=weight;
  if(inside&&Math.abs(e)<=100&&o<=r+.09+bladeRadius+1e-9){v.good+=weight;if(!hit)v.goodFail+=weight;}
  if(Math.abs(e)>=150){
    v.reverse+=weight;if(hit)v.reverseHit+=weight;
    if(o<=r+bladeRadius-.02+1e-9){v.core+=weight;if(clang!==1)v.coreFail+=weight;}
    if(o>=r+bladeRadius+.01-1e-9&&o<=r+bladeRadius+.09+1e-9){v.margin+=weight;if(hit||clang)v.marginFail+=weight;}
  }
}
function solo(){
  const totals=groupNames.map(newCounts),reachable=groupNames.map(newCounts);
  const breakdown=new Map<string,Counts>();
  const failureReasons:Record<string,number>={};
  const examples:Record<string,string>={};
  const pose=new TrackedBlade();
  let diagnostic:string='outside',lastAngle:number|null=null,clang=0,cellChecks=0,cellDifferences=0;
  const reverseAngles={unmeasured:0,forward:0,oblique:0};
  for(const scale of scales)for(const dir of directions){
    const engines=cells.map(cell=>make([{...note,...cell,dir}],scale));
    for(const engine of engines){
      engine.events.on('deflect',v=>{if(v.kind==='clang')clang++;});
      engine.trace=(_i,_h,reason,_vx,_vy,_vz,_offset,_x,_y,_z,_speed,_incidence,angle)=>{
        if(reason!=='outside'){diagnostic=reason;lastAngle=angle??null;}
      };
    }
    const engine=engines[0],r=engine.radiusAt(0),g=group(dir);
    function trial(game:GameEngine<SlashChart>,stroke:Arc,u:number,o:number,at:number){
      const x=game.x(0)-stroke.y*o-stroke.aim.x*u,y=game.y(0)+stroke.x*o-stroke.aim.y*u;
      const z=game.z(0,at)-stroke.aim.z*u;
      game.states[0]=0;game.contacts.fill(0);game.deflects=0;pose.reset();
      clang=0;diagnostic='outside';lastAngle=null;
      for(const frame of stroke.frames){
        const time=at+frame.t;
        if(!sample(pose,frame,time,x,y,z))continue;
        game.time=time;
        game.strikeBlade(0,'L',pose,time);
        if(game.states[0])break;
      }
      return game.states[0]===1;
    }
    for(const [attitude,label] of attitudes.entries())for(const e of angles)for(const speed of speeds)for(const hz of rates){
      const stroke=swing(dir,e,attitude,speed,hz);
      for(const u of positions)for(const cm of offsets)for(const phase of phases){
        const at=5+phase,o=cm/100,depth=engine.z(0,at),pivot=-depth+stroke.aim.z*u;
        const inside=hittable(depth,engine.reach,r,engine.beatAt(0));
        const hit=trial(engine,stroke,u,o,at),clangs=Number(clang);
        const weight=cells.length;
        tally(totals[g],hit,clangs,e,Math.abs(o),r,inside,weight);
        if(hit&&Math.abs(e)>=150){
          const angle=lastAngle as number|null;
          if(angle===null)reverseAngles.unmeasured+=weight;
          else if(angle<=100)reverseAngles.forward+=weight;
          else reverseAngles.oblique+=weight;
        }
        if(pivot>=.35&&pivot<=.55)tally(reachable[g],hit,clangs,e,Math.abs(o),r,inside,weight);
        for(const key of [label,speed+' m/s',Math.abs(e)+'°',cm+' cm',(phase*1000)+' ms',hz+' Hz','크기 '+scale,'칼날 '+u]){
          let stats=breakdown.get(key);
          if(!stats){stats=newCounts();breakdown.set(key,stats);}
          tally(stats,hit,clangs,e,Math.abs(o),r,inside,weight);
        }
        if(!hit&&inside&&Math.abs(e)<=100&&Math.abs(o)<=r+.09+bladeRadius+1e-9){
          const cause=diagnostic;
          failureReasons[cause]=(failureReasons[cause]??0)+weight;
          examples[cause]??=[dir,label,e+'°',cm+' cm',u,speed+' m/s',phase*1000+' ms',hz+' Hz',scale,
            '측정 각도 '+(lastAngle??'—')].join(' / ');
        }
        // Sweep all 12 positions on a deterministic slice; S1 has no absolute XY dependency.
        if(u===.6&&cm%8===0&&phase===0&&speed===8&&(hz===72||hz===-72)){
          for(const shifted of engines.slice(1)){
            cellChecks++;
            if(trial(shifted,stroke,u,o,at)!==hit||clang!==clangs)cellDifferences++;
          }
        }
      }
    }
  }
  return {totals,reachable,breakdown:Object.fromEntries(breakdown),failureReasons,examples,cellChecks,cellDifferences,reverseAngles};
}
interface Action {slot:number;hand:Hand;frame:Frame;t:number;x:number;y:number;z:number;reset:boolean}
function arcActions(game:GameEngine<SlashChart>,index:number,stroke:Arc,u:number,o:number,at:number,slot:number):Action[]{
  const {hand}=game.chart.notes[index],x=game.x(index)-stroke.y*o-stroke.aim.x*u,
    y=game.y(index)+stroke.x*o-stroke.aim.y*u,z=game.z(index,at)-stroke.aim.z*u;
  return stroke.frames.map((frame,i)=>({slot,hand,frame,t:at+frame.t,x,y,z,reset:i===0}));
}
function straight(hand:Hand,slot:number,x:number,y:number,z:number,dx:number,dy:number,start:number,hz=120):Action[]{
  const intervals=Math.round(hz*.10);
  return Array.from({length:intervals+1},(_,i)=>{
    const f=i/intervals,frame={t:0,bx:dx*f,by:dy*f,bz:.5,tx:dx*f,ty:dy*f,tz:-.5,dropped:false};
    return {hand,slot,frame,t:start+i/hz,x,y,z,reset:i===0};
  });
}
function play(game:GameEngine<SlashChart>,actions:Action[]){
  const blades=[new TrackedBlade(),new TrackedBlade()],byNote=game.chart.notes.map(()=>({hit:false,early:false,slot:-1,hand:''}));
  let slot=-1,clangs=0,wrong=0,deflect=0,otherClangs=0,otherDeflects=0,offset=0;
  game.trace=(i,hand,reason,_vx,_vy,_vz,at)=>{
    if(reason==='hit')offset=at;
    if(reason==='wrong_hand'||String(reason)==='reverse'){
      deflect++;if(hand!==game.chart.notes[i].hand)otherDeflects++;
    }
  };
  game.events.on('deflect',event=>{
    if(event.kind==='clang'){
      clangs++;if(event.hand!==game.chart.notes[event.index].hand)otherClangs++;
    }
  });
  game.events.on('hit',event=>{
    const result=byNote[event.index];
    result.hit=true;result.early=offset<-.060;result.slot=slot;result.hand=event.hand;
    if(event.hand!==game.chart.notes[event.index].hand)wrong++;
  });
  actions.sort((a,b)=>a.t-b.t||a.slot-b.slot);
  for(const action of actions){
    const blade=blades[Number(action.hand==='R')];
    if(action.reset)blade.reset();
    slot=action.slot;
    if(!sample(blade,action.frame,action.t,action.x,action.y,action.z))continue;
    game.time=action.t;
    for(let i=0;i<byNote.length;i++)game.strikeBlade(i,action.hand,blade,action.t);
  }
  return {byNote,clangs,deflects:game.deflects,traceDeflects:deflect,wrong,otherClangs,otherDeflects};
}
type Play=ReturnType<typeof play>;
const newPair=()=>({trials:0,both:0,hits:0,clangs:0,deflects:0,traceDeflects:0,wrong:0});
function pair(){
  const outcomes={가로:newPair(),세로:newPair(),직선:newPair()},cross={trials:0,hits:0,clangs:0,deflects:0,wrong:0};
  function total(row:ReturnType<typeof newPair>,r:Play){
    row.trials++;const hits=r.byNote.filter(n=>n.hit).length;
    row.hits+=hits;row.both+=Number(hits===2);row.clangs+=r.clangs;row.deflects+=r.deflects;row.traceDeflects+=r.traceDeflects;row.wrong+=r.wrong;
  }
  for(const a of cells)for(const b of cells){
    const horizontal=a.row===b.row&&lanes.indexOf(b.col)-lanes.indexOf(a.col)===1;
    const vertical=a.col===b.col&&b.row-a.row===1;
    if(!horizontal&&!vertical)continue;
    for(const left of directions)for(const right of directions){
      const notes:SlashNote[]=[{...note,...a,dir:left},{...note,...b,hand:'R',dir:right}];
      for(const o of [0,-.08,.08]){
        const game=make(notes);
        const first=swing(left,0,0,20,120),second=swing(right,0,0,20,120,'R');
        total(horizontal?outcomes.가로:outcomes.세로,play(game,[
          ...arcActions(game,0,first,.60,o,5,0),...arcActions(game,1,second,.60,o,5,1),
        ]));
      }
      for(const i of [0,1]){
        const game=make(notes),j=1-i,ux=game.x(j)-game.x(i),uy=game.y(j)-game.y(i),gap=Math.hypot(ux,uy);
        const dx=ux/gap,dy=uy/gap,lead=(1-gap)/2;
        const across=straight(notes[i].hand,i,game.x(i)-lead*dx,game.y(i)-lead*dy,game.beatAt(i),dx,dy,4.95);
        const result=play(game,across);
        total(outcomes.직선,result);
        cross.trials++;cross.hits+=Number(result.byNote[j].hit);cross.clangs+=result.otherClangs;
        cross.deflects+=result.otherDeflects;cross.wrong+=result.wrong;
      }
    }
  }
  return {outcomes,cross};
}
function stream(){
  return [.125,.167,.250].map(gap=>{
    let hits=0,early=0,stolen=0,clangs=0,total=0;
    for(const hand of ['L','R'] as const)for(const dir of directions)for(const hz of rates){
      const [dx,dy]=cutAxes[dir],reverse=directions.find(d=>cutAxes[d][0]===-dx&&cutAxes[d][1]===-dy)!;
      const a={col:-1 as const,row:1 as const};
      const b=dy===0?{col:1 as const,row:1 as const}:{col:(dx===0?-1:1) as -1|1,row:(dy>0?2:0) as 0|2};
      const ordered=(dy===0?dx>0:dy>0)?[a,b]:[b,a];
      const notes=Array.from({length:4},(_,i)=>({...note,...ordered[i%2],hand,dir:i%2?reverse:dir,t:5+i*gap,b:10+2*i*gap}));
      const game=make(notes);
      const result=play(game,notes.flatMap((n,i)=>arcActions(game,i,swing(n.dir,0,0,30,hz,hand),.60,0,n.t,i)));
      total+=notes.length;hits+=result.byNote.filter(n=>n.hit).length;early+=result.byNote.filter(n=>n.early).length;
      stolen+=result.byNote.filter((n,i)=>n.hit&&n.slot!==i).length;clangs+=result.clangs;
    }
    return {gap,total,hits,early,stolen,clangs};
  });
}
function windup(){
  const result={여유:{trials:0,windHit:0,windClang:0,forwardHit:0},구슬:{trials:0,windHit:0,windClang:0,forwardHit:0}};
  for(const scale of scales)for(const dir of directions)for(const hand of ['L','R'] as const)for(const region of ['여유','구슬'] as const){
    const game=make([{...note,dir,hand}],scale),[dx,dy]=cutAxes[dir];
    const x=game.x(0),y=game.y(0),z=game.beatAt(0),o=region==='여유'?game.radiusAt(0)+.05:0;
    // Hold the blade depth through the turnaround; move sideways clear of the bead between passes.
    const wind=straight(hand,0,x+.6*dx-o*dy,y+.6*dy+o*dx,z,-1.2*dx,-1.2*dy,4.90);
    const forward=straight(hand,1,x-.6*dx,y-.6*dy,z,1.2*dx,1.2*dy,5.02);
    let windClang=0;game.events.on('deflect',e=>{if(e.time<5.02)windClang++;});
    const r=play(game,[...wind,...forward]),v=result[region];
    v.trials++;v.windHit+=Number(r.byNote[0].slot===0);v.windClang+=windClang;v.forwardHit+=Number(r.byNote[0].slot===1);
  }
  return result;
}
const path=join(out,version+'.json');
// Reuse S1 only if the model for it and the engine are unchanged (e.g. revising a later fixture).
const after={s1:process.argv.includes('--reuse-s1')?JSON.parse(readFileSync(path,'utf8')).s1 as ReturnType<typeof solo>:solo(),
  s2:pair(),s3:stream(),s4:windup()};
writeFileSync(path,JSON.stringify(after,null,2)+'\n');
const baseline=version==='field'?'thick':version==='thick'?'after':'before';
const before:typeof after=version==='before'?after:JSON.parse(readFileSync(join(out,baseline+'.json'),'utf8'));
const compare=(a:number,b:number)=>version==='before'?String(a):a+' → '+b;
const lines=['# 듀얼 소드 판정 표','',
  version==='field'?'소드 기본 반지름 20 → 19 cm, 레인·높이 간격 30 → 36 cm. 양쪽 모두 반지름 4.125 cm 캡슐 판정.':
    version==='thick'?'이전 선 판정 → 반지름 4.125 cm 캡슐 판정. S1의 오프셋 집계 범위도 반지름만큼 이동했다.':
    version==='before'?'변경 전 실측':'변경 전 → 변경 후 실측','',
  '## S1 단일 타깃','',
  '| 방향 | 정방향·유효 깊이 실패 | 역방향 득점 | 역방향 구슬 클랭 ≠ 1 | 역방향 여유 반응 |',
  '| --- | ---: | ---: | ---: | ---: |'];
for(const [i,label] of groupNames.entries()){
  const b=before.s1.totals[i],a=after.s1.totals[i];
  lines.push('| '+label+' | '+compare(b.goodFail,a.goodFail)+' / '+a.good+' | '+compare(b.reverseHit,a.reverseHit)+' / '+a.reverse+
    ' | '+compare(b.coreFail,a.coreFail)+' / '+a.core+' | '+compare(b.marginFail,a.marginFail)+' / '+a.margin+' |');
}
lines.push('','## S2 양손 타깃','',
  '| 배치 | 시도 | 두 타깃 득점 | 득점 | 클랭 | 튕김 | 튕김 기록 | 반대 손 득점 |','| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for(const key of ['가로','세로','직선'] as const){
  const a=after.s2.outcomes[key],b=before.s2.outcomes[key];
  lines.push('| '+key+' | '+a.trials+' | '+[compare(b.both,a.both),compare(b.hits,a.hits),compare(b.clangs,a.clangs),
    compare(b.deflects,a.deflects),compare(b.traceDeflects,a.traceDeflects),compare(b.wrong,a.wrong)].join(' | ')+' |');
}
lines.push('','직선은 한 검만 보내므로 타깃 두 개 득점의 기대값은 0이다. 직선의 이웃 손 타깃 득점 '+
  compare(before.s2.cross.hits,after.s2.cross.hits)+' / '+after.s2.cross.trials+' · 이웃 클랭 '+
  compare(before.s2.cross.clangs,after.s2.cross.clangs)+' · 이웃 튕김 기록 '+compare(before.s2.cross.deflects,after.s2.cross.deflects)+'. 자기 타깃에 대해서는 직선 방향과 노트 방향이 반대일 수 있다.',
  '', '## S3 같은 손 연타','',
  '| 간격 (ms) | 득점 | 60 ms 초과 조기 득점 | 이웃 스트로크가 소비 | 클랭 |',
  '| --- | ---: | ---: | ---: | ---: |');
for(const [i,a] of after.s3.entries()){
  const b=before.s3[i];
  lines.push('| '+Math.round(1000*a.gap)+' | '+compare(b.hits,a.hits)+' / '+a.total+' | '+compare(b.early,a.early)+
    ' | '+compare(b.stolen,a.stolen)+' | '+compare(b.clangs,a.clangs)+' |');
}
lines.push('','## S4 역방향 준비 동작','',
  '| 경로 | 시도 | 준비 동작 득점 | 준비 동작 클랭 | 이후 정방향 득점 |','| --- | ---: | ---: | ---: | ---: |');
for(const key of ['여유','구슬'] as const){
  const a=after.s4[key],b=before.s4[key];
  lines.push('| '+key+' | '+a.trials+' | '+compare(b.windHit,a.windHit)+' | '+compare(b.windClang,a.windClang)+' | '+compare(b.forwardHit,a.forwardHit)+' |');
}
lines.push('','## 모델과 상세 집계','',
  'S1은 1 m 칼날과 110° 호, 스트로크 방향으로 합계 0.30 m 손 이동을 사용한다. 팁 속도는 교차 순간의 회전과 손 이동을 합친 값이다. 타깃은 실제 곡 시각과 속도로 이동하며, 프레임 낙하는 교차 표본 하나를 누락한다.',
  '칼날의 u 지점이 지정한 시각과 화면 오프셋을 지나도록 손 깊이를 역산했다. 모든 u와 깊이 조합을 만족시키면서 손을 항상 머리 앞 0.35–0.55 m에 둘 수 없다. 와이퍼 자세는 화면 평면 안에서 스트로크와 수직이다. 이 자세의 화면 옆 이동은 칼날 길이 방향 이동이기도 하다. 입력 오프셋은 실제 최소 접촉 거리와 다를 수 있고, 교차 시각에 설정한 각도와 첫 접촉점의 진행 각도도 다를 수 있다.',
  '한 타깃 판정은 XY 평행 이동에 불변이므로 크기·방향별 대표 칸을 실행해 12개 칸에 적용했다. 12개 모든 칸에서 별도 교차 검사 '+after.s1.cellChecks+'건, 불일치 '+after.s1.cellDifferences+'건.',
  '같은 스트로크라도 구슬에서 나갔다가 다시 들어오면 두 번의 통과로 집계된다. S1의 클랭 1회 기준은 스트로크 전체에 적용한 값이다.',
  'S2 두 검은 각 타깃의 지정 방향으로 같은 오프셋을 적용해 끝까지 회전한다. 방향에 따라 이웃을 통과하지 않는 경우도 있으므로 모든 인접 배치에 이웃을 통과하는 별도 1 m 직선 경로를 양 손 각각에 적용했다. 같은 행에서 가운데 두 레인의 간격 '+(version==='field'?'0.60 → 0.72':'0.60')+' m도 포함한다.',
  'S3는 실제 이동 깊이 창으로 검사하고, 노트를 지정한 스트로크와 다른 스트로크에서 베었으면 이웃 스트로크 소비로 집계한다. S4는 역방향 준비 동작 뒤 정방향을 독립 표본으로 검사한다.',
  '', '### S1 머리 앞 0.35–0.55 m에 손이 있는 경우','',
  '| 방향 | 전체 | 정방향 실패 | 역방향 득점 | 구슬 클랭 ≠ 1 | 여유 반응 |','| --- | ---: | ---: | ---: | ---: | ---: |');
for(const [i,label] of groupNames.entries()){
  const b=before.s1.reachable[i],a=after.s1.reachable[i];
  lines.push('| '+label+' | '+a.total+' | '+compare(b.goodFail,a.goodFail)+' / '+a.good+' | '+compare(b.reverseHit,a.reverseHit)+' / '+a.reverse+
    ' | '+compare(b.coreFail,a.coreFail)+' / '+a.core+' | '+compare(b.marginFail,a.marginFail)+' / '+a.margin+' |');
}
lines.push('','### S1 정방향 실패 이유와 대표 입력','');
for(const key of new Set([...Object.keys(before.s1.failureReasons),...Object.keys(after.s1.failureReasons)])){
  lines.push('- '+key+' '+compare(before.s1.failureReasons[key]??0,after.s1.failureReasons[key]??0)+
    ' · '+(after.s1.examples[key]??before.s1.examples[key]));
}
if(after.s1.reverseAngles){
  const a=after.s1.reverseAngles;
  const failuresBySpeed=speeds.map(speed=>speed+' m/s '+(after.s1.breakdown[speed+' m/s']?.goodFail??0)).join(' · ');
  lines.push('', 'S1 유효 깊이의 정방향 실패 · '+failuresBySpeed+'. 접촉점은 팁보다 느릴 수 있다.',
    '', '입력상 역방향이지만 득점한 경우의 실제 접촉 각도는 미측정 '+a.unmeasured+
    '건, 100° 이하 '+a.forward+'건, 100° 초과 '+a.oblique+'건이다.');
}
lines.push('','### S1 입력별 집계','',
  '| 입력 | 시도 | 득점 | 클랭 | 무반응 | 정방향 실패 | 역방향 득점 | 구슬 클랭 ≠ 1 | 여유 반응 | 중복 클랭 시도 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for(const [key,a] of Object.entries(after.s1.breakdown)){
  const b=before.s1.breakdown[key];
  lines.push('| '+key+' | '+a.total+' | '+([ 'hits','clangs','empty','goodFail','reverseHit','coreFail','marginFail','extraClangs'] as const)
    .map(metric=>compare(b[metric],a[metric])).join(' | ')+' |');
}
const report=lines.join('\n')+'\n';
writeFileSync(join(out,version==='before'?'before.md':'table.md'),report);
if(version==='before')writeFileSync(join(out,'table.md'),report);
console.log(version,JSON.stringify({s1:after.s1.totals,s2:after.s2,s3:after.s3,s4:after.s4,failures:after.s1.failureReasons}));

