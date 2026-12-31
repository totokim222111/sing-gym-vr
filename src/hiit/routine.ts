/** What each round asks for. One list drives the player's blocks and the coach's own movement.
 * x and z are metres for a standing eye height of 1.60 m and grow with the player; y is a share of that eye height. */
export type BlockHand='L'|'R'|'B';
export type Need='stand'|'squat'|'deep'|'low'|'left'|'right'|'lungeL'|'lungeR'|'forwardL'|'forwardR'|'wideL'|'wideR'|'reachL'|'reachR'|'sink'|'strideL'|'strideR'|'pivotL'|'pivotR'|'center';
export interface Step {
  hand:BlockHand;x:number;y:number;z:number;hits:number;need?:Need;move?:ExerciseId;flow?:boolean;
  /** Target rhythm for a burst. It never sets a deadline for a real punch. */
  secondsPerHit?:number;
  /** Extra time for the demonstrator to plant at a distant station. */
  coachTravel?:number;
}
export type ExerciseId='squat'|'side'|'punch'|'twist'|'react';
export interface Exercise {
  id:ExerciseId;title:string;hint:string;
  key?:string;family?:string;grid?:number;
  /** Seconds a steady player takes for one touch. Faster than this earns the speed bonus. */
  pace:number;steps:readonly Step[];
  /** The coach turns this far while showing it, so the depth of the movement can be seen. */
  turn:number;
}
/** Side stations are hooks across the body. Forward and down strokes keep the prescribed hand.
 * Assign once so playback, colour, scoring and the mirrored demonstrator all use one order. */
export const crossSide=(need?:Need)=>need==='left'||need==='right'||need==='wideL'||need==='wideR'||
  need==='reachL'||need==='reachR'||need==='lungeL'||need==='lungeR'||need==='pivotL'||need==='pivotR';
export const step=(hand:BlockHand,x:number,y:number,z:number,need?:Need,hits=1):Step=>({
  hand:hand!=='B'&&crossSide(need)?(x<0?'R':'L'):hand,x,y,z,hits,need,
});

/** Fixed eight-count combinations. The path and the lead hand repeat together. */
export function sequence(order:string,rightFirst=false):Step[]{
  const points:Record<string,[number,number]>={
    a:[-.49,1.015],b:[0,1.045],c:[.49,1.015],
    d:[-.56,.855],e:[0,.85],f:[.56,.855],
    g:[-.45,.645],h:[0,.625],i:[.45,.645],
  };
  return [...order].map((key,i)=>{
    const [x,y]=points[key],hand=(i%2===0)!==rightFirst?'L':'R';
    const across=hand==='L'?x>0:x<0;
    return {hand,x,y,z:-(across?.45:.66-.16*Math.abs(x)-.24*Math.abs(.85-y)),hits:1,flow:true};
  });
}
export const exercises:readonly Exercise[]=[
  {id:'squat',title:'스쿼트 터치',hint:'앉아서 낮은 블록 둘, 일어나서 높은 블록 둘',pace:.95,turn:-.62,steps:[
    step('L',-.19,.62,-.59,'squat'),step('R',.19,.62,-.59,'squat'),step('L',-.27,1.08,-.55,'stand'),step('R',.27,1.08,-.55,'stand')]},
  {id:'side',title:'옆 스텝 터치',hint:'옆으로 한 발, 몸통을 돌려 반대 손으로',pace:1.05,turn:0,steps:[
    step('L',-.94,.92,-.56,'left'),step('R',.94,.92,-.56,'right'),step('L',-.91,.74,-.55,'left'),step('R',.91,.74,-.55,'right')]},
  {id:'punch',title:'펀치 연타',hint:'적힌 숫자만큼 세게, 양손 모두',pace:.34,turn:-.50,steps:[
    step('B',-.21,.89,-.665,undefined,6),step('B',.21,.89,-.665,undefined,6),step('B',0,.78,-.655,undefined,8)]},
  {id:'twist',title:'몸통 돌려 터치',hint:'오른손은 왼쪽, 왼손은 오른쪽. 허리로 돌리기',pace:.85,turn:0,steps:[
    step('R',-.36,.84,-.53),step('L',.36,.84,-.53),step('R',-.34,1.03,-.49),step('L',.34,1.03,-.49)]},
  {id:'react',title:'8타 반복',hint:'위, 가운데, 아래, 다시 가운데로',pace:.5,turn:0,steps:sequence('acdfgidf')},
];
export const exercise=(id:ExerciseId)=>exercises.find(e=>e.id===id)!;
/** The same blocks in another order, for when an exercise comes back later in the workout. */
export const seconds:Readonly<Record<ExerciseId,Pick<Exercise,'hint'>&Partial<Exercise>>>={
  squat:{hint:'앉아서 하나, 일어나서 하나',pace:1.1,steps:[
    step('L',-.19,.62,-.59,'squat'),step('R',.27,1.08,-.55,'stand'),step('R',.19,.62,-.59,'squat'),step('L',-.27,1.08,-.55,'stand')]},
  side:{hint:'반대 손으로 아래위 두 번씩, 좌우 교대',pace:.9,steps:[
    step('L',-.91,.74,-.55,'left'),step('L',-.94,.92,-.56,'left'),step('R',.91,.74,-.55,'right'),step('R',.94,.92,-.56,'right')]},
  punch:{hint:'네 번, 네 번, 마지막은 열 번',steps:[
    step('B',-.21,.89,-.665,undefined,4),step('B',.21,.89,-.665,undefined,4),step('B',0,.78,-.655,undefined,10)]},
  twist:{hint:'한쪽에서 아래위 둘, 몸 돌려 반대쪽',pace:.8,steps:[
    step('R',-.36,.84,-.53),step('R',-.34,1.03,-.49),step('L',.36,.84,-.53),step('L',.34,1.03,-.49)]},
  react:{hint:'오른손부터 대각선으로, 여덟 번씩 반복',steps:sequence('cgfaidhb',true)},
};
const changed=new Map(exercises.map(e=>[e.id,{...e,...seconds[e.id]} as Exercise]));
export const pattern=(id:ExerciseId,second=false)=>second?changed.get(id)!:exercise(id);

/** Small repeatable generator (mulberry32), so the coach and the tests see the same order as the player. */
export function random(seed:number){
  let a=seed>>>0;
  return ()=>{a=(a+0x6d2b79f5)>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
}

/** Reference head offsets in metres at 1.60 m. Only the head and gloves are tracked. */
export function posture(need?:Need){
  return need?poses[need]:neutral;
}
const neutral={shift:0,drop:0,forward:0};
const poses:Record<Need,typeof neutral>={
  center:neutral,sink:{...neutral,drop:.48},
  pivotL:{...neutral,shift:-.10},pivotR:{...neutral,shift:.10},
  wideL:{...neutral,shift:-.345},wideR:{...neutral,shift:.345},
  reachL:{shift:-.325,drop:.30,forward:0},reachR:{shift:.325,drop:.30,forward:0},
  strideL:{shift:-.10,drop:.25,forward:.30},strideR:{shift:.10,drop:.25,forward:.30},
  stand:neutral,squat:{...neutral,drop:.20},deep:{...neutral,drop:.34},low:{...neutral,drop:.42},
  left:{...neutral,shift:-.27},right:{...neutral,shift:.27},
  lungeL:{shift:-.30,drop:.21,forward:0},lungeR:{shift:.30,drop:.21,forward:0},
  forwardL:{shift:-.07,drop:.20,forward:.245},forwardR:{shift:.07,drop:.20,forward:.245},
};
