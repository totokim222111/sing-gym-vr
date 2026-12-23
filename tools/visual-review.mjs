import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,open,readFile,readdir,rename,stat,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {parseArgs} from 'node:util';
import {createServer} from 'vite';

const workspace=path.resolve(import.meta.dirname,'..');
// Folder of the visual QA harness (capture.mjs, compare.py); set it in the environment.
const harness=process.env.VISUAL_QA_DIR??'';
if(!harness)throw Error('Set VISUAL_QA_DIR to the visual QA harness scripts folder.');
const review=path.join(workspace,'.local/review/visual');
const lock=path.join(workspace,'.local/capture.lock');
const sheets={
  lobby:['entry','lobby-wide','lobby-coach','lobby-board','lobby-strip','list-venue','list-housing'],
  settings:['settings-play','settings-fist','settings-sound','settings-coach','settings-other'],
  flow:['loading','countdown','pause','result','next','summary','award','records','milestones'],
  play:['play-lake','play-lake-night','play-coast','play-coast-night','play-eclipse','play-classic','play-classic-night','play-hit','play-squat','play-weave','play-step','play-guard','play-dark','play-neogym','play-neogym-night','play-bright','play-new','play-deflect','play-forge','play-optic','play-turbine'],
  fists:['fists','fists-night'],
  'sword-play':['sword-play-lake','sword-play-coast','sword-play-eclipse','sword-play-classic','sword-play-classic-night','sword-play-dark','sword-play-neogym','sword-play-bright','sword-play-new','sword-cut','sword-cut-late','sword-double','sword-clang','sword-arc','sword-squat','sword-weave','sword-step','sword-far'],
  'sword-ui':['sword-lobby','sword-list-shell','sword-settings','sword-settings-sound','sword-loading','sword-pause','sword-result','sword-next','sword-summary'],
  'sword-budget':['sword-budget-lake','sword-budget-autumn','sword-budget-dreamwood','sword-budget-clockwork','sword-budget-threemoons','sword-budget-eclipse','sword-budget-classic','sword-budget-coast','sword-budget-rooftop','sword-budget-neogym'],
};
const all=Object.values(sheets).flat();
const mobileEntry='entry-mobile';
const {values:options}=parseArgs({options:{out:{type:'string'},shots:{type:'string'},port:{type:'string'},'project-root':{type:'string'},'audit-only':{type:'boolean'},help:{type:'boolean'}}});
const root=options['project-root']?path.resolve(options['project-root']):workspace;
if(options.help){
  console.log('node tools/visual-review.mjs [--out <dir>] [--shots a,b,c] [--port 5431] [--project-root <dir>] [--audit-only]\n'+[...all,mobileEntry].join(', '));
  process.exit(0);
}
const shots=options.shots?[...new Set(options.shots.split(',').map(s=>s.trim()))]:all;
const known=id=>all.includes(id)||id===mobileEntry;
if(shots.some(s=>!known(s)))throw Error(`Unknown shot: ${shots.filter(s=>!known(s)).join(', ')}`);
const port=Number(options.port??5431);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Port must be between 1 and 65535');
const output=path.resolve(options.out??path.join(review,'baseline'));
await mkdir(output,{recursive:true});
const mount=path.join(output,'evidence.json');
let evidence={};
async function loadEvidence(){
  if(existsSync(mount))evidence=JSON.parse(await readFile(mount,'utf8'));
}
const token=randomUUID();
const accepted=new Map();

function run(executable,args){
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,args,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let log='';
    for(const stream of [child.stdout,child.stderr])stream.on('data',data=>{log+=data;});
    child.once('error',reject);
    child.once('close',code=>code===0?resolve(log):reject(Error(log.trim()||`Exit ${code}`)));
  });
}
async function withLock(job){
  const owner=JSON.stringify({pid:process.pid,token});
  let announced=false;
  for(;;){
    const handle=await open(lock,'wx').catch(error=>{if(error.code!=='EEXIST')throw error;});
    if(handle){try{await handle.writeFile(owner);}finally{await handle.close();}break;}
    const file=await stat(lock).catch(error=>{if(error.code!=='ENOENT')throw error;});
    if(file&&Date.now()-file.mtimeMs>15*60_000){
      await unlink(lock).catch(error=>{if(error.code!=='ENOENT')throw error;});
      continue;
    }
    if(!announced){console.log('Waiting for the active capture batch');announced=true;}
    await delay(2000);
  }
  try{return await job();}finally{
    if(await readFile(lock,'utf8').catch(()=>null)===owner)await unlink(lock);
  }
}
const server=options['audit-only']?null:await createServer({root,configLoader:'bundle',cacheDir:path.join(review,'vite-cache'),server:{host:'127.0.0.1',port,strictPort:true,hmr:false},plugins:[{
  name:'visual-review-evidence',
  configureServer(vite){
    vite.middlewares.use('/__visual-review',async (req,res)=>{
      const id=new URL(req.url,'http://localhost').searchParams.get('shot');
      if(req.method!=='POST'||req.headers['x-visual-review']!==token||!known(id)){
        res.statusCode=404;res.end();return;
      }
      try{
        let body='';
        for await(const data of req){body+=data;if(body.length>6_000_000)throw Error('Review payload too large');}
        accepted.set(id,JSON.parse(body));res.end('ok');
      }catch{res.statusCode=400;res.end();}
    });
  },
}]});
const temporary=id=>path.join(output,`.pending-${id}`);
async function temporarilyRemove(file){await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});}
async function venueSource(){
  const dir=path.join(root,'src/environments');
  const paths=(await readdir(dir,{recursive:true})).filter(name=>name.endsWith('.ts')&&!name.endsWith('.test.ts')).sort();
  const files=await Promise.all(paths.map(name=>readFile(path.join(dir,name))));
  const hash=createHash('sha256');
  for(const [index,file] of files.entries())hash.update(paths[index]).update('\0').update(file);
  return hash.digest('hex').slice(0,12);
}
async function capture(id){
  const base=temporary(id),metricsPath=base+'.metrics.json',png=base+'.png';
  const mobile=id===mobileEntry,entry=mobile||id==='entry';
  const url=`http://127.0.0.1:${port}/index.html?qa=1&env=lake&mood=day`+(id.startsWith('sword-')?'&mode=sword':'')+(id==='entry'?'&emulate=quest&devui=0':'');
  const step=`(async()=>{const hook=window.__qaHook;await hook.goto(${JSON.stringify(entry?'entry':id)});const data=hook.inspect();data.shot=${JSON.stringify(id)};`+
    (entry?`if(document.documentElement.scrollWidth>innerWidth)throw Error('Entry page has horizontal overflow');`:'')+
    (id==='sword-settings-sound'?`const s=await import('/src/objects/orbs/hitSynthesis.ts'),bank=await s.bakeHitSounds();
      data.boxingAudio=s.HIT_GRADES.map((_,g)=>s.HIT_SFX.flatMap((_,v)=>Array.from({length:s.ROUND_ROBINS},(_,r)=>{
        const buffer=bank[s.hitBufferIndex(v,g,r)],samples=buffer.getChannelData(0),n=Math.min(samples.length,Math.round(buffer.sampleRate*.18));
        let peak=0,total=0,early=0;for(let i=0;i<samples.length;i++){const x=samples[i];peak=Math.max(peak,Math.abs(x));total+=x*x;if(i<n)early+=x*x;}
        return [20*Math.log10(peak),10*Math.log10(total/samples.length),10*Math.log10(early/n)];
      })));
      const cut=await import('/src/objects/swords/cutSynthesis.ts'),{AudioBank}=await import('/src/objects/orbs/audio.ts');
      data.cutRolls=await Promise.all(cut.CUT_CHOICES.map(async ({cut:voice})=>{
        const rate=cut.CUT_RATE,context=new OfflineAudioContext(2,Math.ceil(1.16*rate),rate);
        let time=0;
        Object.defineProperty(context,'currentTime',{get:()=>time});
        const audio=new AudioBank(context);
        await audio.prepareCutSamples();
        audio.setCutSfx(voice);
        for(let i=0;i<8;i++){
          time=i/8;
          audio.cut('PERFECT',1,i%2?.4:-.4,i%2?'R':'L',false);
        }
        const output=await context.startRendering();
        let peak=0,sum=0;
        for(let channel=0;channel<2;channel++)for(const x of output.getChannelData(channel)){peak=Math.max(peak,Math.abs(x));sum+=x*x;}
        return {voice,peak:20*Math.log10(peak),rms:10*Math.log10(sum/(2*output.length))};
      }));`:'')+
    `const receipt=await fetch('/__visual-review?shot=${id}',{method:'POST',headers:{'x-visual-review':${JSON.stringify(token)}},body:JSON.stringify(data)});`+
    `if(!receipt.ok)throw Error('Could not save QA evidence');})()`;
  let failure;
  for(let attempt=0;attempt<3;attempt++){
    try{
      const before=await venueSource();
      const log=await run(process.execPath,[`${harness}/capture.mjs`,'--url',url,'--out',png,
          '--metrics-out',metricsPath,...(mobile?['--mobile']:['--width','1440','--height','900','--dpr','1']),'--settle','0','--step-wait','90',
          '--selector',entry?'.title-art':'#stage canvas','--wait-for','!!window.__qaHook || !!document.querySelector("vite-error-overlay")',
          '--step',step]);
      const source={before,after:await venueSource()};
      const data=accepted.get(id);
      if(!data)throw Error('Capture finished without evidence');
      const metrics=JSON.parse(await readFile(metricsPath,'utf8'));
      const browser=JSON.parse(log.slice(log.indexOf('{')));
      const {groups,colors,text,...state}=data;
      state.venueSource=source;
      await writeFile(metricsPath,JSON.stringify({...metrics,graphics:browser.graphics,...state},null,2)+'\n');
      await rename(png,path.join(output,id+'.png'));
      await rename(metricsPath,path.join(output,id+'.metrics.json'));
      evidence[id]={groups,colors,text,graphics:browser.graphics,...state};
      await writeFile(mount,JSON.stringify(evidence,null,2)+'\n');
      console.log(`${id}  ${state.flow}/${state.menu??'–'}  ${state.renderer.calls} draws`);
      return;
    }catch(error){
      failure=error;
      if(!/500 \(Internal Server Error\)|Failed to fetch dynamically imported module|Timeout.*exceeded|502 \(Outdated Optimize Dep\)/i.test(error.message))break;
      if(attempt<2){console.log(`${id}: waiting for the dev server before retrying`);await delay(5000);}
    }finally{await temporarilyRemove(png);await temporarilyRemove(metricsPath);}
  }
  throw failure;
}

const failures=[];
if(server)await withLock(async()=>{try{
  await loadEvidence();
  await server.listen();
  for(const id of shots){
    try{await capture(id);}catch(error){failures.push({id,error:error.message});console.error(`${id}: ${error.message}`);}
  }
  if(!options.shots||shots.includes('play-new')){
    const id='play-new';
    const png=temporary('place-inventory')+'.png';
    try{
      await run(process.execPath,[`${harness}/capture.mjs`,'--url',`http://127.0.0.1:${port}/index.html?qa=1`,
        '--out',png,'--width','1440','--height','900','--dpr','1','--settle','0','--step-wait','0',
        '--wait-for','!!window.__qaHook','--step',`(async()=>{const hook=window.__qaHook;hook.freeze(true);const places=await hook.places();
          const r=await fetch('/__visual-review?shot=${id}',{method:'POST',headers:{'x-visual-review':${JSON.stringify(token)}},body:JSON.stringify(places)});
          if(!r.ok)throw Error('Could not save place inventory');})()`]);
      const places=accepted.get(id);
      if(!Array.isArray(places))throw Error('Venue sweep returned no inventory');
      await writeFile(path.join(output,'places.json'),JSON.stringify(places,null,2)+'\n');
    }catch(error){failures.push({id:'place-inventory',error:error.message});console.error('place-inventory: '+error.message);}
    finally{await temporarilyRemove(png);}
  }
}finally{await server.close();}});
else await loadEvidence();

for(const [name,ids] of Object.entries(sheets)){
  const existing=ids.filter(id=>evidence[id]&&existsSync(path.join(output,id+'.png')));
  if(existing.length)await run('python',[`${harness}/compare.py`,path.join(output,`sheet-${name}.png`),
    ...existing.flatMap(id=>[path.join(output,id+'.png'),id]),'--width','780','--cols','3','--title',`VR GYM · ${name}`]);
}
await audit();
if(failures.length){console.error(failures.map(row=>row.id).join(', ')+' failed');process.exitCode=1;}

async function audit(){
  const readJSON=async file=>JSON.parse(await readFile(path.join(output,file),'utf8'));
  const ids=all.filter(id=>evidence[id]&&existsSync(path.join(output,id+'.metrics.json')));
  const planned=shots.filter(id=>id!==mobileEntry);
  const metrics=await Promise.all(ids.map(id=>readJSON(id+'.metrics.json')));
  const places=existsSync(path.join(output,'places.json'))?await readJSON('places.json'):[];
  const fmt=(n,places=2)=>Number.isFinite(n)?n.toFixed(places):'—';
  const mib=bytes=>bytes/2**20;
  const bytes=textures=>textures.reduce((n,t)=>n+t.w*t.h*t.faces*4*1.33,0);
  const bySource=(textures,exclude=[])=>textures.filter(t=>!exclude.some(other=>other.id===t.id));
  const md=value=>String(value).replaceAll('|','\\|').replaceAll('\n',' ');
  const lines=['# VR GYM visual baseline','',
    'Desktop single-eye simulation at 1440×900, DPR 1 and 1.59 m eye height. Wide views use 72° vertical FOV and board detail shots use the recorded camera zoom. No physical headset was used.',
    '',`Captured ${planned.filter(id=>ids.includes(id)).length}/${planned.length} requested frames.`,
    'The review uses deterministic QA poses and a replay of the shipped chart, with an isolated result history. Animation phases, score, hit effects and interface layout come from the game.',
    'The title uses the existing Quest emulator support check. Other images use the same monoscopic render stack without an immersive session or desktop controls.',
    'The rooftop has authored night lighting and rain and uses its fixed catalog mood. `play-forge`, `play-optic` and `play-turbine` share the gameplay framing and timing because the orb renderer batches one housing per run.',
    'Per-shot state, camera projection, WebGL render counts and renderer type are recorded next to the shared harness measurements.', ''];
  const sources=[...new Set(metrics.flatMap(m=>m.venueSource?[m.venueSource.before,m.venueSource.after]:[]))];
  if(sources.length)lines.push(`The venue source digests observed across this set were ${sources.map(d=>`\`${d}\``).join(', ')}.`, '');
  const missing=planned.filter(id=>!ids.includes(id));
  if(missing.length)lines.push(missing.map(id=>`\`${id}\``).join(', ')+' remain missing.','');
  for(const failure of failures)lines.push(`- \`${failure.id}\` ${md(failure.error.split('\n').find(line=>line.includes('error'))??failure.error.split('\n')[0])}`);
  lines.push('## Materials, shaders and reflection bindings','',
    'Counts are distinct material instances attached to each group in the inspected frame, including inactive pooled meshes and cached boards. Custom variants count unique shader source and defines, or explicit cache keys for injected shaders. Basic, sprite and custom effects without a lighting model count as unlit. Three Standard/Physical and shaders using the game’s microfacet lighting count as PBR. Other lit includes Three toon materials and the painted-light shader family.', '',
    '| Sample and group | Total | Unlit | PBR | Other lit | Custom variants | `envMap` | Bound probe | `normalMap` | `aoMap` |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for(const [id,group] of [['play-lake','objects'],['lobby-board','ui'],['settings-fist','ui'],['play-lake','ui'],['result','ui'],['summary','ui'],['play-lake','coach'],['loading','coach']]){
    const rows=evidence[id]?.groups[group]?.materials;
    if(!rows)continue;
    const count=fn=>rows.filter(fn).length;
    const pbr=count(m=>m.pbr),lit=count(m=>!m.pbr&&(m.lit??/Lambert|Phong|Toon/.test(m.type)));
    lines.push(`| ${id} · ${group} | ${rows.length} | ${rows.length-pbr-lit} | ${pbr} | ${lit} | ${new Set(rows.map(m=>m.custom).filter(Boolean)).size} | ${count(m=>m.env)} | ${count(m=>m.probe?.length)} | ${count(m=>m.normal)} | ${count(m=>m.ao)} |`);
  }
  lines.push('',
    '- Venue assembly binds `lookProbe` in `src/environments/kit/core.ts` via `src/environments/kit/assets.ts`. `src/render/pbr.ts` contains the fallback loader and RGBM reflection lookup. The atlas has four prefiltered roughness bands. Night variants share one live texture allocation and retain a second decoded image.',
    '- `copyLighting` in `src/render/sceneLook.ts` propagates the probe to the orb/housing batches, mechanical glove coatings, and metallic shards through `targets.ts`, `coreMaterial.ts`, `housingMaterial.ts`, `gloveAppearance.ts` and `effects.ts`. The catalog low tier disables the venue probe. Clockwork brass also binds `gardenProbe` directly. UI panorama uniforms perform transmission/refraction of scenery for glass, independently of the metal reflections.',
    '- The map columns count Three material properties. Custom lighting also reads authored vertex/texture-channel AO and computes local normal detail. See `gloveAppearance.ts`, `coreMaterial.ts`, `housingMaterial.ts`, `deck.ts` and `src/render/sceneLook.ts` (`bakeHeightAO`).', '',
    '## Decoded texture estimates','',
    'RGBA-equivalent MiB = width × height × faces × 4 × 1.33 ÷ 2²⁰. The estimate applies the same mip allowance to each image. Counts deduplicate Three texture sources within a group. Engine-reported venue counts are listed separately and can include explicit mip chains and allocations tracked outside material traversal.', '',
    '| Sample and group | Unique bound sources | Estimated MiB |', '|---|---:|---:|');
  for(const [id,group] of [['lobby-board','ui'],['settings-fist','ui'],['loading','ui'],['result','ui'],['summary','ui'],['play-lake','ui'],['play-lake','coach'],['loading','coach'],['play-lake','objects'],['play-forge','objects'],['play-optic','objects'],['play-turbine','objects']]){
    const data=evidence[id]?.groups;
    if(!data?.[group])continue;
    const owned=bySource(data[group].textures,group==='objects'||group==='ui'?data.place.textures:[]);
    lines.push(`| ${id} · ${group} | ${owned.length} | ${fmt(mib(bytes(owned)))} |`);
  }
  const screen=evidence['play-lake']?.groups.ui.textures.filter(t=>t.name?.startsWith('screen:'))??[];
  if(screen.length)lines.push('',`The HUD atlases total ${fmt(mib(bytes(screen)))} MiB (${screen.map(t=>`${t.name} at ${t.w}×${t.h}`).join(', ')}).`);
  lines.push('', '| Venue | Bound sources | Active estimates (MiB) | Additional night decode (MiB) | Engine (MiB) | Probe |',
    '|---|---:|---:|---:|---:|---|');
  for(const place of places){
    const extra=place.nightProbe?mib(bytes([{...place.nightProbe,faces:1}])):0;
    lines.push(`| ${place.id} | ${place.textures.length} | ${fmt(mib(bytes(place.textures)))} | ${fmt(extra)} | ${fmt(mib(place.stats.textureBytes))} | ${place.probe?'yes':'—'} |`);
  }
  if(!places.length)lines.push('| Venue sweep pending | — | — | — | — | — |');
  lines.push('', '## VR typography','',
    'Board native scale is 500 px/m. The angle uses `2 × atan((px / 500) / (2 × distance))`, with a world-height correction for texture density and decorative card/mesh scaling. Distance is eye to plane center at the fixed head pose. These are nominal em heights, so glyphs can be smaller. The list covers Canvas board text seen in these states and does not infer sizes for vector or shader-rendered HUD text.', '',
    '| Board | Shots | Center distance (m) | Canvas font sizes (px) | Angular sizes (°) |', '|---|---|---:|---|---|');
  const fonts=new Map();
  for(const id of ids)for(const [board,rows] of Object.entries(evidence[id].text??{})){
    if(!rows.length)continue;
    const key=JSON.stringify([board,rows[0].distance.toFixed(2),rows.map(r=>[r.px,r.deg.toFixed(3)]).sort((a,b)=>a[0]-b[0])]);
    const previous=fonts.get(key);
    if(previous)previous.shots.push(id);else fonts.set(key,{board,rows,shots:[id]});
  }
  for(const {board,rows,shots} of fonts.values()){
    const ordered=[...rows].sort((a,b)=>a.px-b.px);
    lines.push(`| ${md(board.replace(/^menu:/,''))} | ${shots.join(', ')} | ${fmt(rows[0].distance)} | ${ordered.map(r=>r.px).join(', ')} | ${ordered.map(r=>fmt(r.deg,3)).join(', ')} |`);
  }
  const small=[...fonts.values()].flatMap(({board,rows,shots})=>rows.filter(r=>r.deg<.8).map(r=>({board,shots,...r}))).sort((a,b)=>a.deg-b.deg);
  lines.push('', '### Under 0.8°','');
  for(const row of small)lines.push(`- ${fmt(row.deg,3)}° · ${row.px} px · ${md(row.board.replace(/^menu:/,''))} · ${row.shots.join(', ')} · e.g. “${md(row.font)}”`);
  if(!small.length)lines.push('None observed in the sampled Canvas boards.');
  const palette=new Map();
  for(const id of ids)for(const [rgb,count] of evidence[id].colors??[])palette.set(rgb,(palette.get(rgb)??0)+count);
  const hudSamples=ids.filter(id=>evidence[id].hudQuads);
  lines.push('', '## UI palette','',
    'Frequency counts visible Canvas fill, stroke and gradient assignments, title CSS colors and submitted HUD quad tints. Alpha is collapsed into the same RGB key. Dynamic shader blends and artwork pixels fall outside this count.',
    ...(hudSamples.length?[`HUD tint samples came from ${hudSamples.map(id=>`\`${id}\``).join(', ')}.`]:[]), '',
    [...palette].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([hex,n])=>`\`${hex}\` ×${n}`).join(', '), '',
    '## Render observations','',
    'Desktop `readPixels` measures a repeated frozen render and GPU synchronization. It excludes game simulation and cannot establish Quest frame budgets. `flatRunPct` also counts intentionally flat fills. `clipOver250Pct` uses luma above 250. The DOM title has pixel metrics only.', '',
    '| Shot | P1 | Clipped % | Flat run % | Shimmer | GPU median / p90 (ms) | Draws | Triangles |', '|---|---:|---:|---:|---:|---:|---:|---:|');
  for(const m of metrics)lines.push(`| ${m.shot} | ${m.blackPointP1} | ${fmt(m.clipOver250Pct,3)} | ${fmt(m.flatRunPct,3)} | ${fmt(m.shimmerRatio,3)} | ${fmt(m.medianMs)} / ${fmt(m.p90Ms)} | ${m.renderer.calls} | ${m.renderer.triangles} |`);
  const top=(key,unit,count=3)=>[...metrics].filter(m=>Number.isFinite(m[key])).sort((a,b)=>b[key]-a[key]).slice(0,count).map(m=>`${m.shot} (${fmt(m[key],3)}${unit})`).join(', ');
  const shimmer=metrics.filter(m=>m.shimmerRatio>=1.5);
  const budget=metrics.filter(m=>m.renderer.calls>100||m.renderer.triangles>150000);
  const swordPeaks=metrics.filter(m=>m.budget);
  if(swordPeaks.length)lines.push('', '## Dense dual-sword replay', '',
    '| Venue | Frames | Slashes/s | Lead (s) | Speed (m/s) | Peak calls | Peak triangles |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...swordPeaks.map(m=>`| ${m.venue} | ${m.budget.frames} | ${m.budget.notesPerSecond} | ${m.budget.leadSeconds} | ${m.budget.speed} | ${m.budget.calls} | ${m.budget.triangles} |`));
  for(const m of swordPeaks){
    if(m.budget.calls>90||m.budget.triangles>120000)failures.push({id:m.shot,error:'Over the dual-sword render budget'});
  }
  for(const m of metrics.filter(m=>sheets['sword-play'].includes(m.shot))){
    if(!(m.shimmerRatio<=1.25))failures.push({id:m.shot,error:'Over the dual-sword shimmer budget or unmeasured'});
  }
  lines.push('', `- The highest highlight clipping was in ${top('clipOver250Pct','%')}.`,
    `- The highest flat-run share was in ${top('flatRunPct','%')}.`,
    `- ${shimmer.length?shimmer.map(m=>`${m.shot} (${fmt(m.shimmerRatio,3)})`).join(', ')+' met or exceeded 1.5 shimmer.':'Every measured shimmer ratio was below 1.5.'}`,
    `- The highest p90 render/readback times were in ${top('p90Ms',' ms')}.`,
    `- ${budget.length?budget.map(m=>m.shot).join(', ')+' exceeded 100 draws or 150,000 triangles.':'The sampled frames stayed within 100 draws and 150,000 triangles.'}`, '');
  await writeFile(path.join(output,'audit.md'),lines.join('\n'));
}
