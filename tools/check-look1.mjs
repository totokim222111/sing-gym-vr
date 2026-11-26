import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';

const out = 'tools/shots/look1';
const base = 'http://127.0.0.1:5187';
const environments = ['lake', 'coast', 'isles'];
const levels = ['high', 'mid', 'low'];
const before = process.argv.includes('--before');
const autoplay = process.argv.includes('--autoplay');
const budget = process.argv.includes('--budget');
const hardware = process.argv.includes('--hardware');
const roundC = process.argv.includes('--round-c');
const roundB = roundC || process.argv.includes('--round-b');
const prefix = roundC ? 'c-' : roundB ? 'b-' : '';
const snapshot = before ? (roundB ? 'look1b-before' : 'look1-before') : process.argv.find(arg=>arg.startsWith('--snapshot='))?.slice(11);
const errors = [];
await mkdir(out, {recursive: true});
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-gl=angle', '--autoplay-policy=no-user-gesture-required',
    ...(hardware ? ['--enable-gpu', '--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
  ],
});

async function open(env, fx, playing = false, source = snapshot) {
  const page = await browser.newPage({viewport: playing ? {width: 600, height: 400} : {width: 1200, height: 675}});
  page.setDefaultTimeout(90000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  await page.routeWebSocket('ws://127.0.0.1:5187/**', socket => socket.send('{"type":"connected"}'));
  const entry = source ? `/.local/${source}/src/app/play.ts` : '/src/app/play.ts';
  if (source) await page.route('**/play.html?*', async route => {
    const response = await route.fetch();
    await route.fulfill({response, body: (await response.text()).replace('/src/app/play.ts', entry)});
  });
  await page.route(url => url.pathname === entry, async route => {
    const response = await route.fetch();
    const source = await response.text();
    assert(source.includes('renderer.setAnimationLoop((ms) => {'));
    await route.fulfill({response, body: source.replace('renderer.setAnimationLoop((ms) => {',
      'renderer.setAnimationLoop(window.__lookFrame = (ms) => {')});
  });
  await page.goto(`${base}/play.html?art=legacy&env=${env}&fx=${fx}&ui=screen&housing=gem&${playing ? 'autoplay=1' : 'demo=ui'}`, {waitUntil:'domcontentloaded', timeout:90000});
  await page.waitForFunction(() => window.vrgym && window.__lookFrame);
  await page.evaluate(() => Promise.all([window.vrgym.environment().ready, window.vrgym.ui().ready]));
  return page;
}

async function capture(page, view) {
  await page.addStyleTag({content: 'html,body,main,#stage { width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;overflow:hidden!important; } #controls,#stage header { display:none!important; }'});
  return page.evaluate(async ({view,roundB,roundC}) => {
    const a = window.vrgym;
    const demo = a.demo();
    const front = view === 'front';
    const side = view === 'side45';
    const guard = view === 'guard';
    const setup = () => {
      a.camera.aspect = 16 / 9;
      a.camera.fov = front || side || guard ? 64 : roundC ? 52 : 48;
      if (front) {
        a.camera.position.set(0, 1.6, 0);
        a.camera.lookAt(0, .92, -9);
      } else if (side) {
        a.camera.position.set(1.9, 1.74, .2);
        a.camera.lookAt(-.2, 1.26, -1.9);
      } else if (guard) {
        a.camera.position.set(0, 1.6, 0);
        a.camera.lookAt(0, 1.05, -4.9);
      } else if (roundB) {
        a.camera.position.set(.34, 1.54, -.44);
        a.camera.lookAt(roundC?-.32:-.36, 1.37, -1.70);
      } else {
        a.camera.position.set(.24, 1.59, -.12);
        a.camera.lookAt(-.36, 1.37, -1.70);
      }
      a.camera.updateProjectionMatrix();
      a.camera.updateMatrixWorld(true);
    };
    const scale = 1.75;
    const beatZ = -1;
    const edge = beatZ - .7;
    // Original trajectory travels at (22 + beatZ) / 1.7 m/s.
    const put = (i, hand, dir, x, y, z) => {
      const age = (z + 22) * 1.7 / (22 + beatZ);
      a.objects.targets.put(i, {k: 'punch', t: 29, b: 58, hand, dir, row: 'mid', col: 0}, x, y, z, age, 0, 0, 22 + beatZ, false, scale);
    };
    if (!window.__lookHead) {
      const begin = a.objects.targets.begin.bind(a.objects.targets);
      a.objects.targets.begin = (t, phase) => begin(t, phase, 0, 1.6, 0);
      window.__lookHead = true;
    }
    demo.seek(3.62);
    a.objects.gloves.roots.forEach((root,i)=>{
      if(guard){
        a.scene.add(root);
        a.metrics.track(root,'objects');
        root.position.set(i===0?-.268:.264,i===0?1.32:1.35,i===0?-.63:-.59);
        root.rotation.set(0,i===0?-.10:.10,i===0?-.98:.98);
      }
      root.visible=guard;
    });
    demo.populate = () => {
      put(0, 'L', 'F', -.36, 1.37, view === 'unready' ? edge - .014 : edge + .014);
      put(1, 'R', 'UL', .52, 1.50, -3.28);
      put(2, 'L', 'UR', -.68, 1.19, -6.4);
      put(3, 'R', 'F', .72, 1.60, -9.6);
      if (front || side || guard) a.objects.bodies.put(4, {k:'step',t:4.25,b:8,side:'L'}, 3.62);
      if(guard){
        a.objects.gloves.align(0,a.camera.position.clone().set(.40,-.29,-1).normalize());
        a.objects.gloves.align(1,a.camera.position.clone().set(-.42,-.24,-1).normalize());
      }
    };
    a.renderer.setSize(1200, 675, false);
    setup();
    a.renderer.setAnimationLoop(null);
    await new Promise(resolve => requestAnimationFrame(() => {
      window.__lookFrame(roundB?28130:28050);
      requestAnimationFrame(resolve);
    }));
    const s = a.snapshot();
    return {calls:s.calls, triangles:s.triangles, layers:s.layerMetrics.current,
      colorSpace:a.renderer.outputColorSpace, toneMapping:a.renderer.toneMapping, foveation:a.renderer.xr.getFoveation()};
  }, {view,roundB,roundC});
}

async function startAutoplay(page) {
  await page.waitForSelector('input[name=song]');
  await page.getByLabel('보통', {exact:true}).check();
  await page.getByRole('button', {name:'데스크톱 시작', exact:true}).click();
  await page.waitForFunction(() => window.vrgym.snapshot().phase === 'playing', null, {timeout:45000});
}

async function samplePlay(page) {
  return page.evaluate(async roundB => {
    const a = window.vrgym, audio = a.audio(), renderer = a.renderer;
    a.renderer.setAnimationLoop(null);
    let time = a.engine().time;
    const initial = time, baseClock = audio.ctx.currentTime;
    await audio.ctx.suspend();
    if(roundB)a.objects.gloves.roots.forEach((root,i)=>{
      a.scene.add(root);a.metrics.track(root,'objects');root.visible=true;
      root.position.set(i===0?-.245:.245,1.32,-.56);
      root.rotation.set(-1.5,0,i===0?-.88:.88);
    });
    audio.time = () => time;
    Object.defineProperty(audio.ctx, 'currentTime', {get:() => baseClock + time - initial});
    // Scissoring keeps the live visibility checks and draw submissions.
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    const frames = Math.ceil((a.engine().chart.duration - initial) * 36) + 1;
    let calls = 0, triangles = 0, callTime = 0, triangleTime = 0;
    for (let step = 1; step <= frames; step++) {
      time = initial + step / 36;
      window.__lookFrame((baseClock + time - initial) * 1000);
      const sample = renderer.info.render;
      if (a.engine().chart.duration <= time) break;
      if (sample.calls > calls) { calls = sample.calls; callTime = time; }
      if (sample.triangles > triangles) { triangles = sample.triangles; triangleTime = time; }
      if (step % 120 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    const s = a.snapshot(), shaders = [];
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const seen = new Set();
    for (const [layer, root] of [['environment', a.environment().root], ['objects', a.objects.root], ...a.objects.gloves.roots.map(root=>['gloves',root])]) {
      root.traverse(o => {
        for (const material of o.material ? [o.material].flat() : []) {
          if (seen.has(material) || !material.isShaderMaterial) continue;
          seen.add(material);
          const reads = material.fragmentShader.match(/\btexture(?:2D|Grad|Lod)?\s*\(/g)?.length ?? 0;
          shaders.push({layer, name:o.name || o.geometry.type, reads});
        }
      });
    }
    return {calls, triangles, callTime, triangleTime, frames, gpu, result:s.result, counts:s.counts, shaders};
  }, roundB);
}

async function readinessComparison() {
  const page = await browser.newPage({viewport:{width:1440,height:440}});
  const [unready, ready] = await Promise.all(['off','on'].map(mode => readFile(`${out}/ready-${mode}.png`, 'base64')));
  await page.setContent(`<style>
    *{box-sizing:border-box}body{margin:0;background:#18213a;color:#fff;font:600 16px system-ui}
    main{display:grid;grid-template-columns:1fr 1fr;gap:4px}figure{margin:0;overflow:hidden}
    img{display:block;width:720px;height:405px}figcaption{padding:6px 14px}
    </style><main><figure><img src="data:image/png;base64,${unready}"><figcaption>판정 구간 진입 전</figcaption></figure>
    <figure><img src="data:image/png;base64,${ready}"><figcaption>판정 구간 진입 후</figcaption></figure></main>`);
  await page.locator('main').screenshot({path:`${out}/ready-comparison.png`});
  await page.close();
}

async function orbComparison(){
  const page=await browser.newPage({viewport:{width:1440,height:440}});
  const [base,updated]=await Promise.all(['before','after'].map(mode=>readFile(`${out}/b-${mode}-lake-high-close.png`,'base64')));
  await page.setContent(`<style>
    *{box-sizing:border-box}body{margin:0;background:#18213a;color:#fff;font:600 16px system-ui}
    main{display:grid;grid-template-columns:1fr 1fr;gap:4px}figure{margin:0;overflow:hidden}
    img{display:block;width:720px;height:405px}figcaption{padding:6px 14px}
    </style><main><figure><img src="data:image/png;base64,${base}"><figcaption>LOOK-1</figcaption></figure>
    <figure><img src="data:image/png;base64,${updated}"><figcaption>LOOK-1b</figcaption></figure></main>`);
  await page.locator('main').screenshot({path:`${out}/b-orb-comparison.png`});
  await page.close();
}

const colorEditions = ['LOOK-1', 'LOOK-1b', 'LOOK-1c'];

async function colorMeasurements(page, image) {
  await page.evaluate(async () => {
    const a = window.vrgym, shell = a.objects.root.getObjectByName('orb-housing');
    const mask = shell.material.clone();
    mask.vertexShader = 'flat out int orbId;\n' + mask.vertexShader.replace('void main() {', 'void main() { orbId = gl_InstanceID;');
    mask.fragmentShader = `
      flat in int orbId;
      varying float vSurface;
      void main() {
        if (orbId > 1 || (vSurface > 7.5 && vSurface < 8.5)) discard;
        bool housing = vSurface < .5 || (vSurface > 2.5 && vSurface < 4.5) || (vSurface > 5.5 && vSurface < 7.5);
        bool lens = vSurface > 4.5 && vSurface < 5.5;
        gl_FragColor = vec4(orbId == 0 ? 1. : 0., housing ? 1. : lens ? .5 : 0., orbId == 1 ? 1. : 0., 1.);
      }`;
    const previous = shell.material, objectLayer = shell.layers.mask, cameraLayer = a.camera.layers.mask;
    shell.material = mask;
    shell.layers.set(15);
    a.camera.layers.set(15);
    await new Promise(resolve => requestAnimationFrame(() => {
      a.renderer.clear();
      a.renderer.render(a.scene, a.camera);
      requestAnimationFrame(resolve);
    }));
    shell.material = previous;
    shell.layers.mask = objectLayer;
    a.camera.layers.mask = cameraLayer;
    mask.dispose();
  });
  const silhouette = await page.locator('#stage canvas').screenshot();
  return page.evaluate(async ({image, silhouette}) => {
    async function pixels(png) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    const [color, mask] = await Promise.all([pixels(image),pixels(silhouette)]);
    const totals = ['mint','coral'].map(hand=>({hand, housing:{v:0,s:0,n:0}, orb:{v:0,s:0,n:0}, lens:[]}));
    const stride = mask.width * 4;
    for(let i = stride; i < mask.data.length - stride; i+=4){
      const red = mask.data[i], blue = mask.data[i+2];
      const hand = red === 255 && blue === 0 ? 0 : red === 0 && blue === 255 ? 1 : -1;
      if(hand<0)continue;
      const max=Math.max(color.data[i],color.data[i+1],color.data[i+2]);
      const min=Math.min(color.data[i],color.data[i+1],color.data[i+2]);
      const v=max/255*100,s=max>0?(max-min)/max*100:0;
      const result=totals[hand];
      result.orb.v+=v;result.orb.s+=s;result.orb.n++;
      const surface=mask.data[i+1];
      if(surface===127||surface===128)result.lens.push(v);
      // Avoid counting antialiased boundaries or color from the neighboring lens.
      if([0,-4,4,-stride,stride].every(offset=>mask.data[i+offset]===red&&mask.data[i+offset+1]===255&&mask.data[i+offset+2]===blue)){
        result.housing.v+=v;result.housing.s+=s;result.housing.n++;
      }
    }
    return totals.map(({hand,housing,orb,lens})=>({hand,lensV95:lens.sort((a,b)=>a-b)[Math.floor(lens.length*.95)]??null,
      ...Object.fromEntries(Object.entries({housing,orb}).map(([key,{v,s,n}])=>[key,{v:v/n,s:s/n,pixels:n}]))}));
  }, {image:image.toString('base64'),silhouette:silhouette.toString('base64')});
}

async function colorComparisons(){
  const sources=['look1b-before','look1b-after',null], runs=[];
  const boards={close:[],guard:[]};
  let unready;
  for(const [i,source] of sources.entries()){
    const page=await open('lake','high',false,source);
    for(const view of ['guard','close']){
      await capture(page,view);
      const image=await page.locator('#stage canvas').screenshot({path:`${out}/c-${i+1}-${view}.png`});
      boards[view].push(image.toString('base64'));
      if(view==='close')runs.push({version:colorEditions[i],colors:await colorMeasurements(page,image)});
    }
    if(i===2){
      await capture(page,'unready');
      const image=await page.locator('#stage canvas').screenshot();
      unready=(await colorMeasurements(page,image))[0].lensV95;
    }
    await page.close();
  }
  const page=await browser.newPage({viewport:{width:1800,height:380}});
  for(const [view,frames] of Object.entries(boards)){
    await page.setContent(`<style>
      *{box-sizing:border-box}body{margin:0;background:#18213a;color:#fff;font:600 16px system-ui}
      main{display:grid;grid-template-columns:repeat(3,1fr);gap:3px}figure{margin:0;overflow:hidden}
      img{display:block;width:100%;height:auto}figcaption{padding:8px 14px}
      </style><main>${frames.map((img,i)=>`<figure><img src="data:image/png;base64,${img}"><figcaption>${colorEditions[i]}</figcaption></figure>`).join('')}</main>`);
    await page.locator('main').screenshot({path:`${out}/c-${view==='close'?'orb':'guard'}-comparison.png`});
  }
  await page.close();
  await writeFile(`${out}/c-colors.json`,JSON.stringify({metric:'mean pixel HSV value and saturation, percent, sRGB PNG',runs,unreadyLensV95:unready,errors},null,2));
  for(const run of runs)for(const {hand,housing,orb} of run.colors){
    assert(housing.pixels>3000&&orb.pixels>housing.pixels);
    console.log(run.version,hand,'housing',housing.v.toFixed(2),housing.s.toFixed(2),'orb',orb.v.toFixed(2),orb.s.toFixed(2));
  }
  for(let i=0;i<2;i++)assert(runs[2].colors[i].housing.v>=runs[0].colors[i].housing.v);
  assert(Number.isFinite(unready)&&runs[2].colors[0].lensV95>unready+12);
}

try {
  if (budget) {
    const runs = [];
    const path = `${out}/${prefix}${before ? 'before-' : ''}budget.json`;
    for (const env of environments) for (const fx of levels) {
      const page = await open(env, fx, true);
      await startAutoplay(page);
      const s = await samplePlay(page);
      runs.push({env, fx, ...s});
      console.log('예산', env, fx, s.calls, s.triangles, s.result?.accuracy);
      await writeFile(path, JSON.stringify({sampleHz:36, glovesVisible:roundB, runs, errors}, null, 2));
      assert.equal(s.result?.accuracy, 100);
      assert.equal(s.result.partial, false);
      await page.close();
    }
    if (!before) for (const s of runs) {
      assert(s.calls <= 70 && s.triangles <= 80000, `${s.env} ${s.fx}: ${s.calls} draws / ${s.triangles} triangles`);
    }
  } else if (autoplay) {
    const page = await open('lake', 'high', true);
    await startAutoplay(page);
    console.log('자동 플레이 시작');
    await page.waitForFunction(() => window.vrgym.snapshot().phase === 'results', null, {timeout:180000});
    const result = await page.evaluate(() => window.vrgym.snapshot());
    await writeFile(`${out}/${prefix}autoplay.json`, JSON.stringify({result, errors}, null, 2));
    assert.equal(result.result.accuracy, 100);
    assert.equal(result.result.partial, false);
    console.log('자동 플레이 완주', result.peakCalls, result.peakTriangles);
  } else if(roundC){
    await colorComparisons();
  } else {
    const captures = [];
    const edition = before ? 'before' : 'after';
    for (const env of environments) for (const fx of levels) {
      const page = await open(env, fx);
      for (const view of fx === 'mid' ? ['front'] : roundB ? ['front','close','side45','guard'] : ['front','close','side45']) {
        const measurement = await capture(page, view);
        const path = `${prefix}${edition}-${env}-${fx}-${view}.png`;
        if (fx !== 'mid') await page.locator('#stage canvas').screenshot({path: `${out}/${path}`});
        captures.push({env, fx, view, ...measurement});
      }
      if (!roundB && !before && env === 'lake' && fx === 'high') {
        await capture(page, 'unready');
        await page.locator('#stage canvas').screenshot({path:`${out}/ready-off.png`});
        await capture(page, 'close');
        await page.locator('#stage canvas').screenshot({path:`${out}/ready-on.png`});
      }
      await page.close();
      console.log(edition, env, fx, JSON.stringify(captures.slice(-1)[0]));
    }
    await writeFile(`${out}/${prefix}${edition}.json`, JSON.stringify({captures, errors}, null, 2));
    if (!before) await (roundB ? orbComparison() : readinessComparison());
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
