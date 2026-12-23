import * as T from 'three';
import {artBatch,noteSeed,SwordNotes} from './notes';
import type {ArtFinish} from './finish';
import {SwordStrokes} from './strokes';
import {withAlternates} from './geometry';
import {CLANG_SECONDS,CUT_SECONDS,NOTE_SCALE,SPLIT_END,handTint,type SwordNote,type XYZ} from './types';

/** The blade meets the bead between two poses, on average half a frame before the one being drawn. */
const CONTACT_LEAD=.007;
/** A target struck the wrong way is batted away and gone after this long. */
export const BAT_SECONDS=.26;
/** Air drag on the pieces (s) and their fall (m/s²). */
const DRAG=.20,GRAVITY=9;
/** A wrong cut is settled between two frames and may carry a time just ahead of the one being drawn: it starts now. */
const CLOCK_SLACK=.020;

const xAxis=new T.Vector3(1,0,0),yAxis=new T.Vector3(0,1,0),zAxis=new T.Vector3(0,0,1);
const amber=new T.Color('#ffbb67'),hot=new T.Color('#fff0d4'),white=new T.Color('#f4fffb'),flash=new T.Color('#ffffff');
const clamp=T.MathUtils.clamp;
/** What flies off a cut shoot: pale fibres, and flakes of its husks. Linear and strong, as a stroke is part white along its middle. */
const fibre=new T.Color('#f3e6b0'),flakes=[new T.Color(.30,.40,0),new T.Color(.52,.17,0),new T.Color(.78,.55,.06)] as const;
const noise=(n:number)=>{const f=Math.sin(n*78.13+1.28)*4375.8;return f-Math.floor(f);};
const eventSlot=()=>({
  note:{position:new T.Vector3(),angle:0,hand:'L',kind:'directional',scale:NOTE_SCALE} as SwordNote & {position:T.Vector3},
  origin:new T.Vector3(),contact:new T.Vector3(),path:new T.Vector3(),normal:new T.Vector3(),rotation:new T.Quaternion(),
  follow:undefined as XYZ|undefined,key:-1,start:-Infinity,cut:true,strength:1,level:1,seed:0,ordinal:0,
  quality:1,drift:new T.Vector3(),live:false
});
export class SwordEffects {
  private slots;private cursor=0;private cutCount=0;
  private t=new T.Vector3();private end=new T.Vector3();private vel=new T.Vector3();private obj=new T.Object3D();
  private towardEye=new T.Vector3();private spin=new T.Quaternion();private axis=new T.Vector3();private glow=new T.Color();
  private from=new T.Vector3();private ink=new T.Color();
  private eye=new T.Vector3(0,1.6,0);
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
    e.follow=undefined;e.key=-1;e.seed=this.cursor*13;e.quality=1;e.live=false;e.drift.set(0,0,0);e.path.set(-Math.sin(note.angle),Math.cos(note.angle),0);return e;
  }
  /**
   * `strength` is the POWER share of the swing and `quality` how good the cut is (0 to 1): a clean cut flashes
   * white and throws its halves, a scrape only parts them. `speed` is the blade's speed at the contact (m/s).
   */
  cut(note:SwordNote,planeNormal:XYZ,bladePath:XYZ,time:number,strength=1,level=1,contact:XYZ=note.position,quality=1,speed=10){
    const e=this.take(note,time,strength,level);e.cut=true;e.ordinal=++this.cutCount;e.contact.copy(contact);
    e.quality=clamp(quality,0,1);
    e.normal.copy(planeNormal).normalize();if(e.normal.lengthSq()<.5)e.normal.set(1,0,0);
    // The halves part across the view, never straight at the face.
    if(Math.abs(e.normal.z)>.6){e.normal.z=.6*Math.sign(e.normal.z);const flat=Math.hypot(e.normal.x,e.normal.y);
      if(flat>1e-4){e.normal.x*=.8/flat;e.normal.y*=.8/flat;}else e.normal.x=.8;}
    // A plane has two normals: take the one on the +X half's side, so no half swaps sides at the contact.
    this.t.copy(e.normal).applyAxisAngle(zAxis,-note.angle);if(this.t.x<0)this.t.negate();
    e.rotation.setFromUnitVectors(xAxis,this.t);
    if(this.t.copy(bladePath).lengthSq()>1e-8)e.path.copy(this.t).normalize();
    this.carry(e,speed);
    return CUT_SECONDS;
  }
  /** The velocity both halves take over from the blade: along the cut, away from the player, off the middle of the view. */
  private carry(e:ReturnType<typeof eventSlot>,speed:number){
    const push=(1.1+.24*clamp(speed,2,15))*(.45+.55*e.quality),d=e.drift;
    d.set(e.path.x*.55,e.path.y,Math.min(0,e.path.z)*.5).multiplyScalar(push);d.z-=.7;
    // Coming targets are seen between a piece and the middle of the view: ease the pieces outward and take
    // nearly all motion toward the middle out.
    const x=e.origin.x-this.eye.x,y=e.origin.y-(this.eye.y-.25),r=Math.hypot(x,y);
    if(r<.05)return;
    const out=.5+Math.max(0,-(d.x*x+d.y*y)/r)*.85;
    d.x+=x/r*out;d.y+=y/r*out;
  }
  /** `push` is the blade's velocity: with it a target that is no longer flying is batted away. */
  clang(note:SwordNote,contact:XYZ,time:number,strength=1,level=1,follow?:XYZ,key=-1,push?:XYZ){
    const e=this.take(note,time,strength,level);e.cut=false;e.follow=follow;e.contact.copy(contact);
    e.key=key;
    e.normal.subVectors(contact,note.position).normalize();if(e.normal.lengthSq()<.5)e.normal.set(0,0,1);
    if(push){
      if(this.t.copy(push).lengthSq()>1e-8)e.path.copy(this.t).normalize();
      this.carry(e,6);e.drift.z-=2.4;return BAT_SECONDS;
    }
    return CLANG_SECONDS;
  }
  followClang(key:number,position:XYZ,time:number){
    for(const e of this.slots)if(e.key===key&&time>=e.start-CLOCK_SLACK&&time-e.start<CLANG_SECONDS){
      e.origin.copy(position);e.live=true;return true;
    }
    return false;
  }
  clearClang(key:number){for(const e of this.slots)if(e.key===key)e.start=-Infinity;}
  private spinTo(v:T.Vector3){return this.axis.copy(v).normalize();}
  reset(){for(const e of this.slots)e.start=-Infinity;this.drops.mesh.count=0;this.drops.mesh.visible=false;}
  update(time:number,eye:XYZ,notes:SwordNotes,strokes:SwordStrokes){
    const drops=this.drops;drops.mesh.count=0;this.eye.copy(eye);
    for(const e of this.slots){
      let age=time-e.start;if(age<0&&age>-CLOCK_SLACK)age=0;
      // A live target rings in place; one that is out of the game leaves with the blow.
      const batted=!e.cut&&!e.live&&e.drift.z<0;
      if(e.cut&&age>=0)age+=CONTACT_LEAD;
      const progress=age/(e.cut?CUT_SECONDS:batted?BAT_SECONDS:CLANG_SECONDS);
      if(progress<0||progress>=1)continue;
      const strength=.48+.52*e.strength,scale=e.note.scale??NOTE_SCALE;
      const travel=DRAG*(1-Math.exp(-age/DRAG)),fall=.5*GRAVITY*age*age;
      e.note.position.copy(e.follow??e.origin);
      if(e.cut||batted)e.note.position.addScaledVector(e.drift,travel).y-=e.cut?fall:.5*fall;
      else e.note.position.addScaledVector(e.normal,-.048*scale*strength*Math.sin(progress*Math.PI*2)*Math.exp(-3*progress));
      if(batted){
        // The whole target tumbles off, dull and shrinking: nothing like the two bright halves of a cut.
        const angle=e.note.angle,size=1-progress*progress;
        e.note.scale=scale*size;e.note.angle=angle+(e.path.x<0?1:-1)*progress*1.5;
        notes.add(e.note,undefined,0,Math.exp(-progress*7)*strength);
        e.note.scale=scale;e.note.angle=angle;
      }else if(!e.cut||progress<SPLIT_END){
        // A scrape opens late; a clean cut is open from the first frame.
        const split=e.cut?progress**(1+.5*(1-e.quality)):0,halo=notes.glow;
        // The bead's own halo would hang between the halves as a haze: the slash brings its own, shorter flash.
        if(e.cut)notes.glow=undefined;
        notes.add(e.note,undefined,split,e.cut?0:Math.exp(-progress*8)*strength,e.cut?e.rotation:undefined);
        notes.glow=halo;
      }
      if(!e.level)continue;
      // Keep the latest four hits at full detail. The number of later cuts
      // only grows, so the fading sparks never reappear in a dense burst.
      const newer=e.cut?this.cutCount-e.ordinal:0;
      const level=Math.min(e.level,newer>=8?.22:newer>=4?.48:1);
      if(e.cut)this.slash(e,age,scale,level,notes,strokes);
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
        this.vel.addScaledVector(e.cut?e.path:e.normal,e.cut?.90:.40);
        if(!e.cut)this.vel.addScaledVector(this.towardEye,1.18);
        const speed=e.cut?bead==='plasma'?1.05:bead==='crystal'?.85:.80:2.5;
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
  /** The instant of the cut: a white slash across the bead along the blade's way, one short flash and sparks thrown ahead. */
  private slash(e:ReturnType<typeof eventSlot>,age:number,scale:number,level:number,notes:SwordNotes,strokes:SwordStrokes){
    const q=e.quality,tint=handTint[e.note.hand],life=.045+.045*q;
    // Drawn on the eye's side of the bead: behind its skin the brightest frame of the hit would be hidden.
    const front=this.from.subVectors(this.eye,e.origin);
    front.setLength(Math.min(.165*scale,.3*front.length())).addScaledVector(e.contact,.35).addScaledVector(e.origin,.65);
    if(age<life){
      const p=age/life,left=1-p*p,reach=scale*(.14+.22*q);
      // The streak runs ahead with the blade and its tail follows, so it is gone from the entry side first.
      this.t.copy(front).addScaledVector(e.path,reach*(.85+.75*Math.sqrt(p)));
      this.end.copy(front).addScaledVector(e.path,-reach*(1-1.25*p));
      strokes.slash(this.t,this.end,scale*(.008+.030*q)*(1-.75*p),tint,(.30+.70*q)*left*level);
      const glow=Math.max(0,1-age/.045),size=scale*(.10+.13*q)*(1+.5*p);
      if(glow>0&&q>.4){
        this.ink.copy(tint).lerp(flash,.45*glow);
        notes.glow?.put(front.x,front.y,front.z,size,size,this.ink,.85*glow*q*level);
      }
    }
    if(this.finish.style.shell==='bamboo'&&e.note.kind==='directional'){this.splinters(e,age,scale,level,strokes);return;}
    const sparks=Math.round((2+8*q)*level);
    for(let j=0;j<sparks;j++){
      const seed=e.seed+j*17,span=.10+.10*noise(seed+3);if(age>=span)continue;
      const a=noise(seed)*Math.PI*2,wide=.20+.50*noise(seed+1),left=1-age/span;
      this.vel.set(Math.cos(a)*wide,Math.sin(a)*wide,-.35*noise(seed+2)).addScaledVector(e.path,.70+.6*noise(seed+4));
      const speed=(2+4*noise(seed+5))*(.45+.55*q);
      this.t.copy(front).addScaledVector(e.path,scale*.16*(noise(seed+7)-.6))
        .addScaledVector(this.vel,speed*.12*(1-Math.exp(-age/.12))+.03).y-=.5*GRAVITY*age*age;
      this.end.copy(this.t).addScaledVector(this.vel,-(.025+.020*speed)*(.3+.7*left));
      this.ink.copy(tint).lerp(hot,.45+.5*left*q);
      strokes.line(this.t,this.end,scale*(.0042+.0036*noise(seed+6))*(.45+.55*left),this.ink,Math.min(1,1.6*left),.12);
    }
  }
  /** Bamboo gives no sparks. Torn fibres whip ahead of the blade and curl, small husk flakes flutter down after them. */
  private splinters(e:ReturnType<typeof eventSlot>,age:number,scale:number,level:number,strokes:SwordStrokes){
    const q=e.quality,front=this.from,dim=1-.45*this.finish.uniforms.nightAmount.value;
    const count=Math.round((3+8*q)*level);
    for(let j=0;j<count;j++){
      const flake=j%2===1,seed=e.seed+j*23,span=flake?.20+.09*noise(seed+3):.12+.09*noise(seed+3);if(age>=span)continue;
      const a=noise(seed)*Math.PI*2,wide=flake?.45+.55*noise(seed+1):.20+.45*noise(seed+1),left=1-age/span;
      this.vel.set(Math.cos(a)*wide,Math.sin(a)*wide,-.30*noise(seed+2)).addScaledVector(e.path,flake?.45+.5*noise(seed+4):.75+.6*noise(seed+4));
      const speed=(flake?1.6+2.2*noise(seed+5):2.2+3.4*noise(seed+5))*(.45+.55*q),drag=flake?.09:.12;
      this.t.copy(front).addScaledVector(e.path,scale*.22*(noise(seed+7)-.35))
        .addScaledVector(this.vel,speed*drag*(1-Math.exp(-age/drag))+.02).y-=.5*GRAVITY*(flake?.6:1)*age*age;
      if(flake){
        // A flake turns over as it falls: its width opens and closes while it spins.
        const spin=age*(13+15*noise(seed+8))+a,length=scale*(.024+.020*noise(seed+9)),open=.25+.75*Math.abs(Math.cos(spin*1.3));
        this.end.set(Math.cos(spin),Math.sin(spin),.3).multiplyScalar(length).add(this.t);
        this.ink.copy(flakes[(j>>1)%flakes.length]).multiplyScalar(dim);
        strokes.line(this.t,this.end,length*.34*open,this.ink,Math.min(1,2.6*left),.45);
      }else{
        // Two joined strokes make a fibre with a curl in it.
        const reach=scale*(.040+.040*noise(seed+6))*(.5+.5*left);
        this.axis.set(-this.vel.y,this.vel.x,0).normalize().multiplyScalar(reach*(noise(seed+10)-.5)*1.1);
        this.vel.normalize();this.ink.copy(fibre).multiplyScalar(dim);
        const thin=scale*(.0022+.0016*noise(seed+11)),light=Math.min(1,1.8*left);
        this.end.copy(this.t).addScaledVector(this.vel,-reach).add(this.axis);strokes.line(this.end,this.t,thin,this.ink,light,.5);
        this.t.copy(this.end).addScaledVector(this.vel,-reach*.9).sub(this.axis);strokes.line(this.end,this.t,thin,this.ink,light*.9,.3);
      }
    }
  }
  dispose(){this.root.removeFromParent();this.drops.mesh.geometry.dispose();this.drops.mesh.dispose();}
}
