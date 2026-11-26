import './port.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const {inspection,openGame,picture}=await import('../env1-browser.mjs');
const env6a=process.argv.includes('--env6a');
const out='tools/shots/'+(env6a?'env6a':'env4a'),ids=env6a?['dreamwood','threemoons']:['dreamwood','threemoons','aurora','abyss'];
const preview=process.argv.includes('--preview');
const report=Object.fromEntries(ids.map(id=>[id,{calls:0,triangles:0,textureBytes:0,frames:{}}]));
await mkdir(out,{recursive:true});

async function clearance(page){
  return page.evaluate(async()=>{
    const {Box3,Vector3,Triangle,Matrix4}=await import('/node_modules/three/build/three.module.js');
    const clear=new Box3(new Vector3(-2.4,.25,-27),new Vector3(2.4,3.2,1));
    const bounds=new Box3(),mat=new Matrix4(),tri=new Triangle();
    const env=vrgym.environment();let checked=0,stations=0,allTriangles=0;
    env.root.updateMatrixWorld(true);
    env.root.traverseVisible(o=>{
      if(!o.isMesh)return;
      const g=o.geometry;g.computeBoundingBox();
      allTriangles+=(g.index?.count??g.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);
      for(let k=0;k<(o.isInstancedMesh?o.count:1);k++){
        if(o.isInstancedMesh){o.getMatrixAt(k,mat);mat.premultiply(o.matrixWorld);}
        else mat.copy(o.matrixWorld);
        if(o.material.uniforms?.detailMap)stations++;
        if(!clear.intersectsBox(bounds.copy(g.boundingBox).applyMatrix4(mat)))continue;
        const pos=g.attributes.position,ix=g.index,vertex=j=>ix?ix.getX(j):j;
        for(let j=0;j<(ix?.count??pos.count);j+=3){
          tri.a.fromBufferAttribute(pos,vertex(j)).applyMatrix4(mat);
          tri.b.fromBufferAttribute(pos,vertex(j+1)).applyMatrix4(mat);
          tri.c.fromBufferAttribute(pos,vertex(j+2)).applyMatrix4(mat);checked++;
          if(clear.intersectsTriangle(tri))throw Error(o.name+' obstructs flight corridor');
        }
      }
    });
    if(allTriangles>70000)throw Error('Unculled triangle count '+allTriangles);
    return {checkedTriangles:checked,routeInstances:stations,allTriangles};
  });
}
async function capture(page,id,label,options={}){
  const frame=await picture(page,options),s=frame.stats;
  for(const field of ['calls','triangles','textureBytes'])report[id][field]=Math.max(report[id][field],s[field]);
  report[id].frames[label]={...s,totalCalls:frame.calls,totalTriangles:frame.triangles};
  await sharp(Buffer.from(frame.bytes,'base64')).webp({quality:94}).toFile(out+'/'+id+'-'+label+'.webp');
  assert(s.calls<=40&&s.triangles<=70000&&s.textureBytes<=32_000_000&&s.additiveSurfaces<=3,JSON.stringify({id,label,...s}));
}
await inspection(async page=>{
  for(const id of ids){
    await openGame(page,'env='+id);
    report[id].clearance=await clearance(page);
    console.log(id,'clearance',report[id].clearance);
    if(preview){
      await capture(page,id,'preview',{time:20.48,mode:'landscape'});
      continue;
    }
    if(id==='threemoons'){
      const orbit=await page.evaluate(maxYawDegrees=>{
        const e=vrgym.environment(),bodies=[1,2,3].map(i=>e.root.getObjectByName('orbital-satellite-'+i));
        const sight=bodies.map(b=>b.position.clone());
        let corridorMargin=180,occultationSamples=0,firstFrameDegrees=0;
        const maxYaw=maxYawDegrees*Math.PI/180,maxElevation=35*Math.PI/180;
        const radii=[];
        const samples=8040;
        for(let step=0;step<samples;step++){
          const t=step*.5;
          e.update(t,0,vrgym.camera);
          for(let i=0;i<3;i++){
            sight[i].copy(bodies[i].position);sight[i].y-=1.6;
            radii[i]=Math.asin(bodies[i].scale.x/sight[i].length());
            sight[i].normalize();
            const v=sight[i],azimuth=Math.atan2(v.x,-v.z);
            const nearestYaw=Math.max(-maxYaw,Math.min(maxYaw,azimuth));
            const horizontal=Math.hypot(v.x,v.z)*Math.cos(azimuth-nearestYaw);
            const elevation=Math.max(-Math.PI/2,Math.min(maxElevation,Math.atan2(v.y,horizontal)));
            const similarity=horizontal*Math.cos(elevation)+v.y*Math.sin(elevation);
            corridorMargin=Math.min(corridorMargin,(Math.acos(Math.min(1,similarity))-radii[i])*180/Math.PI);
          }
          if(step===0)firstFrameDegrees=radii[0]*360/Math.PI;
          if(sight[0].angleTo(sight[1])<radii[0]+radii[1]||
            sight[1].angleTo(sight[2])<radii[1]+radii[2]||
            sight[2].angleTo(sight[0])<radii[2]+radii[0])occultationSamples++;
        }
        e.update(0,0,vrgym.camera);
        const initial=bodies.map(b=>b.position.clone());
        const closure=[670,620,470].map((period,i)=>{e.update(period,0,vrgym.camera);return initial[i].distanceTo(bodies[i].position);});
        return {corridorMargin,occultationFraction:occultationSamples/samples,firstFrameDegrees,closure};
      },env6a?50:12);
      assert(orbit.corridorMargin>0&&orbit.occultationFraction>0&&orbit.occultationFraction<.20&&
        orbit.firstFrameDegrees>=10&&orbit.closure.every(d=>d<.00001),JSON.stringify(orbit));
      report[id].orbits=orbit;
    }
    await page.locator('#desktop').click();
    await page.waitForFunction(()=>vrgym.menu()?.view==='select');
    await page.waitForTimeout(750);
    await capture(page,id,'lobby',{time:8});
    for(const [label,yaw,pitch] of [['left60',60,0],['right60',-60,0],['back',180,0],['up30',0,30]])
      await capture(page,id,label,{mode:'landscape',yaw,pitch,time:24});
  }
  if(preview)return;
  await openGame(page,'env=dreamwood&autoplay=1');
  await page.locator('input[value="boogie-till-dawn"]').check();
  await page.getByLabel('보통',{exact:true}).check();await page.locator('#desktop').click();
  await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:70000});
  const actionTimes=env6a?await page.evaluate(()=>{
    const notes=vrgym.engine().chart.notes;
    const squat=notes.filter(n=>n.k==='squat').sort((a,b)=>Math.abs(a.t+a.len*.82-20.48)-Math.abs(b.t+b.len*.82-20.48))[0];
    const duckTime=squat.t+squat.len*.82;
    const blade=notes.find(n=>n.k==='step'&&n.t>duckTime+1);
    return [duckTime,blade.t-.35];
  }):[20.483500000000003,30.049568];
  for(const [i,time] of actionTimes.entries()){
    await page.evaluate(t=>{
      const audio=vrgym.audio(),start=performance.now(),from=vrgym.snapshot().songTime;
      audio.time=()=>Math.min(t,from+(performance.now()-start)/1000);
    },time);
    await page.waitForFunction(t=>vrgym.snapshot().songTime===t,time,{timeout:65000});
    for(const id of ids){
      await page.evaluate(async id=>{vrgym.selectEnvironment(id);await vrgym.environment().ready;await new Promise(requestAnimationFrame);},id);
      const proof=await page.evaluate(()=>{
        const s=vrgym.snapshot(),meshes={};
        vrgym.scene.traverseVisible(o=>{if(o.isInstancedMesh&&o.count&&/^(orb-|blade-|duck-bars)/.test(o.name))meshes[o.name]=o.count;});
        return {phase:s.phase,time:s.songTime,meshes};
      });
      assert.equal(proof.phase,'playing');assert(proof.meshes['orb-face-light']>0,JSON.stringify(proof));
      assert(i===0?proof.meshes['duck-bars']>0:proof.meshes['blade-crossing-preview']>0,JSON.stringify(proof));
      const label='front-'+(i+1);
      await capture(page,id,label,{time,...(i===1?{pitch:-16,fov:80}:{})});
      report[id].frames[label].play=proof;
    }
  }
  // Include the selected GLB libraries, generated samplers and moving meshes in the lifetime test.
  const memory=await page.evaluate(async ids=>{
    const a=vrgym;a.renderer.setAnimationLoop(null);
    const draw=async id=>{a.selectEnvironment(id);await a.environment().ready;a.environment().update(24,0,a.camera);a.renderer.render(a.scene,a.camera);};
    await draw('classic');const base={...a.renderer.info.memory},cycles=[];
    for(const id of ids){await draw(id);await draw('classic');cycles.push({...a.renderer.info.memory});}
    return {base,cycles};
  },ids);
  for(const row of memory.cycles)assert.deepEqual(row,memory.base);
  await writeFile(out+'/memory.json',JSON.stringify(memory,null,2)+'\n');
});
if(!preview){
  await import('./sheet-env4a.mjs');
  await writeFile(out+'/budget.json',JSON.stringify(report,null,2)+'\n');
}
for(const [id,{calls,triangles,textureBytes}] of Object.entries(report))console.log(id,calls,triangles,textureBytes);
