import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { enter, launch, session, waitState } from './lobby2-browser.mjs';

const output='tools/shots/lobby2';
await mkdir(output,{recursive:true});
const browser=await launch();
const report={errors:[],stereo:[]};
async function shot(page,name){
  const png=await page.screenshot({animations:'disabled',timeout:25000});
  await sharp(png).webp({quality:94}).toFile(output+'/'+name+'.webp');
  console.log(name);
}
async function move(page,id,which='lobby'){
  const point=await page.evaluate(([id,which])=>{
    const m=vrgym.menu(), b=which==='strip'?m.quick.strip:m[which];
    const area=b.areas.find(area=>area.id===id);
    if(!area)throw Error('Missing '+id+' on '+which+': '+b.areas.map(item=>item.id).join(', '));
    const {mesh,w,h}=b.surface;
    const x=(area.x+area.w/2-w/2)/500,y=(h/2-area.y-area.h/2)/500;
    vrgym.camera.updateMatrixWorld();
    const p=mesh.localToWorld(mesh.position.clone().set(x,y,5.5-Math.sqrt(5.5**2-x*x))).project(vrgym.camera);
    return {x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2};
  },[id,which]);
  await page.mouse.move(point.x,point.y);
  return point;
}
async function tap(page,id,which='lobby'){
  const p=await move(page,id,which);
  await page.mouse.click(p.x,p.y);
  await page.waitForTimeout(190);
}
async function stableLobby(page){
  await page.mouse.move(10,10);
  await page.waitForFunction(()=>vrgym.menu().isUnfolded&&vrgym.menu().coach.rig?.status==='ready');
  await page.waitForFunction(()=>{
    const {backdrop}=vrgym.lobbyLab.stage,u=backdrop.uniforms;
    return u.crossfade.value===1&&(backdrop.targetId==='random'||u.ambientTo.value!==backdrop.neutral);
  });
}
async function venue(page,id){
  await tap(page,'quickList/venue','strip');
  await tap(page,'quickPick/venue/'+id);
  await stableLobby(page);
}
async function zoom(page,name){
  const previous=await page.evaluate(()=>{
    const camera=vrgym.camera,previous=[camera.zoom,camera.rotation.x];
    camera.zoom=2;camera.rotation.x=-.30;camera.updateProjectionMatrix();
    return previous;
  });
  await page.waitForTimeout(70);await shot(page,name);
  await page.evaluate(([zoom,pitch])=>{
    const camera=vrgym.camera;camera.zoom=zoom;camera.rotation.x=pitch;camera.updateProjectionMatrix();
  },previous);
}
try{
  if(!process.argv.includes('--stereo-only')){
    const {page,context,errors}=await session(browser,{profile:{voiceEnabled:false}});
    try{
      await page.route('**/songs/*/audio.mp3',async route=>{
        await new Promise(resolve=>setTimeout(resolve,1450));
        await route.continue();
      });
      await page.addInitScript(()=>{
        const original=Math.random;
        Math.random=()=>window.qa.seed?.length?window.qa.seed.shift():original();
      });
      await enter(page,'&testDuration=2.5&prefetch=off');
      await stableLobby(page);
      await shot(page,'01-lobby');await shot(page,'16-ambient-lake');await zoom(page,'09-quick-place');
      const point=await move(page,'quickList/venue','strip');
      await page.waitForFunction(()=>vrgym.menu().lobbyFocus?.id==='quickList/venue');
      await shot(page,'02-hover');
      await page.evaluate(()=>{
        const m=vrgym.menu(),original=m.processInputs;
        m.processInputs=function(inputs){
          original.call(this,inputs);
          if(this.pressed?.id==='quickList/venue'&&inputs.some(input=>input.trigger)){
            this.pressed.until=this.now+.58;this.processInputs=original;
          }
        };
      });
      await page.mouse.click(point.x,point.y);
      await page.waitForFunction(()=>vrgym.menu().lobbyFocus?.pressed,{},{polling:10});
      await shot(page,'10-pressed');
      await page.waitForFunction(()=>vrgym.menu().quickList==='venue'&&vrgym.menu().quick.images.size>=14);
      await move(page,'quickPick/venue/lake');
      await page.waitForFunction(()=>vrgym.menu().lobbyFocus?.id==='quickPick/venue/lake');
      await shot(page,'03-places');
      await tap(page,'quickPick/venue/abyss');await stableLobby(page);
      await shot(page,'04-fixed');await zoom(page,'11-quick-fixed');
      await venue(page,'autumn');await shot(page,'17-ambient-autumn');
      await tap(page,'quickList/mood','strip');
      await page.waitForFunction(()=>vrgym.menu().quick.images.has('environments/autumn/thumb.webp'));
      await page.waitForTimeout(220);await shot(page,'05-moods');
      await tap(page,'quickPick/mood/random');
      await venue(page,'horizon');await shot(page,'18-ambient-horizon');
      await venue(page,'random');await shot(page,'19-ambient-random');
      await tap(page,'quickList/coach','strip');
      await page.waitForFunction(()=>vrgym.menu().quickList==='coach'&&[...vrgym.menu().quick.images].filter(([key])=>key.includes('/coach/')).length>=4);
      await shot(page,'06-coaches');
      await tap(page,'quickPick/coach/gemhwang');
      await page.waitForFunction(()=>vrgym.menu().coach.id==='gemhwang');
      await tap(page,'quickList/coach','strip');await tap(page,'quickPick/coach/random');
      assert.equal(await page.evaluate(()=>vrgym.menu().coach.id),'gemhwang');
      await stableLobby(page);await shot(page,'07-random');await zoom(page,'12-quick-random');
      const selected=await page.evaluate(()=>vrgym.menu().selected.songId);
      await tap(page,'randomSong');
      assert.notEqual(await page.evaluate(()=>vrgym.menu().selected.songId),selected);
      await page.evaluate(()=>{qa.seed=[.38,.9,.5];vrgym.menu().punch('start');});
      await waitState(page,'songIntro');
      await page.waitForFunction(()=>{
        const stage=vrgym.lobbyLab.stage,card=stage.loadingCard;
        return card.root.visible&&card.picture.material.map!==card.placeholder&&stage.rig?.mesh.visible;
      },null,{timeout:15000});
      await shot(page,'08-loading');
      await waitState(page,'countdown');
      await waitState(page,'results');
      await page.waitForFunction(()=>vrgym.menu().view==='results');
      await page.keyboard.press('Escape');await waitState(page,'lobby');await stableLobby(page);await shot(page,'13-return');
      assert.deepEqual(errors,[]);
    }finally{report.errors.push(...errors);await context.close();}
    const {page:long,context:longContext,errors:longErrors}=await session(browser,{profile:{voiceEnabled:false}});
    try{
      await long.route('**/songs/index.json',async route=>{
        const response=await route.fetch(),entries=await response.json();
        entries[0].title='새벽까지 이어지는 블루 네온 복싱 믹스 · Bittersweet Echoes';
        await route.fulfill({response,json:entries});
      });
      await enter(long,'&prefetch=off');await stableLobby(long);await shot(long,'14-long-title');
      assert.deepEqual(longErrors,[]);
    }finally{report.errors.push(...longErrors);await longContext.close();}
  }
  if(!process.argv.includes('--desktop-only')){
    const {page,context,errors}=await session(browser,{xr:true,profile:{voiceEnabled:false}});
    try{
      await enter(page,'&prefetch=off',true);
      await stableLobby(page);
      await page.evaluate(()=>{
        quest.controllers.left.position.set(-.30,1.11,-.24);
        quest.controllers.right.position.set(.30,1.11,-.24);
        quest.controllers.left.quaternion.set(-.18,0,0,.984);
        quest.controllers.right.quaternion.set(-.18,0,0,.984);
      });
      await page.waitForTimeout(150);
      await shot(page,'15-stereo');
      report.stereo=await page.evaluate(()=>{
        const m=vrgym.menu(), eyes=vrgym.renderer.xr.getCamera().cameras;
        const angle=(p,eye)=>{const v=p.applyMatrix4(eye.matrixWorldInverse);
          return [Math.atan2(v.x,-v.z)*180/Math.PI,Math.atan2(v.y,-v.z)*180/Math.PI];};
        const volume=(mesh,r,w,h,eye,bend=true)=>{
          const values=[];
          for(const x of [r.x,w/2,r.x+r.w])for(const y of [r.y,r.y+r.h]){
            const dx=(x-w/2)/500,dy=(h/2-y)/500;
            values.push(angle(mesh.localToWorld(mesh.position.clone().set(dx,dy,bend?5.5-Math.sqrt(5.5**2-dx*dx):0)),eye));
          }
          return [0,1].map(i=>[Math.min(...values.map(v=>v[i])),Math.max(...values.map(v=>v[i]))]);
        };
        const board=(board,eye)=>volume(board.surface.mesh,board.silhouette,board.surface.w,board.surface.h,eye);
        return eyes.map(eye=>{
          const strip=board(m.quick.strip,eye),songs=board(m.lobby,eye);
          const {mesh,w,h}=m.coach.plate;
          const coach=volume(mesh,{x:8,y:8,w:524,h:491},w,h,eye,false);
          const label=m.punchLabels.sprites.mesh,vertices=label.geometry.attributes.position;
          const corners=[0,1,2,3].map(i=>angle(label.localToWorld(label.position.clone().fromBufferAttribute(vertices,i)),eye));
          const labelTop=Math.max(...corners.map(p=>p[1]));
          const left=Math.min(...corners.map(p=>p[0])),right=Math.max(...corners.map(p=>p[0]));
          const {surface,silhouette}=m.quick.strip, bottom=[];
          for(let x=0;x<=surface.w;x+=2){
            const dx=(x-surface.w/2)/500,dy=(surface.h/2-silhouette.y-silhouette.h)/500;
            const [yaw,pitch]=angle(surface.mesh.localToWorld(surface.mesh.position.clone().set(dx,dy,5.5-Math.sqrt(5.5**2-dx*dx))),eye);
            if(yaw>=left&&yaw<=right)bottom.push(pitch);
          }
          return {strip,songs,coach,labelTop,stripGap:Math.min(...bottom)-labelTop,coachGap:coach[0][0]-songs[0][1],boardGap:songs[1][0]-strip[1][1]};
        });
      });
      report.xrSpans=await page.evaluate(()=>performance.getEntriesByType('measure')
        .filter(e=>e.name.startsWith('lobby2/entry/session')).map(e=>[e.name,e.duration]));
      console.log('stereo',JSON.stringify(report.stereo));
      assert.equal(report.stereo.length,2);
      for(const eye of report.stereo){
        assert(eye.stripGap>=2,JSON.stringify(eye));
        assert(eye.coachGap>=3,JSON.stringify(eye));
        assert(eye.boardGap>=2,JSON.stringify(eye));
      }
      assert.deepEqual(errors,[]);
    }finally{report.errors.push(...errors);await context.close();}
  }
}finally{
  await browser.close();
  await writeFile(output+'/visual-checks.json',JSON.stringify(report,null,2));
}
