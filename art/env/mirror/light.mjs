// Normals, sky occlusion, sun and moon shadows and fire light for the finished set.
import {clamp,cross,dot,noise,sub,unit} from './kit.mjs';

/** Flat bounding hierarchy over a triangle soup. */
export class Rays {
  constructor(pos){
    const n=pos.length/9;this.p=Float32Array.from(pos);this.order=Uint32Array.from({length:n},(_,i)=>i);
    this.mid=new Float32Array(n*3);for(let i=0;i<n;i++)for(let k=0;k<3;k++)this.mid[i*3+k]=(pos[i*9+k]+pos[i*9+3+k]+pos[i*9+6+k])/3;
    this.box=[];this.link=[];this.split(0,n);
    this.box=Float32Array.from(this.box);this.link=Int32Array.from(this.link);this.stack=new Int32Array(96);
    // Leaves read consecutive triangles.
    const q=new Float32Array(this.p.length);this.order.forEach((t,i)=>q.set(this.p.subarray(t*9,t*9+9),i*9));this.p=q;
  }
  split(from,to){
    const id=this.link.length/2,lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],p=this.p;
    for(let i=from;i<to;i++){const o=this.order[i]*9;for(let v=0;v<9;v++){const x=p[o+v],k=v%3;if(x<lo[k])lo[k]=x;if(x>hi[k])hi[k]=x;}}
    this.box.push(...lo,...hi);this.link.push(0,0);
    if(to-from<=4){this.link[id*2]=from;this.link[id*2+1]=-(to-from);return id;}
    const size=hi.map((v,k)=>v-lo[k]),axis=size.indexOf(Math.max(...size)),c=this.mid;
    this.order.subarray(from,to).sort((a,b)=>c[a*3+axis]-c[b*3+axis]);
    const half=(from+to)>>1;this.split(from,half);this.link[id*2]=this.split(half,to);this.link[id*2+1]=1;return id;
  }
  /** Distance to the nearest hit, or `limit`. `any` stops at the first one. */
  cast(ox,oy,oz,dx,dy,dz,limit,any=false){
    const ix=1/(dx||1e-9),iy=1/(dy||1e-9),iz=1/(dz||1e-9),{box:b,link:l,p,stack:s}=this;let n=0,best=limit;s[n++]=0;
    while(n){
      const id=s[--n],o=id*6;
      let a=(b[o]-ox)*ix,c=(b[o+3]-ox)*ix,t0=Math.min(a,c),t1=Math.max(a,c);
      a=(b[o+1]-oy)*iy;c=(b[o+4]-oy)*iy;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));
      a=(b[o+2]-oz)*iz;c=(b[o+5]-oz)*iz;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));
      if(t1<0||t0>t1||t0>best)continue;
      const e=l[id*2+1];
      if(e>0){s[n++]=l[id*2];s[n++]=id+1;continue;}
      for(let t=l[id*2],end=t-e;t<end;t++){
        const q=t*9,ax=p[q],ay=p[q+1],az=p[q+2],ux=p[q+3]-ax,uy=p[q+4]-ay,uz=p[q+5]-az,vx=p[q+6]-ax,vy=p[q+7]-ay,vz=p[q+8]-az;
        const hx=dy*vz-dz*vy,hy=dz*vx-dx*vz,hz=dx*vy-dy*vx,det=ux*hx+uy*hy+uz*hz;if(det>-1e-10&&det<1e-10)continue;
        const f=1/det,qx=ox-ax,qy=oy-ay,qz=oz-az,u=f*(qx*hx+qy*hy+qz*hz);if(u<0||u>1)continue;
        const rx=qy*uz-qz*uy,ry=qz*ux-qx*uz,rz=qx*uy-qy*ux,v=f*(dx*rx+dy*ry+dz*rz);if(v<0||u+v>1)continue;
        const h=f*(vx*rx+vy*ry+vz*rz);if(h>.004&&h<best){best=h;if(any)return best;}
      }
    }
    return best;
  }
}

/** Smooth across shallow folds, crisp across sharp ones. Returns one normal per corner. */
export function normals(pos,crease){
  const n=pos.length/3,key=new Map(),at=new Int32Array(n),face=new Float32Array(n),lists=[];
  for(let i=0;i<n;i++){const k=Math.round(pos[i*3]*2000)+','+Math.round(pos[i*3+1]*2000)+','+Math.round(pos[i*3+2]*2000);
    let j=key.get(k);if(j===undefined){j=lists.length;key.set(k,j);lists.push([]);}at[i]=j;lists[j].push(i/3|0);}
  const F=[];for(let t=0;t<n/3;t++){const p=i=>[pos[t*9+i*3],pos[t*9+i*3+1],pos[t*9+i*3+2]];F.push(cross(sub(p(1),p(0)),sub(p(2),p(0))));}
  const U=F.map(unit),out=new Float32Array(n*3);
  for(let i=0;i<n;i++){const t=i/3|0,limit=Math.cos(crease[i]);let s=[0,0,0];
    for(const o of lists[at[i]])if(dot(U[t],U[o])>=limit)for(let k=0;k<3;k++)s[k]+=F[o][k];
    out.set(unit(s),i*3);}
  return out;
}

const hemi=Array.from({length:40},(_,i)=>{const u=(i+.5)/40,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
/** Open sky above a surface: 0 is a closed crack, 1 is free. */
export function openness(world,p,n,reach=5,count=40){
  const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n)),b=cross(n,a),o=[p[0]+n[0]*.025,p[1]+n[1]*.025,p[2]+n[2]*.025];let sum=0;
  for(let i=0;i<count;i++){const [x,y,z]=hemi[Math.floor(i*40/count)];
    const dx=a[0]*x+b[0]*y+n[0]*z,dy=a[1]*x+b[1]*y+n[1]*z,dz=a[2]*x+b[2]*y+n[2]*z;
    const t=world.cast(o[0],o[1],o[2],dx,dy,dz,reach)/reach;sum+=Math.sqrt(t);}
  return sum/count;
}
/** Share of the sun's (or moon's) disk that reaches a point, softened a little. */
export function sunlight(world,p,n,dir,count=5,soft=.017,lift=.03){
  const a=unit(cross([0,1,0],dir)),b=cross(dir,a);let sum=0;
  const turn=noise(p[0]*41,p[1]*41,p[2]*41)*6.28;
  for(let i=0;i<count;i++){const r=soft*Math.sqrt((i+.5)/count)*(count>1?1:0),t=turn+i*2.4,x=r*Math.cos(t),y=r*Math.sin(t);
    const d=[dir[0]+a[0]*x+b[0]*y,dir[1]+a[1]*x+b[1]*y,dir[2]+a[2]*x+b[2]*y];
    if(world.cast(p[0]+n[0]*lift,p[1]+n[1]*lift,p[2]+n[2]*lift,...d,140,true)>=140)sum++;}
  return sum/count;
}
/** Shadowed light of the fires: [{at, power, reach}]. */
export function firelight(world,p,n,fires){
  let sum=0;
  for(const {at,power,reach} of fires){
    const d=sub(at,p),q=dot(d,d);if(q>reach*reach)continue;
    const l=Math.sqrt(q),u=[d[0]/l,d[1]/l,d[2]/l],face=(dot(n,u)+.12)/1.12;if(face<=0)continue;
    const fall=(1-q/(reach*reach))**2;
    if(l>.45&&world.cast(p[0]+n[0]*.03,p[1]+n[1]*.03,p[2]+n[2]*.03,...u,l-.42,true)<l-.42)continue;
    sum+=power*face*fall/(.6+q);
  }
  return clamp(sum);
}
