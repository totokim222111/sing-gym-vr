// Review the production autoplay renderer and lobby interactions on the OBJ-2b server.
import assert from 'node:assert/strict';
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import sharp from 'sharp';
import {chromium} from '@playwright/test';

const base='http://127.0.0.1:5341',out='.local/review/obj2b';
if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
const errors=[];
const png=data=>Buffer.from(data.split(',')[1],'base64');
async function open(){
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.routeWebSocket(base.replace('http','ws')+'/**',ws=>ws.send('{"type":"connected"}'));
  return page;
}

async function lobby(){
  const page=await open();
  await page.addInitScript(()=>{
    localStorage.setItem('vrgym.flow.opening','1');localStorage.setItem('vrgym.flow.setup','1');
    localStorage.setItem('vrgym.profile',JSON.stringify({venue:'lake',mood:'day',height:170,housing:'turbine',voiceEnabled:false}));
  });
  await page.goto(base+'/index.html?lobby2Trace&prefetch=off&testDuration=1.5');
  await page.locator('#launch').click({timeout:60000});
  await page.waitForFunction(()=>vrgym.menu()?.quick?.images.has('assets/housings/turbine/thumb.webp')&&vrgym.menu().isUnfolded,null,{timeout:90000});
  await page.waitForFunction(()=>performance.getEntriesByName('lobby2/entry/interactive').length);
  await page.waitForFunction(()=>{const m=vrgym.menu();return m.quick.frameKey.includes('"turbine"')&&
    JSON.parse(m.quick.frameKey)[1]===m.quick.revision;});
  async function pointAt(board,id,fraction=.5){
    return page.evaluate(([key,id,fraction])=>{
      const menu=vrgym.menu(),b=key==='strip'?menu.quick.strip:menu.lobby;
      const r=b.areas.find(r=>r.id===id);
      const {mesh,w,h}=b.surface;
      const x=(r.x+r.w/2-w/2)/500,y=(h/2-r.y-r.h*fraction)/500;
      const p=mesh.localToWorld(mesh.position.clone().set(x,y,5.5-Math.sqrt(5.5**2-x*x))).project(vrgym.camera);
      return [(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2];
    },[board,id,fraction]);
  }
  async function tap(board,id){
    const point=await pointAt(board,id);
    await page.mouse.move(...point);
    await page.waitForFunction(id=>vrgym.menu().lobbyFocus?.id===id,id);
    await page.mouse.click(...point);
  }
  const strip=png(await page.evaluate(()=>vrgym.menu().quick.strip.surface.canvas.toDataURL()));
  await tap('strip','quickList/housing');
  await page.waitForFunction(()=>vrgym.menu().quickList==='housing'&&[...vrgym.menu().quick.images.keys()].filter(p=>p.startsWith('assets/housings/')).length===10);
  await page.waitForFunction(()=>vrgym.menu().lobby.areas.some(a=>a.id==='quickPick/housing/speaker')&&!vrgym.menu().centerDirty);
  const list=png(await page.evaluate(()=>vrgym.menu().lobby.surface.canvas.toDataURL()));
  const parts=await Promise.all([strip,list].map(source=>sharp(source).flatten({background:'#122332'}).resize({width:1050}).png().toBuffer({resolveWithObject:true})));
  await sharp({create:{width:1050,height:parts[0].info.height+parts[1].info.height+8,channels:3,background:'#122332'}})
    .composite(parts.map((p,i)=>({input:p.data,left:0,top:i?parts[0].info.height+8:0}))).jpeg({quality:94}).toFile(out+'/strip.jpg');
  await tap('lobby','quickPick/housing/random');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('vrgym.profile')).housing==='random'&&!vrgym.menu().quickList);
  await tap('strip','quickStep/housing/1');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('vrgym.profile')).housing==='core');
  await tap('strip','quickStep/housing/-1');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('vrgym.profile')).housing==='random');
  await tap('strip','quickList/venue');
  await page.waitForFunction(()=>vrgym.menu().lobby.areas.some(a=>a.id==='quickScrollbar'));
  const last=await page.evaluate(async()=>{
    const {environments}=await import('/src/environments/catalog.ts');
    return 'quickPick/venue/'+environments.at(-1).id;
  });
  const scrollbar='quickScrollbar';
  const top=await pointAt('lobby',scrollbar,.16),bottom=await pointAt('lobby',scrollbar,.65);
  const atBottom=last=>vrgym.menu().lobby.areas.some(a=>a.id===last&&a.h===211);
  await page.mouse.move(...top);await page.mouse.wheel(0,600);
  await page.waitForFunction(atBottom,last);
  await page.mouse.wheel(0,-600);
  await page.waitForFunction(()=>vrgym.menu().quickOffset===0);
  await page.mouse.down();
  await page.waitForFunction(()=>vrgym.menu().lobbyDrag?.hand==='right');
  await page.mouse.move(...bottom,{steps:6});
  await page.waitForFunction(atBottom,last);
  await page.mouse.up();
  await page.waitForFunction(()=>!vrgym.menu().lobbyDrag&&vrgym.menu().quickList==='venue');
  await tap('lobby','quickBack');
  await page.waitForFunction(()=>!vrgym.menu().quickList);
  async function round(action){
    await page.evaluate(action=>vrgym.menu().activate(action),action);
    await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:90000}).catch(async error=>{
      console.error(await page.locator('#status').textContent(),errors);throw error;
    });
    const draw=await page.evaluate(()=>({id:vrgym.snapshot().housing,saved:JSON.parse(localStorage.getItem('vrgym.profile')).housing}));
    assert.equal(draw.saved,'random');assert.notEqual(draw.id,'random');
    await page.waitForFunction(()=>vrgym.snapshot().phase==='results',null,{timeout:30000});
    return draw.id;
  }
  const first=await round('start'),retry=await round('retry'),next=await round('next');
  assert.equal(first,retry);assert.notEqual(first,next);
  console.log('Lobby wheel, scrollbar drag, random, retry and next passed',{first,retry,next});
  await page.close();
}

async function frameCallback(page){
  await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
    const response=await route.fetch(),source=await response.text();
    const loop=/renderer\.setAnimationLoop\(\(?ms\)?\s*=>/;
    assert.match(source,loop);
    await route.fulfill({response,body:source.replace(loop,'renderer.setAnimationLoop(window.housingFrame = ms =>')});
  });
}

async function densestHard(){
  let best;
  for(const root of ['public/songs','.local/nas-mirror/data/songs']){
    const dirs=await readdir(root,{withFileTypes:true}).catch(error=>{
      if(error.code==='ENOENT'&&root.startsWith('.local/'))return [];
      throw error;
    });
    for(const dir of dirs.filter(dir=>dir.isDirectory())){
      const folder=root+'/'+dir.name;
      const chart=await readFile(folder+'/chart.hard.json','utf8').then(JSON.parse).catch(error=>{
        if(error.code==='ENOENT')return undefined;
        throw error;
      });
      if(!chart)continue;
      const times=chart.notes.filter(note=>note.k==='punch').map(note=>note.t).sort((a,b)=>a-b);
      let peak=0;
      for(let first=0,last=0;last<times.length;last++){
        while(times[last]-times[first]>5)first++;
        peak=Math.max(peak,last-first+1);
      }
      if(!best||peak>best.peak)best={folder,id:dir.name,chart,peak};
    }
  }
  assert(best,'Missing hard charts');
  return best;
}

function silentAudio(duration){
  const length=Math.ceil((duration+1)*8000);
  const data=Buffer.alloc(44+length,128);
  data.write('RIFF');data.writeUInt32LE(36+length,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
  data.writeUInt32LE(8000,24);data.writeUInt32LE(8000,28);
  data.writeUInt16LE(1,32);data.writeUInt16LE(8,34);
  data.write('data',36);data.writeUInt32LE(length,40);
  return data;
}

async function play(before=false){
  const song=await densestHard();
  const rows=[];
  // Mirror copies may omit the audio. The replay advances the real chart on a controlled clock.
  const audio=silentAudio(song.chart.duration);
  for(const environment of ['lake','autumn','dreamwood']){
    const page=await open();
    await frameCallback(page);
    if(before)await page.route(/\/(src\/.*\.ts|models\/mechanical-hand(?:-lite)?\.glb)(?:\?|$)/,async route=>{
      const path=out+'/baseline-vite'+new URL(route.request().url()).pathname;
      const body=await readFile(path).catch(error=>{
        if(error.code!=='ENOENT')throw error;
      });
      const contentType=path.endsWith('.glb')?'model/gltf-binary':'application/javascript';
      return body?route.fulfill({body,contentType}):route.fallback();
    });
    await page.addInitScript(()=>localStorage.setItem('vrgym.profile',JSON.stringify({flightLead:5,voiceEnabled:false})));
    await page.route('**/songs/index.json',route=>route.fulfill({json:[{
      id:song.id,title:song.chart.title,artist:'',bpm:song.chart.bpm,duration:song.chart.duration,
      charts:{hard:song.id+'/chart.hard.json'},
    }]}));
    await page.route('**/songs/'+song.id+'/**',route=>{
      const file=new URL(route.request().url()).pathname.split('/').at(-1);
      assert(['audio.mp3','chart.hard.json'].includes(file),file);
      return file==='audio.mp3'?route.fulfill({body:audio,contentType:'audio/wav'}):
        route.fulfill({path:song.folder+'/'+file});
    });
    await page.goto(base+'/play.html?env='+environment+'&fx=high&mood=day&autoplay=1');
    await page.locator('input[name=song]').check();
    await page.locator('input[name=difficulty][value=hard]').check();
    await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
    await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:90000});
    console.log('Replaying',environment,song.id,before?'(before)':'(after)');
    const stats=await page.evaluate(async ({before,environment})=>{
      const {housings,createHousing}=await import('/src/objects/orbs/housingRegistry.ts');
      const {LayerRenderer}=await import('/src/app/renderLayers.ts');
      const a=vrgym,r=a.renderer,e=a.engine(),audio=a.audio();
      r.setAnimationLoop(null);
      const start=e.time,baseTime=audio.ctx.currentTime;
      await audio.ctx.suspend();
      let t=start;
      audio.time=()=>t;
      Object.defineProperty(audio.ctx,'currentTime',{get:()=>baseTime+t-start});
      await Promise.all([a.artReady,a.environment().ready]);
      const meshes=housings.map(({id})=>{
        const housing=createHousing(id);
        const full=housing.geometry.attributes.position.count/3;
        const far=housing.farGeometry?.attributes.position.count/3||0;
        housing.geometry.dispose();
        housing.farGeometry?.dispose();
        return {id,full,far};
      });
      const reference=[...meshes].sort((a,b)=>(b.full-a.full)+3*(b.far-a.far))[0];
      a.selectHousing(reference.id);
      const gloves=a.objects.gloves;
      if(before){
        // The saved modules resolve the original preloader URL.
        const {preloadModels}=await import('/src/render/models.ts');
        await preloadModels();
      }
      gloves.setArt('new','mechanical');
      let handsDrawn=0,handTriangles=0;
      for(const [i,g] of gloves.roots.entries()){
        if(!g.getObjectByName('mechanical-fist')?.visible)throw Error('Mechanical fist failed to load');
        a.scene.add(g);a.metrics.track(g,'objects');g.visible=true;
        g.position.set(i?.14:-.14,a.camera.position.y-.15,-.43);g.rotation.set(-1.5,0,i?.88:-.88);
        for(const mesh of g.children[0].children){
          if(!mesh.name.startsWith('mechanical-fist'))continue;
          const previous=mesh.onBeforeRender;
          mesh.layers.set(4);mesh.frustumCulled=false;
          mesh.onBeforeRender=function(...args){
            previous.apply(this,args);
            handsDrawn++;handTriangles+=mesh.geometry.index.count/3;
          };
        }
      }
      const shell=a.objects.root.getObjectByName('orb-housing');
      const far=a.objects.root.getObjectByName('orb-housing-far');
      const guide=a.objects.root.getObjectByName('orb-face-light');
      const guideFar=a.objects.root.getObjectByName('orb-face-light-far');
      const trail=a.objects.root.getObjectByName('glove-trail');
      const sample=gloves.sample.bind(gloves);
      gloves.sample=(side,x,y,z,speed,time,tracked)=>{
        if(tracked)return sample(side,x,y,z,speed,time,tracked);
        const grip=gloves.roots[side==='L'?0:1].position;
        for(const dt of [-1/144,0]){
          sample(side,grip.x,grip.y+.04*Math.sin((time+dt)*24),grip.z+.06*Math.cos((time+dt)*24),4.8,time+dt,true);
        }
      };
      const frame=()=>window.housingFrame((baseTime+t-start)*1000);
      r.setPixelRatio(1);r.setSize(32,32,false);
      r.setScissor(0,0,1,1);r.setScissorTest(true);
      // Read Three's submission counters on every tick. Suppress only raster work
      // between peak candidates, where the same draw calls are replayed on the GPU.
      const gl=r.getContext();
      let submit=false;
      for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const original=gl[name];
        gl[name]=(...args)=>{if(submit)original.apply(gl,args);};
      }
      const renderPeak=new LayerRenderer(r,a.scene,a.camera);
      let calls=0,triangles=0,instances=0,maxTrail=0,peak;
      const fistTriangles=new Set(),otherPeaks=meshes.map(()=>0);
      for(let tick=Math.floor(t*72)+1;t<e.chart.duration;tick++){
        t=tick/72;handsDrawn=handTriangles=0;frame();
        if(handsDrawn!==2||(!before&&handTriangles!==9678))throw Error('Both mechanical fists must draw every frame: '+handsDrawn+' / '+handTriangles);
        calls=Math.max(calls,r.info.render.calls);
        const notes=guide.count+(guideFar?.count??0);
        instances=Math.max(instances,notes);
        const farCount=far?.count??0;
        const submitted=r.info.render.triangles;
        let most=submitted,heaviest=reference.id;
        // Both batches are unculled and keep their counts across housing swaps.
        for(const [i,mesh] of meshes.entries()){
          const delta=shell.count*(mesh.full-reference.full)+farCount*(mesh.far-reference.far);
          const alternative=submitted+delta;
          otherPeaks[i]=Math.max(otherPeaks[i],alternative);
          if(alternative>most){most=alternative;heaviest=mesh.id;}
        }
        maxTrail=Math.max(maxTrail,trail.geometry.drawRange.count/3);
        for(const root of gloves.roots){
          const mesh=root.children[0].children.find(m=>m.visible);
          fistTriangles.add(mesh.geometry.index.count/3);
        }
        if(most>triangles){
          triangles=most;
          const environmentTriangles=a.environment().stats.triangles;
          a.objects.targets.setHousing(heaviest);
          a.metrics.begin();handsDrawn=handTriangles=0;
          submit=true;renderPeak.render();submit=false;
          if(r.info.render.triangles!==triangles)throw Error('Peak renderer counter mismatch');
          if(handsDrawn!==2)throw Error('Both fists must draw at the peak');
          peak={time:t,near:shell.count,far:farCount,notes,handTriangles,housing:heaviest,
            environment:environmentTriangles,layers:a.metrics.snapshot().current};
          a.objects.targets.setHousing(reference.id);
        }
        if(tick%432===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      return {environment,housing:peak.housing,meshes,calls,triangles,instances,maxTrail,fistTriangles:[...fistTriangles],peak,
        housingPeaks:Object.fromEntries(meshes.map(({id},i)=>[id,otherPeaks[i]])),
        accuracy:a.snapshot().result?.accuracy,flightLead:e.approach};
    },{before,environment});
    console.log(stats);
    rows.push(stats);
    await page.close();
  }
  const data={chart:song.id,punchesInFiveSeconds:song.peak,rows};
  await writeFile(out+'/'+(before?'before':'after')+'.json',JSON.stringify(data,null,2));
  if(!before){
    for(const row of rows){
      assert.equal(row.flightLead,5);
      assert.equal(row.accuracy,100);
      assert.equal(row.instances,32);
      assert.equal(row.maxTrail,56);
      assert.deepEqual(row.fistTriangles,[4839]);
      assert.equal(row.peak.handTriangles,9678);
      assert(row.meshes.every(mesh=>mesh.far>0&&mesh.far<=320&&mesh.full<=1800));
      assert(row.calls<=90&&Object.values(row.housingPeaks).every(peak=>peak<=100000),JSON.stringify(row));
    }
    await writeBudget(data);
  }
  return data;
}
async function writeBudget(after){
  const before=await readFile(out+'/before.json','utf8').then(JSON.parse).catch(error=>{
    if(error.code!=='ENOENT')throw error;
  });
  const comparable=before?.chart===after.chart?before.rows:undefined;
  const num=value=>value?.toLocaleString('en-US')??'—';
  const rows=after.rows.map(row=>{
    const old=comparable?.find(entry=>entry.environment===row.environment);
    return `| ${row.environment} | ${num(old?.triangles)} | ${num(row.triangles)} | ${row.calls} | ${old?.housing??'—'} → ${row.housing} | ${row.peak.near} / ${row.peak.far} |`;
  });
  const report=[
    '# OBJ-2b frame budget',
    '',
    'Hard chart `'+after.chart+'` · '+after.punchesInFiveSeconds+' punches in its busiest five seconds.',
    'The 72 Hz desktop first-person replay uses 5 s flight lead, high effects, day lighting and two active glove trails. Both 4,839-triangle fists submit a draw on every after frame.',
    '',
    '| Venue | Before triangles | After triangles | After peak calls | Heaviest housing | Near / far bodies at after peak |',
    '| --- | ---: | ---: | ---: | --- | --- |',
    ...rows,
    '',
    'Before uses OBJ-2 housing geometry and the GLOVE-2 fist swap. After compares all ten housing totals on every frame and verifies each new peak by drawing the corresponding housing. During the 70 ms blend a target can contribute to both body counts.',
    '',
    'Far shells use 136–208 triangles. Targets blend into full detail at 8.5 m and back into far detail past 10.5 m. The direction guide uses the same aperture and aiming data in both batches.',
    '',
  ];
  await writeFile(out+'/budget.md',report.join('\n'));
}
async function stress(){
  const page=await open();await frameCallback(page);
  await page.goto(base+'/play.html?env=lake&fx=high&demo=ui');
  await page.waitForFunction(()=>window.vrgym?.demo());
  await page.evaluate(()=>Promise.all([vrgym.environment().ready,vrgym.artReady,vrgym.ui().ready]));
  const rows=await page.evaluate(async()=>{
    const a=vrgym,t=36.96,{housings}=await import('/src/objects/orbs/housingRegistry.ts');
    const rows=[];
    a.renderer.setAnimationLoop(null);
    for(const {id} of housings)for(const age of [.06,.16,.26]){
      a.selectHousing(id);a.events.emit('reset',{count:32});
      a.demo().wide();a.demo().seek(t);a.demo().stress();
      a.events.emit('energy',{level:4,previous:3,time:t-.2});
      for(let i=0;i<8;i++)a.events.emit('hit',{index:i,noteKind:'punch',x:(i%3-1)*.22,y:1.35,z:-1.4,
        vx:0,vy:0,vz:-5,hand:i%2?'L':'R',grade:'PERFECT',points:400,score:60000+i*400,power:1,speed:7,streak:20,time:t-age});
      window.housingFrame(t*1000);
      const s=a.snapshot();
      rows.push({id,age,calls:s.calls,triangles:s.triangles,objects:s.layerMetrics.current.objects,
        inFlight:a.objects.root.getObjectByName('orb-face-light').count+
          a.objects.root.getObjectByName('orb-face-light-far').count});
    }
    return rows;
  });
  await writeFile(out+'/stress.json',JSON.stringify(rows,null,2));
  for(const row of rows){
    assert(row.calls<=90&&row.triangles<=120000,JSON.stringify(row));
    const core=rows.find(r=>r.id==='core'&&r.age===row.age);
    assert.equal(row.objects.calls,core.objects.calls);
  }
  console.log('10-housing stress peaks',Math.max(...rows.map(r=>r.calls)),Math.max(...rows.map(r=>r.triangles)));
  await page.close();
}
try{
  const mode=process.argv[2];
  if(!mode||mode==='--lobby-only')await lobby();
  if(mode==='--before')await play(true);
  if(!mode||mode==='--play-only')await play();
  if(!mode||mode==='--stress-only')await stress();
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
