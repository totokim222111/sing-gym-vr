import { createProgress,createProgressStore,startSession,endSession,getDifficultyRecord,getSessionSummary,dailyCalories,workoutDay,type Progress,type Training } from '../progress';
import { runFromResult,type BestRecord,type Difficulty,type RunReceipt,type RunRecord } from '../records';
import type { LastResult } from '../game/results';

const storage=createProgressStore();
const interruptedPrefix='vrgym.unfinished.';
async function restoreInterrupted(){
  try{
    const keys=Object.keys(localStorage).filter(key=>key.startsWith(interruptedPrefix));
    for(const key of keys){
      const raw=localStorage.getItem(key);if(!raw)continue;
      const left=JSON.parse(raw);
      if('songId' in left)await storage.addRun(left);else await storage.addTraining(left);
      if(localStorage.getItem(key)===raw)localStorage.removeItem(key);
    }
  }catch{/* IndexedDB can still hold the archive when local storage is unavailable. */}
}
export const archive={...storage,async load(){await restoreInterrupted();return storage.load();}};
let progress=createProgress(), session=startSession(), pending:Promise<unknown>=Promise.resolve();
let store=archive;
const writing=new Map<string,RunRecord>(),training=new Map<string,Training>();
export function periods(p:Progress,now=new Date()){
  const today=workoutDay(now), week=today-(now.getDay()+6)%7;
  const calories=dailyCalories(p),seconds=p.workoutSecondsByDay;
  let weekKcal=0,weekSeconds=0;
  for(let day=week;day<=today;day++){weekKcal+=calories[day]??0;weekSeconds+=seconds[day]??0;}
  let streakDays=0;
  for(let day=today-(seconds[today]?0:1);seconds[day]>0;day--)streakDays++;
  return {todayKcal:calories[today]??0,weekKcal,todaySeconds:seconds[today]??0,weekSeconds,streakDays};
}
export const workout={
  get progress(){return progress;},
  get session(){return session;},
  async refresh(){progress=await store.load();},
  async begin(persistent:boolean){
    await pending;
    store=persistent?archive:createProgressStore({localStorage:null,indexedDB:null,requestPersistence:null});
    if(!persistent)await store.importJSON(await archive.exportJSON());
    session=startSession();progress=await store.load();
  },
  best(id:string,difficulty:Difficulty,mode:import('../game/types').GameMode='boxing'):BestRecord|undefined{
    const record=getDifficultyRecord(progress,id,difficulty,mode);
    if(!record)return;
    const run=record.best?.run;
    return {songId:id,difficulty,mode,score:record.best?.score??null,plays:record.plays,rank:run?.rank??null,
      calories:run?.calories??null,accuracy:run?.accuracy??null,maxCombo:run?.maxCombo??null};
  },
  save(result:LastResult,coach:string){
    const target=store,active=session,run=runFromResult(result,result.songId,result.difficulty,coach);
    if(target===archive)writing.set(run.id,run);
    const job=async()=>{
      const update=await target.addRun(run,active);
      writing.delete(run.id);
      progress=await target.load();
      const receipt:RunReceipt={isNewBest:update.isNewBest,best:this.best(result.songId,result.difficulty,result.mode)!,
        ...periods(progress)};
      return {receipt,unlocked:update.unlocked};
    };
    const saved=pending.then(job);pending=saved.catch(()=>{});return saved;
  },
  saveTraining(run:Training){
    const target=store,active=session,key='training.'+run.createdAt;
    if(target===archive)training.set(key,run);
    const job=async()=>{
      const unlocked=await target.addTraining(run,active);
      // The page may have been about to close when this began. It is written now, so nothing is left to restore.
      if(training.delete(key))try{localStorage.removeItem(interruptedPrefix+key);}catch{/* Storage may be disabled. */}
      progress=await target.load();return unlocked;
    };
    const saved=pending.then(job);pending=saved.catch(()=>{});return saved;
  },
  preserveOnClose(result:LastResult|undefined,coach:string){
    if(store!==archive)return;
    if(result){
      const run=runFromResult(result,result.songId,result.difficulty,coach);
      if(!progress.runIds.includes(run.id))writing.set(run.id,run);
    }
    try{
      for(const run of writing.values())localStorage.setItem(interruptedPrefix+run.id,JSON.stringify(run));
      for(const [key,run] of training)localStorage.setItem(interruptedPrefix+key,JSON.stringify(run));
    }catch{/* Storage may be disabled. */}
  },
  summary(){return getSessionSummary(session);},
  async end(){const active=session;await pending;return endSession(active);}
};
/** What a returning player sees on the title: the streak, today and this week, or the total after a break. */
export function playerSummary(p:Progress,now=new Date()):{name:string;value:string}[]{
  const {todaySeconds,todayKcal,weekSeconds,weekKcal,streakDays}=periods(p,now);
  const row=(name:string,seconds:number,kcal:number)=>({name,value:workoutTime(seconds)+' · '+Math.round(kcal).toLocaleString('en-US')+' kcal'});
  const rows:{name:string;value:string}[]=[];
  if(streakDays>1)rows.push({name:'연속 운동',value:streakDays+'일째'});
  if(todaySeconds>0)rows.push(row('오늘',todaySeconds,todayKcal));
  if(weekSeconds>todaySeconds)rows.push(row('이번 주',weekSeconds,weekKcal));
  if(!rows.length&&p.lifetime.seconds>0)rows.push(row('지금까지',p.lifetime.seconds,p.lifetime.kcal));
  return rows;
}
export function workoutTime(seconds:number){
  const whole=Math.max(0,Math.floor(seconds));
  return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
}
