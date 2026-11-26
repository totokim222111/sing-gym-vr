import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from '@playwright/test';
import {fixtureDir, fixtures} from './fixtures.mjs';

const base='http://127.0.0.1:5215';
const out='tools/shots/voice2';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:820},deviceScaleFactor:process.argv[2]==='shots'?2:1});
await page.routeWebSocket('**/*',()=>{});
const existingBackgrounds=process.argv.includes('--existing-backgrounds');
if(existingBackgrounds){
  // Exercise the voice flow with the existing game environments while new ones are being built.
  const allowed=new Set(['classic','lake','coast','isles']);
  await page.route(/\/src\/environments\/registry\.ts(?:\?|$)/,async route=>{
    const response=await route.fetch();
    const code=(await response.text())
      .replace(/import \* as (\w+) from "\/src\/environments\/([^/]+)\/index\.ts[^"]*";/g,
        (entry,_symbol,dir)=>allowed.has(dir)?entry:'')
      .replace(/"\.\/([^/]+)\/index\.ts": (\w+),?/g,
        (entry,dir)=>allowed.has(dir)?entry:'');
    await route.fulfill({response,body:code});
  });
}
const errors=[],missingGlyphs=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
page.on('console',message=>{
  if(message.type()==='error'){errors.push(message.text());console.error(message.text());}
  if(message.text().includes('Missing atlas glyph'))missingGlyphs.push(message.text());
});
const write=(name,data)=>writeFile(join(out,name+'.json'),JSON.stringify(data,null,2)+'\n');
const shot=name=>page.screenshot({path:join(out,name+'.png'),timeout:25000});
const files=Object.fromEntries(Object.keys(fixtures).map(id=>[id,'ko/test/'+id+'.wav']));
async function fixturesRoute(){
  await page.route('**/voice/index.json',route=>route.fulfill({json:{ko:files,en:{}}}));
  await page.route('**/voice/ko/test/*.wav',route=>route.fulfill({path:join(fixtureDir,new URL(route.request().url()).pathname.split('/').at(-1)),contentType:'audio/wav'}));
}
async function state(name,timeout=45000){
  await page.waitForFunction(value=>document.body.dataset.flow===value,name,{timeout,polling:50});
  console.log(name);
}
async function button(name,ms=150){
  await page.evaluate(key=>window.quest.controllers.right.updateButtonValue(key,1),name);
  await page.waitForTimeout(ms);
  await page.evaluate(key=>window.quest.controllers.right.updateButtonValue(key,0),name);
  await page.waitForTimeout(130);
}
async function tap(id,board='center'){
  await page.waitForFunction(([key,part])=>{
    const menu=window.vrgym.menu();
    return menu?.age>.28&&(menu[part].areas.some(area=>area.id===key)||menu.punchTargets().some(target=>target.id===key));
  },[id,board],{timeout:15000,polling:50});
  await page.evaluate(([key,part])=>{
    const app=window.vrgym,menu=app.menu(),board=menu[part],surface=board.surface;
    const area=board.areas.find(area=>area.id===key),target=menu.punchTargets().find(target=>target.id===key);
    const controller=window.quest.controllers.right;
    const point=target?menu.root.localToWorld(target.position.clone()):surface.mesh.localToWorld(app.camera.position.clone().set(
      (area.x+area.w/2-surface.w/2)/500,(surface.h/2-area.y-area.h/2)/500,0));
    controller.position.set(.32,1.28,-.36);
    const q=app.camera.quaternion.clone().setFromUnitVectors(app.camera.position.clone().set(0,0,-1),point.sub(controller.position).normalize());
    controller.quaternion.set(q.x,q.y,q.z,q.w);
  },[id,board]);
  await page.waitForTimeout(210);
  await button('trigger');
  console.log('tap',id);
}

async function xr(){
  await fixturesRoute();
  await page.addInitScript(()=>localStorage.setItem('vrgym.profile',JSON.stringify({voiceLanguage:'ko',coach:'chatjip',fx:'low',height:170,reach:.65})));
  await page.goto(base+'/?emulate=quest&devui=0&autoplay&fx=low');
  await page.waitForFunction(()=>window.quest&&window.vrgym);
  await page.evaluate(()=>{window.quest.stereoEnabled=false;window.quest.position.set(0,1.62,0);});
  await page.locator('#launch').click({timeout:55000});
  await state('setup');await tap('prompt/measure');await tap('prompt/later');
  await state('lobby');await tap('settings');await tap('settingPage/voice');
  await page.waitForFunction(()=>window.vrgym.menu().settingPage==='voice');
  await shot('settings');
  await tap('back');await tap('difficulty/hard');
  await page.waitForTimeout(6300);
  await tap('start');await state('countdown');await state('playing');
  await page.waitForFunction(()=>window.vrgym.snapshot().songTime>11);
  await button('b-button',850);
  await state('paused');
  await tap('resume','pause');
  await state('playing');
  await state('results',165000);
  await page.waitForFunction(()=>window.vrgym.voice().trace.some(row=>row.situation==='full_combo'),null,{timeout:22000}).catch(()=>{});
  const observed=await page.evaluate(()=>({
    ...window.vrgym.voice(), result:window.vrgym.snapshot().result,
    atlas:window.vrgym.ui().diagnostics().atlas,
  }));
  await write('iwer-timeline',{...observed,existingBackgrounds,errors,missingGlyphs});
  assert(observed.result.score>0&&!observed.result.partial);
  assert(observed.files>=7 && observed.bytes>0);
  const count=observed.trace.filter(row=>row.situation.startsWith('count_'));
  assert.deepEqual(count.map(row=>row.situation),['count_ready','count_3','count_2','count_1','count_go']);
  assert(count.every(row=>row.at-row.planned<.12));
  assert(observed.trace.some(row=>row.situation.startsWith('warn_')));
  assert(observed.trace.some(row=>row.situation==='pause'));
  assert(observed.trace.some(row=>row.situation==='resume'));
  assert(observed.trace.some(row=>row.situation.startsWith('finish_')));
  const chart=JSON.parse(await readFile(`public/songs/${observed.result.songId}/chart.${observed.result.difficulty}.json`,'utf8'));
  const directions={L:'_left',R:'_right'};
  for(const event of observed.trace.filter(row=>row.situation.startsWith('warn_')&&row.situation!=='warn_fast')){
    const match=chart.notes.find(note=>{
      const side=note.k==='step'?note.side:note.k==='weave'?(note.dir==='LR'?'R':'L'):null;
      const lead=note.t-event.songTime;
      return event.situation==='warn_'+note.k+(side?directions[side]:'')&&lead>=1.5&&lead<=2;
    });
    assert(match,event.situation+' was outside the warning window');
    event.leadSeconds=Number((match.t-event.songTime).toFixed(3));
  }
  await write('iwer-timeline',{...observed,existingBackgrounds,errors,missingGlyphs});
  console.log('IWER',observed.result.title,observed.trace.length,'cues',observed.bytes,'PCM bytes');
}

async function shots(){
  await page.goto(base+'/play.html?demo=ui&fx=low');
  await page.waitForFunction(()=>window.vrgym?.ui().diagnostics().rig==='ready');
  await page.evaluate(()=>window.vrgym.demo().seek(6.4));
  for(const coach of ['chatjip','gemhwang','claude','grok','deepseek']){
    for(const language of ['ko','en']){
      const subtitle=await page.evaluate(async ({coach,language})=>{
        const {CoachVoice,voiceDefaults}=await import('/src/coach/voice/director.ts');
        const {VoiceFiles}=await import('/src/coach/voice/audio.ts');
        const {VoiceVariants}=await import('/src/coach/voice/script.ts');
        const app=window.vrgym,ui=app.ui();
        ui.setCoach(coach);
        app.metrics.track(ui.root,'ui');
        await ui.portrait.ready;
        const voice=new CoachVoice(new VoiceFiles(new URL('voice/',document.baseURI)),coach,
          {...voiceDefaults,voiceLanguage:language,voiceEnabled:false},new VoiceVariants(()=>0));
        let text;
        voice.say('greet_first',{show:caption=>{text=caption.text;ui.showVoice(caption,app.demo().time-.45);}});
        return text;
      },{coach,language});
      assert(subtitle);
      await page.waitForFunction(()=>window.vrgym.ui().diagnostics().rig==='ready');
      await page.waitForTimeout(400);
      await page.screenshot({path:join(out,coach+'-'+language+'.png'),clip:{x:376,y:12,width:242,height:151}});
    }
  }
  const command=spawnSync(process.execPath,['tools/voice/check.mjs'],{encoding:'utf8'});
  assert.equal(command.status,0,command.stderr);
  await writeFile(join(out,'voice-check.txt'),command.stdout);
  const lines=command.stdout.split('\n').filter(Boolean);
  const summary=lines.slice(0,lines.findIndex(line=>line.startsWith('빠진 대사 ('))+1).join('\n');
  await page.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:42px;background:#11212e;color:#f7f8f9}pre{font:19px/1.32 Consolas,"Malgun Gothic",monospace;margin:0}</style><pre></pre>');
  await page.locator('pre').evaluate((el,output)=>el.textContent='> npm run voice:check\n\n'+output,summary);
  await shot('voice-check');
}

async function audio(){
  await fixturesRoute();
  await page.route('**/__voice2-audio',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Coach audio test</title>'}));
  await page.goto(base+'/__voice2-audio');
  const result=await page.evaluate(async ()=>{
    const [{CoachVoice,voiceDefaults},{VoiceFiles},{VoiceVariants},{animateVoice},{RigAnimator}]=await Promise.all([
      import('/src/coach/voice/director.ts'),import('/src/coach/voice/audio.ts'),import('/src/coach/voice/script.ts'),
      import('/src/coach/voice/rig.ts'),import('/src/coach/rig/animator.ts'),
    ]);
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const context=new AudioContext({sampleRate:48000});
    await context.resume();
    async function advance(seconds){
      const until=context.currentTime+seconds, timeout=performance.now()+5000;
      while(context.currentTime<until&&performance.now()<timeout)await wait(8);
      if(context.currentTime<until)throw Error('The Web Audio clock stopped advancing');
    }
    const gain=context.createGain(), analyser=context.createAnalyser(), oscillator=context.createOscillator();
    analyser.fftSize=2048;
    const monitor=context.createGain();monitor.gain.value=0;
    oscillator.connect(gain).connect(analyser).connect(monitor).connect(context.destination);
    oscillator.frequency.value=192;oscillator.start();
    const pcm=new Float32Array(analyser.fftSize), rms=()=>{
      analyser.getFloatTimeDomainData(pcm);
      return Math.sqrt(pcm.reduce((sum,n)=>sum+n*n,0)/pcm.length);
    };
    const events=[],audioStarts=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      audioStarts.push({at:args[0],duration:args[2]});return start.apply(this,args);
    };
    const voice=new CoachVoice(new VoiceFiles(new URL('voice/',document.baseURI)),'chatjip',voiceDefaults,
      new VoiceVariants(()=>0),event=>events.push({situation:event.line.situation,at:event.at,planned:event.planned}));
    try{
      voice.attach(context,gain.gain);
      await voice.preload();
      const preloaded=voice.diagnostics();
      const actor=new RigAnimator('chatjip');
      let caption;
      const show=next=>{caption=next;animateVoice(actor,caption,context.currentTime);};
      await advance(.1);const before=rms();
      const began=voice.say('combo_10',{show});
      const combo=caption;
      await advance(.14);
      const isolatedTone=combo.mouth();actor.setMouthOpen(isolatedTone);actor.update(context.currentTime);
      const rigLevel=actor.level,ducked=rms();
      const arrival=context.currentTime+1.7;
      const warned=voice.say('warn_squat',{show,priority:'warning',deadline:arrival});
      const comboCancelled=!combo.playing(),warning=caption;
      await advance(.16);
      const warningLevel=warning.mouth();
      await advance(1.65);voice.update();const restored=rms();
      const beforeLong=audioStarts.length;
      const longWarning=voice.say('warn_guard',{show,priority:'warning',deadline:context.currentTime+.9});
      const rejectedLong=audioStarts.length===beforeLong&&caption.mouth()===null;
      voice.clear();
      const beat=context.currentTime+.25;
      voice.scheduleBeats([{situation:'count_3',at:beat,duration:.5},{situation:'count_2',at:beat+.5,duration:.5}],show);
      const scheduled=audioStarts.slice(-2);
      await advance(.28);voice.update();const firstBeat=caption.line.situation;
      await advance(.5);voice.update();const secondBeat=caption.line.situation;
      voice.clear();
      voice.say('praise_guard',{show,priority:'transition'});
      const loadBy=performance.now()+1000;
      while(caption.mouth()===null&&performance.now()<loadBy)await wait(10);
      const lazyLoaded=voice.diagnostics().files===preloaded.files+1&&caption.mouth()!==null;
      voice.configure('chatjip',{...voiceDefaults,voiceLanguage:'en'});
      voice.say('loading_tip',{show,priority:'transition'});
      await wait(50);
      return {preloaded,began,warned,comboCancelled,isolatedTone,rigLevel,warningLevel,arrival,
        warningAudio:audioStarts[1],duckDb:20*Math.log10(ducked/before),restoredRatio:restored/before,
        longWarning,rejectedLong,scheduled,beat,firstBeat,secondBeat,lazyLoaded,english:caption.text===caption.line.en,
        missingSilent:caption.mouth()===null,events};
    }finally{
      AudioBufferSourceNode.prototype.start=start;voice.clear();oscillator.stop();await context.close();
    }
  });
  await write('web-audio',result);
  assert(result.began&&result.warned&&result.comboCancelled);
  assert(result.isolatedTone>.12&&result.warningLevel>.12&&result.rigLevel>.12);
  assert(result.warningAudio.at+result.warningAudio.duration<result.arrival);
  assert(Math.abs(result.duckDb+4)<.35 && Math.abs(result.restoredRatio-1)<.05);
  assert(result.longWarning&&result.rejectedLong&&result.lazyLoaded&&result.english&&result.missingSilent);
  assert.equal(result.firstBeat,'count_3');assert.equal(result.secondBeat,'count_2');
  assert.equal(result.scheduled[0].at,result.beat);assert.equal(result.scheduled[1].at,result.beat+.5);
  console.log('Web Audio',result.duckDb.toFixed(2),'dB,',result.preloaded.bytes,'PCM bytes');
}

try{
  const run={xr,shots,audio}[process.argv[2]];
  assert(run,'Use xr, shots or audio');
  await run();
  assert.deepEqual(errors,[]);
  assert.deepEqual(missingGlyphs,[]);
}catch(error){
  console.error(await page.evaluate(()=>({flow:document.body.dataset.flow,status:document.querySelector('#status')?.textContent,voice:window.vrgym?.voice()})).catch(()=>null));
  await shot('failed-'+process.argv[2]).catch(()=>{});
  throw error;
}finally{
  await browser.close();
}
