import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const flow3=process.argv.includes('--flow3');
const prefix=flow3?'c-':'b-';
const profiling=process.argv.includes('--profile');
const inspectSettings=process.argv.includes('--settings-only');
const stereo=profiling||process.argv.includes('--stereo');
const short=!flow3&&!process.argv.includes('--full')&&(stereo||process.argv.includes('--short'));
const out='tools/shots/flow1';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:900}});
const page=await context.newPage();
// Keep a live Vite rebuild from replacing the document mid-song.
await page.routeWebSocket('**/*',()=>{});
page.setDefaultTimeout(45000);
const errors=[],runs=[],makerMessages=[];
page.on('pageerror',e=>{errors.push(e.stack);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
const shot=async name=>{if(profiling||inspectSettings&&name!=='lobby-settings')return;await page.screenshot({path:out+'/'+prefix+name+'.png',timeout:20000});};
const state=async (name,timeout=45000)=>{
  await page.waitForFunction(s=>document.body.dataset.flow===s,name,{timeout,polling:50});
  console.log(name);
};
const button=async (name,ms=145)=>{
  await page.evaluate(n=>window.quest.controllers.right.updateButtonValue(n,1),name);
  await page.waitForTimeout(ms);
  await page.evaluate(n=>window.quest.controllers.right.updateButtonValue(n,0),name);
  await page.waitForTimeout(155);
};
async function tap(id,board='center'){
  await page.waitForFunction(([id,b])=>{const m=window.vrgym.menu();return m.age>.30&&(m[b].areas.some(x=>x.id===id)||m.punchTargets().some(x=>x.id===id));},[id,board]);
  await page.evaluate(([id,b])=>{
    const a=window.vrgym,m=a.menu(),board=m[b],surface=board.surface,r=board.areas.find(x=>x.id===id),c=window.quest.controllers.right;
    const target=m.punchTargets().find(x=>x.id===id);
    const point=target?m.root.localToWorld(target.position.clone()):surface.mesh.localToWorld(a.camera.position.clone().set((r.x+r.w/2-surface.w/2)/500,(surface.h/2-r.y-r.h/2)/500,0));
    c.position.set(.32,1.28,-.36);
    const q=a.camera.quaternion.clone().setFromUnitVectors(a.camera.position.clone().set(0,0,-1),point.sub(c.position).normalize());
    c.quaternion.set(q.x,q.y,q.z,q.w);
  },[id,board]);
  await page.waitForTimeout(210);await button('trigger');console.log('tap',id);
}
try{
  await page.addInitScript(()=>{
    window.slowFrames=[];
    if(!PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'))return;
    new PerformanceObserver(list=>{
      for(const e of list.getEntries()){
        const scripts=e.scripts.map(s=>({name:s.sourceFunctionName,source:s.sourceURL?.split('/').pop(),ms:Math.round(s.duration)})).sort((a,b)=>b.ms-a.ms).slice(0,2);
        window.slowFrames.push({state:document.body?.dataset.flow,ms:Math.round(e.duration),scripts});
      }
      window.slowFrames.sort((a,b)=>b.ms-a.ms);window.slowFrames.length=Math.min(window.slowFrames.length,16);
    }).observe({type:'long-animation-frame',buffered:true});
  });
  if(flow3){
    // Exercise the generator's real file analysis and IndexedDB save in this isolated browser.
    const maker=await page.context().newPage();
    maker.on('pageerror',error=>errors.push(error.stack));
    maker.on('console',m=>{if(m.type()==='error')makerMessages.push({url:m.location().url,text:m.text()});});
    await maker.goto('http://127.0.0.1:5191/chart-maker.html');
    const rate=22050,samples=18*rate,wav=Buffer.alloc(44+2*samples);
    wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
    wav.write('data',36);wav.writeUInt32LE(samples*2,40);
    for(let i=0;i<samples;i++){
      const t=i/rate,beat=t%.5;
      wav.writeInt16LE(Math.round(24500*Math.sin(2*Math.PI*69*beat)*Math.exp(-18*beat)),44+i*2);
    }
    await maker.locator('#drop input').setInputFiles({name:'Neon Training.wav',mimeType:'audio/wav',buffer:wav});
    await maker.locator('#device').click();
    await maker.waitForFunction(()=>document.querySelector('#library-list')?.textContent.includes('Neon Training'));
    await maker.close();
  }
  await page.goto('http://127.0.0.1:5191/?emulate=quest&devui=0&autoplay'+(short?'&testDuration=17':''));
  await page.getByRole('button',{name:/VR로 시작/}).waitFor();await page.evaluate(()=>document.fonts.ready);
  await shot('01-landing-desktop');
  await page.setViewportSize({width:960,height:600});await page.waitForTimeout(300);await shot('02-landing-quest');
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);await shot('03-landing-phone');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(stereo=>{
    window.quest.stereoEnabled=stereo;window.quest.position.set(0,1.62,0);
    window.flowHistory=[];
    new MutationObserver(()=>{const s=document.body.dataset.flow;if(s&&window.flowHistory.at(-1)?.state!==s)window.flowHistory.push({state:s,time:performance.now()});}).observe(document.body,{attributes:true,attributeFilter:['data-flow']});
  },stereo);
  const stopCPU=process.argv.includes('--cpu')?await (await import('./profile-flow2.mjs')).startFlowProfile(page):undefined;
  if(process.argv.includes('--diagnose'))await page.evaluate(()=>{
    const r=window.vrgym.renderer,draw=r.renderBufferDirect,gl=r.getContext();window.drawStalls=[];
    const record=(label,ms)=>{const a=window.drawStalls;a.push({state:document.body.dataset.flow,at:Math.round(performance.now()),ms:Math.round(ms*10)/10,label});if(a.length>350)a.shift();};
    r.renderBufferDirect=function(...args){const at=performance.now();const value=draw.apply(this,args);const ms=performance.now()-at;if(ms>3)record('draw '+args[4].name+' '+args[3].type,ms);return value;};
    for(const name of ['getParameter','getProgramInfoLog','texSubImage2D','bufferSubData','generateMipmap','drawElementsInstanced','drawArrays','blitFramebuffer']){
      const orig=gl[name];gl[name]=function(...args){const at=performance.now(),value=orig.apply(this,args),ms=performance.now()-at;if(ms>4)record(name,ms);return value;};
    }
  });
  await page.getByRole('button',{name:/VR로 시작/}).click();await state('opening');
  for(const [at,name] of [[740,'04-horizon'],[2210,'05-ring'],[5060,'06-logo'],[6060,'07-greeting']]){
    await page.waitForFunction(t=>performance.now()-window.flowHistory.find(x=>x.state==='opening').time>=t,at,{polling:20});
    await shot(name);
  }
  await state('setup');await page.waitForTimeout(320);await shot('setup-height');await tap('prompt/measure');
  await tap('prompt/hands');await tap('setting/gloveX/1');await page.waitForTimeout(280);await shot('settings-hands');await tap('back');
  await state('lobby');await page.waitForTimeout(450);await shot('08-lobby');
  await tap('settings');
  await page.waitForFunction(()=>window.vrgym.menu().view==='settings'&&window.vrgym.menu().age>.35);
  await shot('lobby-settings');
  if(flow3)for(const tab of ['hands','other']){
    await tap('settingPage/'+tab);await page.waitForTimeout(260);await shot('lobby-settings-'+tab);
  }
  await tap('back');
  if(inspectSettings){
    assert.deepEqual(errors,[]);console.log('PASS lobby settings');await browser.close();process.exit(0);
  }
  if(!short){
    await tap('difficulty/easy');await page.waitForFunction(()=>window.vrgym.menu().selected.difficulty==='easy'&&window.vrgym.menu().punchTargets().length>0);
    const fail=async route=>{if(route.request().resourceType()!=='fetch'){await route.continue();return;}await new Promise(r=>setTimeout(r,850));await route.fulfill({contentType:'audio/mpeg',body:'invalid'});};
    await page.route('**/*.mp3',fail);await tap('start');
    await page.waitForFunction(()=>window.vrgym.card().includes('쉬움'));await shot('song-easy');
    await state('loadError');await page.waitForTimeout(350);await shot('error');
    assert.equal(await page.evaluate(()=>window.vrgym.menu().coach.root.visible),true);
    assert.equal(await page.evaluate(()=>/[a-z]/i.test(window.vrgym.menu().prompt.message)),false);
    await page.unroute('**/*.mp3',fail);await tap('prompt/lobby');await state('lobby');
  }
  await tap('difficulty/hard');await page.waitForFunction(()=>window.vrgym.menu().selected.difficulty==='hard'&&window.vrgym.menu().punchTargets().length>0);await shot('08-lobby-selected');await tap('start');await state('songIntro');await page.waitForFunction(()=>window.vrgym.card().includes('어려움'));await page.waitForTimeout(270);await shot('09-song-title');
  if(flow3)assert.equal(await page.evaluate(()=>window.vrgym.ui().root.visible),false,'HUD hidden behind intro');
  await state('countdown');for(const n of ['3','2','1']){await page.waitForFunction(n=>window.vrgym.card()===n,n,{polling:15});await page.waitForTimeout(90);await shot('count-'+n);}await state('playing');await page.waitForTimeout(short?2300:9200);await shot('11-playing');
  if(!profiling){
    await page.waitForFunction(()=>{const ui=window.vrgym.ui();const age=ui.time-ui.maxAt;return age>.11&&age<.4;},null,{timeout:27000,polling:20});
    await shot('hud-max');
  }
  if(stereo){
    await page.evaluate(()=>window.quest.updateVisibilityState('visible-blurred'));
    await state('paused');const held=await page.evaluate(()=>window.vrgym.audio().time(0));
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(()=>window.vrgym.audio().time(0)),held);
    await page.evaluate(()=>window.quest.updateVisibilityState('visible'));
  }else await button('b-button',850);
  await state('paused');await page.waitForTimeout(350);await shot('12-paused');await tap('pauseSettings','pause');await page.waitForTimeout(250);await shot('pause-settings');
  if(flow3){await tap('settingPage/hands','pause');await page.waitForTimeout(260);await shot('pause-settings-hands');}
  await tap('pauseMain','pause');await tap('resume','pause');await state('playing');
  for(let i=0;i<2;i++){
    await state('finish',185000);if(!i){await page.waitForTimeout(350);await shot('13-finish');}
    await state('results');const result=await page.evaluate(()=>{const s=window.vrgym.snapshot();return {result:s.result,calls:s.peakCalls,triangles:s.peakTriangles};});
    assert(result.calls<=70&&result.triangles<=80000);assert(result.result.score>0);assert.equal(result.result.partial,short);runs.push(result);
    if(!i){
      for(const [at,name] of [[.55,'14-score'],[1.94,'15-rank'],...(flow3?[[3.80,'record-flash']]:[]),[4.25,'16-workout']]){
        await page.waitForFunction(t=>window.vrgym.menu().age>=t,at);await shot(name);
      }
      await page.waitForFunction(()=>window.vrgym.menu().age>=4.55);
      await tap('next');await state('songIntro');
      if(flow3){
        await page.waitForFunction(()=>window.vrgym.card().includes('Bloodstained Bus Ride'));
        await page.waitForTimeout(250);await shot('next-song-title');
      }
      await state('playing');
    }
  }
  assert.notEqual(runs[0].result.songId,runs[1].result.songId);
  if(stereo){await button('trigger');await state('results');}
  else await page.waitForTimeout(4700);
  await tap('retry');await state('songIntro');await state('playing');
  await button('b-button',900);await state('paused');await tap('toSelect','pause');await state('lobby');
  await tap('exit');await state('landing');await page.waitForTimeout(500);await shot('17-summary');
  if(!short){
    assert.equal(await page.locator('#recap li').count(),runs.length);
    const kcal=runs.reduce((n,run)=>n+Number(run.result.calories.toFixed(1)),0).toFixed(1);
    const seconds=Math.round(runs.reduce((n,run)=>n+run.result.duration,0));
    assert((await page.locator('#recap-hero').innerText()).includes(Math.floor(seconds/60)+'분 '+seconds%60+'초'));
    for(const selector of ['#recap-hero strong','#today','#week']){
      assert.equal((await page.locator(selector).innerText()).replace(/\s/g,''),kcal+'kcal');
    }
  }
  const bundledRecap=await page.locator('#recap').innerText();
  let localProof;
  if(flow3){
    await page.getByRole('button',{name:/VR로 시작/}).click();await state('lobby');
    const local=await page.evaluate(()=>{
      const songs=window.vrgym.menu().host.songs;
      const index=songs.findIndex(s=>s.source==='local'&&s.title==='Neon Training');
      return {index,id:songs[index]?.id,blob:songs[index]?.audio?.startsWith('blob:')&&songs[index]?.charts?.normal?.startsWith('blob:')};
    });
    assert(local.index>=0&&local.blob);
    await page.waitForFunction(()=>window.vrgym.menu().view==='select'&&window.vrgym.menu().age>.4);
    while(!await page.evaluate(i=>window.vrgym.menu().left.areas.some(a=>a.id==='song/'+i),local.index)){
      await tap('scroll/down','left');
    }
    await tap('song/'+local.index,'left');
    await page.waitForFunction(id=>window.vrgym.menu().selected.songId===id&&window.vrgym.menu().punchTargets().length>0,local.id);
    await shot('local-library');await tap('start');await state('songIntro');await state('countdown');await state('playing');
    await state('finish');await state('results');await page.waitForTimeout(4650);
    localProof=await page.evaluate(()=>window.vrgym.snapshot().result);
    assert.equal(localProof.songId,local.id);assert.equal(localProof.partial,false);
    assert(localProof.score>0);await shot('local-result');
    await tap('exit');await state('landing');
  }
  const report=await page.evaluate(()=>{
    const api=window.vrgym,gl=api.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {device:'IWER Meta Quest 2',gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),flow:window.flowHistory,slowFrames:window.slowFrames,...api.flowMetrics(),recap:document.querySelector('#recap').innerText};
  });
  assert(report.loads.some(l=>l.cached&&l.song===runs[1].result.songId));
  assert(Object.values(report.frames).every(f=>f.extraDraws<=6));
  if(stopCPU)await writeFile(out+'/b-cpu.json',JSON.stringify(await stopCPU(),null,2));
  const budgetMisses=Object.entries(report.frames).filter(([state,f])=>state!=='playing'&&(f.visibleMs>25||f.blackMs>(flow3?25:50))).map(([state,f])=>({state,visibleMs:f.visibleMs,blackMs:f.blackMs}));
  const json=JSON.stringify({...report,runs,bundledRecap,localProof,makerMessages,errors,short,stereo,profiling,budgetMisses},null,2);
  if(process.argv.includes('--diagnose'))await writeFile(out+'/b-draws.json',JSON.stringify(await page.evaluate(()=>window.drawStalls),null,2));
  await writeFile(out+'/'+prefix+(profiling?'timing.json':'captures.json'),json);

  assert.deepEqual(errors,[]);
  assert.deepEqual(makerMessages,[],'Chart maker console');
  if(profiling&&!short&&!process.argv.includes('--diagnose')&&!stopCPU)assert.deepEqual(budgetMisses,[],'Transition frame budget');
  console.log('PASS flow',JSON.stringify(report.loads));
}catch(e){
  console.error(await page.evaluate(()=>({state:document.body.dataset.flow,status:document.querySelector('#status')?.textContent,s:window.vrgym?.snapshot(),history:window.flowHistory})).catch(()=>null));
  await shot('failure').catch(()=>{});throw e;
}finally{await browser.close();}

