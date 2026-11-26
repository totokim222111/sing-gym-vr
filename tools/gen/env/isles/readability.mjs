import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1664,height:936}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.route('**/@vite/client',r=>r.fulfill({contentType:'application/javascript',body:'export function createHotContext(){return {accept(){},acceptExports(){},dispose(){},invalidate(){},on(){},off(){},send(){},prune(){},data:{}}}'}));
await page.route('**/src/lab/envViewer.ts*',async route=>{const r=await route.fetch();await route.fulfill({response:r,body:(await r.text())+'\nwindow.__islesQA={renderer,scene,camera,get:()=>environment};'});});
try{
  await page.goto('http://127.0.0.1:5184/env-viewer.html?env=isles&t=12&stage=1&fov=64');await page.evaluate(()=>window.__envViewer.ready());
  await page.locator('header').evaluate(el=>el.style.display='none');
  await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js'),q=window.__islesQA;
    // Viewer-only color probes, not game/skin changes. White chevrons and small
    // highlight spots check the quiet corridor behind representative orb colors.
    for(const [x,y,z,r,c] of [[-.3,1.35,-5,.16,'#3fd6b0'],[.22,1.65,-8,.23,'#ff7a59'],[-.17,2.1,-12,.29,'#ffd66b']]){
      const mesh=new T.Mesh(new T.SphereGeometry(r,24,16),new T.MeshToonMaterial({color:c}));mesh.position.set(x,y,z);q.scene.add(mesh);
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute([-.32,-.08,0,0,.17,0,-.08,.17,0,0,.17,0,.32,-.08,0,.08,-.08,0],3));
      const mark=new T.Mesh(geo,new T.MeshBasicMaterial({color:'#ffffff',side:T.DoubleSide}));mark.scale.setScalar(r*1.45);mark.position.set(x,y,z+r*.97);q.scene.add(mark);
      const glint=new T.Mesh(new T.CircleGeometry(r*.18,12),new T.MeshBasicMaterial({color:'#ffffff'}));glint.position.set(x-r*.36,y+r*.45,z+r*.83);q.scene.add(glint);
    }
  });
  await page.waitForTimeout(300);await page.screenshot({path:'tools/shots/env-isles/readability.png'});
  await writeFile('tools/shots/env-isles/readability.json',JSON.stringify({errors,scope:'Temporary color/white-mark probes in env-viewer only; actual game is outside this task.'},null,2));
  if(errors.length)throw Error(errors.join('\n'));console.log('PASS color/white-mark probes');
}finally{await browser.close();}
