import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { recordCanvasText } from './check-vrui-audit.mjs';

const base=process.env.VRUI_BASE??'http://localhost:5237';
const out='.local/shots/glove-1';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required',
]});
const context=await browser.newContext({viewport:{width:1440,height:800}});
const page=await context.newPage(),errors=[];
page.on('pageerror',error=>errors.push(error.stack));
await page.addInitScript(recordCanvasText);
await page.addInitScript(()=>{
  window.WebSocket=class{static OPEN=1;addEventListener(){}removeEventListener(){}send(){}close(){}};
  localStorage.setItem('vrgym.flow.opening','1');
  localStorage.setItem('vrgym.flow.setup','1');
  if(!localStorage.getItem('vrgym.profile'))localStorage.setItem('vrgym.profile',JSON.stringify({
    height:175,reach:.68,environment:'classic',voiceEnabled:false,gloveAngles:[0,0,0],
  }));
});
const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:35_000});
const frame=()=>page.evaluate(async()=>{for(let n=0;n<3;n++)await new Promise(requestAnimationFrame);});
const press=async(hand,button)=>{
  for(const value of [1,0]){
    await page.evaluate(({hand,button,value})=>quest.controllers[hand].updateButtonValue(button,value),{hand,button,value});
    await frame();
  }
};
const stick=(hand,x)=>page.evaluate(({hand,x})=>quest.controllers[hand].updateAxes('thumbstick',x,0),{hand,x});
const nudge=async(hand,x)=>{await stick(hand,x);await frame();await stick(hand,0);await frame();};
const guideVisible=()=>vrgym.scene.getObjectByName('glove-calibration-panel').visible;
const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));
const length=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
const near=(a,b,limit=1e-5)=>assert.ok(length(a,b)<limit,`${a} != ${b}`);

async function enter(direct){
  await page.goto(base+'/play.html?env=classic&fx=low&emulate=quest&devui=0'+(direct?'&direct=1':''));
  await page.waitForSelector('input[name=song]');
  await page.evaluate(()=>{
    vrgym.renderer.xr.setFramebufferScaleFactor(.55);
    quest.stereoEnabled=true;quest.fovy=94*Math.PI/180;
    quest.position.set(0,1.64,0);
    for(const [hand,x] of [['left',-.23],['right',.23]]){
      quest.controllers[hand].position.set(x,1.38,-.55);
      quest.controllers[hand].quaternion.set(0,0,0,1);
    }
  });
  await page.getByRole('button',{name:'VR 시작',exact:true}).click();
  if(direct)await wait(guideVisible);
  else await wait(()=>vrgym.menu()?.view==='select'&&vrgym.menu().isUnfolded);
  await wait(()=>vrgym.renderer.xr.getCamera().cameras.length===2);
  await frame();
}

async function pose(){
  return page.evaluate(async()=>{
    const {Vector3}=await import('/node_modules/three/build/three.module.js');
    const api=vrgym,read=api.snapshot();
    return api.objects.gloves.roots.map((root,hand)=>{
      const grip=root.parent,marker=grip.getObjectByName('glove-hit-point');
      const slot=[0,1].find(i=>api.renderer.xr.getControllerGrip(i)===grip);
      const ray=api.renderer.xr.getController(slot);
      const rayForward=new Vector3(0,0,-1).transformDirection(ray.matrixWorld);
      const fit=root.children[0],front=new Vector3(0,0,-1).transformDirection(fit.matrixWorld);
      return {profiles:ray.userData.source.profiles,position:root.position.toArray(),rotation:root.quaternion.toArray(),
        rayAlignment:front.dot(rayForward),visual:fit.localToWorld(new Vector3(0,0,-.05)).toArray(),
        marker:marker.getWorldPosition(new Vector3()).toArray(),localHit:marker.position.toArray(),hit:read.fists[hand].position};
    });
  });
}

async function audit(){
  const eyes=await page.evaluate(async()=>{
    const [T,{projectText},{boardGlass}]=await Promise.all([
      import('/node_modules/three/build/three.module.js'),import('/tools/check-vrui-audit.mjs'),import('/src/ui/menuGlass.ts'),
    ]);
    return vrgym.renderer.xr.getCamera().cameras.map(camera=>projectText(T,camera,[vrgym.scene],undefined,boardGlass));
  });
  for(const eye of eyes){
    assert.ok(eye.targets.some(target=>target.text==='글러브 맞추기'));
    assert.ok(eye.targets.some(target=>target.text==='각도 비틀림(Z)'));
    assert.deepEqual(eye.overlaps,[]);
  }
  return eyes.map(eye=>eye.targets.length);
}

async function capture(){
  const images=await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const {scene,renderer,objects}=vrgym;
    const old=renderer.getRenderTarget(),xr=renderer.xr.enabled,visible=scene.children.map(child=>child.visible);
    const oldColor=renderer.getClearColor(new T.Color()),oldAlpha=renderer.getClearAlpha();
    const eyes=renderer.xr.getCamera().cameras;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const shot=(camera,width,height)=>{
      const target=new T.WebGLRenderTarget(width,height,{colorSpace:T.SRGBColorSpace});
      renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,camera);
      const pixels=new Uint8Array(width*height*4);
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
      canvas.width=width;canvas.height=height;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels),width,height),0,0);
      target.dispose();
      return canvas.toDataURL('image/png').split(',')[1];
    };
    renderer.xr.enabled=false;
    try{
      const panelEye=eyes[0].clone();panelEye.layers.enable(0);panelEye.layers.enable(4);
      const panel=shot(panelEye,1440,1440);
      renderer.setClearColor('#122636',1);
      const poses=[];
      for(const direction of ['front','side','top']){
        for(const [hand,root] of objects.gloves.roots.entries()){
          for(const child of scene.children)child.visible=child===root.parent;
          const center=root.parent.getWorldPosition(new T.Vector3());
          const camera=new T.OrthographicCamera(-.116,.116,.104,-.104,.01,2);
          camera.layers.enable(4);
          const offset=direction==='front'?[0,0,-.45]:direction==='side'?[hand===0?-.45:.45,0,0]:[0,.45,0];
          if(direction==='top')camera.up.set(0,0,-1);
          camera.position.copy(center).add(new T.Vector3(...offset));camera.lookAt(center);
          poses.push(shot(camera,408,366));
        }
      }
      return {panel,poses};
    }finally{
      scene.children.forEach((child,i)=>child.visible=visible[i]);
      renderer.setClearColor(oldColor,oldAlpha);
      renderer.setRenderTarget(old);renderer.xr.enabled=xr;
    }
  });
  const panel=await sharp(Buffer.from(images.panel,'base64')).flip().png().toBuffer();
  await writeFile(out+'/calibration.png',panel);
  const poses=await Promise.all(images.poses.map(input=>sharp(Buffer.from(input,'base64')).flip().resize(238,213).png().toBuffer()));
  const labels=['왼손 정면','오른손 정면','왼손 측면','오른손 측면','왼손 위','오른손 위','글러브 맞추기'];
  const captions=await page.evaluate(labels=>labels.map(label=>{
    const canvas=document.createElement('canvas');canvas.width=238;canvas.height=30;
    const c=canvas.getContext('2d');c.font='600 16px system-ui';c.fillStyle='#e9f2f3';c.textBaseline='middle';c.fillText(label,12,15);
    return canvas.toDataURL('image/png').split(',')[1];
  }),labels);
  const montage=poses.flatMap((input,i)=>{
    const left=14+i%2*246,top=14+Math.floor(i/2)*250;
    return [{input:Buffer.from(captions[i],'base64'),left,top},{input,left,top:top+30}];
  });
  const panelCrop=await sharp(panel).extract({left:175,top:500,width:1140,height:790}).resize(510).toBuffer();
  montage.push({input:Buffer.from(captions[6],'base64'),left:516,top:14},{input:panelCrop,left:516,top:44});
  await sharp({create:{width:1040,height:768,channels:4,background:'#0a1721'}}).composite(montage).png().toFile(out+'/contact-sheet.png');
}

async function tapArea(board,id){
  await wait(([board,id])=>vrgym.menu()?.isUnfolded&&vrgym.menu()[board].areas.some(area=>area.id===id),[board,id]);
  await page.evaluate(async([board,id])=>{
    const [{Vector3,Quaternion},{boardGlass}]=await Promise.all([
      import('/node_modules/three/build/three.module.js'),import('/src/ui/menuGlass.ts'),
    ]);
    const target=vrgym.menu()[board],area=target.areas.find(area=>area.id===id);
    const {opening,bob,radius}=boardGlass(target.root);
    const x=(area.x+area.w/2-target.surface.w/2)/500,y=(target.surface.h/2-area.y-area.h/2)/500;
    const point=target.root.localToWorld(new Vector3(x,y*opening+bob,radius?radius-Math.sqrt(radius**2-x**2):0));
    const controller=quest.controllers.right,origin=new Vector3(.29,1.27,-.28);
    controller.position.set(...origin.toArray());
    const q=new Quaternion().setFromUnitVectors(new Vector3(0,0,-1),point.sub(origin).normalize());
    controller.quaternion.set(...q.toArray());
  },[board,id]);
  await wait(id=>vrgym.menu().pointers.right.hit?.area?.id===id,id);
  await press('right','trigger');
}

async function clickArea(id){
  await wait(id=>vrgym.menu()?.isUnfolded&&vrgym.menu().center.areas.some(area=>area.id===id),id);
  const [x,y]=await page.evaluate(async id=>{
    const [{Vector3},{boardGlass}]=await Promise.all([
      import('/node_modules/three/build/three.module.js'),import('/src/ui/menuGlass.ts'),
    ]);
    const board=vrgym.menu().center,area=board.areas.find(area=>area.id===id);
    const {opening,bob,radius}=boardGlass(board.root);
    const x=(area.x+area.w/2-board.surface.w/2)/500,y=(board.surface.h/2-area.y-area.h/2)/500;
    const point=board.root.localToWorld(new Vector3(x,y*opening+bob,radius?radius-Math.sqrt(radius**2-x**2):0)).project(vrgym.camera);
    const rect=vrgym.renderer.domElement.getBoundingClientRect();
    return [rect.x+(point.x+1)*rect.width/2,rect.y+(1-point.y)*rect.height/2];
  },id);
  await page.mouse.move(x,y);
  await wait(id=>vrgym.menu().pointers.right.hit?.area?.id===id,id);
  await page.mouse.click(x,y);
}

try {
  await enter(true);
  const defaults=await pose();
  for(const [hand,entry] of defaults.entries()){
    assert.equal(entry.profiles[0],'oculus-touch-v3');
    near(entry.position,[hand===0?-.015:.015,-.005,.025]);
    assert.ok(entry.rayAlignment>.9999);
    near(entry.visual,entry.hit);near(entry.marker,entry.hit);
  }
  const auditCounts=[await audit()];
  await capture();
  const axes=[];
  for(let axis=0;axis<6;axis++){
    const before=await pose();
    await nudge('right',1);
    const after=await pose();
    for(const [hand,row] of after.entries()){
      near(row.visual,row.hit);near(row.marker,row.hit);
      assert.ok(length(row.hit,before[hand].hit)>1e-4);
      if(axis<3){
        const expected=before[hand].position.slice();
        expected[axis]+=(hand===1&&axis===0?-.005:.005);
        near(row.position,expected);
        near(row.rotation,before[hand].rotation);
      }else{
        near(row.position,before[hand].position);
        assert.ok(length(row.rotation,before[hand].rotation)>.008);
      }
    }
    near(after[1].localHit,after[0].localHit.map((x,i)=>i===0?-x:x));
    axes.push({axis,displacements:after.map((row,hand)=>length(row.hit,before[hand].hit))});
    await press(axis%2?'left':'right',axis%2?'x-button':'a-button');
  }
  await nudge('right',1);
  assert.equal((await stored()).separateHands,true);
  await press('right','a-button');
  await press('right','a-button');
  await nudge('left',1);
  auditCounts.push(await audit());
  const beforeRepeat=await pose();
  await stick('right',1);
  await wait(x=>JSON.parse(localStorage.getItem('vrgym.profile')).gloveRightPosition[0]>=x+1.5,beforeRepeat[1].position[0]*100);
  await stick('right',0);await frame();
  const changed=await pose(),saved=await stored();
  near(changed[0].hit,beforeRepeat[0].hit);
  assert.ok(changed[1].position[0]>beforeRepeat[1].position[0]+.01);
  for(const row of changed){near(row.visual,row.hit);near(row.marker,row.hit);}
  await enter(true);
  const reloaded=await pose();
  assert.deepEqual(await stored(),saved);
  reloaded.forEach((row,i)=>{near(row.position,changed[i].position);near(row.rotation,changed[i].rotation);});
  for(let i=0;i<7;i++)await press('right','a-button');
  await nudge('right',1);
  const restored=await pose();
  restored.forEach((row,i)=>{near(row.position,defaults[i].position);near(row.rotation,defaults[i].rotation);near(row.marker,row.hit);});
  assert.equal((await stored()).separateHands,false);
  await press('right','trigger');
  await wait(()=>vrgym.snapshot().phase==='countdown'&&!vrgym.scene.getObjectByName('glove-calibration-panel').visible);
  await page.evaluate(()=>quest.controllers.right.updateButtonValue('b-button',1));
  await wait(()=>vrgym.menu()?.view==='pause');
  await page.evaluate(()=>quest.controllers.right.updateButtonValue('b-button',0));
  await frame();
  await tapArea('pause','pauseSettings');
  await tapArea('pause','settingPage/hands');
  await tapArea('pause','recalibrate');
  await wait(guideVisible);
  const pausedAt=await page.evaluate(()=>vrgym.snapshot().pausedAt);
  auditCounts.push(await audit());
  await press('right','trigger');
  await wait(()=>vrgym.menu()?.view==='pause'&&!vrgym.scene.getObjectByName('glove-calibration-panel').visible);
  assert.equal(await page.evaluate(()=>vrgym.snapshot().pausedAt),pausedAt);
  await enter(false);
  await tapArea('center','settings');
  await tapArea('center','settingPage/other');
  await tapArea('center','setting/gloveShape/1');
  await wait(()=>JSON.parse(localStorage.getItem('vrgym.profile')).gloveShape==='sport'&&
    vrgym.objects.gloves.roots.every(root=>root.children[0].children.find(m=>m.visible)?.geometry.index.count===3940*3));
  await enter(false);
  await wait(()=>vrgym.objects.gloves.roots.every(root=>root.children[0].children.find(m=>m.visible)?.geometry.index.count===3940*3));
  await tapArea('center','settings');
  await tapArea('center','settingPage/other');
  await tapArea('center','setting/gloveShape/-1');
  await wait(()=>JSON.parse(localStorage.getItem('vrgym.profile')).gloveShape==='mechanical'&&
    vrgym.objects.gloves.roots.every(root=>root.children[0].children.find(m=>m.visible)?.name==='mechanical-fist'));
  await tapArea('center','settingPage/hands');
  await tapArea('center','recalibrate');
  await wait(guideVisible);
  auditCounts.push(await audit());
  await press('right','b-button');
  await wait(()=>vrgym.menu()?.view==='settings'&&!vrgym.scene.getObjectByName('glove-calibration-panel').visible);
  await page.goto(base+'/play.html?env=classic&fx=low');
  await page.waitForSelector('input[name=song]');
  await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await clickArea('settings');
  await clickArea('settingPage/hands');
  await clickArea('setting/glovePositionX/1');
  await wait(()=>JSON.parse(localStorage.getItem('vrgym.profile')).glovePosition?.[0]===-1);
  await clickArea('setting/gloveX/-1');
  await wait(()=>JSON.parse(localStorage.getItem('vrgym.profile')).gloveAngles?.[0]===44);
  await clickArea('resetGlove');
  await wait(()=>!JSON.parse(localStorage.getItem('vrgym.profile')).glovePosition);
  await clickArea('back');
  await wait(()=>vrgym.menu()?.isUnfolded&&vrgym.menu().punchTargets().length);
  await page.keyboard.press('Digit2');
  await wait(()=>vrgym.snapshot().phase==='ready');
  await page.keyboard.press('Enter');
  await wait(()=>vrgym.snapshot().phase==='countdown');
  await page.goto(base+'/index.html?emulate=quest&devui=0&prefetch=off');
  await wait(()=>window.quest&&document.getElementById('launch')?.textContent==='VR 입장');
  await page.evaluate(()=>{quest.stereoEnabled=true;quest.fovy=94*Math.PI/180;});
  await page.locator('#launch').click();
  await tapArea('lobby','settings');
  await tapArea('center','settingPage/hands');
  await tapArea('center','recalibrate');
  await wait(guideVisible);
  auditCounts.push(await audit());
  await press('left','y-button');
  await wait(()=>vrgym.menu()?.view==='settings'&&!vrgym.scene.getObjectByName('glove-calibration-panel').visible);
  await page.goto(base+'/play.html?env=classic&fx=low&art=legacy');
  await page.waitForFunction(()=>window.vrgym);
  await page.evaluate(()=>vrgym.artReady);
  assert.equal(await page.evaluate(()=>vrgym.objects.gloves.roots.every(root=>
    root.children[0].children[0].visible&&root.children[0].children.filter(m=>m.visible).length===1)),true);
  assert.deepEqual(errors,[]);
  await writeFile(out+'/report.json',JSON.stringify({defaults,axes,auditCounts,saved:{
    left:saved.glovePosition,right:saved.gloveRightPosition,angles:saved.gloveAngles,rightAngles:saved.gloveRightAngles,
  }},null,2));
  console.log('Quest 2 IWER: six axes, mirroring, repeat, hand selection, reload, reset, lobby and pause entry, stereo text audit, and desktop play passed.');
}finally{
  await context.close();
  await browser.close();
}
