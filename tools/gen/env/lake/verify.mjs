import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl']});
const page=await browser.newPage({viewport:{width:1664,height:936},deviceScaleFactor:1});
// Other authorized sessions edit shared modules concurrently; hold this loaded
// scene stable for the full lifetime measurement instead of accepting Vite HMR.
await page.route('**/@vite/client',route=>route.fulfill({status:200,contentType:'application/javascript',body:
  'export const createHotContext=()=>({accept(){},acceptExports(){},dispose(){},prune(){},invalidate(){},on(){},off(){},send(){},data:{}}); export const injectQuery=(url)=>url;'}));
const errors=[],httpErrors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)httpErrors.push(`${r.status()} ${r.url()}`);});
try{
  await page.goto('http://localhost:5182/env-viewer.html?env=lake&yaw=0&pitch=0&fov=64&stage=1');
  await page.evaluate(()=>window.__envViewer.ready());await page.waitForTimeout(300);
  const stageInfo=await page.evaluate(()=>window.__envViewer.info());
  // Use the viewer's exact Vite module instances to probe the same factory's
  // GPU lifetime without adding a debug API to shared viewer code.
  const initial=await page.evaluate(async()=>{
    const moduleUrl=performance.getEntriesByType('resource').find(r=>/\/\.vite\/deps\/three\.js\?/.test(r.name)).name;
    const T=await import(moduleUrl);
    const {createEnvironment}=await import('/src/environments/lake/index.ts');
    const renderer=new T.WebGLRenderer({antialias:true});renderer.setSize(480,270);
    renderer.outputColorSpace=T.SRGBColorSpace;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,16/9,.05,2000);camera.position.y=1.6;
    renderer.render(scene,camera);const baseline={...renderer.info.memory};
    const env=createEnvironment({scene});await env.ready;
    for(const yaw of [0,-45,45,-90,90,180,0]){camera.rotation.y=-yaw*Math.PI/180;env.update(12,0,camera);renderer.render(scene,camera);}
    window.__lakeProbe={T,renderer,scene,camera,env,createEnvironment,baseline,start:performance.now()};
    return {baseline,memory:{...renderer.info.memory},stats:{...env.stats},lights:env.root.children.filter(o=>o.isLight).length};
  });
  const samples=[];
  for(let interval=0;interval<4;interval++){
    await page.evaluate(()=>new Promise(resolve=>{
      const p=window.__lakeProbe,start=performance.now();
      function frame(){const now=performance.now(),time=(now-p.start)/1000;p.env.update(time,(time*2)%1,p.camera);p.renderer.render(p.scene,p.camera);
        if(now-start<15000)requestAnimationFrame(frame);else resolve();}frame();
    }));
    const sample=await page.evaluate(()=>{const p=window.__lakeProbe;return {elapsed:(performance.now()-p.start)/1000,memory:{...p.renderer.info.memory},stats:{...p.env.stats},viewer:window.__envViewer.info()};});
    samples.push(sample);console.log('15s sample',JSON.stringify(sample));
  }
  const disposal=await page.evaluate(async()=>{
    const p=window.__lakeProbe,checks=[];
    for(let i=0;i<3;i++){
      p.env.dispose();p.renderer.render(p.scene,p.camera);checks.push({cycle:i,memory:{...p.renderer.info.memory},children:p.scene.children.length});
      p.env=p.createEnvironment({scene:p.scene});await p.env.ready;p.env.update(13,0,p.camera);p.renderer.render(p.scene,p.camera);
    }
    p.env.dispose();p.renderer.render(p.scene,p.camera);checks.push({cycle:3,memory:{...p.renderer.info.memory},children:p.scene.children.length});
    p.renderer.dispose();p.renderer.forceContextLoss();delete window.__lakeProbe;return checks;
  });
  await page.evaluate(()=>window.__envViewer.set('classic'));await page.waitForTimeout(120);
  await page.evaluate(()=>window.__envViewer.set('lake'));await page.waitForTimeout(120);
  const report={measurement:'Chrome headless / ANGLE SwiftShader / desktop single view; viewer 1664x936; lifetime probe 480x270; actual Quest 2 GPU timing not measured',stageInfo,initial,samples,disposal,errors,httpErrors};
  await writeFile('tools/shots/env-lake/v2-verification.json',JSON.stringify(report,null,2)+'\n');
  assert.equal(errors.length,0,errors.join('\n'));assert.equal(httpErrors.length,0,httpErrors.join('\n'));
  assert(initial.stats.calls<=40);assert(initial.stats.triangles<=70000);assert(initial.stats.textureBytes<=64*1024*1024);assert.equal(initial.lights,2);
  for(const sample of samples)assert.deepEqual(sample.memory,initial.memory);
  for(const check of disposal){assert.deepEqual(check.memory,initial.baseline);assert.equal(check.children,0);}
  console.log('PASS',JSON.stringify(report));
}finally{await browser.close();}
