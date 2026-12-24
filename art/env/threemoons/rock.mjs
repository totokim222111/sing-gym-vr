// Columnar basalt from one idea: a jittered hexagonal lattice whose cells are pushed up to different
// heights. Causeway, walls, cliff and gate all come from it, so no two columns are copies.
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const unit=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const lerp=(a,b,t)=>a+(b-a)*t;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export const hash=(i,j,k=0)=>{let h=Math.imul(i|0,374761393)^Math.imul(j|0,668265263)^Math.imul((k*1000)|0,1274126177);h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;h=Math.imul(h,2246822519);return ((h^(h>>>13))>>>0)/4294967296;};
export const noise=(x,y,k=0)=>{
  const i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j,u=s*s*(3-2*s),v=t*t*(3-2*t);
  return lerp(lerp(hash(i,j,k),hash(i+1,j,k),u),lerp(hash(i,j+1,k),hash(i+1,j+1,k),u),v);
};
export const linear=hex=>[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});

/** Triangle soup of the whole place, in world metres. `ground` triangles read the light map. */
export class Soup {
  constructor(){this.pos=[];this.nor=[];this.col=[];this.info=[];this.ground=[];}
  v(p,n,c,kind,emit,ao,seed){this.pos.push(p[0],p[1],p[2]);this.nor.push(n[0],n[1],n[2]);this.col.push(c[0],c[1],c[2]);this.info.push(kind,emit,ao,seed);}
  tri(a,b,c,na,nb,nc,m,ao=[1,1,1]){
    const s=m.seed??0,k=m.kind??0,e=m.emit??0;
    this.v(a,na,m.rgb,k,e,ao[0],s);this.v(b,nb,m.rgb,k,e,ao[1],s);this.v(c,nc,m.rgb,k,e,ao[2],s);this.ground.push(m.ground?1:0);
  }
  /** Flat triangle, wound to face `out`. */
  flat(a,b,c,out,m,ao){
    let n=unit(cross(sub(b,a),sub(c,a)));
    if(dot(n,out)<0){[b,c]=[c,b];n=n.map(v=>-v);if(ao)ao=[ao[0],ao[2],ao[1]];}
    this.tri(a,b,c,n,n,n,m,ao);
  }
  /** A model from the block kit, turned, scaled and set down. */
  place(kit,{at=[0,0,0],yaw=0,scale=1,pitch=0,roll=0}={}){
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=(x,y,z)=>{[x,y]=[x*cr-y*sr,x*sr+y*cr];[y,z]=[y*cp-z*sp,y*sp+z*cp];return [x*cy+z*sy,y,-x*sy+z*cy];};
    for(let i=0;i<kit.pos.length/3;i++){
      const p=turn(kit.pos[i*3]*scale,kit.pos[i*3+1]*scale,kit.pos[i*3+2]*scale),n=turn(kit.nor[i*3],kit.nor[i*3+1],kit.nor[i*3+2]);
      this.v([p[0]+at[0],p[1]+at[1],p[2]+at[2]],n,kit.col.slice(i*3,i*3+3),kit.mat[i*2],kit.mat[i*2+1],1,0);
      if(i%3===0)this.ground.push(0);
    }
  }
  get triangles(){return this.ground.length;}
}

/** Voronoi cells of a jittered hexagonal lattice, each pulled in by half a joint. */
export function cells({s,jitter=.17,gap=.03,seed=1,box:[x0,x1,z0,z1],mask=()=>true}){
  const point=(i,j)=>[(i+(j&1)/2)*s+(hash(i,j,seed)-.5)*2*jitter*s,j*s*.866+(hash(i,j,seed+.5)-.5)*2*jitter*s],list=[];
  for(let j=Math.floor(z0/s/.866);j<=z1/s/.866;j++)for(let i=Math.floor(x0/s)-1;i<=x1/s;i++){
    const c=point(i,j);if(c[0]<x0||c[0]>x1||c[1]<z0||c[1]>z1||!mask(c[0],c[1]))continue;
    let poly=[[-s,-s],[s,-s],[s,s],[-s,s]];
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
    // Slivers of edges cost triangles and shimmer.
    const kept=[];for(const p of poly){const l=kept.at(-1);if(!l||Math.hypot(p[0]-l[0],p[1]-l[1])>s*.14)kept.push(p);}
    if(kept.length>3&&Math.hypot(kept[0][0]-kept.at(-1)[0],kept[0][1]-kept.at(-1)[1])<s*.14)kept.pop();
    if(kept.length<4)continue;
    list.push({x:c[0],z:c[1],poly:kept,r:k=>hash(i,j,seed+7.3+k),seed:Math.floor(hash(i,j,seed+3)*32)});
  }
  return list;
}

const STONE=['#4c4744','#534b47','#454347','#5a4f48','#4a4a4d','#5d5450','#423f41'].map(linear),RUST=linear('#74503a');
export function stone(r,rust=0){const a=STONE[Math.floor(r*6.99)],k=clamp(rust);return a.map((v,i)=>lerp(v,RUST[i],k)*(.86+.28*((r*13.7)%1)));}

/** A column between rings. Side faces keep a trace of roundness, so edges catch the light. */
export function shaft(S,poly,rings,m,{crown=0,bottom=false,round=.30,top=true,sides=true}={}){
  const n=poly.length,at=(k,i)=>{const r=rings[k],[x,z]=poly[i%n],u=x*r.s,w=z*r.s;return [r.x+u,r.y+r.tx*u+r.tz*w,r.z+w];};
  const middle=k=>[rings[k].x,rings[k].y,rings[k].z];
  if(sides)for(let k=0;k+1<rings.length;k++)for(let i=0;i<n;i++){
    const a=at(k,i),b=at(k,i+1),c=at(k+1,i+1),d=at(k+1,i),edge=sub(b,a),rise=sub(d,a);
    let f=unit(cross(rise,edge));const o=[poly[i][0]+poly[(i+1)%n][0],0,poly[i][1]+poly[(i+1)%n][1]];
    if(dot(f,o)<0)f=f.map(v=>-v);
    const bend=p=>{const e=unit([p[0],0,p[1]]);return unit([f[0]+e[0]*round,f[1],f[2]+e[2]*round]);};
    const na=bend(poly[i]),nb=bend(poly[(i+1)%n]),A=[rings[k].ao??1,rings[k+1].ao??1];
    const ccw=dot(cross(sub(b,a),sub(c,a)),f)>0;
    if(ccw){S.tri(a,b,c,na,nb,nb,m,[A[0],A[0],A[1]]);S.tri(a,c,d,na,nb,na,m,[A[0],A[1],A[1]]);}
    else{S.tri(a,c,b,na,nb,nb,m,[A[0],A[1],A[0]]);S.tri(a,d,c,na,na,nb,m,[A[0],A[1],A[1]]);}
  }
  const cap=(k,s)=>{
    const c=middle(k);c[1]+=s>0?crown:-crown;
    if(Math.abs(crown)<1e-3)for(let i=1;i+1<n;i++)S.flat(at(k,0),at(k,i),at(k,i+1),[0,s,0],m);
    else for(let i=0;i<n;i++)S.flat(c,at(k,i),at(k,i+1),[0,s,0],m);
  };
  if(top)cap(rings.length-1,1);
  if(bottom)cap(0,-1);
}

/** Standing column. Lean is metres per metre, bend grows with the square of the height. */
export function column(S,cell,o){
  const {y0,y1,tilt=[0,0],lean=[0,0],bend=[0,0],bevel=.05,step=2.4,rgb,bottom=false,ground=false,crown=0,wander=.02,kind=0,round}=o;
  const h=y1-y0,n=Math.max(1,Math.round(h/step)),rings=[],size=Math.max(...cell.poly.map(p=>Math.hypot(...p)));
  const path=y=>{const t=y-y0;return [cell.x+lean[0]*t+bend[0]*t*t,cell.z+lean[1]*t+bend[1]*t*t];};
  for(let k=0;k<=n;k++){
    const y=k===n?y1-bevel*.8:y0+h*k/n,[x,z]=path(y),w=k&&k<n?wander:0,last=k===n;
    rings.push({x:x+(cell.r(k+20)-.5)*w*2,z:z+(cell.r(k+40)-.5)*w*2,y,s:k&&k<n?1-.03*cell.r(k+60):1,tx:last?tilt[0]:0,tz:last?tilt[1]:0,ao:ground&&!last?.35:1});
  }
  if(bevel){const [x,z]=path(y1);rings.push({x,z,y:y1,s:1-bevel/size*1.25,tx:tilt[0],tz:tilt[1]});}
  shaft(S,cell.poly,rings,{rgb,seed:cell.seed,ground,kind},{crown,bottom,round});
}

/** Column drum lying on its side or leaning: a prism turned as one piece. */
export function drum(S,at,{r=.55,length=1.6,yaw=0,pitch=Math.PI/2,spin=0,seed=1,rgb}){
  const T=new Soup(),n=hash(seed,3)>.3?6:5,poly=Array.from({length:n},(_,i)=>{const a=(i+.35*(hash(seed,i,2)-.5))/n*2*Math.PI+spin,q=r*(.9+.2*hash(seed,i,4));return [q*Math.cos(a),q*Math.sin(a)];});
  const t=()=>(hash(seed,7,9)-.5)*.5,b=r*.10;
  const R=(y,s,k)=>({x:0,z:0,y,s,tx:k*t(),tz:k*(hash(seed,8,1)-.5)*.5});
  shaft(T,poly,[R(-length/2-b*.3,.88,1),R(-length/2+b,1,1),R(length/2-b,1,-1),R(length/2+b*.3,.88,-1)],{rgb,seed:Math.floor(hash(seed,1)*32)},{bottom:true,crown:.03});
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const turn=(x,y,z)=>{[y,z]=[y*cp-z*sp,y*sp+z*cp];return [x*cy+z*sy,y,-x*sy+z*cy];};
  append(S,T,turn,at);
}
function append(S,T,turn,at){
  for(let i=0;i<T.pos.length;i+=3){
    const p=turn(T.pos[i],T.pos[i+1],T.pos[i+2]),n=turn(T.nor[i],T.nor[i+1],T.nor[i+2]),q=i/3*4;
    S.v([p[0]+at[0],p[1]+at[1],p[2]+at[2]],n,T.col.slice(i,i+3),...T.info.slice(q,q+4));
  }
  S.ground.push(...T.ground);
}

/** Split boulder: a block cut by random planes, so every stone has its own facets. */
export function boulder(S,at,size,seed,rgb,{squash=.72,cuts=9}={}){
  const r=k=>hash(seed,k,5.1),yaw=r(1)*6.28,c=Math.cos(yaw),s=Math.sin(yaw);
  let faces=[];const e=[1,.86,.92];
  for(let a=0;a<3;a++)for(const g of [-1,1]){const u=(a+1)%3,w=(a+2)%3;faces.push([[-1,-1],[1,-1],[1,1],[-1,1]].map(([p,q])=>{const v=[0,0,0];v[a]=g*e[a];v[u]=p*e[u];v[w]=q*e[w];return v;}));}
  for(let k=0;k<cuts;k++){
    const a=r(10+k)*6.28,y=k<3?.25+.7*r(30+k):r(30+k)*1.7-.75,l=Math.sqrt(Math.max(0,1-Math.min(1,y*y))),n=unit([l*Math.cos(a),y,l*Math.sin(a)]),h=.66+.30*r(50+k),next=[],rim=[];
    for(const f of faces){
      const g=[];
      for(let i=0;i<f.length;i++){
        const p=f[i],q=f[(i+1)%f.length],u=dot(p,n)-h,v=dot(q,n)-h;
        if(u<=0)g.push(p);
        if(u<0!==v<0){const t=u/(u-v),x=p.map((w,j)=>w+(q[j]-w)*t);g.push(x);rim.push(x);}
      }
      if(g.length>2)next.push(g);
    }
    if(rim.length>2){
      const m=rim.reduce((o,p)=>o.map((v,i)=>v+p[i]/rim.length),[0,0,0]),x=unit(sub(rim[0],m)),z=cross(n,x);
      next.push(rim.map(p=>[Math.atan2(dot(sub(p,m),z),dot(sub(p,m),x)),p]).sort((p,q)=>p[0]-q[0]).filter((p,i,l)=>!i||p[0]-l[i-1][0]>1e-4).map(p=>p[1]));
    }
    faces=next;
  }
  const put=p=>[at[0]+size*(p[0]*c+p[2]*s),at[1]+size*squash*p[1],at[2]+size*(-p[0]*s+p[2]*c)];
  const m={rgb,seed:Math.floor(r(2)*32)};
  for(const f of faces){
    const q=f.map(put),mid=q.reduce((o,p)=>o.map((v,i)=>v+p[i]/q.length),[0,0,0]),out=sub(mid,at);
    if(mid[1]<at[1]-size*squash*.6&&unit(out)[1]<-.85)continue;
    for(let i=1;i+1<q.length;i++){if(Math.hypot(...cross(sub(q[i],q[0]),sub(q[i+1],q[0])))>1e-5*size)S.flat(q[0],q[i],q[i+1],out,m);}
  }
}
