import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const output = 'tools/shots/rig8';
const origin = 'http://127.0.0.1:5209';
const names = { chatjip:'지피짱', gemhwang:'젬짱', grok:'그록짱', deepseek:'딥시크짱', claude:'클로드짱' };
const signature = {
  chatjip:['말없이 엄지 척','signatureA',.65], gemhwang:['눈가 브이','signatureB',.64],
  grok:['덤벼','signatureB',.41], deepseek:['두 손 모으기','signatureB',.65],
  claude:['안경 고치기','signatureA',.65],
};
const browser = await chromium.launch({channel:'chrome',args:['--use-angle=d3d11']});
const errors = [];
const waves = [], calls = [];
try {
  await mkdir(output,{recursive:true});
  const report = JSON.parse(await readFile(output+'/ratios.json','utf8'));
  const page = await browser.newPage({viewport:{width:1280,height:860},deviceScaleFactor:1});
  page.setDefaultTimeout(120000);
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  const sheet = await browser.newPage({deviceScaleFactor:1});
  async function render(file, html) {
    await sheet.setContent('<meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#243238;color:#f2f7f5;font:600 16px system-ui}main{display:inline-block;padding:10px}table{border-spacing:8px 5px}td,th{text-align:center;padding:0}img{display:block;margin:auto}th{white-space:nowrap}small{font-size:13px}</style><main>'+html+'</main>');
    await sheet.evaluate(()=>Promise.all([...document.images].map(im=>im.decode())));
    await sharp(await sheet.locator('main').screenshot()).webp({lossless:true}).toFile(output+'/'+file+'.webp');
  }
  const img = url => '<img src="'+url+'">';
  for (const [id,name] of Object.entries(names)) {
    const samples = [['인사','greet',.64],['검지 경고','warn',.62],['엄지 칭찬','praise',.72],['주먹 응원','cheer',.56],['마무리','finish',.94],signature[id]];
    if(id==='grok') samples.push(['덤벼 · 접기','signatureB',.65]);
    const studio = [];
    const faces = [];
    for (const before of [true,false]) {
      const route = '**/assets/coach/'+id+'/rig/*';
      if (before) await page.route(route,async r=>{
        const file=new URL(r.request().url()).pathname.split('/').pop();
        await r.fulfill({body:await readFile('.local/rig7-backup/'+id+'/'+file),contentType:file.endsWith('.json')?'application/json':'image/webp'});
      });
      await page.goto(origin+'/coach-rig-lab.html?coach='+id,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>!!window.rigStudio);
      const neutral = await page.evaluate(()=>rigStudio.sample({}));
      const frame = sharp(Buffer.from(neutral.split(',')[1],'base64'));
      const {width,height} = await frame.metadata();
      // This registered rectangle includes forehead, both eyes, nose, cheeks and chin.
      const face = await frame.extract({left:Math.floor(width*.23), top:Math.floor(height*.16),
        width:Math.ceil(width*.55), height:Math.ceil(height*.46)}).ensureAlpha().raw().toBuffer();
      faces.push(face);
      studio.push(await page.evaluate(({samples,before})=>samples.map(([,motion,age])=>
        rigStudio.sample(before && motion==='cheer'?{wave:0}: {},motion,age)),{samples,before}));
      if(before) await page.unroute(route);
    }
    let changed = 0;
    for (let i=0;i<faces[0].length;i+=4)
      if(faces[0].readUInt32LE(i)!==faces[1].readUInt32LE(i)) changed++;
    report[id].studioFace = {comparedPixels:faces[0].length/4,changedPixels:changed};
    assert.equal(changed,0,id+' studio face changed');
    await render('compare-'+id,'<table><thead><tr><th>'+name+'</th><th>이전</th><th>RIG-8</th></tr></thead><tbody>'+
      samples.map(([label],i)=>'<tr><th>'+label+'</th><td>'+img(studio[0][i])+'</td><td>'+img(studio[1][i])+'</td></tr>').join('')+'</tbody></table>');
    waves.push(studio[1][0]);
    await page.goto(origin + '/play.html?ui=screen&env=lake&mood=night&demo=ui&coach=' + id,
      {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.vrgym?.ui().diagnostics().rig === 'ready');
    await page.evaluate(async () => {
      await Promise.all([vrgym.environment().ready, vrgym.artReady]);
      vrgym.demo().seek(2.42);
    });
    await page.waitForFunction(() => vrgym.ui().portrait.mesh.visible);
    const call = await page.evaluate(entries => {
      const { camera, renderer, scene } = vrgym;
      const ui = vrgym.ui();
      const t = vrgym.demo().time;
      const mesh = ui.portrait.mesh;
      const canvas = renderer.domElement;
      const { clientWidth, clientHeight } = canvas;
      scene.updateMatrixWorld();
      const projected = (x, y) => {
        const p = mesh.position.clone().set(x, y, 0);
        mesh.localToWorld(p).project(camera);
        return [(p.x + 1) * clientWidth / 2, (1 - p.y) * clientHeight / 2];
      };
      const half = mesh.material.uniforms.framing.value.z;
      const corners = [[-half, -.5], [-half, .5], [half, -.5], [half, .5]].map(([x, y]) => projected(x, y));
      const left = Math.floor(Math.min(...corners.map(p => p[0])));
      const top = Math.floor(Math.min(...corners.map(p => p[1])));
      const width = Math.ceil(Math.max(...corners.map(p => p[0]))) - left;
      const height = Math.ceil(Math.max(...corners.map(p => p[1]))) - top;
      const crop = document.createElement('canvas');
      crop.width = width;
      crop.height = height;
      const ctx = crop.getContext('2d');
      const images = [];
      ui.actor.idle = false;
      const sx = canvas.width / clientWidth;
      const sy = canvas.height / clientHeight;
      for (const [pose, motion, age] of entries) {
        ui.actor.reset();
        for (const key of Object.keys(ui.actor.controls)) delete ui.actor.controls[key];
        Object.assign(ui.actor.controls, pose);
        if (motion) {
          ui.actor.play(motion, t - age);
          for (let step = 0; step < age; step += 1 / 72) ui.actor.update(t - age + step);
        }
        ui.update(t, 0);
        if (mesh.material.uniforms.framing.value.x > 1.05)
          throw Error('Call layout cropped a raised arm in '+motion);
        renderer.render(scene, camera);
        ctx.drawImage(canvas, left * sx, top * sy, width * sx, height * sy, 0, 0, width, height);
        images.push(crop.toDataURL('image/png'));
      }
      return { width, height, images };
    }, samples.map(([,motion,age]) => [{}, motion, age]));
    calls.push(call.images);
    report[id].callSize = [call.width,call.height];
    console.log(id, 'studio and game', call.width, call.height);
  }
  await render('wave-sheet','<table><tr>'+Object.values(names).map(n=>'<th>'+n+'</th>').join('')+'</tr><tr>'+waves.map(u=>'<td>'+img(u)+'</td>').join('')+'</tr></table>');
  await render('call-size','<table><tr><th></th>'+['인사','경고','칭찬','응원','마무리','고유 동작','접기'].map(s=>'<th>'+s+'</th>').join('')+'</tr>'+calls.map((row,i)=>'<tr><th>'+Object.values(names)[i]+'</th>'+row.map(u=>'<td>'+img(u)+'</td>').join('')+'</tr>').join('')+'</table>');
  assert.deepEqual(errors,[]);
  await writeFile(output+'/ratios.json',JSON.stringify(report,null,2)+'\n');
  console.log('Studio and game console errors:',errors.length);
} finally {
  await browser.close();
}
