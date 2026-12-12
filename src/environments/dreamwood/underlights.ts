import {viewBatch} from '../kit/viewBatches';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {contactShadows,finish,fogGLSL,fogUniforms,imageAsset,seeded} from '../kit';
import type {Placement} from '../kit';
import {lightPatches} from '../kit/env4a-surfaces';
import type {LightPatch} from '../kit/env4a-surfaces';
import type {EnvironmentSettings} from '../types';
import {moonGLSL} from './moon';

type Specimen={x:number;y:number;z:number;radius:number;height:number;yaw:number;tilt:number};
type Ring=[radius:number,height:number];
// The profile runs from the underside out to the margin, then in to the crown.
// Profile coordinates survive instancing, so fine gills follow each individual cap.
function shell(rings:Ring[],sides:number,bell=false){
  const pos=[],uv=[],indices=[];
  for(let i=0;i<rings.length;i++){
    const [radius,y]=rings[i];
    for(let j=0;j<=sides;j++){
      const a=j/sides*Math.PI*2;
      const fold=bell?Math.cos(5*a+.34):Math.sin(3*a+.2)+.43*Math.cos(5*a);
      const r=radius*(1+(bell?.103:.044)*fold);
      const scallop=bell?.14*radius*radius*(fold+.20*Math.cos(3*a+.7)):.074*radius*fold;
      pos.push(r*Math.cos(a)+.16*y,y+scallop,r*Math.sin(a)*.91+.072*Math.sin(y*4.));
      uv.push(j/sides,i/(rings.length-1));
      if(i&&j){
        const k=i*(sides+1)+j,prev=k-sides-1;
        indices.push(prev-1,k-1,prev,prev,k-1,k);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

function batch(name:string,g:T.BufferGeometry,items:Specimen[],material:T.ShaderMaterial){
  const object=new T.InstancedMesh(g,material,items.length),pose=new T.Object3D();
  items.forEach((s,i)=>{
    pose.position.set(s.x,s.y,s.z);pose.scale.set(s.radius,s.height,s.radius);
    pose.rotation.set(s.tilt*.38,s.yaw,s.tilt,'YXZ');pose.updateMatrix();
    object.setMatrixAt(i,pose.matrix);
  });
  viewBatch(object,.32);object.name=name;return {object};
}
const vertex=`varying vec3 vWorld,vNormal;varying vec2 q;varying float variation;
  void main(){
    q=uv;vec4 w=instanceMatrix*vec4(position,1.);vWorld=w.xyz;
    vNormal=normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
      dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));
    variation=fract(dot(instanceMatrix[3].xz,vec2(.371,.791)));
    gl_Position=projectionMatrix*viewMatrix*w;
  }`;

export function underlights(trees:Placement[],settings:EnvironmentSettings){
  const tissue=imageAsset('environments/dreamwood/cap-tissue.webp');
  tissue.texture.colorSpace=T.NoColorSpace;tissue.texture.wrapS=T.RepeatWrapping;
  const rng=seeded(6981),caps:Specimen[]=[],stalks:Specimen[]=[],bells:Specimen[]=[];
  const bluePools:LightPatch[]=[],blueCards:LightPatch[]=[],goldPools:LightPatch[]=[],goldCards:LightPatch[]=[];
  const vines:T.BufferGeometry[]=[];
  function cap(x:number,y:number,z:number,radius:number,depth:number,tilt:number){
    caps.push({x,y,z,radius,height:depth,yaw:rng()*6.28,tilt});
  }
  function colony(x:number,z:number,scale:number,count:number){
    const y=-.22;
    for(let i=0;i<count;i++){
      const a=i*2.4+rng()*.54,spread=i===0?0:.36+rng()*.65;
      const h=scale*(i===0?1.55:.14+rng()*.72),r=(.14+h*.37)*( .85+rng()*.30);
      const xx=Math.sign(x)*Math.max(3.55+r*1.24,Math.abs(x)+Math.sign(x)*Math.cos(a)*spread);
      const zz=z+Math.sin(a)*spread;
      stalks.push({x:xx,y,z:zz,radius:r*.21,height:h,yaw:a,tilt:0});
      cap(xx+.05*r,y+h,zz,r,r*(.35+rng()*.59),(rng()-.5)*.37);
      if(i===0)blueCards.push({x:xx,y:y+h+.03,z:zz+.04,width:r*2.8,length:r*1.04,strength:.48,yaw:-Math.atan2(xx,-zz)});
    }
    bluePools.push({x,y:y+.019,z,width:1.45*scale,length:1.72*scale,yaw:rng()*6,strength:.66});
  }
  function vine(points:T.Vector3[],r:number){
    const curve=new T.CatmullRomCurve3(points);
    vines.push(new T.TubeGeometry(curve,points.length+3,r,5,false));
  }
  function lantern(tree:Placement,side:number){
    const scale=tree.scale??1;
    const start=new T.Vector3(tree.x,tree.y+5.45*scale,tree.z);
    const footX=side*Math.max(4.15,Math.abs(tree.x)-2.15*scale);
    const z=tree.z-.80+rng()*2.1;
    const topY=Math.min(start.y-.21,2.85+rng()*1.55);
    const end=new T.Vector3(footX,topY,z);
    vine([start,new T.Vector3(tree.x-side*.83,start.y+.30,tree.z+.25),
      new T.Vector3(footX-side*.16,start.y-.15,z-.12),new T.Vector3(footX+.09,(start.y+topY)*.5,z+.09),end],.036*scale);
    for(let j=0;j<2;j++){
      const r=(j===0?.43:.255)*(.83+rng()*.43),h=r*(1.85+rng()*.38);
      const x=footX+j*side*.47,y=topY+j*.40,zz=z+j*.27;
      if(j)vine([new T.Vector3(footX,start.y-.19,z),new T.Vector3(x,y+.33,zz+.05),new T.Vector3(x,y,zz)],.021);
      bells.push({x,y,z:zz,radius:r,height:h,yaw:rng()*6,tilt:(rng()-.5)*.16});
      goldCards.push({x,y:y-h*.83,z:zz+.02,width:r*2.60,length:h*.97,yaw:-Math.atan2(x,-zz),strength:.42});
    }
    goldPools.push({x:footX,y:-.197,z,width:1.40,length:1.73,yaw:.53,strength:.22});
  }
  for(const [i,t] of trees.entries()){
    const side=Math.sign(t.x),scale=t.scale??1;
    if(Math.abs(t.x)>14||t.z< -63)continue;
    if(i%3!==1||t.z>0)lantern(t,side);
    for(let j=0;j<(i%3===1?2:4);j++){
      const a=(side<0?0:Math.PI)+(j-1)*.61+.23*rng();
      const y=.42+j*.48+rng()*.21,offset=(.97-.12*y)*scale;
      const r=(.55-j*.093+rng()*.14)*Math.min(1.45,scale);
      const x=side*Math.max(3.55+r*1.24,Math.abs(t.x)+side*Math.cos(a)*offset),z=t.z+Math.sin(a)*offset;
      cap(x,t.y+y*scale,z,r,r*(.28+rng()*.35),(.13+.42*rng())*Math.cos(a));
    }
  }
  for(const [x,z,s,n] of [
    [-6.15,-6.2,1.08,5],[6.8,-6.9,1.31,4],[-5.2,-12.2,1.24,4],[4.75,-13,.81,3],
    [5.6,-19,1.20,3],[-5.1,-22,.94,3],[-5.65,-30,1.27,3],[4.9,-33,.88,3],
    [5.8,-43,1.28,2],[-5.3,-45,1.12,3],[-6.2,5.6,.96,4],[5.4,6.8,1.19,3],[4.3,11,.78,3],
  ])colony(x,z,s,n);

  function skin(code:string,translucent=false,parameters=''){
    return new T.ShaderMaterial({uniforms:fogUniforms(settings),vertexShader:vertex,side:T.DoubleSide,
      forceSinglePass:true,transparent:translucent,depthWrite:!translucent,fragmentShader:`${fogGLSL}
      varying vec2 q;varying float variation;
      ${parameters}
      float band(float x){return exp(-x*x);}
      void main(){
        float a=q.x*6.2831853,u=q.y;
        vec3 n=normalize(vNormal),c;float alpha=1.;
        ${code}
        c*=min(1.,.245/max(.001,dot(c,vec3(.2126,.7152,.0722))));
        gl_FragColor=vec4(aerial(c),alpha);${finish}
      }`});
  }
  const capsMat=skin(`
    vec3 tissue=texture2D(skinMap,vec2(q.x+variation,q.y)).rgb;
    float margin=.486+.015*(tissue.r-.5);
    float edge=band((u-margin)*40.);
    float underside=1.-smoothstep(.41,.51,u);
    float through=band((u-.51)*9.);
    float moon=smoothstep(-.05,.92,dot(n,moonKey));
    vec3 flesh=mix(vec3(.033,.020,.103),vec3(.21,.17,.48),tissue.r);
    vec3 folds=mix(vec3(.049,.035,.149),vec3(.28,.24,.57),tissue.g);
    vec3 skin=mix(vec3(.013,.012,.049),vec3(.071,.067,.199),tissue.r*tissue.r);
    skin+=vec3(.048,.060,.134)*tissue.b*(.22+.78*tissue.r);
    skin*=.70+.67*moon;
    c=mix(skin,folds,underside)+flesh*through*.86;
    c+=vec3(.22,.22,.38)*edge*(.55+.45*tissue.r);
    c+=vec3(.089,.073,.148)*tissue.g*through;
    alpha=.84+.13*edge+.03*tissue.r;`,true,moonGLSL+'uniform sampler2D skinMap;');
  capsMat.uniforms.skinMap={value:tissue.texture};
  function gradedBatches(name:string,rings:Ring[],nearSides:number,farSides:number,items:Specimen[],material:T.ShaderMaterial,bell=false){
    return [false,true].map(far=>{
      const visible=items.filter(p=>(Math.hypot(p.x,p.z)>15)===far);
      return batch(name+(far?'-far':''),shell(rings,far?farSides:nearSides,bell),visible,material);
    });
  }
  const capsBatches=gradedBatches('translucent-gilled-caps',[[.09,-.06],[.58,-.12],[.95,-.19],[1.,.035],[.86,.51],[.46,.90],[.012,1.0]],17,8,caps,capsMat);
  for(const part of capsBatches)part.object.renderOrder=2;
  capsMat.side=T.FrontSide;
  const stalkMat=skin(`float fibre=.5+.5*cos(11.*a+1.8*sin(u*5.+variation));
    c=mix(vec3(.010,.010,.021),vec3(.076,.065,.151),u*u)*(.68+.28*fibre+.13*n.z);`);
  stalkMat.vertexShader=vertex.replace('instanceMatrix*vec4(position,1.)',
    'instanceMatrix*vec4(position+vec3(.66*sin(3.14159*uv.y),0.,.28*sin(6.28*uv.y)),1.)');
  const bellMat=skin(`
    vec3 tissue=texture2D(skinMap,vec2(q.x+variation,q.y)).rgb;
    float pleat=.5+.5*cos(a*5.+.34);
    float vein=pow(.5+.5*cos(a*24.+tissue.r*2.8+sin(u*21.+variation)),5.);
    float throat=smoothstep(.55,.78,u);
    float gold=smoothstep(.035,.49,u);
    vec3 calyx=vec3(.027,.047,.033);
    vec3 petal=mix(vec3(.115,.054,.018),vec3(.42,.235,.083),tissue.r);
    float lateral=.64+.36*abs(dot(n,normalize(vec3(-.55,.4,.67))));
    c=mix(calyx,petal,gold)*(.67+.46*pleat)*lateral;
    c+=vec3(.12,.085,.033)*vein*gold*(1.-throat);
    c+=vec3(.23,.16,.07)*band((u-.48)*24.);
    c=mix(c,vec3(.66,.34,.088)*(.73+.27*pleat),throat);
    c=mix(c,vec3(.72,.54,.25),smoothstep(.85,.97,u));`,false,'uniform sampler2D skinMap;');
  bellMat.uniforms.skinMap={value:tissue.texture};
  const flowers=gradedBatches('hanging-gold-corollas',[[.07,0],[.24,-.12],[.56,-.34],[.73,-.63],[1.,-.89],[.94,-.91],[.57,-.65],[.086,-.49],[.068,-1.19],[.003,-1.22]],18,8,bells,bellMat,true);
  const joined=mergeGeometries(vines);for(const g of vines)g.dispose();
  const twigs=new T.Mesh(joined,new T.ShaderMaterial({uniforms:fogUniforms(settings),
    vertexShader:`varying vec3 vWorld,vNormal;void main(){vWorld=position;vNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${fogGLSL}void main(){float side=.5+.5*vNormal.z;
      float seam=pow(max(0.,sin(vWorld.y*6.+vWorld.x*2.+vNormal.x*2.)),6.);
      gl_FragColor=vec4(aerial(vec3(.035,.052,.046)*side+vec3(.105,.072,.021)*seam),1.);${finish}}`}));
  twigs.name='flowering-vines';
  const roots=contactShadows(stalks.map(s=>({...s,contact:[s.radius*2.8,s.radius*2.5]})));
  return [{...capsBatches[0],ready:tissue.ready},capsBatches[1],batch('fibrous-stipes',shell([[1.4,0],[.80,.22],[.66,.75],[.91,1]],9),stalks,stalkMat),...flowers,{object:twigs},
    {object:roots},lightPatches('gill-light-on-moss',bluePools,'#8c81c5',true),lightPatches('gill-scatter',blueCards,'#9088d4',false),
    lightPatches('flower-light-on-moss',goldPools,'#b3905b',true),lightPatches('corolla-scatter',goldCards,'#d5a365',false)];
}

