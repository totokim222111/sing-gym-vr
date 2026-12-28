import {describe,expect,it} from 'vitest';
import {Euler,Group,PerspectiveCamera,Vector3} from 'three';
import {courses,roundsOf,type Partner} from './course';
import {Leader} from './pace';
import {catalog} from './patterns';
import {posture,random,step,crossSide} from './routine';
import {BLOCK,Round,facing,tilt,stationPoint,type Fist,type RoundEvent} from './session';
import {housing} from './housing';
import {DirectionCue,labelCode} from './blocks';

describe('파트너 코스의 동작 카드',()=>{
  it('측면은 반대손으로 치고 연타와 정면 동작의 지정 손은 보존한다',()=>{
    for(const need of ['left','right','wideL','wideR','pivotL','pivotR','lungeL','lungeR','reachL','reachR'] as const){
      const x=need==='left'||need.endsWith('L')?-1:1;
      expect(crossSide(need)).toBe(true);
      expect(step(x<0?'L':'R',x,.82,0,need).hand).toBe(x<0?'R':'L');
      expect(step('B',x,.82,0,need,12).hand).toBe('B');
    }
    for(const s of catalog.flatMap(p=>p.steps)){
      if(crossSide(s.need)&&s.hand!=='B')expect(s.hand).toBe(s.x<0?'R':'L');
    }
    expect(step('L',-.2,.8,-.6,'stand').hand).toBe('L');
  });
  it('기물, 안내와 충돌의 좌우·높이·깊이를 같은 눈높이 비율로 맞춘다',()=>{
    const preview=new Vector3();
    for(const eye of [1.25,1.60,1.92]){
      const r=new Round(catalog[0],30,eye);
      for(const s of [step('L',-1,.93,0,'pivotL'),step('R',.62,.22,-.61,'deep')]){
        const actual=r.place(s);
        stationPoint(s,eye,preview);
        expect(preview.toArray()).toEqual([actual.x,actual.y,actual.z]);
        expect(actual.x).toBeCloseTo(s.x*eye/1.6);expect(actual.z).toBeCloseTo(s.z*eye/1.6);
        expect(actual.y).toBeCloseTo(s.y*eye);
      }
    }
  });
  it('이름이나 시작점만 돌려서 100가지를 채우지 않는다',()=>{
    const signatures=new Set(catalog.map(p=>{
      const a=p.steps.map(s=>[s.hand,s.x,s.y,s.z,s.hits,s.need]);
      return a.map((_,i)=>JSON.stringify([...a.slice(i),...a.slice(0,i)])).sort()[0];
    }));
    expect(signatures.size).toBeGreaterThanOrEqual(100);
    expect(new Set(catalog.map(e=>e.key)).size).toBe(catalog.length);
    for(const family of ['deep','burpee','diagonal','lateral','forward','orbit','fixed','zigzag','square','triangle'])
      expect(catalog.filter(p=>p.family===family).length,family).toBeGreaterThanOrEqual(4);
  });
  it('시드가 같으면 같은 운동을 뽑고 한 판에서 반복하지 않는다',()=>{
    for(const name of Object.keys(courses) as Partner[]){
      const keys=(seed:number,history:string[]=[])=>roundsOf(name,random(seed),history).map(r=>r.exercise.key!);
      const prior=keys(9);expect(keys(9)).toEqual(prior);
      expect(keys(10)).not.toEqual(prior);
      expect(new Set(prior).size).toBe(prior.length);
      expect(keys(9,prior).some(k=>prior.includes(k))).toBe(false);
    }
  });
  it('좌우 도형은 세트 경계에서도 손을 바꾸고 낮은 자세 뒤에는 일어선다',()=>{
    for(const p of catalog){
      if(['zigzag','square','triangle'].includes(p.family)){
        for(let i=0;i<p.steps.length;i++)expect(p.steps[i].hand).not.toBe(p.steps[(i+1)%p.steps.length].hand);
      }
      if(p.id==='squat')expect(p.steps.some(s=>s.need==='stand'),p.key).toBe(true);
      if(p.family==='burpee')expect(p.steps.some(s=>s.need==='low')).toBe(true);
      if(p.family==='fixed')expect(p.steps).toHaveLength(1);
      if(p.family==='orbit')for(const sign of [-1,1]){
        const z=p.steps.filter(s=>Math.sign(s.x)===sign).map(s=>s.z);
        expect(Math.max(...z)-Math.min(...z),p.key).toBeGreaterThan(.2);
      }
    }
  });
  it('모든 패턴을 시범 순서로 맞히고 다음 세트로 이어 간다',()=>{
    const away:Fist={x:0,y:1,z:.1,speed:0,tracked:true};
    for(const eye of [1.25,1.6,1.92])for(const p of catalog){
      const r=new Round(p,45,eye),demo=new Leader(p);
      for(let i=0;i<80&&r.sets<2;i++){
        const s=r.step,{drop,shift,forward}=posture(s.need),x=r.place(s),hand=s.hand==='B'?i%2:s.hand==='L'?0:1;
        if(!r.sets)expect(s).toEqual(demo.step);
        const fs:[Fist,Fist]=[away,away];fs[hand]={...x,speed:2,tracked:true};
        const head={x:shift*r.scale*1.5,y:eye-(drop?drop+.09:0)*r.scale,z:-forward*r.scale*1.4};
        const ev:RoundEvent[]=[];
        r.update(.18,head,fs,fs,.06,ev);r.update(.06,head,[away,away],[away,away],.06,ev);
        expect(ev[0]?.type,p.key).toBe('touch');demo.advance(1,1,.52);
      }
      expect(r.sets,p.key).toBe(2);expect(r.streak,p.key).toBe(2);expect(r.upcoming).toBeDefined();
    }
  });
  it('8타 반복은 시범과 같은 배열을 반복하고 세트가 바뀌어도 양손을 교대한다',()=>{
    const drills=catalog.filter(p=>p.id==='react');
    expect(drills).toHaveLength(10);
    expect(new Set(drills.map(p=>JSON.stringify(p.steps))).size).toBe(10);
    for(const drill of drills){
      expect(drill.steps).toHaveLength(8);
      drill.steps.forEach((step,i)=>{
        expect(step.flow).toBe(true);
        expect(step.hand).not.toBe(drill.steps[(i+1)%8].hand);
      });
    }
  });
  it('팔만 낮추거나 옆으로만 이동해도 런지나 버피가 되지는 않는다',()=>{
    for(const family of ['forward','lateral','burpee','deep']){
      const r=new Round(catalog.find(p=>p.family===family)!,30,1.6),s=r.step;
      expect(r.formOk(s,{x:-.28,y:1.60,z:-.20})).toBe(false);
      if(family==='forward')expect(r.formOk(s,{x:-.21,y:1.30,z:0})).toBe(true);
      if(family==='lateral')expect(r.formOk(s,{x:.21,y:1.30,z:0})).toBe(true);
      if(family==='burpee')expect(r.formOk(s,{x:0,y:1.23,z:0})).toBe(false);
    }
  });
  it('표시된 타격면이 키와 기울기에 관계없이 판정 안에 있다',()=>{
    for(const p of catalog){
      const round=new Round(p,30,1.4);
      for(const step of p.steps){
        const pos=round.place(step),rot=new Euler(tilt(step),facing(pos.x,pos.z,step.need,round.scale),0,'YXZ');
        const edge=new Vector3(.062,-.048,BLOCK.depth).multiplyScalar(round.scale).applyEuler(rot).add(pos);
        expect(round.distance(step,edge)).toBeLessThan(1e-6);
        expect(Math.abs(rot.y),p.key).toBeLessThanOrEqual(step.z===0?Math.PI/2:Math.PI*.36);
        if(step.flow)expect(step.need).toBeUndefined();
        else if(step.z===0)expect(step.need).toMatch(/^pivot[LR]$/);
        // Even without a tracking gate the 90-degree rotation brings body weight over the lead foot.
        const goal=posture(step.need),body=step.z===0?.15*Math.sign(step.x):goal.shift*1.5,down=goal.drop?goal.drop+.09:0;
        const shoulder=(step.hand==='L'?-.176:step.hand==='R'?.176:Math.sign(step.x)*.176);
        const across=shoulder*step.x<0?.16:0;
        expect(Math.hypot(Math.abs(step.x-body-shoulder)-across,step.y*1.6-1.4+down,step.z+goal.forward*1.4+across*.9),p.key).toBeLessThan(.748);
      }
    }
  });
  it('하우징 다섯 종이 한 재질과 1,200개 이내 삼각형을 쓰고 두 자리 연타를 구분한다',()=>{
    const silhouettes=new Set<number>();
    for(const id of ['squat','side','punch','twist','react'] as const){
      const g=housing(id);g.computeBoundingBox();
      expect(g.groups.length).toBe(0);expect(g.getAttribute('position').count/3).toBeLessThanOrEqual(1200);
      expect(g.boundingBox!.max.z).toBeCloseTo(BLOCK.depth);
      expect(g.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      silhouettes.add(g.getAttribute('position').count);g.dispose();
    }
    expect(silhouettes.size).toBe(5);
    expect(labelCode('10')).toBe(42);expect(labelCode('16')).not.toBe(labelCode('6'));
  });
  it('시야 밖의 낮은 표적을 가리키고 내려다보면 방향 표시를 거둔다',()=>{
    const room=new Group(),pointer=new DirectionCue(room),view=new PerspectiveCamera(),mark=room.children[0];
    view.position.y=1.6;view.updateMatrixWorld();
    const low=new Vector3(-.16,.67,-.39);
    pointer.update(view,low,'L');
    expect(mark.visible).toBe(true);expect(mark.position.y).toBeLessThan(view.position.y);
    expect(mark.position.x).toBeLessThan(0);
    view.lookAt(low);view.updateMatrixWorld();pointer.update(view,low,'L');
    expect(mark.visible).toBe(false);
  });
  it('한쪽 끝을 보고 있을 때 반대편 90도 표적까지 정면을 거쳐 안내한다',()=>{
    const room=new Group(),cue=new DirectionCue(room),view=new PerspectiveCamera();
    view.position.y=1.6;
    for(const dir of [-1,1]){
      view.lookAt(dir,1.6,0);view.updateMatrixWorld();
      cue.update(view,new Vector3(-dir*.635,1.6,0));
      const mark=room.children[0];
      expect(mark.visible).toBe(true);
      expect(mark.position.z).toBeLessThan(0);
    }
  });
});
