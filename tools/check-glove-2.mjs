// Run against Vite on 5341. Render the production mesh/material, IWER eye and scored song frame.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import sharp from 'sharp';
import {chromium} from '@playwright/test';

const base='http://127.0.0.1:5341',out='.local/review/obj2b';
if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const errors=[];
const page=await browser.newPage({viewport:{width:1320,height:900}});
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.routeWebSocket(base.replace('http','ws')+'/**',socket=>socket.send('{"type":"connected"}'));
await page.addInitScript(()=>{
  if(!localStorage.getItem('vrgym.profile'))localStorage.setItem('vrgym.profile',JSON.stringify({height:175,reach:.68,voiceEnabled:false,flightLead:5}));
  localStorage.setItem('vrgym.flow.setup','1');localStorage.setItem('vrgym.flow.opening','1');
});
const bytes=s=>Buffer.from(s.split(',')[1],'base64');
const wait=fn=>page.waitForFunction(fn,null,{timeout:90000});

async function guard(){
  await page.goto(base+'/play.html?env=lake&fx=high&mood=day&emulate=quest&devui=0&direct=1');
  await page.waitForSelector('input[name=song]');
  await page.evaluate(async()=>{
    const {Quaternion,Euler}=await import('/node_modules/three/build/three.module.js');
    vrgym.renderer.xr.setFramebufferScaleFactor(.55);
    quest.stereoEnabled=true;quest.fovy=88*Math.PI/180;
    quest.position.set(0,1.64,0);
    quest.quaternion.set(...new Quaternion().setFromEuler(new Euler(-.36,0,0)).toArray());
    for(const [hand,s] of [['left',-1],['right',1]]){
      const grip=quest.controllers[hand];
      grip.position.set(.104*s,1.535,-.41);
      grip.quaternion.set(...new Quaternion().setFromEuler(new Euler(.88,s*.32,s*1.08,'YXZ')).toArray());
    }
  });
  await page.getByRole('button',{name:'VR 시작',exact:true}).click();
  await wait(()=>vrgym.scene.getObjectByName('glove-calibration-panel')?.visible&&vrgym.renderer.xr.getCamera().cameras.length===2);
  await page.evaluate(()=>Promise.all([vrgym.artReady,vrgym.environment().ready]));
  await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const a=vrgym,r=a.renderer,roots=a.objects.gloves.roots;
    const live=roots.map(root=>root.children[0].children.find(m=>m.visible));
    if(live.some(m=>m?.name!=='mechanical-fist'))throw Error('Unexpected XR hand');
    function grab(scene,camera,w,h,layers){
      const xr=r.xr.enabled,old=r.getRenderTarget();
      const target=new T.WebGLRenderTarget(w,h,{colorSpace:T.SRGBColorSpace,samples:0});
      const rgba=new Uint8Array(w*h*4);
      try{
        r.xr.enabled=false;r.setRenderTarget(target);r.clear();
        for(const layer of layers){camera.layers.set(layer);r.render(scene,camera);}
        r.readRenderTargetPixels(target,0,0,w,h,rgba);
      }finally{r.setRenderTarget(old);r.xr.enabled=xr;target.dispose();}
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const data=new Uint8ClampedArray(rgba.length);
      for(let y=0;y<h;y++)data.set(rgba.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);
      canvas.getContext('2d').putImageData(new ImageData(data,w,h),0,0);
      return canvas.toDataURL('image/png');
    }
    const studio=new a.scene.constructor();
    studio.background=new T.Color('#273641');
    const models=live.map(m=>{
      const copy=m.clone();
      copy.onBeforeRender=(renderer,_studio,camera,geometry,material,group)=>{
        m.onBeforeRender(renderer,a.scene,camera,geometry,material,group);
      };
      studio.add(copy);return copy;
    });
    function detail(id,hand){
      const s=hand?-1:1,cam=new T.OrthographicCamera(-1,1,1,-1,.001,2);
      const dir={
        back:[0,1,.10],front:[-.11*s,.10,-1],palm:[.14*s,-1,-.05],
        side:[-1*s,.02,.07],hero:[-.78*s,1,-.78],cuff:[.08,.05,1],
      }[id];
      cam.up.fromArray(id==='front'||id==='cuff'?[0,1,0]:[0,0,-1]);
      cam.position.fromArray(dir).normalize().multiplyScalar(.65);
      cam.lookAt(0,0,0);cam.updateMatrixWorld(true);
      models.forEach((m,i)=>m.visible=i===hand);
      const coords=models[hand].geometry.getAttribute('position'),bounds=new T.Box3();
      const v=new T.Vector3();
      for(let i=0;i<coords.count;i++)bounds.expandByPoint(v.fromBufferAttribute(coords,i).applyMatrix4(cam.matrixWorldInverse));
      const w=370,h=448,ratio=w/h;
      const half=.55*Math.max(bounds.max.y-bounds.min.y,(bounds.max.x-bounds.min.x)/ratio);
      const center=bounds.getCenter(v);
      cam.left=center.x-half*ratio;cam.right=center.x+half*ratio;
      cam.bottom=center.y-half;cam.top=center.y+half;cam.updateProjectionMatrix();
      const frame=grab(studio,cam,w,h,[4]);
      if(!models[hand].material.uniforms.useProbe.value)throw Error('Missing lake probe on rendered hand');
      return frame;
    }
    window.gloveReview={detail,guard(mood){
      a.selectMood(mood);
      a.environment().update(1,.5,r.xr.getCamera());
      const hidden=[];
      for(const obj of [a.objects.root]){if(obj.visible){hidden.push(obj);obj.visible=false;}}
      a.scene.traverse(obj=>{
        if(obj.visible&&(obj.name==='glove-calibration-panel'||roots.some(ro=>obj===ro.parent.getObjectByName('glove-hit-point')?.parent&&obj!==ro.parent))){
          hidden.push(obj);obj.visible=false;
        }
      });
      const eye=r.xr.getCamera().cameras[0],cam=eye.clone();
      // Keep exactly the sampled eye pose and projection for a single-eye guard render.
      cam.matrixWorld.copy(eye.matrixWorld);cam.matrixWorld.decompose(cam.position,cam.quaternion,cam.scale);
      try{return grab(a.scene,cam,960,960,[0,4]);}
      finally{for(const obj of hidden)obj.visible=true;}
    },inspect(){
      return roots.map((root,i)=>{
        const fit=root.children[0],mesh=live[i],grip=root.parent;
        const marker=grip.getObjectByName('glove-hit-point').getWorldPosition(new T.Vector3());
        const strike=fit.localToWorld(new T.Vector3(0,0,-.05));
        const wrist=fit.localToWorld(new T.Vector3(0,0,.055)),tail=fit.localToWorld(new T.Vector3(0,0,.155));
        const ray=a.renderer.xr.getController([0,1].find(j=>r.xr.getControllerGrip(j)===grip));
        const direction=new T.Vector3(0,0,-1).transformDirection(ray.matrixWorld);
        mesh.geometry.computeBoundingBox();
        return {triangles:mesh.geometry.index.count/3,min:mesh.geometry.boundingBox.min.toArray(),max:mesh.geometry.boundingBox.max.toArray(),
          distance:tail.distanceTo(wrist),alignment:tail.sub(wrist).normalize().dot(direction),strikeError:marker.distanceTo(strike)};
      });
    }};
  });
  const data=await page.evaluate(()=>gloveReview.inspect());
  for(const h of data){
    assert.ok(h.triangles===4839&&h.alignment<-.9999&&h.strikeError<1e-5);
    assert.ok(Math.abs(h.distance-.1)<1e-5&&Math.abs(h.min[2]+.05)<.00005);
  }
  console.log('IWER guard',data);
  const guard=bytes(await page.evaluate(()=>gloveReview.guard('day')));
  const night=bytes(await page.evaluate(()=>gloveReview.guard('night')));
  await sharp(night).jpeg({quality:94}).toFile(out+'/fists-night.jpg');
  const cards=[await sharp(guard).resize(740,448,{fit:'cover',position:'bottom'}).png().toBuffer()];
  await page.evaluate(()=>gloveReview.guard('day'));
  const cuff=bytes(await page.evaluate(()=>gloveReview.detail('cuff',1)));
  await sharp(cuff).jpeg({quality:95}).toFile(out+'/cuff.jpg');
  const names=['가드 · 왼눈 시점','손등','너클 정면','손바닥','바깥쪽','사선'];
  for(const id of ['back','front','palm','side','hero']){
    const pair=[];
    for(const h of [0,1])pair.push({input:bytes(await page.evaluate(([id,h])=>gloveReview.detail(id,h),[id,h])),left:h*370,top:0});
    cards.push(await sharp({create:{width:740,height:448,channels:3,background:'#273641'}}).composite(pair).png().toBuffer());
  }
  const composite=[];
  for(const [i,pic] of cards.entries()){
    const left=10+(i%3)*750,top=10+Math.floor(i/3)*500;
    composite.push({input:pic,left,top},{input:Buffer.from(`<svg width="740" height="40"><text x="12" y="29" font-family="Malgun Gothic, sans-serif" font-size="22" fill="#d3e1e6">${names[i]}</text></svg>`),left,top:top+448});
  }
  await sharp({create:{width:2260,height:1004,channels:3,background:'#13212a'}}).composite(composite).jpeg({quality:94}).toFile(out+'/fists.jpg');
  await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
}

async function play(){
  await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
    const response=await route.fetch(),src=await response.text();
    const loop=/renderer\.setAnimationLoop\(\(?ms\)?\s*=>/;assert.match(src,loop);
    await route.fulfill({response,body:src.replace(loop,'renderer.setAnimationLoop(window.gloveFrame = ms =>')});
  });
  await page.goto(base+'/play.html?env=lake&fx=high&housing=gyro&mood=day&autoplay=1');
  await page.locator('input[name=song][value=boogie-till-dawn]').check();
  await page.locator('input[name=difficulty][value=hard]').check();
  await page.evaluate(()=>vrgym.renderer.setPixelRatio(.5));
  await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await wait(()=>vrgym.snapshot().phase==='playing');
  const {shot,...stats}=await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const a=vrgym,r=a.renderer,e=a.engine(),audio=a.audio(),roots=a.objects.gloves.roots;
    await Promise.all([a.artReady,a.environment().ready]);
    function pose(root,grip,direction,dorsum){
      const fit=root.children[0],rear=direction.clone().normalize().negate();
      dorsum.addScaledVector(rear,-dorsum.dot(rear)).normalize();
      const across=dorsum.clone().cross(rear);
      const desired=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(across,dorsum,rear));
      grip.quaternion.copy(desired.multiply(root.quaternion.clone().multiply(fit.quaternion).invert()));
    }
    const grips=roots.map((root,i)=>{
      const g=new a.objects.root.constructor(),s=i?1:-1;a.scene.add(g);g.add(root);
      root.visible=true;g.position.set(s*.15,1.45,-.36);
      // These parent grips carry a guard pose; the game owns the calibrated children.
      pose(root,g,new T.Vector3(-s*.26,.74,-.63),new T.Vector3(s*.6,.7,.65));
      g.userData.guard=g.quaternion.clone();
      a.metrics.track(root,'objects');return g;
    });
    r.setAnimationLoop(null);const start=e.time,baseTime=audio.ctx.currentTime;
    await audio.ctx.suspend();let t=start;audio.time=()=>t;
    Object.defineProperty(audio.ctx,'currentTime',{get:()=>baseTime+t-start});
    let shot,hit,calls=0,triangles=0,instances=0,pulse=0;
    const guides=['orb-face-light','orb-face-light-far'].map(name=>a.objects.root.getObjectByName(name));
    const inFlight=()=>guides[0].count+guides[1].count;
    const gloves=a.objects.gloves,trail=a.objects.root.getObjectByName('glove-trail');
    const sample=gloves.sample.bind(gloves);
    // Keep both trails active for the budget replay using the normal sample path.
    // Supply two sub-samples per tick to fill the 16-slot history inside its lifetime.
    gloves.sample=(side,x,y,z,speed,time,tracked)=>{
      if(tracked||inFlight()<22)return sample(side,x,y,z,speed,time,tracked);
      const hand=side==='L'?0:1,grip=grips[hand].position;
      for(const dt of [-1/144,0]){
        sample(side,grip.x,grip.y+.04*Math.sin((time+dt)*24),grip.z+.06*Math.cos((time+dt)*24),4.8,time+dt,true);
      }
    };
    let maxTrail=0;
    const off=a.events.on('hit',v=>{
      if(shot||hit||t<9||v.y<1.36||inFlight()>20||v.noteKind!=='punch'||v.grade==='MISS')return;
      const i=v.hand==='L'?0:1,g=grips[i],fit=roots[i].children[0];
      const elbow=new T.Vector3(i?.20:-.20,1.27,-.09);
      const hand=new T.Vector3(v.x,v.y,v.z).add(a.objects.root.position);
      pose(roots[i],g,hand.clone().sub(elbow),new T.Vector3(i?.42:-.42,.93,.2));
      const strike=fit.localToWorld(new T.Vector3(0,0,-.05));
      g.position.add(new T.Vector3(v.x,v.y,v.z).add(a.objects.root.position).sub(strike));
      hit={time:t,hand:i,grade:v.grade};
    });
    r.setScissor(0,0,1,1);r.setScissorTest(true);
    for(let tick=Math.floor(t*72)+1;t<e.chart.duration;tick++){
      t=tick/72;window.gloveFrame((baseTime+t-start)*1000);
      maxTrail=Math.max(maxTrail,trail.geometry.drawRange.count/3);
      for(const root of roots){
        const mesh=root.children[0].children.find(mesh=>mesh.visible);
        if(mesh?.name!=='mechanical-fist'||mesh.geometry.index.count!==4839*3)throw Error('Mechanical fist changed during play');
      }
      calls=Math.max(calls,r.info.render.calls);triangles=Math.max(triangles,r.info.render.triangles);instances=Math.max(instances,inFlight());
      if(!shot&&hit&&t-hit.time>=.018){
        pulse=roots[hit.hand].children[0].getObjectByName('mechanical-fist').material.emissiveIntensity;
        r.setPixelRatio(1);r.setSize(1320,850,false);
        a.camera.aspect=1320/850;a.camera.rotation.x=-.26;a.camera.updateProjectionMatrix();
        r.setScissorTest(false);window.gloveFrame((baseTime+t-start)*1000);shot=r.domElement.toDataURL();
        a.camera.rotation.x=0;r.setPixelRatio(.5);
        const rect=r.domElement.getBoundingClientRect();r.setSize(rect.width,rect.height,false);
        a.camera.aspect=rect.width/rect.height;a.camera.updateProjectionMatrix();
        r.setScissor(0,0,1,1);r.setScissorTest(true);
        const s=hit.hand?1:-1,g=grips[hit.hand];g.position.set(s*.15,1.45,-.36);g.quaternion.copy(g.userData.guard);
      }
      if(tick%144===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    off();return {shot,hit,calls,triangles,instances,pulse,maxTrail,accuracy:a.snapshot().result.accuracy};
  });
  console.log('Autoplay with both hands',stats);
  assert.ok(shot&&stats.pulse>.25);
  await sharp(bytes(shot)).jpeg({quality:95}).toFile(out+'/fists-play.jpg');
  assert.ok(stats.triangles<=100000&&stats.instances===32&&stats.maxTrail===56&&stats.accuracy===100);
}
try{
  if(!process.argv.includes('--play-only'))await guard();
  if(!process.argv.includes('--guard-only'))await play();
  assert.deepEqual(errors,[]);
}catch(error){console.error(errors);throw error;}finally{await browser.close();}

