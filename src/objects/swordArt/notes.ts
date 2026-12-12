import * as T from 'three';
import {noteGeometry} from './geometry';
import type {ArtFinish} from './finish';
import {CORE_RADIUS,NOTE_GROWTH,NOTE_SCALE,handTint,type BeadStyle,type SwordNote,type NoteKind,type XYZ} from './types';

export function artBatch(geometry:T.BufferGeometry,finish:ArtFinish,capacity:number){
  const state=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  const rotation=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('state',state);geometry.setAttribute('cutRotation',rotation);
  const mesh=new T.InstancedMesh(geometry,finish.material,capacity);
  mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return {mesh,state,rotation};
}

/** The shared emitter-halo batch (`glows(stage)` in render/glow.ts), or anything with its `put`. */
export interface GlowSink {put(x:number,y:number,z:number,rx:number,ry:number,tint:T.Color,power:number,essential?:boolean):void}

/** A note's seed: the caller's, or a hash of its lattice position and angle (not its flight depth). */
export function noteSeed(note:SwordNote){
  if(note.seed!==undefined)return note.seed-Math.floor(note.seed);
  const f=Math.sin(note.position.x*12.9898+note.position.y*78.233+note.angle*3.7719)*43758.5453;
  return f-Math.floor(f);
}
/**
 * The crystal's sparkle envelope at a time for a seed: the same slots and phases as the shader, so the halo
 * brightens with the star it can see.
 */
export function sparkleAt(seconds:number,seed:number){
  const slotT=seconds*.62+seed*13.7,slot=Math.floor(slotT),phase=slotT-slot,pick=slot*.618034+seed*.5;
  if(pick-Math.floor(pick)<.30)return 0;
  return T.MathUtils.smoothstep(phase,0,.10)*(1-T.MathUtils.smoothstep(phase,.16,.42));
}
/** The halo of each bead around its silhouette: radius in bead radii, and power by day and by night. */
export const beadHalo:Record<BeadStyle,{size:number;day:number;night:number}>={
  gel:{size:1.52,day:.84,night:.92},
  plasma:{size:1.64,day:.90,night:1},
  crystal:{size:1.44,day:.76,night:.88},
};

const kinds:NoteKind[]=['directional','any'];
const axesZ=new T.Vector3(0,0,1);
const identity=new T.Quaternion();
const white=new T.Color(1,1,1);
const approachRadius=1/Math.tan(3.9*Math.PI/180);
const distantRadius=1/Math.tan(1.55*Math.PI/180);
const horizonRadius=1/Math.tan(.80*Math.PI/180);
const details=['near','approach','far','horizon'] as const;

export class SwordNotes {
  readonly root=new T.Group();
  /** Where each bead's halo goes; the game and the studio pass the stage's shared glow batch. */
  glow?:GlowSink;
  private readonly batches;
  private readonly transform=new T.Object3D();
  private readonly eye=new T.Vector3();
  private hasEye=false;
  private seconds=0;
  private readonly halo=new T.Vector3();
  private readonly toEye=new T.Vector3();
  private readonly glowTint=new T.Color();
  constructor(readonly finish:ArtFinish,readonly capacity=96,private readonly distantNotes=false){
    this.batches=Array.from({length:kinds.length*(distantNotes?details.length:1)},(_,index)=>{
      const kind=kinds[index%kinds.length],level=details[Math.floor(index/kinds.length)];
      const b=artBatch(noteGeometry(kind,level),finish,capacity);
      b.mesh.name=kind+(level==='near'?'':'-'+level);this.root.add(b.mesh);return b;
    });
  }
  /** Starts a frame. With the eye, each bead's halo sits just behind it, so only its rim of light shows. */
  begin(seconds:number,eye?:XYZ){
    this.finish.tick(seconds);this.seconds=seconds;
    this.hasEye=!!eye;if(eye)this.eye.copy(eye);
    for(const batch of this.batches)batch.mesh.count=0;
  }
  /** Choose once per frame from the centre eye, so both eyes always see the same mesh.
   * A split or flash is always submitted with all its interior surfaces. */
  add(note:SwordNote,_distance?:number,split=0,flash=0,rotation=identity){
    const scale=(note.scale??NOTE_SCALE)*NOTE_GROWTH;
    let detail=0;
    if(this.distantNotes&&this.hasEye&&!split&&!flash){
      // Larger accessibility targets must still reach the lower detail tiers in a
      // dense five-second stream. The physical size and hit radius never change.
      const distanceSq=this.eye.distanceToSquared(note.position),r=Math.min(.2,CORE_RADIUS*scale);
      if(distanceSq>r*r*approachRadius*approachRadius){
        detail=distanceSq>r*r*horizonRadius*horizonRadius?3:distanceSq>r*r*distantRadius*distantRadius?2:1;
      }
    }else if(this.distantNotes&&this.hasEye&&split>.32&&!flash){
      // The initial cut is full resolution. Keep both sliced faces while the
      // fragments rotate and shrink, reusing the next batch after 102 ms.
      detail=1;
    }
    const b=this.batches[kinds.indexOf(note.kind)+detail*kinds.length],i=b.mesh.count;
    if(i>=this.capacity)return false;
    const o=this.transform;o.position.copy(note.position);o.quaternion.setFromAxisAngle(axesZ,note.angle);
    o.scale.setScalar(scale);o.updateMatrix();
    const seed=noteSeed(note);
    b.mesh.setMatrixAt(i,o.matrix);b.state.setXYZW(i,Number(note.hand==='R'),seed,split,flash);
    b.rotation.setXYZW(i,rotation.x,rotation.y,rotation.z,rotation.w);b.mesh.count++;
    if(this.glow)this.putHalo(note,seed,split,flash);
    return true;
  }
  private putHalo(note:SwordNote,seed:number,split:number,flash:number){
    const bead=this.finish.style.bead,look=beadHalo[bead],u=this.finish.uniforms;
    const night=u.nightAmount.value,radius=CORE_RADIUS*NOTE_GROWTH*(note.scale??NOTE_SCALE);
    let power=look.day+(look.night-look.day)*night,size=look.size;
    if(bead==='plasma'){const f=u.filamentFlicker.value;power*=.86+.14*(f[0]+f[1]+f[2]+f[3])/4;}
    if(bead==='crystal')power*=1+.55*sparkleAt(this.seconds,seed);
    // A cut flares as the bead parts (plasma white-hot), then fades with the pieces.
    const burst=split>0?Math.exp(-split*9):0;
    power*=(1+(bead==='plasma'?1.6:.9)*burst+.45*flash)*(1-T.MathUtils.smoothstep(split,.18,.55));
    size*=1+.45*burst;
    if(power<.01)return;
    const h=this.halo.copy(note.position);
    // A cone covers the bead's upper half: the light leaks from the open side.
    if(note.kind==='directional')h.x+=Math.sin(note.angle)*radius*.40,h.y-=Math.cos(note.angle)*radius*.40;
    if(this.hasEye)h.addScaledVector(this.toEye.subVectors(this.eye,note.position).normalize(),-.12*radius);
    this.glowTint.copy(handTint[note.hand]);
    if(bead==='plasma'&&burst>0)this.glowTint.lerp(white,.55*burst);
    this.glow!.put(h.x,h.y,h.z,radius*size,radius*size,this.glowTint,Math.min(1,power));
  }
  end(){
    for(const b of this.batches){
      b.mesh.visible=b.mesh.count>0;
      if(b.mesh.visible)b.mesh.instanceMatrix.needsUpdate=b.rotation.needsUpdate=b.state.needsUpdate=true;
    }
  }
  dispose(){for(const b of this.batches){b.mesh.geometry.dispose();b.mesh.dispose();}this.root.removeFromParent();}
}
