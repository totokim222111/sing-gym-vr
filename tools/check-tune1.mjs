import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const out='tools/shots/tune1',url='http://localhost:5181/play.html?env=lake&ui=screen';
await mkdir(`${out}/sfx`,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:[
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
]});
const errors=[];
async function page(width=1800,height=1125){
  const p=await browser.newPage({viewport:{width,height}});
  p.on('pageerror',e=>errors.push(e.stack));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
  await p.addInitScript(()=>{window.WebSocket=class{static OPEN=1;addEventListener(){}removeEventListener(){}send(){}close(){}};});
  return p;
}
const frames=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const write=(name,value)=>writeFile(`${out}/${name}.json`,JSON.stringify(value,null,2)+'\n');
const enabled=flag=>process.argv.length===2||process.argv.includes(flag);

async function perform(scale){
  const p=await page(1152,768);
  await p.goto(`${url}&orbScale=${scale}`);await p.waitForSelector('input[name=song]');
  await p.evaluate(()=>{window.vrgym.events.on('state',s=>window.__liveCalories=s.calories);});
  await p.getByLabel('보통',{exact:true}).check();await p.getByLabel('자동 플레이',{exact:true}).check();
  await p.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await p.waitForFunction(()=>window.vrgym.snapshot().phase==='playing',null,{timeout:45000});
  console.log('START lake normal',scale);
  await p.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:210000});
  const r=await p.evaluate(()=>({snapshot:window.vrgym.snapshot(),live:window.__liveCalories,scale:window.vrgym.engine().orbScale}));
  assert.equal(r.scale,scale);assert.equal(r.snapshot.counts.PERFECT,250);assert.equal(r.snapshot.result.accuracy,100);
  assert.equal(r.snapshot.counts.MISS,0);assert(Math.abs(r.live-r.snapshot.result.calories)<=r.snapshot.result.calories*.01);
  assert(r.snapshot.layerMetrics.peak.objects.calls<=40);assert(r.snapshot.layerMetrics.peak.objects.triangles<=40000);
  await p.close();console.log('COMPLETE',scale,r.snapshot.counts,r.snapshot.layerMetrics.peak.objects,r.live);
  return r;
}

async function captures(){
  const p=await page();await p.goto(`${url}&demo=ui&fx=high`);
  await p.waitForSelector('input[name=song]');await p.evaluate(()=>Promise.all([window.vrgym.ui().ready,window.vrgym.environment().ready]));
  await p.evaluate(async()=>{
    const a=window.vrgym,{GameEngine}=await import('/src/game/engine.ts'),{readChart}=await import('/src/game/chart.ts');
    const specs=[['L','high','D',0],['R','low','UL',0],['L','mid','UR',-1],['R','high','DL',1],['L','mid','R',-1],['R','low','U',0],['L','high','DR',-1]];
    const notes=specs.map(([hand,row,dir,col],i)=>({t:2+i*.26,b:4+i*.52,k:'punch',hand,row,dir,col})),
      chart=readChart({format:2,duration:10,bpm:120,difficulty:{id:'normal'},notes});
    const profile={height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0,orbScale:1};
    const engine=new GameEngine(chart,profile,new a.events.constructor(),1.7);
    window.__fixture={engine,profile,notes,original:a.demo().populate};
    a.demo().seek(1.96);engine.time=1.96;
    a.demo().populate=()=>{for(let i=0;i<notes.length;i++)if(engine.progress(i)>=0)a.objects.targets.put(i,notes[i],engine.x(i),engine.y(i),engine.z(i),1.7*engine.progress(i),engine.dx(i),engine.dy(i),engine.dz());};
    a.objects.stage.spawn(1.90,notes[6]);
  });
  const sizes=[];
  for(const [index,scale] of [1,1.75,2].entries()){
    await p.locator('#orbScale').selectOption(String(scale));
    const result=await p.evaluate(scale=>{const {profile,engine,notes}=window.__fixture;profile.orbScale=scale;const coords=notes.map((n,i)=>({hand:n.hand,row:n.row,dir:n.dir,x:engine.x(i),y:engine.y(i),z:engine.z(i)}));return {scale,radius:engine.radius,coords,saved:JSON.parse(localStorage.getItem('vrgym.profile')).orbScale,query:new URLSearchParams(location.search).get('orbScale')};},scale);
    assert.equal(result.saved,scale);assert.equal(result.query,String(scale));
    let gap=Infinity;for(let i=0;i<result.coords.length;i++)for(let j=0;j<i;j++){const a=result.coords[i],b=result.coords[j];gap=Math.min(gap,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)-.38*scale);}
    assert(gap>=.06);sizes.push({...result,minEdgeGap:gap});await frames(p);
    await p.locator('#stage').screenshot({path:`${out}/0${index+1}-orb-${scale}.png`});
  }
  await p.evaluate(()=>{const a=window.vrgym;a.camera.fov=58;a.camera.updateProjectionMatrix();a.demo().seek(1.83);window.__fixture.engine.time=1.83;});
  await frames(p);await p.locator('#stage').screenshot({path:`${out}/04-height-directions.png`});
  const stress=[];
  for(const housing of ['gem','plate']){
    const s=await p.evaluate(async housing=>{
      const a=window.vrgym;a.selectHousing(housing);a.camera.fov=72;a.camera.updateProjectionMatrix();a.demo().seek(36.96);a.demo().stress();
      const {engine,notes,original}=window.__fixture;engine.time=1.98;
      a.demo().stress(false);a.demo().populate=()=>{original();for(let i=0;i<notes.length;i++)a.objects.targets.put(i,notes[i],engine.x(i),engine.y(i),engine.z(i),1.7*engine.progress(i),engine.dx(i),engine.dy(i),engine.dz());};
      a.events.emit('energy',{level:4,previous:3,time:36.76});
      for(let i=0;i<8;i++)a.events.emit('hit',{index:i,noteKind:'punch',x:(i%3-1)*.36,y:1.43,z:-1.5,vx:0,vy:0,vz:-5,hand:i%2?'L':'R',grade:'PERFECT',points:400,score:60000+i*400,power:1,speed:7,streak:20,time:36.90});
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return a.snapshot();
    },housing);
    stress.push({housing,objects:s.layerMetrics.current.objects,calls:s.calls,triangles:s.triangles});
    if(housing==='plate')await p.locator('#stage').screenshot({path:`${out}/06-high-fx-stress.png`});
  }
  await p.evaluate(()=>{
    const a=window.vrgym,notes=window.__fixture.notes;
    a.selectHousing('plate');a.demo().seek(.4);
    a.demo().populate=()=>{for(let i=0;i<2;i++)a.objects.targets.put(i,{...notes[i],dir:'F'},(i?1:-1)*3.6,1.55,-21.43,.12);};
  });
  await frames(p);await p.locator('#stage').screenshot({path:`${out}/07-side-portals.png`});
  await write('captures',{sizes,stress});console.log('CAPTURES',stress);
  for(const s of stress){assert(s.objects.calls<=40);assert(s.objects.triangles<=40000);}
  await p.close();
}

async function readyPage(width,height,environment){
  const p=await page(width,height);await p.addInitScript(()=>localStorage.setItem('vrgym.profile',JSON.stringify({height:170,reach:.68,maxSpeed:4.5})));
  const address=new URL(`${url}&fx=high&emulate=quest&devui=0`);address.searchParams.set('env',environment);
  await p.goto(address.href);
  await p.waitForSelector('input[name=song]');
  await p.evaluate(()=>{
    const device=window.quest;
    device.quaternion.set(Math.sin(-.29/2),0,0,Math.cos(.29/2));
    device.controllers.left.position.set(-.31,1.21,-.31);
    device.controllers.right.position.set(.31,1.21,-.31);
  });
  await p.getByRole('button',{name:'VR 시작',exact:true}).click();
  await p.waitForFunction(()=>window.vrgym.snapshot().phase==='ready',null,{timeout:60000});
  await p.waitForTimeout(350);
  return p;
}

async function xr(){
  const shot=await readyPage(1800,1125,'lake');
  await shot.locator('#stage').screenshot({path:`${out}/05-vr-ready.png`});await shot.close();
  const p=await readyPage(800,600,'classic');
  const ready=await p.evaluate(()=>{
    const orb=window.vrgym.scene.getObjectByName('orb-housing');
    return {text:document.getElementById('status').textContent,orbs:orb.count,color:Array.from(orb.instanceColor.array.slice(0,3))};
  });
  assert(ready.text.includes('앞 구슬을 스트레이트로 6번 치세요'));assert.equal(ready.orbs,1);
  const yellow=[255,214,107].map(channel=>((channel/255+.055)/1.055)**2.4);
  assert(ready.color.every((channel,i)=>Math.abs(channel-yellow[i])<1e-5));
  // Primary button and thumbstick identifiers come from the Quest 2 input profile.
  const button=pressed=>p.evaluate(pressed=>window.quest.controllers.right.updateButtonValue('a-button',pressed?1:0),pressed);
  const stick=x=>p.evaluate(x=>window.quest.controllers.right.updateAxes('thumbstick',x,0),x);
  await button(true);await p.waitForTimeout(130);await button(false);await p.waitForFunction(()=>document.getElementById('status').textContent.includes('기물 크기:'));
  await stick(1);await p.waitForFunction(()=>JSON.parse(localStorage.getItem('vrgym.profile')).orbScale===2);await stick(0);
  await button(true);await p.waitForTimeout(130);await button(false);await p.waitForFunction(()=>document.getElementById('status').textContent.includes('타격음:'));
  await stick(1);await p.waitForFunction(()=>JSON.parse(localStorage.getItem('vrgym.profile')).hitSfx==='B');await stick(0);
  const settings=await p.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));
  await p.evaluate(()=>{
    const a=window.vrgym,trace=[];window.__practiceTrace=trace;
    a.objects.gloves.sample=(function(original){return function(...args){if(args[4]>.8)trace.push(['motion',...args]);return original.apply(this,args);};})(a.objects.gloves.sample);
    a.objects.targets.hit=(function(original){return function(...args){trace.push(['hit',...args]);return original.apply(this,args);};})(a.objects.targets.hit);
  });
  for(let i=0;i<12;i++){
    const hand=i%2?'right':'left';
    await p.evaluate(async hand=>{
      const api=window.vrgym,controller=window.quest.controllers[hand],x=hand==='left'?-.14:.14;
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      controller.position.set(x,1.12,-.20);await wait(300);
      await new Promise(resolve=>{
        let start;
        const off=api.events.on('frame',({time})=>{
          start??=time;
          const p=Math.min(1,(time-start)/.185);
          controller.position.set(x,1.12,-.20-.75*p);
          if(p===1){off();resolve();}
        });
      });
      await wait(360);controller.position.z=-.20;
    },hand);
    const count=Math.floor(i/2)+1,side=i%2?'R':'L';
    await p.waitForFunction(({side,count})=>{
      const text=document.getElementById('status').textContent;return text.includes(`${side} ${count}/6`)||text.includes('맞췄어요');
    },{side,count},{timeout:4000}).catch(async error=>{
      const trace=await p.evaluate(()=>({status:document.getElementById('status').textContent,trace:window.__practiceTrace.slice(-40),orb:Array.from(window.vrgym.scene.getObjectByName('orb-housing').instanceMatrix.array.slice(12,15))}));
      throw new Error(`Practice ${side} ${count}/6 did not register: ${JSON.stringify(trace)}`,{cause:error});
    });
  }
  const fitted=await p.evaluate(()=>({profile:JSON.parse(localStorage.getItem('vrgym.profile')),score:window.vrgym.engine().stats.score}));
  assert.equal(fitted.score,0);
  for(const key of ['gloveLeft','gloveRight'])assert(Math.abs(Math.hypot(...fitted.profile[key])-1)<1e-6);
  await p.waitForFunction(()=>window.vrgym.scene.getObjectByName('orb-housing').count===1);
  const respawnedColor=await p.evaluate(()=>Array.from(window.vrgym.scene.getObjectByName('orb-housing').instanceColor.array.slice(0,3)));
  assert.deepEqual(respawnedColor,ready.color);
  await button(true);await p.waitForTimeout(1000);await button(false);
  await p.waitForFunction(()=>document.getElementById('status').textContent.includes('L 0/6 · R 0/6'));
  const reset=await p.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));
  assert(!reset.gloveLeft&&!reset.gloveRight);
  await write('xr',{ready,settings,fitted,reset});await p.close();console.log('PASS XR ready, A/X, right stick, both hands fitted, hold to refit');
}

async function sounds(){
  const p=await page(900,680);await p.goto('http://localhost:5181/index.html',{waitUntil:'domcontentloaded',timeout:60000});
  const samples=await p.evaluate(async()=>{
    const {bakeHitSounds,HIT_SFX,HIT_GRADES}=await import('/src/objects/orbs/hitSynthesis.ts');
    const buffers=await bakeHitSounds(),names=[...HIT_SFX.flatMap(variant=>HIT_GRADES.map(grade=>`${variant}-${grade.toLowerCase()}`)),'deflect','guard','body','miss'];
    return buffers.map((buffer,i)=>{
      const bytes=new Uint8Array(buffer.length*2+44),view=new DataView(bytes.buffer);
      for(const [offset,fourcc] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let j=0;j<4;j++)bytes[offset+j]=fourcc.charCodeAt(j);
      view.setUint32(4,bytes.length-8,true);view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
      view.setUint32(24,buffer.sampleRate,true);view.setUint32(28,buffer.sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);view.setUint32(40,buffer.length*2,true);
      const samples=buffer.getChannelData(0);for(let j=0;j<samples.length;j++)view.setInt16(44+j*2,Math.round(samples[j]*32767),true);
      return {name:names[i],wav:bytes.toBase64()};
    });
  });
  for(const {name,wav} of samples)await writeFile(`${out}/sfx/${name}.wav`,Buffer.from(wav,'base64'));
  await p.close();console.log('EXPORTED',samples.length,'WAVs');
}

try{
  if(enabled('--play'))await write('autoplay',await Promise.all([perform(1.75),perform(2)]));
  if(enabled('--captures'))await captures();
  if(enabled('--xr'))await xr();
  if(enabled('--sfx'))await sounds();
  assert.equal(errors.length,0,errors.join('\n'));
}finally{await browser.close();}
