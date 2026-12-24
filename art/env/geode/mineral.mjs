// Everything the cavern grows from: triangle soups, cut agate fields, flagstones, boulders and quartz.
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const len=a=>Math.hypot(a[0],a[1],a[2]);
export const unit=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const lerp=(a,b,t)=>a+(b-a)*t;
export const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export const hash=(i,j,k=0)=>{let h=Math.imul(i|0,374761393)^Math.imul(j|0,668265263)^Math.imul((k*1000)|0,1274126177);h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;h=Math.imul(h,2246822519);return ((h^(h>>>13))>>>0)/4294967296;};
export const noise=(x,y,k=0)=>{
  const i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j,u=s*s*(3-2*s),v=t*t*(3-2*t);
  return lerp(lerp(hash(i,j,k),hash(i+1,j,k),u),lerp(hash(i,j+1,k),hash(i+1,j+1,k),u),v);
};
export const noise3=(p,s,k=0)=>{const z=p[2]*s,f=Math.floor(z),t=z-f;return lerp(noise(p[0]*s,p[1]*s,k+(f&63)*7.1),noise(p[0]*s,p[1]*s,k+((f+1)&63)*7.1),t*t*(3-2*t));};
export const linear=hex=>[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
/** Thickness of the agate rind. Above 0 is host rock, below -RIND the open druse. Repeated in stone.ts. */
export const RIND=1.3;

/** Host rock, agate, flags, timber and iron. `info` = kind, own light, occlusion, seed. */
export class Soup {
  constructor(){this.pos=[];this.nor=[];this.col=[];this.info=[];this.band=[];this.ground=[];}
  v(p,n,c,kind,emit,ao,seed,band){this.pos.push(p[0],p[1],p[2]);this.nor.push(n[0],n[1],n[2]);this.col.push(c[0],c[1],c[2]);this.info.push(kind,emit,ao,seed);this.band.push(band);}
  tri(a,b,c,na,nb,nc,m,bands=[2,2,2],ao=[1,1,1]){
    const s=m.seed??0,k=m.kind??0,e=m.emit??0;
    const [ra,rb,rc]=m.each??[m.rgb,m.rgb,m.rgb];
    this.v(a,na,ra,k,e,ao[0],s,bands[0]);this.v(b,nb,rb,k,e,ao[1],s,bands[1]);this.v(c,nc,rc,k,e,ao[2],s,bands[2]);this.ground.push(m.ground?1:0);
  }
  /** Flat triangle, wound to face `out`. */
  flat(a,b,c,out,m,bands=[2,2,2]){
    let n=unit(cross(sub(b,a),sub(c,a)));
    if(dot(n,out)<0){[b,c]=[c,b];n=n.map(v=>-v);bands=[bands[0],bands[2],bands[1]];}
    this.tri(a,b,c,n,n,n,m,bands);
  }
  /** A model from the block kit, turned, scaled and set down. */
  place(kit,{at=[0,0,0],yaw=0,scale=1,pitch=0,roll=0}={}){
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=(x,y,z)=>{[x,y]=[x*cr-y*sr,x*sr+y*cr];[y,z]=[y*cp-z*sp,y*sp+z*cp];return [x*cy+z*sy,y,-x*sy+z*cy];};
    for(let t=0;t<kit.pos.length/9;t++){
      const P=[0,1,2].map(v=>{const o=(t*3+v)*3;return add(turn(kit.pos[o]*scale,kit.pos[o+1]*scale,kit.pos[o+2]*scale),at);}),N=[0,1,2].map(v=>{const o=(t*3+v)*3;return turn(kit.nor[o],kit.nor[o+1],kit.nor[o+2]);});
      // Rods and sweeps do not all wind the same way; the normals know which side is out.
      const out=dot(cross(sub(P[1],P[0]),sub(P[2],P[0])),add(add(N[0],N[1]),N[2]))<0?[0,2,1]:[0,1,2];
      for(const v of out){const i=t*3+v;this.v(P[v],N[v],kit.col.slice(i*3,i*3+3),kit.mat[i*2],kit.mat[i*2+1],1,3,2);}
      this.ground.push(0);
    }
  }
  get triangles(){return this.ground.length;}
}

const STONE=['#4a464b','#524d50','#403d44','#575052','#46444c','#5a5550','#3d3a40'].map(linear);
export function stone(r,warm=0){const a=STONE[Math.floor(clamp(r,0,.999)*7)],w=linear('#6b5a48');return a.map((v,i)=>lerp(v,w[i],clamp(warm))*(.84+.32*((r*13.7)%1)));}

/** Voronoi cells of a jittered lattice, each pulled in by half a joint. */
export function cells({s,jitter=.17,gap=.03,seed=1,box:[x0,x1,z0,z1],stretch=1,mask=()=>true}){
  const point=(i,j)=>[(i+(j&1)/2)*s+(hash(i,j,seed)-.5)*2*jitter*s,(j*s*.866+(hash(i,j,seed+.5)-.5)*2*jitter*s)*stretch],list=[];
  for(let j=Math.floor(z0/s/.866/stretch);j<=z1/s/.866/stretch;j++)for(let i=Math.floor(x0/s)-1;i<=x1/s;i++){
    const c=point(i,j);if(c[0]<x0||c[0]>x1||c[1]<z0||c[1]>z1||!mask(c[0],c[1]))continue;
    const S=s*Math.max(1,stretch);let poly=[[-S,-S],[S,-S],[S,S],[-S,S]];
    for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++){
      if(!a&&!b)continue;
      const q=point(i+a,j+b),d=[q[0]-c[0],q[1]-c[1]],l=Math.hypot(...d),n=[d[0]/l,d[1]/l],h=l/2-gap/2,next=[];
      for(let k=0;k<poly.length;k++){
        const p=poly[k],r=poly[(k+1)%poly.length],u=p[0]*n[0]+p[1]*n[1]-h,v=r[0]*n[0]+r[1]*n[1]-h;
        if(u<=0)next.push(p);
        if(u<0!==v<0){const t=u/(u-v);next.push([p[0]+(r[0]-p[0])*t,p[1]+(r[1]-p[1])*t]);}
      }
      poly=next;
    }
    const kept=[];for(const p of poly){const l=kept.at(-1);if(!l||Math.hypot(p[0]-l[0],p[1]-l[1])>s*.14)kept.push(p);}
    if(kept.length>3&&Math.hypot(kept[0][0]-kept.at(-1)[0],kept[0][1]-kept.at(-1)[1])<s*.14)kept.pop();
    if(kept.length<4)continue;
    list.push({x:c[0],z:c[1],poly:kept,r:k=>hash(i,j,seed+7.3+k),seed:Math.floor(hash(i,j,seed+3)*32)});
  }
  return list;
}

/** Flagstone with a worn edge. An agate flag carries its growth bands inward from its own outline. */
export function flag(S,c,{y,foot=.34,bevel=.04,tilt=[0,0],rgb,agate=0,ground=true}){
  const n=c.poly.length,size=c.poly.reduce((m,p)=>m+Math.hypot(...p)/n,0),at=(i,s,h)=>{const [x,z]=c.poly[i%n];return [c.x+x*s,y+h+tilt[0]*x+tilt[1]*z,c.z+z*s];};
  const m={rgb,seed:c.seed,kind:agate?1:0,ground},side={rgb:rgb.map(v=>v*.8),seed:c.seed,kind:0,ground:false},k=1-bevel/size,edge=agate?-.04:2,deep=agate?-RIND*agate:2;
  for(let i=0;i<n;i++){
    const o=[c.poly[i][0]+c.poly[(i+1)%n][0],0,c.poly[i][1]+c.poly[(i+1)%n][1]];
    if(foot){S.flat(at(i,1,-bevel*.75-foot),at(i+1,1,-bevel*.75-foot),at(i+1,1,-bevel*.75),o,side);S.flat(at(i,1,-bevel*.75-foot),at(i+1,1,-bevel*.75),at(i,1,-bevel*.75),o,side);}
    if(bevel){const up=[o[0],size*2,o[2]];S.flat(at(i,1,-bevel*.75),at(i+1,1,-bevel*.75),at(i+1,k,0),up,m,[edge,edge,edge]);S.flat(at(i,1,-bevel*.75),at(i+1,k,0),at(i,k,0),up,m,[edge,edge,edge]);}
    if(agate)S.flat([c.x,y,c.z],at(i,bevel?k:1,0),at(i+1,bevel?k:1,0),[0,1,0],m,[deep,edge,edge]);
    else if(i>0&&i+1<n)S.flat(at(0,bevel?k:1,0),at(i,bevel?k:1,0),at(i+1,bevel?k:1,0),[0,1,0],m);
  }
}

/** Cut a convex solid by a half space. Faces are lists of points. */
function slice(faces,n,h){
  const next=[],rim=[];
  for(const f of faces){
    const g=[];
    for(let i=0;i<f.length;i++){
      const p=f[i],q=f[(i+1)%f.length],u=dot(p,n)-h,v=dot(q,n)-h;
      if(u<=0)g.push(p);
      if(u<0!==v<0){const t=u/(u-v),x=add(p,sub(q,p),t);g.push(x);rim.push(x);}
    }
    if(g.length>2)next.push(Object.assign(g,{tag:f.tag}));
  }
  if(rim.length>2){
    const m=rim.reduce((o,p)=>add(o,p,1/rim.length),[0,0,0]),x=unit(sub(rim[0],m)),z=cross(n,x);
    const ring=rim.map(p=>[Math.atan2(dot(sub(p,m),z),dot(sub(p,m),x)),p]).sort((p,q)=>p[0]-q[0]).filter((p,i,l)=>!i||len(sub(p[1],l[i-1][1]))>1e-5).map(p=>p[1]);
    if(ring.length>2)next.push(Object.assign(ring,{tag:n}));
  }
  return next;
}
const block=e=>{const faces=[];for(let a=0;a<3;a++)for(const g of [0,1]){const u=(a+1)%3,w=(a+2)%3;faces.push([[0,0],[1,0],[1,1],[0,1]].map(([p,q])=>{const v=[0,0,0];v[a]=e[a][g];v[u]=e[u][p];v[w]=e[w][q];return v;}));}return faces;};

/** Split boulder: a block cut by random planes, so every stone has its own facets. */
export function boulder(S,at,size,seed,rgb,{squash=.72,cuts=9,kind=0,band=2,yaw,low=-.6}={}){
  const r=k=>hash(seed,k,5.1),y=yaw??r(1)*6.28,c=Math.cos(y),s=Math.sin(y);
  let faces=block([[-1,1],[-.86,.86],[-.92,.92]]);
  for(let k=0;k<cuts;k++){const a=r(10+k)*6.28,h=k<3?.25+.7*r(30+k):r(30+k)*1.7-.75,l=Math.sqrt(Math.max(0,1-Math.min(1,h*h)));faces=slice(faces,unit([l*Math.cos(a),h,l*Math.sin(a)]),.66+.30*r(50+k));}
  const put=p=>[at[0]+size*(p[0]*c+p[2]*s),at[1]+size*squash*p[1],at[2]+size*(-p[0]*s+p[2]*c)],m={rgb,seed:Math.floor(r(2)*32),kind};
  for(const f of faces){
    const q=f.map(put),mid=q.reduce((o,p)=>add(o,p,1/q.length),[0,0,0]),out=sub(mid,at);
    if(mid[1]<at[1]+size*squash*low&&unit(out)[1]<-.85)continue;
    for(let i=1;i+1<q.length;i++)if(len(cross(sub(q[i],q[0]),sub(q[i+1],q[0])))>1e-5*size){
      // Worn corners: normals lean away from the middle of the stone.
      let t=[q[0],q[i],q[i+1]];if(dot(cross(sub(t[1],t[0]),sub(t[2],t[0])),out)<0)t=[t[0],t[2],t[1]];
      S.tri(...t,...t.map(p=>unit(sub(p,at))),m,[band,band,band]);
    }
  }
}

/** Quartz. Each corner stores its distance to four edges of its face, so the shader can draw exact bevels and look inside. */
export class Crystals {
  constructor(){this.pos=[];this.nor=[];this.col=[];this.edge=[];this.axis=[];this.owner=[];this.count=0;}
  get triangles(){return this.pos.length/9;}
}
const TILT=38.2*Math.PI/180;
/**
 * A hexagonal prism with uneven faces, a six-sided point with three leading faces, and a few chips.
 * `p` is the root, `dir` the axis, `r` the radius, `h` the height above the root.
 */
export function crystal(C,{p,dir,r,h,seed,rgb,milk=.5,double=false,chips=1,root=.12,flat=.8,simple=false}){
  const R=k=>hash(seed,k,9.7),y=unit(dir),x=unit(cross(Math.abs(y[1])>.9?[1,0,0]:[0,1,0],y)),z=cross(x,y),spin=R(1)*6.283,sag=r*(root+.6);
  let faces=block([[-3*r,3*r],[double?-h*1.2:-sag,h*1.4],[-3*r,3*r]]);
  const squeeze=lerp(1,flat,R(2)),ax=(R(3)-.5)*.5*r,az=(R(4)-.5)*.5*r;
  for(let k=0;k<6;k++){
    const a=spin+k*Math.PI/3,c=Math.cos(a),s=Math.sin(a),w=r*(.80+.32*R(10+k))*(k%3===0?squeeze:1);
    faces=slice(faces,unit([c,.012+.02*R(60+k),s]),w);
    if(simple&&k&1)continue;
    const n=[c*Math.cos(TILT),Math.sin(TILT),s*Math.cos(TILT)],lead=(k&1)?.10+.55*R(20+k):.12*R(20+k);
    faces=slice(faces,n,dot(n,[ax,h,az])-lead*r*Math.cos(TILT));
    if(double){const m=[n[0],-n[1],n[2]],o=(k&1)?.12*R(30+k):.10+.55*R(30+k);faces=slice(faces,m,dot(m,[-ax,-h,-az])-o*r*Math.cos(TILT));}
  }
  for(let k=0;k<chips;k++){const a=R(40+k)*6.283,e=.15+.8*R(44+k),n=unit([Math.cos(a),e,Math.sin(a)]);faces=slice(faces,n,dot(n,[ax,h,az])-r*(.10+.30*R(48+k)));}
  const local=v=>[p[0]+x[0]*v[0]+y[0]*v[1]+z[0]*v[2],p[1]+x[1]*v[0]+y[1]*v[1]+z[1]*v[2],p[2]+x[2]*v[0]+y[2]*v[1]+z[2]*v[2]],id=C.count++;
  const tone=.82+.36*R(5);
  for(const f of faces){
    if(!f.tag||(!double&&f.tag[1]<-.5))continue;
    // Points closer than a hair only make slivers.
    const q=[];for(const v of f)if(!q.length||len(sub(v,q.at(-1)))>r*.03)q.push(v);if(q.length>3&&len(sub(q[0],q.at(-1)))<r*.03)q.pop();if(q.length<3)continue;
    const N=f.tag,lines=q.map((v,i)=>{const w=q[(i+1)%q.length],d=sub(w,v),l=len(d);return {l:!double&&v[1]<-sag*.98&&w[1]<-sag*.98?-1:l,v,n:unit(cross(N,d))};}).sort((a,b)=>b.l-a.l).slice(0,4);
    const mid=q.reduce((o,v)=>add(o,v,1/q.length),[0,0,0]);for(const e of lines)if(dot(sub(mid,e.v),e.n)<0)e.n=e.n.map(v=>-v);
    const world=q.map(local),n=[0,1,2].map(i=>x[i]*N[0]+y[i]*N[1]+z[i]*N[2]);
    const edges=q.map(v=>[0,1,2,3].map(i=>lines[i]&&lines[i].l>0?Math.max(0,dot(sub(v,lines[i].v),lines[i].n)):8));
    for(let i=1;i+1<q.length;i++){
      const flip=dot(cross(sub(world[i],world[0]),sub(world[i+1],world[0])),n)<0,order=flip?[0,i+1,i]:[0,i,i+1];
      for(const j of order){C.pos.push(...world[j]);C.nor.push(...n);C.col.push(...rgb.map(v=>v*tone),clamp(Math.sqrt(r/6)));C.edge.push(...edges[j]);C.axis.push(...y,clamp(double?.55+.4*Math.abs(q[j][1])/h:(q[j][1]/h)*(1.3-milk*.6)));}
      C.owner.push(id);
    }
  }
}
/** A group that splays from one root: tall in the middle, short and tilted outside. */
export function cluster(C,at,{n,r,h,spread,splay=.55,up=[0,1,0],seed,tint,milk=.5,lean=[0,0,0],chips=1,keep=()=>true}){
  const y=unit(up),x=unit(cross(Math.abs(y[1])>.9?[1,0,0]:[0,1,0],y)),z=cross(x,y);
  for(let i=0;i<n;i++){
    const q=Math.sqrt((i+.15)/n),a=i*2.399963+hash(seed,i,1)*.9,big=(1-.72*q)*(.75+.5*hash(seed,i,2)),d=spread*q;
    const p=[0,1,2].map(k=>at[k]+(x[k]*Math.cos(a)+z[k]*Math.sin(a))*d),dir=[0,1,2].map(k=>y[k]+(x[k]*Math.cos(a)+z[k]*Math.sin(a))*splay*q*(.6+.8*hash(seed,i,3))+lean[k]+(hash(seed,i,6+k)-.5)*.14);
    const o={p,dir,r:r*big,h:h*big*(.8+.4*hash(seed,i,4)),seed:seed*131+i,rgb:tint(i,hash(seed,i,5)),milk,chips};
    if(keep(o))crystal(C,o);
  }
}

/** Signed distance to the rind of the nearest cavities, bent by broad and fine noise. */
export function cavities(list,{warp=.9,seed=1}={}){
  return p=>{
    let d=9;
    for(const {c,r,s=[1,1,1]} of list){
      const q=[(p[0]-c[0])/s[0],(p[1]-c[1])/s[1],(p[2]-c[2])/s[2]],e=len(q)-r,k=.9,h=clamp(.5+.5*(d-e)/k);
      d=lerp(d,e,h)-k*h*(1-h)*.6;
    }
    return Math.min(3,d+warp*(noise3(p,.42,seed)-.5)+warp*.35*(noise3(p,1.3,seed+3)-.5));
  };
}
/** Close-packed hollows, each with its own agate lip: the pattern of the painted vault, `cell` metres wide. */
export function scallops({cell=4.4,seed=1,fill=.62,lip=.95,warp=.7,flat=[1.25,1,1.25],bias=0}={}){
  return p=>{
    const q=p.map((v,k)=>(v+warp*(noise3(p,.4,seed+k*3)-.5)*2)/cell/flat[k]),b=q.map(Math.floor);let f1=9,f2=9,r1=0;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      const x=b[0]+i,y=b[1]+j,z=b[2]+k,h=n=>hash(x*7+z*131+n*17,y*13+seed,n),d=Math.hypot(x+.5+(h(1)-.5)*.8-q[0],y+.5+(h(2)-.5)*.8-q[1],z+.5+(h(3)-.5)*.8-q[2]);
      if(d<f1){f2=f1;f1=d;r1=h(4);}else if(d<f2)f2=d;
    }
    return clamp(Math.max((f1-fill*(.72+.5*r1))*cell,-(f2-f1)*cell*lip)+bias+.35*(noise3(p,1.2,seed+5)-.5),-4,3);
  };
}
/** How far the surface stands out along its normal: broken rock, a raised lip, stepped agate, then the hollow. */
export function relief(d,p,{rough=1.1,deep=1.8,seed=1,lip=.35}={}){
  if(d>0){const a=1-Math.abs(noise3(p,.33,seed+11)*2-1),b=1-Math.abs(noise3(p,.95,seed+13)*2-1);return rough*(a*.75+b*.35-.55)*smooth(0,1.1,d)+lip*(1-smooth(0,.9,d));}
  if(d>-RIND){const t=-d/RIND*4,f=Math.floor(t),e=smooth(.55,1,t-f);return lip-(f+e)*.21;}
  return lip-.84-deep*smooth(0,1.6,-d-RIND)+.18*(noise3(p,1.4,seed+17)-.5);
}
/** Surface over a grid. Normals stay smooth so corners are shared; the shader puts the facets back. `base(u,v)` gives [point, direction towards the hall]; returns its druse triangles. */
export function sheet(S,{nu,nv,base,field=()=>2,shape={},tint,keep=()=>true,kind=0,ground=false}){
  const P=[],D=[],N=[],druse=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const [p,n]=base(i/nu,j/nv),d=field(p);P.push(add(p,n,relief(d,p,shape)));D.push(d);N.push([0,0,0]);}
  const id=(i,j)=>j*(nu+1)+i,tris=[];
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=id(i,j),b=id(i+1,j),c=id(i+1,j+1),d=id(i,j+1);
    // Fold along the shorter diagonal.
    const list=len(sub(P[a],P[c]))<len(sub(P[b],P[d]))?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]],want=base((i+.5)/nu,(j+.5)/nv)[1];
    for(let t of list){
      if(!keep(t.map(k=>P[k])))continue;
      let n=cross(sub(P[t[1]],P[t[0]]),sub(P[t[2]],P[t[0]]));if(dot(n,want)<0){t=[t[0],t[2],t[1]];n=n.map(v=>-v);}
      for(const k of t)N[k]=add(N[k],n);tris.push([t,unit(n)]);
    }
  }
  for(const [t,n] of tris){
    const q=t.map(k=>P[k]),m={each:q.map(tint),kind,ground,seed:0};
    S.tri(...q,...t.map(k=>unit(N[k])),m,t.map(k=>D[k]));
    if(t.every(k=>D[k]<-RIND+.15))druse.push({q,n,d:(D[t[0]]+D[t[1]]+D[t[2]])/3});
  }
  return druse;
}
/** Grow crystals on open druse. Bigger towards the middle of a cavity, sparser with distance. */
export function grow(C,druse,{seed,density=1.1,r=.13,tint,reach=1.9,milk=.45,eye=[0,1.6,0],limit=()=>true,upward=.12}){
  let k=0;
  for(const {q,n,d} of druse){
    const area=len(cross(sub(q[1],q[0]),sub(q[2],q[0])))/2,mid=q.reduce((o,p)=>add(o,p,1/3),[0,0,0]),far=len(sub(mid,eye)),big=1+.05*far+.5*Math.max(0,-d-RIND);
    const want=area*density/big**1.5;let m=Math.floor(want)+(hash(seed,k++,1)<want%1?1:0);
    for(let i=0;i<m;i++){
      const g=j=>hash(seed*7+i,k,j);let a=g(2),b=g(3);if(a+b>1){a=1-a;b=1-b;}
      const p=[0,1,2].map(j=>q[0][j]+(q[1][j]-q[0][j])*a+(q[2][j]-q[0][j])*b),s=r*big*(.45+1.25*g(4)**2);
      const o={p,dir:[0,1,2].map(j=>n[j]+(g(5+j)-.5)*1.1+(j===1?upward:0)),r:s,h:s*(2.2+reach*g(9)),seed:seed*977+k*13+i,rgb:tint(p,g(10)),milk,chips:0,simple:s/far<.0085};
      if(limit(o))crystal(C,o);
    }
  }
}
