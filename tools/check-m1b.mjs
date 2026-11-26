import {chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:5175',smoke=process.argv.includes('--smoke');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5175','--strictPort'],{stdio:'pipe',windowsHide:true});
let output='',browser;server.stdout.on('data',d=>output+=d);server.stderr.on('data',d=>output+=d);
const errors=[],failures=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  for(let i=0;i<100;i++){try{if((await fetch(base+'/play.html')).ok)break;}catch{}if(server.exitCode!==null)throw Error(output);await sleep(100);}
  await mkdir('tools/shots/m1b',{recursive:true});browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page=await browser.newPage({viewport:{width:1600,height:1150}});page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`);});
  await page.goto(base+'/play.html?skin=skyDeck'+(smoke?'&testDuration=24':''));await page.waitForSelector('input[name=song]');await page.getByLabel('보통',{exact:true}).check();await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
  await page.waitForFunction(()=>window.vrgym.snapshot().phase==='playing',null,{timeout:15000});
  await page.waitForFunction(()=>window.vrgym.snapshot().combo>=10,null,{timeout:30000});
  await page.evaluate(()=>new Promise(resolve=>{let previous=window.vrgym.snapshot().score;function frame(){const s=window.vrgym.snapshot();if(s.score>previous){window.vrgym.audio().ctx.suspend().then(resolve);return;}requestAnimationFrame(frame);}frame();}));
  await page.locator('#stage').screenshot({path:'tools/shots/m1b/02-impact.png'});
  await page.evaluate(async()=>{const ctx=window.vrgym.audio().ctx,start=ctx.currentTime;await ctx.resume();await new Promise(resolve=>{function frame(){if(ctx.currentTime-start>=.075){ctx.suspend().then(resolve);return;}requestAnimationFrame(frame);}frame();});});
  await page.locator('#stage').screenshot({path:'tools/shots/m1b/03-hud.png'});await page.evaluate(()=>window.vrgym.audio().ctx.resume());
  await page.evaluate(()=>new Promise(resolve=>{function frame(){const api=window.vrgym,s=api.snapshot(),remaining=s.next[0]?.t-s.songTime;if(s.songTime>22.4&&remaining>.10&&remaining<.2){api.audio().ctx.suspend().then(resolve);return;}requestAnimationFrame(frame);}frame();}));
  await page.locator('#stage').screenshot({path:'tools/shots/m1b/01-directions.png'});await page.evaluate(()=>window.vrgym.audio().ctx.resume());
  console.log('DIRECTIONS',JSON.stringify(await page.evaluate(()=>window.vrgym.snapshot())),errors,failures);
  if(errors.length||failures.length)throw Error(errors.join('\n')+failures.join('\n'));
  await page.waitForFunction(()=>window.vrgym.snapshot().phase==='results',null,{timeout:150000});const completed=await page.evaluate(()=>window.vrgym.snapshot());
  await page.locator('#stage').screenshot({path:`tools/shots/m1b/${smoke?'smoke-results':'04-results'}.png`});
  assert(completed.result.accuracy===100);assert(completed.peakCalls<=90);assert(completed.peakTriangles<=120000);for(const g of ['GREAT','GOOD','WEAK','MISS'])assert.equal(completed.counts[g],0);
  if(!smoke){const chart=JSON.parse(await readFile('public/songs/bittersweet-echoes/chart.normal.json','utf8'));assert.equal(completed.counts.PERFECT,chart.notes.length);assert.equal(completed.result.maxCombo,chart.notes.length);}
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('vrgym.lastResult'))),completed.result);
  console.log('AUTOPLAY',JSON.stringify(completed));
  let keyboard;
  if(!smoke){
    await page.getByRole('button',{name:'곡 선택',exact:true}).click();await page.getByLabel('자동 플레이',{exact:true}).uncheck();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();await page.locator('#stage canvas').focus();
    keyboard=await page.evaluate(()=>new Promise(resolve=>{function frame(){const api=window.vrgym,s=api.snapshot(),n=s.next?.[0];if(s.phase!=='playing'||!n||s.songTime<n.t-.025){requestAnimationFrame(frame);return;}const code=n.hand==='L'?'KeyF':'KeyJ',before=api.snapshot();window.dispatchEvent(new KeyboardEvent('keydown',{code,shiftKey:true}));const bounced=api.snapshot();setTimeout(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{code}));resolve({before,bounced,retried:api.snapshot()});},85);}frame();}));
    assert.equal(keyboard.bounced.deflects,keyboard.before.deflects+1);assert.equal(keyboard.bounced.score,keyboard.before.score);assert.equal(keyboard.bounced.combo,keyboard.before.combo);assert.equal(keyboard.retried.counts.PERFECT+keyboard.retried.counts.GREAT+keyboard.retried.counts.GOOD,1);
    await page.waitForFunction(()=>window.vrgym.snapshot().counts.MISS>0,null,{timeout:10000});keyboard.missed=await page.evaluate(()=>window.vrgym.snapshot());await page.getByRole('button',{name:'곡 선택',exact:true}).click();console.log('BOUNCE RETRY MISS',JSON.stringify(keyboard));
  }
  assert.equal(errors.length,0,errors.join('\n'));assert.equal(failures.length,0,failures.join('\n'));
  await writeFile(`tools/shots/m1b/${smoke?'smoke':'browser'}-report.json`,JSON.stringify({completed,keyboard,errors,failures,environment:'Chrome headless ANGLE SwiftShader, 1600x1150, desktop single view; audio clock paused only for screenshots'},null,2)+'\n');
  console.log('PASS M1b',smoke?'smoke':'full song, deflect, retry, MISS');
}finally{await browser?.close();server.kill();}
