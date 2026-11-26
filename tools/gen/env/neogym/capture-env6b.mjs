// Run with --bake before the full capture to refresh the five supplied probes.
import './port-env6b.mjs';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rmdir,unlink,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';

const {inspection,openGame,picture}=await import('../env1-browser.mjs');
const out=process.env.ENVIRONMENT_REPORT_DIR;
const ids=['rooftop','aurora','ruins','neogym'];
const all=[...ids,'blossom'];
const angles=[['left60',60,0],['right60',-60,0],['back',180,0],['up30',0,30]];
const views=['front-1','front-2',...angles.map(([view])=>view),'lobby'];
const preview=process.argv.includes('--preview');
const bake=process.argv.includes('--bake');
const budgets={};
await mkdir(out,{recursive:true});

async function capture(page,id,view,options={}){
  const frame=await picture(page,options);
  const image=sharp(Buffer.from(frame.bytes,'base64'));
  const stats=frame.stats;
  if(!preview&&!bake){
    const budget=budgets[id];
    for(const key of ['calls','triangles','textureBytes'])budget[key]=Math.max(budget[key],stats[key]);
    budget.frames[view]=stats;
  }
  assert(stats.calls<=40&&stats.triangles<=70_000&&stats.textureBytes<=32_000_000&&
    stats.additiveSurfaces<=3,JSON.stringify({id,view,...stats}));
  if(view==='thumb')await image.resize(512,288).webp({quality:92}).toFile('public/environments/'+id+'/thumb.webp');
  else await image.webp({quality:94}).toFile(out+'/'+id+'-'+view+'.webp');
}

async function checkLane(page){
  return page.evaluate(async()=>{
    const {Box3,Vector3,Matrix4,Triangle}=await import('/node_modules/three/build/three.module.js');
    const lane=new Box3(new Vector3(-2.4,.25,-25),new Vector3(2.4,2.5,1));
    const root=vrgym.environment().root,frame=new Matrix4(),bounds=new Box3(),tri=new Triangle();
    let instances=0,allTriangles=0;
    root.updateMatrixWorld(true);
    root.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const g=mesh.geometry,p=g.attributes.position,idx=g.index,count=mesh.isInstancedMesh?mesh.count:1;
      const vertices=idx?.count??p.count;
      allTriangles+=count*vertices/3;
      g.computeBoundingBox();
      for(let i=0;i<count;i++){
        if(mesh.isInstancedMesh){mesh.getMatrixAt(i,frame);frame.premultiply(mesh.matrixWorld);}
        else frame.copy(mesh.matrixWorld);
        instances++;
        const x=frame.elements[12];
        if(mesh.name==='rain-outside-roof-lane'&&Math.abs(x)-1.49<=2.4)throw Error('Rain clearance');
        if(mesh.name==='falling-cherry-petals'&&Math.abs(x)-.497<=2.4)throw Error('Petal clearance');
        if(!lane.intersectsBox(bounds.copy(g.boundingBox).applyMatrix4(frame)))continue;
        for(let j=0;j<vertices;j+=3){
          tri.a.fromBufferAttribute(p,idx?idx.getX(j):j).applyMatrix4(frame);
          tri.b.fromBufferAttribute(p,idx?idx.getX(j+1):j+1).applyMatrix4(frame);
          tri.c.fromBufferAttribute(p,idx?idx.getX(j+2):j+2).applyMatrix4(frame);
          if(lane.intersectsTriangle(tri))throw Error(mesh.name+' intersects the punch corridor');
        }
      }
    });
    return {instances,allTriangles};
  });
}

if(bake){
  const directory=await mkdtemp(out+'/probe-faces-');
  const temporary=[];
  try{
    await inspection(async page=>{
      const neutral=await sharp({create:{width:1,height:1,channels:4,background:'#000'}}).png().toBuffer();
      await page.route(/\/environments\/(?:probes\/[^/]+\.png|[^/]+\/(?:probe\.png|thumb\.webp))$/,route=>
        route.fulfill({contentType:'image/png',body:neutral}));
      for(const id of all){
        await openGame(page,'env='+id);
        await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
        for(const [face,yaw,pitch] of [['nz',0,0],['px',-90,0],['pz',180,0],['nx',90,0],['py',0,90],['ny',0,-90]]){
          const {bytes}=await picture(page,{width:256,height:256,yaw,pitch,fov:90,mode:'landscape',time:24});
          const file=directory+'/'+id+'-'+face+'.png';
          temporary.push(file);
          await writeFile(file,Buffer.from(bytes,'base64'));
        }
        console.log('Probe faces',id);
      }
    });
    // Keep the existing RGBM/GGX filter and Aurora's established probe location.
    execFileSync('python',['-c',`from pathlib import Path
path = Path('tools/gen/env/neogym/bake-probes.py').resolve()
source = path.read_text(encoding='utf-8')
source = source.replace("out/(name+'.png')", "(out.parent/name/'probe.png' if name == 'aurora' else out/(name+'.png'))")
exec(compile(source,str(path),'exec'),{'__file__':str(path)})`,directory,...all],{stdio:'inherit'});
  }finally{
    for(const file of temporary)await unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
    await rmdir(directory);
  }
}else{
  await inspection(async page=>{
    for(const id of all){
      await openGame(page,'env='+id);
      const lane=await checkLane(page);
      assert(lane.allTriangles<=70_000,JSON.stringify({id,...lane}));
      console.log('Clearance',id,lane);
      if(preview){
        await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
        await capture(page,id,'preview',{mode:'landscape'});
        if(id==='rooftop'||id==='neogym'){
          for(const [view,yaw,pitch] of angles)await capture(page,id,'preview-'+view,{yaw,pitch,mode:'landscape'});
        }
        continue;
      }
      budgets[id]={calls:0,triangles:0,textureBytes:0,lane,frames:{}};
      await page.locator('#desktop').click();
      await page.waitForFunction(()=>vrgym.menu()?.view==='select');
      await page.waitForTimeout(950);
      await capture(page,id,'lobby');
      for(const [view,yaw,pitch] of angles)await capture(page,id,view,{yaw,pitch,mode:'landscape'});
      await capture(page,id,'thumb',{mode:'landscape',pitch:id==='aurora'?4:0});
    }
    if(preview)return;
    const memory=await page.evaluate(async names=>{
      const game=vrgym;
      game.renderer.setAnimationLoop(null);
      async function draw(id){
        game.selectEnvironment(id);await game.environment().ready;
        game.environment().update(24,0,game.camera);
        game.renderer.render(game.scene,game.camera);
        return {...game.renderer.info.memory};
      }
      const baseline=await draw('classic'),cycles=[];
      for(const id of [...names,...names]){await draw(id);cycles.push({id,memory:await draw('classic')});}
      return {baseline,cycles};
    },all);
    for(const cycle of memory.cycles)assert.deepEqual(cycle.memory,memory.baseline,cycle.id);
    await writeFile(out+'/memory.json',JSON.stringify(memory,null,2)+'\n');

    await openGame(page,'env=rooftop&autoplay=1');
    await page.locator('input[value="boogie-till-dawn"]').check();
    await page.getByLabel('보통',{exact:true}).check();
    await page.locator('#desktop').click();
    await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:70_000});
    for(const [i,time] of [20.483500000000003,30.049568].entries()){
      await page.evaluate(target=>{
        const audio=vrgym.audio(),start=performance.now(),from=vrgym.snapshot().songTime;
        audio.time=()=>Math.min(target,from+(performance.now()-start)/1_000);
      },time);
      await page.waitForFunction(target=>vrgym.snapshot().songTime===target,time,{timeout:65_000});
      for(const id of all){
        const play=await page.evaluate(async id=>{
          vrgym.selectEnvironment(id);
          await vrgym.environment().ready;
          await new Promise(requestAnimationFrame);
          const meshes={};
          vrgym.scene.traverseVisible(o=>{
            if(o.isInstancedMesh&&o.count&&/^(orb-|blade-|duck-bars)/.test(o.name))meshes[o.name]=o.count;
          });
          const {phase,songTime}=vrgym.snapshot();
          return {phase,time:songTime,meshes};
        },id);
        assert.equal(play.phase,'playing');
        assert(play.meshes['orb-face-light']>0&&(i?play.meshes['blade-crossing-preview']:play.meshes['duck-bars'])>0,JSON.stringify(play));
        const view='front-'+(i+1);
        await capture(page,id,view,i?{time,pitch:id==='aurora'?-16:-18,fov:80}:{time});
        budgets[id].frames[view].play=play;
        console.log('Gameplay capture',id,view);
      }
    }
  });
}

async function contactSheet(name,columns,rows,read){
  const w=512,h=288;
  const tiles=[];
  for(let row=0;row<rows;row++){
    for(let col=0;col<columns;col++){
      const input=await sharp(read(row,col)).resize(w,h).png().toBuffer();
      tiles.push({input,left:col*w,top:row*h});
    }
  }
  await sharp({create:{width:w*columns,height:h*rows,channels:3,background:'#18202a'}})
    .composite(tiles).webp({quality:92}).toFile(out+'/'+name+'.webp');
}

if(!bake&&!preview){
  await contactSheet('sheet',ids.length,views.length,(row,col)=>out+'/'+ids[col]+'-'+views[row]+'.webp');
  await contactSheet('compare',4,ids.length/2*views.length,(row,col)=>{
    const id=ids[Math.floor(row/views.length)*2+Math.floor(col/2)];
    const view=views[row%views.length];
    const original=id==='aurora'?'env3a':'env3b';
    return (col%2?out:'tools/shots/'+original)+'/'+id+'-'+view+'.webp';
  });
  await writeFile(out+'/budget.json',JSON.stringify(budgets,null,2)+'\n');
  for(const [id,{calls,triangles,textureBytes}] of Object.entries(budgets))console.log(id,calls,triangles,textureBytes);
}
