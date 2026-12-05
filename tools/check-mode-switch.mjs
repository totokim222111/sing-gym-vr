import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { withCaptureLock } from './gen/env/zenith/capture-lock.mjs';

const phase = process.argv[2] ?? 'after';
const checkGuard=phase.startsWith('guard');
const checkStyle=phase.startsWith('blade-style');
const prepOnly=phase.startsWith('prep-');
const entryOnly=phase.startsWith('entry-');
const background=!phase.startsWith('prep-off');
const tracing=phase.startsWith('trace-');
const probeCase=tracing?process.env.MODE_SWITCH_DIAGNOSTIC:undefined;
const switchCount=probeCase?1:6;
const matrix = (process.argv[3] ?? ({ before:'4,6,1,1,1,1,1',guard:'1,1',veil:'1',desktop:'1','blade-style':'1' }[phase] ?? '4,4,4,6')).split(',').map(Number);
const directory = process.env.MODE_SWITCH_OUTPUT ?? '.local/review/mode-switch-3';
const port = Number(process.env.MODE_SWITCH_PORT ?? 5316);
assert(port!==5237,'개발 서버 기본 포트는 사용할 수 없습니다.');
const base = 'http://127.0.0.1:'+port;
const longest = window => Math.max(...window.intervals.map(frame => frame.gap));
const median = numbers => {
  const sorted=[...numbers].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
  return (sorted[middle]+sorted[Math.ceil(sorted.length/2)-1])/2;
};
if (process.platform === 'win32') assert(spawn[Symbol.for('codex.isolatedChromium')], 'BrowserStation preload required');

// Instrument the working tree through this server only. The game ships without the probes.
const probes = {
  name: 'mode-switch-measurement',
  enforce: 'pre',
  transform(code, id) {
    const path = id.replaceAll('\\', '/');
    if(probeCase==='warm'&&path.endsWith('/src/render/modeWarm.ts')){
      return code.replace('mesh.geometry.setDrawRange(0,firstDraw?3:0);','mesh.geometry.setDrawRange(start,count||3);');
    }
    if(path.endsWith('/src/objects/swords/index.ts')){
      return code.replace('sabersBySkin.get(skin)?.setStyle(style);',
        'const saber=sabersBySkin.get(skin);if(saber){saber.setStyle(style);window.modeAudit.styles.push(style);'+
        'window.modeAudit.saberMeshes=()=>saber.warmMeshes.map(mesh=>({id:mesh.id,visible:mesh.visible}));}');
    }
    if(path.endsWith('/src/menu/lobbyPanelPreparation.ts')){
      return code.replace('if(this.steps?.next().done){',
        "if(this.steps&&window.modeAudit.measure('lobby-preparation/step',()=>this.steps.next()).done){");
    }
    if(path.endsWith('/src/menu/graphics.ts')){
      return code.replace('    const chunks=draw(ink);',`    canvas.modeAuditLabel=texture.name;
    const chunks=window.modeAudit.measure('canvas/'+texture.name,()=>draw(ink));`)
        .replace('    if(chunks)yield* chunks;', `    if(chunks){
      for(;;){
        const chunk=window.modeAudit.measure('canvas/'+texture.name,()=>chunks.next());
        if(chunk.done)break;
        yield;
      }
    }`)
        .replace('          texture.image=bitmap;', '          bitmap.modeAuditLabel=texture.name;texture.image=bitmap;');
    }
    if(path.endsWith('/src/menu/sprites.ts')){
      return code.replace('    draw(c);',`    this.canvas.modeAuditLabel=this.texture.name;
    window.modeAudit.measure('canvas/'+this.texture.name,()=>draw(c));`);
    }
    if (path.endsWith('/src/flow/modePreparation.ts')) {
      return code.replace('const step = steps.next();', "const step = window.modeAudit.measure('preparation/step', () => steps.next());")
        .replace('  try {', '  if(window.modeAudit.preparationHold)await window.modeAudit.preparationHold;\n  try {');
    }
    if (!path.endsWith('/src/app/play.ts')) return;
    const loop = 'renderer.setAnimationLoop(ms=>{if(!visualQA?.frozen)animate(ms);});';
    assert(code.includes(loop));
    if(probeCase==='caption')code=code.replace('show:showMenuVoice,priority:\'transition\',expires:voice.time+.7,valid,',
      'show:()=>{},priority:\'transition\',expires:voice.time+.7,valid,');
    if(probeCase==='skin')code=code.replace('  selectObjects(modes[mode].objects);','  /* Diagnostic keeps the already drawn skin. */');
    if(probeCase==='stereo')code=code.replace('    if(pendingWarmDraw?.lobby)drawLobbyBehindFade();',`
    if(measured==='opening'&&modePrepared&&!window.modeAudit.stereoWarmed){
      const original=objects;
      const visible=original.gloves.roots.map(root=>root.visible);
      window.modeAudit.stereoWarmed=true;
      selectObjects(modes[profile.mode==='sword'?'boxing':'sword'].objects);
      for(let hand=0;hand<2;hand++){
        const index=gripIndexFor(hand);
        if(index>=0){const root=objects.gloves.roots[hand];grips[index].add(root);root.visible=true;}
      }
      updateGloves();scene.updateMatrixWorld(true);
      window.modeAudit.measure('diagnostic/stereo-warm',drawLobbyBehindFade);
      selectObjects(original.id);
      for(let hand=0;hand<2;hand++)original.gloves.roots[hand].visible=visible[hand];
      updateGloves();
    }
    if(pendingWarmDraw?.lobby)drawLobbyBehindFade();`);
    return code.replace("if(lobbyReady&&measured==='lobby'&&renderer.xr.isPresenting&&modePrepared",
      "if(window.modeAudit.background&&lobbyReady&&measured==='lobby'&&renderer.xr.isPresenting&&modePrepared").replace(loop, `
for (const [name, fn] of Object.entries({
  rebuildSongList, selectObjects, selectMode, selectMenuMode, applyArt, glovePoseChanged, updateGloves, warmOtherModeStereo
})) {
  const timed = (...args) => window.modeAudit.measure(name, () => fn(...args));
  switch(name) {
    case 'rebuildSongList': rebuildSongList=timed; break;
    case 'selectObjects': selectObjects=timed; break;
    case 'selectMode': selectMode=timed; break;
    case 'selectMenuMode': selectMenuMode=timed; break;
    case 'applyArt': applyArt=timed; break;
    case 'glovePoseChanged': glovePoseChanged=timed; break;
    case 'updateGloves': updateGloves=timed; break;
    case 'warmOtherModeStereo': warmOtherModeStereo=timed; break;
  }
}
window.modeAudit.flow = () => flow.state;
window.modeAudit.state = () => ({
  interactive: flow.state==='lobby' && lobbyReady, mode:profile.mode, flow:flow.state,
  programs: renderer.info.programs.length, memory:{...renderer.info.memory},
  heap:performance.memory?.usedJSHeapSize,
  rgbaTextureBytes:window.modeAudit.textureBytes(),
  ready:typeof modePrepared==='undefined'?undefined:modePrepared,
  changing:typeof modeChanging==='undefined'?undefined:modeChanging,
  parallelCompile:!!renderer.getContext().getExtension('KHR_parallel_shader_compile')
});
window.modeAudit.hitGeometry = (hand=0) => {
  const start=menu?.punchTargets().find(target=>target.id==='start');
  if(!start)return;
  const point=menuAnchor.localToWorld(start.position.clone());
  const slot=gripIndexFor(hand);
  if(slot<0||!grips[slot].visible)return;
  const fist=gripFist(slot,hand,new T.Vector3());
  const base=new T.Vector3(),tip=new T.Vector3();
  objects.blades?.segment(hand,profile.bladeLength,base,tip);
  const front=menuHead.clone().sub(point).normalize();
  return {point,front,fist,base,tip,blade:!!objects.blades,targets:menu.punchTargets().map(target=>target.id)};
};
renderer.setAnimationLoop(ms=>{
  const audit=window.modeAudit,start=performance.now();
  if(!visualQA?.frozen)animate(ms);
  audit.frame(start,ms,performance.now()-start);
});`);
  },
};

function installAudit({ defaultLobby, background }) {
  window.WebSocket = class {
    static OPEN = 1;
    addEventListener() {}
    removeEventListener() {}
    send() {}
    close() {}
  };
  localStorage.setItem('vrgym.flow.opening', '1');
  localStorage.setItem('vrgym.flow.setup', '1');
  localStorage.setItem('vrgym.flow.voiceDay', new Date().toLocaleDateString('en-CA'));
  const profile = {
    mode: 'boxing', height: 175, reach: .68, environment: 'classic', coach: 'claude',
    voiceEnabled: true, lobbyMusicEnabled: defaultLobby,
  };
  const test = new URL(location.href).searchParams.get('profileTest');
  if(test==='fresh')localStorage.removeItem('vrgym.profile');
  else if(test!=='reload'){
    if(test==='unknown')profile.swordBlade='unknown';
    localStorage.setItem('vrgym.profile', JSON.stringify(profile));
  }
  const sections = [], frames = [], decodes = [], uploads = [], longTasks=[];
  if(PerformanceObserver.supportedEntryTypes.includes('longtask'))
    new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>({at:e.startTime,ms:e.duration})))).observe({type:'longtask'});
  const textureSizes = new Map(), bindings = new WeakMap();
  let interactive, lobbyAt, observing = false;
  const audit = window.modeAudit = {
    sections, frames, decodes, uploads, longTasks, background, styles:[],
    measure(name, fn) {
      if (!observing) return fn();
      const at = performance.now();
      try { return fn(); }
      finally { sections.push({ name, at, ms: performance.now() - at }); }
    },
    frame(at, xrAt, cpu) {
      if(lobbyAt===undefined&&audit.flow()==='lobby')lobbyAt=at;
      if (interactive === undefined && audit.state().interactive) interactive = at;
      frames.push({ at, xrAt, cpu });
      audit.drive?.(at);
    },
    get interactive() { return interactive; },
    get lobbyAt() { return lobbyAt; },
    observe() { observing = true; },
    textureBytes() { return [...textureSizes.values()].reduce((sum, size) => sum+size,0); },
  };
  for (const type of [WebGLRenderingContext, WebGL2RenderingContext]) {
    for(const name of ['activeTexture','bindTexture','deleteTexture','texStorage2D']){
      if(!Object.hasOwn(type.prototype,name))continue;
      const original=type.prototype[name];
      type.prototype[name]=function(...args){
        let state=bindings.get(this);
        if(!state){state={unit:this.TEXTURE0,textures:new Map()};bindings.set(this,state);}
        if(name==='activeTexture')state.unit=args[0];
        if(name==='bindTexture')state.textures.set(state.unit+'/'+args[0],args[1]);
        if(name==='deleteTexture')textureSizes.delete(args[0]);
        if(name==='texStorage2D'){
          const texture=state.textures.get(state.unit+'/'+args[0]);
          if(texture)textureSizes.set(texture,args[3]*args[4]*4*(args[0]===this.TEXTURE_CUBE_MAP?6:1));
        }
        return original.apply(this,args);
      };
    }
    for (const name of ['compileShader', 'linkProgram', 'bufferData', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'compressedTexImage2D']) {
      if (!Object.hasOwn(type.prototype, name)) continue;
      const original = type.prototype[name];
      type.prototype[name] = function (...args) {
        if (!observing) return original.apply(this, args);
        const at = performance.now();
        const result = original.apply(this, args);
        uploads.push({ name, at, ms: performance.now() - at, texture:args.at(-1)?.modeAuditLabel });
        return result;
      };
    }
  }
  const original = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (...args) {
    decodes.push({ at: performance.now(), bytes: args[0]?.byteLength });
    return original.apply(this, args);
  };
}

async function observeWindow(page, mode) {
  const start = await page.evaluate(mode => {
    const before = modeAudit.state(), at = performance.now();
    if(mode){performance.mark('audit/switch/'+mode);vrgym.menu().activate('mode/' + mode);}
    return { at, before };
  }, mode);
  await page.waitForFunction(at => modeAudit.frames.at(-1).at > at + 3000, start.at, { timeout: 45_000 });
  return page.evaluate(({ at, before }) => {
    const end = at + 3000, { frames, sections, decodes, uploads } = modeAudit;
    const range = list => list.filter(item => item.at >= at && item.at <= end);
    const intervals = frames.flatMap((frame, i) => i && frame.at >= at && frames[i - 1].at < end
      ? [{ ...frame, gap: frame.at - frames[i - 1].at, xrGap: frame.xrAt - frames[i - 1].xrAt }] : []);
    return { at, end, before, after: modeAudit.state(), intervals, sections:range(sections), decodes:range(decodes), uploads:range(uploads),
      urlMode:new URL(location.href).searchParams.get('mode'),savedMode:JSON.parse(localStorage.getItem('vrgym.profile')).mode };
  }, start);
}

async function styleChecks(page){
  await page.evaluate(()=>vrgym.menu().activate('mode/sword'));
  await page.waitForFunction(()=>modeAudit.state().mode==='sword'&&!modeAudit.state().changing);
  await page.evaluate(()=>{
    quest.controllers.left.position.set(-.76,1.05,-.38);
    quest.controllers.right.position.set(.76,1.05,-.38);
    vrgym.menu().showSettings('other');
  });
  await page.waitForFunction(()=>{
    const panel=vrgym.scene.getObjectByName('menu:settings-panel');
    return panel?.parent.visible&&vrgym.menu().view==='settings'&&panel.material.map.version>1;
  });
  const results=[];
  for(const expected of ['flame','beam']){
    const before=await page.evaluate(()=>({programs:modeAudit.state().programs,calls:modeAudit.styles.length,at:performance.now()}));
    await page.evaluate(()=>vrgym.menu().activate('setting/swordBlade/1'));
    await page.waitForFunction(before=>modeAudit.frames.at(-1).at>before.at+700,before);
    const after=await page.evaluate(before=>({
      programs:modeAudit.state().programs,style:JSON.parse(localStorage.getItem('vrgym.profile')).swordBlade,
      calls:modeAudit.styles.slice(before.calls), links:modeAudit.uploads.filter(u=>u.at>=before.at&&u.name==='linkProgram').length,
      meshes:modeAudit.saberMeshes?.(),
    }),before);
    const suffix=phase==='blade-style'?'':'-'+phase;
    await page.screenshot({path:`${directory}/settings-${expected}${suffix}.png`});
    results.push({before,after,expected});
  }
  return results;
}

async function profileChecks(context,errors){
  const page=await context.newPage();
  try{
    page.on('pageerror',error=>errors.push(error.stack));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.profile')));
    const results=[];
    for(const kind of ['fresh','on','off','missing','unknown','reload']){
      if(kind==='reload')await page.evaluate(()=>{
        const profile=JSON.parse(localStorage.getItem('vrgym.profile'));
        localStorage.setItem('vrgym.profile',JSON.stringify({...profile,swordBlade:'flame'}));
      });
      await page.goto(base+'/?env=classic&fx=low&prefetch=off&profileTest='+kind,{waitUntil:'commit'});
      try{await page.waitForFunction(()=>window.vrgym,undefined,{polling:100,timeout:25_000});}
      catch(error){throw Error(kind+': '+(await page.locator('#landing-status').textContent())+' '+errors.join('\n'),{cause:error});}
      const {swordBlade}=await read();
      results.push({kind,swordBlade});
    }
    return results;
  }finally{await page.close();}
}

async function guardChecks(page, mode) {
  const result = await page.evaluate(async mode => {
    const menu = vrgym.menu(), hand = quest.controllers.left;
    const starts = [];
    menu.on('start', song => starts.push({ at: performance.now(), song }));
    const frames = async count => {
      for (let i=0; i<count; i++) {
        await new Promise(resolve => { modeAudit.drive = () => { modeAudit.drive=undefined;resolve(); }; });
      }
    };
    const waitMode = async mode => {
      const deadline=performance.now()+15_000;
      while (modeAudit.state().mode !== mode || !modeAudit.hitGeometry()) {
        if(performance.now()>deadline)throw Error('No start target for '+mode);
        await frames(1);
      }
    };
    const overlap = () => {
      const geo = modeAudit.hitGeometry();
      const observed = geo.blade ? geo.base.clone().lerp(geo.tip,.55) : geo.fist;
      hand.position.set(hand.position.x + geo.point.x - observed.x,
        hand.position.y + geo.point.y - observed.y, hand.position.z + geo.point.z - observed.z);
      return geo;
    };
    // Calibrate in the destination mode, then return and switch with that pose already held.
    if (mode === 'sword') { menu.activate('mode/sword'); await waitMode('sword'); }
    const geometry = overlap();
    const inside = [hand.position.x,hand.position.y,hand.position.z];
    const other = mode === 'sword' ? 'boxing' : 'sword';
    hand.position.set(-.8,1.1,-.2);
    menu.activate('mode/' + other);
    await waitMode(other);
    hand.position.set(...inside);
    menu.activate('mode/' + mode);
    await waitMode(mode);
    const shown = performance.now();
    await frames(3);
    const observed = modeAudit.hitGeometry();
    const heldPoint = observed.blade ? observed.base.clone().lerp(observed.tip,.55) : observed.fist;
    const heldDistance = heldPoint.distanceTo(observed.point);
    while (performance.now() < shown+730) await frames(1);
    const heldStarts=starts.length;

    const direction = geometry.blade ? geometry.tip.clone().sub(geometry.base).cross(geometry.front).normalize() : geometry.front;
    const outside = inside.map((value,i)=>value+.6*direction.getComponent(i));
    hand.position.set(...outside);
    await frames(4);
    const stallStart=performance.now();
    while(performance.now()-stallStart<300){}
    hand.position.set(...inside);
    await frames(3);
    const stallStarts=starts.length;
    const hitch = modeAudit.frames.find(frame=>frame.at>=stallStart+300);
    const hitchIndex=modeAudit.frames.indexOf(hitch);
    const gap = hitch.at-modeAudit.frames[hitchIndex-1].at;

    hand.position.set(-.8,1.1,-.2);
    menu.activate('mode/' + other);
    await waitMode(other);
    hand.position.set(...inside);
    menu.activate('mode/' + mode);
    await waitMode(mode);
    const secondShown=performance.now();
    while(performance.now()<secondShown+700)await frames(1);
    const outsideAt=performance.now();
    hand.position.set(...outside);
    await frames(2);
    const strokeAt = performance.now();
    await new Promise(resolve => {
      modeAudit.drive = at => {
        const s=Math.max(0,.6-(at-strokeAt)*.002);
        hand.position.set(...inside.map((value,i)=>value+s*direction.getComponent(i)));
        if(s===0){modeAudit.drive=undefined;resolve();}
      };
    });
    for(let i=0;i<8&&!starts.length;i++)await frames(1);
    const strokeGaps=modeAudit.frames.flatMap((frame,i,all)=>i&&frame.at>=strokeAt&&frame.at<=strokeAt+400
      ?[frame.at-all[i-1].at]:[]);
    return { mode, targets:geometry.targets, heldDistance, heldStarts, stallStarts, gap, starts,
      outsideAt:outsideAt-secondShown,poseMovedAt:strokeAt-secondShown,strokeGaps,finalFlow:modeAudit.state().flow };
  }, mode);
  return result;
}

async function run(browser, rate, index) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.stack));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    cdp.on('Network.requestWillBeSent', request => requests.push({ at: request.wallTime * 1000, url: request.request.url }));
    const defaultLobby=phase==='after-default';
    await context.addInitScript(installAudit,{defaultLobby,background});
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const desktop=phase==='desktop';
    await page.goto(`${base}/?env=classic&fx=low&mode=boxing${defaultLobby?'':'&prefetch=off'}${desktop?'':'&emulate=quest&devui=0'}`, { waitUntil: 'commit' });
    const launch=page.getByRole('button',{name:desktop?'PC에서 미리보기':'VR 입장',exact:true});
    await launch.waitFor({timeout:75_000});
    await page.waitForFunction(desktop=>window.vrgym&&(desktop||window.quest),desktop,{timeout:60_000});
    await page.evaluate(() => {
      vrgym.renderer.xr.setFramebufferScaleFactor(.55);
      if(window.quest){
        quest.stereoEnabled = true;
        quest.position.set(0, 1.64, 0);
        for (const [hand, x] of [['left', -.48], ['right', .48]]) quest.controllers[hand].position.set(x, 1.22, -.30);
      }
      modeAudit.observe();
    });
    if(phase==='veil')await page.evaluate(()=>{
      modeAudit.preparationHold=new Promise(resolve=>{modeAudit.release=resolve;});
    });
    await launch.click({ timeout: 60_000 });
    await page.waitForFunction(() => modeAudit.interactive !== undefined, undefined, { timeout: 75_000 });
    await page.evaluate(() => {
      const menu = vrgym.menu();
      for (const name of ['activate', 'showSelect', 'refreshLobbySongs', 'setTargets', 'paint', 'requestPreview']) {
        const original = menu[name];
        menu[name] = (...args) => modeAudit.measure('menu/' + name, () => original.apply(menu, args));
      }
    });
    const trace=[];
    if(tracing){
      cdp.on('Tracing.dataCollected',event=>trace.push(...event.value));
      await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,gpu,viz,cc,v8,disabled-by-default-gpu.service'});
    }
    const windows = [], controls=[];
    let veil;
    if(phase==='veil'){
      await page.evaluate(()=>vrgym.menu().activate('mode/sword'));
      await page.waitForFunction(()=>modeAudit.state().changing&&modeAudit.frames.at(-1)?.at>modeAudit.interactive+140);
      veil=await page.evaluate(()=>({
        visible:vrgym.scene.getObjectByName('menu:mode-transition')?.visible,
        targets:vrgym.menu().punchTargets().length,hands:vrgym.objects.gloves.roots.map(root=>root.visible),
      }));
      await page.screenshot({path:`${directory}/veil.png`});
      await page.evaluate(()=>modeAudit.release());
      await page.waitForFunction(()=>modeAudit.state().mode==='sword'&&!modeAudit.state().changing);
      assert.deepEqual(veil,{visible:true,targets:0,hands:[false,false]});
    }
    if(phase==='visual'){
      await page.screenshot({path:`${directory}/boxing-lobby-start.png`});
      await page.waitForFunction(()=>performance.now()>=modeAudit.lobbyAt+5000);
      await page.screenshot({path:`${directory}/boxing-lobby-prepared.png`});
      await page.evaluate(()=>vrgym.menu().activate('mode/sword'));
      await page.waitForFunction(()=>modeAudit.state().mode==='sword'&&!modeAudit.state().changing);
      await page.waitForFunction(()=>vrgym.voice().trace.some(cue=>cue.situation==='mode_sword'),undefined,{timeout:10_000});
      await page.screenshot({path:`${directory}/sword-lobby-prepared.png`});
    }
    if(desktop){
      await page.evaluate(()=>vrgym.menu().activate('mode/sword'));
      await page.waitForFunction(()=>modeAudit.state().mode==='sword'&&!vrgym.renderer.xr.isPresenting);
    }
    const guard = checkGuard ? await guardChecks(page,index%2 ? 'boxing' : 'sword') : undefined;
    const style=checkStyle?await styleChecks(page):undefined;
    const profiles=checkStyle?await profileChecks(context,errors):undefined;
    if(rate>1&&!prepOnly&&!entryOnly)await page.waitForFunction(()=>performance.now()>=modeAudit.lobbyAt+2000,
      undefined,{timeout:75_000});
    for (let i = 0; rate > 1 && !prepOnly && !entryOnly && i < switchCount; i++) {
      const name = i % 2 === 0 ? 'sword' : 'boxing';
      controls.push(await observeWindow(page,null));
      const sample=await observeWindow(page,name);
      assert.equal(sample.after.mode, name);
      assert.equal(sample.urlMode,name);
      assert.equal(sample.savedMode,name);
      windows.push(sample);
    }
    if(tracing){
      const complete=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
      await cdp.send('Tracing.end');
      await complete;
      await writeFile(`${directory}/${phase}-x${rate}-${index}-timeline.json`,JSON.stringify({traceEvents:trace}));
    }
    if(prepOnly)await page.waitForFunction(()=>modeAudit.frames.at(-1).at>=modeAudit.lobbyAt+10_000,
      undefined,{timeout:45_000});
    const raw=windows.map(longest),control=controls.map(longest),excess=raw.map((ms,i)=>ms-control[i]);
    const firstDelta=raw.length>1?raw[0]-median(raw.slice(1)):null;
    const result = { rate, index, errors, windows, controls, raw, control, excess, firstDelta, requests, guard, veil, style, profiles, ...await page.evaluate(() => ({
      timeOrigin: performance.timeOrigin, interactive: modeAudit.interactive, lobbyAt:modeAudit.lobbyAt, state: modeAudit.state(),
      frames: modeAudit.frames, preparation:modeAudit.sections.filter(item=>item.name==='preparation/step'||item.name==='lobby-preparation/step'),
      uploads:modeAudit.uploads,longTasks:modeAudit.longTasks,
      lobbySections:modeAudit.sections.filter(item=>item.at>=modeAudit.lobbyAt&&item.at<=modeAudit.lobbyAt+10_000),
      entrySections: modeAudit.sections.filter(item => item.at < modeAudit.interactive), voice:vrgym.voice(),
    })) };
    if(prepOnly){
      const gaps=result.frames.flatMap((frame,i)=>i&&result.frames[i-1].at>=result.lobbyAt&&frame.at<=result.lobbyAt+10_000
        ?[{at:frame.at,gap:frame.at-result.frames[i-1].at}]:[]);
      const preparation=result.preparation.filter(step=>step.name==='lobby-preparation/step');
      const touched=gaps.filter(({at,gap})=>preparation.some(step=>step.at>=at-gap&&step.at<at));
      result.background={median:median(gaps.map(frame=>frame.gap)),max:Math.max(...gaps.map(frame=>frame.gap)),
        maxAfterStep:touched.length?Math.max(...touched.map(frame=>frame.gap)):null,frames:gaps.length,steps:preparation.length};
    }
    await writeFile(`${directory}/${phase}-x${rate}-${index}.json`, JSON.stringify(result));
    console.log(JSON.stringify({ rate, index, interactive: result.interactive, errors, guard, veil, style,profiles,
      raw, control, excess, firstDelta,
      background:result.background,firstAfterLobby:windows.length?windows[0].at-result.lobbyAt:null,
      backgroundSteps:result.preparation.filter(item=>item.name==='lobby-preparation/step').length,
      backgroundMaxStep:Math.max(0,...result.preparation.filter(item=>item.name==='lobby-preparation/step').map(item=>item.ms)),
      programs: windows.map(window => [window.before.programs, window.after.programs]),
      requests: windows.map(window => requests.filter(request => request.at >= result.timeOrigin+window.at && request.at <= result.timeOrigin+window.end).length),
      decodes: windows.map(window => window.decodes.length), memory: result.state.memory }));
    if(checkGuard||phase==='veil'||desktop||checkStyle)assert.deepEqual(errors,[]);
    return result;
  } finally {
    await context.close();
  }
}

await withCaptureLock(process.cwd(), async () => {
  await mkdir(directory, { recursive: true });
  const server = await createServer({ plugins: [probes], server: { host: '127.0.0.1', port, strictPort: true, ws: false } });
  try {
    await server.listen();
    const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
      '--enable-precise-memory-info',
    ] });
    try {
      const results=[];
      for (const [index, rate] of matrix.entries()) results.push(await run(browser, rate, index + 1));
      if(checkGuard&&results.some(({guard})=>guard.heldDistance>=.04||guard.heldStarts>0||
          guard.stallStarts>0||guard.gap<300||guard.starts.length!==1))process.exitCode=1;
      if(checkStyle&&results.some(({style,profiles})=>style.some(({before,after,expected})=>
        before.programs!==after.programs||after.links||after.style!==expected||after.calls.join()!==expected)||
        profiles.some(({kind,swordBlade})=>
          swordBlade!==(kind==='reload'?'flame':'beam'))))process.exitCode=1;
      if(phase.startsWith('after')||phase.startsWith('blade-switch')){
        const failed=results.some(result=>result.errors.length ||
          result.rate>1&&(Math.abs(result.firstDelta)>20||result.excess.some(ms=>Math.abs(ms)>20))||result.windows.some(window=>
          window.before.programs!==window.after.programs || window.uploads.some(upload=>upload.name==='linkProgram') ||
          window.decodes.length || result.requests.some(request=>request.at>=result.timeOrigin+window.at && request.at<=result.timeOrigin+window.end)));
        if(failed)process.exitCode=1;
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});
