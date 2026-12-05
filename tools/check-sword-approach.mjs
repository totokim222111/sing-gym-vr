// Capture the pre-change shader with `before`, then run `after` for the comparison.
import {execFileSync, spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium} from 'playwright';
import sharp from 'sharp';
import {createServer} from 'vite';
import {withCaptureLock} from './gen/env/zenith/capture-lock.mjs';

const phase = process.argv[2];
const diagnosticOnly = process.argv.includes('--diagnostics');
const reportOnly = process.argv.includes('--report');
const rebuildSheets = process.argv.includes('--sheets');
if (!['before', 'after'].includes(phase)) throw new Error('Usage: node tools/check-sword-approach.mjs before|after');
const root = resolve(import.meta.dirname, '..');
const out = join(root, '.local/review/sword-approach-2');
await mkdir(out, {recursive: true});
const snapshot = join(out, 'finish-before.ts');
const finishPath = join(root, 'src/objects/swordArt/finish.ts');
if (phase === 'before' && !existsSync(snapshot)) await writeFile(snapshot, await readFile(finishPath));
const baseline = await readFile(snapshot, 'utf8');

const width = 1440, height = 1332, fov = 72;
const distances = [12, 8, 6, 4.5, 3.5, 2.5, 1.8, 1.2];
const sweepDistances = Array.from({length: 60}, (_, i) => 30 * (.8 / 30) ** (i / 59));
const beads = ['gel', 'plasma', 'crystal'];
const shells = ['steel', 'rune', 'lacquer'];
const styles = beads.flatMap(bead => shells.map(shell => ({bead, shell, kind: 'directional', id: bead + '+' + shell})))
  .concat(beads.map(bead => ({bead, shell: 'steel', kind: 'any', id: bead + '+any'})));
const examples = ['gel+lacquer', 'crystal+rune', 'plasma+steel'];
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
};

function browserExecutable() {
  if (process.platform !== 'win32') return process.env.CHROME || undefined;
  const isolation = process.env.BROWSER_ISOLATION_DIR;
  if (!isolation) throw new Error('Set BROWSER_ISOLATION_DIR to the folder with isolate-chromium.cjs and BrowserStation.exe.');
  createRequire(import.meta.url)(join(isolation, 'isolate-chromium.cjs'));
  if (!spawn[Symbol.for('codex.isolatedChromium')] || !existsSync(join(isolation, 'BrowserStation.exe'))) {
    throw new Error('Windows Chromium isolation is unavailable.');
  }
  const installs = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA];
  const executable = process.env.CHROME || installs.filter(Boolean)
    .map(base => join(base, 'Google/Chrome/Application/chrome.exe')).find(existsSync);
  if (!executable) throw new Error('Set CHROME to an installed Chromium executable.');
  return resolve(executable);
}

// Inject the measurement hook into the lab only on this server. The baseline imports the
// same geometry, lighting and runtime code from the working tree as the candidate.
const probe = {
  name: 'sword-approach-review',
  enforce: 'pre',
  load(id) {
    if (id.endsWith('/swordArt/finish.ts?before')) return baseline;
  },
  transform(code, id) {
    if (!id.endsWith('/src/lab/swordLab.ts')) return;
    return code.replace('import {artFinish,', 'import {artFinish as currentFinish,')
      .replace('note.kind=kind;note.angle', 'note.kind=params.has("reviewAny")?"any":kind;note.angle')
      + '\nimport {artFinish as baselineFinish} from "../objects/swordArt/finish.ts?before";\n'
      // Function declarations are hoisted, so lab startup can select either shader.
      + 'function artFinish(options) { return (params.get("review") === "before" ? baselineFinish : currentFinish)(options); }\n'
      + `
const reviewEye = new T.PerspectiveCamera(${fov}, ${width}/${height}, .035, 550);
reviewEye.position.y=PLAY_EYE;
const parallelEye=new T.OrthographicCamera();parallelEye.position.copy(reviewEye.position);
const reviewScene=new T.Scene(), reviewGlow=new T.Group();
reviewScene.add(reviewGlow);
const reviewHalos=glows(reviewGlow);
const reviewFinish={before:baselineFinish(),after:currentFinish()};
const reviewNotes=Object.fromEntries(Object.entries(reviewFinish).map(([key,f])=>[key,new SwordNotes(f,16)]));
for(const n of Object.values(reviewNotes))reviewScene.add(n.root);
const reviewRenderer=new T.WebGLRenderer({antialias:true,alpha:true});
const gl=reviewRenderer.getContext();
const mask=new T.ShaderMaterial({fragmentShader:'varying float finish; void main(){gl_FragColor=finish<1.5?vec4(1,0,0,1):vec4(0,1,0,1);}'});
const reviewItem={position:new T.Vector3(0,PLAY_EYE,0),hand:'L',kind:'directional',angle:Math.PI/4,seed:.37};
function reviewStyle(stage,style){
  const f=reviewFinish[stage],n=reviewNotes[stage];
  f.setStyle(style);copyLighting(f.uniforms,getSceneLook(scene).lighting);
  for(const a of Object.values(reviewNotes))a.root.visible=a===n;
  return {f,n};
}
function readReview(size,scale){
  const bytes=new Uint8Array(size*size*4);
  gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
  const low=size/scale, result=new Uint8Array(low*low*4);
  if(scale===1){
    const row=size*4;
    for(let y=0;y<size;y++)result.set(bytes.subarray((size-1-y)*row,(size-y)*row),y*row);
    return result;
  }
  for(let y=0;y<low;y++)for(let x=0;x<low;x++){
    const sum=[0,0,0,0];
    for(let j=0;j<scale;j++)for(let i=0;i<scale;i++){
      const k=4*((size-1-y*scale-j)*size+x*scale+i);
      for(let c=0;c<4;c++)sum[c]+=bytes[k+c];
    }
    for(let c=0;c<4;c++)result[4*(y*low+x)+c]=Math.round(sum[c]/(scale*scale));
  }
  return result;
}
function base64(result){
  let raw='';
  for(let i=0;i<result.length;i+=16384)raw+=String.fromCharCode(...result.subarray(i,i+16384));
  return btoa(raw);
}
function reviewCapture(stage,style,distance,scale,downsample=true,halo=true,virtualWidth=${width},virtualHeight=${height},parallel=false,raw=false,maskOnly=false){
  const {f,n}=reviewStyle(stage,style);
  const projection=virtualHeight/(2*Math.tan(T.MathUtils.degToRad(${fov}/2)));
  const low=2*Math.ceil(.44*projection/(distance-.24))+16, size=low*scale;
  const w=virtualWidth*scale,h=virtualHeight*scale;
  reviewRenderer.setSize(size,size,false);
  reviewRenderer.setViewport((size-w)/2,(size-h)/2,w,h);
  reviewEye.aspect=virtualWidth/virtualHeight;reviewEye.updateProjectionMatrix();
  let eye=reviewEye;
  if(parallel){
    const hh=distance*virtualHeight*.5/projection,hw=hh*reviewEye.aspect;
    Object.assign(parallelEye,{left:-hw,right:hw,top:hh,bottom:-hh,near:.035,far:550});
    parallelEye.updateProjectionMatrix();eye=parallelEye;
  }
  reviewItem.position.set(0,PLAY_EYE,-distance);reviewItem.kind=style.kind;
  reviewHalos.begin(halo);n.glow=reviewHalos;n.begin(.4,reviewEye.position);n.add(reviewItem);n.end();
  const stride=downsample?scale:1;
  let color=null;
  if(!maskOnly){reviewRenderer.render(reviewScene,eye);color=readReview(size,stride);}
  mask.vertexShader=f.material.vertexShader;mask.defines=f.material.defines;mask.needsUpdate=true;
  reviewGlow.visible=false;reviewScene.overrideMaterial=mask;
  reviewRenderer.render(reviewScene,eye);
  const regions=readReview(size,stride);
  reviewScene.overrideMaterial=null;reviewGlow.visible=true;
  return {size:size/stride,color:raw?color:base64(color),regions:raw?regions:base64(regions)};
}
function reviewExtent(stage,style,distance,parallel){
  const frame=reviewCapture(stage,style,distance,4,false,false,1440,900,parallel,true,true);
  const {size,regions}=frame;
  let left=size,right=-1,top=size,bottom=-1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if(!regions[4*(y*size+x)+3])continue;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  return [(right-left+1)*distance,(bottom-top+1)*distance];
}
function reviewNear(style,distance){
  const frames=['before','after'].map(stage=>reviewCapture(stage,style,distance,4,false,true,1440,900,false,true));
  const size=frames[0].size;
  let left=size,right=-1,top=size,bottom=-1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=4*(y*size+x)+3;
    if(!frames[0].regions[i]&&!frames[1].regions[i])continue;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<0||!left||!top||right===size-1||bottom===size-1)throw Error('Invalid near bounds');
  let sum=0;
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const i=4*(y*size+x);
    for(let c=0;c<3;c++)sum+=Math.abs(frames[0].color[i+c]-frames[1].color[i+c]);
  }
  return sum/(3*(right-left+1)*(bottom-top+1));
}
const debug=gl.getExtension('WEBGL_debug_renderer_info');
const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
const finishGPUReview=()=>{const px=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);};
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function reviewCost(style){
  const stages=['before','after'], counts={}, samples={before:[],after:[]};
  reviewEye.aspect=1.6;reviewEye.updateProjectionMatrix();
  reviewRenderer.setSize(1440,900,false);
  reviewHalos.begin(false);
  // Same draw, geometry and pixel workload on both sides. Keep some notes far enough
  // to exercise the filters while the front row covers enough pixels to time fragments.
  for(const stage of stages){
    const {n,f}=reviewStyle(stage,style);
    n.glow=undefined;n.begin(.4,reviewEye.position);
    for(let i=0;i<12;i++){
      const d=[1.15,2.5,5][Math.floor(i/4)];
      reviewItem.position.set((i%4-1.5)*d*.52,PLAY_EYE+(1-Math.floor(i/4))*d*.32,-d);
      reviewItem.kind=style.kind;n.add(reviewItem);
    }
    n.end();
    for(let i=0;i<4;i++)reviewRenderer.render(reviewScene,reviewEye);
    counts[stage]={...reviewRenderer.info.render,
      programs:reviewRenderer.properties.get(f.material).programs?.size,
      textures:reviewRenderer.info.memory.textures};
    finishGPUReview();
  }
  const frames=18;
  for(let round=0;round<14;round++)for(const stage of (round%2?['after','before']:stages)){
    reviewStyle(stage,style);
    const query=timer&&gl.createQuery(),t=performance.now();
    if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
    for(let i=0;i<frames;i++)reviewRenderer.render(reviewScene,reviewEye);
    if(query)gl.endQuery(timer.TIME_ELAPSED_EXT);
    finishGPUReview();
    const elapsed=(performance.now()-t)/frames;
    if(query){
      let attempts=0;
      while(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&++attempts<200)await wait(5);
      if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(timer.GPU_DISJOINT_EXT)){
        const ms=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6/frames;
        if(ms>0)samples[stage].push(ms);
      }
      gl.deleteQuery(query);
    }else samples[stage].push(elapsed);
  }
  return {counts,samples,timer:!!timer,renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
}
function reviewLogs(){
  return (reviewRenderer.info.programs??[]).flatMap(({program,name})=>[
    !gl.getProgramParameter(program,gl.LINK_STATUS)?name+' link failed':'',
    gl.getProgramInfoLog(program)?.trim(),
    ...(gl.getAttachedShaders(program)??[]).map(s=>gl.getShaderInfoLog(s)?.trim()),
  ].filter(Boolean));
}
Object.assign(window,{reviewCapture,reviewExtent,reviewNear,reviewCost,reviewLogs});
`;
  },
};

function rgb(frame) {
  const data=Buffer.alloc(frame.size*frame.size*3);
  for(let i=0,j=0;i<frame.color.length;i+=4,j+=3)frame.color.copy(data,j,i,i+3);
  return data;
}
function image(frame,channels=4,data=frame.color) {
  return sharp(data,{raw:{width:frame.size,height:frame.size,channels}});
}
async function target(page, stage, style, distance, scale=1, downsample=true, halo=true, w=width, h=height, parallel=false) {
  const result = await page.evaluate(args=>window.reviewCapture(...args),[stage,style,distance,scale,downsample,halo,w,h,parallel]);
  return {size:result.size,color:Buffer.from(result.color,'base64'),regions:Buffer.from(result.regions,'base64')};
}
function bounds(frame) {
  const {size,regions:data}=frame;
  let left=size,right=-1,top=size,bottom=-1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if(data[4*(y*size+x)+3]===0)continue;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<0||!left||!top||right===size-1||bottom===size-1)throw new Error('Invalid mesh bounds');
  return {left,top,width:right-left+1,height:bottom-top+1};
}
function rgbDifference(a,b) {
  if(a.length!==b.length)throw new Error('Image dimensions differ');
  let sum=0;
  for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);
  return sum/a.length;
}
function gaussian(input,size) {
  const weights=Array.from({length:11},(_,i)=>Math.exp(-((i-5)**2)/(2*1.5**2)));
  const sum=weights.reduce((a,b)=>a+b);
  const pass=new Float32Array(input.length), output=new Float32Array(input.length);
  for(const [source,dest,horizontal] of [[input,pass,true],[pass,output,false]]){
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)for(let i=-5;i<=5;i++){
      const u=x+(horizontal?i:0),v=y+(horizontal?0:i);
      if(u<0||u>=size||v<0||v>=size)continue;
      const start=3*(v*size+u), end=3*(y*size+x), weight=weights[i+5]/sum;
      for(let c=0;c<3;c++)dest[end+c]+=source[start+c]*weight;
    }
  }
  return output;
}
function measureMatch(shown,ideal){
  const {size}=shown,a=gaussian(rgb(shown),size),b=gaussian(rgb(ideal),size);
  let sum=0,coverage=0;
  const stride=size+1,prefix=new Float64Array(stride*stride);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,j=3*i,k=(y+1)*stride+x+1;
    const delta=(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]))/3;
    const weight=ideal.regions[4*i+3]/255;sum+=delta*weight;coverage+=weight;
    prefix[k]=delta+prefix[k-1]+prefix[k-stride]-prefix[k-stride-1];
  }
  let block=0;
  for(let y=0;y<=size-8;y++)for(let x=0;x<=size-8;x++){
    block=Math.max(block,(prefix[(y+8)*stride+x+8]+prefix[y*stride+x]-prefix[y*stride+x+8]-prefix[(y+8)*stride+x])/64);
  }
  return {mad:sum/coverage,block};
}
function tone(frame){
  // Use pixels wholly occupied by a single region, to keep black and the other material out of the mean.
  return ['bead','cone'].map((_,role)=>{
    let weight=0;const sum=[0,0,0];
    for(let i=0;i<frame.color.length;i+=4){
      if(frame.regions[i+role]!==255)continue;
      weight++;
      for(let c=0;c<3;c++)sum[c]+=frame.color[i+c];
    }
    return weight?sum.map(x=>x/weight):null;
  });
}

async function shimmer(page){
  return page.locator('canvas').first().evaluate(canvas=>{
    const {width,height}=canvas;
    const ctx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true});
    const read=dx=>{
      window.__qaHook.render(dx,0);ctx.drawImage(canvas,0,0);
      return ctx.getImageData(0,0,width,height).data;
    };
    const a=read(0),b=read(.5);
    const luma=(data,i)=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    let change=0,gradient=0;
    for(let y=0;y<height;y++)for(let x=1;x<width-1;x++){
      const i=4*(y*width+x);
      change+=Math.abs(luma(a,i)-luma(b,i));
      gradient+=Math.abs(luma(a,i+4)-luma(a,i-4))/2;
    }
    return change/Math.max(.5*gradient,.05*(width-2)*height);
  });
}

async function sweep(page,style){
  const frames=[];
  for(const distance of sweepDistances){
    const frame=await target(page,phase,style,distance);
    const box=bounds(frame);
    const crop=await image(frame,3,rgb(frame)).extract(box).resize(128,128,{fit:'fill'}).raw().toBuffer();
    frames.push({distance,box,crop});
  }
  const steps=frames.slice(1).map((f,i)=>({from:frames[i].distance,to:f.distance,mad:rgbDifference(frames[i].crop,f.crop)}));
  const typical=median(steps.map(s=>s.mad)),largest=steps.reduce((a,b)=>a.mad>=b.mad?a:b);
  return {largest,median:typical,ratio:largest.mad/typical};
}

async function sheet(rows,stage=phase){
  const cell=400,label=155,head=30,w=label+cell*distances.length,h=head+cell*rows.length;
  const layers=[{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <g font-family="Arial,sans-serif" font-size="14" fill="#cbced0">
    ${distances.map((d,i)=>`<text x="${label+i*cell+cell/2}" y="20" text-anchor="middle">${d} m</text>`).join('')}
    ${rows.map(({label},i)=>`<text x="12" y="${head+i*cell+cell/2}">${label}</text>`).join('')}
    </g></svg>`),left:0,top:0}];
  for(const [row,{frames}] of rows.entries())for(const [col,frame] of frames.entries()){
    const box=bounds(frame);
    const size=Math.max(box.width,box.height)+4;
    if(size>cell)throw new Error('Sheet cell would shrink the target');
    const crop={left:Math.round(box.left+(box.width-size)/2),top:Math.round(box.top+(box.height-size)/2),width:size,height:size};
    const input=await image(frame,3,rgb(frame)).extract(crop).resize(cell,cell,{kernel:'nearest'}).png().toBuffer();
    layers.push({input,left:label+col*cell,top:head+row*cell});
  }
  await sharp({create:{width:w,height:h,channels:3,background:'#000'}}).composite(layers).png().toFile(join(out,`match-${stage}.png`));
}

async function near(page,style,distance){
  return page.evaluate(([style,distance])=>window.reviewNear(style,distance),[style,distance]);
}

function gpuLoad(){
  try{return execFileSync('nvidia-smi',['--query-gpu=name,utilization.gpu','--format=csv,noheader'],{encoding:'utf8',windowsHide:true}).trim();}
  catch{return 'unavailable';}
}
async function measure(context){
  const page=context.pages()[0]??await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{
    if(msg.type()==='error'||/shader info log|shader error|shader warning/i.test(msg.text()))errors.push(msg.text());
  });
  const open=async(style,mood,stage=phase)=>{
    await page.goto(`http://127.0.0.1:5313/lab/sword-lab.html?t=.4&place=lake&view=near&review=${stage}&force=1&bead=${style.bead}&shell=${style.shell}&mood=${mood}${style.kind==='any'?'&reviewAny':''}`);
    await page.waitForFunction(()=>window.swordLab?.ready===true);
    await page.evaluate(()=>window.swordLab.freeze(true));
  };
  if(diagnosticOnly){
    await open(styles[0],'day');
    const result=await diagnose(page);
    result.shimmer={};
    for(const style of styles.filter(x=>x.kind==='any')){
      await open(style,'day','before');
      result.shimmer[style.id]=await shimmer(page);
    }
    if(rebuildSheets){
      for(const stage of ['before','after']){
        const rows=[];
        for(const id of examples){
          const style=styles.find(x=>x.id===id);
          await open(style,'day',stage);
          const shown=[],ideal=[];
          for(const distance of distances){
            shown.push(await target(page,stage,style,distance));
            ideal.push(await target(page,stage,style,distance,8));
          }
          rows.push({label:id+' shown',frames:shown},{label:'ideal',frames:ideal});
        }
        await sheet(rows,stage);
      }
    }
    if(errors.length)throw new Error(errors.join('\n'));
    return result;
  }
  const results={},rows=[];
  for(const style of styles){
    const entry=results[style.id]={};
    for(const mood of ['day','night']){
      await open(style,mood);
      const matches=[],shownRow=[],idealRow=[];
      for(const distance of distances){
        const shown=await target(page,phase,style,distance);
        const ideal=await target(page,phase,style,distance,8);
        matches.push({distance,...measureMatch(shown,ideal),tone:tone(shown),idealTone:tone(ideal)});
        shownRow.push(shown);idealRow.push(ideal);
      }
      entry[mood]=matches;
      if(mood==='day'){
        if(examples.includes(style.id)){
          rows.push({label:style.id+' shown',frames:shownRow},{label:'ideal',frames:idealRow});
        }
        entry.step=await sweep(page,style);
        entry.shimmer=await shimmer(page);
        if(style.kind==='directional'){
          if(phase==='after'){
            entry.gpuLoad=[gpuLoad()];
            entry.cost=await page.evaluate(style=>window.reviewCost(style),style);
            entry.gpuLoad.push(gpuLoad());
            entry.near={2.5:await near(page,style,2.5),1:await near(page,style,1)};
          }
        }
      }
      errors.push(...await page.evaluate(()=>[...window.swordLab.shaderLog(),...window.reviewLogs()]));
      if(errors.length)throw new Error(errors.join('\n'));
    }
    const cases=[...entry.day,...entry.night];
    const mad=Math.max(...cases.map(x=>x.mad)),block=Math.max(...cases.map(x=>x.block));
    console.log(phase,style.id,{mad,block,step:entry.step.ratio,shimmer:entry.shimmer,near:entry.near,
      gpu:entry.cost&&median(entry.cost.samples.after)/median(entry.cost.samples.before)});
    await writeFile(join(out,phase+'.partial.json'),JSON.stringify(results,null,2)+'\n');
  }
  const ordered=examples.flatMap(id=>{const i=rows.findIndex(row=>row.label===id+' shown');return rows.slice(i,i+2);});
  await sheet(ordered);
  await rm(join(out,phase+'.partial.json'),{force:true});
  return results;
}


async function stepPair(page,stage,style,from,to,scale,halo,w=width,h=height){
  const frames=[];
  for(const distance of [from,to])frames.push(await target(page,stage,style,distance,scale,false,halo,w,h));
  const crops=await Promise.all(frames.map(f=>image(f,3,rgb(f)).extract(bounds(f)).resize(128,128,{fit:'fill'}).raw().toBuffer()));
  return {mad:rgbDifference(...crops),extents:frames.map(bounds),crops};
}

async function diagnose(page){
  const outline={},steps={},layers=[];
  const oldFrom=sweepDistances[4],oldTo=sweepDistances[5];
  for(const style of styles.filter(s=>s.kind==='any')){
    outline[style.id]={};
    for(const stage of ['before','after']){
      const full=[];
      for(const distance of [6,4.5,3.5,2.5,1.8,1.2,1,.8]){
        const perspective=await page.evaluate(args=>window.reviewExtent(...args),[stage,style,distance,false]);
        const parallel=await page.evaluate(args=>window.reviewExtent(...args),[stage,style,distance,true]);
        full.push({distance,perspective,parallel});
      }
      outline[style.id][stage]=full;
    }
  }
  const after=JSON.parse(await readFile(join(out,'after.json'),'utf8'));
  const worst=styles.reduce((a,b)=>after[a.id].step.ratio>=after[b.id].step.ratio?a:b);
  const {from,to}=after[worst.id].step.largest;
  const gelRune={bead:'gel',shell:'rune',kind:'any',id:'gel+rune any'};
  const bands=[
    {style:gelRune,from:sweepDistances[4],to:sweepDistances[5]},
    {style:worst,from,to},
  ];
  for(const [i,{style,from,to}] of bands.entries()){
    steps[i]={id:style.id,from,to};
    for(const stage of ['before','after']){
      steps[i][stage]={};
      for(const [scale,halo,w,h] of [[1,true,width,height],[1,false,width,height],[8,true,width,height],[8,false,width,height],[4,true,1440,900],[4,false,1440,900]]){
        const {crops,...stats}=await stepPair(page,stage,style,from,to,scale,halo,w,h);
        const key=scale+(halo?' halo':' mesh');
        steps[i][stage][key]=stats;
        if((scale===1||scale===8)&&halo)for(const [col,input] of crops.entries()){
          layers.push({input,raw:{width:128,height:128,channels:3},left:col*128,top:(layers.length-col)*64});
        }
      }
    }
  }
  await sharp({create:{width:256,height:128*layers.length/2,channels:3,background:'#000'}})
    .composite(layers).png().toFile(join(out,'step-detail.png'));
  return {outline,steps};
}

const fixed=x=>Number.isFinite(x)?x.toFixed(3):'unavailable';
const pair=(a,b)=>fixed(a)+' → '+fixed(b);
const at=x=>x.mood+' '+x.distance+' m';
const maxBy=(array,key)=>array.reduce((a,b)=>a[key]>=b[key]?a:b);
function matchCases(dataset,key){
  return styles.flatMap(({id})=>['day','night'].flatMap(mood=>dataset[id][mood].map(x=>({...x,id,mood}))))
    .sort((a,b)=>b[key]-a[key]);
}
function toneCases(dataset,key){
  const cases=[];
  for(const {id} of styles)for(const mood of ['day','night']){
    const frames=dataset[id][mood],near=frames.at(-1)[key];
    for(const frame of frames)for(const [i,region] of ['bead','cone'].entries()){
      if(!frame[key][i]||!near[i])continue;
      const drift=frame[key][i].map((x,c)=>Math.abs(x-near[i][c]));
      cases.push({id,mood,region,distance:frame.distance,drift,worst:Math.max(...drift)});
    }
  }
  return cases.sort((a,b)=>b.worst-a.worst);
}

async function report(before,after,diagnostics){
  const summary=[],failures=[];
  const location=x=>x.id+' '+at(x);
  for(const [key,limit] of [['mad',3],['block',10]]){
    const [a]=matchCases(before,key), b=matchCases(after,key);
    summary.push('| '+key+' | '+fixed(a[key])+' '+location(a)+' | '+fixed(b[0][key])+' '+location(b[0])+' | '+limit+' |');
    for(const x of b.filter(x=>x[key]>limit))failures.push(location(x)+' '+key+' '+fixed(x[key])+' > '+limit);
  }
  const tonesA=toneCases(before,'tone'),tonesB=toneCases(after,'tone'),ideal=toneCases(after,'idealTone');
  for(const region of ['bead','cone']){
    const a=tonesA.find(x=>x.region===region),b=tonesB.find(x=>x.region===region),i=ideal.find(x=>x.region===region);
    summary.push(`| ${region} tone | ${fixed(a.worst)} ${location(a)} | ${fixed(b.worst)} ${location(b)} | 4 (candidate ideal ${fixed(i.worst)} ${location(i)}) |`);
    for(const x of tonesB.filter(x=>x.region===region&&x.worst>4)){
      failures.push(`${location(x)} ${region} tone ${x.drift.map(fixed).join(' / ')} > 4 on at least one channel`);
    }
  }
  const rows=[],costRows=[],matchRows=[];
  for(const {id} of styles){
    const a=before[id],b=after[id],step=s=>`${fixed(s.ratio)} (${fixed(s.largest.from)}–${fixed(s.largest.to)} m)`;
    rows.push(`| ${id} | ${step(a.step)} | ${step(b.step)} | ${pair(a.shimmer??diagnostics?.shimmer?.[id],b.shimmer)} | ${fixed(b.near?.[2.5])} / ${fixed(b.near?.[1])} |`);
    if(b.step.ratio>2)failures.push(`${id} step ${fixed(b.step.ratio)} > 2`);
    if(b.shimmer>1.20)failures.push(`${id} shimmer ${fixed(b.shimmer)} > 1.20`);
    if(b.near)for(const [distance,mad] of Object.entries(b.near))if(mad>1)failures.push(`${id} ${distance} m near MAD ${fixed(mad)} > 1`);
    const aCases=['day','night'].flatMap(m=>a[m].map(x=>({...x,mood:m})));
    const bCases=['day','night'].flatMap(m=>b[m].map(x=>({...x,mood:m})));
    const worst=(cases,key)=>{const x=maxBy(cases,key);return fixed(x[key])+' '+at(x);};
    matchRows.push(`| ${id} | ${worst(aCases,'mad')} → ${worst(bCases,'mad')} | ${worst(aCases,'block')} → ${worst(bCases,'block')} |`);
    if(!b.cost)continue;
    const {counts,samples,renderer,timer}=b.cost;
    const m=median(samples.before),n=median(samples.after),r=n/m;
    const count=key=>counts.before[key]+' → '+counts.after[key];
    if(!Number.isFinite(r))failures.push(`${id} no valid GPU timings`);
    else if(r>1.1)failures.push(`${id} GPU cost ${fixed(r)} > 1.1`);
    for(const key of ['calls','programs','textures'])if(counts.before[key]!==counts.after[key])failures.push(`${id} ${key} changed`);
    costRows.push(`| ${id} | ${pair(m,n)} | ${fixed(r)} | ${count('calls')} | ${count('programs')} | ${count('textures')} | ${timer?'timer query':'GPU-completed wall clock'} | ${b.gpuLoad.join(' → ')} |`);
    if(costRows.length===1)costRows.unshift('Renderer '+renderer+'.','','| Style | ms before → after | Ratio | Calls | Programs per material | Textures | Timing | nvidia-smi before → after |','| --- | ---: | ---: | --- | --- | --- | --- | --- |');
  }
  const lines=[
    '# Sword target surface during approach','',
    '1440 × 1332, 72° vertical FOV, 15.998915920578385 center pixels per degree, DPR 1, no supersampling in shown. The lens is rectilinear. A centered crop uses the full projection and shader viewport. The original 4× MSAA is enabled. The ideal uses an 8× render per axis and an exact box average of the display RGB bytes. The camera, time (.4 s), seed (.37), hand and angle (45°) are fixed. The lake supplies day and night lighting with a black backdrop. The measured free-cut samples use the steel collar. The comparison sheets show daylight.',
    '',
    'MAD is in 8-bit channel units after σ = 1.5 px Gaussian blur, weighted by the ideal mesh coverage. Block MAD is the largest average of all sliding 8 × 8 blocks after the same blur. Tone uses fully covered pixels of each material and the matching mood and style at 1.2 m. The JSON files contain both RGB means and all distances. Sheet cells use nearest-neighbour zoom to compare the material at each distance.',
    '',
    '| Metric (out of 255) | Worst before | Worst after | Limit |','| --- | --- | --- | --- |',...summary,'',
    '| Style | Mask MAD at worst distance, before → after | Block MAD at worst distance, before → after |','| --- | --- | --- |',...matchRows,'',
    'Step follows the previous metric over the same 60 logarithmic distances. It crops to the nonzero MSAA mesh bounds and resizes both frames to 128 × 128, including halo inside the crop. Shimmer uses the prior 42-note gallery at 1440 × 900 and a half-pixel horizontal shift. The three any-only rows use the same gallery coordinates with all entries set to free cuts. Near MAD covers the union of mesh bounds at 1440 × 900 with 4× sampling in each axis, in daylight.',
    '',
    '| Style | Step before | Step after | Shimmer before → after | Near MAD, 2.5 m / 1 m |','| --- | --- | --- | --- | --- |',...rows,'',
    '## Shader changes','',
    '| Surface | Previous distance response | Current footprint treatment |','| --- | --- | --- |',
    '| Cone ground, slit, rim and tip | Flat far finishes, widened slit and channel, additional bright far rim and tip colour | Same close surface and physical widths. Slit and channel use interval coverage. |',
    '| Steel | Brush, hammering, seams and rivets attenuated | Integrated sine ridges, periodic seams and filtered rivet shapes. |',
    '| Rune stone | Smoothed stone normal, weakened grain and chips, grooves replaced by solid teal | Hewn stone normals and chip colour, mean grain and fleck coverage, periodic chevrons and coverage of groove floors, walls and frames. |',
    '| Lacquer and gold | Inlay faded into a band, hue became less saturated, engraving disappeared | Antialiased contour coverage for flowers, veins, leaves and lozenges, angular cell averages when unresolved, integrated thin bands, interference and engraving. |',
    '| Gel and plasma | Bubbles, meniscus and filaments faded, glass edge weakened | Filtered bubble and meniscus profiles, area-preserving bolt cross-sections and a filtered glass edge. |',
    '| Crystal | Facet normals and brightness changed to round shading and a new core glow | Blend the reflected and refracted radiance across facet boundaries, filter edge highlights and star profiles. |',
    '| Reflections | Screen footprint widened the reflection and hid the softbox grid | Filter the cards and pin while retaining their colour contribution and the grid’s physical size. |','',
    '## Cost','',
    'The after-to-before cost ratio uses the median of 14 alternating batches of 18 warmed renders for each shader in one page and WebGL context. Each draw has 12 instances of the same geometry. These timings include the draw and clear for the fragment workload, without the halo or diagnostics. The raw samples are in after.json. A timing recorded while the GPU is busy is provisional.',
    '',...costRows,'',
  ];
  if(diagnostics){
    lines.push('## Outline and step controls','');
    for(const [id,stages] of Object.entries(diagnostics.outline)){
      const deviation=(stage,key)=>{
        const rows=stages[stage],refs=[0,1].map(i=>median(rows.map(x=>x[key][i])));
        return Math.max(...rows.flatMap(x=>x[key].map((v,i)=>100*Math.abs(v/refs[i]-1))));
      };
      lines.push(`- ${id} 4× extent × distance deviation. Perspective ${pair(deviation('before','perspective'),deviation('after','perspective'))}%. Parallel projection control ${pair(deviation('before','parallel'),deviation('after','parallel'))}%.`);
    }
    lines.push('','| Style and pair | Rasterization | Step MAD (out of 255) |','| --- | --- | ---: |');
    for(const entry of Object.values(diagnostics.steps))for(const key of Object.keys(entry.before)){
      lines.push(`| ${entry.id??'gel+any'} ${fixed(entry.from)}–${fixed(entry.to)} m | ${key} | ${pair(entry.before[key].mad,entry.after[key].mad)} |`);
    }
    lines.push('','A fixed-depth parallel projection removes the variation in apparent extent. In the perspective view the nearest corners contribute more as the crystal fills the frame. The silhouette test excludes the halo. The time and seed are frozen, so the jelly wobble and sparkle do not advance. The halo is a world-size billboard and its near-eye fade is at 0.34–0.53 m.','');
    lines.push('','The 4× step control uses the earlier 1440 × 900 projection. In step-detail.png each pair is laid out with the earlier frame on the left. In each four-row group, native before, 8× before, native after, 8× after. Both pairs use bounding-box crops.','');
  }
  lines.push('## Exceeded limits','',...failures.map(x=>'- '+x),'');
  await writeFile(join(out,'numbers.md'),lines.join('\n'));
  if(failures.length)process.exitCode=1;
}

if(!reportOnly){
  const executablePath=browserExecutable();
  const results=await withCaptureLock(root,async()=>{
    const profile=await mkdtemp(join(tmpdir(),'sword-approach-2-'));
    let server,context;
    try{
      server=await createServer({root,configFile:false,appType:'mpa',plugins:[probe],
        cacheDir:join(out,'vite-cache'),optimizeDeps:{entries:['lab/sword-lab.html']},
        server:{host:'127.0.0.1',port:5313,strictPort:true,hmr:false,watch:null},
      });
      await server.listen();
      context=await chromium.launchPersistentContext(profile,{
        executablePath,headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11'],
        viewport:{width:1440,height:900},deviceScaleFactor:1,
      });
      return await measure(context);
    }finally{
      try{await context?.close();}
      finally{await server?.close();await rm(profile,{recursive:true,force:true,maxRetries:5});}
    }
  });
  await writeFile(join(out,diagnosticOnly?'diagnostics.json':phase+'.json'),JSON.stringify(results,null,2)+'\n');
}
if(phase==='after'&&existsSync(join(out,'before.json'))&&existsSync(join(out,'after.json'))){
  const read=async name=>JSON.parse(await readFile(join(out,name+'.json'),'utf8'));
  await report(await read('before'),await read('after'),existsSync(join(out,'diagnostics.json'))?await read('diagnostics'):null);
}
