// Geometry kit for the ice station: chamfered blocks, lathes, sweeps, tubes and nested transforms.
// Started as a copy of the palace kit. Everything is modelled in place, so light can be baked per vertex.
import * as T from 'three';

/** Surface kinds read by the runtime shader (scenery.ts). */
export const KIND={panel:0,metal:1,rubber:2,window:3,lamp:4,solar:5,foil:6,core:7,cable:8,flag:9,dish:10};
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const paint=(hex,kind='panel',light=0)=>({hex,kind:KIND[kind],light});

export class Kit {
  /** `lod` 0: at arm's length, 1: across the yard, 2: at the end of the walk. */
  constructor(lod=0){this.lod=lod;this.pos=[];this.nor=[];this.col=[];this.mat=[];this.uv=[];this.tint=new T.Color();}
  vertex(p,n,m,uv=[0,0]){
    this.tint.set(m.hex);
    this.pos.push(...p);this.nor.push(...n);this.col.push(this.tint.r,this.tint.g,this.tint.b);
    this.mat.push(m.kind,m.light);this.uv.push(...uv);
  }
  tri(a,b,c,m,uv=[[0,0],[0,0],[0,0]],outside){
    let n=unit(cross(sub(b,a),sub(c,a)));
    if(outside&&dot(n,outside)<0){[b,c]=[c,b];uv=[uv[0],uv[2],uv[1]];n=n.map(v=>-v);}
    this.vertex(a,n,m,uv[0]);this.vertex(b,n,m,uv[1]);this.vertex(c,n,m,uv[2]);
  }
  // Corners in ring order. `outside` fixes the winding.
  quad(a,b,c,d,m,uv=[[0,0],[1,0],[1,1],[0,1]],outside){
    this.tri(a,b,c,m,[uv[0],uv[1],uv[2]],outside);this.tri(a,c,d,m,[uv[0],uv[2],uv[3]],outside);
  }
  box(w,h,d,at,m,{bevel=.02,yaw=0,pitch=0,bottom=false,taper=1}={}){
    const half=[w/2,h/2,d/2],b=this.lod>1||(this.lod&&Math.min(w,h,d)<.24)?0:Math.min(bevel,w*.3,h*.3,d*.3);
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const turn=([x,y,z])=>{const v=y*cp-z*sp,r=y*sp+z*cp;return [x*cy+r*sy,v,-x*sy+r*cy];};
    const place=p=>{const k=p[1]>0?taper:1,q=turn([p[0]*k,p[1],p[2]*k]);return [q[0]+at[0],q[1]+at[1],q[2]+at[2]];};
    const point=(axis,s,t,u)=>{const p=[0,0,0];p[axis]=s*half[axis];p[(axis+1)%3]=t*(half[(axis+1)%3]-b);p[(axis+2)%3]=u*(half[(axis+2)%3]-b);return p;};
    for(let axis=0;axis<3;axis++)for(const s of [-1,1]){
      if(axis===1&&s<0&&!bottom)continue;
      const out=[0,0,0];out[axis]=s;
      const ring=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([t,u])=>point(axis,s,t,u));
      const [i,j]=axis===0?[2,1]:axis===1?[0,2]:[0,1];
      this.quad(...ring.map(place),m,ring.map(p=>[p[i],p[j]]),turn(out));
    }
    if(!b)return this;
    for(let axis=0;axis<3;axis++){
      const e=(axis+1)%3,f=(axis+2)%3;
      for(const s of [-1,1])for(const t of [-1,1]){
        if((axis===1||e===1)&&(axis===1?s:t)<0&&!bottom)continue;
        const p=(onAxis,u)=>{const v=[0,0,0];v[axis]=s*(half[axis]-(onAxis?0:b));v[e]=t*(half[e]-(onAxis?b:0));v[f]=u*(half[f]-b);return v;};
        const out=[0,0,0];out[axis]=s;out[e]=t;
        this.quad(...[p(true,-1),p(true,1),p(false,1),p(false,-1)].map(place),m,undefined,turn(out));
      }
    }
    for(const s of [-1,1])for(const t of [-1,1])for(const u of [-1,1]){
      if(t<0&&!bottom)continue;
      const c=[s*half[0],t*half[1],u*half[2]],q=(i)=>c.map((v,k)=>k===i?v:v-Math.sign(v)*b);
      this.tri(place(q(0)),place(q(1)),place(q(2)),m,undefined,turn([s,t,u]));
    }
    return this;
  }
  // Vertical turning. `sides` with `facet` keeps the crisp octagonal faces of dressed stone.
  lathe(profile,at,m,sides=12,{facet=false,turn=0,squash=1,smooth=true}={}){
    const n=this.lod&&!facet?Math.max(5,Math.round(sides*(this.lod>1?.6:.8))):sides;
    const p=(j,i)=>{const a=turn+2*Math.PI*i/n,[r,y]=profile[j];return [at[0]+r*Math.sin(a),at[1]+y,at[2]+r*Math.cos(a)*squash];};
    for(let j=0;j+1<profile.length;j++){
      const [r0,y0]=profile[j],[r1,y1]=profile[j+1],slope=[y1-y0,r0-r1];
      for(let i=0;i<n;i++){
        const ring=[p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i)];
        if(facet||!smooth){
          const a=turn+2*Math.PI*(i+.5)/n,out=[slope[0]*Math.sin(a),slope[1],slope[0]*Math.cos(a)];
          if(r0<1e-4)this.tri(ring[0],ring[2],ring[3],m,undefined,out);
          else if(r1<1e-4)this.tri(ring[0],ring[1],ring[2],m,undefined,out);
          else this.quad(...ring,m,undefined,out);
          continue;
        }
        const normal=k=>{const a=turn+2*Math.PI*k/n;return unit([slope[0]*Math.sin(a),slope[1],slope[0]*Math.cos(a)]);};
        const v=[[ring[0],normal(i),[i/n,y0]],[ring[1],normal(i+1),[(i+1)/n,y0]],[ring[2],normal(i+1),[(i+1)/n,y1]],[ring[3],normal(i),[i/n,y1]]];
        const face=order=>{for(const k of order)this.vertex(v[k][0],v[k][1],m,v[k][2]);};
        if(r0>1e-4)face([0,1,2]);
        if(r1>1e-4)face([0,2,3]);
      }
    }
    return this;
  }
  // Rectangular or round section carried along a path. Up stays vertical in the section plane.
  sweep(path,w,h,m,{sides=4,cap=true,lift=0,bottom=false}={}){
    const frames=path.map((p,i)=>{
      const d=unit(sub(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]));
      const side=unit(cross(d,[0,1,0])),up=cross(side,d);return {p,d,side,up};
    });
    const ring=({p,side,up},k)=>{
      const wide=typeof w==='function'?w(k):w,tall=typeof h==='function'?h(k):h;
      const at=(x,y)=>[0,1,2].map(i=>p[i]+side[i]*x+up[i]*(y+lift));
      if(sides===4){const b=this.lod?0:Math.min(wide,tall)*.12;
        return b?[at(-wide/2,0),at(-wide/2,tall-b),at(-wide/2+b,tall),at(wide/2-b,tall),at(wide/2,tall-b),at(wide/2,0)]
          :[at(-wide/2,0),at(-wide/2,tall),at(wide/2,tall),at(wide/2,0)];}
      return Array.from({length:sides},(_,i)=>{const a=2*Math.PI*i/sides;return at(Math.sin(a)*wide/2,tall/2+Math.cos(a)*tall/2);});
    };
    const rings=frames.map((f,i)=>ring(f,i/(frames.length-1)));
    const n=rings[0].length,last=bottom||sides!==4?n:n-1;
    let run=0;
    for(let i=0;i+1<rings.length;i++){
      const next=run+Math.hypot(...sub(path[i+1],path[i]));
      for(let j=0;j<last;j++){
        const a=rings[i][j],b=rings[i][(j+1)%n],c=rings[i+1][(j+1)%n],d=rings[i+1][j];
        const mid=[0,1,2].map(k=>(a[k]+b[k]+c[k]+d[k])/4),axis=[0,1,2].map(k=>(frames[i].p[k]+frames[i+1].p[k])/2+frames[i].up[k]*((typeof h==='function'?h(0):h)/2+lift));
        this.quad(a,b,c,d,m,[[run,0],[run,1],[next,1],[next,0]],sub(mid,axis));
      }
      run=next;
    }
    if(cap)for(const [k,s] of [[0,-1],[rings.length-1,1]])for(let j=1;j+1<n;j++)
      this.tri(rings[k][0],rings[k][j],rings[k][j+1],m,undefined,frames[k].d.map(v=>v*s));
    return this;
  }
  // Smooth curved sheet. fn(u,v) returns a point, uv(u,v) its metres; `outside` orients it.
  sheet(fn,nu,nv,m,uv,outside){
    const e=.004,normal=(u,v)=>{
      const u0=Math.max(0,u-e),u1=Math.min(1,u+e),v0=Math.max(0,v-e),v1=Math.min(1,v+e);
      const n=unit(cross(sub(fn(u1,v),fn(u0,v)),sub(fn(u,v1),fn(u,v0))));
      return dot(n,outside)<0?n.map(x=>-x):n;
    };
    const at=(i,j)=>{const u=i/nu,v=j/nv;return [fn(u,v),normal(u,v),uv(u,v)];};
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
      const q=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
      for(const order of [[0,1,2],[0,2,3]]){
        const face=cross(sub(q[order[1]][0],q[order[0]][0]),sub(q[order[2]][0],q[order[0]][0]));
        if(Math.hypot(...face)<1e-7)continue;
        const o=dot(face,q[order[0]][1])<0?[order[0],order[2],order[1]]:order;
        for(const k of o)this.vertex(q[k][0],q[k][1],m,q[k][2]);
      }
    }
    return this;
  }
  // Flat outline in the XY plane pushed along Z, then turned about Y.
  slab(points,depth,at,m,{yaw=0,bevel=0}={}){
    const b=this.lod>1?0:bevel,co=Math.cos(yaw),si=Math.sin(yaw);
    const centre=points.reduce((s,p)=>[s[0]+p[0]/points.length,s[1]+p[1]/points.length],[0,0]);
    const inset=points.map(([x,y])=>{const dx=centre[0]-x,dy=centre[1]-y,l=Math.hypot(dx,dy)||1;return [x+dx/l*b,y+dy/l*b];});
    const put=([x,y],z)=>[at[0]+x*co+z*si,at[1]+y,at[2]-x*si+z*co],turn=(x,y,z)=>[x*co+z*si,y,-x*si+z*co];
    const shape=T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[]);
    for(const s of [-1,1])for(const t of shape)this.tri(...t.map(i=>put(inset[i],s*depth/2)),m,t.map(i=>inset[i]),turn(0,0,s));
    const area=points.reduce((s,p,i)=>{const q=points[(i+1)%points.length];return s+p[0]*q[1]-q[0]*p[1];},0);
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length,dx=points[j][0]-points[i][0],dy=points[j][1]-points[i][1];
      const out=turn(dy*Math.sign(area),-dx*Math.sign(area),0),z=depth/2-b;
      this.quad(put(points[i],-z),put(points[j],-z),put(points[j],z),put(points[i],z),m,undefined,out);
      if(b)for(const s of [-1,1])this.quad(put(points[i],s*z),put(points[j],s*z),put(inset[j],s*depth/2),put(inset[i],s*depth/2),m,undefined,[out[0],out[1],out[2]].map((v,k)=>v+turn(0,0,s*Math.hypot(dx,dy))[k]));
    }
    return this;
  }
  /** Straight rod with smooth sides. `r1` tapers the far end. */
  rod(a,b,r,m,{sides=6,cap=false,r1=r}={}){
    sides=Math.min(sides,this.lod>1?3:this.lod?(r<.03?3:r<.09?5:7):14);
    const d=unit(sub(b,a)),u=unit(cross(Math.abs(d[1])>.95?[1,0,0]:[0,1,0],d)),v=cross(d,u),l=Math.hypot(...sub(b,a));
    const n=i=>{const t=2*Math.PI*i/sides;return [0,1,2].map(k=>u[k]*Math.sin(t)+v[k]*Math.cos(t));};
    const at=(c,q,w)=>[0,1,2].map(k=>c[k]+q[k]*w);
    for(let i=0;i<sides;i++){
      const p=n(i),q=n(i+1),ring=[[at(a,p,r),p,[0,i/sides]],[at(a,q,r),q,[0,(i+1)/sides]],[at(b,q,r1),q,[l,(i+1)/sides]],[at(b,p,r1),p,[l,i/sides]]];
      for(const o of [[0,1,2],[0,2,3]])for(const k of o)this.vertex(ring[k][0],ring[k][1],m,ring[k][2]);
      if(cap){this.tri(b,at(b,p,r1),at(b,q,r1),m,undefined,d);this.tri(a,at(a,p,r),at(a,q,r),m,undefined,d.map(x=>-x));}
    }
    return this;
  }
  /** Bent pipe or cable: straight runs that share their elbows. */
  pipe(path,r,m,sides=6){for(let i=0;i+1<path.length;i++)this.rod(path[i],path[i+1],r,m,{sides});return this;}
  /** Run `make` and move everything it added: roll about Z, pitch about X, yaw about Y, then the offset. */
  put({at=[0,0,0],yaw=0,pitch=0,roll=0,scale=1},make){
    const from=this.pos.length;make(this);
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=(a,i,k)=>{
      const x=a[i]*cr-a[i+1]*sr,y=a[i]*sr+a[i+1]*cr,z=a[i+2],v=y*cp-z*sp,w=y*sp+z*cp;
      a[i]=(x*cy+w*sy)*k;a[i+1]=v*k;a[i+2]=(-x*sy+w*cy)*k;
    };
    for(let i=from;i<this.pos.length;i+=3){
      turn(this.pos,i,scale);turn(this.nor,i,1);for(let k=0;k<3;k++)this.pos[i+k]+=at[k];
    }
    return this;
  }
  get triangles(){return this.pos.length/9;}
}
