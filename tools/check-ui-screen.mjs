import {chromium} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='http://localhost:5185',out='tools/shots/ui-screen';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1800,height:1125}}),errors=[],failed=[],captures=[],missingGlyphs=[];
function watch(page){
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.text().startsWith('[screen] Missing atlas glyph'))missingGlyphs.push(m.text());});
  page.on('response',r=>{if(r.status()>=400)failed.push(`${r.status()} ${r.url()}`);});
}
watch(page);
await page.addInitScript(()=>{window.WebSocket=class{static OPEN=1;readyState=1;addEventListener(){}removeEventListener(){}send(){}close(){}};});
async function loaded(ui='screen',query='&demo=ui',fx='high'){
  await page.goto(`${base}/play.html?ui=${ui}&env=lake&fx=${fx}${query}`);await page.waitForFunction(()=>window.vrgym);await page.evaluate(()=>window.vrgym.ui().ready);await page.waitForFunction(()=>window.vrgym.environment().ready);await page.evaluate(()=>window.vrgym.environment().ready);
}
async function seek(time){await page.evaluate(t=>{window.vrgym.demo().wide();window.vrgym.demo().seek(t);},time);await page.waitForTimeout(90);}
async function snap(name){await page.locator('#stage').screenshot({path:`${out}/${name}.png`});const value=await page.evaluate(()=>({snapshot:window.vrgym.snapshot(),diagnostics:window.vrgym.ui().diagnostics?.()}));captures.push({name,...value});return value;}
async function watchUploads(){
  await page.evaluate(()=>{
    const api=window.vrgym,gl=api.renderer.getContext();window.screenUploads=0;let inUI=false;
    api.ui().root.traverse(o=>{if(!o.isMesh&&!o.isPoints)return;const before=o.onBeforeRender,after=o.onAfterRender;o.onBeforeRender=function(...a){inUI=true;before.apply(this,a);};o.onAfterRender=function(...a){after.apply(this,a);inUI=false;};});
    for(const name of ['texImage2D','texSubImage2D','texStorage2D','compressedTexImage2D','compressedTexSubImage2D','generateMipmap']){
      const original=gl[name].bind(gl);gl[name]=function(...a){if(inUI)window.screenUploads++;return original(...a);};
    }
  });
}
// Render real UI glyphs at known framebuffer sizes. Enlarge only after GPU sampling.
async function glyphProbe(label){
  const probe=await browser.newPage({viewport:{width:1600,height:530}});
  // Use a blank document on the Vite origin so other concurrently edited game modules do not affect the probe.
  await probe.route('**/screen-glyph-probe.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Screen glyph probe</title>'}));
  await probe.goto(`${base}/screen-glyph-probe.html`);watch(probe);
  const rendered=await probe.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const {ScreenAtlas}=await import('/src/ui/screen/atlas.ts');
    const {QuadBatch,frame,screenUniforms}=await import('/src/ui/screen/graphics.ts');
    const atlas=new ScreenAtlas();await atlas.ready;
    const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});
    const scene=new T.Scene(),root=new T.Group(),camera=new T.OrthographicCamera(0,24,6,0,.1,20);camera.position.z=5;scene.add(root);
    const sky='#dbf2ff',navy='#2b2f4a';scene.background=new T.Color(sky);
    const board=new T.Mesh(new T.PlaneGeometry(24,3),new T.MeshBasicMaterial({color:navy}));board.position.set(12,1.5,-1);scene.add(board);
    const batch=new QuadBatch(root,atlas,screenUniforms()),f=frame();
    const sample='SCORE 0123456789 · 지피짱 최대 콤보';
    batch.begin();
    for(const y of [4.5,1.5]){
      let x=1.1;
      for(const ch of sample){if(ch===' ')continue;batch.quad(f,x,y,0,.73,1,atlas.get(ch));x+=.66;}
      // Six empty glyphs expose spill from adjacent tiles independently of actual ink.
      for(let i=0;i<6;i++)batch.quad(f,19+i*.77,y,0,.73,1,atlas.get(' '));
    }
    batch.end();
    const result={};
    for(const [name,scale] of [['near',60],['mip',7]]){
      const width=24*scale,height=6*scale;renderer.setSize(width,height,false);renderer.render(scene,camera);
      const gl=renderer.getContext(),pixel=new Uint8Array(4);let strayPixels=0;
      for(const y of [1.5,4.5]){
        gl.readPixels(0,Math.floor(y*scale),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const expected=pixel.slice();
        for(let row=Math.ceil((y-.5)*scale);row<Math.floor((y+.5)*scale);row++)for(let x= Math.ceil(18.6*scale);x<Math.floor(23.3*scale);x++){
          gl.readPixels(x,row,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
          if(pixel.some((value,i)=>Math.abs(value-expected[i])>2))strayPixels++;
        }
      }
      result[name]={width,height,strayPixels,url:renderer.domElement.toDataURL()};
    }
    const canvas=atlas.texture.image,context=canvas.getContext('2d');result.clippedGlyphs=[];
    for(const [key,tile] of atlas.tiles){
      if(key.length!==1||key===' ')continue;
      const inset=atlas.artTexture?1:0,w=Math.round(tile.w*canvas.width)+inset,h=Math.round(tile.h*canvas.height)+inset,x=Math.floor(tile.u*canvas.width),y=Math.floor((1-tile.v-tile.h)*canvas.height+1e-6);
      const {data}=context.getImageData(x,y,w,h);
      const ink=(px,py)=>{const i=(py*w+px)*4;return atlas.artTexture?data[i]+data[i+1]>5:data[i+3]>5;};
      if(Array.from({length:w},(_,i)=>ink(i,0)||ink(i,h-1)).some(Boolean)||Array.from({length:h},(_,i)=>ink(0,i)||ink(w-1,i)).some(Boolean))result.clippedGlyphs.push(key);
    }
    batch.dispose();atlas.dispose();board.geometry.dispose();board.material.dispose();renderer.dispose();return result;
  });
  for(const name of ['near','mip']){const value=rendered[name];
    await probe.setContent(`<style>body{margin:0;background:#191c35;color:#fff7e8;font:700 21px system-ui}p{margin:16px}img{display:block;width:1600px;image-rendering:pixelated}</style><p>${label.toUpperCase()} · ${name==='near'?'60 px per glyph quad':'7 px per glyph quad · mip 3–4'} · sky / navy</p><img src="${value.url}">`);
    await probe.screenshot({path:`${out}/fix1-${label}-${name}.png`});
    delete value.url;
  }
  await probe.close();return rendered;
}
async function glyphComparison(){
  const compare=await browser.newPage({viewport:{width:1600,height:600}});
  const rows=[];
  for(const mode of ['near','mip'])for(const label of ['before','after']){
    const png=await readFile(`${out}/fix1-${label}-${mode}.png`);
    rows.push(`<img src="data:image/png;base64,${png.toString('base64')}" alt="${label} ${mode}">`);
  }
  await compare.setContent(`<style>body{margin:0;background:#191c35;display:grid;grid-template-columns:1fr 1fr}img{width:800px;image-rendering:pixelated}</style>${rows.join('')}`);
  await compare.screenshot({path:`${out}/fix1-glyph-before-after.png`});await compare.close();
}
const report={device:'Chrome headless / ANGLE SwiftShader / 1800×1125 / single desktop view',captures,errors,failed,missingGlyphs};
try{
  const probeArg=process.argv.find(arg=>arg.startsWith('--glyph-probe='));
  if(process.argv.includes('--speech-captures')){
    await loaded();
    const all=await page.evaluate(async()=>{
      const {coachLines}=await import('/src/game/coachLines.ts');
      const {coachBubbleText,wrapSpeech}=await import('/src/ui/screen/speech.ts');
      const ui=window.vrgym.ui();
      return Object.fromEntries(Object.entries(coachLines).map(([cue,[,,text]])=>[
        cue,wrapSpeech(text,coachBubbleText.width,line=>ui.textWidth(line,coachBubbleText.height)).map(line=>line.text),
      ]));
    });
    for(const [cue,lines] of Object.entries(all)){
      assert(lines.length>=1&&lines.length<=3,cue);
      assert(lines.at(-1).replace(/[\s.,!?~]/gu,'').length>2,cue);
      assert(lines.every(line=>!/^[.,!?~]/u.test(line)),cue);
    }
    assert.equal(all.perfects.length,1);
    for(const cue of ['perfects','combo50','misses']){
      await seek(9.4);
      await page.evaluate(cue=>{
        const {camera,events}=window.vrgym;
        events.emit('coach',{cue,time:9});
        camera.position.set(-1.35,1.65,-2.25);camera.lookAt(-2.4,1.65,-5);
      },cue);
      await snap(`fix1b-speech-${cue}`);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);assert.deepEqual(missingGlyphs,[]);
    console.log('PASS speech captures',JSON.stringify(all));
  }else if(probeArg){
    const label=probeArg.split('=')[1];assert(['before','after'].includes(label));
    const result=await glyphProbe(label);
    await writeFile(`${out}/fix1-${label}-glyphs.json`,JSON.stringify(result,null,2));console.log(result);
    if(label==='after'){assert.equal(result.near.strayPixels+result.mip.strayPixels,0);assert.deepEqual(result.clippedGlyphs,[]);await glyphComparison();}
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
  }else{
  await loaded();
  // Count actual texture upload calls, scoped to UI draws, after the one-time bake.
  await watchUploads();
  // Allow the first rendering upload before measuring subsequent gameplay.
  await seek(1.0);await page.evaluate(()=>{window.screenUploads=0;});
  for(const [name,time] of [['01-play',9.5],['02-score-arrival',2.51],['03-combo-x2',6.65],['04-fever',11],['05-power-max',12.10],['06-combo-break',16.24],['07-milestone-fireworks',10.4],['08-countdown',18.22],['09-results-s',23.7]]){await seek(time);if(name==='02-score-arrival'){await page.evaluate(()=>window.vrgym.events.emit('hit',{index:20,noteKind:'punch',x:.3,y:1.4,z:-1.2,vx:0,vy:0,vz:-7.2,hand:'R',grade:'PERFECT',points:870,score:1670,power:.9,speed:6.4,streak:9,time:2.30}));await page.waitForTimeout(80);}await snap(name);}
  // Capture flight and popup before the delayed score arrival too.
  await seek(2.23);await snap('02b-score-flight');
  await seek(9.4);
  await page.evaluate(()=>{
    const {camera,events,ui}=window.vrgym;
    ui().update(9,.1); // Schedule the sample before the frozen frame, after the demo state.
    events.emit('state',{score:9300,combo:50,multiplier:3,progress:.4,nextMultiplier:.2,energy:3,calories:12.3});
    camera.position.set(-1.35,1.65,-2.25);camera.lookAt(-2.4,1.65,-5);
  });
  await page.waitForTimeout(100);
  assert.equal((await snap('fix1-calories')).diagnostics.calories,'12.3');
  await seek(18.7);
  await page.evaluate(()=>{
    const {events}=window.vrgym;
    events.emit('phase',{value:'ready',time:18.7});
    events.emit('panel',{text:'글러브 맞추기\n앞 구슬을 스트레이트로 6번 치세요\n맞췄어요 · 트리거 시작\n각도 0° · 기물 크기 ×1.0\n오른쪽 스틱 ← → 값 바꾸기\n타격음 펑 · 싱크 +0 ms · 접근 1.7초',visible:true});
  });
  await page.waitForTimeout(100);await snap('fix1-ready-six-lines');
  for(const [side,name,time] of [['score','10-left-close',9.4],['power','11-right-close',12.18]]){
    await seek(time);await page.evaluate(side=>{const c=window.vrgym.camera;if(side==='score'){c.position.set(-2.4,1.8,-2);c.lookAt(-2.4,1.8,-5);}else{c.position.set(2.5,1.8,-2);c.lookAt(2.5,1.8,-5);}},side);await page.waitForTimeout(80);await snap(name);
  }
  await seek(14.35);
  await page.evaluate(()=>{const a=window.vrgym;for(let i=0;i<64;i++)a.events.emit('hit',{index:i,noteKind:'punch',x:(i%3-1)*.3,y:1.3,z:-1.5,vx:0,vy:0,vz:-7.2,hand:i%2?'L':'R',grade:'PERFECT',points:400,score:50000+i*400,power:1,speed:7.2,streak:100,time:14.28});a.events.emit('energy',{level:4,previous:3,time:14.15});});
  await page.waitForTimeout(100);report.worst=(await snap('15-worst-overlap')).snapshot;
  const perf=report.worst.layerMetrics.current.ui;assert(perf.calls<=16,JSON.stringify(perf));assert(perf.triangles<=4000,JSON.stringify(perf));
  report.textureUploads={demo:await page.evaluate(()=>window.screenUploads)};assert.equal(report.textureUploads.demo,0,'UI textures reuploaded during demo after warmup');
  report.screenPeak=await page.evaluate(()=>window.vrgym.metrics.snapshot().peak.ui);assert(report.screenPeak.calls<=16);assert(report.screenPeak.triangles<=4000);
  await page.evaluate(()=>window.vrgym.selectFx('low'));await page.waitForTimeout(100);report.low=(await snap('14-low')).snapshot;assert.equal(report.low.layerMetrics.current.ui.additive,0);assert.equal(await page.evaluate(()=>window.vrgym.ui().particles.mesh.visible),false);
  // Compare the identical frozen camera/timeline in both themes, side by side.
  await page.evaluate(()=>window.vrgym.selectFx('high'));await seek(11);const screen=await page.locator('#stage').screenshot();
  await loaded('arena');await seek(11);const arena=await page.locator('#stage').screenshot();report.arena=await page.evaluate(()=>window.vrgym.snapshot());
  const comparison=await browser.newPage({viewport:{width:1800,height:620}});await comparison.setContent(`<style>body{margin:0;background:#191c35;color:#fff7e8;font:700 18px system-ui}main{display:flex}figure{width:50%;margin:0}figcaption{padding:12px 20px}img{width:100%;display:block}</style><main><figure><figcaption>SCREEN · 2D</figcaption><img src="data:image/png;base64,${screen.toString('base64')}"></figure><figure><figcaption>ARENA · 3D</figcaption><img src="data:image/png;base64,${arena.toString('base64')}"></figure></main>`);await comparison.screenshot({path:`${out}/12-screen-vs-arena.png`});await comparison.close();
  report.resources=await page.evaluate(async()=>{
    const {ScreenUI}=await import('/src/ui/screen/index.ts'),{GameEvents}=await import('/src/game/events.ts'),api=window.vrgym,r=api.renderer,Scene=api.scene.constructor,Group=api.ui().root.constructor,scene=new Scene(),root=new Group(),camera=api.camera.clone();camera.layers.set(0);scene.add(root);
    const before={...r.info.memory,fonts:document.fonts.size,programs:r.info.programs.length},temporaryEvents=new GameEvents(),temporary=new ScreenUI({root,events:temporaryEvents,fx:'high',eye:1.6});await temporary.ready;temporaryEvents.emit('phase',{value:'playing',time:0});temporaryEvents.emit('energy',{level:4,previous:3,time:0});temporary.update(.2,.1);r.info.reset();r.render(scene,camera);const submitted={calls:r.info.render.calls,triangles:r.info.render.triangles},allocated={...r.info.memory};temporary.dispose();r.render(scene,camera);return {before,allocated,after:{...r.info.memory,fonts:document.fonts.size,programs:r.info.programs.length},submitted};
  });
  assert.deepEqual(report.resources.after,report.resources.before,'GPU/font resources did not return to baseline');assert(report.resources.submitted.calls<=16);assert(report.resources.submitted.triangles<=4000);
  await loaded('screen','&demo=ui','low');await seek(10.4);report.coldLow=(await snap('16-cold-low')).snapshot;assert.equal(report.coldLow.fx,'low');assert.equal(report.coldLow.layerMetrics.current.ui.additive,0);
  if(!process.argv.includes('--captures-only')){
    await loaded('screen','');await page.waitForSelector('input[name=song]');await page.getByLabel('보통',{exact:true}).check();await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing',null,{timeout:45000});
    await watchUploads();
    report.audio=await page.evaluate(()=>({workletReady:!!window.vrgym.ui().audio.player,countdownEvents:window.vrgym.ui().audio.serial}));
    assert(report.audio.workletReady,'UI audio worklet did not initialize');assert.equal(report.audio.countdownEvents,4,'Expected three countdown drums and GO');
    console.log('Screen autoplay started');
    await page.waitForFunction(()=>Number(window.vrgym.ui().diagnostics().calories)>=12.3,null,{timeout:150000});
    report.liveCalories=(await snap('fix1-calories-live')).diagnostics.calories;
    await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:170000});await page.waitForTimeout(1900);report.completed=(await snap('13-autoplay-results')).snapshot;
    report.textureUploads.play=await page.evaluate(()=>window.screenUploads);assert.equal(report.textureUploads.play,0,'UI textures reuploaded during full song');
    assert.equal(report.completed.result.rank,'S');assert.equal(report.completed.result.accuracy,100);assert(report.completed.layerMetrics.peak.ui.calls<=16);assert(report.completed.layerMetrics.peak.ui.triangles<=4000);
  }
  assert.equal(errors.length,0,errors.join('\n'));assert.equal(failed.length,0,failed.join('\n'));assert.deepEqual(missingGlyphs,[]);
  await writeFile(`${out}/${process.argv.includes('--captures-only')?'captures-report':'report'}.json`,JSON.stringify(report,null,2));console.log('PASS',JSON.stringify({worst:perf,arena:report.arena.layerMetrics.current.ui,uploads:report.textureUploads,completed:report.completed?.result,errors,failed}));
  }
}catch(error){await writeFile(`${out}/failure.json`,JSON.stringify({message:String(error),...report},null,2));console.log('FAIL',String(error),errors,failed);throw error;}finally{await browser.close();}
