// Exercise the venue chooser in an emulated stereo session.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { hudGlyphs } from '../../../voice/glyphs.ts';

if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
const {values:args}=parseArgs({options:{ids:{type:'string'},port:{type:'string'}}});
const ids=args.ids?.split(',')??['mirror','inverted','clockwork'];
assert(ids.length&&ids.every(id=>['mirror','inverted','clockwork','ringworld','geode'].includes(id)),'Unknown venue');
const port=Number(args.port??5321);
const server=await createServer({configFile:false,plugins:[hudGlyphs()],appType:'mpa',logLevel:'error',
  resolve:{alias:{'@rig2d':resolve('packages/rig2d/src')}},
  server:{port,strictPort:true,host:'127.0.0.1',hmr:false,watch:null}});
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
  await page.goto('http://127.0.0.1:'+port+'/play.html?env=classic&emulate=quest&devui=0');
  await page.waitForSelector('input[name=song]');
  await page.evaluate(()=>{quest.stereoEnabled=true;});
  await page.getByRole('button',{name:'VR 시작',exact:true}).click();
  await page.waitForFunction(()=>vrgym.renderer.xr.isPresenting&&vrgym.menu()?.view==='select',null,{timeout:45000});
  async function pick(id){
    const target=await page.evaluate(async id=>{
      const m=vrgym.menu();
      if(m.quickLobby){
        m.activate('quickList/venue');
        const index=m.quick.list('venue',m.host.lobbyChoices().venue).findIndex(o=>o.id===id);
        if(index<0)throw Error('Missing venue '+id);
        m.setListOffset(m.quickLayout.itemTop(index));
        return {board:'lobby',action:'quickPick/venue/'+id};
      }
      m.activate('environments');
      const index=m.environmentCards.options.findIndex(o=>o.id===id);
      if(index<0)throw Error('Missing environment '+id);
      for(let i=0;i<Math.floor(index/5);i++)m.activate('environmentPage/1');
      await m.environmentCards.prepare(m.environmentPage);
      return {board:'center',action:'environment/'+id};
    },id);
    await page.waitForFunction(({board,action})=>vrgym.menu()[board].areas.some(a=>a.id===action),target);
    await page.evaluate(async action=>{
      vrgym.menu().activate(action);await vrgym.environment().ready;
    },target.action);
    await page.waitForFunction(id=>vrgym.environment().id===id&&vrgym.environment().stats.calls>0,id);
    assert.deepEqual(await page.evaluate(()=>[vrgym.renderer.xr.getCamera().cameras.length,
      JSON.parse(localStorage.getItem('vrgym.profile')).environment]),[2,id]);
    if(target.board==='center')await page.evaluate(()=>vrgym.menu().activate('environmentBack'));
  }
  for(const id of ids){await pick(id);console.log('PASS stereo venue card',id);}
  await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
  assert.deepEqual(errors,[]);
}finally{try{await browser?.close();}finally{await server.close();}}
