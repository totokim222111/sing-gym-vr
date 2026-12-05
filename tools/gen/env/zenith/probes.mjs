// Capture with the project's isolated browser and port 5441 under the shared
// capture lock. "bake" is offline: retain the authored probe and add only the
// difference attributable to the new sky, convolved at each GGX roughness.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import sharp from 'sharp';
import { hudGlyphs } from '../../../voice/glyphs.ts';
import { withCaptureLock } from './capture-lock.mjs';
import { picture } from '../env1-browser.mjs';
import { bakeProbe } from '../mirror/probe.mjs';

const out = '.local/review/zenith/reflections';
const framing = {lake:[-6,0],mirror:[5,5],inverted:[17,-8],clockwork:[6,-7],geode:[10,-26],
  ringworld:[16,18],abyss:[-4,0],aurora:[4,0],classic:[0,0],ruins:[0,0],coast:[-6,0],horizon:[0,0],threemoons:[33,0]};
const moods=JSON.parse(await readFile('src/environments/zenithProbes.json','utf8'));
const ids=process.argv.slice(3);
for(const id of ids)assert(Object.hasOwn(moods,id),'Unknown place '+id);
const selected=ids.length?ids:Object.keys(moods);
const faces = [[0, 0], [-90, 0], [180, 0], [90, 0], [0, 90], [0, -90]];
const paths = ['old', 'cap'];

async function capture() {
  if (process.platform === 'win32') assert(spawn[Symbol.for('codex.isolatedChromium')], 'BrowserStation preload required');
  const server = await createServer({configFile:false, appType:'mpa', plugins:[hudGlyphs()],
    resolve:{alias:{'@rig2d':resolve('packages/rig2d/src')}}, logLevel:'error',
    server:{port:5441,strictPort:true,host:'127.0.0.1',hmr:false,watch:null}});
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page = await browser.newPage({viewport:{width:960,height:540}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {if(message.type()==='error') errors.push(message.text());});
    // Sample both skies against the same probe, including when rebaking later.
    await page.route(/\/environments\/[^/]+\/probe-zenith(-night)?\.png/, route => {
      const url = new URL(route.request().url());
      const original = url.pathname === '/environments/lake/probe-zenith.png'
        ? '/environments/probes/lake.png' : url.pathname.replace('-zenith','');
      return route.fulfill({path:join('public',original),contentType:'image/png'});
    });
    for (const id of selected) for (const sky of paths) {
      const [pitch,yaw]=framing[id];
      await page.goto(`http://127.0.0.1:5441/play.html?env=${id}&sky=${sky}&mood=day&fx=high`);
      await page.waitForFunction(() => window.vrgym && document.querySelector('input[name=song]'));
      await page.evaluate(async () => {
        await Promise.all([vrgym.environment().ready,vrgym.artReady,vrgym.ui().ready]);
        vrgym.renderer.setAnimationLoop(null);
      });
      for (const mood of moods[id]) {
        const dir = join(out,id,mood,sky);
        await mkdir(dir,{recursive:true});
        await page.evaluate(m => {vrgym.scene.userData.mood=m;},mood);
        for (const [i,[yaw,pitch]] of faces.entries()) {
          const frame = await picture(page,{width:256,height:256,fov:90,yaw,pitch,mode:'landscape'});
          await writeFile(join(dir,i+'.png'),Buffer.from(frame.bytes,'base64'));
        }
        const thumb=await picture(page,{width:960,height:540,pitch,yaw,mode:'landscape'});
        await sharp(Buffer.from(thumb.bytes,'base64')).resize(512,288).png().toFile(join(dir,'thumb.png'));
      }
      console.log(id,sky);
    }
    assert.deepEqual(errors,[]);
    await page.close();
  } finally {
    try {await browser?.close();} finally {await server.close();}
  }
}

async function bake() {
  for (const id of selected) for (const mood of moods[id]) {
    const dir=join(out,id,mood), suffix=mood==='night'?'-night':'';
    const art=join('public/environments',id);
    const original=id==='lake'&&mood==='day'?'public/environments/probes/lake.png':join(art,'probe'+suffix+'.png');
    const source=await sharp(original).raw().toBuffer();
    const maps=[];
    for(const sky of paths){
      const photos=await Promise.all(faces.map((_,i)=>readFile(join(dir,sky,i+'.png'))));
      const file=join(dir,sky,'ggx.png');
      await bakeProbe(photos,file);
      maps.push(await sharp(file).raw().toBuffer());
    }
    const [before,after]=maps, result=Buffer.from(source);
    for(let i=0;i<result.length;i+=4){
      // RGBM decoded radiance is rgbByte * multiplierByte * 8 / 255².
      const radiance=[0,1,2].map(c=>Math.max(0,source[i+c]*source[i+3]
        + after[i+c]*after[i+3]-before[i+c]*before[i+3]));
      if(radiance.every((v,c)=>v===source[i+c]*source[i+3]))continue;
      const m=Math.min(255,Math.max(1,Math.ceil(Math.max(...radiance)/255)));
      result[i+3]=m;
      for(let c=0;c<3;c++)result[i+c]=Math.min(255,Math.round(radiance[c]/m));
    }
    await sharp(result,{raw:{width:256,height:512,channels:4}}).png().toFile(join(art,'probe-zenith'+suffix+'.png'));
    const [a,b]=await Promise.all(paths.map(s=>sharp(join(dir,s,'thumb.png')).removeAlpha().raw().toBuffer()));
    let visible=0,peak=0;
    for(let i=0;i<a.length;i+=3){
      const delta=Math.max(...[0,1,2].map(c=>Math.abs(a[i+c]-b[i+c])));
      peak=Math.max(peak,delta);if(delta>2)visible++;
    }
    if(visible){
      await sharp(join(dir,'cap','thumb.png')).webp({quality:92}).toFile(join(art,'thumb'+suffix+'.webp'));
    }
    console.log(id,mood,'thumbnail pixels above 2/255:',visible,'of',a.length/3,'peak',peak);
  }
}

if(process.argv[2]==='capture')await withCaptureLock(resolve('.'),capture);
else if(process.argv[2]==='bake')await bake();
else throw Error('Choose capture or bake.');
