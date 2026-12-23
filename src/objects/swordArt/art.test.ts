import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {coneProfiles,crystalPoint,gemFacets,hiltGeometry,nearestFacet,noteGeometry,packRole,shortenCone,surface} from './geometry';
import {beadHalo,noteSeed,sparkleAt,type GlowSink} from './notes';
import {artFinish,SwordEffects,SwordNotes,SwordSabers,SwordStrokes} from './index';
import {beadStyles,CONE_PROTRUSION,CORE_RADIUS,NOTE_GROWTH,NOTE_SCALE,shellStyles,SPHERE_RADIUS,type NoteKind,type SwordNote} from './types';
import {ORB_SCALES,PAD_RADIUS,orbRadius} from '../../game/punchLayout';
import {slashRadius} from '../../game/swordLayout';
import {beadChoices,beadLabels,DEFAULT_BEAD,DEFAULT_SHELL,readBeadStyle,readShellChoice,readShellStyle,savedSwordStyles,shellChoices,shellLabels} from '../swords/shells';

// Section 4 of the brief: today's 12-target scene drew 57,944 triangles and the limit is 65,000. The new
// art may add at most (65,000 − 57,944) / 12 triangles to each target, even with all twelve near.
const TODAY_NEAR_DIRECTIONAL=868,TODAY_TWELVE=57_944,LIMIT_TWELVE=65_000;
const NEAR_DIRECTIONAL_LIMIT=TODAY_NEAR_DIRECTIONAL+Math.floor((LIMIT_TWELVE-TODAY_TWELVE)/12);
const kinds:NoteKind[]=['directional','any'];

describe('sword target styles',()=>{
  it('exports three beads and four cones with Korean labels and defaults from one place',()=>{
    expect([...beadStyles]).toEqual(['gel','plasma','crystal']);
    expect([...shellStyles]).toEqual(['steel','rune','lacquer','bamboo']);
    expect(beadChoices).toBe(beadStyles);
    expect(beadLabels).toEqual({gel:'젤리',plasma:'플라스마',crystal:'크리스털'});
    expect([...shellChoices]).toEqual(['random','steel','rune','lacquer','bamboo']);
    expect(shellLabels).toEqual({random:'무작위',steel:'강철',rune:'룬석',lacquer:'나전 칠기',bamboo:'죽순'});
    expect(DEFAULT_BEAD).toBe('gel');expect(DEFAULT_SHELL).toBe('steel');
  });
  it('loads a stored stone cone as rune and anything unknown as the default',()=>{
    expect(readShellStyle('stone')).toBe('rune');expect(readShellChoice('stone')).toBe('rune');
    for(const id of shellStyles){expect(readShellStyle(id)).toBe(id);expect(readShellChoice(id)).toBe(id);}
    expect(readShellChoice('random')).toBe('random');
    for(const junk of [undefined,null,'',3,'gel','Steel',{}])expect(readShellStyle(junk)).toBe('steel');
    for(const id of beadStyles)expect(readBeadStyle(id)).toBe(id);
    for(const junk of [undefined,'stone','steel','JELLY',7])expect(readBeadStyle(junk)).toBe('gel');
    const storage=(profile:unknown)=>({getItem:()=>JSON.stringify(profile)});
    expect(savedSwordStyles(storage({swordBead:'crystal',swordShell:'stone'}))).toEqual({bead:'crystal',shell:'rune'});
    expect(savedSwordStyles(storage({swordShell:'random'}))).toEqual({bead:'gel',shell:'steel'});
    expect(savedSwordStyles({getItem:()=>'{broken'})).toEqual({bead:'gel',shell:'steel'});
  });
});

describe('dual-sword art contracts',()=>{
  it('retains the opening, alternate materials and the same apex across gameplay detail levels',()=>{
    for(const kind of kinds){
      const near=noteGeometry(kind);
      for(const detail of ['approach','far','horizon'] as const){
        const g=noteGeometry(kind,detail);
        expect(new Set(g.attributes.partSide.array)).toEqual(new Set([-1,1]));
        expect(g.attributes.position.count/3).toBeLessThanOrEqual(detail==='approach'?570:detail==='far'?400:190);
        for(const name of ['position','posB','posC','posD'] as const){
          const bounds=(geometry:T.BufferGeometry)=>new T.Box3().setFromBufferAttribute(geometry.getAttribute(name) as T.BufferAttribute);
          const full=bounds(near),reduced=bounds(g);
          // A bare, faceted crystal has no apex. Its upper facet moves by less
          // than half a pixel at this LOD on the 900 px, 72 degree review camera.
          if(kind==='any'&&name==='posC'){
            const radiusPx=Math.tan((detail==='approach'?3.9:detail==='far'?1.55:.80)*Math.PI/180)*450/Math.tan(Math.PI/5);
            expect(Math.abs(reduced.max.y-full.max.y)*radiusPx/CORE_RADIUS).toBeLessThan(.5);
          }else expect(reduced.max.y).toBeCloseTo(full.max.y,5);
          expect(reduced.min.y).toBeCloseTo(full.min.y,5);
        }
        g.dispose();
      }
      near.dispose();
    }
  });
  it('selects stereo detail from the apparent size, always showing the full flash or split',()=>{
    const f=artFinish(),notes=new SwordNotes(f,12,true);
    const batch=(name:string)=>(notes.root.getObjectByName(name) as T.InstancedMesh).count;
    const note=(z:number,scale=1):SwordNote=>({position:new T.Vector3(0,1,z),scale,hand:'R',kind:'directional',angle:.4});
    notes.begin(1,{x:0,y:1,z:0});
    notes.add(note(-2));notes.add(note(-9));notes.add(note(-20));
    notes.add(note(-6,1.7));notes.add(note(-20),20,.02);notes.add(note(-20),20,0,.2);notes.end();
    expect([batch('directional'),batch('directional-approach'),batch('directional-far'),batch('directional-horizon')]).toEqual([3,1,1,1]);
    notes.begin(1.1);notes.add(note(-20));notes.end();
    expect([batch('directional'),batch('directional-approach'),batch('directional-far'),batch('directional-horizon')]).toEqual([1,0,0,0]);
    notes.dispose();f.material.dispose();
  });
  it('keeps cut faces for retiring pieces, with room for every new plasma hit in a full burst',()=>{
    for(const capacity of [2,12]){
      const f=artFinish({bead:'plasma',shell:'steel'}),notes=new SwordNotes(f,32,true);
      const fx=new SwordEffects(f,capacity),strokes=new SwordStrokes(4096);
      const eye=new T.Vector3(),normal=new T.Vector3(1,0,0),path=new T.Vector3(0,-1,0);
      const n:SwordNote={position:new T.Vector3(0,1,-.9),hand:'L',kind:'directional',angle:0};
      for(let i=0;i<capacity;i++)fx.cut(n,normal,path,1,1,1);
      const draw=(t:number)=>{
        notes.begin(t,eye);strokes.begin(eye);fx.update(t,eye,notes,strokes);notes.end();strokes.end();
      };
      draw(1.025);
      const batch=(name:string)=>notes.root.getObjectByName(name) as T.InstancedMesh;
      const drops=fx.root.children[0] as T.InstancedMesh;
      expect(batch('directional').count).toBe(capacity);
      expect(drops.count).toBe(capacity===2?14:4*(7+4+2));
      expect(drops.count).toBeLessThanOrEqual(drops.instanceMatrix.count);
      draw(1.13);
      const tail=batch('directional-approach');
      expect(tail.count).toBe(capacity);
      expect(batch('directional').count).toBe(0);
      expect(Array.from(tail.geometry.attributes.role.array)).toContain(packRole(surface.cut));
      notes.dispose();fx.dispose();strokes.dispose();f.material.dispose();
    }
  });
  it('keeps split surfaces, the alternate shapes and the per-target triangle budget',()=>{
    expect(NEAR_DIRECTIONAL_LIMIT).toBe(1456);
    for(const kind of kinds){
      const g=noteGeometry(kind),p=g.attributes.position;
      expect(new Set(g.attributes.partSide.array)).toEqual(new Set([-1,1]));
      for(const name of ['posB','posC','nrmB','nrmC','posD','nrmD','leafD'])expect(g.getAttribute(name).count,name).toBe(p.count);
      expect(p.count/3).toBe({directional:1376,any:752}[kind]);
      expect(p.count/3).toBeLessThanOrEqual(NEAR_DIRECTIONAL_LIMIT);
      g.dispose();
    }
    const hilt=hiltGeometry();expect(hilt.attributes.position.count/3).toBe(772);hilt.dispose();
  });
  it('keeps the judged cone: every finish ends at the same tip and stays outside the sphere',()=>{
    expect(CONE_PROTRUSION).toBe(.45);
    const g=noteGeometry('directional'),tip={position:0,posB:0,posC:0,posD:0};
    const box=new T.Box3();
    for(const name of ['position','posB','posC','posD'] as const){
      box.setFromBufferAttribute(g.getAttribute(name) as T.BufferAttribute);tip[name]=box.max.y;
    }
    // Cone tip beyond the sphere, in sphere radii: 1.5408 before the shortening, now CONE_PROTRUSION of that.
    for(const y of Object.values(tip))expect(Math.abs((y-CORE_RADIUS)/CORE_RADIUS/1.5408/CONE_PROTRUSION-1)).toBeLessThan(.02);
    for(const [name,{rows}] of Object.entries(coneProfiles)){
      const short=shortenCone(rows,CORE_RADIUS);
      expect(Math.max(...short.map(([y])=>y)),name).toBeCloseTo(Math.max(...shortenCone(coneProfiles.steel.rows,CORE_RADIUS).map(([y])=>y)),9);
      // Sample the outer skin (rows 1–18) all round, tilt included: the bead never pokes through.
      let nearest=Infinity;
      for(let j=2;j<19;j++)for(let t=0;t<=1;t+=.05)for(let a=0;a<=Math.PI;a+=Math.PI/36){
        const y=short[j-1][0]+(short[j][0]-short[j-1][0])*t,r=short[j-1][1]+(short[j][1]-short[j-1][1])*t;
        const z=r*Math.cos(a),x=r*Math.sin(a);nearest=Math.min(nearest,Math.hypot(x,y-.12*z,z));
      }
      expect(nearest/CORE_RADIUS,name).toBeGreaterThan(1.015);
    }
    g.dispose();
  });
  it('lays the bamboo husks inside the shared cone budget, clear of the sphere and closed round it',()=>{
    for(const detail of ['near','approach','far','horizon'] as const){
      const g=noteGeometry('directional',detail),pos=g.getAttribute('posD'),leaf=g.getAttribute('leafD'),steel=g.getAttribute('position'),role=g.getAttribute('role');
      const [a,b,c,p]=Array.from({length:4},()=>new T.Vector3()),tri=new T.Triangle(a,b,c),reach=new T.Box3().setFromBufferAttribute(steel as T.BufferAttribute);
      let nearest=Infinity,husks=0;
      for(let i=0;i<pos.count;i+=3){
        const what=pos.getW(i);
        for(let k=0;k<3;k++){
          expect([pos.getX(i+k),pos.getY(i+k),pos.getZ(i+k),leaf.getX(i+k)].every(Number.isFinite)).toBe(true);
          expect(pos.getW(i+k)).toBe(what);
        }
        if(role.getX(i)%16<1.5||what===surface.gasket)continue; // the bead itself; the hollow, the section and the light in the slit
        a.fromBufferAttribute(pos,i);b.fromBufferAttribute(pos,i+1);c.fromBufferAttribute(pos,i+2);
        tri.closestPointToPoint(new T.Vector3(),p);nearest=Math.min(nearest,p.length());if(what===surface.jacket)husks++;
        // Husks may stand off a little, but the target keeps the outline of the other cones.
        for(const v of [a,b,c]){expect(Math.abs(v.x)).toBeLessThan(reach.max.x+.006);expect(v.y).toBeLessThan(reach.max.y+1e-4);}
      }
      // Distant facets sag between their corners, on this cone less than on the turned ones.
      expect(nearest/CORE_RADIUS,detail).toBeGreaterThan(detail==='near'?1.015:.97);
      expect(husks,detail).toBeGreaterThan(detail==='horizon'?20:60);
      g.dispose();
    }
  });
  it('gives only the bamboo programs the extra attributes and keeps every program within sixteen',()=>{
    for(const shell of shellStyles)for(const bead of beadStyles){
      const f=artFinish({bead,shell}),{BEAD,SHELL}=f.material.defines as {BEAD:number;SHELL:number};
      const open:boolean[]=[],taken:boolean[]=[];let count=2; // three.js itself declares position and normal, used by every program
      for(const line of f.material.vertexShader.split(/\r?\n/)){
        const m=line.match(/^\s*#(if|elif|else|endif)\s*(.*)$/);
        const holds=(test:string)=>Boolean(Function('BEAD','SHELL','return '+test)(BEAD,SHELL));
        if(m?.[1]==='if'){const on=holds(m[2]);open.push(on);taken.push(on);}
        else if(m?.[1]==='elif'){const on=!taken.at(-1)!&&holds(m[2]);open[open.length-1]=on;taken[taken.length-1]||=on;}
        else if(m?.[1]==='else')open[open.length-1]=!taken.at(-1)!;
        else if(m?.[1]==='endif'){open.pop();taken.pop();}
        else if(open.every(Boolean)&&/^\s*attribute\s/.test(line)){
          for(const part of line.split(';').filter(s=>/^\s*attribute\s/.test(s)))count+=part.split(',').length;
          expect(/posD|nrmD|leafD/.test(line),shell).toBe(shell==='bamboo'&&/posD|nrmD|leafD/.test(line));
        }
      }
      expect(count,bead+' '+shell).toBeLessThanOrEqual(16);f.material.dispose();
    }
  });
  it('draws and judges the sphere at 95% of the boxing orb size at every size setting',()=>{
    expect(SPHERE_RADIUS).toBe(.152);
    expect(SPHERE_RADIUS).toBe(PAD_RADIUS*.95);
    const f=artFinish(),notes=new SwordNotes(f,1),matrix=new T.Matrix4(),scale=new T.Vector3();
    for(const size of ORB_SCALES){
      notes.begin(0);notes.add({position:new T.Vector3(0,1,-2),hand:'L',kind:'directional',angle:0,scale:size});notes.end();
      (notes.root.children[0] as T.InstancedMesh).getMatrixAt(0,matrix);matrix.decompose(new T.Vector3(),new T.Quaternion(),scale);
      expect(CORE_RADIUS*scale.x).toBeCloseTo(slashRadius(size),6);
      expect(SPHERE_RADIUS*size).toBeCloseTo(slashRadius(size),12);
      expect(CORE_RADIUS*NOTE_GROWTH*size).toBeCloseTo(slashRadius(size),12);
      expect(slashRadius(size)).toBe(.95*orbRadius(size));
    }
    expect(NOTE_SCALE).toBe(1.25);
    notes.dispose();f.material.dispose();
  });
  it('batches near and distant notes together for every style and hand',()=>{
    const programs=new Set<string>();
    for(const bead of beadStyles)for(const shell of shellStyles){
      const f=artFinish({bead,shell}),notes=new SwordNotes(f,24),sabers=new SwordSabers(f),fx=new SwordEffects(f,2),strokes=new SwordStrokes(32);
      expect(f.style).toEqual({bead,shell});
      programs.add(JSON.stringify(f.material.defines));
      // No textures beyond the place's shared probe; nothing that would need another pass.
      const textures=Object.entries(f.uniforms).filter(([,u])=>(u as {value:unknown}).value instanceof T.Texture||(u as {value:unknown}).value===null);
      expect(textures.map(([k])=>k)).toEqual(['lookProbe']);
      notes.begin(1);
      for(const kind of kinds)for(const hand of ['L','R'] as const)for(const distance of [2,30]){
        const n:SwordNote={position:new T.Vector3(hand==='L'?-.3:.3,1.2,-distance),hand,kind,angle:.7};
        expect(notes.add(n)).toBe(true);
      }
      notes.end();
      const meshes=notes.root.children as T.InstancedMesh[];
      expect(meshes.map(m=>m.name)).toEqual(kinds);
      expect(meshes.every(m=>m.visible&&m.count===4&&m.material===f.material)).toBe(true);
      for(const root of [sabers.root,fx.root])root.traverse(o=>{if(o instanceof T.InstancedMesh&&o.material instanceof T.ShaderMaterial&&o.geometry.getAttribute('role'))expect(o.material).toBe(f.material);});
      notes.dispose();sabers.dispose();fx.dispose();strokes.dispose();f.material.dispose();
    }
    // Twelve distinct programs, each with its own defines, so the renderer caches every one separately.
    expect(programs.size).toBe(12);
  });
  it('switches style without new batches and moves the plasma filaments with the clock',()=>{
    const f=artFinish(),notes=new SwordNotes(f,4);
    const version=f.material.version;
    f.setStyle({bead:'plasma'});expect(f.style).toEqual({bead:'plasma',shell:'steel'});expect(f.material.version).toBeGreaterThan(version);
    const v=f.material.version;f.setStyle({bead:'plasma',shell:'steel'});expect(f.material.version).toBe(v);
    f.setStyle({shell:'lacquer'});expect(f.material.defines).toEqual({BEAD:1,SHELL:2});
    notes.begin(0);const before=f.uniforms.filamentPaths.value.map(p=>p.clone());
    notes.begin(1.5);expect(f.uniforms.seconds.value).toBe(1.5);
    expect(f.uniforms.filamentPaths.value.some((p,i)=>p.clone().sub(before[i]).length()>.01)).toBe(true);
    for(const p of f.uniforms.filamentPaths.value){expect(Math.hypot(p.x,p.y,p.z)).toBeCloseTo(1,6);expect(p.w).toBeGreaterThanOrEqual(.7);expect(p.w).toBeLessThanOrEqual(1);}
    notes.dispose();f.material.dispose();
  });
  it('returns the live note to ordinary rendering after a moving clang and releases all pieces after a cut',()=>{
    for(const bead of beadStyles){
      const f=artFinish({bead,shell:'rune'}),notes=new SwordNotes(f,2),fx=new SwordEffects(f,2),strokes=new SwordStrokes(32);
      const pos=new T.Vector3(0,1,-2),eye=new T.Vector3(),n:SwordNote={position:pos,hand:'R',kind:'directional',angle:0};
      const contact=pos.clone().addScalar(.04),duration=fx.clang(n,contact,0,.8,0,pos);
      pos.z=-1.5;
      const frame=(time:number)=>{
        notes.begin(time);strokes.begin(eye);fx.update(time,eye,notes,strokes);notes.end();strokes.end();
        return notes.root.children[0] as T.InstancedMesh;
      };
      const body=frame(.05),matrix=new T.Matrix4();body.getMatrixAt(0,matrix);
      expect(body.count).toBe(1);expect(Math.abs(matrix.elements[14]-pos.z)).toBeLessThan(.05);
      expect(strokes.mesh.visible).toBe(false);expect(frame(duration).count).toBe(0);
      const life=fx.cut(n,new T.Vector3(1,0,0),new T.Vector3(0,1,0),1);
      expect(frame(1.1).count).toBe(1);expect(strokes.mesh.visible).toBe(true);
      // Every bead throws its own pieces: droplets, sparks or shards.
      expect((fx.root.children[0] as T.InstancedMesh).count,bead).toBeGreaterThan(0);
      expect(frame(1+life*.8).count,bead).toBe(0);
      expect(frame(1+life+.001).count).toBe(0);
      notes.dispose();fx.dispose();strokes.dispose();f.material.dispose();
    }
  });
  it('lights every bead with one halo in the shared glow batch, offset to the open side and behind the bead',()=>{
    for(const bead of beadStyles){
      const f=artFinish({bead,shell:'steel'}),notes=new SwordNotes(f,4),puts:number[][]=[];
      const sink:GlowSink={put:(...a)=>{puts.push(a.slice(0,7) as number[]);}};
      notes.begin(1);notes.add({position:new T.Vector3(0,1.5,-3),hand:'L',kind:'directional',angle:0});
      expect(puts,'no sink, no halo').toHaveLength(0);
      notes.glow=sink;notes.begin(1,{x:0,y:1.6,z:0});
      notes.add({position:new T.Vector3(0,1.5,-3),hand:'L',kind:'directional',angle:0});
      notes.add({position:new T.Vector3(.4,1.5,-12),hand:'R',kind:'any',angle:0});
      expect(puts).toHaveLength(2);
      const [x,y,z,rx,ry,,power]=puts[0],radius=CORE_RADIUS*NOTE_GROWTH*NOTE_SCALE;
      // Angle 0: the cone points up, so the light leaks downward; the quad sits just behind the bead's centre.
      expect(x).toBeCloseTo(0,6);expect(y).toBeLessThan(1.5-.3*radius);expect(z).toBeLessThan(-3);
      expect(rx).toBeCloseTo(radius*beadHalo[bead].size,6);expect(ry).toBe(rx);
      expect(power).toBeGreaterThan(.5);expect(power).toBeLessThanOrEqual(1);
      // A cut flares, then the halo is gone before the pieces fade.
      puts.length=0;notes.begin(1.1,{x:0,y:1.6,z:0});
      for(const split of [.03,.3,.7])notes.add({position:new T.Vector3(0,1.5,-3),hand:'L',kind:'directional',angle:0},undefined,split);
      expect(puts.length).toBe(2);expect(puts[0][6]).toBeGreaterThan(puts[1][6]);
      notes.dispose();f.material.dispose();
    }
  });
  it('gives each note a seed that holds while it flies and passes it to the shader',()=>{
    const f=artFinish(),notes=new SwordNotes(f,4),at=new T.Vector3(.3,1.4,-20),n:SwordNote={position:at,hand:'R',kind:'directional',angle:.8};
    const first=noteSeed(n);at.z=-2;expect(noteSeed(n)).toBe(first);
    expect(noteSeed({...n,seed:3.25})).toBeCloseTo(.25,9);
    notes.begin(0);notes.add(n);
    const state=(notes.root.children[0] as T.InstancedMesh).geometry.getAttribute('state');
    expect(state.getY(0)).toBeCloseTo(first,6);
    notes.dispose();f.material.dispose();
  });
  it('cuts the crystal into irregular facets that stay inside the cone and sparkle now and then',()=>{
    expect(gemFacets.length).toBeGreaterThanOrEqual(30);expect(gemFacets.length).toBeLessThan(66);
    const u=new T.Vector3(),sizes=new Map<number,number>();let outer=0;
    for(let i=0;i<4000;i++){
      const y=1-2*(i+.5)/4000,r=Math.sqrt(1-y*y),phi=i*2.39996;u.set(Math.cos(phi)*r,y,Math.sin(phi)*r);
      const {index}=nearestFacet(u);sizes.set(index,(sizes.get(index)??0)+1);
      outer=Math.max(outer,crystalPoint(u,1).length());
      // Under a cone, the covered half stays inside the sphere, clear of the cone's skin (1.5 % outside).
      if(u.y+.12*u.z>.22)expect(crystalPoint(u,1,true).length()).toBeLessThanOrEqual(.9851);
    }
    expect(outer).toBeLessThan(1.035);expect(sizes.size).toBe(gemFacets.length);
    const counts=[...sizes.values()].sort((a,b)=>a-b);
    // Irregular: the largest facet is at least three times the smallest.
    expect(counts.at(-1)!/counts[0]).toBeGreaterThan(3);
    let on=0;for(let t=0;t<20;t+=.05)if(sparkleAt(t,.37)>.5)on++;
    expect(on).toBeGreaterThan(10);expect(on).toBeLessThan(200);
  });
});
