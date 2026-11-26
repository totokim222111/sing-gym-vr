import './port-env5.mjs';
import assert from 'node:assert/strict';
import {mkdir,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
const {inspection,openGame,picture}=await import('../env1-browser.mjs');
const ids=['lake','coast','isles'],out='tools/shots/env5',bake=process.argv.includes('--bake');
const labels=['front-1','front-2','left60','right60','back','up30','lobby'];
const faces=[['nz',0,0],['px',-90,0],['pz',180,0],['nx',90,0],['py',0,90],['ny',0,-90]];
const budget=Object.fromEntries(ids.map(id=>[id,{calls:0,triangles:0,textureBytes:0,frames:{}}]));
await mkdir(out,{recursive:true});
async function save(page,id,label,options){
  const frame=await picture(page,options),s=frame.stats,row=budget[id];
  const image=sharp(Buffer.from(frame.bytes,'base64'));
  if(label==='thumb')await image.resize(512,288).webp({quality:92}).toFile('public/environments/'+id+'/thumb.webp');
  else await image.webp({quality:94}).toFile(out+'/'+id+'-'+label+'.webp');
  for(const key of ['calls','triangles','textureBytes'])row[key]=Math.max(row[key],s[key]);
  row.frames[label]={...s,totalCalls:frame.calls,totalTriangles:frame.triangles};
  console.log(id,label,s.calls,s.triangles,Math.ceil(s.textureBytes));
}
async function verifySpace(page){
  return page.evaluate(async()=>{
    const {Box3,Matrix4,Triangle,Vector3}=await import('/node_modules/three/build/three.module.js');
    const lane=new Box3(new Vector3(-2.4,.25,-25),new Vector3(2.4,2.5,1));
    const box=new Box3(),matrix=new Matrix4(),tri=new Triangle();let instances=0;
    const root=vrgym.environment().root;root.updateMatrixWorld(true);
    root.traverseVisible(o=>{
      if(!o.isMesh)return;
      const g=o.geometry,p=g.attributes.position,idx=g.index;g.computeBoundingBox();
      if(g.attributes.birdPhase){assertHeight(o.material.uniforms.altitude.value-6);return;}
      for(let i=0;i<(o.isInstancedMesh?o.count:1);i++){
        if(o.isInstancedMesh){o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld);}else matrix.copy(o.matrixWorld);
        box.copy(g.boundingBox).applyMatrix4(matrix);
        if(g.attributes.tuftTile)box.expandByScalar(.09);
        if(o.name==='woven-wind-standards')box.expandByVector(new Vector3(0,.05,.27));
        if(o.material.uniforms?.surfaceAtlas)instances++;
        if(!lane.intersectsBox(box))continue;
        for(let k=0;k<(idx?.count??p.count);k+=3){
          [tri.a,tri.b,tri.c].forEach((v,j)=>v.fromBufferAttribute(p,idx?idx.getX(k+j):k+j).applyMatrix4(matrix));
          if(lane.intersectsTriangle(tri))throw Error('Lane intersection '+o.name);
        }
      }
    });
    function assertHeight(min){if(min<2.5)throw Error('Bird flight envelope');}
    return {instances};
  });
}
if(bake){
  const dir=await mkdtemp(join(tmpdir(),'vrgym-env5-')),written=[];
  try{
    await inspection(async page=>{
      for(const id of ids){
        await openGame(page,'env='+id);
        await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
        for(const [face,yaw,pitch] of faces){
          const frame=await picture(page,{mode:'landscape',width:256,height:256,fov:90,yaw,pitch});
          const file=join(dir,id+'-'+face+'.png');
          await writeFile(file,Buffer.from(frame.bytes,'base64'));written.push(file);
        }
        await save(page,id,'thumb',{mode:'landscape',pitch:-6});
      }
    });
    execFileSync('python',['tools/gen/env/neogym/bake-probes.py',dir,...ids],{stdio:'inherit'});
  }finally{for(const file of written)await unlink(file);await rmdir(dir);}
}else{
  await inspection(async page=>{
    for(const id of ids){
      await openGame(page,'env='+id);
      budget[id].clearance=await verifySpace(page);
      await page.locator('#desktop').click();
      await page.waitForFunction(()=>vrgym.menu()?.view==='select');
      await page.waitForTimeout(800);
      await save(page,id,'lobby',{time:8});
      for(const [label,yaw,pitch] of [['left60',60,0],['right60',-60,0],['back',180,0],['up30',0,30]]){
        await save(page,id,label,{mode:'landscape',yaw,pitch});
      }
    }
    await openGame(page,'env=lake&autoplay=1');
    await page.locator('input[value="boogie-till-dawn"]').check();await page.getByLabel('보통',{exact:true}).check();
    await page.locator('#desktop').click();await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:65000});
    for(const [i,time] of [20.4835,30.049568].entries()){
      await page.evaluate(t=>{const a=vrgym.audio(),from=vrgym.snapshot().songTime,start=performance.now();
        a.time=()=>Math.min(t,from+(performance.now()-start)/1000);},time);
      await page.waitForFunction(t=>vrgym.snapshot().songTime===t,time,{timeout:65000});
      for(const id of ids){
        await page.evaluate(async id=>{vrgym.selectEnvironment(id);await vrgym.environment().ready;await new Promise(requestAnimationFrame);},id);
        const play=await page.evaluate(()=>{
          const meshes={};
          vrgym.scene.traverseVisible(o=>{if(o.isInstancedMesh&&o.count&&/^(orb-|blade-|duck-bars)/.test(o.name))meshes[o.name]=o.count;});
          return {phase:vrgym.snapshot().phase,time:vrgym.snapshot().songTime,meshes};
        });
        assert.equal(play.phase,'playing');assert(play.meshes['orb-face-light']>0,JSON.stringify(play));
        assert((i?play.meshes['blade-crossing-preview']:play.meshes['duck-bars'])>0,JSON.stringify(play));
        const label='front-'+(i+1);
        await save(page,id,label,{time,pitch:i?-18:0,fov:i?80:66});
        budget[id].frames[label].play=play;
      }
    }
  });
  for(const [name,views] of [['sheet',labels],['compare',['before','front-2']]]){
    const tiles=[],w=name==='sheet'?420:600,h=w*9/16|0,columns=name==='sheet'?3:2;
    const caption=27,titles=['산정 호수','노을 해안','하늘섬'];
    const angles=['정면 · 덕 바','정면 · 칼날과 예고','왼쪽 60°','오른쪽 60°','뒤','위 30°','로비'];
    for(const [i,id] of ids.entries())for(const [j,label] of views.entries()){
      const path=label==='before'?'tools/shots/env1/'+id+'-front-1.webp':out+'/'+id+'-'+label+'.webp';
      const left=w*(columns===3?i:j),top=(h+caption)*(columns===3?j:i);
      const title=titles[i]+'   /   '+(columns===3?angles[j]:j===0?'이전':'ENV-5');
      const strip=Buffer.from(`<svg width="${w}" height="${caption}"><text x="10" y="19" font-size="14" font-family="Malgun Gothic, sans-serif" fill="#eeeeea">${title}</text></svg>`);
      tiles.push({input:await sharp(path).resize(w,h).toBuffer(),left,top},{input:strip,left,top:top+h});
    }
    await sharp({create:{width:w*columns,height:(h+caption)*(columns===3?views.length:3),channels:3,background:'#222'}})
      .composite(tiles).webp({quality:93}).toFile(out+'/'+name+'.webp');
  }
  await writeFile(out+'/budget.json',JSON.stringify(budget,null,2)+'\n');
  for(const row of Object.values(budget))assert(row.calls<=40&&row.triangles<=70000&&row.textureBytes<=32000000,JSON.stringify(row));
}

