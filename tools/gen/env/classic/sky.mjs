// Bake a single periodic scatter/coverage lookup for both skies, not a skybox.
import {execFileSync} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
import sharp from 'sharp';
const src='.local/review/classic';
const data=src+'/day-night.rgb',under=src+'/below.rgb';
await mkdir(src,{recursive:true});
execFileSync(process.env.PYTHON||'python',['tools/gen/env/classic/condensation.py',data,under],{stdio:'inherit',windowsHide:true});
for(const [file,id,width,height] of [[data,'clouds',4096,840],[under,'lower',1440,1440]]){
  const path='public/environments/classic/'+id+'.webp';
  const result=await sharp(await readFile(file),{raw:{width,height,channels:3}})
    .webp({quality:97,smartSubsample:true,effort:5}).toFile(path);
  console.log(path,result.size);
}
