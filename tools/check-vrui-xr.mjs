import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { recordCanvasText } from './check-vrui-audit.mjs';

const base=process.env.VRUI_BASE??'http://localhost:5237';
const before=process.argv.includes('--before');
const work=process.env.VRUI_WORK??'.local/vrui-1', output=process.env.VRUI_OUTPUT??'.local/shots/vrui-1';
const mode=before?'before':'after';
const eyes=[1.6,1.45];
const requested=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7).split(',');
const states=['로비','장소 목록','시간대 목록','코치 목록','설정 플레이','설정 주먹','설정 코치 음성','설정 기타',
  '기록','마일스톤','불러오기','건너뛰기','카운트다운','일시 정지','일시 정지 설정','결과','다음 운동',
  '로비 긴 곡명','운동 결과','운동 요약','일시 정지 주먹','일시 정지 코치 음성',
  ...['screen','arena','classic'].flatMap(skin=>['연습','카운트다운','플레이','콤보 끊김'].map(state=>skin+' '+state)),
  '곡 소개','운동 종료'];
const baseline=before?null:await readFile(`${work}/before.json`,'utf8').then(JSON.parse).catch(()=>null);
await mkdir(`${work}/${mode}`,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'chrome',args:[
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required',
]});
const context=await browser.newContext({viewport:{width:1600,height:800}});
const page=await context.newPage(), errors=[];
page.on('pageerror',error=>errors.push(error.stack));
await page.addInitScript(recordCanvasText);
await page.addInitScript(()=>{window.WebSocket=class {static OPEN=1;addEventListener(){}removeEventListener(){}send(){}close(){}};});

async function liveLobby() {
  const live=await context.newPage();
  live.on('pageerror',error=>errors.push(error.stack));
  try{
    await live.addInitScript(()=>{
      localStorage.setItem('vrgym.flow.opening','1');
      localStorage.setItem('vrgym.flow.setup','1');
      localStorage.setItem('vrgym.profile',JSON.stringify({venue:'lake',mood:'day',height:170,reach:.68,voiceEnabled:false}));
    });
    const enter=async()=>{
      await live.goto(base+'/index.html?lobby2Trace&emulate=quest&devui=0&prefetch=off');
      await live.waitForFunction(()=>window.quest&&document.getElementById('launch')?.textContent==='VR 입장');
      await live.evaluate(()=>{quest.stereoEnabled=true;quest.fovy=94*Math.PI/180;quest.position.set(0,1.6,0);});
      await live.locator('#launch').click();
      await live.waitForFunction(()=>vrgym.menu()?.isUnfolded&&performance.getEntriesByName('lobby2/entry/interactive').length,
        null,{timeout:60_000});
    };
    const waitStarted=()=>live.waitForFunction(
      ()=>['songIntro','countdown','playing'].includes(document.body.dataset.flow),null,{timeout:15_000});
    await enter();
    const aim=async id=>{
      await live.evaluate(async id=>{
        const {Vector3,Quaternion}=await import('/node_modules/three/build/three.module.js');
        const {boardGlass}=await import('/src/ui/menuGlass.ts');
        const menu=vrgym.menu(),controller=quest.controllers.right;
        const origin=new Vector3(.32,1.27,-.23);
        const point=new Vector3();
        if(id==='start')menu.root.localToWorld(point.copy(menu.punchTargets()[0].position));
        else {
          const board=id.startsWith('quickList/')?menu.quick.strip:menu.lobby;
          const area=board.areas.find(area=>area.id===id);
          const x=(area.x+area.w/2-board.surface.w/2)/500;
          const {radius,opening,bob}=boardGlass(board.root);
          point.set(x,(board.surface.h/2-area.y-area.h/2)/500*opening+bob,radius?radius-Math.sqrt(radius**2-x**2):0);
          board.root.localToWorld(point);
        }
        controller.position.set(...origin.toArray());
        const pose=new Quaternion().setFromUnitVectors(new Vector3(0,0,-1),point.sub(origin).normalize());
        controller.quaternion.set(...pose.toArray());
      },id);
      await live.waitForFunction(id=>{
        const hit=vrgym.menu()?.pointers.right.hit;
        return id==='start'?!hit?.board:hit?.area?.id===id;
      },id,{timeout:5_000});
    };
    const trigger=value=>live.evaluate(value=>quest.controllers.right.updateButtonValue('trigger',value),value);
    await aim('quickList/coach');await trigger(1);
    await live.waitForFunction(()=>vrgym.menu().quickList==='coach');
    await trigger(0);
    await aim('quickBack');await trigger(1);
    await live.waitForFunction(()=>!vrgym.menu().quickList&&vrgym.menu().punchTargets().length===1);
    await trigger(0);
    await aim('start');
    await live.waitForFunction(()=>!vrgym.menu().pointers.right.trigger);
    await trigger(1);
    await waitStarted();
    await trigger(0);
    await live.evaluate(()=>vrgym.renderer.xr.getSession().end());
    await enter();
    await live.evaluate(async()=>{
      const {Vector3}=await import('/node_modules/three/build/three.module.js');
      const menu=vrgym.menu(),device=quest.controllers.right;
      const center=menu.root.localToWorld(menu.punchTargets()[0].position.clone());
      const axis=vrgym.renderer.xr.getCamera().getWorldPosition(new Vector3()).sub(center).normalize();
      const windup=center.clone().addScaledVector(axis,.40);
      const fist=new Vector3().fromArray(vrgym.snapshot().fists[1].position);
      const grip=new Vector3().copy(device.position).add(windup.clone().sub(fist));
      device.position.set(...grip.toArray());
      const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      for(let i=0;i<8;i++)await nextFrame();
      const tracked=new Vector3().fromArray(vrgym.snapshot().fists[1].position);
      if(tracked.distanceTo(windup)>.025)throw Error('오른손 준비 자세가 맞지 않습니다.');
      device.position.set(...grip.addScaledVector(axis,-.38).toArray());
    });
    await waitStarted();
    console.log('Live IWER lobby: coach list, return, deliberate trigger and right punch passed');
    return {coachList:true,returnToSongs:true,triggerStart:true,rightPunchStart:true};
  }finally{await live.close();}
}

try {
  await page.goto(base+'/menu-lab.html?env=classic&emulate=quest',{timeout:120000});
  await page.waitForFunction(()=>window.menuLab?.menu.isUnfolded, null, {timeout:60_000});
  await page.evaluate(()=>{menuQuest.stereoEnabled=true;menuQuest.fovy=94*Math.PI/180;});
  await page.getByRole('button',{name:'VR 시작',exact:true}).click();
  await page.waitForFunction(()=>menuLab.renderer.xr.getCamera().cameras.length===2);
  await page.evaluate(async()=>{
    const lab=window.menuLab;
    const [T,{createMenu},{workout},{environments},{FlowStage},{GameEvents},{loadUI},{RunStats},
      {PunchPowerDisplay},{boardGlass},{projectText},{textGeometry},{SHELL_RADIUS}]=await Promise.all([
      import('/node_modules/three/build/three.module.js'),import('/src/menu/controller.ts'),import('/src/flow/workout.ts'),
      import('/src/environments/registry.ts'),import('/src/flow/stage.ts'),import('/src/game/events.ts'),
      import('/src/ui/registry.ts'),import('/src/game/results.ts'),import('/src/objects/punchPowerDisplay.ts'),
      import('/src/ui/menuGlass.ts'),import('/tools/check-vrui-audit.mjs'),import('/src/render/type3d.ts'),
      import('/src/game/punchLayout.ts'),
    ]);
    lab.menu.hide();
    const title='새벽이 오기 전에 우리가 함께 건너온 아주 긴 밤과 별빛 이야기';
    const longTitle=title+' 그리고 물결 위로 번져 가는 작은 불빛을 따라 집으로 돌아가던 그날의 이야기';
    const voiceText='시선을 앞에 두고 천천히 호흡하세요. 한 발씩 움직이며 마지막까지 중심을 잃지 마세요!';
    const voice={text:voiceText,line:{emotion:'calm',situation:'loading_tip'},duration:4,playing:()=>true,mouth:()=>0};
    const guide='글러브 맞추기\n앞 구슬을 스트레이트로 6번 치세요\nL 3/6 · R 5/6\n글러브 각도 X: +0°\nA/X 항목 · 오른쪽 스틱 ← → 값 바꾸기\nA/X 길게 다시 · 트리거 시작';
    const choices={venue:'lake',mood:'day',coach:'chatjip'};
    const songs=lab.songs.map((song,i)=>i===0?{...song,title,artist:'긴 이름의 가수',stats:{normal:{hpm:909,peakHPM:1040,bodyMoves:123,kcalPerKg:.21}}}
      :i===1?{...song,title:longTitle.repeat(2)}:song);
    const stats=new RunStats();
    stats.score=987654;stats.maxCombo=299;stats.counts.PERFECT=299;stats.raw=29900;
    stats.body('squat',.5,1,100,12.5);stats.body('guard',.5,1,100);stats.swing(.5,7.2);stats.punchPower(100);
    const selected={songId:songs[0].id,difficulty:'normal'};
    const result=stats.result({...await lab.menu.host.loadChart(selected.songId,selected.difficulty),title},{...lab.settings,maxSpeed:4.5},85);
    result.partial=false;
    Object.assign(result,{calories:8.7,calorieModel:2,calorieBreakdown:{base:2.7,arms:3.48,legs:1.86,move:.66},defaultWeight:true});
    await workout.begin(false);
    const {receipt}=await workout.save(result,choices.coach);
    const input={hand:'right',rayOrigin:new T.Vector3(),rayDir:new T.Vector3(0,0,-1),buttonB:false,trigger:false,stickY:0};
    let eye=1.6,inputs=[],starts=0,retries=0,exits=0;
    const common={...lab.menu.host,songs,eyeHeight:()=>eye,inputs:()=>inputs,profile:()=>({...lab.settings,weight:65})};
    const quick=createMenu({...common,workout,lobbyChoices:()=>choices});
    const legacy=createMenu(common);
    quick.on('start',()=>starts++);
    legacy.on('retry',()=>retries++);
    legacy.on('exit',()=>exits++);
    await Promise.all([quick.ready,legacy.ready]);
    await quick.setCoach(choices.coach);
    const orb=new T.Mesh(new T.SphereGeometry(SHELL_RADIUS,32,24),new T.MeshBasicMaterial({color:'#ffd66b'}));
    orb.name='시작 구슬';lab.player.add(orb);orb.visible=false;
    const resultOrbs=[orb.clone(),orb.clone()];
    for(const mesh of resultOrbs){mesh.material=orb.material.clone();mesh.visible=false;lab.player.add(mesh);}
    const stage=new FlowStage();
    await stage.ready;
    await stage.setCoach(choices.coach);
    await stage.loadingCard.preparePicture(choices.coach,new AbortController().signal);
    const meterRoot=new T.Group();lab.scene.add(meterRoot);
    const meter=new PunchPowerDisplay(meterRoot,meterRoot);
    let hud,events,skin,tracked;
    const setHud=async id=>{
      if(hud&&skin!==id){hud.dispose();hud.root.removeFromParent();hud=null;}
      if(!hud){
        skin=id;events=new GameEvents();
        const root=new T.Group();lab.scene.add(root);
        hud=loadUI(id,{root,events,fx:'high',eye,coach:'chatjip'});
        await hud.ready;
        if(id==='arena')for(const [group,label,height,x,y,z] of [[hud.comboRoot,'COMBO',.17,0,-.51,-.03],[hud.right,'M/S',.13,1.17,-1.16,.325]]){
          const geometry=textGeometry(label,height).translate(x,y,z);
          const pos=geometry.getAttribute('position');
          group.userData.vruiGeometryLabels=[{label,points:Array.from({length:pos.count},(_,i)=>new T.Vector3().fromBufferAttribute(pos,i))}];
          geometry.dispose();
        }
        if(hud.batch){
          tracked={ui:hud,runs:[]};
          for(const method of ['text','roll']){
            const original=hud[method];
            hud[method]=function(frame,value,...rest){
              const start=this.batch.count;
              original.call(this,frame,value,...rest);
              tracked.runs.push({start,end:this.batch.count,text:typeof value==='string'?value:value.value.trim()});
            };
          }
        }else tracked=null;
      }
      hud.root.visible=true;
      events.emit('reset',{count:1});events.emit('layout',{eye});
      return hud;
    };
    const target=new T.WebGLRenderTarget(800,800,{depthBuffer:true});
    const pixels=new Uint8Array(800*800*4);
    const frameCanvas=document.createElement('canvas');
    frameCanvas.width=frameCanvas.height=800;
    const frameInk=frameCanvas.getContext('2d');
    const capture=(camera,useStage)=>{
      const renderer=lab.renderer,previous=renderer.getRenderTarget(),xr=renderer.xr.enabled;
      renderer.xr.enabled=false;
      try{
        renderer.setRenderTarget(target);renderer.clear();
        if(useStage)stage.render(renderer,camera,camera.position);
        else renderer.render(lab.scene,camera);
        renderer.readRenderTargetPixels(target,0,0,800,800,pixels);
        frameInk.putImageData(new ImageData(new Uint8ClampedArray(pixels),800,800),0,0);
        return frameCanvas.toDataURL();
      }finally{renderer.setRenderTarget(previous);renderer.xr.enabled=xr;}
    };
    const sample=(xr,roots,screen)=>projectText(T,xr,roots,screen,boardGlass);
    const aim=(menu,origin,direction,time,hand='right')=>{
      input.hand=hand;
      input.rayOrigin.copy(origin);input.rayDir.copy(direction).normalize();
      inputs=[input];input.trigger=false;menu.update(time,.1);
      const area=menu.pointers[hand].hit.area?.id??null;
      input.trigger=true;menu.update(time+.01,.01);
      input.trigger=false;menu.update(time+.14,.13);inputs=[];
      return area;
    };
    window.vrui={
      async setEye(value){
        eye=value;menuQuest.position.set(0,eye,0);
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      },
      async run(state,wantImage,referenceFrame){
        quick.hide();legacy.hide();stage.clear();orb.visible=false;meterRoot.visible=false;
        for(const mesh of resultOrbs)mesh.visible=false;
        if(hud)hud.root.visible=false;
        const roots=[];
        const tickMenu=(menu,time=10)=>{
          for(let i=0;i<24;i++)menu.update(time+i*.1,.1);
          roots.push(menu.root);
        };
        let times=[null],update=()=>{},useStage=false,screen=null,startView=null;
        if(state.startsWith('로비')||state.endsWith(' 목록')){
          quick.showSelect(state==='로비 긴 곡명'?{songId:songs[1].id}:selected);
          if(state.endsWith(' 목록'))quick.activate('quickList/'+{'장소 목록':'venue','시간대 목록':'mood','코치 목록':'coach'}[state]);
          quick.showVoice(voice);
          tickMenu(quick);
          const start=quick.punchTargets()[0];
          if(start){
            orb.position.copy(start.position);orb.visible=true;
            startView={position:start.position.toArray(),projections:[]};
          }
        }else if(state.startsWith('설정')){
          quick.showSettings({'설정 플레이':'play','설정 주먹':'hands','설정 코치 음성':'voice','설정 기타':'other'}[state]);
          tickMenu(quick);
        }else if(['기록','마일스톤','다음 운동','운동 요약'].includes(state)){
          quick.showSelect(selected);
          quick.activate({'기록':'records','마일스톤':'gallery','다음 운동':'afterResult','운동 요약':'summary'}[state]);
          if(state==='다음 운동')quick.overview('choices');
          tickMenu(quick);
        }else if(state.startsWith('일시 정지')){
          quick.showPause();
          if(state!=='일시 정지'){
            quick.activate('pauseSettings');
            if(state.endsWith('주먹'))quick.activate('settingPage/hands');
            if(state.endsWith('음성'))quick.activate('settingPage/voice');
          }
          else quick.announceAlignment();
          tickMenu(quick,18);
        }else if(['결과','운동 결과'].includes(state)){
          const menu=state==='결과'?legacy:quick;
          menu.showResults(result,result.songId,result.difficulty,receipt);
          menu.showVoice(voice);
          times=[.19,.36,.70,1.1,1.8,2.4,4.6];
          let elapsed=0;
          update=age=>{
            for(;elapsed+.025<age;elapsed+=.025)menu.update(24+elapsed,.025);
            menu.update(24+age,age-elapsed);elapsed=age;
            const targets=menu.punchTargets();
            resultOrbs.forEach((mesh,i)=>{
              const target=targets[i];
              mesh.visible=!!target;
              if(!target)return;
              mesh.position.copy(target.position);
              mesh.scale.setScalar(target.scale??1);
              mesh.material.color.set(target.color);
            });
          };
          roots.push(menu.root);
        }else if(['불러오기','건너뛰기','카운트다운','곡 소개','운동 종료'].includes(state)){
          stage.eye=eye;stage.fade(.85);useStage=true;roots.push(stage.scene);
          if(state==='불러오기'){
            stage.showLoading(longTitle,'보통 · 138 BPM · 2:59',{venue:environments.find(env=>env.id==='lake'),mood:'night',coach:choices.coach,random:['venue','mood','coach']});
            stage.showVoice(voice,'loading');stage.loading(.63);
          }else if(state==='건너뛰기')stage.showVoice(voice,'call');
          else if(state==='곡 소개'){
            stage.showSong(stage.songCard(longTitle,'보통 · 138 BPM','가드를 올리고 준비하세요'));
            stage.cardFade(1);
          }else if(state==='운동 종료'){
            stage.showVoice(voice,'finish');stage.finishAt(.55);
          }else stage.title('3');
        }else{
          const [id,phase]=state.split(' ');
          await setHud(id);roots.push(hud.root,meterRoot);screen=tracked;
          const play=phase==='플레이'||phase==='콤보 끊김';
          events.emit('phase',{value:play?'playing':phase==='연습'?'ready':'countdown',time:8});
          const hit={index:1,noteKind:'punch',x:.24,y:eye-.17,z:-1.1,vx:0,vy:0,vz:-7.2,hand:'R',grade:'PERFECT',points:4730,score:987654,power:1,speed:7.2,streak:100,time:10};
          if(play){
            events.emit('hit',hit);events.emit('energy',{level:4,previous:3,time:10});
            events.emit('state',{score:hit.score,combo:100,multiplier:4,progress:.82,nextMultiplier:.5,energy:4,calories:123.4});
            if(phase==='콤보 끊김')events.emit('comboBreak',{combo:100,time:10});
            hud.showVoice?.(voice,9.8);meter.hit(hit);meterRoot.visible=true;
            times=[10.04,10.10,10.17,10.26,10.38,10.49,10.58,10.71,10.91,11.04,11.15];
          }else if(phase==='연습'){
            events.emit('panel',{text:guide,visible:true});hud.showVoice?.(voice,9.8);times=[10.48];
          }else{
            events.emit('countdown',{value:3,time:10});times=[10.05,10.26,10.55];
          }
          update=time=>{
            if(tracked)tracked.runs.length=0;
            hud.update(time,.25);meter.update(time,eye,id,play,false);
            if(tracked&&phase==='콤보 끊김'){
              const data=hud.batch.geometry.getAttribute('data');
              let start=-1,end=0;
              for(let i=0;i<hud.batch.count;i++)if(data.getX(i*4)===9){
                if(start<0)start=i;
                end=i+1;
              }
              if(start>=0)tracked.runs.push({start,end,text:String(hud.breakCombo)});
            }
          };
        }
        const cameras=lab.renderer.xr.getCamera().cameras.map(view=>{
          const camera=new T.PerspectiveCamera();
          camera.matrixAutoUpdate=false;camera.matrix.copy(view.matrixWorld);camera.updateMatrixWorld(true);
          camera.projectionMatrix.copy(view.projectionMatrix);camera.projectionMatrixInverse.copy(view.projectionMatrixInverse);
          camera.layers.enableAll();
          return camera;
        });
        assertEyes(cameras);
        const overlapFrames=[],coverage=new Set();
        let image=null,best=-1,captureFrame=null;
        for(const [frame,time] of times.entries()){
          update(time);
          const audits=cameras.map(camera=>sample(camera,roots,screen));
          audits.forEach(({overlaps,targets},i)=>{
            targets.forEach(({text})=>coverage.add(text));
            if(overlaps.length)overlapFrames.push({time,eye:i,overlaps});
          });
          if(startView){
            // Compare the orb plus the label against every interactive area from both XR eyes.
            const labels=quick.punchLabels.sprites.mesh;
            const pos=labels.geometry.getAttribute('position');
            startView.projections=cameras.map(camera=>{
              const dims=points=>{
                const p=points.map(point=>point.project(camera));
                return [Math.min(...p.map(v=>v.x)),Math.min(...p.map(v=>v.y)),Math.max(...p.map(v=>v.x)),Math.max(...p.map(v=>v.y))];
              };
              const vertices=orb.geometry.getAttribute('position');
              const ball=dims(Array.from({length:vertices.count},(_,i)=>new T.Vector3().fromBufferAttribute(vertices,i).add(orb.position)));
              const label=dims(Array.from({length:4},(_,i)=>new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(labels.matrixWorld)));
              const collides=[];
              for(const board of [quick.lobby,quick.quick.strip])for(const area of board.areas){
                const {radius,opening,bob}=boardGlass(board.root);
                const areaBox=dims([area.x,area.x+area.w].flatMap(x=>[area.y,area.y+area.h].map(y=>{
                  const h=(x-board.surface.w/2)/500,v=(board.surface.h/2-y)/500*opening+bob;
                  return board.root.localToWorld(new T.Vector3(h,v,radius?radius-Math.sqrt(radius*radius-h*h):0));
                })));
                if([label,ball].some(b=>Math.min(b[2],areaBox[2])>Math.max(b[0],areaBox[0])&&Math.min(b[3],areaBox[3])>Math.max(b[1],areaBox[1])))collides.push(area.id);
              }
              return collides;
            });
          }
          const overlapCount=audits[0].overlaps.length;
          const preferredFrame=state==='결과'||state==='운동 결과'?times.length-1:Math.floor(times.length/2);
          const priority=overlapCount*100+(frame===preferredFrame?2:1);
          if(wantImage&&(referenceFrame==null?priority>best:frame===referenceFrame)){
            best=priority;captureFrame=frame;image=capture(cameras[0],useStage);
          }
        }
        return {startView,overlapFrames,coverage:[...coverage],image,captureFrame,
          fov:cameras.map(camera=>2*Math.atan(1/camera.projectionMatrix.elements[0])*180/Math.PI)};
      },
      inputs(){
        quick.showSelect(selected);quick.age=2;quick.paint(true);quick.update(40,.1);
        const p=quick.punchTargets()[0].position;
        const a=quick.lobby.areas.find(area=>area.id==='difficulty/normal');
        const point=quick.lobby.root.localToWorld(new T.Vector3((a.x+a.w/2-quick.lobby.surface.w/2)/500,(quick.lobby.surface.h/2-a.y-a.h/2)/500,0));
        const ray=point.clone().sub(p).normalize();
        const conflict=aim(quick,p.clone().addScaledVector(ray,-.23),ray,41);
        const afterConflict=starts;
        const controller=new T.Vector3(.32,eye-.32,-.23);
        const only=aim(quick,controller,p.clone().sub(controller),42);
        const afterOnly=starts;
        quick.punch('start','right');
        legacy.showResults(result,result.songId,result.difficulty,receipt);
        legacy.age=2;legacy.paint(true);legacy.update(43,.1);
        const area=legacy.center.areas.find(area=>area.id==='exit');
        const exit=legacy.center.root.localToWorld(new T.Vector3(
          (area.x+area.w/2-legacy.center.surface.w/2)/500,(legacy.center.surface.h/2-area.y-area.h/2)/500,0));
        const left=new T.Vector3(-.32,eye-.52,-.23);
        const resultConflict=aim(legacy,left,exit.sub(left),44,'left');
        const afterResultConflict={retries,exits};
        left.y=eye-.32;
        const retry=legacy.punchTargets().find(target=>target.id==='retry');
        aim(legacy,left,retry.position.clone().sub(left),45,'left');
        return {conflict,afterConflict,only,afterOnly,afterPunch:starts,resultConflict,afterResultConflict,afterDirectRetry:retries};
      },
    };
    function assertEyes(cameras){
      if(cameras.length!==2||Math.abs(cameras[0].position.y-eye)>.01||Math.abs(cameras[1].position.y-eye)>.01){
        // The view position lives in the fixed matrix and is decomposed for screenshot shaders.
        for(const camera of cameras)camera.matrix.decompose(camera.position,camera.quaternion,camera.scale);
        if(cameras.some(camera=>Math.abs(camera.position.y-eye)>.01))throw Error('XR eye pose did not update');
      }
    }
  });
  const rows=[];
  for(const eye of eyes){
    await page.evaluate(eye=>vrui.setEye(eye),eye);
    for(const [i,state] of states.entries()){
      if(requested&&!requested.includes(state))continue;
      const referenceFrame=baseline?.rows.find(row=>row.state===state&&row.eye===eye)?.captureFrame;
      const {image,...audit}=await page.evaluate(args=>vrui.run(...args),[state,eye===1.6,referenceFrame]);
      rows.push({state,eye,...audit});
      if(image)await sharp(Buffer.from(image.split(',')[1],'base64')).flip().png().toFile(`${work}/${mode}/${i}.png`);
      const pairs=new Set(audit.overlapFrames.flatMap(row=>row.overlaps.map(pair=>pair.a+' × '+pair.b)));
      console.log(eye,state,audit.coverage.length,'texts',pairs.size?[...pairs].join(' | '):'0 overlaps',audit.startView??'');
    }
  }
  const inputs=await page.evaluate(()=>vrui.inputs());
  const live=process.argv.includes('--live')?await liveLobby():undefined;
  const report={rows,inputs,live,errors};
  await writeFile(`${work}/${mode}.json`,JSON.stringify(report,null,2));
  console.log('Inputs',inputs);
  assert.deepEqual(errors,[]);
  for(const row of rows.filter(row=>row.state==='결과'||row.state==='운동 결과')){
    assert(row.coverage.includes('팔 58% · 하체 31% · 몸 이동 11%'),'Missing motion calorie shares');
    assert(!row.overlapFrames.length,'Motion result has overlapping text');
  }
  if(!before&&!requested){
    assert(rows.every(row=>row.coverage.length&&row.fov.every(fov=>fov>=90)),'Missing XR text coverage or FOV');
    assert(rows.every(row=>!row.overlapFrames.length),'Overlapping text remains');
    assert(rows.filter(row=>row.startView).every(row=>row.startView.projections.every(p=>!p.length)),'Start overlaps an interactive area');
    assert.equal(inputs.conflict,'difficulty/normal');
    assert.equal(inputs.afterConflict,0);
    assert.equal(inputs.only,null);
    assert.equal(inputs.afterOnly,1);
    assert.equal(inputs.afterPunch,2);
    assert.equal(inputs.resultConflict,'exit');
    assert.deepEqual(inputs.afterResultConflict,{retries:0,exits:1});
    assert.equal(inputs.afterDirectRetry,1);
    await mkdir(output,{recursive:true});
    await writeFile(output+'/report.json',JSON.stringify(report,null,2));
    if(baseline){
      const visibleChanges=new Set(['로비','로비 긴 곡명','불러오기','건너뛰기','곡 소개','운동 종료','결과','운동 결과','screen 연습','screen 플레이',
        'arena 연습','arena 플레이','classic 플레이']);
      const changed=states.filter(state=>visibleChanges.has(state)||baseline.rows.some(row=>row.state===state&&row.overlapFrames.length));
      const panes=[],thumb=400,cropHeight=540,rowHeight=cropHeight/2+27;
      for(const [i,state] of changed.entries()){
        for(const [j,version] of ['before','after'].entries()){
          const input=await sharp(`${work}/${version}/${states.indexOf(state)}.png`)
            .extract({left:0,top:state.startsWith('로비')?260:180,width:800,height:cropHeight}).resize(thumb).toBuffer();
          panes.push({input,left:(i%2*2+j)*thumb,top:Math.floor(i/2)*rowHeight+27});
        }
        const label=state.replace('screen','스크린').replace('arena','아레나').replace('classic','클래식');
        const caption=Buffer.from(`<svg width="800" height="27"><text x="12" y="19" fill="white" font-size="15" font-family="Malgun Gothic">${label} · 수정 전</text><text x="412" y="19" fill="white" font-size="15" font-family="Malgun Gothic">${label} · 수정 후</text></svg>`);
        panes.push({input:caption,left:i%2*800,top:Math.floor(i/2)*rowHeight});
      }
      await sharp({create:{width:1600,height:Math.ceil(changed.length/2)*rowHeight,channels:4,background:'#101b27'}})
        .composite(panes).png().toFile(output+'/before-after.png');
    }
  }
} finally {
  await context.close();
  await browser.close();
}
