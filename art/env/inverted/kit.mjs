// Geometry kit for the hanging city, grown from the one of the sky isles: boxes, turned, swept and lofted shapes,
// and a light bake against the whole assembled place.
// COLOR_0 = pigment (square-root encoded) and own light. _META = kind, sway, bob group, seed.
import * as T from 'three';

export const KIND={concrete:0,steel:1,dark:2,glass:3,facade:4,roof:5,leaf:6,lamp:7,copper:8,timber:9,cloth:10,cable:11,bark:12,shaft:13};
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const lerp=(a,b,t)=>a+(b-a)*t;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export function seeded(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}

/** A pigment with its surface kind, own light (0..1) and how far the wind carries it (0..1). */
export const paint=(hex,kind='stone',light=0,sway=0)=>({hex,kind:KIND[kind],light,sway});

// ---- Value noise ---------------------------------------------------------------------
const hash3=(x,y,z)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2147483647)|0;h=Math.imul(h^h>>>13,1274126177);return ((h^h>>>16)>>>0)/4294967296;};
export function noise(x,y,z){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);let a=x-i,b=y-j,c=z-k;
  a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c);
  const l=(p,q,t)=>p+(q-p)*t,h=(p,q,r)=>hash3(i+p,j+q,k+r);
  return l(l(l(h(0,0,0),h(1,0,0),a),l(h(0,1,0),h(1,1,0),a),b),l(l(h(0,0,1),h(1,0,1),a),l(h(0,1,1),h(1,1,1),a),b),c);
}
export const fbm=(x,y,z)=>noise(x,y,z)*.55+noise(x*2.1+7,y*2.1,z*2.1)*.29+noise(x*4.3,y*4.3+3,z*4.3)*.16;

export class Kit {
  constructor(lod=0){this.lod=Number(lod);this.far=this.lod>0;this.pos=[];this.nor=[];this.col=[];this.meta=[];this.uv=[];this.tint=new T.Color();this.at=[];}
  /** Everything drawn inside `fn` is turned about Y and moved. */
  place(x,y,z,yaw,fn,scale=1){this.at.push([x,y,z,Math.cos(yaw),Math.sin(yaw),scale]);fn(this);this.at.pop();return this;}
  vertex(p,n,m,uv=[0,0],shade=1){
    for(let i=this.at.length-1;i>=0;i--){const [x,y,z,c,s,k]=this.at[i];p=[(p[0]*c+p[2]*s)*k+x,p[1]*k+y,(-p[0]*s+p[2]*c)*k+z];n=[n[0]*c+n[2]*s,n[1],-n[0]*s+n[2]*c];}
    if(m.rgb)this.tint.setRGB(...m.rgb);else this.tint.set(m.hex);
    this.pos.push(...p);this.nor.push(...n);this.col.push(this.tint.r*shade,this.tint.g*shade,this.tint.b*shade,m.light);
    this.meta.push(m.kind,m.sway??0,0,m.seed??0);this.uv.push(...uv);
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
  box(w,h,d,at,m,{bevel=.02,yaw=0,pitch=0,roll=0,bottom=false,taper=1}={}){
    const half=[w/2,h/2,d/2],b=this.far?0:Math.min(bevel,w*.3,h*.3,d*.3);
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=([x0,y0,z])=>{const x=x0*cr-y0*sr,y=x0*sr+y0*cr,v=y*cp-z*sp,r=y*sp+z*cp;return [x*cy+r*sy,v,-x*sy+r*cy];};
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
  // Vertical turning. `facet` keeps the crisp faces of dressed stone.
  lathe(profile,at,m,sides=12,{facet=false,turn=0,squash=1}={}){
    const n=this.far&&!facet?Math.max(5,Math.round(sides*.55)):sides;
    const p=(j,i)=>{const a=turn+2*Math.PI*i/n,[r,y]=profile[j];return [at[0]+r*Math.sin(a),at[1]+y,at[2]+r*Math.cos(a)*squash];};
    for(let j=0;j+1<profile.length;j++){
      const [r0,y0]=profile[j],[r1,y1]=profile[j+1],slope=[y1-y0,r0-r1];
      for(let i=0;i<n;i++){
        const ring=[p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i)],uv=[[r0*6.28*i/n,y0],[r0*6.28*(i+1)/n,y0],[r0*6.28*(i+1)/n,y1],[r0*6.28*i/n,y1]];
        if(facet){
          const a=turn+2*Math.PI*(i+.5)/n,out=[slope[0]*Math.sin(a),slope[1],slope[0]*Math.cos(a)];
          if(r0<1e-4)this.tri(ring[0],ring[2],ring[3],m,[uv[0],uv[2],uv[3]],out);
          else if(r1<1e-4)this.tri(ring[0],ring[1],ring[2],m,[uv[0],uv[1],uv[2]],out);
          else this.quad(...ring,m,uv,out);
          continue;
        }
        const normal=k=>{const a=turn+2*Math.PI*k/n;return unit([slope[0]*Math.sin(a),slope[1],slope[0]*Math.cos(a)]);};
        const v=[[ring[0],normal(i)],[ring[1],normal(i+1)],[ring[2],normal(i+1)],[ring[3],normal(i)]];
        const face=order=>{for(const k of order)this.vertex(v[k][0],v[k][1],m,uv[k]);};
        if(r0>1e-4)face([0,1,2]);
        if(r1>1e-4)face([0,2,3]);
      }
    }
    return this;
  }
  // A section carried along a path. Up stays vertical in the section plane.
  sweep(path,w,h,m,{sides=4,cap=true,lift=0,bottom=false,round=true}={}){
    const frames=path.map((p,i)=>{
      const d=unit(sub(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]));
      const side=unit(cross(d,Math.abs(d[1])>.96?[0,0,1]:[0,1,0])),up=cross(side,d);return {p,d,side,up};
    });
    const wide=k=>typeof w==='function'?w(k):w,tall=k=>typeof h==='function'?h(k):h;
    const ring=({p,side,up},k)=>{
      const W=wide(k),H=tall(k),at=(x,y)=>[0,1,2].map(i=>p[i]+side[i]*x+up[i]*(y+lift));
      if(sides===4){const b=this.far?0:Math.min(W,H)*.12;
        return b?[at(-W/2,0),at(-W/2,H-b),at(-W/2+b,H),at(W/2-b,H),at(W/2,H-b),at(W/2,0)]:[at(-W/2,0),at(-W/2,H),at(W/2,H),at(W/2,0)];}
      return Array.from({length:sides},(_,i)=>{const a=2*Math.PI*i/sides;return at(Math.sin(a)*W/2,H/2+Math.cos(a)*H/2);});
    };
    const rings=frames.map((f,i)=>ring(f,i/(frames.length-1))),n=rings[0].length,last=bottom||sides!==4?n:n-1;
    let run=0;
    for(let i=0;i+1<rings.length;i++){
      const next=run+Math.hypot(...sub(path[i+1],path[i])),k=(i+.5)/(rings.length-1);
      const axis=[0,1,2].map(j=>(frames[i].p[j]+frames[i+1].p[j])/2+frames[i].up[j]*(tall(k)/2+lift));
      for(let j=0;j<last;j++){
        const a=rings[i][j],b=rings[i][(j+1)%n],c=rings[i+1][(j+1)%n],d=rings[i+1][j],uv=[[run,j/n],[run,(j+1)/n],[next,(j+1)/n],[next,j/n]];
        const mid=[0,1,2].map(q=>(a[q]+b[q]+c[q]+d[q])/4);
        if(sides===4||!round){this.quad(a,b,c,d,m,uv,sub(mid,axis));continue;}
        // Round sections shade smoothly.
        const centre=q=>add(frames[q].p,frames[q].up,tall(q/(rings.length-1))/2+lift);
        const out=[[a,i],[b,i],[c,i+1],[d,i+1]].map(([v,q])=>unit(sub(v,centre(q))));
        const flip=dot(cross(sub(b,a),sub(c,a)),sub(mid,axis))<0,q=[a,b,c,d];
        for(const o of flip?[[0,2,1],[0,3,2]]:[[0,1,2],[0,2,3]])for(const e of o)this.vertex(q[e],out[e],m,uv[e]);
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
  // Flat outline in the XY plane, with optional openings, pushed along Z, then turned about Y.
  slab(points,depth,at,m,{yaw=0,bevel=0,holes=[],faces=[-1,1]}={}){
    const b=this.far?0:bevel,co=Math.cos(yaw),si=Math.sin(yaw);
    const put=([x,y],z)=>[at[0]+x*co+z*si,at[1]+y,at[2]-x*si+z*co],turn=(x,y,z)=>[x*co+z*si,y,-x*si+z*co];
    const V=p=>new T.Vector2(...p),area=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p[0]*q[1]-q[0]*p[1];},0);
    // Offsetting along corner bisectors keeps concave outlines clean.
    const offset=(r,d)=>r.map((p,i)=>{
      const a=r[(i+r.length-1)%r.length],c=r[(i+1)%r.length],n=(u,v)=>{const l=Math.hypot(v[0]-u[0],v[1]-u[1])||1;return [-(v[1]-u[1])/l,(v[0]-u[0])/l];};
      const n0=n(a,p),n1=n(p,c),k=d*Math.sign(area(r))/Math.max(.35,1+n0[0]*n1[0]+n0[1]*n1[1]);return [p[0]+(n0[0]+n1[0])*k,p[1]+(n0[1]+n1[1])*k];
    });
    const inset=offset(points,b),opened=holes.map(h=>offset(h,-b)),flat=[...inset,...opened.flat()];
    const shape=T.ShapeUtils.triangulateShape(inset.map(V),opened.map(h=>h.map(V)));
    for(const s of faces)for(const t of shape)this.tri(...t.map(i=>put(flat[i],s*depth/2)),m,t.map(i=>flat[i]),turn(0,0,s));
    const walls=(r,ins,sign)=>{
      const S=Math.sign(area(r))*sign;
      for(let i=0;i<r.length;i++){
        const j=(i+1)%r.length,dx=r[j][0]-r[i][0],dy=r[j][1]-r[i][1],l=Math.hypot(dx,dy)||1,out=turn(dy*S/l,-dx*S/l,0),z=depth/2-b;
        this.quad(put(r[i],-z),put(r[j],-z),put(r[j],z),put(r[i],z),m,[[0,-z],[l,-z],[l,z],[0,z]],out);
        if(b)for(const s of faces)this.quad(put(r[i],s*z),put(r[j],s*z),put(ins[j],s*depth/2),put(ins[i],s*depth/2),m,undefined,out.map((v,k)=>v+turn(0,0,s)[k]));
      }
    };
    walls(points,inset,1);holes.forEach((h,i)=>walls(h,opened[i],-1));
    return this;
  }
  /** Walls through outlines at rising heights: rings = [[y, [[x,z],…]],…], every outline with the same corner count.
   *  uv runs in metres round the outline and up from `foot`. */
  loft(rings,m,{at=[0,0,0],smooth=false,foot=0,skip=()=>false,scale=1}={}){
    const n=rings[0][1].length,mid=o=>o.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0]);
    for(let j=0;j+1<rings.length;j++){
      const [y0,a]=rings[j],[y1,b]=rings[j+1],ca=mid(a),cb=mid(b);let run=0;
      for(let i=0;i<n;i++){
        const k=(i+1)%n,next=run+Math.hypot(a[k][0]-a[i][0],a[k][1]-a[i][1]);
        const q=[[a[i],y0],[a[k],y0],[b[k],y1],[b[i],y1]].map(([p,y])=>[p[0]+at[0],y+at[1],p[1]+at[2]]);
        const uv=[[run*scale,y0-foot],[next*scale,y0-foot],[next*scale,y1-foot],[run*scale,y1-foot]],e=[(a[i][0]+a[k][0])/2-ca[0],0,(a[i][1]+a[k][1])/2-ca[1]];
        run=next;if(skip(i,j))continue;
        if(!smooth){this.quad(...q,m,uv,e);continue;}
        const out=[[a[i],ca],[a[k],ca],[b[k],cb],[b[i],cb]].map(([p,c])=>unit([p[0]-c[0],0,p[1]-c[1]]));
        const flip=dot(cross(sub(q[1],q[0]),sub(q[2],q[0])),e)<0;
        for(const o of flip?[[0,2,1],[0,3,2]]:[[0,1,2],[0,2,3]])for(const v of o)this.vertex(q[v],out[v],m,uv[v]);
      }
    }
    return this;
  }
  /** Flat cap over an outline (or the ring between two outlines). `up` = 1 or -1. uv is the place on the plane. */
  cap(outline,y,m,{at=[0,0,0],up=1,inner}={}){
    const P=p=>[p[0]+at[0],y+at[1],p[1]+at[2]],n=outline.length,out=[0,up,0];
    if(inner)for(let i=0;i<n;i++){const k=(i+1)%n;this.quad(P(outline[i]),P(outline[k]),P(inner[k]),P(inner[i]),m,[outline[i],outline[k],inner[k],inner[i]],out);}
    else for(let i=1;i+1<n;i++)this.tri(P(outline[0]),P(outline[i]),P(outline[i+1]),m,[outline[0],outline[i],outline[i+1]],out);
    return this;
  }
  /** Append a finished indexed mesh: {pos,nor,index} with one paint or a paint per vertex. */
  mesh({pos,nor,index},m,uv=(p)=>[p[0],p[2]]){
    for(const i of index){const p=[pos[i*3],pos[i*3+1],pos[i*3+2]],n=[nor[i*3],nor[i*3+1],nor[i*3+2]],q=typeof m==='function'?m(p,n):m;this.vertex(p,n,q,uv(p,n));}
    return this;
  }
  get triangles(){return this.pos.length/9;}
  /** Shared vertices, ready for the expander in src/environments/inverted/world.ts. */
  build(){
    const keys=new Map(),index=[],out={pos:[],nor:[],col:[],meta:[],uv:[]},n=this.pos.length/3,byte=v=>Math.round(clamp(v)*255);
    for(let i=0;i<n;i++){
      const p=this.pos.slice(i*3,i*3+3),N=this.nor.slice(i*3,i*3+3).map(v=>Math.round(clamp(v,-1,1)*127));
      const c=[0,1,2].map(k=>byte(Math.sqrt(Math.max(0,this.col[i*4+k]))));c.push(byte(this.col[i*4+3]));
      const m=[this.meta[i*4],byte(this.meta[i*4+1]),this.meta[i*4+2],byte(this.meta[i*4+3])],u=this.uv.slice(i*2,i*2+2).map(v=>Math.round(clamp(v,-255,255)*128));
      const key=p.map(v=>v.toFixed(4))+'|'+N+'|'+c+'|'+m+'|'+u;
      let at=keys.get(key);
      if(at===undefined){at=keys.size;keys.set(key,at);out.pos.push(...p);out.nor.push(...N);out.col.push(...c);out.meta.push(...m);out.uv.push(...u);}
      index.push(at);
    }
    return {...out,index,count:keys.size};
  }
}

// ---- Light ---------------------------------------------------------------------------

/** Flat bounding hierarchy over all opaque triangles of the place. */
export class Hierarchy {
  constructor(tris){
    const n=tris.length/9;this.p=new Float32Array(n*9);const order=Uint32Array.from({length:n},(_,i)=>i),centre=new Float32Array(n*3);
    for(let i=0;i<n;i++)for(let k=0;k<3;k++)centre[i*3+k]=(tris[i*9+k]+tris[i*9+3+k]+tris[i*9+6+k])/3;
    const box=[],link=[];
    const split=(from,to)=>{
      const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],me=link.length/2;
      for(let i=from;i<to;i++)for(let v=0;v<9;v++){const x=tris[order[i]*9+v],k=v%3;if(x<lo[k])lo[k]=x;if(x>hi[k])hi[k]=x;}
      box.push(...lo,...hi);link.push(0,0);
      if(to-from<5){link[me*2]=-1-from;link[me*2+1]=to;return me;}
      const c0=[1e9,1e9,1e9],c1=[-1e9,-1e9,-1e9];for(let i=from;i<to;i++)for(let k=0;k<3;k++){const x=centre[order[i]*3+k];if(x<c0[k])c0[k]=x;if(x>c1[k])c1[k]=x;}
      const size=c1.map((v,k)=>v-c0[k]),axis=size.indexOf(Math.max(...size));
      order.subarray(from,to).sort((a,b)=>centre[a*3+axis]-centre[b*3+axis]);
      const mid=(from+to)>>1;split(from,mid);link[me*2]=1;link[me*2+1]=split(mid,to);return me;
    };
    split(0,n);this.box=Float32Array.from(box);this.link=Int32Array.from(link);
    for(let i=0;i<n;i++)this.p.set(tris.subarray?tris.subarray(order[i]*9,order[i]*9+9):tris.slice(order[i]*9,order[i]*9+9),i*9);
    this.stack=new Int32Array(96);
  }
  /** Nearest hit distance, or the first one found when `any` is set. */
  trace(ox,oy,oz,dx,dy,dz,limit,any=false){
    const {box,link,p,stack}=this,ix=1/(dx||1e-9),iy=1/(dy||1e-9),iz=1/(dz||1e-9);let top=0,best=limit;stack[top++]=0;
    while(top){
      const node=stack[--top],b=node*6;
      let a=(box[b]-ox)*ix,c=(box[b+3]-ox)*ix,t0=Math.min(a,c),t1=Math.max(a,c);
      a=(box[b+1]-oy)*iy;c=(box[b+4]-oy)*iy;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));
      a=(box[b+2]-oz)*iz;c=(box[b+5]-oz)*iz;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));
      if(t1<Math.max(t0,0)||t0>best)continue;
      const l=link[node*2];
      if(l>0){stack[top++]=link[node*2+1];stack[top++]=node+1;continue;}
      for(let i=-1-l;i<link[node*2+1];i++){
        const s=i*9,ax=p[s],ay=p[s+1],az=p[s+2],e1x=p[s+3]-ax,e1y=p[s+4]-ay,e1z=p[s+5]-az,e2x=p[s+6]-ax,e2y=p[s+7]-ay,e2z=p[s+8]-az;
        const hx=dy*e2z-dz*e2y,hy=dz*e2x-dx*e2z,hz=dx*e2y-dy*e2x,det=e1x*hx+e1y*hy+e1z*hz;if(Math.abs(det)<1e-10)continue;
        const f=1/det,qx=ox-ax,qy=oy-ay,qz=oz-az,u=f*(qx*hx+qy*hy+qz*hz);if(u<0||u>1)continue;
        const rx=qy*e1z-qz*e1y,ry=qz*e1x-qx*e1z,rz=qx*e1y-qy*e1x,v=f*(dx*rx+dy*ry+dz*rz);if(v<0||u+v>1)continue;
        const t=f*(e2x*rx+e2y*ry+e2z*rz);if(t>.004&&t<best){best=t;if(any)return t;}
      }
    }
    return best;
  }
}
const spiral=n=>Array.from({length:n},(_,i)=>{const u=(i+.5)/n,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
const basis=n=>{const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n));return [a,cross(n,a)];};
export function lightBaker(world,{sun,moon,lamps}){
  const cones=[sun,moon].map(d=>{d=unit(d);const [a,b]=basis(d);return [d,a,b];}),dome=spiral(22),soft=spiral(6);
  const seen=(cone,o,spread,count=6)=>{const [d,a,b]=cone;let s=0;for(let i=0;i<count;i++){const [x,y]=soft[i],q=unit(add(add(d,a,x*spread),b,y*spread));s+=world.trace(...o,...q,170,true)>=170;}return s/count;};
  /** Bytes: sun, moon, open sky, lamp light. */
  return (p,n,{reach=2.2,lift=.02,spread=.022,leaf=false,rays=dome.length}={})=>{
    const o=add(p,n,lift),[a,b]=basis(n);let open=0;
    for(let i=0;i<rays;i++){const [x,y,z]=dome[Math.floor(i*dome.length/rays)],d=add(add(n.map(v=>v*z),a,x),b,y);open+=Math.sqrt(world.trace(...o,...d,reach)/reach);}
    let warm=0;
    for(const l of lamps){
      const to=sub(l.at,p),q=dot(to,to),r=l.reach??9;if(q>r*r)continue;
      const len=Math.sqrt(q),d=to.map(v=>v/len),face=(dot(n,d)+(leaf?.7:.12))/(leaf?1.7:1.12);if(face<=0)continue;
      if(world.trace(...o,...d,Math.max(.01,len-(l.clear??.45)),true)<len-(l.clear??.45)-.001)continue;
      warm+=(l.power??1)*face/(1+.32*q)*(1-smooth(r*.55,r,len));
    }
    const lit=cone=>leaf||dot(n,cone[0])>-.25?seen(cone,o,spread):0;
    return [lit(cones[0]),lit(cones[1]),open/rays,Math.min(1,Math.sqrt(warm*.5))].map(v=>Math.round(clamp(v)*255));
  };
}

/** Outlines on the plan. */
export const rect=(w,d,x=0,z=0)=>[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];
export const chamfer=(w,d,c,x=0,z=0)=>[[-w/2+c,-d/2],[w/2-c,-d/2],[w/2,-d/2+c],[w/2,d/2-c],[w/2-c,d/2],[-w/2+c,d/2],[-w/2,d/2-c],[-w/2,-d/2+c]].map(p=>[p[0]+x,p[1]+z]);
export const circle=(r,n,x=0,z=0,turn=0)=>Array.from({length:n},(_,i)=>{const a=turn+i/n*Math.PI*2;return [x+r*Math.sin(a),z+r*Math.cos(a)];});

/** Where a placement carries a point and a normal; `hang` turns it head down first. The same law runs in world.ts. */
export function carrier({x,y,z,yaw=0,scale=1,hang=false}){
  const c=Math.cos(yaw),s=Math.sin(yaw),h=hang?-1:1,turn=(a,b,d)=>{b*=h;d*=h;return [a*c+d*s,b,-a*s+d*c];};
  return {point:(a,b,d)=>{const q=turn(a*scale,b*scale,d*scale);return [q[0]+x,q[1]+y,q[2]+z];},normal:(a,b,d)=>turn(a,b,d)};
}
