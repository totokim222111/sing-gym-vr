import {chromium} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import sharp from 'sharp';
import assert from 'node:assert/strict';
const song=process.argv.find(a=>a.startsWith('--sample='))?.slice(9),easy=process.argv.includes('--easy');
const xr=process.argv.includes('--xr'), revised=process.argv.includes('--pbr2'), record=process.argv.includes('--pbr2-before');
const revisionBase='.local/pbr1/pbr2-before';
if(record)await mkdir(revisionBase,{recursive:true});
const before=process.argv.includes('--before'),play=!!song||process.argv.includes('--play');
const out='tools/shots/pbr1', baseline='.local/pbr1/before';
await Promise.all([mkdir(out,{recursive:true}),mkdir(baseline,{recursive:true})]);
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1152,height:720}}),errors=[],stats=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
await page.routeWebSocket('ws://127.0.0.1:5189/**',ws=>ws.send('{"type":"connected"}'));
await page.route(url=>url.pathname==='/src/app/play.ts',async route=>{
 const r=await route.fetch(),s=await r.text(),token='renderer.setAnimationLoop((ms) => {';
 assert(s.includes(token));await route.fulfill({response:r,body:s.replace(token,'renderer.setAnimationLoop(window.reviewFrame = (ms) => {')});
});
try{
if(xr)await page.addInitScript(()=>localStorage.setItem('vrgym.profile',JSON.stringify({height:170,reach:.68,gloveLeft:[0,-1,0],gloveRight:[0,-1,0]})));
await page.goto('http://127.0.0.1:5189/play.html?env=lake&fx=high&art=new&ui=screen&'+(xr?'emulate=quest&devui=0&autoplay=1':play?'autoplay=1':'demo=ui'));
await page.waitForFunction(()=>window.vrgym&&window.reviewFrame);
await page.evaluate(()=>Promise.all([vrgym.artReady,vrgym.environment().ready,vrgym.ui().ready]));
await page.addStyleTag({content:'html,body,main,#stage{width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;overflow:hidden!important}body:has(#controls:not([hidden])) #controls{position:fixed;z-index:30}#stage header{display:none!important}'});
if(!xr)await page.evaluate(legacy=>{
 const a=vrgym;
 for(const [i,g] of a.objects.gloves.roots.entries()){
   a.scene.add(g);a.metrics.track(g,'objects');g.visible=true;g.position.set(i?.19:-.19,1.43,-.36);
   if(legacy)g.rotation.set(-1.48,.14*(i?1:-1),i?.78:-.78);
   else{
     // Tracked -Y aims inward/up and toward the bag. Roll both grips into guard.
     const forward=a.camera.position.clone().set(i?-.20:.20,.48,-.86).normalize();
     const side=a.camera.position.clone().set(1,0,0).addScaledVector(forward,-forward.x).normalize();
     const up=side.clone().cross(forward),roll=(i?1:-1)*.50;
     const x=side.multiplyScalar(Math.cos(roll)).addScaledVector(up,Math.sin(roll));
     const y=forward.negate(),z=x.clone().cross(y);
     g.quaternion.setFromRotationMatrix(g.matrix.clone().makeBasis(x,y,z));
   }
   g.userData.reviewGuard=g.quaternion.clone();
 }
},before);
if(xr){
 await page.evaluate(()=>{
   const a=vrgym;window.stereoChecks={};
   for(const name of ['orb-housing','orb-face-light','emitter-halos']){
     const mesh=a.objects.root.getObjectByName(name),original=mesh.onBeforeRender;
     mesh.onBeforeRender=function(...args){
       original.apply(this,args);
       if(args[0].xr.isPresenting)window.stereoChecks[name]={toneMapping:args[0].toneMapping,eyes:args[0].xr.getCamera().cameras.length,count:this.count};
     };
   }
 });
 await page.waitForSelector('input[name=song]');await page.locator('#vr').click();
 await page.waitForFunction(()=>window.stereoChecks['emitter-halos']?.eyes===2,null,{timeout:22000}).catch(async e=>{
   console.error(await page.evaluate(()=>({phase:vrgym.snapshot().phase,status:document.querySelector('#status').textContent,checks:window.stereoChecks,eyes:vrgym.renderer.xr.getCamera().cameras.length,menu:vrgym.menu()?.view,housing:vrgym.snapshot().housing})));throw e;
 });
 const data=await page.evaluate(()=>({checks:window.stereoChecks,model:vrgym.objects.gloves.roots.map(g=>g.children[0].children.filter(m=>m.visible).map(m=>m.geometry.index.count/3))}));
 await page.evaluate(()=>vrgym.renderer.xr.getSession().end());
 await writeFile(out+'/stereo.json',JSON.stringify({data,errors},null,2));
 assert(Object.values(data.checks).every(c=>c.eyes===2&&c.toneMapping===4));console.log(data);
}else if(play){
 if(song)await page.locator('input[name=song][value="'+song+'"]').check();
 await page.getByLabel(easy?'쉬움':'보통',{exact:true}).check();await page.getByRole('button',{name:'데스크톱 시작',exact:true}).click();
 if(song){
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing');
  await page.evaluate(async()=>{
    const a=vrgym,e=a.engine(),audio=a.audio(),r=a.renderer;
    r.setAnimationLoop(null);const start=e.time,base=audio.ctx.currentTime;
    await audio.ctx.suspend();let t=start;audio.time=()=>t;
    Object.defineProperty(audio.ctx,'currentTime',{get:()=>base+t-start});
    r.setScissor(0,0,1,1);r.setScissorTest(true);
    for(let tick=Math.floor(start*72)+1;t<e.chart.duration;tick++){
      t=tick/72;window.reviewFrame((base+t-start)*1000);
      if(tick%240===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
  });
 }
 await page.waitForFunction(()=>vrgym.snapshot().phase==='results',null,{timeout:240000});
 const s=await page.evaluate(()=>{const s=vrgym.snapshot();return {expected:vrgym.engine().chart.notes.reduce((n,v)=>n+(v.k==='guard'?v.count:1),0),score:s.score,counts:s.counts,calls:s.peakCalls,triangles:s.peakTriangles,accuracy:s.result.accuracy,deflects:s.deflects,gloves:vrgym.objects.gloves.roots.filter(x=>x.visible).length};});
 await writeFile(out+'/'+(song?'budget-'+song+(easy?'-easy':'-normal'):'autoplay')+'.json',JSON.stringify({s,errors},null,2));console.log(s);assert.equal(s.expected,s.counts.PERFECT);assert.equal(s.gloves,2);assert(s.calls<=70&&s.triangles<=80000);
}else{
 await page.addStyleTag({content:'#controls{display:none!important}'});
 // ResizeObserver may replace the canvas backing store after a CSS layout change.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.evaluate(()=>{const a=vrgym;a.renderer.setAnimationLoop(null);const begin=a.objects.targets.begin.bind(a.objects.targets);
 a.objects.targets.begin=t=>begin(t,.04,0,1.6,0);});
 const scenes=[['front','lake'],['early','lake'],['ready','lake'],['hands','lake'],['weave','lake'],['squat','lake'],['step','lake'],['impact','lake'],['front','coast'],['front','isles'],['low','lake']];
 if(record||revised)scenes.push(['palm','lake']);
 for(const [kind,env] of scenes){
 if((record||revised)&&(!['front','hands','early','ready','palm'].includes(kind)||env!=='lake'&&!(kind==='front'&&env==='coast')))continue;
 const result=await page.evaluate(async({kind,env,revision})=>{
 const a=vrgym,c=a.camera,d=a.demo(),targets=a.objects.targets,bodies=a.objects.bodies;
 a.selectEnvironment(env);await a.environment().ready;a.selectFx(kind==='low'?'low':'high');a.selectHousing('core');d.seek(3.51);a.events.emit('reset',{count:40});
 c.position.set(0,1.6,0);c.up.set(0,1,0);c.fov=66;c.lookAt(0,1.41,-2.5);
 const front=kind==='front'||kind==='low',close=kind==='early'||kind==='ready',z=kind==='early'&&!revision?-1.32:-.96;
 for(const [i,g] of a.objects.gloves.roots.entries()){
   g.visible=front||kind==='hands'||kind==='palm';
   if(kind==='palm')g.rotation.set(-1.48,.14*(i?1:-1),i?.78:-.78);
   else g.quaternion.copy(g.userData.reviewGuard);
 }
 if(close||kind==='impact'){c.position.set(-.19,1.53,z+.83);c.fov=37;c.lookAt(-.06,1.43,z);}
 if(kind==='hands'||kind==='palm'){c.fov=51;c.lookAt(0,1.43,-.36);}
 c.updateProjectionMatrix();c.updateMatrixWorld(true);
 d.populate=()=>{
 const put=(i,hand,dir,x,y,z,size=1.35)=>targets.put(i,{k:'punch',hand,dir,t:2,b:4,col:0,row:'mid'},x,y,z,1.4,0,0,revision&&kind==='early'?22.12:21.52,false,size);
 if(front){put(0,'L','R',-.40,1.52,-1.20);put(1,'R','F',.50,1.52,-1.65);put(2,'L','U',.03,1.08,-1.85);put(3,'R','D',.15,2.07,-2.1);}
 if(close)put(0,'L','R',0,1.43,z);
 if(['weave','squat','step'].includes(kind))bodies.put(0,{k:kind,t:3.68,b:4,len:.85,dir:'LR',side:'L'},3.51);
 };
 if(kind==='impact')targets.hit(0,1.43,z,1.8,.4,-3.5,'R','PERFECT',3.51-.035,12);
 window.reviewFrame(17420);
 const s=a.snapshot();
 const png=a.renderer.domElement.toDataURL().split(',')[1];
 return {png,kind,env:a.environment().id,calls:s.calls,triangles:s.triangles,ready:targets.body.geometry.attributes.orbMotion.getX(0),probe:a.environment().root.userData.probe};
 },{kind,env,revision:revised||record});
 const key=kind+'-'+env,img=Buffer.from(result.png,'base64');delete result.png;
 const rgb=await sharp(img).removeAlpha().stats();
 assert(rgb.channels.slice(0,3).every(c=>c.stdev>8),'Empty or flat capture '+key);
 if(record||revised){
   if(kind==='early'||kind==='ready'){
     assert.equal(result.ready,Number(kind==='ready'));
     result.lens=await measureLens(page,img);
   }
   if(revised)result.overdraw=await page.evaluate(async()=>(await import('/tools/pbr-overdraw.mjs')).overdraw(vrgym));
   if(record)await writeFile(revisionBase+'/'+key+'.png',img);
   else{
     const old=await readFile(revisionBase+'/'+key+'.png');
     const images=await Promise.all([old,img].map(b=>sharp(b).resize(864,540).png().toBuffer()));
     await sharp({create:{width:1728,height:540,channels:3,background:'#101922'}})
       .composite(images.map((input,i)=>({input,left:i*864,top:0}))).png().toFile(out+'/b-'+key+'.png');
     if(kind==='front'){
       await writeFile(out+'/front-'+env+'.png',img);
       const original=await sharp(await readFile(baseline+'/'+key+'.png')).resize(864,540).png().toBuffer();
       await sharp({create:{width:1728,height:540,channels:3,background:'#101922'}})
         .composite([{input:original,left:0,top:0},{input:images[1],left:864,top:0}]).png().toFile(out+'/cmp-'+key+'.png');
     }
     if(kind==='palm'||kind==='ready'){
       const name=kind==='palm'?'hands':kind;
       const original=await sharp(await readFile(baseline+'/'+name+'-lake.png')).resize(864,540).png().toBuffer();
       await sharp({create:{width:1728,height:540,channels:3,background:'#101922'}})
         .composite([{input:original,left:0,top:0},{input:images[1],left:864,top:0}]).png().toFile(out+'/cmp-'+name+'-lake.png');
     }
     if(kind==='early'||kind==='ready')await writeFile(out+'/b-lens-'+kind+'.png',img);
   }
   stats.push(result);continue;
 }
 if(before)await writeFile(baseline+'/'+key+'.png',img);
 else{
 const old=await readFile(baseline+'/'+key+'.png'),thumbs=await Promise.all([old,img].map(b=>sharp(b).resize(864,540).png().toBuffer()));
 await sharp({create:{width:1728,height:540,channels:3,background:'#101922'}}).composite(thumbs.map((input,i)=>({input,left:i*864,top:0}))).png().toFile(out+'/cmp-'+key+'.png');
 if(kind==='front')await writeFile(out+'/front-'+env+'.png',img);
 }
 if(kind==='front'){
 const sky=await page.evaluate(()=>{const a=vrgym,r=a.renderer,c=a.camera;r.setRenderTarget(null);const mask=c.layers.mask;c.layers.set(0);r.clear();r.render(a.scene,c);const data=r.domElement.toDataURL();c.layers.mask=mask;return data.split(',')[1];});
 const raw=Buffer.from(sky,'base64'),name=baseline+'/sky-'+env+'.png';
 if(before)await writeFile(name,raw);
 else {const [x,y]=await Promise.all([readFile(name),Promise.resolve(raw)].map(async p=>sharp(await p).extract({left:10,top:5,width:1130,height:130}).removeAlpha().raw().toBuffer()));let sum=0,max=0;for(let i=0;i<x.length;i++){const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(d,max);}result.panoramaRGB8={mae:sum/x.length,max};}
 }
 if(!before)result.overdraw=await page.evaluate(async()=>(await import('/tools/pbr-overdraw.mjs')).overdraw(vrgym));
 stats.push(result);console.log(result);
 }
 if(revised){
   const [early,ready]=await Promise.all(['early','ready'].map(k=>sharp(out+'/b-lens-'+k+'.png').resize(864,540).png().toBuffer()));
   await sharp({create:{width:1728,height:540,channels:3,background:'#101922'}})
     .composite([{input:early,left:0,top:0},{input:ready,left:864,top:0}]).png().toFile(out+'/b-ready-transition.png');
   const ref=JSON.parse(await readFile('tools/shots/look1/c-colors.json','utf8')).runs.find(v=>v.version==='LOOK-1c').colors.find(v=>v.hand==='mint').lensV95;
   const lens=stats.find(s=>s.kind==='ready').lens;
   lens.look1cV95=ref;assert(lens.compositedV95>=ref&&lens.V95>=ref);
 }
 if(!before&&!record&&!revised)await page.evaluate(()=>{
   const a=vrgym;
   for(const mode of ['legacy','new']){
     a.selectArt(mode);
     for(const housing of ['gem','pad','core']){
       a.selectHousing(housing);a.demo().populate=()=>a.objects.targets.put(0,{k:'punch',hand:'L',dir:'F',t:2,b:4,col:0,row:'mid'},0,1.45,-1,1.4);
       window.reviewFrame(17420);
     }
   }
 });
 await writeFile((record?revisionBase:before?baseline:out)+(revised?'/b-captures.json':'/captures.json'),JSON.stringify({stats,errors},null,2));
}
assert.deepEqual(errors,[]);
}finally{console.log(errors);await browser.close();}


// Measure the lens surface with the same display transform as the live objects pass.
async function measureLens(page,beauty){
 const pair=await page.evaluate(async()=>{
  const a=vrgym,mesh=a.objects.root.getObjectByName('orb-housing'),r=a.renderer,c=a.camera;
  const visible=[],original=mesh.material,mask=c.layers.mask;
  const m=original.clone();
  m.fragmentShader='varying float role;void main(){gl_FragColor=vec4(step(4.5,role),0.,0.,1.);}';
  a.scene.traverse(o=>{if((o.isMesh||o.isPoints||o.isLine||o.isSprite)&&o!==mesh&&o.visible){visible.push(o);o.visible=false;}});
  const draw=()=>{r.clear();r.render(a.scene,c);return r.domElement.toDataURL().split(',')[1];};
  try{c.layers.set(4);const beauty=draw();mesh.material=m;return [beauty,draw()];}
  finally{mesh.material=original;c.layers.mask=mask;for(const o of visible)o.visible=true;m.dispose();}
 });
 const [rgb,mask]=await Promise.all(pair.map(p=>sharp(Buffer.from(p,'base64')).removeAlpha().raw().toBuffer()));
 const finalRGB=await sharp(beauty).removeAlpha().raw().toBuffer(),composited=[];
 const v=[],y=[];const lin=Array.from({length:256},(_,i)=>{const x=i/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});
 for(let i=0;i<rgb.length;i+=3)if(mask[i]===255&&mask[i+1]===0&&mask[i+2]===0){
   composited.push(Math.max(finalRGB[i],finalRGB[i+1],finalRGB[i+2])*100/255);
   v.push(Math.max(rgb[i],rgb[i+1],rgb[i+2])*100/255);y.push(.2126*lin[rgb[i]]+.7152*lin[rgb[i+1]]+.0722*lin[rgb[i+2]]);
 }
 assert(v.length>1000);v.sort((a,b)=>a-b);y.sort((a,b)=>a-b);
 composited.sort((a,b)=>a-b);
 const at=Math.floor(.95*v.length);return {compositedV95:composited[at],pixels:v.length,V95:v[at],linearY95:y[at],meanTop5Y:y.slice(at).reduce((a,b)=>a+b,0)/(y.length-at)};
}
