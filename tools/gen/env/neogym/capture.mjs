// node --import ./tools/gen/env/neogym/port-env4b.mjs tools/gen/env/neogym/capture.mjs [--bake]
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,readdir,rmdir,unlink} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {inspection,openGame,picture} from '../env1-browser.mjs';
import sharp from 'sharp';
const ids=['neogym','rooftop','ruins','blossom'],out=process.env.ENVIRONMENT_REPORT_DIR??'tools/shots/env3b';
const revision=out==='tools/shots/env4b';
await mkdir(out,{recursive:true});
const budget={},bake=process.argv.includes('--bake');
const dir=out+'/probe-faces';
async function capture(page,id,view,opts={}){
  const f=await picture(page,opts),image=sharp(Buffer.from(f.bytes,'base64')),s=f.stats;
  if(view==='thumb')await image.resize(512,288).webp({quality:92}).toFile('public/environments/'+id+'/thumb.webp');
  else await image.webp({quality:93}).toFile(out+'/'+id+'-'+view+'.webp');
  budget[id].frames[view]=s;
  for(const k of ['calls','triangles','textureBytes'])budget[id][k]=Math.max(budget[id][k],s[k]);
}
async function checkSpace(page){
  return page.evaluate(async()=>{
    const {Box3,Vector3,Matrix4,Triangle}=await import('/node_modules/three/build/three.module.js');
    const lane=new Box3(new Vector3(-2.4,.25,-25),new Vector3(2.4,3.2,1));
    const root=vrgym.environment().root,m=new Matrix4(),bb=new Box3(),tri=new Triangle();let tested=0;
    root.updateMatrixWorld(true);
    root.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const g=mesh.geometry,p=g.attributes.position,idx=g.index;g.computeBoundingBox();
      for(let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++){
        if(mesh.isInstancedMesh){mesh.getMatrixAt(i,m);m.premultiply(mesh.matrixWorld);}else m.copy(mesh.matrixWorld);
        tested++;
        const x=m.elements[12];
        // Test the full shader displacement range in addition to the static mesh.
        if(mesh.name==='rain-outside-roof-lane'&&Math.abs(x)-12*.12-.05<=2.4)throw Error('Rain clearance');
        if(mesh.name==='falling-cherry-petals'&&Math.abs(x)-.44-.057<=2.4)throw Error('Petal clearance');
        if(!lane.intersectsBox(bb.copy(g.boundingBox).applyMatrix4(m)))continue;
        for(let j=0;j<(idx?.count??p.count);j+=3){
          tri.a.fromBufferAttribute(p,idx?idx.getX(j):j).applyMatrix4(m);
          tri.b.fromBufferAttribute(p,idx?idx.getX(j+1):j+1).applyMatrix4(m);
          tri.c.fromBufferAttribute(p,idx?idx.getX(j+2):j+2).applyMatrix4(m);
          if(lane.intersectsTriangle(tri))throw Error('Flight corridor intersection: '+mesh.name);
        }
      }
    });
    return tested;
  });
}
await inspection(async page=>{
  if(bake){
    await mkdir(dir,{recursive:true});
    const neutral=await sharp({create:{width:1,height:1,channels:4,background:'#000'}}).png().toBuffer();
    await page.route('**/environments/probes/*.png',r=>r.fulfill({contentType:'image/png',body:neutral}));
    await page.route('**/environments/*/thumb.webp',r=>r.fulfill({contentType:'image/png',body:neutral}));
  }
  for(const id of ids){
    budget[id]={calls:0,triangles:0,textureBytes:0,frames:{}};
    await openGame(page,'env='+id);
    console.log('Loaded',id);
    if(bake){
      await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
      for(const [face,yaw,pitch] of [['nz',0,0],['px',-90,0],['pz',180,0],['nx',90,0],['py',0,90],['ny',0,-90]]){
        const f=await picture(page,{width:256,height:256,yaw,pitch,fov:90,mode:'landscape'});
        await writeFile(dir+'/'+id+'-'+face+'.png',Buffer.from(f.bytes,'base64'));
      }
      await capture(page,id,'thumb',{mode:'landscape'});continue;
    }
    budget[id].clearanceChecked=await checkSpace(page);
    await page.locator('#desktop').click();await page.waitForFunction(()=>vrgym.menu()?.view==='select');
    await page.waitForTimeout(900);
    await capture(page,id,'lobby');await capture(page,id,'thumb',{mode:'landscape'});
    for(const [label,yaw,pitch] of [['left60',60,0],['right60',-60,0],['back',180,0],['up30',0,30]])
      await capture(page,id,label,{yaw,pitch,mode:'landscape'});
  }
  if(bake)return;
  // Render after each switch so GPU counters include resident geometry and texture allocations.
  const memory=await page.evaluate(async ids=>{
    const a=vrgym;a.renderer.setAnimationLoop(null);
    async function resident(id){
      a.selectEnvironment(id);await a.environment().ready;a.environment().update(2,.5,a.camera);
      a.renderer.render(a.scene,a.camera);
      const {geometries,textures}=a.renderer.info.memory;return {geometries,textures};
    }
    const baseline=await resident('classic'),cycles=[];
    for(const id of [...ids,...ids]){await resident(id);cycles.push(await resident('classic'));}
    return {baseline,cycles};
  },ids);
  for(const cycle of memory.cycles)assert.deepEqual(cycle,memory.baseline);
  await openGame(page,'env=neogym&autoplay=1');
  await page.locator('input[value="boogie-till-dawn"]').check();await page.getByLabel('보통',{exact:true}).check();
  await page.locator('#desktop').click();
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:60000});
  const before=JSON.parse(await readFile(revision?'tools/shots/env3b/budget.json':'tools/shots/env2/budget.json','utf8'));
  for(const [i,label] of ['front-1','front-2'].entries()){
    const time=before[revision?'neogym':'horizon'].frames[label].play.time;
    await page.evaluate(t=>{const audio=vrgym.audio(),start=performance.now(),from=vrgym.snapshot().songTime;
      audio.time=()=>Math.min(t,from+(performance.now()-start)/1000);},time);
    try{
      await page.waitForFunction(t=>vrgym.snapshot().songTime===t,time,{timeout:65000});
    }catch(error){
      const state=await page.evaluate(()=>{const {phase,songTime,environment}=vrgym.snapshot();return {phase,songTime,environment};});
      throw Error('Capture clock missed '+label+' '+JSON.stringify({time,...state}),{cause:error});
    }
    for(const id of ids){
      await page.evaluate(async id=>{vrgym.selectEnvironment(id);await vrgym.environment().ready;await new Promise(requestAnimationFrame);},id);
      const meshes=await page.evaluate(()=>{const r={};vrgym.scene.traverse(o=>{if(o.visible&&o.isInstancedMesh&&o.count&&/^(orb-|blade-|duck-bars)/.test(o.name))r[o.name]=o.count;});return r;});
      assert(meshes['orb-face-light']>0&&(i?meshes['blade-crossing-preview']:meshes['duck-bars'])>0,JSON.stringify(meshes));
      await capture(page,id,label,i?{time,pitch:-18,fov:80}:{time});budget[id].frames[label].play={time,meshes};
    }
  }
});
if(bake){
  execFileSync('python',['tools/gen/env/neogym/bake-probes.py',dir,...ids],{stdio:'inherit'});
  for(const file of await readdir(dir))if(ids.some(id=>new RegExp('^'+id+'-(nz|px|pz|nx|py|ny)\\.png$').test(file)))await unlink(dir+'/'+file);
  await rmdir(dir);
}else{
  const tiles=[];const w=512,h=288;
  for(const [row,label] of ['thumb','front-1','front-2','left60','right60','back','up30','lobby'].entries()){
    for(const [col,id] of ids.entries()){
      const path=label==='thumb'?'public/environments/'+id+'/thumb.webp':out+'/'+id+'-'+label+'.webp';
      tiles.push({input:await sharp(path).resize(w,h).png().toBuffer(),left:w*col,top:h*row});
    }
  }
  await sharp({create:{width:w*4,height:h*8,channels:3,background:'#14181c'}}).composite(tiles).webp({quality:91}).toFile(out+'/sheet.webp');
  await writeFile(out+'/budget.json',JSON.stringify(budget,null,2)+'\n');
  for(const [id,s] of Object.entries(budget)){console.log(id,s.calls,s.triangles,s.textureBytes);
    assert(s.calls<=40&&s.triangles<=70000&&s.textureBytes<=32000000,id+' exceeds environment budget');
    assert(Object.values(s.frames).every(f=>f.additiveSurfaces<=3),id+' exceeds the additive surface budget');}
  if(revision)await import('./compare-env4b.mjs');
}
