import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const xr=process.argv.includes('--xr'), sampled=process.argv.includes('--sample'),easy=process.argv.includes('--easy');
const song=process.argv.find(v=>v.startsWith('--song='))?.slice(7)??'boogie-till-dawn';
const arena=process.argv.includes('--arena');
const out='tools/shots/mood1',prefix=process.argv.includes('--mood2')?'b-':'',errors=[];
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:960,height:600}});
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
await page.routeWebSocket('ws://127.0.0.1:5189/**',ws=>ws.send('{"type":"connected"}'));
await page.addInitScript(()=>localStorage.setItem('vrgym.profile',JSON.stringify({profileVersion:2,height:170,reach:.68,gloveLeft:[0,-1,0],gloveRight:[0,-1,0]})));
if(sampled)await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
  const r=await route.fetch(),s=await r.text(),token='renderer.setAnimationLoop((ms) => {';
  assert(s.includes(token));await route.fulfill({response:r,body:s.replace(token,'renderer.setAnimationLoop(window.runFrame = (ms) => {')});
});
async function press(name,hold=150){
  await page.evaluate(n=>quest.controllers.right.updateButtonValue(n,1),name);
  await page.waitForTimeout(hold);
  await page.evaluate(n=>quest.controllers.right.updateButtonValue(n,0),name);
  await page.waitForTimeout(180);
}
async function tap(board,id){
  await page.waitForFunction(([name,id])=>vrgym.menu().age>.35&&vrgym.menu()[name].areas.some(a=>a.id===id),[board,id]);
  await page.evaluate(([name,id])=>{
    const b=vrgym.menu()[name],s=b.surface,area=b.areas.find(v=>v.id===id),hand=quest.controllers.right;
    const point=vrgym.camera.position.clone().set((area.x+area.w*.5-s.w*.5)/500,(s.h*.5-area.y-area.h*.5)/500,0);
    s.mesh.localToWorld(point);
    hand.position.set(.45,1.10,-.38);
    const q=vrgym.camera.quaternion.clone().setFromUnitVectors(vrgym.camera.position.clone().set(0,0,-1),point.sub(hand.position).normalize());
    hand.quaternion.set(q.x,q.y,q.z,q.w);
  },[board,id]);
  await page.waitForTimeout(180);await press('trigger');
}
try{
  await page.goto('http://127.0.0.1:5189/play.html?env=lake&fx=high&autoplay=1'+(arena?'&ui=arena':'')+(xr?'&emulate=quest&devui=0':''));
  await page.waitForSelector('input[name=song]');await page.locator('input[value="'+song+'"]').check();
  await page.getByLabel(easy?'쉬움':'보통',{exact:true}).check();
  await page.evaluate(()=>Promise.all([vrgym.environment().ready,vrgym.artReady,vrgym.ui().ready]));
  if(xr)await page.evaluate(()=>quest.position.set(0,1.63,0));
  else await page.evaluate(()=>{
    const a=vrgym;
    for(const [i,g] of a.objects.gloves.roots.entries()){
      a.scene.add(g);a.metrics.track(g,'objects');g.visible=true;g.position.set(i?.19:-.19,1.43,-.36);g.rotation.set(1.95,i?-.15:.15,i?.42:-.42);
    }
  });
  await page.locator(xr?'#vr':'#desktop').click();
  if(xr){
    await page.waitForFunction(()=>vrgym.snapshot().phase==='ready');
    await page.waitForTimeout(1150);await page.evaluate(()=>vrgym.trigger());
  }
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing');
  if(xr){
    const sections=await page.evaluate(()=>['squat','weave','step','guard'].map(kind=>{
      const note=vrgym.engine().chart.notes.find(n=>n.k===kind);
      return {kind,time:note.t-1.34};
    }).sort((a,b)=>a.time-b.time));
    async function sample(){
      return page.evaluate(()=>{
        const a=vrgym,root=a.objects.root,meshes={};
        for(const key of ['orb-housing','orb-face-light','duck-bars','blade-weave','blade-step','blade-guard']){
          const mesh=root.getObjectByName(key);if(!mesh?.count)continue;
          const instances=[];
          for(let i=0;i<mesh.count;i++){
            const m=mesh.matrix.clone();mesh.getMatrixAt(i,m);m.premultiply(mesh.matrixWorld);
            const position=a.camera.position.clone().setFromMatrixPosition(m);
            const axis=a.camera.position.clone().set(0,0,1).transformDirection(m);
            const flow=mesh.geometry.getAttribute('guidePath');
            instances.push({position:position.toArray(),axis:axis.toArray(),flow:flow?Array.from(flow.array.slice(i*4,i*4+3)):null});
          }
          meshes[key]=instances;
        }
        return {eye:a.engine().eye,head:{...a.engine().head},origin:a.snapshot().origin,eyes:a.renderer.xr.getCamera().cameras.length,meshes};
      });
    }
    const checks=[];
    for(const section of sections){
      await page.evaluate(t=>{
        quest.position.set(0,1.63,0);quest.quaternion.set(0,0,0,1);vrgym.audio().time=()=>t;
      },section.time);
      await page.waitForFunction(t=>vrgym.snapshot().songTime===t&&Math.abs(vrgym.engine().head.x)<.001,section.time);
      const reference=await sample(),moves=[];
      assert(reference.eyes===2&&reference.meshes[section.kind==='squat'?'duck-bars':'blade-'+section.kind]?.length);
      for(const [x,dy] of [[-.30,0],[.30,0],[0,-.25],[.30,-.25]]){
        await page.evaluate(([x,dy])=>{
          quest.position.set(x,1.63+dy,0);
          const q=vrgym.camera.quaternion.clone().setFromEuler(vrgym.camera.rotation.clone().set(dy*.9,x*1.6,0));
          quest.quaternion.set(q.x,q.y,q.z,q.w);
        },[x,dy]);
        await page.waitForFunction(([x,dy])=>Math.abs(vrgym.engine().head.x-x)<.001&&Math.abs(vrgym.engine().head.y-1.63-dy)<.001,[x,dy]);
        const next=await sample(),max={position:0,axis:0,flow:0};
        for(const [key,values] of Object.entries(reference.meshes)){
          assert.equal(values.length,next.meshes[key].length);
          values.forEach((v,i)=>{for(const field of Object.keys(max))if(v[field])max[field]=Math.max(max[field],Math.hypot(...v[field].map((n,j)=>n-next.meshes[key][i][field][j])));});
        }
        moves.push({head:next.head,...max});assert(Object.values(max).every(n=>n===0));
      }
      checks.push({...section,reference,moves});
    }
    assert(checks.some(c=>c.reference.meshes['orb-housing']?.length));
    await page.evaluate(()=>quest.controllers.right.updateButtonValue('thumbstick',1));await page.waitForTimeout(850);
    await page.evaluate(()=>quest.controllers.right.updateButtonValue('thumbstick',0));
    await page.waitForFunction(()=>Math.abs(vrgym.snapshot().origin[0]-.30)<.001);
    const aligned=await sample();
    await page.evaluate(()=>quest.quaternion.set(0,0,0,1));await press('b-button',870);
    await tap('pause','setting/mood/1');
    const state=()=>page.evaluate(()=>({active:vrgym.snapshot().mood,saved:JSON.parse(localStorage.getItem('vrgym.profile')).mood,url:new URL(location.href).searchParams.get('mood')}));
    const fromPause=await state();assert.deepEqual(fromPause,{active:'day',saved:'day',url:'day'});
    await tap('pause','toSelect');await tap('center','settings');await tap('center','settingPage/other');
    await tap('center','setting/mood/1');
    const fromSettings=await state();assert.deepEqual(fromSettings,{active:'night',saved:'night',url:'night'});
    await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
    const result={checks,mood:{fromPause,fromSettings},alignment:{eye:aligned.eye,origin:aligned.origin},errors};
    await writeFile(out+'/world-lock.json',JSON.stringify(result,null,2));console.log(checks.map(c=>[c.kind,c.moves]),result.alignment);
  }else{
    const overlaps=sampled?await page.evaluate(async()=>{
      const a=vrgym,e=a.engine(),audio=a.audio(),r=a.renderer;
      r.setAnimationLoop(null);const start=e.time,base=audio.ctx.currentTime;
      await audio.ctx.suspend();let t=start;audio.time=()=>t;Object.defineProperty(audio.ctx,'currentTime',{get:()=>base+t-start});
      // Select crowded windows from the chart, independent of render measurements.
      const probes=[],ranked=e.chart.notes.map(note=>{
        const time=note.t+.066;
        return {time,weight:e.chart.notes.reduce((total,n)=>total+(n.t>=time-.45&&n.t<time+2.5?(n.k==='punch'?1.1:2.1):0),0)};
      }).sort((a,b)=>b.weight-a.weight);
      for(const v of ranked)if(probes.length<10&&probes.every(p=>Math.abs(p-v.time)>3))probes.push(v.time);
      probes.sort((a,b)=>a-b);const counts=[];
      const {overdraw}=await import('/tools/pbr-overdraw.mjs');
      r.setScissor(0,0,1,1);r.setScissorTest(true);
      for(let tick=Math.floor(start*72)+1;t<e.chart.duration;tick++){
        t=tick/72;window.runFrame((base+t-start)*1000);
        if(probes.length&&t>=probes[0]){
          probes.shift();r.setScissorTest(false);
          counts.push({time:t,...overdraw(a)});r.setScissorTest(true);
        }
        if(tick%180===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      return counts;
    }):[];
    await page.waitForFunction(()=>vrgym.snapshot().phase==='results' ,null,{timeout:300000});
    const result=await page.evaluate(()=>{
      const a=vrgym,s=a.snapshot(),e=a.engine();
      return {expected:e.chart.notes.reduce((n,v)=>n+(v.k==='guard'?v.count:1),0),duration:e.chart.duration,counts:s.counts,accuracy:s.result.accuracy,
        calls:s.peakCalls,triangles:s.peakTriangles,deflects:s.deflects,hands:a.objects.gloves.roots.filter(g=>g.visible).length};
    });
    await writeFile(out+'/'+prefix+(sampled?'budget-':'autoplay-')+song+(easy?'-easy':'')+(arena?'-arena':'')+'.json',JSON.stringify({result,overlaps,errors},null,2));console.log(result);
    assert.equal(result.counts.PERFECT,result.expected);assert.equal(result.hands,2);assert(overlaps.every(v=>v.p99<=5));assert(result.calls<=70&&result.triangles<=80000);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}

