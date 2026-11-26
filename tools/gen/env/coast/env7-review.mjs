import './env7-port.mjs';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,unlink,rmdir,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';
import {inspection,openGame,picture} from '../env1-browser.mjs';

const ids=['coast','isles','lake','dreamwood','threemoons','aurora'];
const daylight=ids.slice(0,3);
const target=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7);
const active=target?target.split(','):ids;
assert(active.every(id=>ids.includes(id)),'Unknown ENV-7 capture environment');
const out='tools/shots/env7';
const angleViews=[['left60',60,0],['right60',-60,0],['back',180,0],['up30',0,30]];
const faces=[['nz',0,0],['px',-90,0],['pz',180,0],['nx',90,0],['py',0,90],['ny',0,-90]];
const views=['front-1','front-2',...angleViews.map(([name])=>name),'lobby'];
const titles=['노을 해안','하늘섬','산정 호수','몽환의 숲','세 개의 달','오로라 빙원'];
const viewTitles={'front-1':'정면 1','front-2':'정면 2',left60:'좌 60°',right60:'우 60°',back:'뒤',up30:'위 30°',lobby:'로비'};
const budget={};
await mkdir(out,{recursive:true});

async function checkClearance(page){
  return page.evaluate(async()=>{
    const {Box3,Matrix4,Triangle,Vector3}=await import('/node_modules/three/build/three.module.js');
    const lane=new Box3(new Vector3(-2.4,.25,-25),new Vector3(2.4,2.5,1));
    const box=new Box3(),matrix=new Matrix4(),triangle=new Triangle();
    const root=vrgym.environment().root;
    root.updateMatrixWorld(true);
    let instances=0,allTriangles=0;
    root.traverse(object=>{
      if(!object.isMesh&&!object.isPoints)return;
      const geometry=object.geometry,position=geometry.attributes.position,index=geometry.index;
      const count=object.isInstancedMesh?object.count:1,vertices=index?.count??position.count;
      if(object.isMesh)allTriangles+=vertices/3*count;
      if(geometry.attributes.birdPhase){
        if(object.material.uniforms.altitude.value-6<2.5)throw Error('Bird flight envelope');
        return;
      }
      // The shader places these sprites outside the lane, including their sway.
      if(object.name==='gold-spores'){
        for(let i=0;i<position.count;i++)if(Math.abs(position.getX(i))-.22<=2.4)throw Error('Spore flight envelope');
        return;
      }
      // Leaves are at least 3.73m high. Basins, wisps and landscape billboards
      // are either far away or tested with their authored quad below.
      if(object.name==='overlapping-leaf-sprays')return;
      geometry.computeBoundingBox();
      for(let i=0;i<count;i++){
        instances++;
        if(object.isInstancedMesh){object.getMatrixAt(i,matrix);matrix.premultiply(object.matrixWorld);}
        else matrix.copy(object.matrixWorld);
        box.copy(geometry.boundingBox).applyMatrix4(matrix);
        if(geometry.attributes.tuftTile)box.expandByScalar(.09);
        if(object.name==='woven-wind-standards')box.expandByVector(new Vector3(0,.05,.27));
        if(!lane.intersectsBox(box))continue;
        for(let j=0;j<vertices;j+=3){
          triangle.a.fromBufferAttribute(position,index?index.getX(j):j).applyMatrix4(matrix);
          triangle.b.fromBufferAttribute(position,index?index.getX(j+1):j+1).applyMatrix4(matrix);
          triangle.c.fromBufferAttribute(position,index?index.getX(j+2):j+2).applyMatrix4(matrix);
          if(lane.intersectsTriangle(triangle))throw Error('Play corridor intersects '+object.name);
        }
      }
    });
    return {instances,allTriangles};
  });
}

async function bakeDaylight(page,id){
  await openGame(page,'env='+id);
  await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
  const w=id==='isles'?224:384,h=w*4;
  const bytes=await page.evaluate(async({w,h})=>{
    const {Matrix4,Vector3}=await import('/node_modules/three/build/three.module.js');
    const env=vrgym.environment(),sun=env.settings.lighting.direction;
    const canvas=document.createElement('canvas');canvas.width=w*3;canvas.height=h*3;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='black';
    const pose=new Matrix4(),p=new Vector3();env.root.updateMatrixWorld(true);
    env.root.traverse(o=>{
      if(!o.isMesh||(!o.material.uniforms?.surfaceAtlas&&o.name!=='woven-wind-standards'))return;
      const g=o.geometry,pos=g.attributes.position,idx=g.index;
      for(let n=0;n<(o.isInstancedMesh?o.count:1);n++){
        if(o.isInstancedMesh){o.getMatrixAt(n,pose);pose.premultiply(o.matrixWorld);}
        else pose.copy(o.matrixWorld);
        const projected=Array.from({length:pos.count},(_,i)=>{
          p.fromBufferAttribute(pos,i).applyMatrix4(pose);
          const y=Math.max(.004,p.y);
          return [(p.x-(y-.004)*sun[0]/sun[1]+8)/16*canvas.width,
            (22-p.z+(y-.004)*sun[2]/sun[1])/100*canvas.height,p.y];
        });
        ctx.beginPath();
        for(let j=0;j<(idx?.count??pos.count);j+=3){
          let a=projected[idx?idx.getX(j):j],b=projected[idx?idx.getX(j+1):j+1],c=projected[idx?idx.getX(j+2):j+2];
          if(Math.max(a[2],b[2],c[2])<.02)continue;
          if((b[0]-a[0])*(c[1]-a[1])<(b[1]-a[1])*(c[0]-a[0]))[b,c]=[c,b];
          ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();
        }
        ctx.fill();
      }
    });
    return canvas.toDataURL('image/png').split(',')[1];
  },{w,h});
  await sharp(Buffer.from(bytes,'base64')).blur(id==='coast'?2.2:1.25).resize(w,h).webp({lossless:true})
    .toFile('public/environments/'+id+'/day-shadows.webp');
}

async function bakeProbes(){
  const dir=await mkdtemp(out+'/probe-faces-'),temp=[];
  try{
    await inspection(async page=>{
      const neutral=await sharp({create:{width:1,height:1,channels:4,background:'#000'}}).png().toBuffer();
      await page.route(/\/environments\/(?:probes\/[^/]+\.png|[^/]+\/probe\.png)$/,route=>
        route.fulfill({contentType:'image/png',body:neutral}));
      for(const id of active){
        await openGame(page,'env='+id);
        await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
        for(const [face,yaw,pitch] of faces){
          const frame=await picture(page,{width:256,height:256,fov:90,mode:'landscape',yaw,pitch});
          const target=dir+'/'+id+'-'+face+'.png';
          temp.push(target);await writeFile(target,Buffer.from(frame.bytes,'base64'));
        }
        console.log('Probe faces',id);
      }
    });
    execFileSync('python',['-c',`
from pathlib import Path
path = Path('tools/gen/env/neogym/bake-probes.py').resolve()
code = path.read_text(encoding='utf-8')
code = code.replace("out/(name+'.png')", "(out.parent/name/'probe.png' if name in {'dreamwood','threemoons','aurora'} else out/(name+'.png'))")
exec(compile(code,str(path),'exec'),{'__file__':str(path)})
`,dir,...active],{stdio:'inherit'});
  }finally{
    for(const file of temp)await unlink(file);
    await rmdir(dir);
  }
}

async function save(page,id,label,options){
  const frame=await picture(page,options),stats=frame.stats;
  assert(stats.calls<=40&&stats.triangles<=70000&&stats.textureBytes<=32000000&&stats.additiveSurfaces<=3,
    JSON.stringify({id,label,...stats}));
  const image=sharp(Buffer.from(frame.bytes,'base64'));
  if(label==='thumb')await image.resize(512,288).webp({quality:93}).toFile('public/environments/'+id+'/thumb.webp');
  else await image.webp({quality:94}).toFile(out+'/'+id+'-'+label+'.webp');
  const row=budget[id];
  if(!row)return;
  for(const key of ['calls','triangles','textureBytes'])row[key]=Math.max(row[key],stats[key]);
  row.frames[label]={...stats,totalCalls:frame.calls,totalTriangles:frame.triangles};
  console.log(id,label,stats.calls,stats.triangles,Math.ceil(stats.textureBytes));
}

async function sheet(name,columns,rows,read,caption){
  const w=480,h=270,strip=caption?28:0,tiles=[];
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const input=await sharp(read(row,col)).resize(w,h).png().toBuffer();
    const left=col*w,top=row*(h+strip);
    tiles.push({input,left,top});
    if(caption){
      const text=caption(row,col);
      const label=Buffer.from(`<svg width="${w}" height="${strip}"><text x="12" y="19" font-size="14" fill="#e9eef2" font-family="Malgun Gothic, sans-serif">${text}</text></svg>`);
      tiles.push({input:label,left,top:top+h});
    }
  }
  await sharp({create:{width:w*columns,height:(h+strip)*rows,channels:3,background:'#18202a'}})
    .composite(tiles).webp({quality:94}).toFile(out+'/'+name+'.webp');
}

if(process.argv.includes('--shadows')){
  await inspection(async page=>{for(const id of daylight.filter(id=>active.includes(id))){await bakeDaylight(page,id);console.log('Baked shadows',id);}});
}else if(process.argv.includes('--probes')){
  await bakeProbes();
}else if(process.argv.includes('--draft')){
  await inspection(async page=>{
    for(const id of active){
      await openGame(page,'env='+id);
      await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
      await save(page,id,'draft',{mode:'landscape',pitch:-7});
      for(const [view,yaw,pitch] of angleViews)await save(page,id,'draft-'+view,{mode:'landscape',yaw,pitch});
    }
  });
  await sheet('draft',5,active.length,(row,col)=>out+'/'+active[row]+'-draft'+(col?'-'+angleViews[col-1][0]:'')+'.webp');
}else{
  if(target)Object.assign(budget,JSON.parse(await readFile(out+'/budget.json','utf8')));
  await inspection(async page=>{
    for(const id of active){
      await openGame(page,'env='+id);
      const lane=await checkClearance(page);
      assert(lane.allTriangles<=70000,JSON.stringify({id,...lane}));
      budget[id]={calls:0,triangles:0,textureBytes:0,lane,frames:{}};
      await page.locator('#desktop').click();
      await page.waitForFunction(()=>vrgym.menu()?.view==='select');
      await page.waitForTimeout(700);
      await save(page,id,'lobby',{time:8});
      for(const [label,yaw,pitch] of angleViews)await save(page,id,label,{mode:'landscape',yaw,pitch});
      await save(page,id,'thumb',{mode:'landscape',pitch:id==='threemoons'?33:id==='aurora'?4:-4});
    }
    const memory=await page.evaluate(async ids=>{
      const game=vrgym;
      game.renderer.setAnimationLoop(null);
      async function draw(id){
        game.selectEnvironment(id);await game.environment().ready;
        game.environment().update(24,0,game.camera);
        game.renderer.render(game.scene,game.camera);
        return {...game.renderer.info.memory};
      }
      const baseline=await draw('classic'),cycles=[];
      for(const id of ids){await draw(id);cycles.push({id,memory:await draw('classic')});}
      return {baseline,cycles};
    },ids);
    for(const cycle of memory.cycles)assert.deepEqual(cycle.memory,memory.baseline,cycle.id);
    await writeFile(out+'/memory.json',JSON.stringify(memory,null,2)+'\n');

    await openGame(page,'env=coast&autoplay=1');
    await page.locator('input[value="boogie-till-dawn"]').check();
    await page.getByLabel('보통',{exact:true}).check();
    await page.locator('#desktop').click();
    await page.waitForFunction(()=>vrgym.snapshot().phase==='playing',null,{timeout:75000});
    const actionTimes=await page.evaluate(()=>{
      const notes=vrgym.engine().chart.notes;
      const duck=notes.find(note=>note.k==='squat'&&note.t>16);
      const step=notes.find(note=>note.k==='step'&&note.t>duck.t+duck.len);
      return [duck.t+.83814*duck.len,step.t-.35];
    });
    for(const [i,time] of actionTimes.entries()){
      await page.evaluate(t=>{
        const audio=vrgym.audio(),from=vrgym.snapshot().songTime,start=performance.now();
        audio.time=()=>Math.min(t,from+(performance.now()-start)/1000);
      },time);
      await page.waitForFunction(t=>vrgym.snapshot().songTime===t,time,{timeout:65000});
      for(const id of active){
        const play=await page.evaluate(async id=>{
          vrgym.selectEnvironment(id);await vrgym.environment().ready;await new Promise(requestAnimationFrame);
          const meshes={};
          vrgym.scene.traverseVisible(o=>{
            if(o.isInstancedMesh&&o.count&&/^(orb-|blade-|duck-bars)/.test(o.name))meshes[o.name]=o.count;
          });
          const {phase,songTime}=vrgym.snapshot();
          return {phase,songTime,meshes};
        },id);
        assert.equal(play.phase,'playing');
        assert(play.meshes['orb-face-light']>0&&(i?play.meshes['blade-crossing-preview']:play.meshes['duck-bars'])>0,JSON.stringify(play));
        const label='front-'+(i+1);
        await save(page,id,label,i?{time,pitch:id==='aurora'?-16:-18,fov:80}:{time});
        budget[id].frames[label].play=play;
      }
    }
  });
  await writeFile(out+'/budget.json',JSON.stringify(budget,null,2)+'\n');
  await sheet('sheet',ids.length,views.length,(row,col)=>out+'/'+ids[col]+'-'+views[row]+'.webp',
    (row,col)=>titles[col]+'  ·  '+viewTitles[views[row]]);
  const previous=['env5','env5','env5','env6a','env6a','env6b'];
  const compared=[['front-1','front-2'],['front-1','left60'],['front-1','back'],['left60','up30'],['left60','right60'],['front-2','right60']];
  await sheet('compare',4,ids.length,(row,col)=>{
    const dir=col%2?out:'tools/shots/'+previous[row];
    return dir+'/'+ids[row]+'-'+compared[row][Math.floor(col/2)]+'.webp';
  },(row,col)=>titles[row]+'  ·  '+viewTitles[compared[row][Math.floor(col/2)]]+'  ·  '+(col%2?'수정 후':'수정 전'));
}
