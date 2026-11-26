import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';
const strata=['#b89d81','#bba083','#b79d83','#bca184','#b99e81'].map(c=>[c,.91]);
const recess=['#695344',.9],rim=['#d1b89b',.89],bronze=['#634940',.52],ember=['#b18a55',.4,.76];
// Each drum is keyed to its own weathered outline. Broken drums expose a sloped fracture.
function drum(m,y,h,rb,rt,k,broken=false){
  const n=m.far?12:26,positions=[],cols=[],indices=[];
  for(let j=0;j<4;j++)for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n+.026*k;
    const wind=.28+.72*Math.max(0,Math.cos(a-.8))**2;
    const erosion=Math.max(0,Math.sin(a*5+k*.67)+.62*Math.cos(a*9-k))*wind;
    const edge=j===0||j===3;
    const r=(j<2?rb:rt)*(edge?.975-erosion*.060:1-erosion*.043)*(.997+.024*Math.sin(3*a+k));
    const chip=broken&&j>1?(.28*Math.sin(a+1)+.22*Math.sin(a*3+k)+.08*Math.cos(a*5)):0;
    const notch=wind*.053*Math.max(0,Math.sin(a*9+k*12.1));
    positions.push(r*Math.cos(a),y+[notch,.047+erosion*.033,h-.060-erosion*.040,h-notch][j]+chip,r*Math.sin(a));
    cols.push(0,0);
  }
  for(let j=0;j<3;j++)for(let i=0;i<n;i++){
    const a=j*n+i,b=j*n+(i+1)%n;indices.push(a,a+n,b,b,a+n,b+n);
  }
  // Seal both ends. A chipped lower lip can be seen from below at eye height.
  for(let i=1;i<n-1;i++)indices.push(0,i,i+1,3*n,3*n+i+1,3*n+i);
  const g=new T.BufferGeometry();g.setIndex(indices);g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(cols,2));
  g.computeVertexNormals();m.part(g,strata[k%5]);
}
function pillar(m,broken=false,variant=0){
  m.plate(2.46,.31,2.59,[0,.13,0],strata[1],.21);
  m.plate(2.19,.31,2.18,[0,.44,0],strata[0],.16);
  m.turn([[1.08,0],[1.11,.08],[.97,.22],[.93,.33]],[0,.60,0],rim,14);
  const beds=broken?[.80,.62,.89]:variant?[.87,1.02,.66,1.14,.92]:[.63,.87,.69,.90,.70,.82];
  let y=.92;
  for(const [k,height] of beds.entries()){
    const taper=(y-.92)*.044,wide=.94-taper,narrow=wide-height*.044;
    drum(m,y,height-(k===beds.length-1?.025:.048+.012*(k%3)),wide,narrow,k+variant,broken&&k===beds.length-1);
    if(k<beds.length-1)m.turn([[narrow*.88,0],[narrow*.88,.25]],[0,y+height-.14,0],recess,14);
    y+=height;
  }
  if(broken)return;
  m.turn([[.73,0],[.77,.14],[.92,.25],[1.06,.34],[1.08,.52],[1.16,.57]],[0,5.53,0],strata[1],16);
  m.plate(2.38,.25,2.18,[0,6.19,0],rim,.14);
  if(!m.far)for(const s of [-1,1])for(let i=-3;i<=3;i++){
    const x=i*.23;m.profile([[0,.045],[.065,0],[0,-.095],[-.065,0]],.025,[x,6.19,s*1.09],recess,.004);
  }
}
function arch(m,broken=false){
  // True voussoirs with radial beds, slightly unequal stone colours and a deep soffit.
  const n=15;
  for(let i=0;i<n;i++){
    if(broken&&i>3&&i<13)continue;
    const a=i*Math.PI/n+.0017,b=(i+1)*Math.PI/n-.0017;
    const point=(angle,rx,ry)=>[Math.cos(angle)*rx,Math.sin(angle)*ry];
    const outer=i===7?3.05:2.88;
    m.profile([point(a,4.0,2.1),point(a,4.99,outer),point(b,4.99,outer),point(b,4.0,2.1)],1.16,[0,0,0],strata[(i*7)%5],.032);
    if(!m.far&&i%2===0)for(const z of [-.60,.60])
      m.profile([point(a,4.70,2.72),point(a,4.96,outer),point(b,4.96,outer),point(b,4.70,2.72)],.073,[0,0,z],rim,.014);
  }
}
function firepit(m){
  m.turn([[.38,0],[.42,.07],[.40,.14],[.24,.21],[.16,.65],[.20,.76],[.32,.83]],[0,0,0],strata[0],10);
  m.turn([[.17,0],[.34,.05],[.54,.27],[.55,.33],[.47,.34],[.25,.17]],[0,.80,0],bronze,14);
  m.turn([[.546,0],[.557,.016],[.552,.034],[.473,.046]],[0,1.096,0],['#a16f46',.36,.58],16);
  for(let i=0;i<5;i++){const a=i*2.4;m.rod([-.23*Math.cos(a),1.04,-.23*Math.sin(a)],[.21*Math.cos(a),1.12,.21*Math.sin(a)],.044,.032,ember,6);}
}
function fallen(m){
  const roll=[.03,0,1.29];
  m.turn([[.01,0],[.74,.02],[.82,.12],[.85,.24],[.79,.88],[.71,.97],[.01,1.06]],[.62,.69,0],strata[2],13,roll);
  m.profile([[-.74,0],[.64,-.04],[.72,.31],[.36,.61],[-.44,.54],[-.74,.21]],.81,[-.90,.12,.80],strata[1],.042,[.18,.41,-.11]);
  m.profile([[-.48,-.04],[.46,-.04],[.31,.31],[-.29,.36]],.57,[.81,.09,.51],strata[3],.034,[.14,.81,.16]);
}
await writeLibrary('ruins',{pillar,quarried:m=>pillar(m,false,1),stump:m=>pillar(m,true),arch,brokenArch:m=>arch(m,true),firepit,fallen});
