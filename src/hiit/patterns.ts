import {circuits} from './circuits';
import {exercise,pattern,reactPads,step,type Exercise,type ExerciseId,type Need,type Pad,type Step} from './routine';

/** A route names real stations, in order. Repeated visits to one station share its position, never a hit counter.
 * Depth is positive here for readability. The player looks towards -Z. */
type Station=readonly [x:number,height:number,depth:number,need?:Need];
const at=(p:Station,hand:Step['hand'],hits=1)=>step(hand,p[0],p[1],-p[2],p[3],hits);
export interface Pattern extends Exercise {key:string;family:string}
const book:Pattern[]=[];
function add(id:ExerciseId,family:string,title:string,hint:string,steps:Step[],pace:number,turn:number){
  const key=family+'-'+(1+book.filter(p=>p.family===family).length);
  book.push({id,key,family,title,hint,steps,pace,turn});
}
// Preserve the familiar drills and their recorded instructions in the shuffle.
for(const id of ['squat','side','punch','twist','react'] as const){
  for(const second of [false,true])book.push({...pattern(id,second),family:id,key:id+(second?'-again':'-first')});
}
type Stations=Record<string,Station>;
function routes(id:ExerciseId,points:Stations,family:string,title:string,hint:string,pace:number,turn:number,paths:string[],alternating=false){
  for(const path of paths){
    const steps=[...path].map((key,i)=>at(points[key],alternating?i%2?'R':'L':points[key][0]<0?'L':'R'));
    add(id,family,title,hint,steps,pace,turn);
  }
}

// Deep sit, low reach, stand. Keep both hands above the floor, with no jump or blind step backwards.
const levels:Stations={
  a:[-.19,.50,.44,'deep'],b:[.19,.50,.44,'deep'],c:[-.38,.57,.50,'deep'],d:[.38,.57,.50,'deep'],
  e:[-.16,.42,.39,'low'],f:[.16,.42,.39,'low'],g:[-.27,.49,.58,'low'],h:[.27,.49,.58,'low'],
  i:[-.25,.73,.56],j:[.25,.73,.56],k:[-.15,.91,.54],l:[.15,.91,.54],
  A:[-.23,1.08,.45,'stand'],B:[.23,1.08,.45,'stand'],C:[-.38,1.03,.48,'stand'],D:[.38,1.03,.48,'stand'],
};
routes('squat',levels,'deep','딥 스쿼트','깊이 앉아 낮은 표적, 일어서서 위로',1.14,-.48,
  ['abAB','cdBA','abCiDj','cdABab','acdbAB','acAbdB','abikBj','cAjdBi']);
routes('squat',levels,'burpee','버피 리치','앉아 아래로 길게, 일어서서 위로 쭉',1.23,-.58,
  ['efAB','ghBA','iefjAB','egfhAB','efghBA','gAhB','egAfhB','kfhAlgeB']);
routes('squat',levels,'diagonal','대각선 리치','깊이 앉고 일어나며, 반대쪽 위아래로',1.16,-.12,
  ['cBdA','aDbC','cDAdBC','cDibCj','CbdAca','dAkcBl','CbcDab','aDBbCA']);

// Side arcs use two different depths and heights. Near-side stations stay in front of the shoulders.
const wings:Stations={
  a:[-.39,.71,.35,'left'],b:[.39,.71,.35,'right'],c:[-.55,.95,.66,'left'],d:[.55,.95,.66,'right'],
  e:[-.42,1.04,.39,'left'],f:[.42,1.04,.39,'right'],g:[-.54,.72,.62,'left'],h:[.54,.72,.62,'right'],
  i:[-.62,.87,.54,'left'],j:[.62,.87,.54,'right'],
  L:[-.58,.58,.52,'lungeL'],R:[.58,.58,.52,'lungeR'],l:[-.40,.64,.39,'lungeL'],r:[.40,.64,.39,'lungeR'],
  A:[-.27,.62,.70,'forwardL'],B:[.27,.62,.70,'forwardR'],m:[-.16,.82,.49,'stand'],n:[.16,.82,.49,'stand'],
  U:[-.23,1.04,.47,'stand'],V:[.23,1.04,.47,'stand'],
};
routes('side',wings,'orbit','사이드 회전','옆으로 돌며, 가까이부터 앞쪽까지',.96,0,
  ['acdb','egfh','aicbjd','ecgafdhb','agcebhdf','acfdbe','eicajdhb','cgbfheda']);
routes('side',wings,'lateral','사이드 런지','옆으로 낮게 내딛고, 발을 모아 일어서기',1.18,0,
  ['LmRn','LVRU','lLUrRV','LiURjV','LmUnRnVm','LcnRdm','lVrU','LleRrf']);
routes('side',wings,'forward','전진 런지','한 발 앞에 낮게, 제자리로 돌아오기',1.22,-.45,
  ['AmBn','AVBU','AUnBVm','AmUBnV','AnBm','AcnBdm','AmLUBnRV','AUVBnm']);

// Each gold pad counts real punches. On a fixed pad the numeric counter wraps without removing the target.
const bag:Stations={
  a:[-.22,.89,.52],b:[.22,.89,.52],c:[0,.87,.56],d:[0,.70,.49],e:[0,1.02,.47],
  f:[-.21,.72,.48],g:[.21,.72,.48],h:[-.22,1.01,.47],i:[.22,1.01,.47],
};
for(const [family,title,hint,paths] of [
  ['fixed','한 점 연타','같은 자리를 연속으로, 치고 주먹을 회수',['c16','d12','e12','a14','b14']],
  ['burst','이동 연타','숫자만큼 치고, 다음 위치로 이동',['a4 b8','f6 i6','h4 g4','d6 e6','c8 a4 b4','e4 d8 c4','f4 g4 c10','h4 i4 d8']],
  ['ladder','펀치 사다리','짧은 연타를 잇고, 마지막까지 밀어내기',['f2 a4 h6','g2 b4 i6','f3 i3 g3 h3','d2 c4 e8','a2 d4 b6 e8','h2 c4 i2 d8','f2 g2 b4 a4 c6','e2 a4 b4 d8']],
] as const)for(const path of paths)add('punch',family,title,hint,path.split(' ').map(p=>at(bag[p[0]],'B',Number(p.slice(1)))),.34,-.32);

// Cross-body paths alternate hands even where a triangle closes: the second lap switches the lead.
const grid:Stations={
  a:[-.30,1.04,.45],b:[0,1.04,.45],c:[.30,1.04,.45],
  d:[-.30,.86,.49],e:[0,.86,.49],f:[.30,.86,.49],
  g:[-.30,.68,.44],h:[0,.68,.44],i:[.30,.68,.44],
  j:[-.18,.98,.54],k:[.18,.98,.54],l:[-.18,.74,.54],m:[.18,.74,.54],
};
routes('twist',grid,'zigzag','지그재그','양손을 번갈아, 꺾이는 길을 따라',.77,0,
  ['agci','aicg','adfcgi','agbhci','acfdgi','gceaih','ajmikl','acmhgj'],true);
routes('twist',grid,'square','사각형','양손을 번갈아, 네 모서리를 따라',.83,0,
  ['acig','acfd','dfig','abhg','bcih','bfhd','abcfihgd','jkml'],true);
routes('twist',grid,'triangle','삼각형','한 바퀴마다 첫 손 교대, 꼭짓점 세 곳을 따라',.84,0,
  ['bgi','ach','agf','cid','bdf','dfh','aec','gei'].map(s=>s+s),true);

// Reaction boards are different physical layouts. The next live station is drawn without replacement of the last.
for(const [i,layout] of ['acgi','bdfh','abcfihgd','bgi','ach','jklm','adgfic','acgei'].entries()){
  const pads:Pad[]=[...layout].map(k=>{const [x,y,z]=grid[k];return {x,y,z:-z};});
  book.push({...exercise('react'),key:'lights-'+i,family:'lights',pads,cross:.42});
}
for(const route of circuits())add(route.id,route.family,route.title,route.hint,route.steps,route.pace,route.turn);
for(const p of book)if(['zigzag','triangle','square'].includes(p.family)){
  p.steps=p.steps.map(s=>({...s,flow:true}));
}
export const catalog:readonly Pattern[]=book;
export const padsOf=(e:Exercise)=>e.pads??reactPads;

/** Draw by family first. Exhaust unused routes before repeats, then favour the least recently trained.
 * History is committed only when the player actually enters a round. */
export function deal(next:()=>number,recent:readonly string[]=[]){
  const history=[...recent],seen=new Set<string>(),families=new Set<string>(),started=new Set<ExerciseId>();
  return (id:ExerciseId,preferred?:string,source:readonly Pattern[]=catalog)=>{
    let options=source.filter(e=>e.id===id&&!seen.has(e.key));
    if(!started.has(id)&&id!=='react')options=options.filter(e=>e.key!==id+'-again');
    started.add(id);
    const unused=options.filter(e=>!history.includes(e.key));
    if(unused.length)options=unused;
    const focus=options.filter(e=>e.family===preferred);
    if(focus.length)options=focus;
    const fresh=options.filter(e=>!families.has(e.family));
    if(fresh.length)options=fresh;
    if(!unused.length){
      const earliest=Math.min(...options.map(e=>history.indexOf(e.key)));
      options=options.filter(e=>history.indexOf(e.key)===earliest);
    }
    const groups=[...new Set(options.map(e=>e.family))];
    const group=groups[Math.floor(next()*groups.length)];
    const pool=options.filter(e=>e.family===group);
    const choice=pool[Math.floor(next()*pool.length)];
    seen.add(choice.key);families.add(choice.family);
    return choice;
  };
}
