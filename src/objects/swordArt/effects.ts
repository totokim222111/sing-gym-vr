import * as T from 'three';
import {artBatch,noteSeed,SwordNotes} from './notes';
import type {ArtFinish} from './finish';
import {SwordStrokes} from './strokes';
import {withAlternates} from './geometry';
import {CLANG_SECONDS,CUT_SECONDS,NOTE_SCALE,SPLIT_END,handTint,type SwordNote,type XYZ} from './types';

const xAxis=new T.Vector3(1,0,0),yAxis=new T.Vector3(0,1,0),zAxis=new T.Vector3(0,0,1);
const amber=new T.Color('#ffbb67'),hot=new T.Color('#fff0d4'),white=new T.Color('#f4fffb');
const clamp=T.MathUtils.clamp;
const noise=(n:number)=>{const f=Math.sin(n*78.13+1.28)*4375.8;return f-Math.floor(f);};
const eventSlot=()=>({
  note:{position:new T.Vector3(),angle:0,hand:'L',kind:'directional',scale:NOTE_SCALE} as SwordNote & {position:T.Vector3},
  origin:new T.Vector3(),contact:new T.Vector3(),path:new T.Vector3(),normal:new T.Vector3(),rotation:new T.Quaternion(),
  follow:undefined as XYZ|undefined,key:-1,start:-Infinity,cut:true,strength:1,level:1,seed:0,ordinal:0
});
export class SwordEffects {
  private slots;private cursor=0;private cutCount=0;
  private t=new T.Vector3();private end=new T.Vector3();private vel=new T.Vector3();private obj=new T.Object3D();
  private towardEye=new T.Vector3();private spin=new T.Quaternion();private axis=new T.Vector3();private glow=new T.Color();
  private from=new T.Vector3();
  private drops;
  readonly root=new T.Group();
  constructor(private readonly finish:ArtFinish,capacity=12){
    this.slots=Array.from({length:capacity},eventSlot);
    const g=withAlternates(new T.SphereGeometry(1,7,4)),n=g.attributes.position.count;
    for(const attr of ['role','partSide'])g.setAttribute(attr,new T.Float32BufferAttribute(new Float32Array(n),1));
    this.drops=artBatch(g,finish,capacity*7);this.root.add(this.drops.mesh);
  }
  private take(note:SwordNote,start:number,strength:number,level:number){
    const e=this.slots[this.cursor++%this.slots.length];
    e.note.position.copy(note.position);e.note.hand=note.hand;
    e.note.kind=note.kind;e.note.angle=note.angle;e.note.scale=note.scale??NOTE_SCALE;e.note.seed=noteSeed(note);
    e.origin.copy(note.position);e.start=start;e.strength=clamp(strength,0,1);e.level=clamp(level,0,1);
    e.follow=undefined;e.key=-1;e.seed=this.cursor*13;e.path.set(-Math.sin(note.angle),Math.cos(note.angle),0);return e;
  }
  cut(note:SwordNote,planeNormal:XYZ,bladePath:XYZ,time:number,strength=1,level=1,contact:XYZ=note.position){
    const e=this.take(note,time,strength,level);e.cut=true;e.ordinal=++this.cutCount;e.contact.copy(contact);
    e.normal.copy(planeNormal).normalize();if(e.normal.lengthSq()<.5)e.normal.set(1,0,0);
    this.t.copy(e.normal).applyAxisAngle(zAxis,-note.angle);e.rotation.setFromUnitVectors(xAxis,this.t);
    if(this.t.copy(bladePath).lengthSq()>1e-8)e.path.copy(this.t).normalize();
    return CUT_SECONDS;
  }
  clang(note:SwordNote,contact:XYZ,time:number,strength=1,level=1,follow?:XYZ,key=-1){
    const e=this.take(note,time,strength,level);e.cut=false;e.follow=follow;e.contact.copy(contact);
    e.key=key;
    e.normal.subVectors(contact,note.position).normalize();if(e.normal.lengthSq()<.5)e.normal.set(0,0,1);
    return CLANG_SECONDS;
  }
  followClang(key:number,position:XYZ,time:number){
    for(const e of this.slots)if(e.key===key&&time>=e.start&&time-e.start<CLANG_SECONDS){
      e.origin.copy(position);return true;
    }
    return false;
  }
  clearClang(key:number){for(const e of this.slots)if(e.key===key)e.start=-Infinity;}
  private spinTo(v:T.Vector3){return this.axis.copy(v).normalize();}
  reset(){for(const e of this.slots)e.start=-Infinity;this.drops.mesh.count=0;this.drops.mesh.visible=false;}
  update(time:number,eye:XYZ,notes:SwordNotes,strokes:SwordStrokes){
    const drops=this.drops;drops.mesh.count=0;
    for(const e of this.slots){
      const age=time-e.start,progress=age/(e.cut?CUT_SECONDS:CLANG_SECONDS);
      if(progress<0||progress>=1)continue;
      const strength=.48+.52*e.strength,scale=e.note.scale??NOTE_SCALE;
      e.note.position.copy(e.follow??e.origin);
      if(!e.cut)e.note.position.addScaledVector(e.normal,-.048*scale*strength*Math.sin(progress*Math.PI*2)*Math.exp(-3*progress));
      if(!e.cut||progress<SPLIT_END){
        notes.add(e.note,undefined,e.cut?progress:0,e.cut?0:Math.exp(-progress*8)*strength,e.cut?e.rotation:undefined);
      }
      if(!e.level)continue;
      // Keep the latest four hits at full detail. The number of later cuts
      // only grows, so the fading sparks never reappear in a dense burst.
      const newer=e.cut?this.cutCount-e.ordinal:0;
      const level=Math.min(e.level,newer>=8?.22:newer>=4?.48:1);
      if(e.cut && progress<.58){
        const travel=(.13+.31*progress)*scale*strength;
        this.t.copy(e.contact).addScaledVector(e.path,-travel);
        this.end.copy(e.contact).addScaledVector(e.path,travel*1.46);
        strokes.line(this.t,this.end,.011*scale*(1-progress),handTint[e.note.hand],(1-progress/.58)*level);
      }
      if(!e.cut)this.towardEye.subVectors(eye,e.contact).normalize();
      const bead=this.finish.style.bead,tint=handTint[e.note.hand];
      // Per bead: jelly droplets fall, plasma sparks flash outward, crystal shards tumble.
      if(e.cut&&bead==='plasma'&&progress<.42){
        // The filaments snap: six jagged bolts whip out of the core and crackle (new kinks every ~10 ms),
        // white-hot turning to the hand colour as they thin.
        const life=1-progress/.42,crackle=Math.floor(progress*30);
        this.glow.copy(white).lerp(tint,Math.min(1,progress*3.2));
        for(let j=0;j<6;j++){
          const seed=e.seed+j*7,a=noise(seed+9)*Math.PI*2,lift=noise(seed+10)*1.2-.6;
          this.vel.set(Math.cos(a),Math.sin(a),lift).normalize();this.axis.set(-this.vel.y,this.vel.x,.35).normalize();
          const reach=scale*(.12+.50*Math.sqrt(progress/.42));
          this.from.copy(e.origin).addScaledVector(this.vel,reach*.12);
          for(let k=1;k<=3;k++){
            const f=k/3,jag=k<3?(noise(seed+20+k*3+crackle)-.5)*reach*.30:0;
            this.end.copy(e.origin).addScaledVector(this.vel,reach*(.12+.88*f)).addScaledVector(this.axis,jag);
            strokes.line(this.from,this.end,scale*.016*life*(1.3-.6*f),this.glow,Math.min(1,1.25*life)*level*(1-.2*f),.6);
            this.from.copy(this.end);
          }
        }
      }
      const particles=Math.ceil((e.cut?bead==='plasma'?7:bead==='crystal'?5:6:12)*level*strength);
      for(let j=0;j<particles;j++){
        const seed=e.seed+j*11,a=noise(seed)*Math.PI*2;
        this.vel.set(Math.cos(a),Math.sin(a),noise(seed+1)*.9-.2);
        this.vel.addScaledVector(e.cut?e.path:e.normal,e.cut?.24:.40);
        if(!e.cut)this.vel.addScaledVector(this.towardEye,1.18);
        const speed=e.cut?bead==='plasma'?1.05:bead==='crystal'?.62:.54:2.5;
        this.vel.normalize().multiplyScalar(scale*strength*speed*(.65+noise(seed+2)*1.8));
        const fall=e.cut&&bead==='plasma'?.25:bead==='crystal'?2.2:1.5;
        this.t.copy(e.contact).addScaledVector(this.vel,age).y-=age*age*fall;
        if(e.cut){
          const i=drops.mesh.count++;
          if(bead==='crystal'){
            // A faceted shard: irregular proportions, tumbling about its own axis.
            const size=scale*(.010+noise(seed+3)*.012)*(1-.45*progress);
            this.obj.position.copy(this.t);this.obj.scale.set(size*(.7+noise(seed+5)*.6),size*(1.5+noise(seed+6)),size*(.45+noise(seed+7)*.3));
            this.axis.set(noise(seed+8)-.5,noise(seed+9)-.5,noise(seed+10)-.5).normalize();
            this.obj.quaternion.setFromAxisAngle(this.axis,age*(9+noise(seed+11)*14)+noise(seed+12)*6);
          }else if(bead==='plasma'){
            const size=scale*(.0026+noise(seed+3)*.003)*Math.max(0,1-progress*1.7);
            this.obj.position.copy(this.t);this.obj.scale.set(size,size*4.2,size);this.obj.quaternion.setFromUnitVectors(yAxis,this.spinTo(this.vel));
          }else{
            const size=scale*(.004+noise(seed+3)*.008)*(1-progress);
            this.obj.position.copy(this.t);this.obj.scale.set(size,size*1.52,size);this.obj.quaternion.setFromUnitVectors(xAxis,this.vel.normalize());
          }
          this.obj.updateMatrix();
          drops.mesh.setMatrixAt(i,this.obj.matrix);drops.state.setXYZW(i,Number(e.note.hand==='R'),0,0,0);
        }else{
          this.end.copy(this.t).addScaledVector(this.vel,-(.018+.012*noise(seed+4))*(1-progress));
          strokes.line(this.t,this.end,scale*(.0028+.004*noise(seed+5))*(1-progress),j%3?amber:hot,1-progress);
        }
      }
    }
    drops.mesh.visible=drops.mesh.count>0;if(drops.mesh.visible)drops.mesh.instanceMatrix.needsUpdate=drops.state.needsUpdate=true;
  }
  dispose(){this.root.removeFromParent();this.drops.mesh.geometry.dispose();this.drops.mesh.dispose();}
}
