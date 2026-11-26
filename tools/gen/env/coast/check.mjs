import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const base='http://127.0.0.1:5183',shots='tools/shots/env-coast';
const quick=process.argv.includes('--quick');
const capturesOnly=process.argv.includes('--captures-only');
await mkdir(shots,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[],failures=[];
try{
 const page=await browser.newPage({viewport:{width:1664,height:936}});
 // Keep this read-only QA tab stable while the other isolated tasks edit files.
 // Vite still transforms and serves the real modules; only its HMR transport is
 // stubbed in this browser page, never in project configuration or source.
 await page.route('**/@vite/client*',route=>route.fulfill({contentType:'application/javascript',body:`
 export const createHotContext=()=>({accept(){},dispose(){},prune(){},invalidate(){},on(){},off(){},send(){},data:{}});
 export const injectQuery=(url)=>url;
 export const updateStyle=()=>{};export const removeStyle=()=>{};
 `}));
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`);});
 await page.addInitScript(()=>{
   window.__THREE_DEVTOOLS__={dispatchEvent(e){if(e.type==='observe'&&e.detail.isWebGLRenderer){const renderer=e.detail;window.__coastRenderer=renderer;const render=renderer.render;renderer.render=function(scene,camera){window.__coastScene=scene;window.__coastCamera=camera;return render.call(this,scene,camera);};}}};
   const live={texture:0,buffer:0,program:0};window.__coastGpu=live;
   for(const [kind,c,d] of [['texture','createTexture','deleteTexture'],['buffer','createBuffer','deleteBuffer'],['program','createProgram','deleteProgram']]){
     const active=new Set(),proto=WebGL2RenderingContext.prototype,create=proto[c],del=proto[d];
     proto[c]=function(...args){const item=create.apply(this,args);active.add(item);live[kind]=active.size;return item;};
     proto[d]=function(item){active.delete(item);live[kind]=active.size;return del.call(this,item);};
   }
 });
 const captures=quick?[['front',0,0,28],['left45',-45,0,28],['right45',45,0,28],['rear',180,0,28]]:[
   ['front',0,0,28],['left45',-45,0,28],['right45',45,0,28],['left90',-90,0,28],['right90',90,0,28],['rear',180,0,28],['up30',0,30,28],['down20',0,-20,28],['motion-a',-24,-5,12],['motion-b',-24,-5,26],
 ];
 const measurements=[];
 for(const [name,yaw,pitch,t] of captures){
   await page.goto(`${base}/env-viewer.html?env=coast&yaw=${yaw}&pitch=${pitch}&t=${t}&fov=64&stage=1`);
   await page.evaluate(()=>window.__envViewer.ready());await page.addStyleTag({content:'header{display:none!important}'});
   await page.waitForTimeout(250);
   await page.locator('canvas').screenshot({path:`${shots}/${name}.png`});
   measurements.push({name,...await page.evaluate(()=>window.__envViewer.info()),gpu:await page.evaluate(()=>({...window.__coastGpu})),memory:await page.evaluate(()=>({...window.__coastRenderer.info.memory}))});
 }
 if(!quick){
   await page.goto(`${base}/env-viewer.html?env=coast&t=28&fov=64&stage=1`);await page.evaluate(()=>window.__envViewer.ready());await page.addStyleTag({content:'header{display:none!important}'});
   await page.evaluate(async()=>{const probe=await import('/src/environments/coast/readabilityProbe.ts');window.__coastProbeDispose=probe.addReadabilityProbe(window.__coastScene);});
   await page.waitForTimeout(150);await page.locator('canvas').screenshot({path:`${shots}/color-readability.png`});
   await page.evaluate(()=>window.__coastProbeDispose());
   await page.goto(`${base}/env-viewer.html?env=coast&pitch=-8&t=28&fov=64&stage=1`);await page.evaluate(()=>window.__envViewer.ready());await page.addStyleTag({content:'header{display:none!important}'});
   await page.waitForTimeout(150);await page.locator('canvas').screenshot({path:`${shots}/deck-overlook.png`});
 }
 if(!quick&&!capturesOnly){
   await page.goto(`${base}/env-viewer.html?env=coast&fov=64&stage=0`);await page.evaluate(()=>window.__envViewer.ready());await page.waitForTimeout(250);
   const before=await page.evaluate(()=>({gpu:{...window.__coastGpu},memory:{...window.__coastRenderer.info.memory}}));
   const start=Date.now();
   // Sixty real seconds of the live viewer, not a simulated time jump.
   while(Date.now()-start<60000)await page.waitForTimeout(5000);
   const after=await page.evaluate(()=>({gpu:{...window.__coastGpu},memory:{...window.__coastRenderer.info.memory}})),withoutStage=await page.evaluate(()=>window.__envViewer.info());
   assert.deepEqual(after,before,'GPU resources grew during the 60-second run');
   await page.evaluate(()=>window.__envViewer.set('classic'));await page.waitForTimeout(150);
   const lifecycle=await page.evaluate(async()=>{
     // Use one already warmed viewer baseline, so the lifecycle under test is
     // coast's own lifecycle, including object-owned instance buffers.
     const {createEnvironment}=await import('/src/environments/coast/index.ts');
     const renderer=window.__coastRenderer,scene=window.__coastScene,camera=window.__coastCamera;
     renderer.setAnimationLoop(null);const classic=scene.getObjectByName('environment-classic'),fog=scene.fog;
     const snapshot=()=>({gpu:{...window.__coastGpu},memory:{...renderer.info.memory}}),baseline=snapshot(),cycles=[];
     for(let i=0;i<4;i++){
       classic.visible=false;const env=createEnvironment({scene});await env.ready;env.update(28,.3,camera);renderer.render(scene,camera);const coast=snapshot();
       env.dispose();classic.visible=true;scene.fog=fog;renderer.render(scene,camera);cycles.push({coast,restored:snapshot()});
     }
     const pending=createEnvironment({scene});pending.dispose();await pending.ready;scene.fog=fog;renderer.render(scene,camera);
     return {baseline,cycles,afterCancelledLoad:snapshot()};
   });
   for(const cycle of lifecycle.cycles)assert.deepEqual(cycle.restored,lifecycle.baseline,'dispose did not restore GPU resources');
   assert.deepEqual(lifecycle.afterCancelledLoad,lifecycle.baseline);
   measurements.push({live60Seconds:{before,after},withoutStage,...lifecycle});
 }
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(failures.length,0,failures.join('\n'));
 await writeFile(`${shots}/${quick?'preview':capturesOnly?'capture-report':'report'}.json`,JSON.stringify({measurements,errors,failures,device:'Chrome headless / ANGLE SwiftShader; 1664x936; no headset FPS claim'},null,2)+'\n');
 console.log(JSON.stringify({measurements,errors,failures},null,2));
}finally{await browser.close();}
