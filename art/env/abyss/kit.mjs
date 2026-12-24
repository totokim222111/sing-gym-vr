// Geometry kit for the undersea station: chamfered blocks, lathes, lofts, rods and nested transforms.
// Started as a copy of the ringworld kit. Everything is modelled in place, so light can be baked per vertex.
import * as T from 'three';

/** Surface kinds read by the runtime shaders: 0-15 station.ts, 16-31 reef.ts, 32-47 life.ts. */
export const KIND={rib:0,metal:1,rubber:2,lamp:3,screen:4,canvas:5,panel:6,grille:7,room:8,leaf:9,glass:10,plain:11,window:12,
  rock:16,coral:17,flesh:18,wood:19,rust:20,sponge:21,brain:22,blade:23,
  whale:32,fish:33,turtle:34,jelly:35};
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const paint=(hex,kind='panel',light=0)=>({hex,kind:KIND[kind],light});
export const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k],len=a=>Math.hypot(...a),lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function seeded(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}
const hash3=(x,y,z)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2147483647)|0;h=Math.imul(h^h>>>13,1274126177);return ((h^h>>>16)>>>0)/4294967296;};
/** Smooth value noise, 0 to 1. */
export function noise(x,y,z=0){
  const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z),f=t=>t*t*(3-2*t),u=f(x-X),v=f(y-Y),w=f(z-Z);let s=0;
  for(let i=0;i<8;i++)s+=hash3(X+(i&1),Y+(i>>1&1),Z+(i>>2))*(i&1?u:1-u)*(i&2?v:1-v)*(i&4?w:1-w);
  return s;
}
export const fbm=(x,y,z=0,n=4)=>{let s=0,a=.5,t=0;for(let i=0;i<n;i++){s+=a*noise(x,y,z);t+=a;a*=.5;x=x*2.03+7.1;y=y*2.03+3.7;z=z*2.03+1.3;}return s/t;};

export class Kit {
  /** `lod` 0: at arm's length, 1: across the yard, 2: at the end of the walk. */
  constructor(lod=0){this.lod=lod;this.flex=0;this.lamp=[];this.pos=[];this.nor=[];this.col=[];this.mat=[];this.uv=[];this.tint=new T.Color();}
  vertex(p,n,m,uv=[0,0]){
    // `flex` (0 to 1) bends with the swell; it travels in the channel that carries lamp light indoors.
    this.lamp.push(typeof this.flex==='function'?this.flex(p):this.flex);
    if(m.rgb){this.tint.r=m.rgb[0];this.tint.g=m.rgb[1];this.tint.b=m.rgb[2];}else this.tint.set(m.hex);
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
  /** Round bar with shared normals along a bent path. `radius` may depend on the way run (0 to 1). */
  tube(points,radius,m,sides=8,caps=[true,true]){
    if(this.lod)sides=Math.max(3,Math.round(sides*(this.lod>1?.5:.75)));
    let last;
    const rings=points.map((p,i)=>{
      const d=unit(sub(points[Math.min(points.length-1,i+1)],points[Math.max(0,i-1)]));
      let u=last?unit(sub(last,d.map(v=>v*dot(last,d)))):unit(cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0]));last=u;
      const v=cross(u,d),r=typeof radius==='function'?radius(i/(points.length-1)):radius;
      return Array.from({length:sides},(_,j)=>{const a=2*Math.PI*j/sides;return p.map((c,q)=>c+(u[q]*Math.cos(a)+v[q]*Math.sin(a))*r);});
    });
    return this.loft(rings,m,{caps,crease:sides>5?.55:.2});
  }
  /** Rings of points joined into a skin. Edges sharper than `crease` (a cosine) stay crisp. `chart(i,j,u)` overrides the metres. */
  loft(rings,paint,{caps=[true,true],crease=.76,chart}={}){
    const n=rings[0].length,cells=[],mid=r=>r.reduce((s,p)=>add(s,p),[0,0,0]).map(v=>v/n),pick=typeof paint==='function'?paint:()=>paint,turn=[];
    for(let i=0;i+1<rings.length;i++){
      const a=rings[i],b=rings[i+1],c=mid(a),axis=unit(sub(mid(b),c));let area=0;
      for(let j=0;j<n;j++)area+=dot(cross(sub(a[j],c),sub(a[(j+1)%n],c)),axis)+dot(cross(sub(b[j],mid(b)),sub(b[(j+1)%n],mid(b))),axis);
      turn.push(area<0?-1:1);
      cells.push(a.map((p,j)=>{
        const q=a[(j+1)%n],r=b[(j+1)%n],s=b[j],face=cross(sub(r,p),sub(s,q)),out=cross(add(sub(q,p),sub(r,s)),axis).map(v=>v*turn[i]);
        return len(face)<1e-9?null:unit(dot(face,out)<0?face.map(v=>-v):face);
      }));
    }
    let run=0;
    for(let i=0;i+1<rings.length;i++){
      const next=run+len(sub(mid(rings[i+1]),mid(rings[i])));let around=0;
      for(let j=0;j<n;j++){
        const own=cells[i][j],a=rings[i][j],b=rings[i][(j+1)%n],wide=Math.max(len(sub(b,a)),len(sub(rings[i+1][(j+1)%n],rings[i+1][j])));
        if(own){
          const corner=(di,dj)=>{
            let sum=[0,0,0];
            for(const y of [i+di-1,i+di])for(const x of [j+dj-1,j+dj]){const c=cells[y]?.[(x+n)%n];if(c&&dot(c,own)>crease)sum=add(sum,c);}
            return [rings[i+di][(j+dj)%n],unit(sum),chart?chart(i+di,j+dj):[di?next:run,around+dj*wide]];
          };
          const q=[corner(0,0),corner(0,1),corner(1,1),corner(1,0)],m=pick(i,j);
          for(const order of [[0,1,2],[0,2,3]]){
            const face=cross(sub(q[order[1]][0],q[order[0]][0]),sub(q[order[2]][0],q[order[0]][0]));
            if(len(face)<1e-9)continue;
            for(const v of dot(face,own)<0?[order[0],order[2],order[1]]:order)this.vertex(q[v][0],q[v][1],m,q[v][2]);
          }
        }
        around+=wide;
      }
      run=next;
    }
    for(const [end,on] of caps.entries()){
      if(!on)continue;
      const i=end?rings.length-1:0,ring=rings[i],axis=unit(sub(mid(rings[end?i:1]),mid(rings[end?i-1:0]))).map(v=>end?v:-v),m=pick(end?i-1:0,-1);
      const u=unit(sub(ring[1],ring[0])),v=cross(axis,u),flat=ring.map(p=>new T.Vector2(dot(p,u),dot(p,v)));
      for(const t of T.ShapeUtils.triangulateShape(flat,[]))this.tri(...t.map(j=>ring[j]),m,t.map(j=>flat[j].toArray()),axis);
    }
    return this;
  }
  /** Indexed surface with smooth normals. `paint(p,n)` may choose the material per vertex. */
  surface(points,index,paint,{uv=()=>[0,0],up}={}){
    const nor=points.map(()=>[0,0,0]);
    for(let i=0;i<index.length;i+=3){
      const [a,b,c]=index.slice(i,i+3),f=cross(sub(points[b],points[a]),sub(points[c],points[a]));
      for(const v of [a,b,c])nor[v]=add(nor[v],f);
    }
    const n=nor.map(unit),q=points.map((p,i)=>typeof paint==='function'?paint(p,n[i],i):paint);
    for(const i of index)this.vertex(points[i],n[i],q[i],uv(points[i],i));
    return this;
  }
  /** The same thing on both sides of the lane. */
  both(make){
    make(this);const from=this.pos.length/3;make(this);
    for(let i=from;i<this.pos.length/3;i++){this.pos[i*3]*=-1;this.nor[i*3]*=-1;}
    for(let i=from;i<this.pos.length/3;i+=3)for(const [list,size] of [[this.pos,3],[this.nor,3],[this.col,3],[this.mat,2],[this.uv,2],[this.lamp,1]])
      for(let c=0;c<size;c++){const a=(i+1)*size+c,b=(i+2)*size+c;[list[a],list[b]]=[list[b],list[a]];}
    return this;
  }
  /** Copy another kit in with a rigid move and an even scale; `squash` flattens it first. `tint(rgb)` may change its pigment. */
  stamp(kit,{at=[0,0,0],yaw=0,pitch=0,roll=0,scale=1,squash=1,tint}={}){
    const from=this.pos.length/3;
    for(const key of ['pos','nor','col','mat','uv','lamp'])for(let i=0;i<kit[key].length;i++)this[key].push(kit[key][i]);
    const m=new T.Matrix4().compose(new T.Vector3(...at),new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')),new T.Vector3(scale,scale*squash,scale));
    const turn=new T.Matrix3().getNormalMatrix(m),v=new T.Vector3();
    for(let i=from;i<this.pos.length/3;i++){
      v.fromArray(this.pos,i*3).applyMatrix4(m).toArray(this.pos,i*3);v.fromArray(this.nor,i*3).applyMatrix3(turn).normalize().toArray(this.nor,i*3);
      if(tint){const c=tint(this.col.slice(i*3,i*3+3));for(let k=0;k<3;k++)this.col[i*3+k]=c[k];}
    }
    return this;
  }
}
