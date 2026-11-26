import * as T from 'three';
/** Surface roles: hand, bezel, trim, ink, light hand, lens, stripe, bevel, twinkle, inner bore. */
export class HousingBuilder {
  private p:number[]=[];private n:number[]=[];private surface:number[]=[];
  triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3,role=0,na?:T.Vector3,nb?:T.Vector3,nc?:T.Vector3){const normal=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a)).normalize();for(const [v,n] of [[a,na??normal],[b,nb??normal],[c,nc??normal]]){this.p.push(v.x,v.y,v.z);this.n.push(n.x,n.y,n.z);this.surface.push(role);}return this;}
  face(points:T.Vector3[],role=0,bevel=0){
    const centre=new T.Vector3();for(const p of points)centre.add(p);centre.divideScalar(points.length);
    if(bevel){const normal=new T.Vector3().subVectors(points[1],points[0]).cross(new T.Vector3().subVectors(points[2],points[0])).normalize();const inner=points.map(p=>p.clone().lerp(centre,bevel).addScaledVector(normal,.0008));this.face(inner,role);for(let i=0;i<points.length;i++){const j=(i+1)%points.length;this.face([points[i],points[j],inner[j],inner[i]],7);}return this;}
    for(let i=1;i<points.length-1;i++)this.triangle(points[0],points[i],points[i+1],role);return this;
  }
  geometry(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('surface',new T.Float32BufferAttribute(this.surface,1));return g;}
  add(g:T.BufferGeometry,role:number){const geo=g.index?g.toNonIndexed():g,p=geo.getAttribute('position'),n=geo.getAttribute('normal');for(let i=0;i<p.count;i++){this.p.push(p.getX(i),p.getY(i),p.getZ(i));this.n.push(n.getX(i),n.getY(i),n.getZ(i));this.surface.push(role);}if(geo!==g)geo.dispose();g.dispose();return this;}
}
export const ringPoints=(r:number,z:number,sides:number,offset=Math.PI/8)=>Array.from({length:sides},(_,i)=>{const a=i*Math.PI*2/sides+offset;return new T.Vector3(Math.cos(a)*r,Math.sin(a)*r,z);});
export function bridge(b:HousingBuilder,a:T.Vector3[],c:T.Vector3[],role:number,bevel=0){for(let i=0;i<a.length;i++){const j=(i+1)%a.length;b.face([a[i],c[i],c[j],a[j]],role,bevel);}}
export function commonFace(b:HousingBuilder,o:{radius:number;z:number;sides:number;rim:number;lip:number}){
 const offset=o.sides===8?Math.PI/8:0;
 const outer=ringPoints(o.radius+o.rim,o.lip-.005,o.sides,offset),shoulder=ringPoints(o.radius+o.rim*.65,o.lip,o.sides,offset);
 const inner=ringPoints(o.radius,o.lip,o.sides,offset),throat=ringPoints(o.radius*.965,o.lip-.009,o.sides,offset);
 const back=ringPoints(o.radius*.93,o.z,o.sides,offset),outerBack=ringPoints(o.radius+o.rim+.002,o.z+.002,o.sides,offset);
 bridge(b,outer,outerBack,7);bridge(b,shoulder,outer,1);bridge(b,inner,shoulder,1);
 bridge(b,throat,inner,7);bridge(b,back,throat,9);
 const goldOuter=ringPoints(o.radius+.0035,o.lip+.0004,o.sides,offset),goldInner=ringPoints(o.radius+.0012,o.lip+.0004,o.sides,offset);bridge(b,goldInner,goldOuter,2);
 b.face(back,5);return b;
}
