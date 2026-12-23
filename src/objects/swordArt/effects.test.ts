import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {artFinish,SwordEffects,SwordNotes,SwordStrokes,type SwordNote} from './index';
import {BAT_SECONDS} from './effects';
import {CORE_RADIUS,SPHERE_RADIUS} from './types';

const eye=new T.Vector3(0,1.6,0),DOWN=new T.Vector3(0,-1,0),UP=new T.Vector3(0,1,0);
/** The bottom inner lane of the play field. */
const low=():SwordNote=>({position:new T.Vector3(.25,.78,-.95),angle:Math.PI,hand:'R',kind:'directional',scale:1.25,seed:.3});
function stage(){
  const finish=artFinish(),notes=new SwordNotes(finish,16),fx=new SwordEffects(finish,6),strokes=new SwordStrokes();
  const matrix=new T.Matrix4(),turn=new T.Quaternion();
  const draw=(time:number,live?:(time:number)=>void)=>{
    notes.begin(time,eye);strokes.begin(eye);live?.(time);fx.update(time,eye,notes,strokes);notes.end();strokes.end();
    const mesh=notes.root.children.find(m=>(m as T.InstancedMesh).count>0) as T.InstancedMesh|undefined;
    if(!mesh)return undefined;
    mesh.getMatrixAt(0,matrix);const at=new T.Vector3(),size=new T.Vector3();matrix.decompose(at,turn,size);
    const state=mesh.geometry.getAttribute('state'),cut=mesh.geometry.getAttribute('cutRotation');
    return {at,size:size.x,split:state.getZ(0),strokes:strokes.mesh.geometry.drawRange.count/6,cut:[cut.getX(0),cut.getY(0),cut.getZ(0),cut.getW(0)]};
  };
  const primed=()=>{draw(0);};primed();
  return {fx,notes,strokes,draw};
}
const cutAt=(quality:number,speed:number,path=DOWN,normal=new T.Vector3(1,0,0),note=low())=>{
  const s=stage();s.fx.cut(note,normal,path,1,.4,1,note.position,quality,speed);return s;
};

describe('sword cut effects',()=>{
  it('parts the bead and flashes in the very frame of the contact',()=>{
    const first=cutAt(1,12).draw(1)!;
    expect(first.split).toBeGreaterThan(.015);expect(first.split).toBeLessThan(.05);
    expect(first.strokes).toBeGreaterThan(5);
  });
  it('throws fibres and husk flakes from a bamboo cone, and only there, but still sparks on a clang',()=>{
    const strokesOf=(shell:'steel'|'bamboo',clang=false)=>{
      const finish=artFinish({shell}),notes=new SwordNotes(finish,16),fx=new SwordEffects(finish,6),strokes=new SwordStrokes(),note=low();
      if(clang)fx.clang(note,note.position,1,.6,1);else fx.cut(note,new T.Vector3(1,0,0),DOWN,1,.4,1,note.position,1,12);
      notes.begin(1.05,eye);strokes.begin(eye);fx.update(1.05,eye,notes,strokes);notes.end();strokes.end();
      const n=strokes.mesh.geometry.drawRange.count/6,g=strokes.mesh.geometry;
      const data=Object.keys(g.attributes).map(k=>Array.from(g.attributes[k].array).slice(0,n*4*g.attributes[k].itemSize).map(v=>+v.toFixed(5)));
      notes.dispose();fx.dispose();strokes.dispose();finish.material.dispose();return {n,data};
    };
    const steel=strokesOf('steel'),bamboo=strokesOf('bamboo');
    expect(bamboo.n).toBeGreaterThan(8);expect(bamboo.n).toBeLessThan(40);
    expect(bamboo.data).not.toEqual(steel.data);
    expect(strokesOf('bamboo',true)).toEqual(strokesOf('steel',true));
  });
  it('carries the halves of a down cut below the lane before the next hand arrives',()=>{
    const s=cutAt(.88,12),from=low().position,at110=s.draw(1.110)!;
    expect(from.y-at110.at.y).toBeGreaterThan(.25);
    expect(at110.at.z).toBeLessThan(from.z);
    expect(s.draw(1.25)).toBeUndefined();
  });
  it('does not throw the halves of an up cut through the middle of the view',()=>{
    const s=cutAt(1,14,UP,new T.Vector3(1,0,0),{...low(),angle:0}),from=low().position;
    for(const t of [.05,.11,.17]){
      const piece=s.draw(1+t)!;
      expect(piece.at.y-from.y).toBeLessThan(.10);
      expect(piece.at.x).toBeGreaterThanOrEqual(from.x);
    }
    // Above the eyes the same stroke leaves upward, clear of everything that is coming.
    const top={...low(),angle:0,position:new T.Vector3(.75,1.74,-.95)};
    expect(cutAt(1,14,UP,new T.Vector3(1,0,0),top).draw(1.11)!.at.y).toBeGreaterThan(1.95);
  });
  it('shows a scrape as a dull, slow parting and a clean cut as a bright burst',()=>{
    const clean=cutAt(1,14),scrape=cutAt(.2,4),y=low().position.y;
    const a=clean.draw(1.014)!,b=scrape.draw(1.014)!;
    expect(a.split).toBeGreaterThan(1.8*b.split);
    expect(a.strokes).toBeGreaterThan(2*b.strokes);
    expect(y-clean.draw(1.097)!.at.y).toBeGreaterThan(1.8*(y-scrape.draw(1.097)!.at.y));
  });
  it('keeps each half on its own side whichever way the plane was measured',()=>{
    const n=new T.Vector3(.92,.35,.18).normalize();
    const a=cutAt(1,12,DOWN,n).draw(1)!.cut,b=cutAt(1,12,DOWN,n.clone().negate()).draw(1)!.cut;
    a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],5));
    // A blade held upright gives a plane facing the player: the halves still part across the view.
    const [x,yy,z,w]=cutAt(1,12,DOWN,new T.Vector3(.05,0,1)).draw(1)!.cut;
    const side=new T.Vector3(1,0,0).applyQuaternion(new T.Quaternion(x,yy,z,w));
    expect(Math.abs(side.z)).toBeLessThan(.61);
  });
  it('draws a wrong cut in its first frame even when its time lies just ahead, then bats the target away',()=>{
    const s=stage(),note=low(),push=new T.Vector3(0,6,0);
    expect(s.fx.clang(note,note.position,1.012,.6,1,undefined,4,push)).toBe(BAT_SECONDS);
    const first=s.draw(1)!;
    expect(first.at.distanceTo(note.position as T.Vector3)).toBeLessThan(1e-6);
    const later=s.draw(1.012+.15)!;
    expect(later.at.z).toBeLessThan(note.position.z-.25);
    expect(later.size).toBeLessThan(.75*first.size);
    expect(later.split).toBe(0);
    expect(s.draw(1.012+BAT_SECONDS)).toBeUndefined();
  });
  it('leaves a target that can still be cut in its flight after a clang',()=>{
    const s=stage(),note=low(),at=(note.position as T.Vector3).clone();
    s.fx.clang(note,note.position,1,.6,1,undefined,4,new T.Vector3(0,6,0));
    for(const t of [0,.05,.12]){
      at.z=-.95+t*9;
      const live=s.draw(1+t,time=>expect(s.fx.followClang(4,at,time)).toBe(true))!;
      expect(live.at.distanceTo(at)).toBeLessThan(.06);
      expect(live.size).toBeCloseTo(1.25*SPHERE_RADIUS/CORE_RADIUS,6);
    }
    // Once the ringing ends the game draws the target again; nothing of the clang may stay behind.
    s.draw(1.195,time=>expect(s.fx.followClang(4,at,time)).toBe(false));
    expect(s.notes.root.children.some(m=>(m as T.InstancedMesh).count>0)).toBe(false);
  });
  it('adds no draw and stays inside the strokes buffer in the densest burst',()=>{
    const s=stage();
    for(let i=0;i<12;i++)s.fx.cut(low(),new T.Vector3(1,0,0),DOWN,1,1,1,low().position,1,20);
    s.draw(1.01);
    expect(s.fx.root.children).toHaveLength(1);
    expect(s.strokes.mesh.geometry.drawRange.count).toBeLessThanOrEqual(768*6);
  });
});
