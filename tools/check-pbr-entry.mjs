import {chromium} from '@playwright/test';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11']});
try{
  const page=await browser.newPage({viewport:{width:1152,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.routeWebSocket('ws://127.0.0.1:5189/**',s=>s.send('{"type":"connected"}'));
  await page.route('**/probes/lake.png',async route=>{
    await new Promise(resolve=>setTimeout(resolve,2200));await route.continue();
  });
  await page.addInitScript(()=>{
    window.entryFrames=[];window.entrySizes=[];
    const c=document.createElement('canvas');c.width=24;c.height=16;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    window.checkPresented=(canvas,ready)=>{
      if(window.entryFrames.length>=240)return;
      ctx.drawImage(canvas,0,0,24,16);const pixels=ctx.getImageData(0,0,24,16).data;
      let whites=0,alpha=0;for(let i=0;i<pixels.length;i+=4){
        if(Math.min(pixels[i],pixels[i+1],pixels[i+2])>250)whites++;
        alpha+=pixels[i+3];
      }
      window.entryFrames.push({t:performance.now(),ready,white:whites/384,alpha:alpha/(384*255)});
    };
  });
  await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
    const res=await route.fetch(),s=await res.text();
    for(const token of ['layeredRenderer.render();','renderer.setAnimationLoop((ms) => {','renderer.setSize(w, h, false)'])assert(s.includes(token));
    await route.fulfill({response:res,body:s.replace('layeredRenderer.render();','layeredRenderer.render(); window.checkPresented(renderer.domElement,!!environment.root.userData.probe);')
      .replace('renderer.setAnimationLoop((ms) => {','renderer.setAnimationLoop(window.entryFrame = (ms) => {')
      .replace('renderer.setSize(w, h, false)','(window.entrySizes.push({w,h,t:performance.now()}),renderer.setSize(w,h,false))')});
  });
  await page.goto('http://127.0.0.1:5189/play.html?env=lake&art=new&fx=high');
  await page.waitForFunction(()=>window.entryFrames.some(f=>f.ready));
  await page.evaluate(()=>Promise.all([vrgym.environment().ready,vrgym.artReady,vrgym.ui().ready]));
  const entry=await page.evaluate(()=>window.entryFrames.slice());
  assert(entry.some(f=>!f.ready));assert(entry.every(f=>f.white<.99&&f.alpha>.99));
  // Reproduce the old order deterministically: layout edit, frozen draw, deferred ResizeObserver, screenshot.
  const synchronous=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
    vrgym.renderer.setAnimationLoop(null);
    const style=document.createElement('style');style.textContent='html,body,main,#stage{width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;overflow:hidden!important}#controls,#stage header{display:none!important}';document.head.append(style);
    window.drawTime=performance.now();
    window.entryFrame(17420);resolve(vrgym.renderer.domElement.toDataURL().split(',')[1]);
  })));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const deferred=await page.locator('#stage canvas').screenshot();
  const restored=await page.evaluate(()=>{window.entryFrame(17420);return vrgym.renderer.domElement.toDataURL().split(',')[1];});
  const inspect=async img=>{const p=await sharp(img).flatten({background:'#fff'}).removeAlpha().raw().toBuffer();let n=0;for(let i=0;i<p.length;i+=3)if(Math.min(p[i],p[i+1],p[i+2])>250)n++;return n/(p.length/3);};
  const [atDraw,afterResize,redraw]=await Promise.all([Buffer.from(synchronous,'base64'),deferred,Buffer.from(restored,'base64')].map(inspect));
  const result={delayMs:2200,beforeProbe:entry.filter(f=>!f.ready).length,afterProbe:entry.filter(f=>f.ready).length,peakWhiteFraction:Math.max(...entry.map(f=>f.white)),atDraw,afterResize,redraw,drawTime:await page.evaluate(()=>drawTime),resizes:await page.evaluate(()=>entrySizes),errors};
  console.log(result);await writeFile('tools/shots/pbr1/b-entry.json',JSON.stringify(result,null,2));assert.deepEqual(errors,[]);assert(atDraw<.9&&afterResize>.99&&redraw<.9);
}finally{await browser.close();}
