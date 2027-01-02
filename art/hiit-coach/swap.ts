/** Check or install an already packed outfit. Run from the project root. */
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,writeFile,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import sharp from 'sharp';
import {Matrix4,Vector3} from 'three';
import {Coach} from '../../src/hiit/coach';
import {coaches,lookOf,outfits,type CoachId} from '../../src/hiit/names';
import {reach,REACH,blockFor,handFor} from '../../src/hiit/choreography';
import {routes} from '../../src/hiit/intensity';
import {Leader} from '../../src/hiit/pace';

const live=resolve('public/models/hiit'),argv=process.argv.slice(2),apply=argv.includes('--apply');
const [folder,requested,...extra]=argv.filter(a=>a!=='--apply'),source=resolve(folder??live);
const names=new Map(coaches.flatMap(({id})=>outfits.map(o=>[lookOf(id,o.id),id] as const)));
if(extra.length||requested&&!names.has(requested)||apply&&(!requested||source===live)){
  throw Error('npm run hiit:models -- <준비 폴더> <의상 ID> [--apply]');
}
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const manifest:Record<string,string>={};
const files=new Map<string,Buffer>();
Object.assign(globalThis,{self:globalThis});
// Decode the actual embedded WebP in Node. No external texture paths or browser required.
Object.assign(globalThis,{createImageBitmap:async(blob:Blob)=>{
  const {info}=await sharp(Buffer.from(await blob.arrayBuffer())).raw().toBuffer({resolveWithObject:true});
  return {width:info.width,height:info.height,close(){}};
}});
async function check(data:Buffer,name:string,id:CoachId,song:boolean){
  const len=data.readUInt32LE(12);
  if(data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(4)!==2||data.readUInt32LE(8)!==data.length)throw Error('GLB 헤더 오류');
  const g=JSON.parse(data.toString('utf8',20,20+len));
  if(!g.images?.length||[...g.images,...g.buffers].some(x=>x.uri))throw Error('텍스처와 버퍼를 GLB 안에 넣어 주세요.');
  if(!g.nodes.some(n=>n.name===name))throw Error(name+' 의상 노드가 없어요.');
  const primitives=g.meshes.flatMap(m=>m.primitives);
  const tris=primitives.reduce((n,p)=>n+g.accessors[p.indices].count/3,0);
  if(primitives.length>2||!Number.isInteger(tris)||tris<1||tris>=(song?33000:46000))throw Error('메시 또는 삼각형 예산 초과 '+tris);
  if(!song&&tris>42000)console.warn(name,'HIIT 권장 42,000개 초과',tris);
  const coach=await Coach.parse(id,Uint8Array.from(data).buffer,'',!song);
  const steel=coach.gloves?.mesh;
  if(!!steel===song||steel&&(steel.count!==2||tris+steel.geometry.index!.count/3*steel.count>=46000))throw Error('글러브 설정 또는 삼각형 예산 초과 '+name);
  if(coach.look!==name||coach.meshes.length!==primitives.length||coach.meshes.some(m=>!m.material.map?.image?.width))throw Error('의상·스킨·텍스처 확인 실패');
  const shapes=id==='deepseek'||id==='qwen'?['blinkL','blinkR','smile','aa']:['blink','joy','fun','aa'];
  if(id==='qwen'){
    for(const axis of ['arm','cloth','joint','hair']){
      if(!g.nodes.some(node=>node.extras?.nedo?.axes===axis&&node.extras.nedo.frames.length>=2))
        throw Error('큐웬 동작 누락 '+name+' '+axis);
    }
  }else{
    shapes.push('ArmPress_L','ArmPress_R','ArmSweep_L','ArmSweep_R');
    if(!g.nodes.some(node=>node.extras?.armFit))throw Error('상체 접촉 보정 누락 '+name);
  }
  for(const s of shapes)if(!coach.meshes.some(m=>m.morphTargetDictionary?.[s]!==undefined))throw Error('표정 누락 '+s);
  const {eye,shoulder,arm}=coach.rig;
  if(!(eye>1&&eye<2.1&&shoulder<eye&&arm>.3&&arm<1))throw Error('미터 단위와 기본 자세를 확인하세요.');
  const pose=coach.goal;
  for(const p of routes){
    const demo=new Leader(p);
    reach(pose,{eye,shoulder,arm},demo.step,p.id,REACH,1,0);coach.hold(pose,1/72);
    coach.root.updateMatrixWorld(true);
    if(steel&&!steel.instanceMatrix.array.every(Number.isFinite))throw Error('글러브 변환 오류 '+p.key);
    for(const m of coach.meshes)if(m.skeleton.bones.some(b=>!b.matrixWorld.elements.every(Number.isFinite)))throw Error('관절 오류 '+p.key);
  }
  // Validate the strike point in model space, before animation smoothing.
  if(coach.gloves){
    const frame=new Matrix4(),knuckles=new Vector3();
    let worst=0;
    for(const p of routes)for(const step of p.steps)for(let hit=0;hit<(step.hand==='B'?2:1);hit++){
      reach(pose,coach.rig,step,p.id,REACH,1,hit);
      coach.rig.apply(pose);
      coach.gloves.update();
      coach.gloves.mesh.getMatrixAt(handFor(step,hit),frame);
      const gap=knuckles.set(0,0,.12).applyMatrix4(frame).distanceTo(blockFor(step,coach.rig));
      if(!(gap<.055))throw Error(name+' 글러브 타점 확인 '+p.key+' '+gap);
      worst=Math.max(worst,gap);
    }
    console.log(name,'글러브 최대 중심 거리 (m)',worst);
  }
  return tris;
}

for(const [name,id] of names){
  if(requested&&requested!==name)continue;
  const counts=[];
  for(const file of [name+'.glb','song/'+name+'.glb',name+'.webp']){
    const data=await readFile(join(source,file));
    if(file.endsWith('.glb'))counts.push(await check(data,name,id,file.startsWith('song/')));
    else{
      const image=sharp(data);
      if((await image.metadata()).format!=='webp')throw Error('WebP 사진이 필요합니다.');
      await image.raw().toBuffer();
    }
    files.set(file,data);manifest[file]=sha(data);
  }
  console.log(name,'HIIT / 곡',counts.join(' / '),'삼각형 · 사진 OK');
}
if(apply){
  const backup=resolve('.local/hiit-backups',new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8));
  await mkdir(join(backup,'song'),{recursive:true});
  const previous=new Map<string,Buffer>();
  for(const file of files.keys()){
    const dst=join(live,file);
    if(!(await lstat(dst)).isFile())throw Error('기존 일반 파일만 교체할 수 있어요. '+file);
    const data=await readFile(dst);previous.set(file,data);
    const copy=join(backup,file);await writeFile(copy,data,{flag:'wx'});
    if(sha(await readFile(copy))!==sha(data))throw Error('백업 검증 실패');
  }
  await writeFile(join(backup,'receipt.json'),JSON.stringify({before:Object.fromEntries([...previous].map(([k,v])=>[k,sha(v)])),incoming:manifest},null,2));
  console.log('원복용 폴더',backup);
  const done:string[]=[];
  async function replace(file:string,data:Buffer){
    const tmp=join(backup,randomUUID()+'.tmp');
    await writeFile(tmp,data,{flag:'wx'});await rename(tmp,join(live,file));
  }
  try{
    for(const [file,data] of files){
      if(sha(await readFile(join(live,file)))!==sha(previous.get(file)!))throw Error('다른 작업이 파일을 바꿨어요. '+file);
      await replace(file,data);done.push(file);
      if(sha(await readFile(join(live,file)))!==manifest[file])throw Error('교체 검증 실패 '+file);
    }
  }catch(e){
    for(const file of done.reverse())await replace(file,previous.get(file)!);
    throw e;
  }
  console.log('교체와 SHA-256 확인 완료');
}else console.log('검사 완료',files.size,'개 · 변경 없음');
