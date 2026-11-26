import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {inspection,base} from './gen/env/env1-browser.mjs';

const shots=process.env.ENVIRONMENT_REPORT_DIR??'tools/shots/env-lake';
await mkdir(shots,{recursive:true});
await inspection(async page=>{
  await page.addInitScript(()=>{
    localStorage.setItem('vrgym.flow.setup','1');
    localStorage.setItem('vrgym.flow.opening','1');
    localStorage.setItem('vrgym.profile',JSON.stringify({height:170,reach:.68,venue:'classic',mood:'day',voiceEnabled:false}));
  });
  await page.goto(base+'/index.html?emulate=quest&devui=0');
  await page.waitForFunction(()=>window.quest&&document.getElementById('launch')?.textContent==='VR 입장');
  await page.evaluate(()=>{quest.stereoEnabled=true;});
  await page.locator('#launch').click();
  await page.waitForFunction(()=>vrgym.renderer.xr.isPresenting&&vrgym.snapshot().flow==='lobby'&&vrgym.menu()?.isUnfolded);
  await page.waitForFunction(()=>vrgym.menu().quick.strip.areas.some(area=>area.id==='quickList/venue'));
  const before=await page.evaluate(()=>{
    const a=vrgym, surface=a.menu().quick.strip.surface;
    const area=a.menu().quick.strip.areas.find(item=>item.id==='quickList/venue');
    const x=(area.x+area.w/2-surface.w/2)/500,y=(surface.h/2-area.y-area.h/2)/500;
    const point=surface.mesh.localToWorld(a.camera.position.clone().set(x,y,5.5-Math.sqrt(5.5**2-x*x)));
    const left=quest.controllers.left;
    left.position.set(-.32,1.28,-.36);
    left.quaternion.copy(a.camera.quaternion.clone().setFromUnitVectors(
      a.camera.position.clone().set(0,0,-1),point.sub(left.position).normalize(),
    ));
    return {position:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray()};
  });
  await page.waitForFunction(()=>vrgym.menu().lobbyFocus?.id==='quickList/venue');
  const stick=x=>page.evaluate(x=>quest.controllers.left.updateAxes('thumbstick',x,0),x);
  const waitForVenue=id=>page.waitForFunction(id=>vrgym.menu().host.lobbyChoices().venue===id,id);
  await stick(1);
  await waitForVenue('abyss');
  await page.waitForTimeout(600);
  await waitForVenue('abyss');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));
  assert.equal(saved.venue,'abyss');
  assert.equal(saved.environment,'abyss');
  await stick(0);
  await page.waitForFunction(()=>vrgym.menu().pointers.left.stickX===0);
  await stick(-1);
  await waitForVenue('classic');
  await stick(0);
  const after=await page.evaluate(()=>({
    position:vrgym.camera.position.toArray(),rotation:vrgym.camera.quaternion.toArray(),
    eyes:vrgym.renderer.xr.getCamera().cameras.length,
  }));
  assert.deepEqual(after,{...before,eyes:2});
  await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
  await writeFile(shots+'/xr-report.json',JSON.stringify({before,saved,after},null,2)+'\n');
  console.log('PASS XR ENV: Stereo lobby, left stick steps, hold latch and profile persistence');
});
