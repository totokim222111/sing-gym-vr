import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const profiling=process.argv.includes('--profile');
const stereo=profiling||process.argv.includes('--stereo');
const short=!process.argv.includes('--full')&&(stereo||process.argv.includes('--short'));
const out=stereo?'.local/flow-stereo':short?'.local/flow-smoke':'tools/shots/flow1';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
// Keep a live Vite rebuild from replacing the document mid-song.
await page.routeWebSocket('**/*',()=>{});
page.setDefaultTimeout(45000);
const errors=[],runs=[];
page.on('pageerror',e=>{errors.push(e.stack);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
const shot=async name=>{if(profiling)return;await page.screenshot({path:out+'/'+name+'.png',timeout:20000});};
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
  await page.goto('http://127.0.0.1:5191/?emulate=quest&devui=0&autoplay'+(short?'&testDuration=17':''));
  await page.getByRole('button',{name:/VR로 시작/}).waitFor();await page.evaluate(()=>document.fonts.ready);
  await shot('01-landing-desktop');
  await page.setViewportSize({width:960,height:600});await shot('02-landing-quest');
  await page.setViewportSize({width:390,height:844});await shot('03-landing-phone');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(stereo=>{
    window.quest.stereoEnabled=stereo;window.quest.position.set(0,1.62,0);
    window.flowHistory=[];
    new MutationObserver(()=>{const s=document.body.dataset.flow;if(s&&window.flowHistory.at(-1)?.state!==s)window.flowHistory.push({state:s,time:performance.now()});}).observe(document.body,{attributes:true,attributeFilter:['data-flow']});
  },stereo);
  await page.getByRole('button',{name:/VR로 시작/}).click();await state('opening');
  for(const [at,name] of [[740,'04-horizon'],[2210,'05-ring'],[4270,'06-logo'],[6060,'07-greeting']]){
    await page.waitForFunction(t=>performance.now()-window.flowHistory.find(x=>x.state==='opening').time>=t,at,{polling:20});
    await shot(name);
  }
  await state('setup');await tap('prompt/measure');
  if(stereo){await tap('prompt/hands');await tap('setting/gloveX/1');await tap('back');}
  else await tap('prompt/later');
  await state('lobby');await page.waitForTimeout(450);await shot('08-lobby');
  await tap('difficulty/hard');await tap('start');await state('songIntro');await page.waitForTimeout(1050);await shot('09-song-title');
  await state('countdown');await shot('10-count-in');await state('playing');await page.waitForTimeout(short?2300:9200);await shot('11-playing');
  if(stereo){
    await page.evaluate(()=>window.quest.updateVisibilityState('visible-blurred'));
    await state('paused');const held=await page.evaluate(()=>window.vrgym.audio().time(0));
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(()=>window.vrgym.audio().time(0)),held);
    await page.evaluate(()=>window.quest.updateVisibilityState('visible'));
  }else await button('b-button',850);
  await state('paused');await shot('12-paused');await tap('resume','pause');await state('playing');
  for(let i=0;i<2;i++){
    await state('finish',185000);if(!i){await page.waitForTimeout(350);await shot('13-finish');}
    await state('results');const result=await page.evaluate(()=>{const s=window.vrgym.snapshot();return {result:s.result,calls:s.peakCalls,triangles:s.peakTriangles};});
    assert(result.result.score>0);assert.equal(result.result.partial,short);runs.push(result);
    if(!i){
      for(const [at,name] of [[.55,'14-score'],[1.94,'15-rank'],[4.25,'16-workout']]){
        await page.waitForFunction(t=>window.vrgym.menu().age>=t,at);await shot(name);
      }
      await page.waitForFunction(()=>window.vrgym.menu().age>=4.55);
      await tap('next');await state('songIntro');await state('playing');
    }
  }
  assert.notEqual(runs[0].result.songId,runs[1].result.songId);
  if(stereo){await button('trigger');await state('results');}
  else await page.waitForTimeout(4700);
  await tap('retry');await state('songIntro');await state('playing');
  await button('b-button',900);await state('paused');await tap('toSelect','pause');await state('lobby');
  await tap('exit');await state('landing');await page.waitForTimeout(500);await shot('17-summary');
  assert((await page.locator('#recap li').count())>=2);
  const report=await page.evaluate(()=>{
    const api=window.vrgym,gl=api.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {device:'IWER Meta Quest 2',gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),flow:window.flowHistory,slowFrames:window.slowFrames,...api.flowMetrics(),recap:document.querySelector('#recap').innerText};
  });
  assert(report.loads.at(-1).cached);assert(report.loads.at(-1).song===runs[1].result.songId);
  assert(Object.values(report.frames).every(f=>f.extraDraws<=6));
  const json=JSON.stringify({...report,runs,errors,short,stereo,profiling},null,2);
  await writeFile(out+'/report.json',json);
  if(stereo){await mkdir('tools/shots/flow1',{recursive:true});await writeFile('tools/shots/flow1/'+(!short?'stereo-full':profiling?'stereo-timing':'stereo')+'.json',json);}
  assert.deepEqual(errors,[]);
  console.log('PASS',JSON.stringify(report.loads));
}catch(e){
  console.error(await page.evaluate(()=>({state:document.body.dataset.flow,status:document.querySelector('#status')?.textContent,s:window.vrgym?.snapshot(),history:window.flowHistory})).catch(()=>null));
  await shot('failure').catch(()=>{});throw e;
}finally{await browser.close();}

