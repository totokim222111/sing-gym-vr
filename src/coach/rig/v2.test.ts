import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { registeredEyeFrame, neutralPose, validateDefinition, posedArm } from '@rig2d/core';
import { portraitGeometry } from '@rig2d/three';
import { RigAnimator } from './gameRig';
import { coachNames, coachProfile, type RigCoachId } from './selection';

const cast = Object.keys(coachNames) as RigCoachId[];
const root = (id: RigCoachId) => new URL(`../../../public/assets/coach/${id}/rig-v2/`, import.meta.url);
function definition(id: RigCoachId) {
  const json: unknown=JSON.parse(readFileSync(new URL('rig.json',root(id)),'utf8'));
  validateDefinition(json);
  return json;
}
it.each(cast)('%s uses a single registered atlas for the lobby and small WebXR call', async id => {
  const d=definition(id);
  expect(d.faceRig).toBeDefined();
  expect(d.animation).toEqual(coachProfile(id));
  expect(d.size).toEqual([2048,2048]);
  const full=portraitGeometry(d), small=portraitGeometry(d,'compact');
  expect(full.index!.count/3).toBeLessThan(5000);
  expect(small.index!.count/3).toBeLessThan(1800);
  expect(small.index!.count).toBeLessThan(full.index!.count*.55);
  for(const geo of [full,small]){
    expect(Math.max(...geo.index!.array)).toBeLessThan(geo.attributes.position.count);
    expect(geo.attributes.part.array.every(Number.isFinite)).toBe(true);
    geo.dispose();
  }
  const file=readFileSync(new URL(d.atlas,root(id)));
  expect(file.byteLength).toBeLessThan(1500000);
  const {data,info}=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  expect([info.width,info.height]).toEqual(d.size);
  const cells:{x:number;y:number;w:number;h:number}[]=[];
  for(const layer of d.layers){
    const [left,y,w,h]=layer.tile;
    for(let i=0;i<layer.frames;i++){
      const x=left+i*layer.stride;
      expect(cells.some(r=>x<r.x+r.w && x+w>r.x && y<r.y+r.h && y+h>r.y)).toBe(false);
      cells.push({x,y,w,h});
      let covered=0;
      for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++){
        if(data[(row*info.width+col)*4+3]>12)covered++;
      }
      expect(covered,layer.name+' '+i).toBeGreaterThan(w*h*.03);
    }
  }
  const actor=new RigAnimator(id); actor.idle=false;
  for(const [name,age,arm] of [['greet',.5,0],['warn',.35,1],['praise',.76,2],['cheer',.38,3]] as const){
    actor.reset();actor.play(name,0);
    expect(posedArm(d,actor.update(age))?.index).toBe(arm);
  }
});
it('checks the face anchors, expression cells and hair weights before GPU upload',()=>{
  const d=definition('chatjip');
  for(const patch of [{pivot:[12,-1]},{iris:[.125,0,-.15]},{hair:[1,1,Infinity]}]){
    expect(()=>validateDefinition({...d,faceRig:{...d.faceRig,...patch}})).toThrow(/faceRig/);
  }
  const short=d.layers.map(layer=>layer.name==='eyeR'?{...layer,frames:8}:layer);
  expect(()=>validateDefinition({...d,layers:short})).toThrow(/faceRig.eyeR/);
});
it('selects paired brow and lid keys independently of lip motion',()=>{
  const p=neutralPose();
  for(const [i,patch] of [
    {eye:0},{brow:3},{},{happy:1},{eye:1.4},{blush:.3},
    {brow:2},{brow:2,cheek:1},{wink:1},{brow:3,blush:1},
  ].entries()){
    for(const mouth of [0,1,2,3])expect(registeredEyeFrame({...p,...patch,mouth})).toBe(i);
  }
});
it('smooths jaw travel across different refresh rates and forgets the previous voice on a seek',()=>{
  const travel=(hz:number)=>{
    const actor=new RigAnimator('chatjip');
    actor.setMouthOpen(0);actor.update(0);
    actor.setMouthOpen(.92);
    for(let i=1;i<=hz/6;i++)actor.update(i/hz);
    const high=actor.pose.speechLevel!;
    actor.setMouthOpen(0);
    for(let i=1;i<=hz/6;i++)actor.update(1/6+i/hz);
    const low=actor.pose.speechLevel!;
    expect(high).toBeGreaterThan(.9);
    expect(low).toBeGreaterThan(0);expect(low).toBeLessThan(.04);
    expect(actor.update(0).speechLevel).toBe(0);
    actor.reset();expect(actor.pose.speechLevel).toBe(0);
    return low;
  };
  expect(travel(72)).toBeCloseTo(travel(90),7);
});
