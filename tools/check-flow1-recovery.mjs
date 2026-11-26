import assert from 'node:assert/strict';
import { writeFile,mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const out='tools/shots/flow1';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1180,height:760}});
// Keep a live Vite rebuild from replacing the document mid-song.
await page.routeWebSocket('**/*',()=>{});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const state=s=>page.waitForFunction(v=>document.body.dataset.flow===v,s,{timeout:30000});
async function tap(id,name='center'){
  await page.waitForFunction(([v,name])=>(window.vrgym.menu()?.[name].areas.some(a=>a.id===v)||window.vrgym.menu()?.punchTargets().some(a=>a.id===v))&&window.vrgym.menu().age>.35,[id,name]);
  const {x,y}=await page.evaluate(([id,name])=>{
    const {camera,renderer,menu}=window.vrgym,b=menu()[name],r=b.areas.find(a=>a.id===id);
    const target=menu().punchTargets().find(t=>t.id===id);
    const p=(target?menu().root.localToWorld(target.position.clone()):b.surface.mesh.localToWorld(camera.position.clone().set((r.x+r.w/2-b.surface.w/2)/500,(b.surface.h/2-r.y-r.h/2)/500,0))).project(camera);
    const rect=renderer.domElement.getBoundingClientRect();return {x:rect.left+(.5+p.x/2)*rect.width,y:rect.top+(.5-p.y/2)*rect.height};
  },[id,name]);
  await page.mouse.click(x,y);
}
try{
  await page.goto('http://127.0.0.1:5191/?autoplay');
  const start=page.getByRole('button',{name:/데스크톱으로 보기/});await start.waitFor();
  await page.getByRole('button',{name:'설정',exact:true}).click();
  await page.locator('#web-weight').fill('72');await page.getByRole('button',{name:'저장',exact:true}).click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')).weight),72);
  await start.click();await state('opening');await page.keyboard.press('Space');await state('lobby');
  let faults=2;
  await page.route('**/*.mp3',async route=>{
    if(faults&&route.request().resourceType()==='fetch'){
      faults--;await route.fulfill({body:'invalid audio',contentType:'audio/mpeg'});return;
    }
    await route.continue();
  });
  await tap('start');await state('loadError');await page.waitForTimeout(400);
  await page.screenshot({path:out+'/load-error.png'});
  await tap('prompt/lobby');await state('lobby');
  await tap('start');await state('loadError');await tap('prompt/retry');await state('playing');
  assert.equal(faults,0);
  await page.keyboard.press('Escape');await state('paused');await page.keyboard.press('Escape');await state('playing');
  await page.locator('#exit').click();await state('lobby');await tap('exit');await state('landing');
  const beginning=Date.now();await start.click();await state('lobby');const returningMs=Date.now()-beginning;
  assert(returningMs<5500);
  await page.goto('http://127.0.0.1:5191/play.html?autoplay&testDuration=14&housing=gem&mood=day');
  await page.locator('input[name=song]').first().waitFor();
  await page.getByRole('button',{name:'데스크톱 시작'}).click();await state('results');
  const legacy=await page.evaluate(()=>{const s=window.vrgym.snapshot();return {mood:s.mood,housing:s.housing,score:s.score,phase:s.phase};});
  assert.equal(legacy.mood,'day');assert.equal(legacy.housing,'gem');assert.deepEqual(errors,[]);
  // A sparse manifest exercises virtual rows without adding songs to the repository.
  await page.route('**/songs/index.json',async request=>{
    const base=(await (await request.fetch()).json())[0];
    const rows=Array.from({length:60},(_,i)=>({...base,id:i===0?base.id:'flow-'+i,title:'Track '+(i+1),
      charts:i===59?{easy:'flow-59/chart.easy.json'}:base.charts}));
    await request.fulfill({json:rows});
  });
  await page.route('**/flow-59/chart.easy.json',async request=>{
    const r=await request.fetch({url:request.request().url().replace('flow-59','bittersweet-echoes')});
    await request.fulfill({json:{...await r.json(),songId:'flow-59'}});
  });
  await page.goto('http://127.0.0.1:5191/?autoplay');
  await page.getByRole('button',{name:/데스크톱으로 보기/}).click();await state('opening');
  await page.keyboard.press('Space');await state('lobby');
  await page.mouse.move(350,390);
  for(let first=0;first<55;first++){
    await page.mouse.wheel(0,120);
    await page.waitForFunction(i=>window.vrgym.menu().first>i,first);
    await page.waitForTimeout(28);
  }
  await tap('song/59','left');
  await page.waitForFunction(()=>window.vrgym.menu().selected.songId==='flow-59'&&!window.vrgym.menu().centerDirty&&window.vrgym.menu().punchTargets().some(a=>a.id==='start'));
  const virtual=await page.evaluate(()=>{
    const m=window.vrgym.menu();return {songs:m.host.songs.length,mounted:m.rows.mounted,difficulties:m.center.areas.filter(a=>a.id.startsWith('difficulty/')).map(a=>a.id)};
  });
  assert.equal(virtual.mounted,5);assert.deepEqual(virtual.difficulties,['difficulty/easy']);
  assert.deepEqual(errors,[]);
  await writeFile(out+'/recovery.json',JSON.stringify({errors,returningMs,invalidFiles:2,legacy,virtual},null,2));
  console.log('PASS load failure, back, retry, desktop pause, shortened opening and legacy URL');
}finally{await browser.close();}

