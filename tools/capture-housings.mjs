// The isolated OBJ-2b dev server uses port 5341.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import sharp from 'sharp';

const base='http://127.0.0.1:5341';
const out='.local/review/obj2b',review=process.argv.includes('--review');
if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')],'BrowserStation preload required');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const png=url=>Buffer.from(url.split(',')[1],'base64');
const label=(width,height,title)=>Buffer.from('<svg width="'+width+'" height="'+height+'"><text x="12" y="'+(height-10)+'" font-family="Segoe UI,sans-serif" font-size="20" fill="#def1f4">'+title+'</text></svg>');
const sheet=(width,height)=>sharp({create:{width,height,channels:3,background:'#132532'}});
try{
  const page=await browser.newPage({viewport:{width:960,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.routeWebSocket(base.replace('http','ws')+'/**',socket=>socket.send('{"type":"connected"}'));
  await page.goto(base+'/play.html?demo=ui&env=lake&fx=high&mood=day');
  await page.waitForFunction(()=>window.vrgym?.demo());
  await page.evaluate(()=>Promise.all([vrgym.environment().ready,vrgym.artReady]));
  const ids=await page.evaluate(async()=>{
    const {Targets,HOUSING_LOD_IN}=await import('/src/objects/orbs/targets.ts');
    const {getSceneLook}=await import('/src/render/sceneLook.ts');
    const a=vrgym,r=a.renderer,c=a.camera.clone(),studio=new a.scene.constructor();
    r.setAnimationLoop(null);r.setClearColor(0x132532,1);r.toneMapping=4;
    r.setPixelRatio(1);c.layers.enableAll();
    const ids=['core','gem','pad','plate','turbine','gyro','forge','optic','drum','speaker'];
    if(!getSceneLook(a.scene).lighting.useProbe.value)throw Error('Missing lake reflection probe');
    const subjects=ids.map(id=>{
      const group=new a.objects.root.constructor();a.scene.add(group);
      const targets=new Targets(group);targets.setHousing(id);
      const names=['orb-housing','orb-housing-far','orb-face-light','orb-face-light-far'];
      const live=names.map(name=>group.getObjectByName(name));
      const copies=live.map(mesh=>{const copy=mesh.clone();studio.add(copy);return copy;});
      return {targets,live,copies};
    });
    function subject(i,hand,x,z,dir,size,showGuide,forced,time=2){
      const {targets,live,copies}=subjects[i];
      if(forced)targets.reset(1);
      const headZ=forced==='full'?z:forced==='far'?z+20:c.position.z;
      targets.begin(time,.3,c.position.x,c.position.y,headZ);
      targets.put(0,{k:'punch',t:2,b:4,col:0,row:'mid',dir,hand},x,1.6,z,1,0,0,1,false,size,-.68,10);
      targets.end();
      for(const [j,mesh] of copies.entries()){
        mesh.visible=live[j].visible&&(j<2||showGuide);
        mesh.count=live[j].count;
        mesh.instanceMatrix=live[j].instanceMatrix;mesh.instanceColor=live[j].instanceColor;
      }
      return [live[0].count,live[1].count];
    }
    function setup(w,h,fov){
      for(const s of subjects)for(const mesh of s.copies)mesh.visible=false;
      r.setSize(w,h,false);c.aspect=w/h;c.fov=fov;c.updateProjectionMatrix();
    }
    function snap(){r.clear();r.render(studio,c);return r.domElement.toDataURL();}
    window.housingShots={
      close(i,hand){
        setup(440,440,28);
        c.position.set(.50,1.82,-1.03);c.lookAt(0,1.6,-1.60);
        subject(i,hand,0,-1.60,'F',1,false,'full');
        return snap();
      },
      comparison(i,near,detail){
        setup(640,960,72);
        c.position.set(0,1.6,0);c.quaternion.identity();
        subject(i,'L',0,detail?-3:-HOUSING_LOD_IN,'UL',1.35,false,near?'full':'far');
        return snap();
      },
      approach(distance){
        setup(1280,720,72);
        c.position.set(0,1.6,0);c.quaternion.identity();
        if(distance===12)for(const {targets} of subjects)targets.reset(1);
        const lod=subjects.map((_,i)=>{
          const dx=((i+.5)/ids.length*2-1)*.93*c.aspect*Math.tan(c.fov*Math.PI/360);
          const depth=distance/Math.hypot(dx,1);
          return subject(i,i%2?'R':'L',dx*depth,-depth,'UL',1.35,true,undefined,2+(12-distance)/8);
        });
        return {shot:snap(),lod};
      },
      triangles:subjects.map(s=>s.live.slice(0,2).map(mesh=>mesh.geometry.attributes.position.count/3)),
    };
    return ids;
  });
  const composite=[];
  if(review)await mkdir(out,{recursive:true});
  for(const [i,id] of ids.entries())for(const [row,hand] of (review?['L','R']:['L']).entries()){
    if(!review&&id==='core')continue;
    const shot=png(await page.evaluate(([i,hand])=>housingShots.close(i,hand),[i,hand]));
    if(!row&&id!=='core'){
      const dir='public/assets/housings/'+id;await mkdir(dir,{recursive:true});
      await sharp(shot).resize(256).webp({quality:90}).toFile(dir+'/thumb.webp');
    }
    if(review){
      composite.push({input:await sharp(shot).resize(280).png().toBuffer(),left:i*280,top:row*314});
      composite.push({input:label(280,34,id),left:i*280,top:row*314+280});
    }
  }
  if(review){
    await sheet(ids.length*280,628).composite(composite).jpeg({quality:94}).toFile(out+'/housings.jpg');
    const lod=[],width=272,height=376;
    for(const [i,id] of ids.entries()){
      const left=i*width;
      lod.push({input:label(width,36,id),left,top:0});
      for(const [row,detail] of [false,true].entries())for(const [col,full] of [true,false].entries()){
        const shot=png(await page.evaluate(args=>housingShots.comparison(...args),[i,full,detail]));
        const tile=await sharp(shot).extract({left:252,top:412,width:136,height:136}).png().toBuffer();
        const x=left+col*136,y=36+row*170;
        lod.push({input:tile,left:x,top:y});
        lod.push({input:label(136,34,(detail?'3 m':'8.5 m')+(full?' · Full':' · Far')),left:x,top:y+136});
      }
    }
    await sheet(ids.length*width,height).composite(lod).jpeg({quality:95}).toFile(out+'/lod.jpg');
    const frames=[];
    for(let i=0;i<=50;i++){
      const distance=12-i*.10;
      const {shot,lod}=await page.evaluate(distance=>housingShots.approach(distance),distance);
      if(distance>8.51)assert(lod.every(([full,far])=>!full&&far));
      if(Math.abs(distance-8.2)<.001)assert(lod.every(([full,far])=>full&&far));
      if(distance<7.8)assert(lod.every(([full,far])=>full&&!far));
      frames.push(await sharp(png(shot)).extract({left:0,top:299,width:1280,height:113})
        .extend({top:0,bottom:34,left:0,right:0,background:'#132532'})
        .composite([{input:label(1280,34,distance.toFixed(1)+' m'),left:0,top:113}]).png().toBuffer());
    }
    await sharp(frames,{join:{animated:true}}).webp({quality:89,delay:80,loop:0}).toFile(out+'/approach.webp');
  }
  console.log(Object.fromEntries((await page.evaluate(()=>housingShots.triangles)).map((counts,i)=>[ids[i],counts])));
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
