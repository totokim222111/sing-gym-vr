import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {inspection,openGame,picture} from './gen/env/env1-browser.mjs';

const out='tools/shots/env1',report={};
const ids=['horizon','autumn','lake','coast','isles','classic'];
const isPilot=id=>id==='horizon'||id==='autumn';
async function collect(page,id,label,options={}){
  const frame=await picture(page,options),image=Buffer.from(frame.bytes,'base64');
  const row=report[id]??={calls:0,triangles:0,textureBytes:0,frames:{}};
  row.calls=Math.max(row.calls,frame.stats.calls);row.triangles=Math.max(row.triangles,frame.stats.triangles);
  row.textureBytes=Math.max(row.textureBytes,frame.stats.textureBytes);
  assert(frame.stats.calls<=40&&frame.stats.triangles<=70000&&frame.stats.textureBytes<=32_000_000,JSON.stringify([id,frame.stats]));
  if(label==='thumb'){
    await mkdir('public/environments/'+id,{recursive:true});
    await sharp(image).resize(512,288).webp({quality:91}).toFile('public/environments/'+id+'/thumb.webp');
  }else{
    const file=out+'/'+id+'-'+label+'.webp';await sharp(image).webp({quality:93}).toFile(file);
    row.frames[label]={...frame.stats,totalCalls:frame.calls,totalTriangles:frame.triangles};
  }
}

await mkdir(out,{recursive:true});
await inspection(async page=>{
  for(const id of ids){
    const pilot=isPilot(id);
    await openGame(page,'env='+id);
    assert.equal(await page.evaluate(()=>vrgym.snapshot().mood),'day');
    await collect(page,id,'thumb',{mode:'landscape'});
    if(pilot){
      report[id].clearance=await page.evaluate(async()=>{
        const {Box3,Vector3,Matrix4,Triangle}=await import('/node_modules/three/build/three.module.js');
        // Maximum 5 s lead at 4 m/s, 2 m for the strike plane and 5 m of clearance.
        const clear=new Box3(new Vector3(-2.4,.25,-27),new Vector3(2.4,3.2,1));
        const root=vrgym.environment().root,tri=new Triangle(),mx=new Matrix4();
        let props=0,farthest=0,leaves=0;
        for(let z=-27;z<=1;z+=.25){
          const floor=vrgym.environment().settings.floor?.(0,z);
          if(floor>.25)throw Error('Raised floor in flight corridor at '+z);
        }
        root.updateMatrixWorld(true);
        root.traverse(mesh=>{
          if(!mesh.isInstancedMesh)return;
          const g=mesh.geometry,style=g.getAttribute('flutter');
          for(let i=0;i<mesh.count;i++){
            mesh.getMatrixAt(i,mx);mx.premultiply(mesh.matrixWorld);
            if(style){
              leaves++;
              const x=Math.abs(mx.elements[12])-.88-style.getW(i)*1.5;
              if(x<=2.4||style.getY(i)<.39999||style.getY(i)>.90001)throw Error('Leaf clearance/speed');
            }
            if(!mesh.material.uniforms?.surfaceAtlas)continue;
            props++;farthest=Math.max(farthest,-mx.elements[14]);
            g.computeBoundingBox();
            if(!clear.intersectsBox(g.boundingBox.clone().applyMatrix4(mx)))continue;
            const p=g.attributes.position,index=g.index;
            for(let j=0;j<index.count;j+=3){
              tri.a.fromBufferAttribute(p,index.getX(j)).applyMatrix4(mx);
              tri.b.fromBufferAttribute(p,index.getX(j+1)).applyMatrix4(mx);
              tri.c.fromBufferAttribute(p,index.getX(j+2)).applyMatrix4(mx);
              if(clear.intersectsTriangle(tri))throw Error('Lane intrusion: '+mesh.name);
            }
          }
        });
        return {props,farthest,leaves};
      });
      assert(report[id].clearance.farthest>=90);
      if(id==='autumn')assert.equal(report[id].clearance.leaves,480);
    }
    if(pilot){
      await page.locator('#desktop').click();
      await page.waitForFunction(()=>vrgym.menu()?.view==='select');
      await page.waitForTimeout(800);await collect(page,id,'lobby');
      for(const [label,yaw,pitch] of [['left60',60,0],['right60',-60,0],['up30',0,30]])await collect(page,id,label,{yaw,pitch,mode:'landscape'});
    }
  }
  // Compare the same live notes and floor cue across sets at precisely the same chart position.
  await openGame(page,'env=horizon&autoplay=1');
  await page.locator('input[value="boogie-till-dawn"]').check();
  await page.getByLabel('보통',{exact:true}).check();await page.locator('#desktop').click();
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:60000});
  const times=await page.evaluate(()=>{
    const a=vrgym,e=a.engine(),notes=e.chart.notes,seen=new Set(),result=[];
    for(const note of notes){
      if(note.k==='punch'||seen.has(note.k)||note.t<a.snapshot().songTime+2)continue;
      for(const lead of [.62,.41,.89,1.49,1.57,1.63]){
        const time=note.t-lead;
        if(notes.some(n=>n.k==='punch'&&n.t-time>.27&&n.t-time<1.40)){
          seen.add(note.k);result.push({time,kind:note.k});break;
        }
      }
      if(result.length===2)break;
    }
    return result;
  });
  assert.equal(times.length,2);
  for(const [index,sample] of times.entries()){
    // Freeze on the chart beat after the real game has traversed the preceding notes.
    await page.evaluate(t=>{
      const audio=vrgym.audio(),clock=()=>audio.ctx.currentTime;
      const start=clock(),from=vrgym.snapshot().songTime;
      audio.time=()=>Math.min(t,from+clock()-start);
    },sample.time);
    await page.waitForFunction(t=>vrgym.snapshot().songTime===t,sample.time,{timeout:65000});
    for(const id of ids){
      if(!isPilot(id)&&index===0)continue;
      await page.evaluate(async id=>{vrgym.selectEnvironment(id);await vrgym.environment().ready;await new Promise(requestAnimationFrame);},id);
      const proof=await page.evaluate(()=>{const a=vrgym,s=a.snapshot(),meshes={};a.scene.traverse(o=>{
        if(o.isInstancedMesh&&o.visible&&o.count&&(/orb-|blade-|duck-bars/.test(o.name)))meshes[o.name]=o.count;
      });return {song:s.phase,time:s.songTime,meshes};});
      assert(Object.keys(proof.meshes).some(k=>k.includes('orb-')),JSON.stringify(proof));
      assert(Object.keys(proof.meshes).some(k=>k==='duck-bars'||k.startsWith('blade-')),JSON.stringify(proof));
      const label=isPilot(id)?'front-'+(index+1):'front-1';
      const options=index===1?{pitch:-18,fov:80,time:sample.time}:{time:sample.time};
      if(index===1)assert(proof.meshes['blade-crossing-preview']>0,JSON.stringify(proof));
      await collect(page,id,label,options);
      report[id].frames[label].play=proof;
    }
  }
  for(const id of ids)console.log(id,report[id].calls,report[id].triangles,report[id].textureBytes);
  await page.evaluate(()=>localStorage.setItem('vrgym.profile',JSON.stringify({environment:'autumn',mood:'night'})));
  await openGame(page,'env=autumn');
  assert.equal(await page.evaluate(()=>vrgym.snapshot().mood),'day');
  await openGame(page,'env=autumn&mood=night');
  assert.equal(await page.evaluate(()=>vrgym.snapshot().mood),'night');
  await page.evaluate(()=>vrgym.selectMood('night'));
  await openGame(page,'env=lake');
  assert.equal(await page.evaluate(()=>vrgym.snapshot().mood),'night');
});
const shots=ids.flatMap(id=>(isPilot(id)?['front-1','front-2','lobby','left60','right60','up30']:['front-1']).map(label=>({id,label})));
const labels={'front-1':'정면','front-2':'정면 · 바닥 예고',lobby:'로비',left60:'왼쪽 60°',right60:'오른쪽 60°',up30:'위 30°'};
const width=480,height=270,caption=30,columns=3,cellHeight=height+caption;
const cells=await Promise.all(shots.map(async({id,label},i)=>{
  const photograph=await sharp(out+'/'+id+'-'+label+'.webp').resize(width,height).png().toBuffer();
  const txt=Buffer.from('<svg width="480" height="30"><text x="10" y="21" fill="#d9e0e3" font-size="15" font-family="Malgun Gothic, sans-serif">'+id+'  /  '+labels[label]+'</text></svg>');
  const input=await sharp({create:{width,height:cellHeight,channels:3,background:'#1c2328'}}).composite([{input:photograph,top:0,left:0},{input:txt,left:0,top:height}]).png().toBuffer();
  return {input,left:i%columns*width,top:Math.floor(i/columns)*cellHeight};
}));
await sharp({create:{width:columns*width,height:Math.ceil(cells.length/columns)*cellHeight,channels:3,background:'#151b20'}}).composite(cells).webp({quality:91}).toFile(out+'/sheet.webp');
await writeFile(out+'/budget.json',JSON.stringify(report,null,2)+'\n');
