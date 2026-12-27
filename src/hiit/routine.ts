/** What each round asks for. One list drives the player's blocks and the coach's own movement.
 * x and z are metres for a standing eye height of 1.60 m and grow with the player; y is a share of that eye height. */
export type BlockHand='L'|'R'|'B';
export type Need='stand'|'squat'|'deep'|'low'|'left'|'right'|'lungeL'|'lungeR'|'forwardL'|'forwardR'|'wideL'|'wideR'|'reachL'|'reachR'|'sink'|'strideL'|'strideR'|'pivotL'|'pivotR'|'center';
export interface Step {
  hand:BlockHand;x:number;y:number;z:number;hits:number;need?:Need;move?:ExerciseId;flow?:boolean;
  /** Target rhythm for a burst. It never sets a deadline for a real punch. */
  secondsPerHit?:number;
}
export type ExerciseId='squat'|'side'|'punch'|'twist'|'react';
export interface Exercise {
  id:ExerciseId;title:string;hint:string;
  key?:string;family?:string;grid?:number;
  pads?:readonly Pad[];
  /** Seconds a steady player takes for one touch. Faster than this earns the speed bonus. */
  pace:number;steps:readonly Step[];
  /** The coach turns this far while showing it, so the depth of the movement can be seen. */
  turn:number;
  /** Reaction round: how often a block asks for the hand from the other side. */
  cross?:number;
}
export const step=(hand:BlockHand,x:number,y:number,z:number,need?:Need,hits=1):Step=>({hand,x,y,z,hits,need});

export const exercises:readonly Exercise[]=[
  {id:'squat',title:'스쿼트 터치',hint:'앉아서 낮은 블록 둘, 일어나서 높은 블록 둘',pace:.95,turn:-.62,steps:[
    step('L',-.19,.62,-.52,'squat'),step('R',.19,.62,-.52,'squat'),step('L',-.27,1.08,-.47,'stand'),step('R',.27,1.08,-.47,'stand')]},
  {id:'side',title:'옆 스텝 터치',hint:'한 발 크게 나가 바깥 블록, 바로 반대쪽',pace:1.05,turn:0,steps:[
    step('L',-.65,.92,-.55,'left'),step('R',.65,.92,-.55,'right'),step('L',-.64,.74,-.55,'left'),step('R',.64,.74,-.55,'right')]},
  {id:'punch',title:'펀치 연타',hint:'적힌 숫자만큼 세게, 양손 모두',pace:.34,turn:-.50,steps:[
    step('B',-.21,.89,-.54,undefined,6),step('B',.21,.89,-.54,undefined,6),step('B',0,.78,-.54,undefined,8)]},
  {id:'twist',title:'몸통 돌려 터치',hint:'오른손은 왼쪽, 왼손은 오른쪽. 허리로 돌리기',pace:.85,turn:0,steps:[
    step('R',-.36,.84,-.44),step('L',.36,.84,-.44),step('R',-.34,1.03,-.44),step('L',.34,1.03,-.44)]},
  {id:'react',title:'반응 터치',hint:'불 켜진 블록만, 색이 같은 손으로 빠르게',pace:.95,turn:0,steps:[]},
];
export const exercise=(id:ExerciseId)=>exercises.find(e=>e.id===id)!;
/** The same blocks in another order, for when an exercise comes back later in the workout. */
export const seconds:Readonly<Record<ExerciseId,Pick<Exercise,'hint'>&Partial<Exercise>>>={
  squat:{hint:'앉아서 하나, 일어나서 하나',pace:1.1,steps:[
    step('L',-.19,.62,-.52,'squat'),step('R',.27,1.08,-.47,'stand'),step('R',.19,.62,-.52,'squat'),step('L',-.27,1.08,-.47,'stand')]},
  side:{hint:'한쪽에서 아래위 둘, 바로 반대쪽',pace:.9,steps:[
    step('L',-.64,.74,-.55,'left'),step('L',-.65,.92,-.55,'left'),step('R',.64,.74,-.55,'right'),step('R',.65,.92,-.55,'right')]},
  punch:{hint:'네 번, 네 번, 마지막은 열 번',steps:[
    step('B',-.21,.89,-.54,undefined,4),step('B',.21,.89,-.54,undefined,4),step('B',0,.78,-.54,undefined,10)]},
  twist:{hint:'한쪽에서 아래위 둘, 몸 돌려 반대쪽',pace:.8,steps:[
    step('R',-.36,.84,-.44),step('R',-.34,1.03,-.44),step('L',.36,.84,-.44),step('L',.34,1.03,-.44)]},
  react:{hint:'반대 손이 많아요, 자리 말고 색을 보기',cross:.62},
};
const changed=new Map(exercises.map(e=>[e.id,{...e,...seconds[e.id]} as Exercise]));
export const pattern=(id:ExerciseId,second=false)=>second?changed.get(id)!:exercise(id);

/** The six pads of the reaction round. They stay in view and one of them lights up. */
export type Pad={x:number;y:number;z:number};
export const reactPads:readonly Pad[]=[
  {x:-.36,y:1.06,z:-.46},{x:.36,y:1.06,z:-.46},{x:-.49,y:.88,z:-.46},{x:.49,y:.88,z:-.46},{x:-.28,y:.70,z:-.50},{x:.28,y:.70,z:-.50}];
export const REACT_SET=8,REACT_LIMIT=2.6;

/** Small repeatable generator (mulberry32), so the coach and the tests see the same order as the player. */
export function random(seed:number){
  let a=seed>>>0;
  return ()=>{a=(a+0x6d2b79f5)>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
}
export function reactStep(next:()=>number,last:number,share=.28,pads=reactPads):{step:Step;pad:number}{
  let pad=Math.floor(next()*(pads.length-(last<0?0:1)));if(pad>=last&&last>=0)pad++;
  const p=pads[pad],own:BlockHand=p.x<0?'L':'R',cross=Math.abs(p.x)<=.36&&next()<share;
  return {pad,step:{hand:cross?(own==='L'?'R':'L'):own,...p,hits:1}};
}

/** Reference head offsets in metres at 1.60 m. Only the head and gloves are tracked. */
export function posture(need?:Need){
  return need?poses[need]:neutral;
}
const neutral={shift:0,drop:0,forward:0};
const poses:Record<Need,typeof neutral>={
  center:neutral,sink:{...neutral,drop:.48},
  pivotL:{...neutral,shift:-.10},pivotR:{...neutral,shift:.10},
  wideL:{...neutral,shift:-.26},wideR:{...neutral,shift:.26},
  reachL:{shift:-.23,drop:.30,forward:0},reachR:{shift:.23,drop:.30,forward:0},
  strideL:{shift:-.10,drop:.25,forward:.20},strideR:{shift:.10,drop:.25,forward:.20},
  stand:neutral,squat:{...neutral,drop:.20},deep:{...neutral,drop:.34},low:{...neutral,drop:.42},
  left:{...neutral,shift:-.15},right:{...neutral,shift:.15},
  lungeL:{shift:-.16,drop:.21,forward:0},lungeR:{shift:.16,drop:.21,forward:0},
  forwardL:{shift:-.07,drop:.20,forward:.11},forwardR:{shift:.07,drop:.20,forward:.11},
};
