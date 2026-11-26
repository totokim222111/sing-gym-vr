import {chromium} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import sharp from 'sharp';
import assert from 'node:assert/strict';

const reference=process.argv.includes('--reference');
const before=process.argv.includes('--before')||reference,out='tools/shots/mood1',base='.local/mood2-before';
await Promise.all([mkdir(out,{recursive:true}),mkdir(base,{recursive:true})]);
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1152,height:720}}),errors=[],report=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
await page.routeWebSocket('ws://127.0.0.1:5189/**',s=>s.send('{"type":"connected"}'));
if(reference){
 const modules=new Set(['bakedShore.ts', 'bladeGeometry.ts', 'bodies.ts', 'bodyMaterial.ts', 'coreGuide.ts', 'coreMaterial.ts', 'deck.ts', 'effects.ts', 'floorShadows.ts', 'gloveAppearance.ts', 'mood.ts', 'pbr.ts', 'sceneLook.ts', 'targets.ts']);
 await page.route(u=>u.pathname.startsWith('/src/')&&modules.has(u.pathname.split('/').at(-1)),async route=>{
   const u=new URL(route.request().url()),file=u.pathname.split('/').at(-1);
   u.pathname='/.local/mood2-before/original/'+file;
   const response=await route.fetch({url:u.href});await route.fulfill({response});
 });
}
await page.route(u=>u.pathname==='/src/app/play.ts',async route=>{
 const r=await route.fetch(),s=await r.text(),token='renderer.setAnimationLoop((ms) => {';
 assert(s.includes(token));await route.fulfill({response:r,body:s.replace(token,'renderer.setAnimationLoop(window.moodFrame = (ms) => {')});
});
async function strip(name,images){
 const width=768,h=480;
 const thumbs=await Promise.all(images.map(i=>sharp(i).resize(width,h).png().toBuffer()));
 await sharp({create:{width:width*images.length,height:h,channels:3,background:'#101321'}}).composite(thumbs.map((input,i)=>({input,left:i*width,top:0}))).png().toFile(out+'/'+'b-'+name+'.png');
}
async function rgb(img){return sharp(img).removeAlpha().raw().toBuffer();}
async function luminance(img){const p=await rgb(img);let sum=0;for(let i=0;i<p.length;i+=3)sum+=p[i]*.2126+p[i+1]*.7152+p[i+2]*.0722;return sum/(p.length/3);}
async function diff(a,b){const x=await rgb(a),y=await rgb(b);let sum=0,max=0;for(let i=0;i<x.length;i++){const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(d,max);}return {mae:sum/x.length,max};}
async function distribution(image){
 const bytes=await rgb(image),samples=new Float32Array(bytes.length/3);
 for(let i=0;i<samples.length;i++)samples[i]=.2126*bytes[3*i]+.7152*bytes[3*i+1]+.0722*bytes[3*i+2];
 samples.sort();
 const percentile=p=>Number(samples[Math.floor((samples.length-1)*p)].toFixed(2));
 return {p05:percentile(.05),median:percentile(.50),p95:percentile(.95),max:percentile(1)};
}
// Isolate the light with a second pass at zero emission, then sample the actual
// composite (including sky pigment) in the strongest 16% of the emitter's range.
async function emitterHue(on,off){
 const a=await rgb(on),b=await rgb(off);
 const delta=i=>Math.max(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2]);
 let peak=0;
 for(let i=0;i<a.length;i+=3)peak=Math.max(peak,delta(i));
 assert(peak>15,'emitter disappeared from control pass');
 let r=0,g=0,blue=0,n=0;
 for(let i=0;i<a.length;i+=3)if(delta(i)>.84*peak){r+=a[i];g+=a[i+1];blue+=a[i+2];n++;}
 const max=Math.max(r,g,blue),span=max-Math.min(r,g,blue);
 const h=(360+60*(max===r?(g-blue)/span:max===g?2+(blue-r)/span:4+(r-g)/span))%360;
 const gap=Math.min(...[164.90,11.93,259.08,285,300].map(other=>Math.abs((h-other+540)%360-180)));
 return {displayHue:+h.toFixed(2),minimumSeparation:+gap.toFixed(2),pixels:n};
}
async function shot(env,kind,mood='day'){
 const result=await page.evaluate(async({env,kind,mood})=>{
 const a=vrgym,c=a.camera,r=a.renderer,d=a.demo(),g=a.objects.gloves,targets=a.objects.targets,bodies=a.objects.bodies;
 a.selectEnvironment(env);await a.environment().ready;a.selectMood?.(mood);d.seek(3.51);a.events.emit('reset',{count:40});
 const front=kind==='front'||kind==='legacyFront',stage=kind==='stage',impact=kind==='impact',approach=kind.startsWith('approach'),close=kind.endsWith('close'),wide=kind.endsWith('wide'),angle=kind.endsWith('angle');
 c.position.set(0,1.6,0);c.up.set(0,1,0);c.fov=66;c.lookAt(0,1.39,-2.8);
 if(stage||impact){c.position.set(.05,1.65,.35);c.fov=stage?84:66;c.lookAt(0,stage?0:.35,stage?-.95:-1.35);}
 if(wide){c.position.set(0,1.60,.15);c.fov=66;c.lookAt(0,1.06,-2.4);}
 if(stage){c.position.set(.4,7.8,4.7);c.fov=80;c.lookAt(0,0,1.4);}
 if(angle){c.position.set(.86,1.64,-.08);c.fov=67;c.lookAt(0,1.38,-1.88);}
 if(close){c.position.set(.06,1.53,0);c.fov=84;c.lookAt(0,1.39,-1.);}
 c.updateProjectionMatrix();c.updateMatrixWorld(true);for(const hand of g.roots)hand.visible=front||stage;
 d.populate=()=>{
  const put=(i,hand,dir,x,y,z)=>targets.put(i,{k:'punch',hand,dir,t:4,b:8,col:0,row:'mid'},x,y,z,1.4,0,0,kind==='legacyFront'?21.15:10.85,false,1.35);
  if(front){put(0,'L','R',-.40,1.42,-1.22);put(1,'R','F',.50,1.47,-1.88);put(2,'L','U',.06,1.09,-3.7);put(3,'R','D',.17,1.68,-6.4);}
  if(stage||impact){put(0,'L','R',-.46,1.13,-1.84);put(1,'R','UL',.40,1.08,-1.39);}
  if(approach)put(0,'L','F',-.18,1.42,[-10.9,-4.0,-.76][Number(kind.at(-1))]);
  if(!front&&!stage&&!impact&&!approach){
    const k=kind.split('-')[0],t=3.51+(wide?2.85:angle?1.88:1.0)/2.6;
    bodies.begin(3.51,.16,1.6,'normal',11.5/2.6,0,.68,'normal');
    bodies.put(4,{k,t,b:4,len:1.25,dir:'LR',side:'L',count:3,interval:.25},3.51);
  }
 };
 if(impact)window.moodFrame(17420);
 if(impact) a.events.emit('hit',{noteKind:'punch',index:1,x:.40,y:1.08,z:-1.39,vx:1,vy:.2,vz:-3,hand:'R',grade:'PERFECT',time:3.51-.026,streak:3,points:100,score:100,power:1,speed:3});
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
 let sky,quietSky,deck,quietDeck,pointsWithout,unlitEmitters,zenith;
 function draw(layers){
   const mask=c.layers.mask;r.clear();
   for(const layer of layers){c.layers.set(layer);r.render(a.scene,c);}
   c.layers.mask=mask;return r.domElement.toDataURL().split(',')[1];
 }
 if(front){
   sky=draw([0]);
   if(mood==='night'){
     const tints=new Map();
     a.environment().root.traverse(o=>{
       for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){
         const u=r.properties.get(m).uniforms?.nightHorizon?.value;
         if(u&&!tints.has(u))tints.set(u,u.clone());
       }
     });
     if(!tints.size)throw Error('No landscape palette in the render pass');
     tints.forEach((_,u)=>u.set(0));quietSky=draw([0]);tints.forEach((v,u)=>u.copy(v));
     const g=a.scene.getObjectByName('graphite-deck'),h=g.material.uniforms.horizon.value,original=h.clone();
     deck=draw([0,4]);h.set(0);quietDeck=draw([0,4]);h.copy(original);
     const hidden=[],programs=new Map();
     a.scene.traverseVisible(o=>{
       if(!(o.isMesh||o.isPoints)||o.layers.mask!==16)return;
       if(!['orb-housing','fitted-sport-glove'].includes(o.name)){hidden.push(o);return;}
       const m=o.material;
       if(programs.has(m))return;
       programs.set(m,m.fragmentShader);
       m.fragmentShader=o.name==='orb-housing'?m.fragmentShader
         .replace('if(role>4.5){','if(role>4.5){discard;')
         .replace('vec3 metal=mix','if(accent>.005)discard;vec3 metal=mix'):
         m.fragmentShader.replace('if(line)c=','if(line)discard;if(line)c=');
       m.needsUpdate=true;
     });
     hidden.forEach(o=>o.visible=false);unlitEmitters=draw([0,4]);
     hidden.forEach(o=>o.visible=true);programs.forEach((source,m)=>{m.fragmentShader=source;m.needsUpdate=true;});
     const up=c.up.clone(),rot=c.quaternion.clone();
     c.up.set(0,0,-1);c.lookAt(c.position.x,c.position.y+1,c.position.z);c.updateMatrixWorld(true);
     zenith=draw([0]);c.up.copy(up);c.quaternion.copy(rot);c.updateMatrixWorld(true);
   }
 }
 if(impact){
   const particles=a.scene.getObjectByName('screen:pooled-small-particles');
   if(particles){const visible=particles.visible;particles.visible=false;pointsWithout=draw([0,3,4]);particles.visible=visible;}
 }
 return {png,sky,quietSky,deck,quietDeck,pointsWithout,unlitEmitters,zenith,calls:s.calls,triangles:s.triangles};
 },{env,kind,mood});
 const image=Buffer.from(result.png,'base64');delete result.png;
 const sky=result.sky?Buffer.from(result.sky,'base64'):null;delete result.sky;
 for(const field of ['quietSky','deck','quietDeck','pointsWithout','unlitEmitters','zenith'])if(result[field]){
   await writeFile(base+'/'+field+'-'+env+'.png',Buffer.from(result[field],'base64'));delete result[field];
 }
 const luma=await luminance(image);assert(luma>5&&luma<245);
 return {image,sky,luma,...result};
}
try{
 // Every measured environment starts from the same stopped animation clock.
 await page.goto('http://127.0.0.1:5189/play.html?env=coast&fx=high&art=new&demo=ui&mood=day');
 await page.waitForFunction(()=>window.vrgym&&window.moodFrame);
 await page.evaluate(()=>window.moodBaseline=false);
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
   if(before){
     await writeFile((reference?base+'/matched-'+env:key)+'.png',day.image);
     if(reference)continue;
     if(env==='lake')for(const kind of ['impact','stage'])await writeFile(base+'/'+kind+'.png',(await shot(env,kind,'night')).image);
     continue;
   }
   const night=await shot(env,'front','night');
   await writeFile(base+'/day-now-'+env+'.png',day.image);
   await strip('front-'+env,[day.image,night.image]);
   await writeFile(base+'/new-'+env+'.png',night.image);await writeFile(base+'/sky-'+env+'.png',night.sky);
   const overdraw=await page.evaluate(async()=>(await import('/tools/pbr-overdraw.mjs')).overdraw(vrgym));
   report.push({env,oldDay:await diff(await readFile(key+'.png'),day.image),roundTrip:await diff(day.image,(await shot(env,'front')).image),calls:night.calls,triangles:night.triangles,overdraw});
   const row=report.at(-1);
   const matched=await readFile(base+'/matched-'+env+'.png').catch(()=>null);
   if(matched)row.sameHudPreviousDay=await diff(matched,day.image);
   row.front=await distribution(night.image);row.background=await distribution(night.sky);
   row.horizon=await emitterHue(night.sky,base+'/quietSky-'+env+'.png');
   const centre=await sharp(await sharp(base+'/zenith-'+env+'.png').extract({left:574,top:358,width:4,height:4}).png().toBuffer()).stats();
   row.zenithRGB=centre.channels.slice(0,3).map(c=>Math.round(c.mean));
   row.nonEmissive=await distribution(base+'/unlitEmitters-'+env+'.png');
   row.rim=await emitterHue(base+'/deck-'+env+'.png',base+'/quietDeck-'+env+'.png');
   row.blades=[];
   for(const kind of ['squat','weave','step','guard']){
     const wide=await shot(env,kind+'-wide','night'),angle=await shot(env,kind+'-angle','night'),near=await shot(env,kind+'-close','night');
     await strip('blade-'+kind+'-'+env,[wide.image,angle.image,near.image]);
     row.blades.push({kind,samples:[wide,angle,near].map(s=>({calls:s.calls,triangles:s.triangles})),
       atOneMetre:await page.evaluate(async()=>(await import('/tools/pbr-overdraw.mjs')).overdraw(vrgym))});
   }
 }
 if(!before){
   const a=[];for(const i of [0,1,2])a.push((await shot('lake','approach'+i,'night')).image);
   await strip('approach',a);
   for(const k of ['stage','impact'])await writeFile(out+'/b-'+k+'.png',(await shot('lake',k,'night')).image);
   await writeFile(out+'/b-review.json',JSON.stringify({report,errors},null,2));
 }
 if(!before)for(const r of report){
   assert(r.front.p05<=12 && r.background.median>=25 && r.background.median<=45 && r.background.max<200,JSON.stringify(r.background));
   assert(r.horizon.minimumSeparation>=30 && r.rim.minimumSeparation>=30,JSON.stringify([r.horizon,r.rim]));
   assert(r.nonEmissive.max<200,JSON.stringify(r.nonEmissive));
   if(r.sameHudPreviousDay)assert(r.sameHudPreviousDay.max<=1,JSON.stringify(r.sameHudPreviousDay));
   assert(r.overdraw.p99<=5 && r.blades.every(b=>b.atOneMetre.p99<=5));
   assert(r.roundTrip.max<=1 && r.calls<=70 && r.triangles<=80000);
 }
 assert.deepEqual(errors,[]);
}finally{console.log(errors,report.map(r=>({env:r.env,front:r.front,background:r.background,horizon:r.horizon,rim:r.rim,p99:r.overdraw.p99})));await browser.close();}
