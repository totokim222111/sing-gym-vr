import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1664,height:936}}),errors=[];
await page.route('**/@vite/client',route=>route.fulfill({contentType:'application/javascript',body:'export function createHotContext(){return {accept(){},acceptExports(){},dispose(){},invalidate(){},on(){},off(){},send(){},prune(){},data:{}}} export function updateStyle(){} export function removeStyle(){}'}));
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
await page.route('**/src/lab/envViewer.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text())+'\nwindow.__islesQA={renderer,scene,camera,get:()=>environment};\n'});});
try {
  await page.goto('http://127.0.0.1:5184/env-viewer.html?env=isles&fov=64&stage=1');await page.evaluate(()=>window.__envViewer.ready());
  await page.waitForTimeout(600);
  const report=await page.evaluate(async()=>{
    const v=window.__envViewer,q=window.__islesQA;
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const sample=()=>({memory:{...q.renderer.info.memory},stats:{...q.get().stats},info:v.info()});
    const before=sample(),observations=[];
    // Actual real-time playback, not a synthetic jump of the clock.
    for(let i=0;i<6;i++){await new Promise(r=>setTimeout(r,10000));observations.push(sample());}
    await v.set('classic');await frame();const baseline={...q.renderer.info.memory},cycles=[];
    for(let i=0;i<6;i++){
      await v.set('isles');await frame();const loaded=sample();
      await v.set('classic');await frame();cycles.push({loaded,after:{...q.renderer.info.memory}});
    }
    // A superseded viewer.set() promise intentionally never resolves. Capture
    // the actual environment ready promise before cancelling the load instead.
    void v.set('isles');const pending=q.get().ready;await v.set('classic');await pending;await frame();
    const cancelled={...q.renderer.info.memory};
    return {before,observations,baseline,cycles,cancelled};
  });
  for(const o of report.observations)assert.deepEqual(o.memory,report.before.memory);
  for(const c of report.cycles)assert.deepEqual(c.after,report.baseline);
  assert.deepEqual(report.cancelled,report.baseline);assert.equal(errors.length,0,errors.join('\n'));
  assert(report.before.stats.textureBytes<=64*1024*1024);
  report.errors=errors;report.measurement='Chrome headless ANGLE SwiftShader, 1664×936 single view; 60 seconds real-time. No headset FPS claim.';
  await writeFile('tools/shots/env-isles/verification.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
} finally {await browser.close();}
