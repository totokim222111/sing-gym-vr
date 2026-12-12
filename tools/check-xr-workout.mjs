// Stereo integration test. IWER calls and the supplied timing profile check
// lifecycle / draw submission only, not the frame rate of a physical Quest.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from '@playwright/test';
import {createServer} from 'vite';
import {withCaptureLock} from './gen/env/zenith/capture-lock.mjs';
import {checkHands,installInputTrack} from './xr-input.mjs';

if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload missing');
const port=5476;
const manual=process.argv.includes('--hands');
async function workout(browser,mode,venue){
  const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
  const errors=[];
  try{
    await context.addInitScript(({mode,venue})=>{
      localStorage.setItem('vrgym.flow.opening','1');localStorage.setItem('vrgym.flow.setup','1');
      localStorage.setItem('vrgym.flow.voiceDay',new Date().toLocaleDateString('en-CA'));
      localStorage.setItem('vrgym.profile',JSON.stringify({
        height:175,reach:.68,mode,coach:'chatjip',environment:venue,fx:'high',partnerEnabled:true,
      }));
    },{mode,venue});
    const p=await context.newPage();
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,250));}});
    if(manual)await installInputTrack(p);
    await p.goto(`http://127.0.0.1:${port}/?emulate=quest&devui=0${manual?'':'&autoplay'}&xrperf=1&env=${venue}&mood=day&fx=high&testDuration=16`,{waitUntil:'commit'});
    const ready=predicate=>p.waitForFunction(predicate,null,{timeout:55000,polling:80});
    const enter=p.locator('#launch');
    await enter.waitFor({state:'visible',timeout:55000});
    await p.evaluate(manual=>{
      const r=vrgym.renderer;
      quest.stereoEnabled=true;quest.position.set(0,1.64,0);
      quest.controllers.left.position.set(-.48,1.21,-.34);
      quest.controllers.right.position.set(.48,1.21,-.34);
      if(manual)for(const c of Object.values(quest.controllers))c.quaternion.set(0,0,0,1);
      const check=window.stereoTest={eyes:[0,0],requests:[],states:[],maximum:[0,0],horizontal:[],calls:0,hidden:[]};
      // Ask for a supported rate using an artificial initial 60 Hz runtime.
      // Preserve IWER's normal rAF scheduler and the game's own timing code.
      const request=navigator.xr.requestSession.bind(navigator.xr);
      navigator.xr.requestSession=async(...args)=>{
        const session=await request(...args);let current=60;
        Object.defineProperties(session,{
          frameRate:{configurable:true,get:()=>current},
          supportedFrameRates:{configurable:true,value:new Float32Array([60,72,90])},
          updateTargetFrameRate:{configurable:true,value:async hz=>{check.requests.push(hz);current=hz;}},
        });
        return session;
      };
      const render=r.renderBufferDirect;
      r.renderBufferDirect=function(camera,scene,geometry,material,node,group){
        if(document.body.dataset.flow==='songIntro'&&node.name?.startsWith('impact-')&&node.count>0&&
          !check.hidden.includes(node.name))check.hidden.push(node.name);
        if(document.body.dataset.flow==='playing'&&node.name==='Chatjip'){
          const eye=r.xr.getCamera().cameras.indexOf(camera);
          if(eye===0||eye===1){
            // The midpoint can be inside a narrow eye projection while the
            // moving hair is clipped. Sample actual morphed and skinned vertices.
            if(!manual&&check.eyes[eye]%60===0){
              const v=vrgym.camera.position.clone();
              for(let i=0;i<geometry.attributes.position.count;i++){
                node.getVertexPosition(i,v).applyMatrix4(node.matrixWorld).project(camera);
                check.maximum[eye]=Math.max(check.maximum[eye],Math.abs(v.x),Math.abs(v.y));
              }
            }
            check.eyes[eye]++;
            const p=vrgym.camera.position.clone().set(0,.49,0).applyMatrix4(node.matrixWorld).project(camera);
            check.horizontal[eye]=p.x;
            check.maximum[eye]=Math.max(check.maximum[eye],Math.abs(p.x),Math.abs(p.y));
          }
          check.calls++;
        }
        return render.call(this,camera,scene,geometry,material,node,group);
      };
      new MutationObserver(()=>check.states.push(document.body.dataset.flow))
        .observe(document.body,{attributes:true,attributeFilter:['data-flow']});
    },manual);
    await enter.click();
    await ready(()=>vrgym.snapshot().flow==='lobby'&&vrgym.menu()?.view==='select'&&vrgym.menu()?.isUnfolded);
    await p.evaluate(()=>vrgym.menu().activate('start'));
    await ready(()=>vrgym.snapshot().flow==='playing');
    if(manual)await checkHands(p);
    else await ready(()=>vrgym.snapshot().songTime>=9.5);
    const report=await p.evaluate(()=>{
      const s=vrgym.snapshot();
      return {mode:s.objects,venue:s.environment,time:s.songTime,score:s.score,eyeCount:vrgym.renderer.xr.getCamera().cameras.length,
        cadence:vrgym.flowMetrics().xr,...window.stereoTest};
    });
    console.log(JSON.stringify(report));
    assert.equal(report.eyeCount,2);assert.equal(report.venue,venue);
    assert.equal(report.mode,mode==='sword'?'swords':'orbs');
    if(mode==='boxing')for(const layer of ['impact-shards','impact-core','impact-rings','impact-sparks']){
      assert(report.hidden.includes(layer),'Missing pre-render of '+layer);
    }
    assert.deepEqual(report.requests,[72]);assert.equal(report.cadence.nominalHz,72);
    assert(report.score>0);assert(report.cadence.intervals>60);
    assert(report.eyes.every(n=>n>40),'Partner must draw in each eye');
    assert.equal(report.eyes[0],report.eyes[1]);
    assert(report.horizontal.every(x=>x>0&&x<1),'Partner centred in right half');
    assert(report.maximum.every(x=>x<1));
    await p.evaluate(()=>vrgym.renderer.xr.getSession().end());
    await ready(()=>vrgym.snapshot().flow==='landing'&&document.querySelector('.xr-report')?.textContent);
    const reset=await p.evaluate(()=>({fx:vrgym.flowMetrics().xr.detail,
      message:document.querySelector('.xr-report').textContent,
      saved:JSON.parse(localStorage.getItem('vrgym.profile')).fx}));
    console.log('after session',mode,reset);
    assert.match(reset.message,/fps/);assert.equal(reset.fx,'high');assert.equal(reset.saved,'high');
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}

await withCaptureLock(process.cwd(),async()=>{
  const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port,strictPort:true,hmr:false,watch:null}});
  try{
    await server.listen();
    const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--autoplay-policy=no-user-gesture-required']});
    try{
      if(!manual)await workout(browser,'boxing','lake');
      await workout(browser,'sword','eclipse');
    }finally{await browser.close();}
  }finally{await server.close();}
});
