import { chromium } from '@playwright/test';

export const base = 'http://127.0.0.1:5233';
export const viewport = {width:1440,height:810};
export const launch = () => chromium.launch({
  channel:'chrome',
  args:['--use-angle=d3d11','--enable-unsafe-swiftshader'],
});
export async function session(browser,{cpu=1,profile={},xr=false,returning=true}={}){
  const context=await browser.newContext({viewport});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.stack));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text()+' '+message.location().url);});
  const cdp=await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
  await page.addInitScript(({profile,returning})=>{
    if(returning)localStorage.setItem('vrgym.flow.opening','1');
    localStorage.setItem('vrgym.flow.setup','1');
    localStorage.setItem('vrgym.profile',JSON.stringify({venue:'lake',mood:'day',height:170,voiceEnabled:true,...profile}));
    window.qa={visibility:[[performance.now(),document.visibilityState]],tasks:[]};
    document.addEventListener('visibilitychange',()=>qa.visibility.push([performance.now(),document.visibilityState]));
    new PerformanceObserver(list=>{
      for(const entry of list.getEntries())qa.tasks.push([entry.startTime,entry.duration]);
    }).observe({type:'longtask',buffered:true});
  },{profile,returning});
  return {context,page,errors,xr};
}

export async function enter(page,query='',xr=false){
  await page.goto(base+'/index.html?lobby2Trace'+query+(xr?'&emulate=quest&devui=0':''));
  await page.bringToFront();
  const button=page.locator('#launch');
  if(xr){
    await page.waitForFunction(()=>window.quest&&document.getElementById('launch')?.textContent==='VR 입장');
    await page.evaluate(()=>{quest.stereoEnabled=true;});
  }
  await button.click({timeout:45000});
  await page.waitForFunction(()=>performance.getEntriesByName('lobby2/entry/interactive').length,null,{timeout:60000,polling:40});
}
export const waitState=(page,state)=>page.waitForFunction(state=>document.body.dataset.flow===state,state,{timeout:45000,polling:40});
