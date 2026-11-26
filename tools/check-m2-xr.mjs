import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
page.on('pageerror',e=>errors.push(e.stack));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.addInitScript(()=>{window.WebSocket=class{static OPEN=1;addEventListener(){}removeEventListener(){}send(){}close(){}};localStorage.setItem('vrgym.profile',JSON.stringify({height:170,reach:.68,weight:65,maxSpeed:4.5,offsetMs:0,approachNormal:1.7,environment:'classic',ui:'arena',objects:'orbs',fx:'low'}));});
try{
 await page.goto('http://localhost:5181/play.html?env=classic&fx=low&emulate=quest&devui=0');await page.waitForSelector('input[name=song]');await page.getByLabel('보통',{exact:true}).check();
 await page.evaluate(()=>{window.quest.stereoEnabled=true;window.quest.position.set(.27,1.6,.14);});await page.getByRole('button',{name:'VR 시작',exact:true}).click();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='ready',null,{timeout:45000});
 await page.evaluate(()=>window.quest.controllers.right.updateButtonValue('trigger',1));await page.waitForFunction(()=>window.vrgym.snapshot().phase==='countdown');await page.evaluate(()=>{window.quest.controllers.right.updateButtonValue('trigger',0);const e=window.vrgym.engine(),notes=[{t:3,b:6,k:'squat',len:.4},{t:5,b:10,k:'weave',dir:'LR'},{t:7,b:14,k:'step',side:'R'},{t:9,b:18,k:'guard',count:4,interval:.2},{t:12,b:24,k:'step',side:'L'}];for(let i=0;i<e.chart.notes.length;i++)e.chart.notes[i]=notes[i]??{t:1000+i,b:2000+i,k:'step',side:'L'};e.chart.duration=14;e.reset();window.__m2Clock=0;window.vrgym.audio().time=()=>window.__m2Clock;window.__m2Hits=[];window.vrgym.events.on('hit',h=>window.__m2Hits.push({...h}));});
 await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing',null,{timeout:15000});
 const root=await page.evaluate(()=>window.vrgym.camera.position.toArray());
 async function pose(t,x,y,guard=false){await page.evaluate(({x,y,guard})=>{window.quest.position.set(.27+x,y,.14);if(!guard){window.quest.controllers.left.position.set(-.4,.7,.1);window.quest.controllers.right.position.set(.8,.7,.1);}},{x,y,guard});await page.waitForTimeout(220);if(guard){for(let j=0;j<2;j++){await page.evaluate(({x,y})=>{const api=window.vrgym,s=api.snapshot();for(let h=0;h<2;h++){const source=window.quest.controllers[h===0?'left':'right'],f=s.fists[h].position;source.position.x+=(x+(h===0?-.11:.11))-f[0];source.position.y+=(y-.02)-f[1];source.position.z+=(-.22)-f[2];}},{x,y});await page.waitForTimeout(240);}}
 await page.evaluate(t=>window.__m2Clock=t,t);await page.waitForFunction(t=>Math.abs(window.vrgym.engine().time-t)<.0001,t);return await page.evaluate(()=>window.vrgym.snapshot());}
 const samples=[];
 for(const args of [[2.5,0,1.1],[3,0,1.1],[3.4,0,1.1],[4.65,-.24,1.1],[4.95,0,1.1],[5.25,.24,1.1],[6.5,.45,1.6],[7,.45,1.6],[8.5,0,1.6,true],[9,0,1.6,true],[9.2,0,1.6,true],[9.4,0,1.6,true],[9.6,0,1.6,true],[11.5,0,1.6],[12,0,1.6]])samples.push(await pose(...args));
 const report=await page.evaluate(()=>({hits:window.__m2Hits,snapshot:window.vrgym.snapshot(),root:window.vrgym.camera.position.toArray(),head:window.vrgym.renderer.xr.getCamera().position.toArray()}));
 await writeFile('tools/shots/m2/xr.json',JSON.stringify({report,samples,errors,device:'IWER Quest 2 stereo / real XR poses and unchanged FIST_GRIP_OFFSET; deterministic song clock, no autoplay'},null,2));
 assert.deepEqual(report.snapshot.bodySuccess,{squat:1,weave:1,step:1,guard:4});assert.equal(report.snapshot.counts.PERFECT,7);assert.equal(report.snapshot.counts.MISS,1);assert.equal(report.snapshot.combo,0);assert.deepEqual(report.root,root);assert.equal(errors.length,0,errors.join('\n'));console.log('PASS XR squat/weave/step/guard, actual fists, deliberate failure, fixed camera root');
}finally{await browser.close();}
