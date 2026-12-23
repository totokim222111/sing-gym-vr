import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {artFinish,SwordSabers,SwordStrokes} from './index';
import {RIBBON_LIFE,RIBBON_SEGMENTS} from './sabers';

const eye={x:0,y:1.6,z:0},reach=.117+1;
type Ribbon=T.Mesh<T.BufferGeometry,T.ShaderMaterial>;

/** A blade swung in a horizontal arc at peak tip speed `speed` (m/s), sampled at `rate` Hz. */
function rig(){
  const finish=artFinish(),sabers=new SwordSabers(finish),strokes=new SwordStrokes(256),q=new T.Quaternion(),d=new T.Vector3();
  const ribbon=sabers.ribbonMesh as Ribbon;
  const pose=(hand:'L'|'R',t:number,angle:number,grip={x:hand==='L'?-.25:.25,y:1.2,z:-.5})=>{
    d.set(Math.sin(angle)*(hand==='L'?-1:1),.4,-Math.cos(angle)).normalize();q.setFromUnitVectors(new T.Vector3(0,1,0),d);
    sabers.pose(hand,grip,q,t,strokes);
  };
  const frame=(t:number,angles:Partial<Record<'L'|'R',number>>,grip?:{x:number;y:number;z:number})=>{
    strokes.begin(eye);for(const [hand,a] of Object.entries(angles))pose(hand as 'L'|'R',t,a!,grip);strokes.end();
  };
  const dispose=()=>{sabers.dispose();strokes.dispose();finish.material.dispose();};
  return {sabers,ribbon,frame,dispose};
}
/** Index count drawn and the longest edge between consecutive path points that a quad joins. */
function drawn(ribbon:Ribbon){
  const g=ribbon.geometry,index=g.index!.array,p=g.getAttribute('position'),count=g.drawRange.count;
  let longest=0,oldest=0;const a=new T.Vector3(),b=new T.Vector3(),age=g.getAttribute('ribbon');
  for(let i=0;i<count;i+=6){
    a.fromBufferAttribute(p,index[i+1]);b.fromBufferAttribute(p,index[i+4]);
    longest=Math.max(longest,a.distanceTo(b));
    for(let k=0;k<6;k++)oldest=Math.max(oldest,age.getX(index[i+k]));
  }
  return {triangles:count/3,longest,oldest,visible:ribbon.visible};
}

describe('swing ribbon',()=>{
  it('stays dark while the blade is held still or drifts slowly',()=>{
    const {ribbon,frame,dispose}=rig();
    for(let i=0;i<60;i++)frame(i/72,{L:.1,R:.1+.4*i/72});// tip about 0.45 m/s
    expect(drawn(ribbon)).toMatchObject({triangles:0,visible:false});
    dispose();
  });
  it('traces a fast swing of both hands in one draw, smooth and within budget, for 0.3 s',()=>{
    for(const speed of [8,15,25]){
      const {sabers,ribbon,frame,dispose}=rig(),omega=speed/reach;
      for(let i=0;i<30;i++){const t=i/72;frame(t,{L:-1.2+omega*t,R:-1.2+omega*t});}
      const now=drawn(ribbon);
      expect(now.visible,`${speed}`).toBe(true);
      for(const hand of ['L','R'] as const){
        expect(sabers.ribbonTriangles(hand)).toBeGreaterThan(20);
        expect(sabers.ribbonTriangles(hand)).toBeLessThanOrEqual(400);
      }
      expect(now.triangles).toBe(sabers.ribbonTriangles('L')+sabers.ribbonTriangles('R'));
      // Sub-segments keep the tip's path a curve: at 25 m/s a frame turns the blade ~18°, a quad edge stays short.
      expect(now.longest,`${speed}`).toBeLessThan(.09);
      expect(now.oldest).toBeLessThanOrEqual(1+1e-6);
      expect(RIBBON_SEGMENTS*2).toBeLessThanOrEqual(400);
      dispose();
    }
  });
  it('fades out after the swing stops and is gone one lifetime later',()=>{
    const {ribbon,frame,dispose}=rig(),omega=15/reach;
    let angle=-1.2,t=0;
    for(let i=0;i<20;i++){t=i/72;angle=-1.2+omega*t;frame(t,{R:angle});}
    expect(drawn(ribbon).triangles).toBeGreaterThan(0);
    const stop=t;
    for(let i=1;t<stop+RIBBON_LIFE+.03;i++){t=stop+i/72;frame(t,{R:angle});}
    expect(drawn(ribbon)).toMatchObject({triangles:0,visible:false});
    dispose();
  });
  it('cuts the ribbon at a tracking gap or a teleport instead of drawing a streak across the room',()=>{
    for(const jump of ['gap','teleport'] as const){
      const {ribbon,frame,dispose}=rig(),omega=15/reach;let t=0;
      for(let i=0;i<20;i++){t=i/72;frame(t,{R:-1.2+omega*t});}
      t+=jump==='gap'?.2:1/72;
      const far={x:2.5,y:1.2,z:-3};
      for(let i=0;i<6;i++){frame(t,{R:-1.2+omega*(t-.2)},far);t+=1/72;}
      // The old arc may still fade where it was, but no quad joins the two places.
      expect(drawn(ribbon).longest,jump).toBeLessThan(.2);
      dispose();
    }
  });
  it('switches style with a uniform, never a new program',()=>{
    const {sabers,ribbon,dispose}=rig(),version=ribbon.material.version;
    sabers.setStyle('flame');expect(ribbon.material.uniforms.flame.value).toBe(1);
    const looks=()=>(['flame','steel','crystal'] as const).map(key=>ribbon.material.uniforms[key].value);
    sabers.setStyle('steel');expect(looks()).toEqual([0,1,0]);
    sabers.setStyle('crystal');expect(looks()).toEqual([0,0,1]);
    sabers.setStyle('beam');expect(looks()).toEqual([0,0,0]);
    expect(ribbon.material.version).toBe(version);expect(ribbon.material.customProgramCacheKey()).toBe('sword-ribbon');
    // Peak opacity per layer is capped at 0.10, so even four stacked layers cover a target by ≤ 0.35.
    expect(ribbon.material.fragmentShader).toContain('min(.10,');expect(1-(1-.10)**4).toBeLessThanOrEqual(.35);
    dispose();
  });
});
