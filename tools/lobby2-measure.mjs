import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { enter, launch, session, waitState } from './lobby2-browser.mjs';

const pilot=process.argv.includes('--pilot'),xrOnly=process.argv.includes('--xr');
const output=pilot?'.local/lobby2-pilot.json':'tools/shots/lobby2/measurements.json';
const previous=pilot?null:await readFile(output,'utf8').then(JSON.parse).catch(()=>null);
const raw=(previous?.raw??[]).filter(row=>xrOnly?row.group!=='xr':row.group==='xr');
const browser=await launch();
let gpu;
function summary(rows){
  const fields=new Set(rows.flatMap(Object.keys));
  return Object.fromEntries([...fields].map(field=>{
    const values=rows.map(row=>row[field]).filter(Number.isFinite).sort((a,b)=>a-b);
    const halfway=Math.floor(values.length/2);
    return [field,values.length?{
      n:values.length, median:Math.round((values[halfway]+values[Math.floor((values.length-1)/2)])/2),
      max:Math.round(values.at(-1)),
    }:null];
  }));
}
async function mark(page,name,atLeast){
  await page.waitForFunction(({name,atLeast})=>{
    const marks=performance.getEntriesByName('lobby2/'+name);
    return marks.length>=atLeast||document.body.dataset.flow==='loadError';
  },{name,atLeast},{timeout:60000,polling:55});
  assert.notEqual(await page.evaluate(()=>document.body.dataset.flow),'loadError',
    await page.locator('#status').textContent());
}
async function sample(page,part,index=0){
  return page.evaluate(({part,index})=>{
    const prefix='lobby2/';
    const at=(key,i=index)=>performance.getEntriesByName(prefix+key)[i];
    const entry=part==='entry',start=at(entry?'entry/start':'song/start').startTime;
    const end=at(entry?'entry/interactive':'song/countdown').startTime;
    const select=(key)=>performance.getEntriesByName(prefix+key)
      .filter(e=>e.startTime>=start&&e.startTime<=end);
    const ms=(key)=>select(key).reduce((total,e)=>total+e.duration,0);
    const entries=performance.getEntriesByName(prefix+'frame').filter(e=>e.startTime>=start&&e.startTime<=end);
    const gaps=entries.slice(1).map((frame,i)=>{
      const previous=entries[i];
      return {start:previous.startTime,end:frame.startTime,ms:frame.startTime-previous.startTime,
        visible:previous.detail.visible&&frame.detail.visible,black:previous.detail.black,state:previous.detail.state};
    });
    const long=qa.tasks.filter(([at,duration])=>at<=end&&at+duration>=start);
    const max=(category)=>Math.max(0,...gaps.filter(gap=>gap.visible&&gap.black===category).map(gap=>gap.ms));
    let stages;
    if(entry){
      const opening=at('entry/opening');
      const compile=['sky','wordmark','dust'].reduce((n,s)=>n+ms('entry/'+s+'/compile'),0);
      const upload=['sky','wordmark','dust'].reduce((n,s)=>n+ms('entry/'+s+'/upload'),0);
      const board=ms('lobby/board-paint')+ms('lobby/strip-paint'),lobbyGpu=ms('entry/lobby-gpu');
      const session=ms('entry/session-audio-profile')+ms('entry/session-bind');
      stages={total:end-start,session,sessionRequest:opening&&at('entry/start').detail.xr?ms('entry/session-request'):null,
        sessionBind:ms('entry/session-bind'),board,compile,upload,lobbyGpu,opening:opening.duration,
        fixedOpening:opening.detail.fixedSeconds*1000,extra:end-start-session-board-compile-upload-lobbyGpu-opening.duration};
    }else{
      const ready=at('song/card'), venue=select('song/venue-assets')[0];
      const rx=performance.getEntriesByType('resource').filter(e=>{
        const path=new URL(e.name).pathname;
        return /^\/(environments|models\/env)\//.test(path)&&!path.includes('/thumb')&&!path.endsWith('/ambient.webp')&&
          e.startTime>=venue.startTime&&e.responseEnd<=venue.startTime+venue.duration+.5;
      });
      let last=venue.startTime,network=0;
      for(const r of rx.sort((a,b)=>a.fetchStart-b.fetchStart)){
        network+=Math.max(0,r.responseEnd-Math.max(last,r.fetchStart));
        last=Math.max(last,r.responseEnd);
      }
      const black=select('song/black')[0];
      const reveal=select('song/reveal')[0];
      stages={total:end-start,card:(black?.startTime??reveal.startTime)-ready.startTime,cardDelay:ready.startTime-start,
        module:ms('song/venue-module'),venueFetch:network,venuePrepare:Math.max(0,venue.duration-network),
        venueCompile:ms('song/venue-gpu/compile'),venueUpload:ms('song/venue-gpu/upload'),
        models:ms('song/models'),coach:ms('song/coach'),coachGpu:ms('song/coach-gpu/compile')+ms('song/coach-gpu/upload'),
        voice:ms('song/voice'),chart:ms('song/chart'),
        audioFetch:ms('song/audio-fetch'),audioDecode:ms('song/audio-decode'),flight:ms('song/flight'),
        objectsGpu:ms('song/objects-gpu/compile')+ms('song/objects-gpu/upload'),
        hudReady:ms('song/hud-ready'),hudGpu:ms('song/hud-gpu/compile')+ms('song/hud-gpu/upload'),
        arenaDraw:ms('song/arena-draw'),reveal:reveal.duration,
        song:at('song/start').detail.song,place:ready.detail.venue,assetRequests:rx.length,
        transferred:rx.reduce((sum,e)=>sum+e.transferSize,0)};
    }
    return {...stages,visibleGap:max(false),blackGap:max(true),
      longestTask:Math.max(0,...long.map(([,duration])=>duration)),
      gaps:gaps.sort((a,b)=>b.ms-a.ms).slice(0,4),tasks:long,
      visibility:qa.visibility.filter(([time])=>time<=end),
      spans:performance.getEntriesByType('measure').filter(e=>e.name.startsWith(prefix)&&e.startTime>=start&&e.startTime<=end)
        .map(e=>[e.name.slice(prefix.length),e.startTime,e.duration,e.detail])};
  },{part,index});
}
function stats(rows){
  return {
    desktop:[1,4].map(cpu=>{
      const tests=rows.filter(row=>row.cpu===cpu&&row.group==='desktop');
      return {cpu,entry:summary(tests.map(row=>row.entry)),first:summary(tests.map(row=>row.first)),
        different:summary(tests.filter(row=>row.different).map(row=>row.different)),
        combined:summary(tests.map(row=>({total:row.entry.total+row.first.total})))};
    }),
    prefetch:[false,true].map(enabled=>{
      const tests=rows.filter(row=>row.group==='prefetch'&&row.prefetch===enabled);
      return {enabled,first:summary(tests.map(row=>row.first))};
    }),
    xr:[1,4].map(cpu=>({cpu,entry:summary(rows.filter(row=>row.cpu===cpu&&row.group==='xr').map(row=>row.entry))})),
    firstVisit:summary(rows.filter(row=>row.group==='firstVisit').map(row=>row.entry)),
  };
}
async function save(){
  await writeFile(output,JSON.stringify({
    setup:'Chrome 1440×810 at device scale 1, RTX A4000 D3D11, CDP 1×/4× main renderer. Fresh context per trial. Core trials use returning opening, voice on, one foreground page, prefetch off and no interception. Prefetch comparison waits 3 seconds after the first interactive frame. XR timings use IWER on Vite dev.',
    stageCaveat:'Elapsed, overlapping readiness stages. Venue receive is the union of venue resource transfer windows; prepare is elapsed minus that union and includes construction, decode and task scheduling. GPU compile and upload are real elapsed calls. Frame gaps are classified by the last submitted frame.',
    gpu,stats:stats(raw),raw,
  },null,2));
}
const trialCount=pilot?1:5;
try{
  const cdp=await browser.newBrowserCDPSession();
  gpu=(await cdp.send('SystemInfo.getInfo')).gpu;
  const plans=xrOnly
    ?[1,4].flatMap(cpu=>Array.from({length:trialCount},()=>({cpu,group:'xr'})))
    :[...Array.from({length:trialCount},(_,i)=>[1,4].map(cpu=>({cpu,group:'desktop',trial:i+1}))).flat(),
      ...(!pilot?Array.from({length:5},()=>[false,true].map(prefetch=>({cpu:4,group:'prefetch',prefetch}))).flat():[]),
      {cpu:4,group:'firstVisit'}];
  for(const plan of plans){
    const {cpu,group,prefetch=false}=plan;
    const {page,context,errors}=await session(browser,{cpu,xr:xrOnly,returning:group!=='firstVisit'});
    try{
      await enter(page,prefetch?'':'&prefetch=off',xrOnly);
      const entry=await sample(page,'entry');
      const result={...plan,entry,errors};
      if(group!=='firstVisit'&&!xrOnly){
        if(group==='prefetch')await page.waitForTimeout(3000);
        await page.keyboard.press('Digit1');
        await mark(page,'song/countdown',1);
        result.first=await sample(page,'song');
        if(group==='desktop'){
          await page.evaluate(()=>document.querySelector('#exit').click());
          await waitState(page,'lobby');
          await mark(page,'entry/interactive',2);
          await page.evaluate(()=>{
            const input=document.querySelector('#environment');input.value='neogym';
            input.dispatchEvent(new Event('change'));
          });
          await page.mouse.click(521,221);
          await page.waitForTimeout(180);
          await page.keyboard.press('Digit1');
          await mark(page,'song/countdown',2);
          result.different=await sample(page,'song',1);
          assert.equal(result.different.place,'neogym');
          assert.notEqual(result.different.song,result.first.song);
        }
      }
      raw.push(result);
      assert.deepEqual(errors,[]);
      console.log(cpu,group,prefetch,Math.round(entry.total),Math.round(entry.visibleGap),Math.round(entry.blackGap),
        result.first&&Math.round(result.first.total),result.different&&Math.round(result.different.total));
      await save();
    }finally{await context.close();}
  }
}finally{await browser.close();}
