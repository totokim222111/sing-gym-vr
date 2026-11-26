import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { extname,resolve,sep } from 'node:path';
import { chromium } from '@playwright/test';

// Exercise the built Pages files under a subdirectory without opening another port.
const prefix=process.argv.includes('--flow3')?'c-':process.argv.includes('--flow2')?'b-':'';
const root=resolve('.local/dist-flow'),base='http://localhost:5191/flow-build/';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.woff2':'font/woff2','.mp3':'audio/mpeg','.png':'image/png','.webp':'image/webp'};
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],missing=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.route('**/*',async route=>{
  const {pathname}=new URL(route.request().url());
  if(!pathname.startsWith('/flow-build/')){missing.push(pathname);return route.fulfill({status:404});}
  const relative=decodeURIComponent(pathname.slice('/flow-build/'.length))||'index.html';
  const file=resolve(root,relative);assert(file.startsWith(root+sep));
  try{await route.fulfill({path:file,contentType:types[extname(file)]??'application/octet-stream'});}
  catch{missing.push(relative);await route.fulfill({status:404});}
});
try{
  await page.goto(base);
  const start=page.getByRole('button',{name:/데스크톱으로 보기/});await start.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:'tools/shots/flow1/'+(prefix?prefix+'web-desktop':'01-landing-desktop')+'.png'});
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);await page.screenshot({path:'tools/shots/flow1/'+(prefix?prefix+'web-phone':'03-landing-phone')+'.png'});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await start.click();await page.waitForFunction(()=>document.body.dataset.flow==='opening');await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.body.dataset.flow==='lobby');
  if(prefix){
    await page.waitForTimeout(650);await page.keyboard.press('Digit1');
    await page.waitForFunction(()=>document.body.dataset.flow==='playing');
    await page.keyboard.press('Escape');await page.waitForFunction(()=>document.body.dataset.flow==='paused');
    await page.locator('#exit').click();await page.waitForFunction(()=>document.body.dataset.flow==='lobby');
  }
  await page.keyboard.press('Escape');await page.waitForFunction(()=>document.body.dataset.flow==='landing');
  for(const route of ['dev.html','play.html?mood=day&housing=gem']){
    await page.goto(base+route);await page.locator('input[name=song]').first().waitFor();
    assert(await page.locator('#controls').isVisible());
  }
  await page.goto(base+'play.html');await start.waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);
  await writeFile('tools/shots/flow1/'+(prefix+'static')+'.json',JSON.stringify({subdirectory:'/flow-build/',entry:['index.html','dev.html','play.html','play.html?mood=day&housing=gem'],errors,missing},null,2));
  console.log('PASS production landing, desktop session, subdirectory assets and developer entries');
}finally{await browser.close();}

