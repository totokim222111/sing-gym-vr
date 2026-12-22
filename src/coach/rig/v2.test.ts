import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { registeredEyeFrame, shownEyeFrame, neutralPose, validateDefinition, posedArm } from '@rig2d/core';
import { portraitGeometry } from '@rig2d/three';
import { RigAnimator } from './gameRig';
import { voiceLevel, voiceWindow } from '../voice/audio';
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

/** Five syllables a second on a 210 Hz voice, then half a second of silence. */
function speakSyllables(hz:number){
  const rate=48000,talk=2,sound=new Float32Array(rate*2.5);
  for(let i=0;i<rate*talk;i++){
    const t=i/rate,pulse=Math.exp(-((t*210)%1)*5)*Math.sin(2*Math.PI*1450*t);
    sound[i]=1.1*pulse*Math.sin(Math.PI*((t*5)%1))**2;
  }
  const actor=new RigAnimator('claude'),window=new Float32Array(voiceWindow),lips:number[]=[];
  actor.speak('가나다라마바사아자차',0,talk);
  for(let k=0;k<hz*2.5;k++){
    const end=Math.floor(k/hz*rate);
    for(let i=0;i<voiceWindow;i++)window[i]=sound[end-voiceWindow+i]??0;
    actor.setMouthOpen(voiceLevel(window));
    lips.push(actor.update(k/hz).mouth);
  }
  return lips;
}
it.each([72,90])('moves the lips with the syllables instead of the pitch at %i Hz',hz=>{
  const lips=speakSyllables(hz),speech=lips.slice(0,2*hz);
  const changes=speech.filter((m,i)=>i&&m!==speech[i-1]).length/2;
  expect(changes).toBeGreaterThan(6);
  expect(changes).toBeLessThan(22);
  expect(Math.max(...speech)).toBe(3);
  expect(lips.slice(Math.ceil(2.12*hz)).every(m=>m===0)).toBe(true);
  let held=1;
  for(let i=1;i<speech.length;i++){
    if(speech[i]===speech[i-1]){held++;continue;}
    if(i>held)expect(held/hz).toBeGreaterThan(.035);
    held=1;
  }
});
it.each(cast)('%s changes the painted hand only below the frame and the painted eyes only behind the lids',id=>{
  const d=definition(id);
  for(const [first,second] of [['cheer','warn'],['greet','praise'],['praise','signatureB'],['signatureA','cheer'],['finish','greet']])for(const at of [.3,.6,.9]){
    const actor=new RigAnimator(id);
    actor.idle=false;actor.update(0);actor.play(first,0,1);
    let hand=posedArm(d,actor.pose)!,eyes=shownEyeFrame(actor.pose),wink=0,switched=false;
    for(let i=1;i<72*3;i++){
      if(!switched&&i/72>=at){actor.play(second,i/72,2);switched=true;}
      const pose=actor.update(i/72),next=posedArm(d,pose)!,shown=shownEyeFrame(pose);
      // Grok's beckoning fingers alternate inside one gesture.
      if(next.index!==hand.index&&!(next.index>3&&hand.index>3))expect(Math.min(next.lift,hand.lift),`${first} ${second} ${at}`).toBeLessThan(.12);
      if(shown!==eyes&&!wink&&shown!==4&&!([2,5].includes(shown)&&[2,5].includes(eyes)))
        expect([shown,eyes].some(n=>n===0||n===3),`${eyes} to ${shown}`).toBe(true);
      hand={...next};eyes=shown;wink=pose.wink;
    }
  }
});
it('looks at the player most of the time, with the head following an occasional glance',()=>{
  const actor=new RigAnimator('claude');
  let away=0,glances=0,before=false;
  for(let i=0;i<72*60;i++){
    const aside=Math.abs(actor.update(i/72).gazeX)>.45;
    if(aside)away++;
    if(aside&&!before)glances++;
    before=aside;
  }
  expect(glances).toBeGreaterThan(5);
  expect(away/(72*60)).toBeLessThan(.3);
});
it('lets free hair swing past its rest and settle at any refresh rate',()=>{
  const swing=(hz:number)=>{
    const actor=new RigAnimator('chatjip');
    actor.idle=false;actor.update(0);actor.controls.locks=.6;
    for(let i=1;i<=hz;i++)actor.update(i/hz);
    actor.controls.locks=0;
    const out:number[]=[];
    for(let i=hz+1;i<=hz*3;i++)out.push(actor.update(i/hz).locks);
    expect(Math.min(...out)).toBeLessThan(-.12);
    expect(Math.abs(out.at(-1)!)).toBeLessThan(.02);
    return out[hz/2-1];
  };
  expect(swing(72)).toBeCloseTo(swing(90),6);
});
