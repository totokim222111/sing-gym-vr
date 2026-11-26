// Supplement the audit sheets with an actual eye-height probe, venue cards and in-song frames.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';
import { hudGlyphs } from '../../../voice/glyphs.ts';
import { picture } from '../env1-browser.mjs';
import { bakeProbe } from './probe.mjs';

const {values:args}=parseArgs({options:{ids:{type:'string'},out:{type:'string'},port:{type:'string'},
  'full-song':{type:'boolean'},'bake-only':{type:'boolean'},'checks-only':{type:'boolean'}}});
const ids=args.ids?.split(',')??['mirror','inverted','clockwork'];
const framing={
  mirror:{pitch:5,yaw:5},inverted:{pitch:17,yaw:-8},clockwork:{pitch:6,yaw:-7},
  ringworld:{pitch:16,yaw:18},geode:{pitch:10,yaw:-26},
};
assert(ids.length&&ids.every(id=>Object.hasOwn(framing,id)),'Unknown venue');
assert(!(args['bake-only']&&args['checks-only']),'Choose bake or checks');
const port=Number(args.port??5321);
const base='http://127.0.0.1:'+port;
const out=args.out??'.local/review/env-new';
const complete=args['full-song'];
const moods=id=>id==='geode'?[false]:[false,true];
if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
await mkdir(out,{recursive:true});
const server=await createServer({configFile:false,plugins:[hudGlyphs()],appType:'mpa',
  resolve:{alias:{'@rig2d':resolve('packages/rig2d/src')}},logLevel:'error',
  server:{port,strictPort:true,host:'127.0.0.1',hmr:false,watch:null}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required']});
  const errors=[];
  async function openPage(){
    const page=await browser.newPage({viewport:{width:960,height:540}});
    page.setDefaultTimeout(60000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('response',response=>{if(response.status()>=400)errors.push(response.status()+' '+response.url());});
    return page;
  }
  let page=await openPage();
  async function load(id,query=''){
    const url=base+'/play.html?env='+id+'&mood=day&fx=high'+query;
    try{await page.goto(url,{waitUntil:'domcontentloaded'});}
    catch(error){
      if(!/net::ERR_(ABORTED|CONNECTION_RESET)/.test(error.message))throw error;
      await page.goto(url,{waitUntil:'domcontentloaded'});
    }
    await page.waitForFunction(()=>window.vrgym&&document.querySelector('input[name=song]'));
    await page.evaluate(()=>Promise.all([
      ['environment',vrgym.environment().ready],['art',vrgym.artReady],['UI',vrgym.ui().ready],
    ].map(async ([name,ready])=>{
      try{await ready;}catch(error){throw Error(name+' '+(error?.target?.currentSrc??error?.message??String(error)));}
    })));
  }
  if(!args['checks-only']){
    const probeRequests=/\/environments\/(mirror|inverted|clockwork|ringworld|geode)\/probe(-night)?\.png$/;
    const neutral=await sharp({create:{width:1,height:1,channels:4,background:{r:159,g:177,b:192,alpha:8/255}}}).png().toBuffer();
    await page.route(probeRequests,route=>route.fulfill({contentType:'image/png',body:neutral}));
    for(const id of ids){
      await load(id);await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
      for(const night of moods(id)){
        const faces=[];
        await page.evaluate(night=>{vrgym.scene.userData.mood=night?'night':'day';},night);
        for(const [yaw,pitch] of [[0,0],[-90,0],[180,0],[90,0],[0,90],[0,-90]]){
          const frame=await picture(page,{width:256,height:256,yaw,pitch,fov:90,mode:'landscape'});
          faces.push(Buffer.from(frame.bytes,'base64'));
        }
        await bakeProbe(faces,'public/environments/'+id+(night?'/probe-night.png':'/probe.png'));
      }
    }
    await page.close();
    await server.restart();
    page=await openPage();
    for(const id of ids){
      await load(id);await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
      for(const night of moods(id)){
        await page.evaluate(night=>{vrgym.scene.userData.mood=night?'night':'day';},night);
        const frame=await picture(page,{width:960,height:540,mode:'landscape',...framing[id]});
        const path='public/environments/'+id+(night?'/thumb-night.webp':'/thumb.webp');
        await sharp(Buffer.from(frame.bytes,'base64')).resize(512,288).webp({quality:92}).toFile(path);
      }
      console.log(id,'baked reflection probes and venue cards');
    }
  }
  assert.deepEqual(errors,[]);
  if(!args['bake-only']){
    if(args['checks-only'])await load(ids[0]);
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
          const layout=quick.listLayout('venue',choices);
          quick.drawList(board,'venue',choices,quick.listStart('venue',choices,layout));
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
  }
}finally{try{await browser?.close();}finally{await server.close();}}
