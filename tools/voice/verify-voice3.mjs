import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream,statSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
export const base='http://127.0.0.1:5236';
export const out='tools/shots/voice3';
export const write=(name,value)=>{mkdirSync(out,{recursive:true});writeFileSync(out+'/'+name+'.json',JSON.stringify(value,null,2)+'\n');};
export async function run(work){
  const root=resolve('.local/dist-voice3');
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml'};
  const server=createServer((req,res)=>{
    try{
      const url=new URL(req.url,base),file=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
      if(!file.startsWith(root+sep))throw Error();
      const size=statSync(file).size;
      res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Content-Length':size});
      createReadStream(file).pipe(res);
    }catch{res.writeHead(urlIsIcon(req.url)?204:404);res.end();}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(5236,'127.0.0.1',ok);});
  let browser;
  try{browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});await work(browser);}
  finally{await browser?.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));}
}
const urlIsIcon=url=>url==='/favicon.ico';
export async function open(browser,{cpu=1,coach='chatjip',query='',hard=false,instrument,overlay}={}){
  const context=await browser.newContext({viewport:{width:960,height:600}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  const cdp=await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
  await page.addInitScript(coach=>{
    localStorage.setItem('vrgym.flow.opening','1');
    localStorage.setItem('vrgym.profile',JSON.stringify({venue:'classic',mood:'day',height:170,coach,fx:'low',voiceLanguage:'ko'}));
  },coach);
  if(overlay)await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname;
    const body=overlay.get(path==='/'?'/index.html':path);
    if(body===undefined)return route.fallback();
    const type=path.endsWith('.css')?'text/css':path==='/'||path.endsWith('.html')?'text/html':'text/javascript';
    return route.fulfill({body,contentType:type});
  });
  await instrument?.(page);
  await page.goto(base+'/?lobby2Trace&prefetch=off&fx=low'+query);
  if(hard)await page.locator('input[name=difficulty][value=hard]').evaluate(input=>{input.checked=true;});
  await page.locator('#launch').click({timeout:45000});
  await mark(page,'entry/interactive');
  return {context,page,errors};
}
export const mark=(page,name)=>page.waitForFunction(name=>performance.getEntriesByName('lobby2/'+name).length,name,{timeout:60000,polling:35});
if(process.argv[2]?.startsWith('bench-'))await run(async browser=>{
  const samples=[];
  for(const cpu of [1,4])for(let trial=1;trial<=3;trial++){
    const {context,page,errors}=await open(browser,{cpu});
    try{
      await page.keyboard.press('Digit1');await mark(page,'song/countdown');
      const data=await page.evaluate(()=>{
        const cutoff=performance.getEntriesByName('lobby2/song/countdown')[0].startTime;
        const files=performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.includes('/voice/')&&e.startTime<cutoff);
        return {ms:performance.getEntriesByName('lobby2/song/voice')[0].duration,files:files.length,bodyBytes:files.reduce((sum,e)=>sum+e.encodedBodySize,0)};
      });
      samples.push({cpu,trial,...data,errors});console.log(samples.at(-1));
      write(process.argv[2],samples);
    }finally{await context.close();}
  }
});
export const coaches=['chatjip','gemhwang','claude','grok','deepseek'];
export async function monitor(page){
  await page.addInitScript(()=>{
    const urls=new WeakMap(), voices=new WeakMap(), connections=new WeakMap();
    const arrayBuffer=Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer=async function(){
      const data=await arrayBuffer.call(this);
      if(/\/voice\/.*\.(ogg|wav)/.test(this.url))urls.set(data,decodeURIComponent(this.url.split('/').at(-1)).replace(/\.[^.]+$/,''));
      return data;
    };
    const decode=AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData=function(data,...args){
      const id=urls.get(data), result=decode.call(this,data,...args);
      if(id)void result.then(buffer=>voices.set(buffer,id));
      return result;
    };
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(node,...args){
      if(node instanceof AudioNode&&!connections.has(this))connections.set(this,node);
      return connect.call(this,node,...args);
    };
    const analysed=new WeakMap(), readSignal=AnalyserNode.prototype.getFloatTimeDomainData;
    window.voice3Meter={sources:[],samples:[],rigMouth:{}};
    AnalyserNode.prototype.getFloatTimeDomainData=function(samples){
      readSignal.call(this,samples);
      const id=analysed.get(this);
      if(!id)return;
      let energy=0;
      for(const sample of samples)energy+=sample*sample;
      const mouth=Math.min(1,5*Math.sqrt(energy/samples.length));
      if(mouth>.03){
        const stats=voice3Meter.rigMouth[id]??={samples:0,peak:0};
        stats.samples++;stats.peak=Math.max(stats.peak,mouth);
      }
    };
    let music, speech;
    const start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
    const records=new WeakMap();
    const chain=node=>{
      const path=[];
      for(let next=connections.get(node);next&&!path.includes(next);next=connections.get(next))path.push(next);
      return path;
    };
    AudioBufferSourceNode.prototype.start=function(at=0,offset=0,duration){
      const id=voices.get(this.buffer);
      if(id){
        const path=chain(this), analyser=path.find(node=>node instanceof AnalyserNode), gain=path.find(node=>node instanceof GainNode);
        const record={id,at,end:at+(duration??this.buffer.duration)};
        records.set(this,record);voice3Meter.sources.push(record);
        speech={record,analyser,gain};
        if(analyser)analysed.set(analyser,id);
      }else if(this.buffer?.duration>60){
        const gains=chain(this).filter(node=>node instanceof GainNode), gain=gains.at(-1), prior=gains.at(-2);
        if(gain&&prior){
          const after=this.context.createAnalyser(), before=this.context.createAnalyser();
          gain.connect(after);prior.connect(before);
          music={after,before,gain};
        }
      }
      return start.apply(this,arguments);
    };
    AudioBufferSourceNode.prototype.stop=function(at=0){
      const record=records.get(this);
      if(record)record.end=Math.min(record.end,Math.max(this.context.currentTime,at));
      return stop.apply(this,arguments);
    };
    const rms=node=>{
      const samples=new Float32Array(node.fftSize);
      readSignal.call(node,samples);
      return Math.sqrt(samples.reduce((total,f)=>total+f*f,0)/samples.length);
    };
    setInterval(()=>{
      if(!music||!speech?.analyser)return;
      const {record,analyser,gain}=speech, now=analyser.context.currentTime;
      if(now<record.at+.06||now>record.end-.015)return;
      const mouth=rms(analyser), after=rms(music.after), before=rms(music.before);
      if(mouth>.02&&after>.001&&before>.001)
        voice3Meter.samples.push({id:record.id,at:now,mouth:Math.min(1,mouth*5),speech:mouth*gain.gain.value,after,before});
    },30);
  });
}
async function collect(page){
  return page.evaluate(()=>{
    const data=Object.fromEntries(['audio','caption','count-start','count-display','loading-tip'].map(key=>[key,
      performance.getEntriesByName('voice3/'+key).map(mark=>mark.detail)]));
    return {...data,sources:window.voice3Meter?.sources??[],mix:window.voice3Meter?.samples??[],rigMouth:window.voice3Meter?.rigMouth??{}};
  });
}
export async function autoSong(browser,coach){
  const {context,page,errors}=await open(browser,{coach,query:'&voice3Trace',hard:true,instrument:monitor});
  try{
    await page.keyboard.press('Digit1');
    await mark(page,'song/countdown');
    await page.waitForFunction(()=>document.body.dataset.flow==='playing');
    console.log(coach,'playing');
    await page.waitForFunction(()=>document.body.dataset.flow==='results',null,{timeout:170000,polling:250});
    await page.waitForTimeout(10500);
    const observed=await collect(page);
    write('trace-'+coach,{...observed,errors});
    console.log(coach,'completed',observed.audio.length,observed.sources.length,errors);
  }finally{await context.close();}
}
if(process.argv[2]==='auto')await run(async browser=>{
  const selected=process.argv.slice(3);
  const results=await Promise.allSettled((selected.length?selected:coaches).map(coach=>autoSong(browser,coach)));
  for(const result of results)if(result.status==='rejected')console.error(result.reason);
  if(results.some(result=>result.status==='rejected'))process.exitCode=1;
});

if(process.argv[2]==='random')await run(async browser=>{
  const {context,page,errors}=await open(browser,{query:'&coach=random&voice3Trace',instrument:monitor});
  try{
    await page.keyboard.press('Digit1');await mark(page,'song/countdown');
    await page.waitForFunction(()=>performance.getEntriesByName('voice3/audio').filter(e=>e.detail.situation.startsWith('count_')).length===5);
    await page.waitForFunction(()=>document.body.dataset.flow==='playing');
    const result=await collect(page);
    const current=result['count-start'][0].coach;
    assert(result.sources.filter(source=>source.id.includes('-count_')).every(source=>source.id.startsWith(current+'-')));
    assert.equal(result.sources.filter(source=>source.id.includes('-count_')).length,5);
    assert.deepEqual(errors,[]);
    write('random-coach',{coach:current,...result,errors});
    console.log('random coach:',current);
  }finally{await context.close();}
});
if(process.argv[2]==='recordings')await run(async browser=>{
  const page=await browser.newPage();
  await page.route('**/voice3-recordings',route=>route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>Voice recording verification</title>'}));
  try{
    await page.goto(base+'/voice3-recordings');
    const report=[];
    for(const coach of coaches){
      const rows=await page.evaluate(async coach=>{
        const index=(await (await fetch('/voice/index.json')).json()).ko;
        const entries=Object.entries(index).filter(([id])=>id.startsWith(coach+'-'));
        const rate=48000,gap=2400;
        const frames=entries.reduce((sum,[,file])=>sum+Math.round(file.duration*rate)+gap,0);
        const mix=new OfflineAudioContext(1,frames,rate);
        const rows=[];
        let next=0;
        for(const [id,file] of entries){
          const response=await fetch('/voice/'+file.path);
          if(!response.ok)throw Error(file.path);
          const encoded=await response.arrayBuffer(),decoded=await mix.decodeAudioData(encoded);
          if(decoded.numberOfChannels!==1)throw Error('Non-mono '+id);
          if(decoded.length!==Math.round(file.duration*rate))throw Error('Duration mismatch '+id+' '+decoded.length);
          const source=mix.createBufferSource();
          source.buffer=decoded;source.connect(mix.destination);source.start(next/rate);
          rows.push({id,at:next,frames:decoded.length,bytes:encoded.byteLength});
          next+=decoded.length+gap;
        }
        const samples=(await mix.startRendering()).getChannelData(0);
        return rows.map(({id,at,frames,bytes})=>{
          let squares=0,peak=0;
          for(let i=at;i<at+frames;i++){const v=samples[i];squares+=v*v;peak=Math.max(peak,Math.abs(v));}
          if(peak<.025||peak>10**(-1/20))throw Error('Unexpected output peak for '+id);
          return {id,seconds:frames/rate,bytes,rmsDb:10*Math.log10(squares/frames),peakDb:20*Math.log10(peak)};
        });
      },coach);
      assert.equal(rows.length,112);
      report.push(...rows);console.log(coach,rows.length,'recordings rendered');
      write('recordings',report);
    }
  }finally{await page.close();}
});
