import {step,type ExerciseId,type Need,type Step} from './routine';

type Move=Exclude<ExerciseId,'react'>;
type Side=-1|1;
type Route={id:Move;family:string;title:string;hint:string;steps:Step[];pace:number;turn:number};
const hand=(d:Side)=>d<0?'L':'R';
const flip=(d:Side):Side=>d<0?1:-1;
function station(move:Move,d:Side,x:number,y:number,z:number,need?:Need){
  return {...step(hand(d),x*d,y,-z,need),move};
}
const high=(d:Side)=>station('squat',d,.24,1.075,.555,'stand');
const squat=(d:Side,low=false)=>station('squat',d,.26,low?.39:.50,.51,low?'sink':'deep');
const wide=(d:Side,h=.85)=>station('side',d,1.04,h,.545,d<0?'wideL':'wideR');
const lunge=(d:Side,front=false)=>front
  ?station('side',d,.32,.63,.965,d<0?'strideL':'strideR')
  :station('side',d,1,.59,.485,d<0?'reachL':'reachR');
const upright=(d:Side)=>station('side',d,.2,.95,.62,'center');
const turn=(d:Side,h=.86)=>station('twist',d,.755,h,0,d<0?'pivotL':'pivotR');
const front=(d:Side,h=.86)=>station('twist',d,.23,h,.645,'center');
const burst=(hits:number):Step=>({...step('B',0,.88,-.68,undefined,hits),move:'punch'});

/** A lap has a fixed order and a recovery stroke. The same sequence repeats to the bell.
 * Positions are relative to the standing origin, so changing one's gaze cannot move a station. */
export function circuits(){
  const out:Route[]=[];
  function add(id:Move,family:string,title:string,hint:string,steps:Step[]){
    // A turn inside a squat circuit keeps its stance check. Continuous alternating
    // turns, including the four after a gold burst, advance on hand contact alone.
    if(family==='pivot'||family==='combo'&&steps[1].z===0){
      steps=steps.map(s=>s.hand==='B'?s:{...s,flow:true,need:undefined});
    }
    out.push({id,family,title,hint,steps,pace:1.08,turn:family==='pivot'?-.32:0});
  }
  for(const d of [-1,1] as const){
    const b=flip(d);
    for(const h of [.71,.88,1.045]){
      add('twist','pivot','좌우 90도','옆으로 돌아서 한 번, 정면으로 돌아와 한 번',
        [turn(d,h),front(b),turn(b,h),front(d)]);
      add('twist','pivot','양옆 번갈아','왼쪽과 오른쪽을 번갈아, 어깨까지 돌리기',
        [turn(d,h),turn(b,h),turn(d,1.76-h),turn(b,1.76-h)]);
      add('side','travel','큰 옆걸음','옆으로 크게 두 걸음, 가운데로 돌아오기',
        [wide(d,h),lunge(d),upright(b),wide(b,h),lunge(b),upright(d)]);
    }
    for(const deep of [false,true]){
      add('squat','rise','낮게 찍고 돌기','낮게 앉고 일어나기, 옆으로 돌아 한 번씩',
        [squat(d,deep),high(b),turn(b),squat(b,deep),high(d),turn(d)]);
      add('squat','rise','상하 왕복','낮은 곳 두 번, 일어나며 대각선 두 번',
        [squat(d,deep),squat(b,deep),high(d),wide(b,1.02),squat(b,deep),high(d)]);
      add('side','stride','앞과 옆 런지','앞으로 내려갔다 복귀, 옆으로 내려갔다 복귀',
        [lunge(d,true),upright(b),lunge(b),upright(d),squat(d,deep),high(b)]);
    }
    for(const hits of [4,6,8,10]){
      for(const reps of [2,3]){
        const down=Array.from({length:reps},(_,i)=>i%2?b:d);
        add('punch','combo','연타와 스쿼트',hits+'번 연타, 스쿼트 '+reps+'번',
          [burst(hits),...down.flatMap(s=>[squat(s),high(flip(s))])]);
      }
      add('punch','combo','연타와 회전',hits+'번 연타, 양옆 두 번씩',
        [burst(hits),turn(d,.75),turn(b,.75),turn(d,.99),turn(b,.99)]);
      add('punch','combo','연타와 런지',hits+'번 연타, 앞뒤로 발 바꾸기',
        [burst(hits),lunge(d,true),upright(b),lunge(b,true),upright(d)]);
      add('punch','combo','연타와 옆걸음',hits+'번 연타, 좌우로 크게 이동',
        [burst(hits),wide(d,.96),lunge(d),wide(b,.96),lunge(b)]);
    }
  }
  return out;
}
