/** Export only garment joints, in the coordinate frame used by CoachRig. */
import {readFileSync,writeFileSync} from 'node:fs';
import {Quaternion,Vector3} from 'three';
import {Coach} from '../../src/hiit/coach';
import type {CoachId} from '../../src/hiit/names';

Object.assign(globalThis,{self:globalThis,createImageBitmap:async()=>({width:1,height:1,close(){}})});
const output:Record<string,unknown>={};
for(const name of ['gemhwang','gemhwang-gym','claude','deepseek','grok']){
  const bytes=Uint8Array.from(readFileSync('public/models/hiit/'+name+'.glb'));
  const c=await Coach.parse(name.split('-')[0] as CoachId,bytes.buffer,'',false);
  c.root.updateMatrixWorld(true);
  const hips=c.rig.joint('C_Hips').at,rows:unknown[]=[];
  c.rig.model.traverse(o=>{
    if(!o.parent||!/^(J_Sec_Skirt_|J_Sec_Jacket_|skirt\d)/.test(o.name))return;
    rows.push({name:o.name,parent:o.parent.name,point:o.getWorldPosition(new Vector3()).sub(hips).toArray(),
      q:o.parent.getWorldQuaternion(new Quaternion()).toArray()});
  });
  output[name]=rows;
}
// The front of the grey tunic follows the pelvis, not the side chains.
// Isolate the connected cloth surface from the packed model by topology.
const fronts=[];
for(const dir of ['','song/']){
  const bytes=Uint8Array.from(readFileSync('public/models/hiit/'+dir+'grok.glb'));
  const c=await Coach.parse('grok',bytes.buffer,'',false);
  const m=c.meshes.find(o=>o.name==='still')!,g=m.geometry;
  const pos=g.attributes.position,ix=g.index!.array;
  const parents=Array.from({length:pos.count},(_,i)=>i);
  function find(i:number):number{
    while(i!==parents[i])i=parents[i]=parents[parents[i]];
    return i;
  }
  for(let i=0;i<ix.length;i+=3){
    const p=find(ix[i]);
    parents[find(ix[i+1])]=p;parents[find(ix[i+2])]=p;
  }
  const groups=new Map<number,number[]>();
  for(let i=0;i<pos.count;i++){
    const id=find(i);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(i);
  }
  const hip=c.rig.joint('C_Hips').at0;
  const found=[...groups.values()].filter(list=>{
    if(list.length<350||list.some(i=>g.attributes._skin.getX(i)>.01))return false;
    const y=list.map(i=>pos.getY(i)-hip.y);
    return Math.abs(Math.min(...y)+.076)<.01&&Math.abs(Math.max(...y)-.20)<.015;
  });
  if(found.length!==1)throw Error('Re-select the tunic panel on the new model');
  const ids=found[0],map=new Map(ids.map((i,j)=>[i,j]));
  const triangles=[];
  for(let i=0;i<ix.length;i+=3)if(map.has(ix[i]))triangles.push([map.get(ix[i]),map.get(ix[i+1]),map.get(ix[i+2])]);
  const points=ids.map(i=>new Vector3().fromBufferAttribute(pos,i).sub(hip).toArray());
  fronts.push({count:pos.count,ids,points,triangles});
}
writeFileSync(process.argv[2],JSON.stringify({output,fronts}));
