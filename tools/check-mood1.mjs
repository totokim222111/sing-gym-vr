import {chromium} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import sharp from 'sharp';
import assert from 'node:assert/strict';

const before=process.argv.includes('--before'),out='tools/shots/mood1',base='.local/mood1-before';
await Promise.all([mkdir(out,{recursive:true}),mkdir(base,{recursive:true})]);
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1152,height:720}}),errors=[],report=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
await page.routeWebSocket('ws://127.0.0.1:5189/**',s=>s.send('{"type":"connected"}'));
await page.route(u=>u.pathname==='/src/app/play.ts',async route=>{
 const r=await route.fetch(),s=await r.text(),token='renderer.setAnimationLoop((ms) => {';
 assert(s.includes(token));await route.fulfill({response:r,body:s.replace(token,'renderer.setAnimationLoop(window.moodFrame = (ms) => {')});
});
async function strip(name,images){
 const width=images.length===3?576:768,h=width*5/8;
 const thumbs=await Promise.all(images.map(i=>sharp(i).resize(width,h).png().toBuffer()));
 await sharp({create:{width:width*images.length,height:h,channels:3,background:'#101321'}}).composite(thumbs.map((input,i)=>({input,left:i*width,top:0}))).png().toFile(out+'/'+name+'.png');
}
async function rgb(img){return sharp(img).removeAlpha().raw().toBuffer();}
async function luminance(img){const p=await rgb(img);let sum=0;for(let i=0;i<p.length;i+=3)sum+=p[i]*.2126+p[i+1]*.7152+p[i+2]*.0722;return sum/(p.length/3);}
async function diff(a,b){const x=await rgb(a),y=await rgb(b);let sum=0,max=0;for(let i=0;i<x.length;i++){const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(d,max);}return {mae:sum/x.length,max};}
async function shot(env,kind,mood='day'){
 const result=await page.evaluate(async({env,kind,mood})=>{
 const a=vrgym,c=a.camera,r=a.renderer,d=a.demo(),g=a.objects.gloves,targets=a.objects.targets,bodies=a.objects.bodies;
 a.selectEnvironment(env);await a.environment().ready;a.selectMood?.(mood);d.seek(3.51);a.events.emit('reset',{count:40});
 const front=kind==='front'||kind==='legacyFront',stage=kind==='stage',impact=kind==='impact',approach=kind.startsWith('approach'),close=kind.endsWith('close'),wide=kind.endsWith('wide');
 c.position.set(0,1.6,0);c.up.set(0,1,0);c.fov=66;c.lookAt(0,1.39,-2.8);
 if(stage||impact){c.position.set(.05,1.65,.35);c.fov=stage?84:66;c.lookAt(0,stage?0:.35,stage?-.95:-1.35);}
 if(wide){c.position.set(0,1.60,.15);c.fov=66;c.lookAt(0,1.06,-2.4);}
 if(stage){c.position.set(.4,7.8,4.7);c.fov=80;c.lookAt(0,0,1.4);}
 if(close){c.position.set(.35,1.57,-.72);c.fov=52;c.lookAt(0,1.43,-1.9);}
 c.updateProjectionMatrix();c.updateMatrixWorld(true);for(const hand of g.roots)hand.visible=front||stage;
 d.populate=()=>{
  const put=(i,hand,dir,x,y,z)=>targets.put(i,{k:'punch',hand,dir,t:4,b:8,col:0,row:'mid'},x,y,z,1.4,0,0,kind==='legacyFront'?21.15:10.85,false,1.35);
  if(front){put(0,'L','R',-.40,1.42,-1.22);put(1,'R','F',.50,1.47,-1.88);put(2,'L','U',.06,1.09,-3.7);put(3,'R','D',.17,1.68,-6.4);}
  if(stage||impact){put(0,'L','R',-.46,1.13,-1.84);put(1,'R','UL',.40,1.08,-1.39);}
  if(approach)put(0,'L','F',-.18,1.42,[-10.9,-4.0,-.76][Number(kind.at(-1))]);
  if(!front&&!stage&&!impact&&!approach){
    const k=kind.split('-')[0],t=3.51+(wide?2.28:1.84)/2.6;
    bodies.begin(3.51,.16,1.6,'normal',(wide?11.5:22)/2.6,0,.68,'normal');
    bodies.put(4,{k,t,b:4,len:1.25,dir:'LR',side:'L',count:3,interval:.25},3.51);
  }
 };
 if(impact) a.events.emit('hit',{noteKind:'punch',index:0,x:.40,y:1.08,z:-1.39,vx:1,vy:.2,vz:-3,hand:'R',grade:'PERFECT',time:3.51-.026,streak:3,points:100,score:100,power:1,speed:3});
 window.moodFrame(17420);
 if(!window.moodBaseline&&front){
   // AR panels fetch their own small panorama on their first draw in each environment.
   const frost=[];
   a.scene.traverse(o=>{for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat?.uniforms?.uGlassProjection)frost.push(mat.uniforms);});
   const deadline=performance.now()+15000;
   while(frost.length&&!frost.some(u=>u.uGlassPanorama.value.name==='glass:frost-'+env)){
     if(performance.now()>deadline)throw Error('AR panorama not ready: '+env);
     await new Promise(done=>requestAnimationFrame(done));window.moodFrame(17420);
   }
 }
 window.moodFrame(17420);
 const s=a.snapshot(),png=r.domElement.toDataURL().split(',')[1];
 let sky;
 if(front){const mask=c.layers.mask;c.layers.set(0);r.clear();r.render(a.scene,c);sky=r.domElement.toDataURL().split(',')[1];c.layers.mask=mask;}
 return {png,sky,calls:s.calls,triangles:s.triangles};
 },{env,kind,mood});
 const image=Buffer.from(result.png,'base64');delete result.png;
 const sky=result.sky?Buffer.from(result.sky,'base64'):null;delete result.sky;
 const luma=await luminance(image);assert(luma>5&&luma<245);
 return {image,sky,luma,...result};
}
try{
 await page.goto('http://127.0.0.1:5189/play.html?env=lake&fx=high&art=new&demo=ui&mood=day');
 await page.waitForFunction(()=>window.vrgym&&window.moodFrame);
 await page.evaluate(b=>window.moodBaseline=b,before);
 await page.evaluate(()=>Promise.all([vrgym.artReady,vrgym.environment().ready,vrgym.ui().ready]));
 await page.addStyleTag({content:'html,body,main,#stage{width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;overflow:hidden!important}#controls,#stage header{display:none!important}'});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await page.evaluate(()=>{
   const a=vrgym;a.renderer.setAnimationLoop(null);
   for(const [i,g] of a.objects.gloves.roots.entries()){
     a.scene.add(g);a.metrics.track(g,'objects');g.position.set(i?.19:-.19,1.43,-.36);
     g.rotation.set(1.95,i?-.15:.15,i?.42:-.42);
   }
 });
 for(const env of ['lake','coast','isles']){
   const day=await shot(env,'front'),key=base+'/front-'+env;
   if(before){await writeFile(key+'.png',day.image);await writeFile(key+'-env.png',day.sky);continue;}
   const night=await shot(env,'front','night'),overdraw=await page.evaluate(async()=>(await import('/tools/pbr-overdraw.mjs')).overdraw(vrgym));
   await strip('cmp-front-'+env,[day.image,night.image]);
   const again=await shot(env,'front');
   const old=await readFile(key+'.png'),legacy=await shot(env,'legacyFront');
   const previous=await luminance(old);
   report.push({env,previous,day:day.luma,night:night.luma,ratio:night.luma/day.luma,previousRatio:night.luma/previous,oldDay:await diff(old,legacy.image),oldEnvironment:await diff(await readFile(key+'-env.png'),day.sky),dayRoundTrip:await diff(day.image,again.image),calls:night.calls,triangles:night.triangles,overdraw});
 }
 for(const kind of ['squat','weave','step','guard'])for(const view of ['front','close']){
   const key=kind+'-'+view,s=await shot('lake',key,before?'day':'night');
   if(before)await writeFile(base+'/'+key+'.png',s.image);
   else{await strip('blade-'+key,[await readFile(base+'/'+key+'.png'),s.image]);
     report.push({kind:key,overdraw:await page.evaluate(async()=>(await import('/tools/pbr-overdraw.mjs')).overdraw(vrgym))});}
 }
 if(!before){
   const blades=[];
   for(const k of ['squat','weave','step','guard'])blades.push(await sharp((await shot('lake',k+'-wide','night')).image).resize(704,440).png().toBuffer());
   await sharp({create:{width:1408,height:880,channels:3,background:'#161622'}}).composite(blades.map((input,i)=>({input,left:i%2*704,top:Math.floor(i/2)*440}))).png().toFile(out+'/blade-silhouettes.png');
   const approaches=[];for(const i of [0,1,2])approaches.push((await shot('lake','approach'+i,'night')).image);
   await strip('approach',approaches);
   for(const k of ['stage','impact'])await writeFile(out+'/'+k+'.png',(await shot('lake',k,'night')).image);
   const skins=[];
   for(const housing of ['pad','gem','plate']){
     await page.evaluate(id=>vrgym.selectHousing(id),housing);
     const other=await shot('lake','front','night');skins.push({housing,calls:other.calls,triangles:other.triangles});
   }
   await page.evaluate(()=>{vrgym.selectHousing('core');vrgym.selectFx('low');});
   const low=await shot('lake','front','night');
   await writeFile(out+'/review.json',JSON.stringify({report,skins,low:{calls:low.calls,triangles:low.triangles},errors},null,2));
 }
 if(!before){assert(report.filter(r=>r.env).every(r=>r.previousRatio>=.35&&r.previousRatio<=.45&&r.oldEnvironment.mae<.001&&r.oldEnvironment.max<=2&&r.dayRoundTrip.mae<.001));assert(report.every(r=>r.overdraw.p99<=5));}
 assert.deepEqual(errors,[]);
}finally{console.log(errors,report.filter(r=>r.env));await browser.close();}

