// Stone-carving kit for the desert set: turned drums, chipped blocks, coursed masonry and
// free sculpture (signed distances, meshed and thinned). Everything is a triangle soup of
// {position, pigment, kind, chart}; normals, light and shadow are baked by light.mjs.
import {MeshoptSimplifier} from 'meshoptimizer';
await MeshoptSimplifier.ready;

/** Surface kinds read by src/environments/ruins/stone.ts. */
export const KIND={stone:0,ashlar:1,relief:2,cloth:3,wood:4,clay:5,glow:6,leaf:7,bronze:8,fresh:9};
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const mix=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
export function rng(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}

const hash=(x,y,z)=>{let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
/** Smooth value noise in 0..1. */
export function noise(x,y,z=0){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);let a=x-i,b=y-j,c=z-k;
  a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c);
  const p=(u,v,w)=>hash(i+u,j+v,k+w);
  return lerp(lerp(lerp(p(0,0,0),p(1,0,0),a),lerp(p(0,1,0),p(1,1,0),a),b),lerp(lerp(p(0,0,1),p(1,0,1),a),lerp(p(0,1,1),p(1,1,1),a),b),c);
}
export const fbm=(x,y,z=0)=>.55*noise(x,y,z)+.28*noise(x*2.1+5,y*2.1+1,z*2.1+7)+.17*noise(x*4.3+2,y*4.3+9,z*4.3+3);

/** Linear pigments. Every block mixes its own from the quarry's three beds. */
const TAN=[.47,.315,.195],RUST=[.40,.222,.132],CREAM=[.585,.435,.292];
export const FRESH=[.70,.52,.345],MORTAR=[.23,.150,.095];
export function pigment(random,warm=.35){
  const t=random(),base=t<warm?mix(TAN,RUST,random()*.85):mix(TAN,CREAM,random()*.8);
  return mul(base,.86+random()*.26);
}

/** Yaw, pitch, roll in degrees, then a move. */
export function pose(at=[0,0,0],yaw=0,pitch=0,roll=0,scale=1){
  const r=Math.PI/180,[cy,sy,cp,sp,cr,sr]=[Math.cos(yaw*r),Math.sin(yaw*r),Math.cos(pitch*r),Math.sin(pitch*r),Math.cos(roll*r),Math.sin(roll*r)];
  return ([x,y,z])=>{
    x*=scale;y*=scale;z*=scale;
    let a=x*cr-y*sr,b=x*sr+y*cr;const c=b*cp-z*sp,d=b*sp+z*cp;
    return [a*cy+d*sy+at[0],c+at[1],-a*sy+d*cy+at[2]];
  };
}
export const chain=(...f)=>p=>f.reduceRight((q,g)=>g(q),p);

export class Soup {
  constructor(){this.pos=[];this.col=[];this.kind=[];this.uv=[];this.crease=[];this.move=p=>p;this.angle=.80;}
  /** Everything built inside `make` lands at this pose. */
  at(move,make){const last=this.move;this.move=p=>last(move(p));make(this);this.move=last;return this;}
  tri(a,b,c,m,uv){
    for(const p of [a,b,c])this.pos.push(...this.move(p));
    for(let i=0;i<3;i++){const k=m.col3?m.col3[i]:m.col;this.col.push(k[0],k[1],k[2]);this.kind.push(m.kind??0);this.uv.push(...(uv?uv[i]:m.uv??[0,0]));this.crease.push(m.crease??this.angle);}
  }
  quad(a,b,c,d,m,uv){
    this.tri(a,b,c,m,uv&&[uv[0],uv[1],uv[2]]);this.tri(a,c,d,m.col4?{...m}:m,uv&&[uv[0],uv[2],uv[3]]);
  }
  /** Quad wound to face `out`. */
  face(a,b,c,d,m,out,uv){
    if(dot(cross(sub(b,a),sub(c,a)),out)<0)this.quad(a,d,c,b,m,uv&&[uv[0],uv[3],uv[2],uv[1]]);else this.quad(a,b,c,d,m,uv);
  }
  get triangles(){return this.pos.length/9;}

  /** Box whose arrises are worn back by a different amount everywhere. */
  block(w,h,d,at,m,{wear=.05,cells=[1,1,1],seed=0,bottom=false,top=true,skew=0,hide='',chip=10}={}){
    if(Math.max(...cells)<2)return this.dressed(w,h,d,at,m,{wear,seed,bottom,top,hide,chip});
    const half=[w/2,h/2,d/2],lines=half.map((s,k)=>{
      const b=Math.min(wear*1.9,s*.42),n=cells[k],list=[-s];for(let i=0;i<=n;i++)list.push(lerp(-s+b,s-b,i/n));list.push(s);return list;});
    const worn=p=>{
      const n=noise(p[0]*2.3+seed,p[1]*2.3+seed*1.7,p[2]*2.3-seed),f=noise(p[0]*.8-seed,p[1]*.8,p[2]*.8+seed*2);
      const r=Math.min(wear*(.25+1.1*n+3.2*Math.max(0,f-.62)*2.6),Math.min(...half)*.8);
      const c=p.map((v,k)=>clamp(v,-half[k]+r,half[k]-r)),q=sub(p,c),l=Math.hypot(...q);
      const out=l>1e-6?add(c,mul(q,r/l)):p.slice();
      const dent=wear*.35*(noise(p[0]*3.7+seed,p[1]*3.7,p[2]*3.7)-.5);
      return [out[0]*(1-dent*.2)+skew*out[1],out[1],out[2]*(1-dent*.2)].map((v,k)=>v+at[k]);
    };
    for(let axis=0;axis<3;axis++)for(const s of [-1,1]){
      if(axis===1&&(s<0?!bottom:!top))continue;
      if(hide.includes('xyz'[axis]+(s<0?'-':'+')))continue;
      const e=(axis+1)%3,f=(axis+2)%3,E=lines[e],F=lines[f];
      const p=(i,j)=>{const v=[0,0,0];v[axis]=s*half[axis];v[e]=E[i];v[f]=F[j];return worn(v);};
      for(let i=0;i+1<E.length;i++)for(let j=0;j+1<F.length;j++){
        const a=p(i,j),b=p(i+1,j),c=p(i+1,j+1),g=p(i,j+1);
        if(s>0)this.quad(a,b,c,g,m);else this.quad(a,g,c,b,m);
      }
    }
    return this;
  }
  /** The same block for walls and distance: six faces, broken arrises, one facet a corner. */
  dressed(w,h,d,at,m,{wear,seed,bottom,top,hide,chip}){
    const half=[w/2,h/2,d/2],flat=wear<.012,skip=(axis,s)=>axis===1&&(s<0?!bottom:!top)||hide.includes('xyz'[axis]+(s<0?'-':'+'));
    const point=(axis,c)=>{ // Corner `c` as the face across `axis` sees it.
      const n=noise(c[0]*1.7+seed,c[1]*1.9+seed*1.3,c[2]*2.1-seed),r=Math.min(wear*(.22+.75*n+Math.max(0,n-.68)*chip),Math.min(...half)*.7);
      return c.map((s,k)=>s*(half[k]-(k===axis?0:r))+at[k]);};
    for(let axis=0;axis<3;axis++){const e=(axis+1)%3,f=(axis+2)%3,put=(s,t,u)=>{const c=[0,0,0];c[axis]=s;c[e]=t;c[f]=u;return c;};
      for(const s of [-1,1]){if(skip(axis,s))continue;const q=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([t,u])=>point(axis,put(s,t,u)));if(s>0)this.quad(...q,m);else this.quad(q[0],q[3],q[2],q[1],m);}
      if(flat)continue;
      for(const s of [-1,1])for(const t of [-1,1]){if(skip(axis,s)||skip(e,t))continue;
        const a=put(s,t,-1),b=put(s,t,1),out=[0,0,0];out[axis]=s;out[e]=t;this.face(point(axis,a),point(axis,b),point(e,b),point(e,a),m,out);}
    }
    if(!flat)for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){if(skip(0,x)||skip(1,y)||skip(2,z))continue;
      const c=[x,y,z],[a,b,g]=[0,1,2].map(k=>point(k,c));if(x*y*z>0)this.tri(a,b,g,m);else this.tri(a,g,b,m);}
    return this;
  }
  /** Plain box for timber and distant blocks; chart in metres per face. */
  bar(w,h,d,at,m,{bottom=true,taper=1}={}){
    const x=w/2,y=h/2,z=d/2,t=taper,P=(i,j,k)=>[at[0]+i*x*(j>0?t:1),at[1]+j*y,at[2]+k*z*(j>0?t:1)];
    const f=(a,b,c,e,out,u,v)=>this.face(a,b,c,e,m,out,m.kind===1?[[0,0],[u,0],[u,v],[0,v]]:undefined);
    for(const s of [-1,1]){
      f(P(-1,-1,s),P(1,-1,s),P(1,1,s),P(-1,1,s),[0,0,s],w,h);f(P(s,-1,-1),P(s,-1,1),P(s,1,1),P(s,1,-1),[s,0,0],d,h);
      if(s>0||bottom)f(P(-1,s,-1),P(1,s,-1),P(1,s,1),P(-1,s,1),[0,s,0],w,d);
    }
    return this;
  }
  /** Round bar between two points. */
  rod(a,b,r,m,sides=5,r1=r){
    const d=unit(sub(b,a)),s=unit(cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0])),u=cross(s,d);
    const at=(p,i,q)=>{const t=2*Math.PI*i/sides;return add(p,add(mul(s,q*Math.cos(t)),mul(u,q*Math.sin(t))));};
    for(let i=0;i<sides;i++){const t=2*Math.PI*(i+.5)/sides;
      this.face(at(a,i,r),at(a,i+1,r),at(b,i+1,r1),at(b,i,r1),m,add(mul(s,Math.cos(t)),mul(u,Math.sin(t))));}
    return this;
  }
  /** Surface of revolution with a free radius: rows of [y, radius], `shape(angle, y, r, row)`. */
  turned(rows,sides,m,{shape=(a,y,r)=>[r*Math.sin(a),y,r*Math.cos(a)],cap=true,base=false,centre}={}){
    const ring=rows.map(([y,r],j)=>Array.from({length:sides},(_,i)=>shape(2*Math.PI*i/sides,y,r,j)));
    const paint=j=>typeof m==='function'?m(j):m;
    for(let j=0;j+1<ring.length;j++)for(let i=0;i<sides;i++){
      const k=(i+1)%sides;this.quad(ring[j][i],ring[j][k],ring[j+1][k],ring[j+1][i],paint(j));
    }
    const close=(r,up,mat)=>{const c=centre&&up?centre:mul(r.reduce((s,p)=>add(s,p),[0,0,0]),1/r.length);
      for(let i=0;i<sides;i++){const k=(i+1)%sides;if(up)this.tri(r[i],r[k],c,mat);else this.tri(r[k],r[i],c,mat);}};
    if(cap)close(ring.at(-1),true,paint(ring.length-1));if(base)close(ring[0],false,paint(0));
    return this;
  }
  /** Coursed wall between two plan points. `top(u)` cuts it off; every block is real. */
  masonry(from,to,thick,top,{block=[1.35,.62],y0=-1.2,seed=1,wear=.035,fine=true,batter=0,gap=()=>false,random=rng(seed*77+5),warm=.35,offset=.025}={}){
    const d=[to[0]-from[0],to[1]-from[1]],L=Math.hypot(...d),ux=d[0]/L,uz=d[1]/L,H=block[1];
    const solid=new Map(),rows=[];
    for(let r=0,y=y0;r<40;r++){
      const h=H*(.86+.28*hash(r,seed,3)),cuts=[];let u=-block[0]*hash(r,seed,9);
      while(u<L){const e=u+block[0]*(.72+.62*hash(r,cuts.length,seed));cuts.push([Math.max(0,u),Math.min(L,e)]);u=e;}
      rows.push({y,h,cuts:cuts.filter(([a,b])=>b-a>.12)});y+=h;
    }
    const there=(u,y)=>y<top(u)&&!gap(u,y)&&u>=0&&u<=L;
    rows.forEach((row,r)=>row.cuts.forEach(([a,b],i)=>solid.set(r+','+i,there((a+b)/2,row.y+row.h*.6))));
    const up=(r,a,b)=>rows[r+1]?.cuts.every(([c,e],i)=>e<=a+.05||c>=b-.05||solid.get((r+1)+','+i))??false;
    // Mortar core: a closed dark box 7 cm inside each run of stones, so no daylight shows through a joint.
    rows.forEach((row,r)=>{for(let i=0;i<row.cuts.length;i++){
      if(!solid.get(r+','+i))continue;let j=i;while(solid.get(r+','+(j+1)))j++;
      const a=row.cuts[i][0]+.07,b=row.cuts[j][1]-.07;i=j;
      const above=rows[r+1]?.cuts.some(([c,e],n)=>e>a&&c<b&&solid.get((r+1)+','+n)),low=row.y-.03,high=row.y+row.h+(above?.02:-.07),m=(a+b)/2;
      this.at(pose([from[0]+ux*m,(low+high)/2,from[1]+uz*m],-Math.atan2(uz,ux)*180/Math.PI),k=>k.bar(b-a,high-low,thick-batter*(row.y-y0)*2-.10,[0,0,0],{col:MORTAR}));
    }});
    rows.forEach((row,r)=>row.cuts.forEach(([a,b],i)=>{
      if(!solid.get(r+','+i))return;
      const m={col:pigment(random,warm),uv:[random(),0]},w=b-a-.018,t=thick-batter*(row.y-y0)*2,mid=(a+b)/2;
      const shift=(random()-.5)*2*offset,loose=!up(r,a,b),turn=loose&&fine?(random()-.5)*2.5:0;
      this.at(pose([from[0]+ux*mid-uz*shift,row.y+row.h/2,from[1]+uz*mid+ux*shift],-Math.atan2(uz,ux)*180/Math.PI+turn,0,loose?(random()-.5)*1:0),k=>{
        const left=i>0&&solid.get(r+','+(i-1)),right=i+1<row.cuts.length&&solid.get(r+','+(i+1));
        k.block(w,row.h-.016,t,[0,0,0],m,{chip:2,wear:wear*(loose?.9:.55),seed:r*7+i+seed*13,top:loose,cells:fine?[1,1,1]:[0,0,0].map(()=>1),hide:(left?'x-':'')+(right?'x+':'')});
      });
    }));
    return this;
  }
  /** Mesh a signed distance field and thin it. `tint(p,n)` may repaint the result. */
  sculpt(field,lo,hi,cell,target,m,{tint,error=.02,kind,sharp=false}={}){
    const n=lo.map((v,k)=>Math.ceil((hi[k]-v)/cell)+1),[X,Y,Z]=n,val=new Float32Array(X*Y*Z);
    for(let k=0,o=0;k<Z;k++)for(let j=0;j<Y;j++)for(let i=0;i<X;i++,o++)val[o]=field([lo[0]+i*cell,lo[1]+j*cell,lo[2]+k*cell]);
    const at=new Int32Array(X*Y*Z).fill(-1),pos=[],idx=[],step=[1,X,X*Y];
    const corner=[0,1,X,X+1,X*Y,X*Y+1,X*Y+X,X*Y+X+1],edges=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
    for(let k=0;k+1<Z;k++)for(let j=0;j+1<Y;j++)for(let i=0;i+1<X;i++){
      const o=i+X*(j+Y*k);let s=[0,0,0],c=0;const hits=[];
      for(const [a,b] of edges){const p=val[o+corner[a]],q=val[o+corner[b]];if(p<0===q<0)continue;
        const t=p/(p-q);for(let e=0;e<3;e++)s[e]+=lerp(a>>e&1,b>>e&1,t);if(sharp)hits.push([0,1,2].map(e=>lerp(a>>e&1,b>>e&1,t)));c++;}
      if(!c)continue;
      if(sharp){ // Slide the vertex onto the planes that cross this cell, so carved edges stay edges.
        const w=[lo[0]+i*cell,lo[1]+j*cell,lo[2]+k*cell],e=.004,N=hits.map(h=>{const p=h.map((v,a)=>w[a]+v*cell),f=field(p);
          return unit([0,1,2].map(a=>{const q=[...p];q[a]+=e;return field(q)-f;}));});
        const x=s.map(v=>v/c);
        for(let t=0;t<24;t++){const m=[0,0,0];hits.forEach((h,a)=>{const r=dot(N[a],sub(h,x));for(let e=0;e<3;e++)m[e]+=N[a][e]*r;});for(let e=0;e<3;e++)x[e]+=m[e]/c*1.4;}
        s=x.map(v=>clamp(v,-.05,1.05)*c);
      }
      at[o]=pos.length/3;pos.push(lo[0]+(i+s[0]/c)*cell,lo[1]+(j+s[1]/c)*cell,lo[2]+(k+s[2]/c)*cell);
    }
    for(let k=1;k+1<Z;k++)for(let j=1;j+1<Y;j++)for(let i=1;i+1<X;i++){
      const o=i+X*(j+Y*k);
      for(let e=0;e<3;e++){
        const a=val[o]<0,b=val[o+step[e]]<0;if(a===b)continue;
        const u=step[(e+1)%3],v=step[(e+2)%3],q=[at[o-u-v],at[o-v],at[o],at[o-u]];if(q.some(x=>x<0))continue;
        if(a)idx.push(q[0],q[1],q[2],q[0],q[2],q[3]);else idx.push(q[0],q[2],q[1],q[0],q[3],q[2]);
      }
    }
    const P=new Float32Array(pos),[index]=MeshoptSimplifier.simplify(new Uint32Array(idx),P,3,Math.min(idx.length,target*3),error,[]);
    const get=i=>[P[i*3],P[i*3+1],P[i*3+2]],paint=p=>tint?tint(p):m.col;
    for(let i=0;i<index.length;i+=3){const [a,b,c]=[get(index[i]),get(index[i+1]),get(index[i+2])];
      this.tri(a,b,c,{...m,kind:kind??m.kind,col3:[paint(a),paint(b),paint(c)]});}
    return this;
  }
}

// ---- Distance shapes -----------------------------------------------------------------
export const S={
  ball:(p,c,r)=>{ // Ellipsoid, exact enough near its surface.
    const q=sub(p,c),k0=Math.hypot(q[0]/r[0],q[1]/r[1],q[2]/r[2]),k1=Math.hypot(q[0]/r[0]**2,q[1]/r[1]**2,q[2]/r[2]**2);
    return k1<1e-6?-Math.min(...r):k0*(k0-1)/k1;},
  box:(p,c,h,r=0)=>{const q=[0,1,2].map(k=>Math.abs(p[k]-c[k])-h[k]+r);
    return Math.hypot(...q.map(v=>Math.max(v,0)))+Math.min(Math.max(...q),0)-r;},
  limb:(p,a,b,r0,r1=r0)=>{const ab=sub(b,a),ap=sub(p,a),t=clamp(dot(ap,ab)/dot(ab,ab));return Math.hypot(...sub(ap,mul(ab,t)))-lerp(r0,r1,t);},
  plane:(p,c,n)=>dot(sub(p,c),n),
  join:(a,b,k=.12)=>{const h=clamp(.5+.5*(b-a)/k);return lerp(b,a,h)-k*h*(1-h);},
  cut:(a,b,k=.03)=>{const h=clamp(.5-.5*(b+a)/k);return lerp(a,-b,h)+k*h*(1-h);},
};
