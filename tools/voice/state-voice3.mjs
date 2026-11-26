import {build} from 'vite';
import {coaches,monitor,open,run,write} from './verify-voice3.mjs';

const overlay=new Map();
const fixtures=String.raw`
globalThis.voice3Fixture={
  time:()=>voice.time,
  clear(){
    voice.clear();
    voice.lastNormal=-Infinity;
  },
  prepare:situations=>voice.preload(situations),
  welcome(kind){
    const date=new Date(2026,10,24,10),today=workoutDay(date);
    const history={...workout.progress,recent:[],updatedAt:kind==='first'?0:1,
      lifetime:{...workout.progress.lifetime,seconds:kind==='first'?0:12},workoutSecondsByDay:{}};
    const days=kind==='longtime'?[8]:kind==='streak'?[1,2,3]:kind==='return'?[1]:[];
    for(const day of days)history.workoutSecondsByDay[today-day]=12;
    voice.say(greeting(history,date),{show:showMenuVoice,priority:'transition'});
  },
  day(hour){
    localStorage.removeItem('vrgym.flow.voiceDay');dayGreeting=true;
    announceDay(new Date(2026,10,24,hour));
  },
  menu:id=>menu.activate(id),
  idle(signature){
    menu.nextLine=0;
    if(signature)menu.idleCue=2;
  },
  setup(){
    move('setup');flow.setup='height';menu.showPrompt(heightPrompt);
  },
  freeze(){
    const transport=audio;
    this.transportTime=transport.time;
    transport.time=()=>2;
  },
  unfreeze(){
    if(this.transportTime){audio.time=this.transportTime;this.transportTime=undefined;}
  },
  hit({combo=0,misses=0,streak=0,power=0}){
    const auto=automatic, stats=engine.stats, previous=stats.combo;
    automatic=false; stats.combo=combo;engine.consecutiveMiss=misses;
    events.emit('hit',{index:0,noteKind:'punch',x:0,y:0,z:0,vx:0,vy:0,vz:0,hand:'L',
      grade:misses?'MISS':'PERFECT',points:0,score:0,power,speed:4,streak,time:now()});
    automatic=auto;stats.combo=previous;engine.consecutiveMiss=0;
  },
  idlePlaying(){
    const auto=automatic,position=songTime;
    automatic=false;songTime=15;movedAt=0;motionChecked=-Infinity;idleChecked=false;motionHead.copy(head);
    checkInactivity();automatic=auto;songTime=position;
  },
  guard(){events.emit('guardComplete',{index:0,success:true,time:now()});},
  chart(situation){
    const dense=['warn_fast','chorus','praise_section'].includes(situation), time=12;
    const bodies={
      warn_squat:{k:'squat',len:.6},
      warn_step_left:{k:'step',side:'L'},warn_step_right:{k:'step',side:'R'},
      warn_weave_left:{k:'weave',dir:'RL'},warn_weave_right:{k:'weave',dir:'LR'},
      warn_guard:{k:'guard',interval:.4,count:3},
    };
    const notes=dense?Array.from({length:12},(_,i)=>({k:'punch',t:time+i*.35,b:24+i,hand:'L'})):
      bodies[situation]?[{...bodies[situation],t:time,b:24}]:[];
    const backup=workoutCues,position=songTime;
    workoutCues=new WorkoutVoiceCues({...chart,notes,duration:60});
    workoutCues.planWarnings(key=>voice.length(key));
    if(situation==='praise_section')for(let index=0;index<notes.length;index++)workoutCues.hit({index,grade:'PERFECT'});
    // The dense window starts at 10 in this fixture.
    songTime=situation==='halfway'?30:situation==='last_spurt'?50:situation==='praise_section'?16.41:situation==='chorus'?10.02:
      (dense?10:time)-.6-voice.length(situation)+.03;
    chartVoice();
    songTime=position;workoutCues=backup;
  },
  async finish(rank,songNumber){
    this.unfreeze();
    const stats=engine.stats,points={S:94,A:85,B:73,CD:51}[rank];
    stats.counts={PERFECT:100,GREAT:0,GOOD:0,WEAK:0,MISS:0};
    stats.raw=points*100;stats.score=10000+points;stats.maxCombo=100;
    completedSongs=songNumber-1;
    songTime=chart.duration;
    return finish();
  },
  async awards(){
    const {milestones}=await import('../progress');
    menu.pendingAwards=milestones.filter(award=>award.id==='songs'&&(award.level===1||award.level===5));
    menu.finishTally();menu.activate('afterResult');
  },
  awardNext(){
    menu.awardBoard.surface.mesh.visible=true;menu.activate('awardNext');
  }
};
`;
const compiled=await build({logLevel:'error',
  build:{outDir:'.local/dist-voice3',write:false},
  plugins:[{name:'voice3-state-fixtures',enforce:'pre',transform(code,id){
    if(id.replaceAll('\\','/').endsWith('/src/app/play.ts'))return code+'\n'+fixtures;
  }}],
});
for(const result of Array.isArray(compiled)?compiled:[compiled])for(const item of result.output)
  overlay.set('/'+item.fileName,item.type==='chunk'?item.code:item.source);

const audioKeys=page=>page.evaluate(()=>performance.getEntriesByName('voice3/audio').length);
const invoke=(page,key,...args)=>page.evaluate(([key,args])=>window.voice3Fixture[key](...args),[key,args]);
const state=(page,name)=>page.waitForFunction(name=>document.body.dataset.flow===name,name,{timeout:20000});
async function waitRow(page,key,since,timeout=8000){
  return (await page.waitForFunction(([key,since])=>performance.getEntriesByName('voice3/audio').slice(since)
    .find(entry=>entry.detail.situation===key)?.detail,[key,since],{timeout,polling:40})).jsonValue();
}
async function playFixture(page,observed,errors,key,trigger){
  await invoke(page,'clear');
  await invoke(page,'prepare',[key]);
  const before=await audioKeys(page);
  try{
    await trigger();
    const row=await waitRow(page,key,before);
    await page.waitForFunction(end=>voice3Fixture.time()>=end,endNumber(row.audioEnd),{timeout:8500,polling:50});
    observed.push(row);
  }catch(error){
    errors.push({situation:key,message:error.message});
  }
}
const endNumber=n=>n+.035;
const start=async page=>{
  await invoke(page,'menu','start');
  await state(page,'playing');
  await invoke(page,'freeze');
};
const trace=page=>page.evaluate(()=>performance.getEntriesByName('voice3/audio').map(entry=>entry.detail));

async function exercise(browser,coach){
  const {context,page,errors}=await open(browser,{coach,query:'&voice3Trace',overlay,
    instrument:page=>page.route('**/songs/*/audio.mp3',async route=>{
      if(!page.voice3Delayed){page.voice3Delayed=true;await new Promise(resolve=>setTimeout(resolve,4700));}
      await route.continue();
    })});
  const observed=[], failures=[];
  const play=(key,method,...args)=>playFixture(page,observed,failures,key,()=>invoke(page,method,...args));
  try{
    for(const kind of ['first','return','longtime','streak'])await play('greet_'+kind,'welcome',kind);
    for(const [name,hour] of [['morning',8],['day',13],['evening',19],['night',23]])await play('greet_'+name,'day',hour);
    await play('lobby_idle','idle',false);
    await play('signature','idle',true);
    await play('song_pick','menu','song/1');
    for(const diff of ['hard','easy','normal'])await play('diff_'+diff,'menu','difficulty/'+diff);
    await play('setup_height','setup');
    await play('setup_done','menu','prompt/measure');
    await invoke(page,'menu','prompt/later');
    await state(page,'lobby');
    const pre=await audioKeys(page);
    await start(page);
    const intro=(await trace(page)).slice(pre).filter(row=>row.situation==='loading_tip'||row.situation.startsWith('count_'));
    observed.push(...intro);
    if(!intro.some(row=>row.situation==='loading_tip'))failures.push({situation:'loading_tip',message:'Loading card did not speak'});
    for(const combo of [10,25,50,100])await play('combo_'+combo,'hit',{combo});
    await play('perfect_streak','hit',{streak:8});
    await play('praise_power','hit',{power:1});
    await play('praise_guard','guard');
    await play('miss_streak','hit',{misses:3});
    await play('idle_check','idlePlaying');
    for(const key of ['halfway','last_spurt','chorus','praise_section','warn_squat','warn_step_left','warn_step_right','warn_weave_left','warn_weave_right','warn_guard','warn_fast'])
      await play(key,'chart',key);
    await playFixture(page,observed,failures,'pause',()=>page.keyboard.press('Escape'));
    await playFixture(page,observed,failures,'resume',()=>page.keyboard.press('Escape'));
    const finish=n=>invoke(page,'finish',n,3);
    for(const key of ['water_break','new_record','full_combo','finish_s','milestone','milestone_big','next_song','session_result','next_random'])
      await invoke(page,'prepare',[key]);
    const finishStart=await audioKeys(page);
    await finish('S');
    for(const key of ['finish_s','water_break','new_record','full_combo']){
      try{observed.push(await waitRow(page,key,finishStart,16500));}
      catch(error){failures.push({situation:key,message:error.message});}
    }
    await play('milestone','awards');
    await play('milestone_big','awardNext');
    await play('next_song','awardNext');
    await play('session_result','menu','summary');
    await invoke(page,'menu','toSelect');
    await state(page,'lobby');
    for(const [i,rank] of ['A','B','CD'].entries()){
      await start(page);
      await play('finish_'+rank.toLowerCase(),'finish',rank,i+1);
      if(i<2){await page.keyboard.press('Escape');await state(page,'lobby');}
    }
    await invoke(page,'awards');await invoke(page,'awardNext');await invoke(page,'awardNext');
    await play('next_random','menu','random');
    await startGoodbye(page,observed,failures);
  }catch(error){
    failures.push({situation:'flow',message:error.message});
  }finally{
    write('state-'+coach,{observed,trace:await trace(page).catch(()=>[]),failures,errors});
    await context.close();
    console.log(coach,'fixtures',observed.length,failures.map(item=>item.situation),errors);
  }
}
async function startGoodbye(page,observed,failures){
  if(await page.evaluate(()=>document.body.dataset.flow)!=='lobby'){
    await state(page,'playing');
    await page.keyboard.press('Escape');await state(page,'paused');
    await invoke(page,'menu','toSelect');await state(page,'lobby');
  }
  await playFixture(page,observed,failures,'goodbye',()=>invoke(page,'menu','exit'));
}
async function edges(browser,coach){
  const {context,page,errors}=await open(browser,{coach,query:'&voice3Trace',overlay,
    instrument:async page=>{
      await monitor(page);
      await page.route('**/songs/*/audio.mp3',async route=>{
        await new Promise(resolve=>setTimeout(resolve,6500));await route.continue();
      });
    }});
  const observed=[],failures=[];
  try{
    await invoke(page,'clear');
    await start(page);
    const tip=(await trace(page)).find(row=>row.situation==='loading_tip');
    if(tip)observed.push(tip);
    else failures.push({situation:'loading_tip',message:'Loading card did not speak'});
    await invoke(page,'unfreeze');
    await startGoodbye(page,observed,failures);
  }catch(error){
    failures.push({situation:'flow',message:error.message});
  }finally{
    const rigMouth=await page.evaluate(()=>window.voice3Meter.rigMouth).catch(()=>({}));
    write('edge-'+coach,{observed,trace:await trace(page).catch(()=>[]),rigMouth,failures,errors});
    await context.close();
    console.log(coach,'edge fixtures',observed.map(row=>row.situation),failures,errors);
  }
}
await run(async browser=>{
  const subset=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
  const verify=process.argv.includes('--edges')?edges:exercise;
  await Promise.all((subset.length?subset:coaches).map(coach=>verify(browser,coach)));
});
