import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import sharp from 'sharp';

const base='http://127.0.0.1:5187';
const revision2=process.argv.includes('--blender2');
const revisionC=process.argv.includes('--blender2c');
const record=process.argv.includes('--record-blender1');
const recordB=process.argv.includes('--record-blender2');
const out=revision2||revisionC?'tools/shots/blender2':'tools/shots/blender1';
const baseline='.local/blender2/baseline';
const errors=[];
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
await mkdir(out,{recursive:true});

async function open(art,env='lake',fx='high',play=false,failure=false){
  const page=await browser.newPage({viewport:play?{width:600,height:400}:{width:1200,height:675}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if(m.type()==='error')errors.push(m.text()); });
  page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
  await page.routeWebSocket('ws://127.0.0.1:5187/**',ws=>ws.send('{"type":"connected"}'));
  if(failure)await page.route('**/models/**',route=>route.fulfill({status:200,contentType:'application/json',body:'{}'}));
  await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
    const response=await route.fetch(),source=await response.text();
    assert(source.includes('renderer.setAnimationLoop((ms) => {'));
    await route.fulfill({response,body:source.replace('renderer.setAnimationLoop((ms) => {','renderer.setAnimationLoop(window.__artFrame = (ms) => {')});
  });
  await page.goto(`${base}/play.html?housing=pad&art=${art}&env=${env}&fx=${fx}&ui=screen&${play?'autoplay=1':'demo=ui'}`,
    {waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>window.vrgym&&window.__artFrame);
  await page.evaluate(()=>{const a=window.vrgym;return Promise.all([a.artReady,a.environment().ready,a.ui().ready]);});
  if(!play)await page.addStyleTag({content:'html,body,main,#stage{width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;overflow:hidden!important}#controls,#stage header{display:none!important}'});
  return page;
}

async function capture(page,view){
  const measurement=await page.evaluate(async view=>{
    const a=window.vrgym,demo=a.demo(),camera=a.camera;
    const guard=view==='gloves',close=view.startsWith('pad'),deck=view==='deck',offset=view==='lake-offset';
    a.renderer.setAnimationLoop(null);
    a.renderer.setSize(1200,675,false);
    camera.aspect=16/9;
    camera.fov=close?51:deck?57:64;
    if(close){
      camera.position.set(.30,1.55,-.35);camera.lookAt(-.29,1.38,-1.68);
    }else if(deck){
      camera.position.set(4.5,8.1,8.1);camera.lookAt(0,0,1.5);
    }else{
      camera.position.set(0,1.6,0);camera.lookAt(0,guard?1.05:1.27,-4.9);
      if(offset)camera.position.x+=.4;
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    demo.seek(3.62);
    a.ui().root.visible=!deck;
    for(const [i,root] of a.objects.gloves.roots.entries()){
      a.scene.add(root);a.metrics.track(root,'objects');root.visible=guard;
      root.position.set(i===0?-.268:.264,i===0?1.32:1.35,i===0?-.63:-.59);
      root.rotation.set(0,i===0?-.1:.1,i===0?-.98:.98);
    }
    if(!window.__artHead){
      const begin=a.objects.targets.begin.bind(a.objects.targets);
      a.objects.targets.begin=(t,phase)=>begin(t,phase,0,1.6,0);
      window.__artHead=true;
    }
    demo.populate=()=>{
      if(guard){
        a.objects.gloves.align(0,camera.position.clone().set(.40,-.29,-1).normalize());
        a.objects.gloves.align(1,camera.position.clone().set(-.42,-.24,-1).normalize());
      }
      if(deck)return;
      const put=(i,h,dir,x,y,z)=>a.objects.targets.put(i,{k:'punch',t:29,b:58,hand:h,dir,row:'mid',col:0},
        x,y,z,(z+22)*1.7/21,0,0,21,false,1.75);
      put(0,'L','F',-.36,1.37,view==='pad-unready'?-1.734:-1.686);
      put(1,'R','UL',.59,1.52,-3.36);
      put(2,'L','UR',-.68,1.19,-6.4);
      put(3,'R','F',.72,1.60,-9.6);
      if(!close)a.objects.bodies.put(4,{k:'step',t:4.25,b:8,side:'L'},3.62);
    };
    await new Promise(resolve=>requestAnimationFrame(()=>{window.__artFrame(28130);requestAnimationFrame(resolve);}));
    const s=a.snapshot();
    const anchors=[[-4.95,0,-5.1],[-12.6,2,-29],[-126,50,-271]].map(p=>(camera.position.clone().set(...p).project(camera).x+1)*600);
    const visible=name=>!!a.scene.getObjectByName(name)?.visible;
    const housing=a.objects.root.getObjectByName('orb-housing');
    return {calls:s.calls,triangles:s.triangles,art:s.art,housing:s.housing,anchors,
      pad:!!housing.material.defines.PAD_HOUSING,ready:housing.geometry.getAttribute('orbMotion').getX(0)===1,
      deck:visible('baked-arena'),shore:visible('baked-lake-near'),isles:visible('baked-lake-isles'),
      gloves:a.objects.gloves.roots.filter(g=>g.getObjectByName('baked-boxing-glove')?.visible).length};
  },view);
  return {measurement,image:await page.locator('#stage canvas').screenshot()};
}

async function spread(view,legacy,modern){
  const panels=revision2?[[legacy,'이전'],[await readFile(`${baseline}/${view}.png`),'BLENDER-1'],[modern,'2b']]:[[legacy,'이전'],[modern,'새']];
  const page=await browser.newPage({viewport:{width:revision2?2400:1600,height:487}});
  await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#1b233c;color:#fff;font:600 17px system-ui}
    main{display:grid;grid-template-columns:repeat(${panels.length},1fr);gap:4px}figure{margin:0}img{display:block;width:100%}figcaption{padding:6px 16px}</style>
    <main>${panels.map(([img,caption])=>`<figure><img src="data:image/png;base64,${img.toString('base64')}"><figcaption>${caption}</figcaption></figure>`).join('')}</main>`);
  await page.locator('main').screenshot({path:`${out}/cmp-${view}.png`});
  await page.close();
}

async function compareGloveRevision(left,modern) {
  const panels=[
    [left,'이전'],[await readFile(`${baseline}/gloves.png`),'BLENDER-1'],
    [await readFile(`${baseline}/2b-gloves.png`),'2b'],[modern,'2c'],
  ];
  const page=await browser.newPage({viewport:{width:3200,height:485}});
  await page.setContent(`<style>body{margin:0;background:#1b233c;color:white;font:600 19px system-ui}
    main{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}figure{margin:0}img{display:block;width:100%}
    figcaption{padding:6px 16px}</style><main>${panels.map(([image,caption])=>
      `<figure><img src="data:image/png;base64,${image.toString('base64')}"><figcaption>${caption}</figcaption></figure>`).join('')}</main>`);
  await page.locator('main').screenshot({path:`${out}/c-cmp-gloves.png`});
  await page.close();
}

async function legacyDelta(current,original){
  const [a,b]=await Promise.all([current,original].map(image=>sharp(image).removeAlpha().raw().toBuffer()));
  let drift=0,changed=0;
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i+=3){
    const d=Math.max(...[0,1,2].map(j=>Math.abs(a[i+j]-b[i+j])));
    drift+=d;
    if(d>5)changed++;
  }
  return {mean:drift/(a.length/3),fraction:changed/(a.length/3)};
}

async function housingValue(page,image){
  await page.evaluate(async()=>{
    const a=window.vrgym,mesh=a.objects.root.getObjectByName('orb-housing');
    const previous=mesh.material,layer=mesh.layers.mask,cameraLayer=a.camera.layers.mask;
    const mask=previous.clone();
    mask.vertexShader='flat out int instance;\n'+mask.vertexShader.replace('void main() {','void main() { instance=gl_InstanceID;');
    mask.fragmentShader=`flat in int instance;varying float vSurface;
      void main(){
        if(instance>1)discard;
        bool body=vSurface<.5||(vSurface>2.5&&vSurface<4.5)||(vSurface>5.5&&vSurface<7.5);
        gl_FragColor=vec4(body&&instance==0?1.:0.,body&&instance==1?1.:0.,0.,1.);
      }`;
    mesh.material=mask;mesh.layers.set(15);a.camera.layers.set(15);
    await new Promise(r=>requestAnimationFrame(()=>{a.renderer.clear();a.renderer.render(a.scene,a.camera);requestAnimationFrame(r);}));
    mesh.material=previous;mesh.layers.mask=layer;a.camera.layers.mask=cameraLayer;mask.dispose();
  });
  const mask=await page.locator('#stage canvas').screenshot();
  return page.evaluate(async([image,mask])=>{
    async function decode(png){
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return ctx.getImageData(0,0,img.width,img.height);
    }
    const [shot,ids]=await Promise.all([decode(image),decode(mask)]);
    const totals=[0,0],counts=[0,0],stride=ids.width*4;
    for(let i=stride;i<ids.data.length-stride;i+=4){
      const hand=ids.data[i]===255?0:ids.data[i+1]===255?1:-1;
      if(hand<0||ids.data[i-4+hand]!==255||ids.data[i+4+hand]!==255||
         ids.data[i-stride+hand]!==255||ids.data[i+stride+hand]!==255)continue;
      totals[hand]+=Math.max(shot.data[i],shot.data[i+1],shot.data[i+2])/2.55;
      counts[hand]++;
    }
    return {value:totals.map((v,i)=>v/counts[i]),pixels:counts};
  },[image.toString('base64'),mask.toString('base64')]);
}

async function start(page){
  await page.waitForSelector('input[name=song]');
  await page.getByLabel('보통',{exact:true}).check();
  await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing',null,{timeout:45000});
}

async function sample(page){
  return page.evaluate(async()=>{
    const a=window.vrgym,audio=a.audio(),renderer=a.renderer;
    renderer.setAnimationLoop(null);
    const t0=a.engine().time,clock0=audio.ctx.currentTime;
    let time=t0;
    await audio.ctx.suspend();
    audio.time=()=>time;
    Object.defineProperty(audio.ctx,'currentTime',{get:()=>clock0+time-t0});
    for(const [i,g] of a.objects.gloves.roots.entries()){
      a.scene.add(g);a.metrics.track(g,'objects');g.visible=true;
      g.position.set(i===0?-.245:.245,1.32,-.56);g.rotation.set(-1.5,0,i===0?-.88:.88);
    }
    renderer.setScissor(0,0,1,1);renderer.setScissorTest(true);
    let calls=0,triangles=0,environmentCalls=0,environmentTriangles=0;
    const frames=Math.ceil((a.engine().chart.duration-t0)*36)+1;
    for(let i=1;i<=frames;i++){
      time=t0+i/36;
      window.__artFrame((clock0+time-t0)*1000);
      if(time>=a.engine().chart.duration)break;
      const stats=a.environment().stats;
      calls=Math.max(calls,renderer.info.render.calls);
      triangles=Math.max(triangles,renderer.info.render.triangles);
      environmentCalls=Math.max(environmentCalls,stats.calls);
      environmentTriangles=Math.max(environmentTriangles,stats.triangles);
      if(i%120===0)await new Promise(r=>setTimeout(r,0));
    }
    const s=a.snapshot();
    return {calls,triangles,environmentCalls,environmentTriangles,accuracy:s.result?.accuracy,counts:s.counts};
  });
}

async function vrSettings(){
  const page=await browser.newPage({viewport:{width:960,height:620}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.routeWebSocket('ws://127.0.0.1:5187/**',ws=>ws.send('{"type":"connected"}'));
  await page.goto(`${base}/play.html?emulate=quest&devui=0&art=new`);
  await page.waitForFunction(()=>window.vrgym&&window.quest);
  await page.evaluate(()=>window.vrgym.artReady);
  await page.locator('#vr').click();
  await page.waitForFunction(()=>window.vrgym.renderer.xr.isPresenting&&window.vrgym.snapshot().menuView==='select');
  async function choose(id){
    await page.waitForFunction(id=>window.vrgym.menu()?.center.areas.some(a=>a.id===id),id);
    await page.evaluate(id=>{
      const a=window.vrgym,menu=a.menu(),point=menu.center.areas.find(area=>area.id===id);
      const surface=menu.root.getObjectByName('menu:center-panel');
      const {width,height}=surface.geometry.parameters;
      const v=a.camera.position.clone().set((point.x+point.w*.5)/500-width/2,height/2-(point.y+point.h*.5)/500,0);
      const device=window.quest.controllers.right;
      device.position.set(.34,1.26,-.24);
      const direction=surface.localToWorld(v).sub(device.position).normalize();
      const q=a.camera.quaternion.clone().setFromUnitVectors(v.clone().set(0,0,-1),direction);
      device.quaternion.set(q.x,q.y,q.z,q.w);
    },id);
    await page.waitForTimeout(160);
    await page.evaluate(()=>window.quest.controllers.right.updateButtonValue('trigger',1));
    await page.waitForTimeout(180);
    await page.evaluate(()=>window.quest.controllers.right.updateButtonValue('trigger',0));
  }
  await choose('settings');
  await page.waitForFunction(()=>window.vrgym.snapshot().menuView==='settings');
  await choose('setting/art/1');
  await page.waitForFunction(()=>window.vrgym.snapshot().art==='legacy');
  const legacy=await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')).art);
  await choose('setting/art/1');
  await page.waitForFunction(()=>window.vrgym.snapshot().art==='new');
  const modern=await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')).art);
  assert.deepEqual([legacy,modern],['legacy','new']);
  await writeFile(`${out}/vr-settings.json`,JSON.stringify({legacy,new:modern,errors},null,2));
}

try{
  if(recordB){
    const modern=await open('new');
    const shot=await capture(modern,'gloves');
    assert.equal(shot.measurement.gloves,2);
    await mkdir(baseline,{recursive:true});
    await writeFile(`${baseline}/2b-gloves.png`,shot.image);
  }else if(record){
    await mkdir(baseline,{recursive:true});
    const modern=await open('new'),legacy=await open('legacy');
    for(const view of ['gloves','pad-unready','pad-ready','deck','lake-front','lake-offset']){
      const [oldShot,newShot]=await Promise.all([capture(legacy,view),capture(modern,view)]);
      await writeFile(`${baseline}/${view}.png`,newShot.image);
      await writeFile(`${baseline}/legacy-${view}.png`,oldShot.image);
    }
  }else if(process.argv.includes('--vr-settings')){
    await vrSettings();
  }else if(process.argv.includes('--budget')){
    const runs=[];
    for(const env of revisionC?['lake']:['lake','coast','isles'])
      for(const fx of revisionC?['high']:['high','mid','low'])
      for(const mode of revisionC?['new']:['legacy','new']){
      const page=await open(mode,env,fx,true);
      await start(page);
      const measured=await sample(page);
      assert.equal(measured.accuracy,100);
      runs.push({env,fx,mode,...measured});
      console.log(env,fx,mode,measured.calls,measured.triangles);
      await page.close();
      await writeFile(`${out}/${revisionC?'c-':''}budget.json`,JSON.stringify({sampleHz:36,glovesVisible:true,runs,errors},null,2));
    }
    const high=runs.find(r=>r.env==='lake'&&r.fx==='high'&&r.mode==='new');
    assert(high.calls<=70&&high.triangles<=80000);
    if(revision2||revisionC) {
      for(const r of runs.filter(r=>r.mode==='new'))assert(r.calls<=70&&r.triangles<=80000);
    }else{
      for(const r of runs.filter(r=>r.mode==='new'&&r.fx==='low')){
        const legacy=runs.find(o=>o.mode==='legacy'&&o.fx==='low'&&o.env===r.env);
        assert(r.calls<=legacy.calls&&r.triangles<=legacy.triangles);
      }
    }
  }else if(process.argv.includes('--autoplay')){
    const page=await open('new','lake','high',true);
    await start(page);
    console.log('Autoplay started');
    await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:180000});
    const result=await page.evaluate(()=>window.vrgym.snapshot());
    assert.equal(result.result.accuracy,100);assert.equal(result.counts.MISS,0);
    await writeFile(`${out}/${revisionC?'c-':''}autoplay.json`,JSON.stringify({result,errors},null,2));
  }else if(revisionC){
    const legacy=await open('legacy'),modern=await open('new');
    const [a,b]=await Promise.all([capture(legacy,'gloves'),capture(modern,'gloves')]);
    assert.equal(a.measurement.gloves,0);
    assert.equal(b.measurement.gloves,2);
    assert(b.measurement.calls<=70&&b.measurement.triangles<=80000);
    await compareGloveRevision(a.image,b.image);
    await writeFile(`${out}/c-capture.json`,JSON.stringify({legacy:a.measurement,current:b.measurement,errors},null,2));
  }else{
    const legacy=await open('legacy'),modern=await open('new'),shots={},legacyDeltas={};
    let housing;
    for(const view of ['gloves','pad-unready','pad-ready','deck','lake-front','lake-offset']){
      const [oldShot,newShot]=await Promise.all([capture(legacy,view),capture(modern,view)]);
      if(revision2){
        legacyDeltas[view]=await legacyDelta(oldShot.image,await readFile(`${baseline}/legacy-${view}.png`));
        assert(legacyDeltas[view].mean<.001 && legacyDeltas[view].fraction<.0001,`Legacy ${view} changed`);
      }
      if(!revision2||view!=='deck')await spread(view,oldShot.image,newShot.image);
      shots[view]={legacy:oldShot.measurement,new:newShot.measurement};
      if(view==='pad-ready'){
        const [oldValue,newValue]=await Promise.all([housingValue(legacy,oldShot.image),housingValue(modern,newShot.image)]);
        housing={legacy:oldValue,new:newValue};
        assert(oldValue.pixels.every(n=>n>1000)&&newValue.pixels.every(n=>n>1000));
        if(!revision2)assert(newValue.value.every((v,i)=>v>=oldValue.value[i]));
      }
    }
    const front=shots['lake-front'],offset=shots['lake-offset'];
    assert(front.new.deck&&front.new.shore&&front.new.isles&&front.new.pad);
    if(revision2){
      assert(!shots['pad-unready'].new.ready);
      assert(shots['pad-ready'].new.ready);
    }
    assert.equal(shots.gloves.new.gloves,2);
    const parallax=offset.new.anchors.map((x,i)=>Math.abs(x-front.new.anchors[i]));
    assert(parallax[0]>parallax[1]&&parallax[1]>parallax[2]);
    await modern.evaluate(()=>window.vrgym.selectArt('legacy'));
    const [original,switched]=await Promise.all([capture(legacy,'lake-front'),capture(modern,'lake-front')]);
    const legacyToggle=await legacyDelta(original.image,switched.image);
    if(revision2)assert(legacyToggle.mean<.001&&legacyToggle.fraction<.0001,'Switching to legacy changed the procedural frame');
    else assert(original.image.equals(switched.image),'Switching to legacy changed the procedural frame');
    assert.equal(await modern.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')).art),'legacy');
    const fallback=await open('new','lake','high',false,true);
    const {measurement}=await capture(fallback,'lake-front');
    assert(!measurement.deck&&!measurement.pad&&!measurement.shore&&!measurement.isles);
    await writeFile(`${out}/capture.json`,JSON.stringify({shots,housing,parallaxPixels:parallax,
      legacyPixelMatch:original.image.equals(switched.image),legacyToggle,legacyDeltas,fallback:measurement,errors},null,2));
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
