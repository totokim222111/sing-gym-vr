import {chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const url='http://127.0.0.1:5176/play.html?emulate=quest&devui=0&testDuration=24';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5176','--strictPort'],{stdio:'pipe',windowsHide:true});
let browser,output='';server.stdout.on('data',d=>output+=d);server.stderr.on('data',d=>output+=d);const errors=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  for(let i=0;i<100;i++){try{if((await fetch(url)).ok)break;}catch{}if(server.exitCode!==null)throw Error(output);await sleep(100);}
  browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});const page=await browser.newPage({viewport:{width:1000,height:800}});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(url);await page.waitForSelector('input[name=song]');await page.getByLabel('보통',{exact:true}).check();
  await page.evaluate(()=>{window.quest.stereoEnabled=true;window.quest.position.set(.27,1.6,.14);});await page.getByRole('button',{name:'VR 시작',exact:true}).click();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='height',null,{timeout:15000});
  const press=async(button='trigger')=>{await page.evaluate(b=>window.quest.controllers.right.updateButtonValue(b,1),button);await sleep(140);await page.evaluate(b=>window.quest.controllers.right.updateButtonValue(b,0),button);await sleep(180);};
  await press();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='reach');await page.evaluate(()=>{window.quest.controllers.left.position.set(.02,1.4,-.52);window.quest.controllers.right.position.set(.52,1.4,-.52);});await sleep(400);await press();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='ready');
  const beforeStick=await page.evaluate(()=>window.vrgym.snapshot());
  const stick=async(x,y)=>{await page.evaluate(([x,y])=>window.quest.controllers.right.updateAxes('thumbstick',x,y),[x,y]);await sleep(150);await page.evaluate(()=>window.quest.controllers.right.updateAxes('thumbstick',0,0));await sleep(260);};
  await stick(1,0);await stick(0,-1);const afterStick=await page.evaluate(()=>window.vrgym.snapshot());assert.equal(afterStick.offsetMs,beforeStick.offsetMs+10);assert.equal(afterStick.approach,1.8);
  const profile=await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));assert.equal(profile.approachNormal,1.8);assert.equal(profile.offsetMs,10);assert(profile.reach>.4&&profile.reach<1);
  // Restore zero offset for physical pose timing checks.
  await stick(-1,0);await press();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing');
  const anchors=await page.evaluate(()=>{const api=window.vrgym,c=api.scene.getObjectByName('player-circle');return {origin:api.snapshot().origin,circle:c.getWorldPosition(c.position.clone()).toArray(),head:api.renderer.xr.getCamera().position.toArray(),root:api.camera.position.toArray()};});console.log('ANCHORS',JSON.stringify(anchors));assert(Math.abs(anchors.circle[0]-.27)<.001);assert(Math.abs(anchors.circle[2]-.14)<.001);
  // Prepare the other hand in advance. Starting a hook from the calibration
  // pose only ~100ms before contact pollutes the required four-frame velocity.
  await page.evaluate(()=>{const api=window.vrgym,e=api.engine(),source=window.quest.controllers.left,s=api.snapshot();let grip;for(let i=0;i<2;i++)if(api.renderer.xr.getController(i).userData.source?.handedness==='left')grip=api.renderer.xr.getControllerGrip(i);const f=grip.position.clone().set(0,0,-.06);grip.localToWorld(f);source.position.set(e.x(2)+s.origin[0]-1.2-(f.x-source.position.x),e.y(2)-(f.y-source.position.y),-(e.reach+.2)+s.origin[1]-(f.z-source.position.z));});
  const punch=async(wrongHand=false)=>page.evaluate(async wrongHand=>{
    const api=window.vrgym,e=api.engine(),s=api.snapshot(),n=s.next[0],index=e.chart.notes.indexOf(n); // snapshot notes retain original objects in this realm.
    const hand=wrongHand?(n.hand==='L'?'right':'left'):(n.hand==='L'?'left':'right'),source=window.quest.controllers[hand];let grip;
    for(let i=0;i<2;i++)if(api.renderer.xr.getController(i).userData.source?.handedness===hand)grip=api.renderer.xr.getControllerGrip(i);
    const fist=grip.position.clone().set(0,0,-.06);grip.localToWorld(fist);const off=[fist.x-source.position.x,fist.y-source.position.y,fist.z-source.position.z];
    const directions={F:[0,0,-1],U:[0,1,0],D:[0,-1,0],L:[-1,0,0],R:[1,0,0],UL:[-.707,.707,0],UR:[.707,.707,0],DL:[-.707,-.707,0],DR:[.707,-.707,0]},d=directions[n.dir];
    const i=index<0?e.chart.notes.findIndex(x=>x.t===n.t):index,x=e.x(i)+s.origin[0],y=e.y(i),z=-(e.reach+.2)+s.origin[1];
    // IWER applies these external controller updates on the next XR frame.
    // Lead one slow software-rendered frame; collision still uses actual grips.
    const samples=[];return await new Promise(resolve=>{function frame(){const current=api.snapshot(),t=current.songTime,travel=Math.max(-1.2,Math.min(.55,(t-n.t+.06)*5.5));source.position.set(x+d[0]*travel-off[0],y+d[1]*travel-off[1],z+d[2]*travel-off[2]);if(Math.abs(t-n.t)<.12)samples.push({time:t,z:e.z(i),fists:current.fists});if(t>n.t+(wrongHand?.22:.08)){source.position.set(s.origin[0]+(hand==='left'?-.6:.6),.8,s.origin[1]);resolve({dir:n.dir,note:n,state:api.snapshot(),samples});return;}requestAnimationFrame(frame);}frame();});
  },wrongHand);
  const wrong=await punch(true);assert(wrong.state.deflects>=1,'wrong hand deflects');assert.equal(wrong.state.score,0);assert.equal(wrong.state.counts.MISS,1);
  const straight=await punch();assert(straight.state.score>0,'real straight overlap breaks orb');
  const hook=await punch();assert(hook.state.score>straight.state.score,'real XY hook breaks orb');assert.equal(hook.dir,'R');
  const diagonal=await punch();assert(diagonal.state.score>hook.state.score,'real diagonal breaks orb');assert.equal(diagonal.dir,'DR');
  const camera=await page.evaluate(()=>({head:window.vrgym.renderer.xr.getCamera().position.toArray(),root:window.vrgym.camera.position.toArray()}));assert.deepEqual(camera.head,anchors.head,'head pose remains stable throughout impacts');assert.deepEqual(camera.root,anchors.root);
  await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:30000});const result=await page.evaluate(()=>window.vrgym.snapshot());await stick(1,0);const resultAdjusted=await page.evaluate(()=>window.vrgym.snapshot());assert.equal(resultAdjusted.offsetMs,10);await press();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing');await page.evaluate(()=>window.vrgym.renderer.xr.getSession().end());await page.waitForFunction(()=>window.vrgym.snapshot().phase==='select');
  assert.equal(errors.length,0,errors.join('\n'));await mkdir('tools/shots/m1b',{recursive:true});await writeFile('tools/shots/m1b/xr-report.json',JSON.stringify({profile,anchors,wrong,straight,hook,diagonal,camera,result,resultAdjusted,errors,environment:'IWER Quest 2 stereo / Chrome SwiftShader; actual grip trajectories, no keyboard/autoplay; not hardware'},null,2)+'\n');console.log('PASS XR',JSON.stringify({profile,anchors,wrong:wrong.state.counts,straight:straight.state.counts,hook:hook.state.counts,diagonal:diagonal.state.counts,peakCalls:result.peakCalls,peakTriangles:result.peakTriangles,errors}));
}finally{await browser?.close();server.kill();}
