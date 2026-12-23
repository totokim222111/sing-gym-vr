import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {bladeGeometry,bladeProfile,bladeShape,type BladePart} from './geometry';
import {solidGeometry,solidParts,steelSection,type SolidPart} from './solidBlades';
import {artFinish,SwordSabers,SwordStrokes} from './index';
import {BLADE_RADIUS,bladeChoices,bladeLabels,DEFAULT_BLADE_STYLE,readBladeStyle,type BladeStyle} from '../swords/blades';

type Part=BladePart|SolidPart;
const parts:Record<BladeStyle,[Part,Part]>={beam:['beam','halo'],flame:['flameCore','flame'],steel:['steel','steelGlow'],crystal:['crystal','crystalGlow']};
const geometryOf=(part:Part)=>solidParts.includes(part as SolidPart)?solidGeometry(part as SolidPart):bladeGeometry(part as BladePart);
const triangles=(part:Part)=>{const g=geometryOf(part),n=(g.index?.count??g.attributes.position.count)/3;g.dispose();return n;};
const meshes=(sabers:SwordSabers)=>sabers.warmMeshes as readonly T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>[];
const eye={x:0,y:1.6,z:0};

function swing(sabers:SwordSabers,strokes:SwordStrokes,frames:number,rate:number,start=0){
  const q=new T.Quaternion(),grip=new T.Vector3(.2,1.2,-.5),e=new T.Euler();let most=0;
  for(let i=0;i<frames;i++){
    const t=start+i/72;q.setFromEuler(e.set(-.3,0,Math.sin(t*rate)*.85));
    strokes.begin(eye);sabers.pose('R',grip,q,t,strokes);strokes.end();most=Math.max(most,strokes.mesh.geometry.drawRange.count/6);
  }
  return most;
}

describe('blade styles',()=>{
  it('exports the four styles with Korean labels, the default and the judged radius',()=>{
    expect([...bladeChoices]).toEqual(['beam','flame','steel','crystal']);
    expect(bladeLabels).toEqual({beam:'빛줄기',flame:'불꽃 플라스마',steel:'은빛 장검',crystal:'수정검'});
    expect(DEFAULT_BLADE_STYLE).toBe('beam');
    for(const id of bladeChoices)expect(readBladeStyle(id)).toBe(id);
    for(const junk of [undefined,null,'',0,'Flame','plasma',{}])expect(readBladeStyle(junk)).toBe('beam');
    expect(BLADE_RADIUS).toBe(.04125);
  });
  it('makes the blade 2.5 times as thick, the halo in proportion, within 800 triangles per blade',()=>{
    const radius=(part:BladePart)=>Math.max(...bladeProfile(part).map(([r])=>r));
    expect(radius('beam')).toBeCloseTo(BLADE_RADIUS,9);
    expect(BLADE_RADIUS/.0165).toBeCloseTo(2.5,9);
    expect(Math.abs(radius('halo')/BLADE_RADIUS/(.032/.0165)-1)).toBeLessThan(.01);
    // The flame's plasma reaches past the body; its shell covers the tongues as the halo covers the glow.
    expect(radius('flame')).toBeGreaterThan(radius('halo'));expect(radius('flame')).toBeLessThan(2.3*BLADE_RADIUS);
    for(const style of bladeChoices){
      const total=parts[style].reduce((n,part)=>n+triangles(part),0);
      expect(total,style).toBeLessThanOrEqual(800);
    }
    // The root leaves the emitter inside the three prongs (their inner edge is 22 mm out) and blooms to full width.
    expect(bladeShape.rootRadius).toBeLessThan(.0215);
    expect(bladeProfile('beam').find(([,y])=>y===bladeShape.bodyStart)![0]).toBeCloseTo(BLADE_RADIUS,9);
  });
  it('keeps the solid blades on the judged capsule: 8 cm wide, over 3 cm thick, ending exactly at the tip',()=>{
    for(const part of ['steel','crystal'] as const){
      const g=solidGeometry(part),p=g.getAttribute('position'),kind=g.getAttribute('part'),normal=g.getAttribute('normal');
      let wide=0,thick=0,top=-Infinity,root=0;const n=new T.Vector3();
      for(let i=0;i<p.count;i++){
        n.fromBufferAttribute(normal,i);expect(n.length()).toBeCloseTo(1,3);
        if(kind.getX(i)<2)continue;// the guard and the neck belong to the hilt
        wide=Math.max(wide,Math.abs(p.getX(i)));thick=Math.max(thick,Math.abs(p.getZ(i)));top=Math.max(top,p.getY(i));
        if(p.getY(i)<.01)root=Math.max(root,Math.hypot(p.getX(i),p.getZ(i)));
      }
      expect(wide,part).toBeGreaterThan(.039);expect(wide,part).toBeLessThanOrEqual(BLADE_RADIUS+1e-6);
      expect(2*thick,part).toBeGreaterThan(.03);expect(top,part).toBeCloseTo(1,6);
      expect(root,part).toBeLessThan(.0215);// inside the emitter's prongs
      // Every face looks away from the axis, so one pixel is drawn once.
      const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
      for(let i=0;i<p.count;i+=3)if(kind.getX(i)===2){
        a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);
        n.subVectors(b,a).cross(c.clone().sub(a)).normalize();
        const mid=a.add(b).add(c).multiplyScalar(1/3);
        if(mid.y>.06)expect(n.x*mid.x+n.z*mid.z,part).toBeGreaterThan(0);
      }
      g.dispose();
    }
    // The body stays wide until the point, at the shortest and the longest blade.
    for(const length of [.68,.8,1,1.2]){
      expect(2*steelSection(length-.2,length).width).toBeGreaterThan(.075);expect(steelSection(length,length).width).toBe(0);
    }
  });
  it('lets notes remain visible through every style without a depth mask or extra draw',()=>{
    const finish=artFinish(),sabers=new SwordSabers(finish);
    for(const mesh of meshes(sabers).slice(0,-1)){
      expect(mesh.material.transparent).toBe(true);
      expect(mesh.material.depthWrite).toBe(false);
      expect(mesh.material.depthTest).toBe(true);
      expect(mesh.count).toBe(2);
    }
    sabers.dispose();finish.material.dispose();
  });
  it('builds every style at construction, each part its own program, and switches without building anything',()=>{
    const finish=artFinish(),sabers=new SwordSabers(finish),strokes=new SwordStrokes(64);
    const all=meshes(sabers),list=all.slice(0,-1);
    // Two parts per style and the swing ribbon, all in the root from construction.
    expect(all).toHaveLength(9);expect(all[8]).toBe(sabers.ribbonMesh);
    for(const mesh of all)expect(mesh.parent).toBe(sabers.root);
    expect(sabers.root.children[1]).toBe(list[0]);
    const keys=new Set(all.map(m=>m.material.customProgramCacheKey()));expect(keys.size).toBe(9);
    const sources=new Set(all.map(m=>m.material.fragmentShader+JSON.stringify(m.material.defines)));expect(sources.size).toBe(9);
    // Textures stay small: the one flame noise tile.
    for(const mesh of all)for(const u of Object.values(mesh.material.uniforms))if(u.value instanceof T.Texture){
      const image=u.value.image as {width:number;height:number};expect(Math.max(image.width,image.height)).toBeLessThanOrEqual(256);
    }
    const children=[...sabers.root.children],materials=all.map(m=>m.material),versions=materials.map(m=>m.version);
    swing(sabers,strokes,4,0);
    // Always exactly two draws: the chosen style's body and its light.
    const shown=()=>list.flatMap((m,i)=>m.visible?[i]:[]);
    expect(shown()).toEqual([0,1]);
    bladeChoices.forEach((style,i)=>{sabers.setStyle(style);expect(shown(),style).toEqual([2*i,2*i+1]);});
    sabers.setStyle('beam');expect(shown()).toEqual([0,1]);
    sabers.setStyle('steel');sabers.hide('R');sabers.hide('L');expect(shown()).toEqual([]);
    swing(sabers,strokes,2,0,1);expect(shown()).toEqual([4,5]);
    expect(sabers.root.children).toEqual(children);
    expect(all.map(m=>m.material)).toEqual(materials);expect(materials.map(m=>m.version)).toEqual(versions);
    // Both hands share one draw per part.
    for(const mesh of list)expect(mesh.count).toBe(2);
    sabers.dispose();strokes.dispose();finish.material.dispose();
  });
  it('keeps the flame alive at rest, speeds its flow with a swing and sheds wisps or splinters only from the flame and the crystal',()=>{
    const flow=(style:BladeStyle,rate:number)=>{
      const finish=artFinish(),sabers=new SwordSabers(finish),strokes=new SwordStrokes(256);sabers.setStyle(style);
      const uniforms=meshes(sabers)[3].material.uniforms as {flow:{value:T.Vector4[]};swing:{value:T.Vector3[]}};
      const most=swing(sabers,strokes,47,rate);
      const before=uniforms.flow.value[1].clone(),speed=uniforms.swing.value[1].length();
      swing(sabers,strokes,1,rate,47/72);
      const step=uniforms.flow.value[1].clone().sub(before);
      for(const k of ['x','y','z','w'] as const)if(step[k]<0)step[k]+=1;
      sabers.dispose();strokes.dispose();finish.material.dispose();
      return {most,speed,step:step.x};
    };
    const rest=flow('flame',0),fast=flow('flame',9.7),beam=flow('beam',9.7),steel=flow('steel',9.7),gem=flow('crystal',9.7);
    expect(rest.speed).toBeLessThan(.01);expect(rest.step).toBeGreaterThan(.01);expect(rest.most).toBe(0);
    expect(fast.speed).toBeGreaterThan(3);expect(fast.step).toBeGreaterThan(rest.step*1.8);
    // The swing trail is the ribbon now: strokes carry only wisps, splinters and crossing sparks.
    expect(beam.most).toBe(0);expect(steel.most).toBe(0);expect(gem.most).toBeGreaterThan(0);expect(flow('crystal',0).most).toBe(0);expect(fast.most).toBeGreaterThan(0);
  });
  it('sparks where the thicker blades touch, clear of both blade bodies',()=>{
    const finish=artFinish(),sabers=new SwordSabers(finish),strokes=new SwordStrokes(64),q=new T.Quaternion();
    const frame=(gap:number,touch:boolean)=>{
      strokes.begin(eye);
      sabers.pose('L',{x:-.3,y:1.1,z:-.6},q.setFromEuler(new T.Euler(0,0,-.8)),2,strokes);
      sabers.pose('R',{x:.3,y:1.1,z:-.6-gap},q.setFromEuler(new T.Euler(0,0,.8)),2,strokes);
      if(touch)sabers.crossing(2,strokes);strokes.end();return strokes.mesh.visible?strokes.mesh.geometry.drawRange.count:0;
    };
    const cross=(gap:number)=>(frame(gap,true)-frame(gap,false))/6;
    expect(cross(.07)).toBe(6);expect(cross(.09)).toBe(0);
    sabers.dispose();strokes.dispose();finish.material.dispose();
  });
});
