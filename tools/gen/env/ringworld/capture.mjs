// Supplement the audit sheets with an actual eye-height probe, venue cards and in-song frames.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';
import { hudGlyphs } from '../../../voice/glyphs.ts';
import { picture } from '../env1-browser.mjs';
import { bakeProbe } from '../mirror/probe.mjs';

const requested=process.argv.find(arg=>arg.startsWith('--id='))?.slice(5);
const ids=requested?[requested]:['ringworld','geode'];
assert(ids.every(id=>id==='ringworld'||id==='geode'),'Unknown ENV-NEW-2 venue');
const base='http://127.0.0.1:5321';
const out='.local/review/env-new';
const complete=process.argv.includes('--full-song');
if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
await mkdir(out,{recursive:true});
const server=await createServer({configFile:false,plugins:[hudGlyphs()],appType:'mpa',
  resolve:{alias:{'@rig2d':resolve('packages/rig2d/src')}},logLevel:'error',
  server:{port:5321,strictPort:true,host:'127.0.0.1',hmr:false,watch:null}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required']});
  const errors=[];
  const page=await browser.newPage({viewport:{width:960,height:540}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
  async function load(id,query=''){
    await page.goto(base+'/play.html?env='+id+'&mood=day&fx=high'+query);
    await page.waitForFunction(()=>window.vrgym&&document.querySelector('input[name=song]'));
    await page.evaluate(()=>Promise.all([vrgym.environment().ready,vrgym.artReady,vrgym.ui().ready]));
  }
  const neutral=await sharp({create:{width:1,height:1,channels:4,background:'#000'}}).png().toBuffer();
  await page.route(/\/environments\/(ringworld|geode)\/thumb(-night)?\.webp/,route=>route.fulfill({contentType:'image/png',body:neutral}));
  await page.route('**/environments/*/probe.png',route=>route.fulfill({contentType:'image/png',body:neutral}));
  for(const id of ids){
    await load(id);await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
    const path='public/environments/'+id+'/';
    const faces=[];
    for(const [yaw,pitch] of [[0,0],[-90,0],[180,0],[90,0],[0,90],[0,-90]]){
      const frame=await picture(page,{width:256,height:256,yaw,pitch,fov:90,mode:'landscape'});
      faces.push(Buffer.from(frame.bytes,'base64'));
    }
    await bakeProbe(faces,path+'probe.png');
    for(const night of (id==='geode'?[false]:[false,true])){
      await page.evaluate(night=>{vrgym.scene.userData.mood=night?'night':'day';},night);
      const framing=id==='geode'?{pitch:10,yaw:-26}:{pitch:16,yaw:18};
      const frame=await picture(page,{width:960,height:540,mode:'landscape',...framing});
      await sharp(Buffer.from(frame.bytes,'base64')).resize(512,288).webp({quality:92}).toFile(path+(night?'thumb-night.webp':'thumb.webp'));
    }
    console.log(id,'baked probe and day/night venue cards');
  }
  await page.unroute('**/environments/*/probe.png');
  await page.unroute(/\/environments\/(ringworld|geode)\/thumb(-night)?\.webp/);
  await server.restart();await load(ids[0]);
  // Exercise the actual lobby board and decode path, including its night-card lookup.
  await page.evaluate(async ids=>{
    const {QuickChoices,lobbyHeight,lobbyWidth,lobbyBounds}=await import('/src/menu/quickChoices.ts');
    const {Board}=await import('/src/menu/boards.ts');
    const quick=new QuickChoices(),board=new Board(lobbyWidth,lobbyHeight,'venue-review',lobbyBounds);
    try{
      for(const id of ids){
        const choices={venue:id,mood:'night',coach:'random',housing:'core'};
        quick.prepareList('venue',id,()=>{});quick.prepareList('mood',id,()=>{});
        const paths=(id==='geode'?['thumb.webp']:['thumb.webp','thumb-night.webp']).map(name=>'environments/'+id+'/'+name);
        const deadline=performance.now()+8000;
        while(paths.some(path=>!quick.images.has(path))&&performance.now()<deadline)
          await new Promise(resolve=>setTimeout(resolve,30));
        for(const path of paths){
          const image=quick.images.get(path);
          if(image?.naturalWidth!==512||image?.naturalHeight!==288)throw Error('Venue card '+path);
        }
        quick.drawList(board,'venue',choices);
        const hit=board.areas.find(a=>a.id==='quickPick/venue/'+id);
        if(!hit||hit.y+hit.h>lobbyHeight)throw Error('Venue card outside the board: '+id);
      }
    }finally{board.dispose();quick.strip.dispose();quick.dispose();}
  },ids);
  console.log('PASS lobby card hit areas and decoded thumbnails',ids.join(', '));
  for(const id of ids){
    await load(id,'&autoplay=1');
    await page.locator('input[value="boogie-till-dawn"]').check();
    await page.getByLabel('보통',{exact:true}).check();await page.locator('#desktop').click();
    await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:60000});
    await page.evaluate(()=>{
      const audio=vrgym.audio(),original=audio.time.bind(audio);
      audio.time=(...args)=>Math.min(5.01,original(...args));
      window.resumeEnvReviewSong=()=>{audio.time=original;};
    });
    await page.waitForFunction(()=>vrgym.snapshot().songTime===5.01);
    assert(await page.evaluate(()=>{let count=0;vrgym.objects.root.traverseVisible(o=>{
      if(o.isInstancedMesh&&o.name.startsWith('orb-'))count+=o.count;
    });return count>0;}),'Expected live notes at capture time');
    const frame=await picture(page,{width:960,height:540,fov:64,time:5.01});
    assert.equal(await page.evaluate(()=>vrgym.environment().id),id);
    await sharp(Buffer.from(frame.bytes,'base64')).jpeg({quality:93}).toFile(out+'/'+id+'-play.jpg');
    console.log(id,'in flight',JSON.stringify(frame.stats));
    await page.evaluate(()=>window.resumeEnvReviewSong());
    await page.waitForFunction(()=>vrgym.snapshot().songTime>=9);
    const next=await picture(page,{width:960,height:540,fov:64,time:9});
    for(const {stats} of [frame,next])assert(stats.calls<=40&&stats.triangles<=70000&&stats.textureBytes<=32e6);
    if(complete){
      await page.waitForFunction(()=>vrgym.snapshot().phase==='results',null,{timeout:180000});
      const s=await page.evaluate(()=>vrgym.snapshot());
      assert.equal(s.result.accuracy,100);assert.equal(s.result.partial,false);
      assert(s.peakEnvironmentCalls<=40&&s.peakEnvironmentTriangles<=70000);
      console.log(id,'completed',s.result.accuracy,s.peakEnvironmentCalls,s.peakEnvironmentTriangles,'scene',s.peakCalls,s.peakTriangles);
    }
  }
  await page.evaluate(async ids=>{
    const app=vrgym;
    app.renderer.setAnimationLoop(null);
    for(const root of app.objects.gloves.roots)root.visible=false;
    async function render(id){app.selectEnvironment(id);await app.environment().ready;
      app.environment().update(12,0,app.camera);app.renderer.render(app.scene,app.camera);
      return JSON.stringify(app.renderer.info.memory);
    }
    const baseline=await render('classic');
    for(let cycle=0;cycle<2;cycle++)for(const id of ids){
      await render(id);
      if(await render('classic')!==baseline)throw Error('Resource turnover after '+id);
    }
    for(const id of ids){
      app.selectEnvironment(id);const pending=app.environment().ready;
      await render('classic');await pending;
      if(await render('classic')!==baseline)throw Error('Late load after '+id);
    }
  },ids);
  assert.deepEqual(errors,[]);
  console.log('PASS environment turnover, cancellation and browser diagnostics');
}finally{try{await browser?.close();}finally{await server.close();}}
