import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='http://localhost:5181',out='tools/shots/ui-arena';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1800,height:1125}}),errors=[],failed=[];
page.on('pageerror',e=>errors.push(e.stack));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)failed.push(`${r.status()} ${r.url()}`);});
const captures=[];
try{
  await page.addInitScript(()=>{window.WebSocket=class {static OPEN=1;readyState=1;addEventListener(){}removeEventListener(){}send(){}close(){}};});
  await page.goto(base+'/play.html?env=classic&ui=arena&objects=orbs&fx=high&demo=ui');await page.waitForFunction(()=>window.vrgym);await page.evaluate(()=>window.vrgym.ui().ready);
  for(const [name,time] of [['01-play',9.5],['02-score-flight',2.23],['03-combo-fire',6.65],['04-fever',11.0],['05-bell',12.16],['06-combo-break',16.28],['07-milestone',10.55],['08-countdown',18.22],['09-results-s',24.5]]){
    await page.evaluate(t=>{window.vrgym.demo().wide();window.vrgym.demo().seek(t)},time);await page.waitForTimeout(80);await page.locator('#stage').screenshot({path:`${out}/${name}.png`});captures.push({name,time,snapshot:await page.evaluate(()=>window.vrgym.snapshot())});
  }
  for(const [side,name,time] of [['score','10-score-close',9.4],['power','11-power-close',12.18]]){await page.evaluate(({side,time})=>{window.vrgym.demo().seek(time);window.vrgym.demo().closeup(side)},{side,time});await page.waitForTimeout(80);await page.locator('#stage').screenshot({path:`${out}/${name}.png`});}
  // Explicit overlapping fever + fireworks + ten sustained PERFECT effects.
  const worst=await page.evaluate(async()=>{const api=window.vrgym;api.demo().wide();api.demo().seek(14.35);for(let i=0;i<10;i++)api.events.emit('hit',{index:i,noteKind:'punch',x:(i%3-1)*.3,y:1.3,z:-1.5,vx:0,vy:0,vz:-7.2,hand:i%2?'L':'R',grade:'PERFECT',points:400,score:50000+i*400,power:1,speed:7.2,streak:20,time:14.29});api.events.emit('energy',{level:4,previous:3,time:14.15});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return api.snapshot();});
  await page.locator('#stage').screenshot({path:`${out}/15-worst-overlap.png`}).catch(()=>{});
  console.log('WORST',JSON.stringify(worst.layerMetrics));
  assert(worst.layerMetrics.current.ui.calls<=40);assert(worst.layerMetrics.current.ui.triangles<=45000);assert(worst.layerMetrics.current.objects.calls<=35);assert(worst.layerMetrics.current.objects.triangles<=35000);assert(worst.calls<=115);assert(worst.triangles<=150000);
  await page.evaluate(()=>window.vrgym.selectFx('low'));await page.waitForFunction(()=>{const c=window.vrgym.snapshot().layerMetrics.current.ui;return c.additive===0&&c.transparent===0;});const low=await page.evaluate(()=>window.vrgym.snapshot());assert(low.layerMetrics.current.ui.additive===0);assert(low.layerMetrics.current.ui.transparent===0);await page.locator('#stage').screenshot({path:`${out}/12-low.png`});
  if(!process.argv.includes('--captures-only')){
  await page.goto(base+'/play.html?env=classic&ui=arena&objects=orbs&fx=high');await page.waitForSelector('input[name=song]');await page.getByLabel('보통',{exact:true}).check();await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing',null,{timeout:45000});
  console.log('Autoplay started');
  await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:160000});const completed=await page.evaluate(()=>window.vrgym.snapshot());assert.equal(completed.result.accuracy,100);assert.equal(completed.result.rank,'S');assert(completed.peakCalls<=115);assert(completed.peakTriangles<=150000);assert(completed.layerMetrics.peak.ui.triangles<=45000);assert(completed.layerMetrics.peak.objects.triangles<=35000);await page.waitForTimeout(1900);await page.locator('#stage').screenshot({path:`${out}/13-song-results.png`});
  await page.goto(base+'/play.html?env=classic&ui=classic&objects=orbs&fx=low&testDuration=12');await page.waitForSelector('input[name=song]');await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:30000});const classic=await page.evaluate(()=>window.vrgym.snapshot());assert.equal(classic.result.accuracy,100);await page.locator('#stage').screenshot({path:`${out}/14-classic.png`});
  assert.equal(errors.length,0,errors.join('\n'));assert.equal(failed.length,0,failed.join('\n'));
  await writeFile(`${out}/report.json`,JSON.stringify({worst,low,completed,classic,captures,errors,failed,device:'Chrome headless, ANGLE SwiftShader, 1800×1125 desktop single view'},null,2));console.log('PASS',JSON.stringify({worst:worst.layerMetrics,completed:completed.layerMetrics,errors,failed}));
  }else{assert.equal(errors.length,0,errors.join('\n'));assert.equal(failed.length,0);await writeFile(`${out}/captures-report.json`,JSON.stringify({worst,low,captures,errors,failed},null,2));console.log('PASS captures and worst overlap');}
}catch(error){console.log('FAIL STATUS',await page.locator('#status').textContent(),JSON.stringify(await page.evaluate(()=>window.vrgym?.snapshot())),errors,failed);throw error;}finally{await browser.close();}
