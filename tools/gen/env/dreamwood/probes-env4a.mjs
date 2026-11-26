import './port.mjs';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
const {inspection,openGame,picture}=await import('../env1-browser.mjs');
const env6a=process.argv.includes('--env6a');
const ids=env6a?['dreamwood','threemoons']:['dreamwood','threemoons','aurora','abyss'];
const shots='tools/shots/'+(env6a?'env6a':'env4a');
await mkdir(shots,{recursive:true});
const faces=await mkdtemp(shots+'/probe-faces-');
try {
  await inspection(async page=>{
    const neutral=await sharp({create:{width:1,height:1,channels:4,background:'#000'}}).png().toBuffer();
    await page.route('**/environments/*/probe.png',route=>route.fulfill({contentType:'image/png',body:neutral}));
    await page.route('**/thumb.webp',route=>route.fulfill({contentType:'image/png',body:neutral}));
    for(const id of ids){
      await openGame(page,'env='+id);
      await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
      for(const [face,yaw,pitch] of [['nz',0,0],['px',-90,0],['pz',180,0],['nx',90,0],['py',0,90],['ny',0,-90]]){
        const {bytes}=await picture(page,{width:256,height:256,yaw,pitch,fov:90,mode:'landscape',time:8});
        await writeFile(faces+'/'+id+'-'+face+'.png',Buffer.from(bytes,'base64'));
      }
      const shot=await picture(page,{time:22,mode:'landscape',pitch:id==='threemoons'?(env6a?33:9):4});
      await sharp(Buffer.from(shot.bytes,'base64')).resize(512,288).webp({quality:93}).toFile('public/environments/'+id+'/thumb.webp');
    }
  });
  // Use the reference integrator and its exact face conventions without rewriting it.
  execFileSync('python',['-c',`from pathlib import Path
import sys
path=Path('art/env/bake-probes.py').resolve()
code=path.read_text(encoding='utf-8').replace("for name in ['horizon','autumn']:", "for name in sys.argv[2:]:")
code=code.replace("/'public/environments/probes'", "/'public/environments'").replace("out/(name+'.png')", "out/name/'probe.png'")
exec(compile(code,str(path),'exec'),{'__file__':str(path)})`,faces,...ids],{stdio:'inherit'});
}finally{await rm(faces,{recursive:true,force:true});}
