import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {inspection,openGame,picture} from './gen/env/env1-browser.mjs';

const out='tools/shots/env2',before='tools/shots/env1';
const ids=['horizon','autumn'];
const angles=[['left60',60,0],['right60',-60,0],['back',180,0],['up30',0,30]];
const report={};

async function capture(page,id,label,options={}){
  const frame=await picture(page,options),stats=frame.stats;
  assert(stats.calls<=40&&stats.triangles<=70000&&stats.textureBytes<=32_000_000&&stats.additiveSurfaces<=3,
    JSON.stringify({id,label,...stats}));
  const row=report[id];
  for(const field of ['calls','triangles','textureBytes','additiveSurfaces'])row[field]=Math.max(row[field],stats[field]);
  row.frames[label]={...stats,totalCalls:frame.calls,totalTriangles:frame.triangles};
  const image=Buffer.from(frame.bytes,'base64');
  if(label==='thumb')await sharp(image).resize(512,288).webp({quality:91}).toFile(`public/environments/${id}/thumb.webp`);
  else await sharp(image).webp({quality:94}).toFile(`${out}/${id}-${label}.webp`);
}

async function validateLane(page){
  return page.evaluate(async()=>{
    const {Box3,Vector3,Matrix4,Triangle}=await import('/node_modules/three/build/three.module.js');
    const clear=new Box3(new Vector3(-2.4,.25,-27),new Vector3(2.4,3.2,1));
    const {root,settings}=vrgym.environment(),tri=new Triangle(),matrix=new Matrix4(),bounds=new Box3();
    let props=0,leafCount=0,leafClearance=Infinity,lastStation=0;
    for(let z=-27;z<=1;z+=.25){
      if(settings.floor?.(0,z)>.25)throw Error('Raised floor in the flight corridor at '+z);
    }
    root.updateMatrixWorld(true);
    root.traverse(mesh=>{
      if(!mesh.isInstancedMesh)return;
      const g=mesh.geometry,flutter=g.getAttribute('flutter'),route=!!mesh.material.uniforms?.surfaceAtlas;
      if(!flutter&&!route)return;
      g.computeBoundingBox();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld);
        if(flutter){
          leafCount++;
          // Maximum wind displacement and the radius of a tilted leaf.
          leafClearance=Math.min(leafClearance,Math.abs(matrix.elements[12])-1.19-1.5*flutter.getW(i));
          if(leafClearance<2.4||flutter.getY(i)<.39999||flutter.getY(i)>.90001)throw Error('Leaf clearance/speed');
        }
        if(!route)continue;
        props++;lastStation=Math.max(lastStation,-matrix.elements[14]);
        if(!clear.intersectsBox(bounds.copy(g.boundingBox).applyMatrix4(matrix)))continue;
        const p=g.attributes.position,index=g.index;
        for(let j=0;j<index.count;j+=3){
          tri.a.fromBufferAttribute(p,index.getX(j)).applyMatrix4(matrix);
          tri.b.fromBufferAttribute(p,index.getX(j+1)).applyMatrix4(matrix);
          tri.c.fromBufferAttribute(p,index.getX(j+2)).applyMatrix4(matrix);
          if(clear.intersectsTriangle(tri))throw Error('Flight corridor obstructed by '+mesh.name);
        }
      }
    });
    return {props,lastStation,leafCount,leafClearance:Number.isFinite(leafClearance)?leafClearance:null};
  });
}

await mkdir(out,{recursive:true});
await inspection(async page=>{
  for(const id of ids){
    report[id]={calls:0,triangles:0,textureBytes:0,additiveSurfaces:0,frames:{}};
    await openGame(page,'env='+id);
    assert.equal(await page.evaluate(()=>vrgym.snapshot().mood),'day');
    const clearance=report[id].clearance=await validateLane(page);
    assert(clearance.lastStation>=90);
    if(id==='autumn')assert(clearance.leafCount>0&&clearance.leafClearance>=2.4);
    await page.locator('#desktop').click();
    await page.waitForFunction(()=>vrgym.menu()?.view==='select');
    await page.waitForTimeout(800);
    await capture(page,id,'lobby');
    if(process.argv.includes('--thumbs'))await capture(page,id,'thumb',{mode:'landscape'});
    for(const [label,yaw,pitch] of angles)await capture(page,id,label,{yaw,pitch,mode:'landscape'});
  }

  await openGame(page,'env=horizon&autoplay=1');
  await page.locator('input[value="boogie-till-dawn"]').check();
  await page.getByLabel('보통',{exact:true}).check();
  await page.locator('#desktop').click();
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:60000});
  const baseline=JSON.parse(await readFile(before+'/budget.json','utf8'));
  for(const [index,label] of ['front-1','front-2'].entries()){
    const time=baseline.horizon.frames[label].play.time;
    await page.evaluate(t=>{
      const audio=vrgym.audio(),clock=()=>audio.ctx.currentTime;
      const start=clock(),from=vrgym.snapshot().songTime;
      audio.time=()=>Math.min(t,from+clock()-start);
    },time);
    await page.waitForFunction(t=>vrgym.snapshot().songTime===t,time,{timeout:65000});
    for(const id of ids){
      await page.evaluate(async id=>{
        vrgym.selectEnvironment(id);await vrgym.environment().ready;await new Promise(requestAnimationFrame);
      },id);
      const proof=await page.evaluate(()=>{
        const a=vrgym,s=a.snapshot(),meshes={};
        a.scene.traverse(o=>{
          if(o.isInstancedMesh&&o.visible&&o.count&&(/orb-|blade-|duck-bars/.test(o.name)))meshes[o.name]=o.count;
        });
        return {phase:s.phase,time:s.songTime,meshes};
      });
      assert.equal(proof.phase,'playing');
      assert(Object.keys(proof.meshes).some(key=>key.startsWith('orb-')),JSON.stringify(proof));
      assert(index===0?proof.meshes['duck-bars']>0:proof.meshes['blade-crossing-preview']>0,JSON.stringify(proof));
      await capture(page,id,label,index===0?{time}:{time,pitch:-18,fov:80});
      report[id].frames[label].play=proof;
    }
  }
});

const labels=[['front-1','정면 · 기물과 덕 바'],['front-2','정면 · 칼날과 바닥 예고'],['left60','왼쪽 60°'],
  ['right60','오른쪽 60°'],['up30','위 30°'],['lobby','로비']];
const width=480,height=270,caption=28,rowHeight=height+caption;
const tiles=[];
for(const [row,[view,label]] of labels.entries()){
  for(const [env,id] of ids.entries()){
    for(const [revision,dir] of [before,out].entries()){
      const left=(env*2+revision)*width,top=row*rowHeight;
      const input=await sharp(`${dir}/${id}-${view}.webp`).resize(width,height).png().toBuffer();
      const title=`${id} · ENV-${revision+1}   ${label}`;
      const text=Buffer.from(`<svg width="480" height="28"><text x="10" y="19" fill="#e2e5e7" font-size="15" font-family="Malgun Gothic, sans-serif">${title}</text></svg>`);
      tiles.push({input,left,top},{input:text,left,top:top+height});
    }
  }
}
await sharp({create:{width:width*4,height:rowHeight*labels.length,channels:3,background:'#1b2025'}})
  .composite(tiles).webp({quality:93}).toFile(out+'/compare.webp');
await writeFile(out+'/budget.json',JSON.stringify(report,null,2)+'\n');
for(const [id,{calls,triangles,textureBytes}] of Object.entries(report))console.log(id,calls,triangles,Math.round(textureBytes));
