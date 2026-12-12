// Render both paths at the same pose. Artifacts go to .local only.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { withCaptureLock } from '../../../tools/gen/env/zenith/capture-lock.mjs';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { cast } from './landmarks.mjs';

if(process.platform==='win32')assert(spawn[Symbol.for('codex.isolatedChromium')]);
const origin='http://127.0.0.1:5473', output='.local/v2coach/'+(process.argv[2]||'renders');
const source=`
  import * as T from 'three';
  import { Portrait, RigAnimator } from '/src/coach/rig/gameRig.ts';
  import { neutralPose, expressions } from '@rig2d/core';
  import { CanvasPortrait } from '@rig2d/canvas';
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-.5,.5,.5,-.5,.1,4);
  camera.position.z=2;
  window.renderSheet=async(id,compact)=>{
    const actor=new RigAnimator(id), rig=new Portrait(id,compact?'compact':'full');
    await rig.ready;
    if(!rig.definition?.faceRig)throw Error('Rig unavailable: '+rig.error);
    const canvas=document.createElement('canvas');canvas.width=360;canvas.height=480;
    const view=await CanvasPortrait.load(canvas,'/assets/coach/'+id+'/rig-v2/rig.json');
    renderer.setSize(compact?96:480,compact?96:480);
    scene.add(rig.mesh);
    const report={id,compact,triangles:rig.triangles,calls:0,images:{}};
    const take=(key,pose)=>{
      if(compact)rig.frameCall(1,1);else rig.setFraming(.985,0,.495,true);
      rig.apply(pose);
      renderer.setClearColor(0x1b3245,1);
      renderer.render(scene,camera);
      report.calls=Math.max(report.calls,renderer.info.render.calls);
      report.images[key]=renderer.domElement.toDataURL().split(',')[1];
      if(!compact&&['기본','깜빡','놀람','cheer','signatureA'].includes(key)){
        view.apply(pose);report.images[key+'-canvas']=canvas.toDataURL().split(',')[1];
      }
    };
    for(const [label,expression] of Object.entries(expressions))take(label,{...neutralPose(),...expression});
    take('maximum',{...neutralPose(),yaw:15,roll:15,pitch:15,shrug:1,forward:1,locks:1,rear:1,blush:.4});
    for(const side of [-1,1])take('edge'+side,{...neutralPose(),yaw:15*side,pitch:-12*side,roll:13*side,locks:.88*side,rear:.9*side,gazeX:-side,mouth:2});
    for(const [m,t] of [['greet',.52],['praise',.76],['warn',.47],['signatureA',.53],['signatureB',id==='claude'?1.01:.58],['cheer',.38]]){
      actor.reset(); actor.idle=false; actor.play(m,0,1,1,true); take(m,actor.update(t));
    }
    for(let i=0;i<4;i++){
      actor.reset(); actor.setMouthOpen([0,.3,.62,.97][i]); take('speech'+i,actor.update(0));
    }
    view.dispose();rig.dispose();
    return report;
  };`;
const harness={name:'v2-review',resolveId(id){if(id==='virtual:v2-review')return '\0'+id;},
  load(id){if(id==='\0virtual:v2-review')return source;}};

async function review(){
  const server=await createServer({cacheDir:'.local/vite-rig-v2',plugins:[harness],optimizeDeps:{noDiscovery:true,include:['three']},
    server:{host:'127.0.0.1',port:5473,strictPort:true,watch:null}});
  const logs=[],errors=[];
  await mkdir(output,{recursive:true});
  try{
    await server.listen();
    const browser=await chromium.launch({headless:true,channel:'chrome',args:['--enable-gpu','--mute-audio']});
    try{
      const ctx=await browser.newContext();
      try{
        const page=await ctx.newPage();
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,650));});
        await page.route(origin+'/review',route=>route.fulfill({contentType:'text/html',
          body:'<!doctype html><link rel="icon" href="data:,"><script type="module" src="/@id/__x00__virtual:v2-review"></script>'}));
        await page.goto(origin+'/review',{waitUntil:'commit',timeout:60000});
        await page.waitForFunction(()=>!!window.renderSheet,null,{timeout:60000});
        for(const id of Object.keys(cast))for(const compact of [false,true]){
          const {images,...info}=await page.evaluate(args=>window.renderSheet(...args),[id,compact]);
          assert.equal(info.calls,1);assert(info.triangles<(compact?1800:5000));
          logs.push(info);
          await Promise.all(Object.entries(images).map(([pose,image])=>
            writeFile(output+'/'+id+'-'+(compact?'hud-':'')+pose+'.png',Buffer.from(image,'base64'))));
        }
      }finally{await ctx.close();}
    }finally{await browser.close();}
  }finally{await server.close();if(errors.length)console.error(errors);}
  assert.deepEqual(errors,[]);
  await writeFile(output+'/report.json',JSON.stringify(logs,null,2));
  for(const [name,keys,width] of [
    ['faces',['기본','미소','깜빡','웃음','놀람','삐짐','수줍음'],218],
    ['motions',['edge-1','edge1','greet','praise','warn','signatureA','signatureB','cheer'],200],
    ['lips',['speech0','speech1','speech2','speech3'],266],
    ['hands',['기본','greet','cheer','praise','signatureA','signatureB','warn','놀람'].map(k=>'hud-'+k),96],
    ['canvas',['기본','깜빡','놀람','signatureA','cheer'].map(k=>k+'-canvas'),178]
  ]){
    const list=[];
    for(const [i,id] of Object.keys(cast).entries())for(const [j,key] of keys.entries()){
      const input=await sharp(output+'/'+id+'-'+key+'.png').resize(width,width,{fit:'contain',background:'#e4d6b6'}).png().toBuffer();
      list.push({input,top:i*width,left:j*width});
    }
    await sharp({create:{width:width*keys.length,height:width*5,channels:3,background:'#e4d6b6'}})
      .composite(list).png().toFile(output+'/'+name+'.png');
  }
  console.log('OK',logs.length,'portraits',logs[0].triangles,logs[1].triangles,'triangles');
}
await withCaptureLock(process.cwd(),review);
