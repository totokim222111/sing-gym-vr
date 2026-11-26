// Build compact glTF prototypes with vertex pigment and baked near-field occlusion.
import * as T from 'three';
import {Document,NodeIO} from '@gltf-transform/core';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {mkdir} from 'node:fs/promises';

export class Model {
  pieces=[];
  constructor(far=false){this.far=far;}
  part(geo,paint,xyz=[0,0,0],rot=[0,0,0]){
    geo.rotateX(rot[0]);geo.rotateY(rot[1]);geo.rotateZ(rot[2]);geo.translate(...xyz);
    geo.computeBoundingBox();this.pieces.push({geo,paint});return this;
  }
  // A clipped outline and a shallow bevel produce planar edge catches at real scale.
  plate(w,h,d,xyz,paint,clip=.035,rot=[0,0,0]){
    const c=Math.min(clip,w*.22,h*.22),x=w/2,y=h/2;
    const pts=[[-x+c,-y],[x-c,-y],[x,-y+c],[x,y-c],[x-c,y],[-x+c,y],[-x,y-c],[-x,-y+c]];
    return this.profile(pts,d,xyz,paint,Math.min(c*.35,d*.18),rot);
  }
  profile(pts,d,xyz,paint,bevel=.015,rot=[0,0,0]){
    const shape=new T.Shape(pts.map(p=>new T.Vector2(...p)));
    const geo=new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:!this.far&&bevel>0,bevelSegments:1,bevelThickness:bevel,bevelSize:bevel,steps:1});
    geo.translate(0,0,-d/2);return this.part(geo,paint,xyz,rot);
  }
  turn(profile,xyz,paint,segments=12,rot=[0,0,0]){
    const geo=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),this.far?Math.max(6,Math.floor(segments*.55)):segments);
    return this.part(geo,paint,xyz,rot);
  }
  rod(a,b,r1,r2,paint,n=8){
    const p=new T.Vector3(...a),q=new T.Vector3(...b),delta=q.clone().sub(p);
    const geo=new T.CylinderGeometry(r2,r1,delta.length(),this.far?5:n);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
    return this.part(geo,paint,p.lerp(q,.5).toArray());
  }
  geometry(){
    const v=new T.Vector3(),n=new T.Vector3(),ray=new T.Ray(),point=new T.Vector3();
    const dirs=[[.46,.84,.28],[-.68,.51,.51],[.23,.53,-.82],[-.39,.88,-.28],[.90,.17,-.40]].map(a=>new T.Vector3(...a).normalize());
    const parts=this.pieces.map(({geo,paint})=>{
      const g=geo.index?geo.toNonIndexed():geo, pos=g.attributes.position;
      const pigment=new T.Color(paint[0]),colors=[],response=[];
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i);n.fromBufferAttribute(g.attributes.normal,i);
        let shade=0;
        for(const dir of dirs){
          if(dir.dot(n)<.05)continue;
          ray.origin.copy(v).addScaledVector(n,.013);ray.direction.copy(dir);
          let nearest=.55;
          for(const other of this.pieces){
            if(other.geo===geo)continue;
            if(ray.intersectBox(other.geo.boundingBox,point))nearest=Math.min(nearest,point.distanceTo(ray.origin));
          }
          shade+=(1-nearest/.55)*.095;
        }
        const ao=(1-shade)*(.84+.16*T.MathUtils.smoothstep(v.y,0,.42));
        colors.push(pigment.r*ao,pigment.g*ao,pigment.b*ao);
        response.push(paint[1],paint[2]??0);
      }
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(response,2));
      return g;
    });
    return mergeVertices(mergeGeometries(parts),.00001);
  }
}
export async function writeLibrary(id,recipes){
  const doc=new Document(),buf=doc.createBuffer(),scene=doc.createScene(id);
  for(const [key,recipe] of Object.entries(recipes)){
    for(const far of [false,true]){
      const model=new Model(far);recipe(model);
      const g=model.geometry(),name=key+(far?'_far':''),primitive=doc.createPrimitive();
      for(const [attr,semantic,type] of [['position','POSITION','VEC3'],['normal','NORMAL','VEC3'],['color','COLOR_0','VEC3'],['uv','TEXCOORD_0','VEC2']]){
        primitive.setAttribute(semantic,doc.createAccessor().setBuffer(buf).setType(type).setArray(g.attributes[attr].array));
      }
      primitive.setIndices(doc.createAccessor().setBuffer(buf).setType('SCALAR').setArray(g.index.array));
      scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
    }
  }
  const dir='public/models/env/'+id;await mkdir(dir,{recursive:true});await new NodeIO().write(dir+'/scenery.glb',doc);
}
