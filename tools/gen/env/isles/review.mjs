import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1664,height:936}}),errors=[];
await page.route('**/@vite/client',route=>route.fulfill({contentType:'application/javascript',body:'export function createHotContext(){return {accept(){},acceptExports(){},dispose(){},invalidate(){},on(){},off(){},send(){},prune(){},data:{}}} export function updateStyle(){} export function removeStyle(){}'}));
// Test-only instrumentation of the viewer response; no shared source changes.
await page.route('**/src/lab/envViewer.ts*',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text())+'\nwindow.__islesQA={renderer,scene,camera,get:()=>environment};\n'});
});
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
try {
  const shots=process.argv.includes('--all')?[['front',0,0,12],['left45',-45,0,12],['right45',45,0,12],['left90',-90,0,12],['right90',90,0,12],['rear',180,0,12],['up30',0,30,12],['down20',0,-20,12],['motion-a',-28,-6,2],['motion-b',-28,-6,9]]:[['front',0,0,12]];
  const info=[];
  for(const [name,yaw,pitch,t] of shots){
    await page.goto(`http://127.0.0.1:5184/env-viewer.html?env=isles&yaw=${yaw}&pitch=${pitch}&t=${t}&fov=64&stage=1`);
    await page.evaluate(()=>window.__envViewer.ready());
    await page.locator('header').evaluate(el=>el.style.display='none');
    await page.waitForTimeout(350);
    await page.screenshot({path:`tools/shots/env-isles/${name}.png`});
    info.push({name,...await page.evaluate(()=>window.__envViewer.info()),environment:await page.evaluate(()=>({...window.__islesQA.get().stats}))});
  }
  if(process.argv.includes('--all')){
    for(const [name,x] of [['parallax-left',-.45],['parallax-right',.45]]){
      await page.evaluate(x=>window.__islesQA.camera.position.x=x,x);await page.waitForTimeout(150);
      await page.screenshot({path:`tools/shots/env-isles/${name}.png`});
    }
  }
  if(process.argv.includes('--debug')){
    console.log(await page.evaluate(()=>{
      const q=window.__islesQA,root=q.get().root;let out=[];
      root.traverse(o=>{if(o.isMesh)out.push({name:o.name,type:o.type,pos:o.position.toArray(),visible:o.visible,count:o.count,geo:o.geometry.type});});
      return {objects:out,memory:q.renderer.info.memory,stats:q.get().stats};
    }));
    await page.evaluate(()=>{window.__islesQA.get().root.getObjectByName('layered-cloud-ocean').visible=false;});
    await page.waitForTimeout(200);await page.screenshot({path:'tools/shots/env-isles/debug-no-sea.png'});
  }
  await writeFile('tools/shots/env-isles/review.json',JSON.stringify({info,errors},null,2));
  console.log(JSON.stringify({info,errors},null,2));
  if(errors.length)throw new Error(errors.join('\n'));
  for(const view of info){if(view.environment.calls>40||view.environment.triangles>70000)throw new Error(`Over budget: ${view.name}`);}
} finally {await browser.close();}
