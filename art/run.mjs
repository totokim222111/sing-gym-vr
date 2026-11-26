import {bakeNightShore} from './night-shore.mjs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,rename,stat,writeFile} from 'node:fs/promises';
import {delimiter,resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, KHRMaterialsUnlit} from '@gltf-transform/extensions';
import {dedup, meshopt, prune, textureCompress, weld} from '@gltf-transform/functions';
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer';
import sharp from 'sharp';
import { localConfig } from '../tools/local-config.mjs';

const start = performance.now();
const blender = process.env.BLENDER?.trim() || localConfig().blenderPath || 'blender';
const work = resolve('.local/art2c'), models = resolve('public/models'), shots = resolve('tools/shots/pbr1');
const sceneWork = resolve(work,'scene'), staging = resolve(work,'packed');
for (const dir of [work, models, shots, sceneWork, staging]) await mkdir(dir, {recursive:true});
const handOnly=process.argv.includes('--mechanical-hand');
const python=process.env.ART_PYTHON?.trim()||'python';
const pythonPackages=resolve('.local/art-python');
const env={...process.env,PYTHONPATH:[pythonPackages,process.env.PYTHONPATH].filter(Boolean).join(delimiter)};
function run(command,args,runEnv=process.env){
  const result=spawnSync(command,args,{stdio:'inherit',windowsHide:true,env:runEnv});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(`${command} exited with ${result.status}`);
}
if(!handOnly){
  const dependencies=spawnSync(python,['-c','import cv2, fast_simplification, numpy, PIL, scipy, skimage, xatlas'],{env,windowsHide:true});
  if(dependencies.error)throw dependencies.error;
  if(dependencies.status!==0)run(python,['-m','pip','install','--target',pythonPackages,'-r',resolve('art/requirements.txt')]);
}
function blenderScript(script,workDir,output,...args){
  run(blender,['-b','--factory-startup','--python-exit-code','1','-P',resolve('art',script),'--',workDir,output,...args]);
}
blenderScript('mechanical_hand.py',work,shots);
if(!handOnly){
  blenderScript('sport_hand.py',work,shots);
  run(python,[resolve('art/reflection_probes.py')],env);
  run(python,[resolve('art/project.py'),sceneWork,'--scene-only'],env);
  blenderScript('build.py',sceneWork,sceneWork,'projection-scene');
}
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const pinned=JSON.parse(await readFile(resolve('art/blender2b-model-sha256.json'),'utf8'));
const hashes={};
const assets = [];
const mechanical=['mechanical-hand'];
for (const name of handOnly?mechanical:['glove',...mechanical,'pad','deck','lake-near','lake-isles']) {
  const hand=name==='glove'||mechanical.includes(name);
  const doc = await io.read(resolve(hand?work:sceneWork,name+'.glb'));
  if (['deck','lake-near','lake-isles'].includes(name)) {
    const unlit = doc.createExtension(KHRMaterialsUnlit);
    for (const material of doc.getRoot().listMaterials()) material.setExtension('KHR_materials_unlit', unlit.createUnlit());
  }
  await doc.transform(dedup(), weld(), prune({keepAttributes:hand}), textureCompress({encoder:sharp,targetFormat:'webp',quality:88}), meshopt({encoder:MeshoptEncoder,level:'medium'}));
  const dest = resolve(staging,name+'.glb');
  await io.write(dest, doc);
  const sha256=createHash('sha256').update(await readFile(dest)).digest('hex');
  if(pinned[name]&&sha256!==pinned[name])throw Error(`Rebuilt ${name} differs from BLENDER-2b: ${sha256}`);
  hashes[name]=sha256;
  const triangles = doc.getRoot().listMeshes().flatMap(mesh=>mesh.listPrimitives()).reduce((n,p)=>n+(p.getIndices()?.getCount()??p.getAttribute('POSITION').getCount())/3,0);
  const limit=6500;
  if(mechanical.includes(name)&&(triangles>limit||doc.getRoot().listMeshes().length!==1||doc.getRoot().listMeshes()[0].listPrimitives().length!==1)){
    throw Error(`${name} must fit ${limit} triangles in one draw`);
  }
  const textures = doc.getRoot().listTextures().map(texture=>texture.getSize());
  assets.push({name,triangles,textures,bytes:(await stat(dest)).size});
}
const totalBytes = assets.reduce((sum,asset)=>sum+asset.bytes,0);
if (totalBytes > 5_000_000) throw Error(`Model download budget exceeded: ${totalBytes}`);
const seconds = (performance.now()-start)/1000;
for(const {name} of assets)await rename(resolve(staging,name+'.glb'),resolve(models,name+'.glb'));
if(!handOnly){
  await bakeNightShore(io,models);
  await writeFile(resolve(shots,'art-assets.json'),JSON.stringify({seconds,totalBytes,assets,hashes,protected:pinned},null,2)+'\n');
}
console.table(assets.map(({textures,...a})=>({...a,textures:textures.map(size=>size.join('×')).join(', ')})));
console.log(`Complete in ${seconds.toFixed(1)} s. ${(totalBytes/1024).toFixed(0)} KiB.`);
