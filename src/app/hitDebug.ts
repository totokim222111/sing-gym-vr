import { CanvasTexture,Group,Sprite,SpriteMaterial,SRGBColorSpace } from 'three';
import { HitRecorder,reasonLabels,type HitRecord } from '../game/hitRecorder';
import type { GameEvents } from '../game/events';

declare global {interface Window {__hitLog?:HitRecord[]}}
const key='vrgym.hitLog';
export function startHitDebug(stage:Group,events:GameEvents){
  let log:HitRecord[]=[];
  try{
    const saved:unknown=JSON.parse(localStorage.getItem(key)??'[]');
    if(Array.isArray(saved))log=saved.slice(-200);
  }catch{/* Storage can be unavailable in private sessions. */}
  window.__hitLog=log;
  const materials=new Map<string,SpriteMaterial>();
  const labels=Array.from({length:8},()=>{
    const sprite=new Sprite();sprite.visible=false;sprite.scale.set(.235,.046,1);
    sprite.renderOrder=100;stage.add(sprite);return sprite;
  });
  let cursor=0;
  const timers=new Int32Array(labels.length);
  const recorder=new HitRecorder(log,entry=>{
    const text=(entry.kind==='miss'?'통과: ':'튕김: ')+reasonLabels[entry.reason];
    let material=materials.get(text);
    if(!material){
      const canvas=document.createElement('canvas');canvas.width=384;canvas.height=76;
      const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='rgba(16,20,30,.88)';ctx.fillRect(0,0,384,76);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 42px sans-serif';
      ctx.fillStyle='#fff';ctx.fillText(text,192,40,366);
      const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;
      material=new SpriteMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});materials.set(text,material);
    }
    const slot=cursor++%labels.length,label=labels[slot];
    label.material=material;label.position.set(entry.x+.20,entry.y+.10,entry.z);
    label.visible=true;clearTimeout(timers[slot]);timers[slot]=window.setTimeout(()=>{label.visible=false;},500);
    try{localStorage.setItem(key,JSON.stringify(log));}catch{/* Keep the in-memory receipt. */}
    console.debug(text,entry);
  });
  events.on('hit',e=>{if(e.noteKind==='punch'||e.noteKind==='slash')recorder.finishNote(e.index);});
  return recorder;
}
