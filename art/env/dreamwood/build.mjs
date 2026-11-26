import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const bark=['#786d62',.81],root=['#61594f',.83],moss=['#565c4a',.83];
function random(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
function ribbon(m,points,radii,paint,sides,seed){
  const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  const steps=m.far?points.length:points.length+2,frames=curve.computeFrenetFrames(steps,false);
  const pos=[],index=[];
  for(let i=0;i<=steps;i++){
    const t=i/steps,p=curve.getPointAt(t),s=t*(radii.length-1),k=Math.min(Math.floor(s),radii.length-2);
    const radius=T.MathUtils.lerp(radii[k],radii[k+1],s-k);
    for(let j=0;j<sides;j++){
      const a=j/sides*2*Math.PI,flute=1+.13*Math.sin(5*a+t*2+seed)+.052*Math.cos(3*a-t*3);
      const v=p.clone().addScaledVector(frames.normals[i],Math.cos(a)*radius*flute)
        .addScaledVector(frames.binormals[i],Math.sin(a)*radius*flute);
      pos.push(...v.toArray());
      if(i<steps){const u=i*sides+j,b=i*sides+(j+1)%sides;index.push(u,b,u+sides,b,b+sides,u+sides);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(index);g.computeVertexNormals();m.part(g,paint);
}
function elder(m,seed){
  const rng=random(seed),sides=m.far?6:12,bend=seed===21?1:-.7;
  ribbon(m,[[0,-.26,0],[.2,.8,.05],[-.10,3,.2],[.36,5.8,.1],[1.2,7.4,bend],[2.2,8.45,-.45],[2.75,8.91,-1.25]],
    [1.25,1.05,.68,.60,.42,.22,.018],bark,sides,seed);
  for(let j=0;j<(m.far?3:9);j++){
    const a=j*.92+rng()*.3,x=Math.cos(a),z=Math.sin(a),stretch=1.6+rng()*.8;
    ribbon(m,[[x*.48,1.5+rng(),z*.48],[x*.89,.59,z*.85],[x*1.2,.18,z*1.2],[x*stretch,-.03,z*(stretch+.4)]],
      [.23,.35,.23,.016],j%3===0?moss:root,m.far?4:6,j);
  }

  for(let j=0;j<(m.far?3:5);j++){
    const a=j*2.38+seed*.5,h=4.5+j*.61,x=Math.cos(a),z=Math.sin(a);
    ribbon(m,[[.15,h,.1],[x*1.2,h+.8,z*.9],[x*2.4,h+1.3,z*2.1],[x*3.05,h+1.52,z*2.6],[x*3.9,h+1.88+rng(),z*3.0]],
      [.30,.18,.091,.041,.008],bark,m.far?5:7,j);
    if(!m.far)for(const side of [-1,1])ribbon(m,[[x*2.4,h+1.3,z*2.1],[x*2.75+z*side*.4,h+1.85,z*2-x*side*.4],
      [x*3.3+z*side*.8,h+2.4,z*2.4-x*side*.84]],[.081,.037,.007],root,4,j);
  }
}
function fern(m){
  const pos=[],idx=[],rng=random(44);
  for(let j=0;j<(m.far?6:11);j++){
    const a=j*2.40,x=Math.cos(a),z=Math.sin(a),L=.48+.58*rng(),H=.32+rng()*.59;
    const tip=t=>[x*L*t,H*Math.sin(t*2.15),z*L*t];
    const n=m.far?4:8;
    for(let k=0;k<n;k++){
      const t=(k+.28)/n,p=tip(t),q=tip(Math.min(1,t+.12)),width=(1-t)*.16+.022;
      for(const side of [-1,1]){
        const b=pos.length/3;
        pos.push(...p,p[0]+x*.11-z*side*width,p[1]+.065,p[2]+z*.11+x*side*width,...q);
        if(side<0)idx.push(b,b+1,b+2);else idx.push(b,b+2,b+1);
      }
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();m.part(g,['#638657',.92]);
}
await writeLibrary('dreamwood',{elder:m=>elder(m,21),fork:m=>elder(m,46),fern});
