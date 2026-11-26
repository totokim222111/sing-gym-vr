import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
const root=resolve('dist'),prefix='/nested/gym/',types={'.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg'};
const server=createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(!pathname.startsWith(prefix))throw Error('route');const file=resolve(root,pathname.slice(prefix.length)||'index.html');if(!file.startsWith(root+'\\')&&!file.startsWith(root+'/'))throw Error('path');res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.statusCode=404;res.end('not found');}});await new Promise(r=>server.listen(5178,'127.0.0.1',r));let browser;const errors=[];
try{
  browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});const page=await browser.newPage({viewport:{width:1200,height:850}});page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
  await page.goto('http://127.0.0.1:5178'+prefix+'play.html?skin=skyDeck&env=lake');await page.waitForSelector('input[name=song]');await page.getByLabel('자동 플레이',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='자동 플레이',null,{timeout:15000});await page.waitForTimeout(6500);
  const checks=await page.evaluate(()=>({fredoka:document.fonts.check('700 16px Fredoka'),jua:document.fonts.check('16px Jua'),debug:typeof window.vrgym,runtime:typeof window.quest,status:document.querySelector('#status').textContent}));assert(checks.fredoka&&checks.jua);assert.equal(checks.debug,'undefined');assert.equal(checks.runtime,'undefined');assert.equal(errors.length,0,errors.join('\n'));console.log('PASS built nested path',JSON.stringify({checks,errors}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
