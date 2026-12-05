// Run Vite separately on a job-owned port, then pass its URL as the first argument.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import sharp from 'sharp';
import {recordCanvasText} from './check-vrui-audit.mjs';
import {withCaptureLock} from './gen/env/zenith/capture-lock.mjs';

const base=process.argv[2]??'http://127.0.0.1:5389';
assert.notEqual(new URL(base).port,'5237');
if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
const out='.local/review/trigger-align';
const poseKeys=['gloveAngles','glovePosition','gloveRightAngles','gloveRightPosition','separateHands','gloveSize'];
const bladeKeys=['bladeAngleX','bladeAngleY','bladeAngleZ','bladeOffsetX','bladeOffsetY','bladeOffsetZ','bladeLength','cutSpeed'];
const close=(a,b,tolerance=1e-5)=>assert.ok(Math.hypot(...a.map((x,i)=>x-b[i]))<=tolerance,`${a} != ${b}`);
const held=hand=>vrgym.objects.gloves.roots[hand].parent===vrgym.scene;
const guide=()=>vrgym.scene.getObjectByName('trigger-alignment-panel')?.visible;

await withCaptureLock(process.cwd(),async()=>{
  await mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'chrome',headless:true,args:[
    '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required',
  ]});
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await context.newPage(),errors=[],audits={};
  page.on('pageerror',error=>errors.push(error.stack));
  await page.addInitScript(recordCanvasText);
  await page.addInitScript(()=>{
    window.WebSocket=class{static OPEN=1;addEventListener(){}removeEventListener(){}send(){}close(){}};
    localStorage.setItem('vrgym.flow.opening','1');localStorage.setItem('vrgym.flow.setup','1');
    localStorage.setItem('vrgym.profile',JSON.stringify({height:175,reach:.68,environment:'classic',voiceEnabled:false,
      gloveCalibrationVersion:1,separateHands:true,gloveAngles:[45,-10,0],gloveRightAngles:[45,-10,0],
      glovePosition:[-1.5,-.5,2.5],gloveRightPosition:[1.5,-.5,2.5],gloveSize:110,bladeLength:1.1,cutSpeed:7}));
  });
  const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:40_000});
  const frames=()=>page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});
  const button=(hand,name,value)=>page.evaluate(([hand,name,value])=>quest.controllers[hand].updateButtonValue(name,value),[hand,name,value]);
  const tap=async(hand,name)=>{await button(hand,name,1);await frames();await button(hand,name,0);await frames();};
  const stick=async(x)=>{
    for(const value of [x,0]){await page.evaluate(x=>quest.controllers.right.updateAxes('thumbstick',x,0),value);await frames();}
  };
  const stored=keys=>page.evaluate(keys=>{
    const profile=JSON.parse(localStorage.getItem('vrgym.profile'));
    return Object.fromEntries(keys.map(key=>[key,profile[key]??null]));
  },keys);
  const hands=(left,right)=>page.evaluate(([left,right])=>{
    for(const [hand,data] of [['left',left],['right',right]]){
      if(!data)continue;
      const controller=quest.controllers[hand];
      controller.position.set(...data.slice(0,3));controller.quaternion.set(...(data.slice(3).length?data.slice(3):[0,0,0,1]));
    }
  },[left,right]);
  const pose=()=>page.evaluate(async()=>{
    const {Vector3,Quaternion}=await import('/node_modules/three/build/three.module.js');
    const v=new Vector3(),q=new Quaternion();
    const {objects,scene}=vrgym;
    return objects.gloves.roots.map((root,i)=>{
      const grip=[0,1].map(slot=>[vrgym.renderer.xr.getController(slot),vrgym.renderer.xr.getControllerGrip(slot)])
        .find(([controller])=>controller.userData.source?.handedness===(i?'right':'left'))[1];
      const outline=grip.getObjectByName('glove-controller-outline');
      const blade=root.getObjectByName(i?'right-saber-grasp':'left-saber-grasp');
      return {frozen:root.parent===scene,position:root.getWorldPosition(v).toArray(),rotation:root.getWorldQuaternion(q).toArray(),
        outline: outline.getWorldPosition(v).toArray(),outlineVisible:outline.visible&&grip.visible,
        blade:blade&&{position:blade.getWorldPosition(v).toArray(),rotation:blade.getWorldQuaternion(q).toArray()}};
    });
  });

  async function parkSwords(){
    await page.evaluate(async()=>{
      const {Vector3,Quaternion}=await import('/node_modules/three/build/three.module.js');
      for(const [i,hand] of ['left','right'].entries()){
        const controller=quest.controllers[hand],side=i?1:-1;
        const blade=vrgym.objects.gloves.roots[i].getObjectByName(`${hand}-saber-grasp`);
        const axis=new Vector3(0,1,0).applyQuaternion(blade.getWorldQuaternion(new Quaternion()));
        const {x,y,z,w}=controller.quaternion;
        const turn=new Quaternion().setFromUnitVectors(axis,new Vector3(.05*side,1,-.12).normalize());
        controller.quaternion.set(...turn.multiply(new Quaternion(x,y,z,w)).toArray());
        controller.position.set(side*.45,1.29,-.72);
      }
    });
    await frames();
  }

  async function choose(board,id){
    await wait(([board,id])=>vrgym.menu()?.isUnfolded&&vrgym.menu()[board].root.visible&&vrgym.menu()[board].areas.some(area=>area.id===id),[board,id]);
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
      controller.quaternion.set(...new Quaternion().setFromUnitVectors(new Vector3(0,0,-1),point.sub(origin).normalize()).toArray());
    },[board,id]);
    await wait(id=>vrgym.menu().pointers.right.hit?.area?.id===id,id);
    await tap('right','trigger');
  }

  async function capture(name,source,labels){
    const {shot,eyes}=await page.evaluate(async(source)=>{
      const T=await import('/node_modules/three/build/three.module.js');
      const {projectText}=await import('/tools/check-vrui-audit.mjs');
      const {boardGlass}=await import('/src/ui/menuGlass.ts');
      const {scene,renderer}=vrgym,h=1200;
      const roots=source==='trigger-alignment-panel'?[scene.getObjectByName(source)]:[vrgym.menu().settingsPanel.root];
      const eyes=renderer.xr.getCamera().cameras;
      const audit=eyes.map(eye=>projectText(T,eye,roots,undefined,boardGlass));
      const eye=eyes[0].clone(),xr=renderer.xr.enabled,old=renderer.getRenderTarget();
      eye.matrixWorld.decompose(eye.position,eye.quaternion,eye.scale);
      const projection=eye.projectionMatrix.elements,w=Math.round(h*projection[5]/projection[0]);
      const target=new T.WebGLRenderTarget(w,h,{colorSpace:T.SRGBColorSpace});
      const rgba=new Uint8Array(w*h*4);
      try{
        renderer.xr.enabled=false;renderer.setRenderTarget(target);renderer.clear();
        if(vrgym.snapshot().flow==='lobby'){
          eye.layers.set(0);
          vrgym.lobbyLab.stage.render(renderer,eye,renderer.xr.getCamera().position);
        }
        for(const layer of [0,3,4]){eye.layers.set(layer);renderer.render(scene,eye);}
        renderer.readRenderTargetPixels(target,0,0,w,h,rgba);
      }finally{renderer.setRenderTarget(old);renderer.xr.enabled=xr;target.dispose();}
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba),w,h),0,0);
      return {shot:canvas.toDataURL('image/png').split(',')[1],eyes:audit};
    },source);
    await sharp(Buffer.from(shot,'base64')).flip().png().toFile(`${out}/${name}.png`);
    audits[name]=eyes.map(eye=>({text:eye.targets.length,overlaps:eye.overlaps.length}));
    for(const eye of eyes){
      for(const label of labels){
        const matches=eye.targets.filter(target=>target.text===label);
        assert.ok(matches.length,`${name} missing ${label}`);
        assert.ok(matches.every(target=>target.box.every(value=>Math.abs(value)<1)),`${name} clips ${label}`);
      }
      assert.deepEqual(eye.overlaps,[],name);
    }
  }

  async function launch(mode,{direct=false,lobby=false}={}){
    await page.evaluate(()=>window.vrgym?.renderer.xr.getSession()?.end());
    await page.goto(`${base}/${lobby?'index':'play'}.html?env=classic&fx=low&emulate=quest&devui=0&mode=${mode}${direct?'&direct=1':''}`);
    await wait(()=>window.vrgym&&window.quest||[document.getElementById('status'),document.getElementById('landing-status')]
      .some(node=>node?.textContent?.startsWith('게임을 열 수 없습니다.')));
    assert.ok(await page.evaluate(()=>!!window.vrgym),'VR GYM failed to load');
    await page.evaluate(()=>{
      vrgym.renderer.xr.setFramebufferScaleFactor(.55);
      quest.stereoEnabled=true;quest.fovy=94*Math.PI/180;quest.position.set(0,1.64,0);
    });
    await hands([-.24,1.37,-.64],[.24,1.37,-.64]);
    if(lobby)await page.getByRole('button',{name:'VR 입장',exact:true}).click();
    else await page.getByRole('button',{name:'VR 시작',exact:true}).click();
    await wait(()=>vrgym.renderer.xr.getCamera().cameras.length===2);
    await page.evaluate(()=>{
      const xr=vrgym.renderer.xr.getSession(),times=new Map();
      window.alignmentTicks=[];
      for(const source of xr.inputSources){
        const actuator=source.gamepad?.hapticActuators?.[0];
        if(!actuator)continue;
        const pulse=actuator.pulse.bind(actuator);
        actuator.pulse=(strength,duration)=>{
          if(strength===.25&&duration===18)window.alignmentTicks.push(source.handedness);
          return pulse(strength,duration);
        };
      }
      const dispatch=xr.dispatchEvent.bind(xr);
      xr.dispatchEvent=event=>{
        if(event.type==='selectstart')times.set(event.inputSource,event.timeStamp);
        if(event.type==='selectend'&&window.finalHoldTime!==undefined){
          Object.defineProperty(event,'timeStamp',{value:times.get(event.inputSource)+window.finalHoldTime});
          window.finalHoldTime=undefined;
        }
        return dispatch(event);
      };
      const original=XRFrame.prototype.getPose;
      XRFrame.prototype.getPose=function(space,base){
        if(window.untrackedGrip===space)return null;
        return original.call(this,space,base);
      };
    });
  }

  async function enter(mode){
    await launch(mode,{lobby:true});
    await wait(()=>vrgym.menu()?.view==='select'&&vrgym.menu().isUnfolded);
    await choose('lobby','settings');
    await choose('settingsPanel','settingPage/hands');
  }

  const panel='trigger-alignment-panel',action='트리거로 맞추기',common=[action,'되돌리기','기본값으로','완료'];
  try{
    await enter('boxing');
    await capture('01-boxing-row','settings-panel',['주먹',action]);
    await choose('settingsPanel','triggerAlign');
    await wait(guide);
    await hands([-.23,1.37,-.63],[.19,1.36,-.57]);await frames();
    await capture('02-boxing-panel',panel,[...common,'트리거를 누르고 있는 동안 주먹이 멈춰요.']);
    const before=await stored(poseKeys),initial=await pose();
    await button('right','trigger',1);await wait(held,1);
    await hands([-.31,1.35,-.67],[.29,1.35,-.56,Math.sin(.06),0,0,Math.cos(.06)]);await frames();
    const during=await pose();
    close(during[1].position,initial[1].position);close(during[1].rotation,initial[1].rotation);
    assert.ok(during[1].outlineVisible&&Math.abs(during[1].outline[0]-initial[1].outline[0])>.09);
    assert.ok(Math.abs(during[0].position[0]-initial[0].position[0])>.07&&!during[0].frozen);
    await tap('left','trigger');
    assert.equal(await page.evaluate(()=>vrgym.menu().view),null);
    assert.deepEqual(await stored(poseKeys),before);
    await capture('03-boxing-hold',panel,[...common,'오른손 고정 중']);
    await button('right','trigger',0);await wait(()=>vrgym.objects.gloves.roots[1].parent!==vrgym.scene);await frames();
    const after=await stored(poseKeys),released=await pose();
    assert.equal(after.separateHands,true);assert.equal(after.gloveSize,before.gloveSize);
    assert.notDeepEqual(after.gloveRightAngles,before.gloveRightAngles);
    assert.deepEqual(after.gloveAngles,after.gloveRightAngles);
    assert.deepEqual(after.glovePosition,after.gloveRightPosition.map((value,i)=>i===0?-value:value));
    assert.deepEqual(await page.evaluate(()=>window.alignmentTicks),['right','right']);
    close(released[1].position,initial[1].position,.005);close(released[1].rotation,initial[1].rotation,.00873);
    await capture('04-boxing-release',panel,[...common,'양손에 저장했어요.']);

    await stick(-1);await stick(-1);await tap('right','a-button');
    assert.deepEqual(await stored(poseKeys),before);
    await button('left','trigger',1);await wait(held,0);
    await hands([-.38,1.35,-.67],null);await frames();
    await page.evaluate(()=>window.finalHoldTime=100);
    await button('left','trigger',0);await wait(()=>vrgym.objects.gloves.roots[0].parent!==vrgym.scene);
    assert.deepEqual(await stored(poseKeys),before);

    await button('left','trigger',1);await wait(held,0);
    await hands([-.40,1.35,-.67],null);await frames();
    await page.evaluate(()=>{window.finalHoldTime=300;quest.controllers.left.setButtonValueImmediate('trigger',0);});
    await wait(()=>vrgym.objects.gloves.roots[0].parent!==vrgym.scene);
    assert.deepEqual(await stored(poseKeys),before);

    await button('left','trigger',1);await wait(held,0);
    await page.evaluate(()=>{window.untrackedGrip=[...vrgym.renderer.xr.getSession().inputSources].find(s=>s.handedness==='left').gripSpace;});
    await frames();
    await hands([-.45,1.35,-.67],null);
    await page.evaluate(()=>{window.untrackedGrip=undefined;window.finalHoldTime=300;});
    await button('left','trigger',0);await wait(()=>vrgym.objects.gloves.roots[0].parent!==vrgym.scene);
    assert.deepEqual(await stored(poseKeys),before);

    await button('left','trigger',1);await wait(held,0);
    await hands([-.70,1.35,-.67],null);await frames();
    await page.evaluate(()=>window.finalHoldTime=300);
    await button('left','trigger',0);await wait(()=>vrgym.objects.gloves.roots[0].parent!==vrgym.scene);await frames();
    assert.equal((await stored(poseKeys)).glovePosition[0],12);
    await capture('05-boxing-limit',panel,[...common,'범위를 넘어 한계값으로 맞췄어요.']);
    await stick(1);await tap('right','a-button');
    assert.deepEqual(await stored(poseKeys),{gloveAngles:null,glovePosition:null,gloveRightAngles:null,gloveRightPosition:null,separateHands:false,gloveSize:110});
    await button('left','trigger',1);await wait(held,0);
    const sharedStart=(await pose())[0];
    await hands([-.735,1.35,-.67],null);await frames();
    await page.evaluate(()=>window.finalHoldTime=300);
    await button('left','trigger',0);await wait(()=>vrgym.objects.gloves.roots[0].parent!==vrgym.scene);
    const shared=await stored(poseKeys);
    assert.equal(shared.glovePosition[0],2);
    close((await pose())[0].position,sharedStart.position,.005);
    assert.equal(shared.separateHands,false);assert.equal(shared.gloveRightPosition,null);assert.equal(shared.gloveRightAngles,null);

    await stick(1);await tap('right','a-button');
    await wait(()=>vrgym.menu()?.view==='settings'&&!vrgym.scene.getObjectByName('trigger-alignment-panel').visible);
    await choose('settingsPanel','setting/glovePositionX/1');
    assert.deepEqual((await stored(poseKeys)).glovePosition,[2.5,...shared.glovePosition.slice(1)]);
    await launch('boxing',{direct:true});
    await wait(()=>vrgym.snapshot().phase==='ready'&&vrgym.scene.getObjectByName('glove-calibration-panel').visible);
    await tap('right','trigger');
    await wait(()=>vrgym.snapshot().phase==='countdown');
    await button('right','b-button',1);await wait(()=>vrgym.menu()?.view==='pause');
    await button('right','b-button',0);await frames();
    await choose('pause','pauseSettings');await choose('pause','settingPage/hands');await choose('pause','triggerAlign');
    await wait(guide);
    const pausedAt=await page.evaluate(()=>vrgym.snapshot().pausedAt);
    await tap('left','y-button');
    await wait(()=>vrgym.menu()?.view==='pause'&&!vrgym.scene.getObjectByName('trigger-alignment-panel').visible);
    assert.equal(await page.evaluate(()=>vrgym.snapshot().pausedAt),pausedAt);

    await enter('sword');
    await parkSwords();
    await capture('06-sword-row','settings-panel',['검',action]);
    await choose('settingsPanel','triggerAlign');await wait(guide);
    await hands([-.31,1.27,-.63],[.31,1.27,-.63]);await frames();
    await capture('07-sword-panel',panel,[...common,'트리거를 누르고 있는 동안 검이 멈춰요.']);
    const gloves=await stored(poseKeys),blades=await stored(bladeKeys),frozen=(await pose())[0];
    await button('left','trigger',1);await wait(held,0);
    await hands([-.37,1.27,-.63,Math.sin(.04),0,0,Math.cos(.04)],null);await frames();
    const heldSword=(await pose())[0];
    close(heldSword.blade.position,frozen.blade.position);close(heldSword.blade.rotation,frozen.blade.rotation);
    await capture('08-sword-hold',panel,[...common,'왼손 고정 중']);
    await button('left','trigger',0);await wait(()=>vrgym.objects.gloves.roots[0].parent!==vrgym.scene);await frames();
    const saved=await stored(bladeKeys),sword=(await pose())[0];
    assert.notEqual(saved.bladeAngleX,blades.bladeAngleX);
    assert.equal(saved.bladeLength,blades.bladeLength);assert.equal(saved.cutSpeed,blades.cutSpeed);
    assert.deepEqual(await stored(poseKeys),gloves);
    close(sword.blade.position,frozen.blade.position,.005);close(sword.blade.rotation,frozen.blade.rotation,.00873);
    await capture('09-sword-release',panel,[...common,'양손에 저장했어요.']);
    await stick(-1);await stick(-1);await tap('left','x-button');
    assert.deepEqual(await stored(bladeKeys),blades);
    await stick(1);await tap('right','a-button');
    assert.equal((await stored(bladeKeys)).bladeLength,1);
    assert.equal((await stored(bladeKeys)).cutSpeed,7);
    assert.deepEqual(await stored(poseKeys),gloves);
    assert.deepEqual(errors,[]);
    await writeFile(`${out}/report.json`,JSON.stringify({audits,boxing:after,sword:saved},null,2));
    console.log('XR flow passed. Both eyes passed the text audit.');
  }catch(error){
    console.error({errors,state:await page.evaluate(()=>({status:document.getElementById('status')?.textContent,
      launch:document.getElementById('landing-status')?.textContent,flow:window.vrgym?.snapshot().flow,menu:window.vrgym?.menu()?.view})).catch(()=>null)});
    throw error;
  }
  finally{await context.close();await browser.close();}
});
