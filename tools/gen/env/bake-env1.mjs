import {inspection,openGame,picture} from './env1-browser.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
const out=process.argv[2]??'.local/env1-probes';
await mkdir(out,{recursive:true});
await inspection(async page=>{
  // The bake has no dependency on its own output. Substitute a black sampler only in this browser.
  const neutral=await sharp({create:{width:1,height:1,channels:4,background:'#000'}}).png().toBuffer();
  await page.route('**/environments/probes/*.png',route=>route.fulfill({contentType:'image/png',body:neutral}));
  for(const id of ['horizon','autumn']){
    await openGame(page,'env='+id);
    await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
    for(const [face,yaw,pitch] of [['nz',0,0],['px',-90,0],['pz',180,0],['nx',90,0],['py',0,90],['ny',0,-90]]){
      const {bytes}=await picture(page,{width:256,height:256,yaw,pitch,fov:90,mode:'landscape'});
      await writeFile(out+'/'+id+'-'+face+'.png',Buffer.from(bytes,'base64'));
    }
  }
});
execFileSync('python',['art/env/bake-probes.py',out],{stdio:'inherit'});
