import { getMilestoneValues,milestones,milestoneArt,milestoneIds,swordArtFallback,type Progress,type MilestoneStage,type MilestoneId } from '../progress';
export const gradeNames=['브론즈','실버','골드','플래티넘','다이아'];
export const metals=['#D99C78','#C4D6E2','#FFD45A','#85E4D5','#81CFFF'];
const signs=['◷','✦','♨','◎','↔','♫','✧','Σ','☀','∞'];
// Sword ladders borrow the sign of the ladder whose art they borrow.
const hiitSigns:Partial<Record<MilestoneId,string>>={hiitSessions:'◎',hiitMinutes:'◷',hiitHits:'✦',hiitKcal:'♨'};
const sign=(id:MilestoneId)=>hiitSigns[id]??signs[milestoneIds.indexOf((swordArtFallback as Partial<Record<MilestoneId,MilestoneId>>)[id]??id)];
export const countUnlocked=(p:Progress)=>Object.values(p.unlocked).reduce((a,b)=>a+b,0);
export function ladder(p:Progress,id:MilestoneId){
  const stages=milestones.filter(s=>s.id===id), level=p.unlocked[id]??0;
  const next=stages[level],value=getMilestoneValues(p)[id],base=stages[level-1]?.threshold??0;
  const tiles=Array.from({length:5},(_,i)=>stages[Math.max(i*4,Math.min(i*4+3,level-1))]);
  const remaining=next?Math.max(0,Math.ceil(next.threshold-value)):0;
  const fraction=next?Math.max(0,Math.min(1,(value-base)/(next.threshold-base))):1;
  return {name:stages[0].name,unit:stages[0].unit,value,current:stages[level-1],next,tiles,level,remaining,fraction};
}
const earnedDate=new Intl.DateTimeFormat('ko-KR',{dateStyle:'long'});
export function earnedOn(p:Progress,s:MilestoneStage){
  const iso=p.unlockedAt?.[s.id+'/'+s.level];
  return iso?earnedDate.format(new Date(iso))+' 달성':'달성일 기록 없음';
}
export const latestArtwork=(stages:readonly MilestoneStage[])=>[...new Map(stages.map(stage=>[stage.imagePath,stage])).values()];
export const cumulative=(row:ReturnType<typeof ladder>)=>`누적 ${Math.floor(row.value).toLocaleString()} ${row.unit}`;
export const nextStage=(row:ReturnType<typeof ladder>)=>row.next?`다음 단계까지 ${row.remaining.toLocaleString()} ${row.unit}`:'모든 단계 달성';

// Resolve unshipped sword artwork against the build inventory before requesting it.
declare const __GYM_AWARD_FILES__: string[];
const assets=new Set(typeof __GYM_AWARD_FILES__==='undefined'?[]:__GYM_AWARD_FILES__);
export const awardSource=(stage:MilestoneStage)=>milestoneArt(stage,path=>assets.has(path));
const artwork=new Map<string,HTMLImageElement>();
export const artImage=(stage:MilestoneStage)=>artwork.get(stage.imagePath);
const pendingArt=new Map<string,Promise<void>>();
function decode(path:string){
  const image=new Image();image.src=new URL(path,document.baseURI).href;
  return image.decode().then(()=>image);
}
/** Loads a stage's own art, or its borrowed art while the stage's file does not exist yet. Cached under the stage's own path. */
export function prepareArtwork(stages:readonly MilestoneStage[]){
  return Promise.all(latestArtwork(stages).map(stage=>{
    const {imagePath,fallbackImagePath}=stage;
    if(artwork.has(imagePath))return;
    const pending=pendingArt.get(imagePath);
    if(pending)return pending;
    const path=awardSource(stage),own=decode(path);
    const load=(fallbackImagePath&&path!==fallbackImagePath?own.catch(()=>decode(fallbackImagePath)):own)
      .then(image=>{artwork.set(imagePath,image);},()=>{/* medal fallback */})
      .finally(()=>pendingArt.delete(imagePath));
    pendingArt.set(imagePath,load);
    return load;
  }));
}
export function drawMedal(c:CanvasRenderingContext2D,s:MilestoneStage,level:number,x:number,y:number,w:number,h:number,contain=false){
  const open=level>=s.level,color=metals[s.grade-1],image=artwork.get(s.imagePath);
  c.save();c.translate(x,y);c.beginPath();c.roundRect(1,1,w-2,h-2,Math.min(8,w/10));c.clip();
  c.fillStyle=open?'#112D3F':'#0C202D';c.fillRect(0,0,w,h);
  if(image){
    const k=contain?Math.min(w/image.width,h/image.height):Math.max(w/image.width,h/image.height);
    c.globalAlpha=open?1:.12;c.drawImage(image,(w-image.width*k)/2,(h-image.height*k)/2,image.width*k,image.height*k);c.globalAlpha=1;
  }else{
    const r=Math.min(w,h)*.33,cy=h*.46;
    c.beginPath();
    for(let i=0;i<6;i++){
      const a=(i/3-.5)*Math.PI,px=w/2+r*Math.cos(a),py=cy+r*Math.sin(a);
      if(!i)c.moveTo(px,py);else c.lineTo(px,py);
    }
    c.closePath();c.fillStyle=open?color+'22':'#18303E';c.fill();c.strokeStyle=open?color:'#324753';c.lineWidth=Math.max(1,r*.044);c.stroke();
    if(open){c.font='600 '+Math.floor(r*1.3)+'px MenuOxanium,FlowDisplay,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(sign(s.id),w/2,cy);}
  }
  if(!open){
    const r=Math.min(w,h)*.105;c.strokeStyle='#93AAB6';c.fillStyle='#93AAB6';c.lineWidth=r*.31;
    c.beginPath();c.arc(w/2,h*.44,r,Math.PI,2*Math.PI);c.lineTo(w/2+r,h*.5);c.stroke();
    c.fillRect(w/2-r*1.37,h*.45,r*2.74,r*1.8);
  }
  c.strokeStyle=open?color:'#365365';c.lineWidth=open?3:1;c.strokeRect(1,1,w-2,h-2);
  for(let i=0;i<4;i++){c.fillStyle=level>=(s.grade-1)*4+i+1?color:'#425666';c.fillRect(w*(.08+i*.216),h*.91,w*.18,Math.max(2,h*.035));}
  c.restore();
}
