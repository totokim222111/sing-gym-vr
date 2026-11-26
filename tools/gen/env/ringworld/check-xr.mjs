// The current XR entry opens the paged venue chooser in the song lobby.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { hudGlyphs } from '../../../voice/glyphs.ts';

if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
const server=await createServer({configFile:false,plugins:[hudGlyphs()],appType:'mpa',logLevel:'error',
  resolve:{alias:{'@rig2d':resolve('packages/rig2d/src')}},
  server:{port:5321,strictPort:true,host:'127.0.0.1',hmr:false,watch:null}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({headless:true,channel:'chrome',args:['--use-angle=swiftshader',
    '--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page=await browser.newPage({viewport:{width:800,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.addInitScript(()=>localStorage.setItem('vrgym.profile',JSON.stringify({
    height:170,reach:.68,maxSpeed:4.5,environment:'classic',mood:'day'})));
  await page.goto('http://127.0.0.1:5321/play.html?env=classic&emulate=quest&devui=0');
  await page.waitForSelector('input[name=song]');
  await page.evaluate(()=>{quest.stereoEnabled=true;});
  await page.getByRole('button',{name:'VR 시작',exact:true}).click();
  await page.waitForFunction(()=>vrgym.renderer.xr.isPresenting&&vrgym.menu()?.view==='select',null,{timeout:45000});
  async function pick(id){
    await page.evaluate(async id=>{
      const m=vrgym.menu();m.activate('environments');
      const idx=m.environmentCards.options.findIndex(o=>o.id===id);
      if(idx<0)throw Error('Missing environment '+id);
      for(let i=0;i<Math.floor(idx/5);i++)m.activate('environmentPage/1');
      await m.environmentCards.prepare(m.environmentPage);
    },id);
    await page.waitForFunction(id=>vrgym.menu().center.areas.some(a=>a.id==='environment/'+id),id);
    await page.evaluate(async id=>{
      vrgym.menu().activate('environment/'+id);await vrgym.environment().ready;
    },id);
    await page.waitForFunction(id=>vrgym.environment().id===id&&vrgym.environment().stats.calls>0,id);
    assert.deepEqual(await page.evaluate(()=>[vrgym.renderer.xr.getCamera().cameras.length,
      JSON.parse(localStorage.getItem('vrgym.profile')).environment]),[2,id]);
    await page.evaluate(()=>vrgym.menu().activate('environmentBack'));
  }
  for(const id of ['ringworld','geode']){await pick(id);console.log('PASS stereo venue card',id);}
  await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
  assert.deepEqual(errors,[]);
}finally{try{await browser?.close();}finally{await server.close();}}
