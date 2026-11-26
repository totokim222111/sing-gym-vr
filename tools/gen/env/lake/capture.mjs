import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-webgl']});
const page=await browser.newPage({viewport:{width:1664,height:936},deviceScaleFactor:1});
await page.route('**/@vite/client',route=>route.fulfill({status:200,contentType:'application/javascript',body:
  'export const createHotContext=()=>({accept(){},acceptExports(){},dispose(){},prune(){},invalidate(){},on(){},off(){},send(){},data:{}}); export const injectQuery=(url)=>url;'}));
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const path='tools/shots/env-lake';await mkdir(path,{recursive:true});
const views=process.argv.includes('--initial')?[['before-front',0,0,12],['before-left45',-45,0,12]]:
  [['front',0,0,12],['left45',-45,0,12],['right45',45,0,12],['left90',-90,0,12],['right90',90,0,12],['rear',180,0,12],['up30',0,30,12],['down20',0,-20,12],['motion-a',-28,0,2],['motion-b',-28,0,8]];
const reports=[];
try{for(const [name,yaw,pitch,t] of views){
 await page.goto(`http://localhost:5182/env-viewer.html?env=lake&yaw=${yaw}&pitch=${pitch}&t=${t}&fov=64&stage=1`);
 await page.evaluate(()=>window.__envViewer.ready());await page.waitForTimeout(650);
 await page.addStyleTag({content:'header{visibility:hidden}'});
 await page.locator('#stage').screenshot({path:`${path}/${name}.png`});
 reports.push({name,...await page.evaluate(()=>window.__envViewer.info())});
}await writeFile(`${path}/${process.argv.includes('--initial')?'before':'captures'}.json`,JSON.stringify({reports,errors},null,2));console.log(JSON.stringify({reports,errors}));}
finally{await browser.close();}
