import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';

const port=Number(process.env.ENVIRONMENT_CHECK_PORT??5205);
export const base='http://127.0.0.1:'+port;
export async function inspection(run){
  if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
  const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port,strictPort:true,hmr:false,watch:null}});
  let browser;
  try{
    await server.listen();
    browser=await chromium.launch({headless:true,channel:'chrome',args:['--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,1100));}});
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    await run(page);
    if(errors.length)throw Error(errors.join('\n'));
  }finally{try{await browser?.close();}finally{await server.close();}}
}
export async function openGame(page,query){
  await page.goto(base+'/play.html?'+query,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.vrgym&&document.querySelector('input[name=song]'));
  await page.evaluate(()=>Promise.all([vrgym.environment().ready,vrgym.artReady,vrgym.ui().ready]));
}
// Render to the default framebuffer and read immediately. The game normally submits 0,3,4.
export async function picture(page,{yaw=0,pitch=0,fov=66,width=1440,height=810,mode='play',time=24}={}){
  return page.evaluate(({yaw,pitch,fov,width,height,mode,time})=>{
    const a=vrgym,e=a.environment(),c=a.camera,r=a.renderer;
    const previous=c.layers.mask;c.position.set(0,1.60,0);
    c.rotation.order='YXZ';c.rotation.set(pitch*Math.PI/180,yaw*Math.PI/180,0);
    c.aspect=width/height;c.fov=fov;c.updateProjectionMatrix();r.setPixelRatio(1);r.setSize(width,height,false);
    e.update(time,.32,c);a.objects.stage.update(time,.32);
    r.info.reset();r.clear();
    let hidden=[];
    if(mode==='landscape'){
      const deck=a.scene.getObjectByName('graphite-deck');
      const keep=new Set([e.root,deck]);
      for(const leaf of [e.root,deck])for(let o=leaf;o;o=o.parent)keep.add(o);
      const isolate=o=>{for(const child of o.children){if(child===e.root||child===deck)continue;
        if(keep.has(child))isolate(child);else if(child.visible){child.visible=false;hidden.push(child);}}};
      isolate(a.scene);
    }
    for(const layer of mode==='landscape'?[0,4]:[0,3,4]){c.layers.set(layer);r.render(a.scene,c);}
    const bytes=r.domElement.toDataURL('image/png').split(',')[1];
    c.layers.mask=previous;for(const child of hidden)child.visible=true;
    return {bytes,stats:{...e.stats},calls:r.info.render.calls,triangles:r.info.render.triangles};
  },{yaw,pitch,fov,width,height,mode,time});
}
