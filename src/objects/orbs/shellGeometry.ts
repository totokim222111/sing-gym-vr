import * as T from 'three';
import {PAD_RADIUS as R} from '../../game/punchLayout';
import {HousingBuilder} from './housingGeometry';

export const TAU=Math.PI*2;
export const skin={
  facet:10, edge:11, dye:12, leather:13, brass:14, armour:15, recess:16,
  titanium:17, heat:18, chrome:19, iron:20, barrel:21, knurl:22, blade:23, glass:24, ringLine:25,
} as const;
export function polar(angle:number,azimuth:number,radius=R){
  const rim=radius*Math.sin(angle);
  return new T.Vector3(rim*Math.cos(azimuth),rim*Math.sin(azimuth),radius*Math.cos(angle));
}

/** A surface of revolution joined vertex-for-vertex to the crown. */
export function lathe(b:HousingBuilder,shoulder:T.Vector3[],sides=shoulder.length,flat=false){
  let ring=shoulder,normals=ring.map(p=>p.clone().normalize());
  function turn(angle:number,role:number,offset=0,tilt=angle,crease=false){
    const circle=(latitude:number,r:number)=>Array.from({length:sides},(_,i)=>polar(latitude,TAU*i/sides,r));
    const next=circle(angle,R+offset),n=circle(tilt,1);
    const old=ring.length,left=crease?ring.map((_,i)=>polar(tilt,TAU*i/old,1)):normals;
    // Walk in azimuth order so different segment counts meet without T-junctions.
    let i=0,j=0;
    while(i<old||j<sides){
      const a=i%old,c=j%sides;
      if((j+1)*old<=(i+1)*sides){
        const d=(++j)%sides;b.triangle(ring[a],next[c],next[d],role,flat?undefined:left[a],flat?undefined:n[c],flat?undefined:n[d]);
      }else{
        const d=(++i)%old;b.triangle(ring[a],next[c],ring[d],role,flat?undefined:left[a],flat?undefined:n[c],flat?undefined:left[d]);
      }
    }
    ring=next;normals=n;
  }
  function finish(role:number){
    const pole=new T.Vector3(0,0,-R),back=new T.Vector3(0,0,-1);
    ring.forEach((p,i)=>{const j=(i+1)%ring.length;b.triangle(p,pole,ring[j],role,flat?undefined:normals[i],flat?undefined:back,flat?undefined:normals[j]);});
  }
  return {turn,finish};
}

export function sphereBack(b:HousingBuilder,shoulder:T.Vector3[],start:number,role:number,rows=8,sides=shoulder.length){
  const shell=lathe(b,shoulder,sides);
  for(let i=1;i<=rows;i++)shell.turn(start+(Math.PI-start)*i/(rows+1),role);
  shell.finish(role);
}

/** Sample a curved panel in local metres. Partial derivatives keep radius transitions smooth. */
export function panel(b:HousingBuilder,rows:number,cols:number,point:(u:number,v:number)=>T.Vector3,
  role:(column:number,row:number)=>number){
  const grid=Array.from({length:rows+1},(_,i)=>Array.from({length:cols+1},(_,j)=>{
    const u=i/rows,v=j/cols;
    const du=point(Math.min(1,u+.0001),v).sub(point(Math.max(0,u-.0001),v));
    const dv=point(u,Math.min(1,v+.0001)).sub(point(u,Math.max(0,v-.0001)));
    return {p:point(u,v),n:du.cross(dv).normalize()};
  }));
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
    const [a,d]=grid[i].slice(j,j+2),[c,e]=grid[i+1].slice(j,j+2),material=role(j,i);
    b.triangle(a.p,c.p,e.p,material,a.n,c.n,e.n);
    b.triangle(a.p,e.p,d.p,material,a.n,e.n,d.n);
  }
}

/** Low rounded button with a bevel and a flat crown. Its base sinks into the panel. */
export function rivet(b:HousingBuilder,angle:number,azimuth:number,width:number,offset:number,role:number,sides=8){
  const n=polar(angle,azimuth,1),centre=n.clone().multiplyScalar(R+offset);
  const x=new T.Vector3(-Math.sin(azimuth),Math.cos(azimuth),0),y=n.clone().cross(x);
  const ring=(r:number,h:number)=>Array.from({length:sides},(_,i)=>centre.clone()
    .addScaledVector(x,r*Math.cos(i*TAU/sides)).addScaledVector(y,r*Math.sin(i*TAU/sides)).addScaledVector(n,h));
  const base=ring(width,0),cap=ring(width*.69,width*.43);
  base.forEach((p,i)=>{const j=(i+1)%sides;b.face([p,base[j],cap[j],cap[i]],role);});
  b.face(cap,role);
}
