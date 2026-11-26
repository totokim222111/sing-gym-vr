import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const amethyst=['#8565a8',.21], smoke=['#827b8c',.26], citrine=['#c09b62',.24];
const rind=['#49414e',.94], fracture=['#786979',.91];

// Alternating rhombohedral terminations and staggered shoulders distinguish each growth face.
function prism(m,paint,x,z,height,radius,lean,twist,seed,terminated=false){
  const faces=6, points=[],bevels=[];
  const base=[],top=[];
  for(let i=0;i<faces;i++){
    const a=i*Math.PI/3+twist, r=radius*(1+.095*Math.sin(i*3+seed));
    const dx=Math.cos(a)*r,dz=Math.sin(a)*r;
    base.push([dx*.86,-.08*height,dz*.86]);
    top.push([dx, height*(.67+.10*(i%2)+.053*Math.sin(a+seed)), dz]);
  }
  const apex=[radius*.27,height,-radius*.13], foot=[-radius*.17,terminated?-.42*height:-.08*height,0];
  function bevel(ring){
    return ring.flatMap((v,i)=>[-1,1].map(step=>{
      const near=ring[(i+faces+step)%faces];
      return v.map((n,axis)=>n*.974+near[axis]*.026);
    }));
  }
  const rim=bevel(top),toe=bevel(base);
  for(let i=0;i<rim.length;i++){
    const j=(i+1)%rim.length;
    (i%2?points:bevels).push(...toe[i],...rim[i],...rim[j],...toe[i],...rim[j],...toe[j]);
    points.push(...rim[i],...apex,...rim[j],...toe[i],...toe[j],...foot);
  }
  for(const [vertices,swatch] of [[points,paint],[bevels,[paint[0],.17]]]){
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.computeVertexNormals();m.part(g,swatch,[x,0,z],[.12*Math.sin(seed),0,lean]);
  }
}
function vein(m,paint){
  const accent=paint===citrine?smoke:amethyst;
  prism(m,paint,0,0,3.72,.77,-.11,.4,4);
  prism(m,paint,.81,-.24,2.48,.49,-.39,1.92,2);
  prism(m,accent,-.71,.15,1.68,.45,.51,.82,6);
  prism(m,smoke,.16,.56,1.00,.28,-.18,.42,7);
  if(!m.far)prism(m,paint,-.52,-.43,.87,.27,.39,2.74,5);
}
function slab(m){
  const pts=[[-1.12,-.12],[-.74,-.43],[.29,-.51],[1.11,-.22],[1.18,.18],[.48,.44],[-.70,.33]];
  m.profile(pts,.39,[0,.18,0],rind,.045,[-Math.PI/2,0,.08]);
  m.profile(pts.map(([x,y])=>[x*.88,y*.90]),.13,[.04,.40,.045],fracture,.024,[-Math.PI/2,.05,.08]);
}
await writeLibrary('geode',{amethyst:m=>vein(m,amethyst),smoke:m=>vein(m,smoke),citrine:m=>vein(m,citrine),
  float:m=>{
    prism(m,amethyst,0,0,2.0,.48,.21,.37,9,true);
    prism(m,smoke,.30,-.09,.87,.24,-.33,.51,3,true);
  },slab});
