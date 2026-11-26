import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {inspection,base} from './gen/env/env1-browser.mjs';
const review=process.argv.includes('--review'),shots=process.env.ENVIRONMENT_REPORT_DIR??'tools/shots/env1';
await mkdir(shots,{recursive:true});
await inspection(async page=>{
  page.setDefaultNavigationTimeout(60000);
  await page.goto(base+'/play.html?env=lake');await page.waitForSelector('input[name=song]');await page.evaluate(()=>window.vrgym.environment().ready);
  await page.getByLabel('보통',{exact:true}).check();await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await page.waitForFunction(()=>window.vrgym.snapshot().combo>=8,null,{timeout:25000});
  const playing=await page.evaluate(()=>window.vrgym.snapshot());console.log('PLAYING',JSON.stringify(playing));
  if(!review){await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:170000});}
  const completed=await page.evaluate(()=>window.vrgym.snapshot());
  if(!review){assert.equal(completed.result.accuracy,100);assert.equal(completed.result.partial,false);assert(completed.peakCalls<=90);assert(completed.peakTriangles<=120000);assert(completed.peakEnvironmentCalls<=40);assert(completed.peakEnvironmentTriangles<=70000);}
  // The separate six-angle capture uses the same game entry point. Keep this run
  // focused on complete scoring, glove cost, GPU resource turnover and persistence.
  const glove=await page.evaluate(()=>{
    const a=vrgym;a.renderer.setAnimationLoop(null);
    const root=a.objects.gloves.roots[0];root.visible=true;
    function visibleTriangles(){
      let triangles=0;root.traverseVisible(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});return triangles;
    }
    const model=root.children[0].children.find(mesh=>mesh.visible)?.name;
    const mechanical=visibleTriangles();a.selectArt('legacy');const legacy=visibleTriangles();a.selectArt('new');return {model,mechanical,legacy};
  });
  assert.equal(glove.model,'mechanical-fist');
  assert.equal(glove.mechanical,4839);
  assert(glove.legacy>0&&glove.legacy<glove.mechanical,JSON.stringify(glove));
  const memory=await page.evaluate(async()=>{const a=window.vrgym;a.renderer.setAnimationLoop(null);for(const root of a.objects.gloves.roots)root.visible=false;const draw=()=>{a.environment().update(28,.3,a.camera);a.renderer.render(a.scene,a.camera);};a.selectEnvironment('classic');await a.environment().ready;draw();const before={...a.renderer.info.memory},cycles=[];
    for(const id of ['lake','horizon','autumn','lake','horizon','autumn']){a.selectEnvironment(id);await a.environment().ready;draw();const resident={...a.renderer.info.memory};a.selectEnvironment('classic');await a.environment().ready;draw();cycles.push({id,resident,classic:{...a.renderer.info.memory}});}
    // Cancel an in-flight texture load, then wait for its callback to release too.
    a.selectEnvironment('lake');const pending=a.environment().ready;a.selectEnvironment('classic');await pending;await a.environment().ready;draw();return {before,cycles,after:{...a.renderer.info.memory},lights:a.scene.children.flatMap(o=>o.children).filter(o=>o.isLight).length};
  });for(const cycle of memory.cycles)assert.deepEqual(cycle.classic,memory.before);assert.deepEqual(memory.after,memory.before);assert.equal(memory.lights,2);

  await page.evaluate(()=>window.vrgym.selectEnvironment('lake'));await page.goto(base+'/play.html');await page.waitForFunction(()=>window.vrgym?.snapshot().environment==='lake');
  await page.goto(base+'/play.html?env=classic');await page.waitForSelector('input[name=song]');assert.equal(await page.evaluate(()=>window.vrgym.snapshot().environment),'classic');
  await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();await page.waitForFunction(()=>window.vrgym.snapshot().combo>=3,null,{timeout:20000});const classic=await page.evaluate(()=>window.vrgym.snapshot());
  const report={completed,classic,glove,memory};
  await writeFile(shots+'/'+(review?'review':'regression')+'.json',JSON.stringify(report,null,2)+'\n');
  console.log('PASS ENV',completed.peakCalls,completed.peakTriangles,glove);
});
