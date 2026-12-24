// Broken ice: convex blocks cut from a box by random fracture planes, chamfered, capped with snow and piled up.
import {mix,noise,seeded,smooth} from './ground.mjs';
import {cross,dot,sub,unit} from './kit.mjs';

const EPS=1e-5;
function clip(faces,n,d){
  const out=[],cap=[];
  for(const f of faces){
    const loop=[];
    for(let i=0;i<f.loop.length;i++){
      const a=f.loop[i],b=f.loop[(i+1)%f.loop.length],da=dot(a,n)-d,db=dot(b,n)-d;
      if(da<=EPS)loop.push(a);
      if((da<-EPS&&db>EPS)||(da>EPS&&db<-EPS)){const t=da/(da-db),p=[0,1,2].map(k=>a[k]+(b[k]-a[k])*t);loop.push(p);cap.push(p);}
      else if(Math.abs(da)<=EPS)cap.push(a);
    }
    if(loop.length>2)out.push({...f,loop});
  }
  const own=[];for(const p of cap)if(!own.some(q=>Math.hypot(...sub(p,q))<1e-3))own.push(p);
  if(own.length>2&&out.length<faces.length+1&&cap.length){
    const c=[0,1,2].map(k=>own.reduce((s,p)=>s+p[k],0)/own.length),u=unit(sub(own[0],c)),v=cross(n,u);
    own.sort((a,b)=>Math.atan2(dot(sub(a,c),v),dot(sub(a,c),u))-Math.atan2(dot(sub(b,c),v),dot(sub(b,c),u)));
    out.push({loop:own,n});
  }
  return out;
}
const area=loop=>{let s=[0,0,0];for(let i=1;i+1<loop.length;i++){const c=cross(sub(loop[i],loop[0]),sub(loop[i+1],loop[0]));s=s.map((v,k)=>v+c[k]);}return Math.hypot(...s)/2;};
const support=(faces,n)=>{let m=-1e9;for(const f of faces)for(const p of f.loop)m=Math.max(m,dot(p,n));return m;};

/** One block, centred on its base. Main faces keep flat normals; the chamfers blend between them. */
export function block(r,size,options={}){
  // Leaning planes can miss each other and leave a corner far outside: roll again.
  const reach=Math.hypot(...size)*.75;
  for(let i=0;i<40;i++){const faces=cut(r,size,options);if(faces.length>4&&faces.every(f=>f.loop.every(p=>Math.hypot(...p)<reach)))return faces;}
  throw Error('ice: no closed block for '+size);
}
function cut(r,[w,h,d],{cuts=4,bevel=.05,lean=.12,taper=0,slant=0}={}){
  const R=20,big=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(n=>{
    const u=Math.abs(n[1])>.5?[1,0,0]:[0,1,0],v=cross(n,u);
    return {n,loop:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[0,1,2].map(k=>(n[k]+u[k]*a+v[k]*b)*R))};
  });
  const j=()=>(r()-.5)*2*lean,up=()=>taper*(.2+1.3*r())+j()*.5,tip=r()*Math.PI*2,sl=slant*(.5+r());let faces=big;
  for(const [n,e] of [[[1,up(),j()],w/2],[[-1,up(),j()],w/2],[[j(),up(),1],d/2],[[j(),up(),-1],d/2],[[j()*1.5+Math.cos(tip)*sl,1,j()*1.5+Math.sin(tip)*sl],h*.42],[[0,-1,0],h/2]])faces=clip(faces,unit(n),e);
  for(let i=0;i<cuts;i++){
    const a=r()*Math.PI*2,n=unit([Math.cos(a),(r()-.36)*.9,Math.sin(a)]);
    faces=clip(faces,n,support(faces,n)*(.70+.24*r()));
  }
  for(const f of faces)f.main=true;
  if(bevel){
    const edges=new Map();
    faces.forEach((f,i)=>f.loop.forEach((p,k)=>{
      const q=f.loop[(k+1)%f.loop.length],key=[p,q].map(v=>v.map(x=>x.toFixed(2)).join()).sort().join('|');
      if(!edges.has(key))edges.set(key,[]);edges.get(key).push([i,p]);
    }));
    const planes=[];
    for(const e of edges.values())if(e.length===2&&e[0][0]!==e[1][0]){
      const a=faces[e[0][0]].n,b=faces[e[1][0]].n;if(dot(a,b)>.93||a[1]<-.9||b[1]<-.9)continue;
      const n=unit([a[0]+b[0],a[1]+b[1],a[2]+b[2]]);planes.push([n,dot(e[0][1],n)-bevel*(.45+1.1*r())]);
    }
    for(const [n,dd] of planes)faces=clip(faces,n,dd);
  }
  return faces.filter(f=>area(f.loop)>1e-4).map(f=>({...f,area:area(f.loop)}));
}

/** Collects ice and snow caps: position, normal, kind (0 ice, 1 snow) and a seed per block. */
export class IceField {
  constructor(){this.pos=[];this.nor=[];this.mat=[];this.solids=0;}
  add(p,n,kind,seed){this.pos.push(...p);this.nor.push(...n);this.mat.push(kind,seed);}
  place(faces,{at,yaw=0,tilt=0,roll=0,cap=.25,seed=0,centre=true}){
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(tilt),sp=Math.sin(tilt),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=([x0,y0,z0])=>{const x=x0*cr-y0*sr,y=x0*sr+y0*cr,v=y*cp-z0*sp,w=y*sp+z0*cp;return [x*cy+w*sy,v,-x*sy+w*cy];};
    const world=faces.map(f=>({main:f.main,area:f.area,n:turn(f.n),loop:f.loop.map(p=>{const q=turn(p);return [q[0]+at[0],q[1]+at[1],q[2]+at[2]];})}));
    const key=p=>p.map(v=>v.toFixed(3)).join(),best=new Map();
    for(const f of world)if(f.main)for(const p of f.loop){const k=key(p),b=best.get(k);if(!b||b.area<f.area)best.set(k,f);}
    for(const f of world){
      if(f.n[1]<-.75)continue;
      const normal=p=>f.main?f.n:(best.get(key(p))?.n??f.n),l=f.loop;
      if(f.main&&f.area>.35&&centre){
        // A middle vertex holds the dark core; the rim stays thin and bright.
        const c=[0,1,2].map(k=>l.reduce((s,p)=>s+p[k],0)/l.length-f.n[k]*Math.sqrt(f.area)*.018);
        for(let i=0;i<l.length;i++)for(const [p] of [[l[i]],[l[(i+1)%l.length]],[c]])this.add(p,f.n,0,seed);
      }else for(let i=1;i+1<l.length;i++)for(const p of [l[0],l[i],l[i+1]])this.add(p,normal(p),0,seed);
    }
    if(cap>0)for(const f of world)if(f.main&&f.n[1]>.80&&f.area>.30)this.cap(f,cap*Math.min(1,.45+f.area*.12),seed);
    this.solids++;
  }
  /** Snow that lies on an upper face: a rounded pillow with a soft lip. */
  cap(f,t,seed){
    const l=f.loop,n=l.length,c=[0,1,2].map(k=>l.reduce((s,p)=>s+p[k],0)/n),size=Math.sqrt(f.area);
    const ring=(k,lift)=>l.map(p=>{const w=t*lift*(1+.7*noise(p[0]*.9+seed*7,p[2]*.9));return [c[0]+(p[0]-c[0])*k,c[1]+(p[1]-c[1])*k+w,c[2]+(p[2]-c[2])*k];});
    const lip=Math.min(.09,.05/size),rows=[ring(1+lip,-.16),ring(1+lip*.8,.52),ring(.86,.93)],top=[c[0],c[1]+t*1.12,c[2]];
    const out=p=>{const x=p[0]-c[0],z=p[2]-c[2],m=Math.hypot(x,z)||1;return [x/m,0,z/m];};
    const nor=(p,row)=>{const o=out(p),s=[.98,.72,.20][row];return unit([o[0]*s+f.n[0]*(1-s),f.n[1]*(1.02-s),o[2]*s+f.n[2]*(1-s)]);};
    const put=(p,q)=>this.add(p,q,1,seed);
    for(let j=0;j<2;j++)for(let i=0;i<n;i++){
      const k=(i+1)%n,a=rows[j][i],b=rows[j][k],d=rows[j+1][k],e=rows[j+1][i];
      const flip=dot(cross(sub(b,a),sub(d,a)),out(a))<0;
      for(const [p,row] of flip?[[a,j],[d,j+1],[b,j],[a,j],[e,j+1],[d,j+1]]:[[a,j],[b,j],[d,j+1],[a,j],[d,j+1],[e,j+1]])put(p,nor(p,row));
    }
    for(let i=0;i<n;i++){const a=rows[2][i],b=rows[2][(i+1)%n],flip=cross(sub(b,a),sub(top,a))[1]<0;
      for(const p of flip?[b,a,top]:[a,b,top])put(p,p===top?f.n:nor(p,2));}
  }
}

const spline=(path,t)=>{
  const lens=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1])),sum=lens.reduce((a,b)=>a+b,0);
  let s=t*sum;for(let i=0;i<lens.length;i++){if(s<=lens[i]||i===lens.length-1){const k=s/lens[i],a=path[i],b=path[i+1];return {p:[mix(a[0],b[0],k),mix(a[1],b[1],k)],d:[(b[0]-a[0])/lens[i],(b[1]-a[1])/lens[i]],sum};}s-=lens[i];}
};
export {spline};

/** Thrust-up floes: tilted plates and leaning seracs along a line, rubble at their feet. */
export function pressureRidge(field,ground,mounds,path,{seed,step=2.3,h=[2,4],near=34,keep=()=>true}){
  const r=seeded(seed),{sum}=spline(path,0),n=Math.round(sum/step);
  for(let i=0;i<n;i++){
    const {p,d}=spline(path,(i+r()*.8)/n),swell=.55+.85*smooth(-.35,.45,noise(i*.31+seed,seed)),top=mix(h[0],h[1],r())*swell;
    const x=p[0]+(r()-.5)*2.4,z=p[1]+(r()-.5)*1.6;if(!keep(x,z))continue;
    const y=ground(x,z),face=Math.atan2(d[0],d[1])+(r()-.5)*1.3,up=r()<.42,slim=up&&r()<.45,fine=Math.hypot(x,z)<near;
    const size=slim?[.9+r()*.7,top*2.15+1,.8+r()*.6]:up?[1.3+r()*1.9,top*(.8+.6*r())+1,1.1+r()*1.5]:[2.0+r()*2.2,.55+r()*.6,1.9+r()*2.1];
    const tilt=up?(r()-.5)*(slim?.62:.5):.35+r()*.75,lift=up?size[1]*.5-1.0:Math.sin(tilt)*size[2]*.40+top*.12;
    field.place(block(r,size,{cuts:up?4:3,bevel:fine?.05+.05*r():0,taper:slim?.13:up?.20:.05,slant:up?.75:.1}),{at:[x,y+lift,z],yaw:face+(r()<.5?Math.PI:0),tilt,roll:(r()-.5)*.35,cap:.30,seed:r(),centre:fine});
    mounds.push([x,z,1.7+r(),.40+.25*r()]);
    if(r()<(fine?.8:.35)){const a=r()*6.28,s=.35+r()*.75,qx=x+Math.cos(a)*(1.6+r()*1.4),qz=z+Math.sin(a)*(1.6+r()*1.4);
      if(keep(qx,qz))field.place(block(r,[s*1.3,s,s*1.1],{cuts:3,bevel:0,lean:.3}),{at:[qx,ground(qx,qz)+s*.22,qz],yaw:r()*6,tilt:(r()-.5)*.9,cap:0,seed:r(),centre:false});}
  }
}
/** The broken front of a glacier: one unbroken wall of leaning columns, split by crevasses, with a snowfield on top. */
export function cliff(field,ground,mounds,path,{seed,h=[7,12],width=[2.4,5.6],depth=9,side=1,rubble=.8,bury=0}){
  const r=seeded(seed),{sum}=spline(path,0),LEVELS=[0,.16,.36,.58,.61,.84,1],cols=[];
  for(let s=0;s<sum-1;){const w=Math.min(sum-s,mix(width[0],width[1],r()*r()*.6+r()*.4));cols.push({s,w});s+=w;}
  const n=cols.length;
  cols.forEach((c,i)=>{
    const end=smooth(0,.16,(c.s+c.w/2)/sum)*smooth(0,.16,1-(c.s+c.w/2)/sum),swell=.62+.75*smooth(-.4,.45,noise(c.s*.085+seed*3,seed));
    const kind=r(),tall=kind<.22&&c.w<4.8,low=!tall&&kind<.46;
    Object.assign(c,{peak:.15+.7*r(),fall:tall?[.10+.22*r(),.16+.26*r()]:[.05+.30*r(),.05+.30*r()],squeeze:tall?.26+.2*r():.08+.24*r(),side:(r()-.5)*(tall?2.6:1.3),size:tall?1.22+.26*r():low?.40+.22*r():.78+.28*r()});
    Object.assign(c,{h:mix(h[0],h[1],.35+.3*r())*swell*c.size*(.28+.72*end)+1.6,out:(r()-.35)*4.2,turn:(r()-.5)*3.4,lean:.05+.22*r()*r(),step:r()<.7?.6+2.0*r():.15,at:.40+.45*r(),seed:r()});
  });
  const rail=[];
  const point=(c,t,out,level,wob,cre,peak=1)=>{ // t: 0..1 across the column.
    const top=LEVELS[level],lean=c.w?(c.side??0)*top*top:0;t=.5+(t-.5)*(1-(c.w?c.squeeze:0)*top);
    const {p,d}=spline(path,Math.max(0,Math.min(.9999,(c.s+c.w*t+lean)/sum))),nx=-d[1]*side,nz=d[0]*side,v=LEVELS[level];
    // The break sits at its own height on every column; the piece above it has slid back.
    const high=v<.6?v/.58*c.at:c.at+(v-.6)/.4*(1-c.at),over=v>.6?c.step:0;
    const x0=p[0]+nx*out,z0=p[1]+nz*out,o=-high*c.h*c.lean-over+wob*(.35+.65*Math.min(1,v*4))+(level===0?.7:0)-cre*(.45+.55*v);
    const y=ground(p[0]+nx*2,p[1]+nz*2)-.7;return [x0+nx*o,y+high*c.h*(1-(cre?.10:0))*(1-(1-peak)*v*v),z0+nz*o];
  };
  cols.forEach((c,i)=>{
    const m=Math.max(3,Math.min(6,Math.round(c.w/1.5)+1));
    for(let q=0;q<m;q++){
      const t=.03+.94*(q+(q&&q<m-1?(r()-.5)*.5:0))/(m-1),rim=q===0||q===m-1,flute=rim?0:(r()-.5)*1.5;
      rail.push({c,seed:c.seed,p:LEVELS.map((_,l)=>point(c,t,c.out+c.turn*(t-.5),l,flute+(r()-.5)*.75,0,1-(t<c.peak?c.fall[0]*(c.peak-t)/c.peak:c.fall[1]*(t-c.peak)/(1-c.peak))-(rim?0:.06*r())))});
    }
    if(i+1<n){const e=cols[i+1],low=c.h<e.h?c:e,mid={...low,s:c.s+c.w,w:0,out:Math.min(c.out,e.out),turn:0};
      rail.push({c:low,seed:c.seed,crack:true,p:LEVELS.map((_,l)=>point(mid,0,mid.out,l,0,1.2+2.2*((i*7%5)/4),.80))});}
  });
  const tri=(a,b,c,kind,s,ns)=>{const m=cross(sub(b,a),sub(c,a));if(Math.hypot(...m)<1e-4)return;const u=unit(m);[a,b,c].forEach((p,i)=>field.add(p,ns?ns[i]:u,kind,s));};
  const sheet=rows=>{
    const nor=rows.map((row,i)=>row.map((p,j)=>{const a=rows[Math.max(0,i-1)][j],b=rows[Math.min(rows.length-1,i+1)][j],c=row[Math.max(0,j-1)],e=row[Math.min(row.length-1,j+1)],m=unit(cross(sub(b,a),sub(e,c)));return m[1]<0||(!j&&m[1]<.001)?m.map(v=>-v):m;}));
    for(let i=0;i+1<rows.length;i++)for(let j=0;j+1<rows[0].length;j++){
      const a=[i,j],b=[i+1,j],c=[i+1,j+1],e=[i,j+1],P=([q,w])=>rows[q][w],N=([q,w])=>nor[q][w];
      for(const t of [[a,b,c],[a,c,e]]){const m=cross(sub(P(t[1]),P(t[0])),sub(P(t[2]),P(t[0]))),q=N(t[0]);if(dot(m,q)<0)t.reverse();tri(...t.map(P),1,.5,t.map(N));}
    }
  };
  for(let i=0;i+1<rail.length;i++){
    const A=rail[i],B=rail[i+1],f=spline(path,i/rail.length).d,seed=(A.crack?B:A).seed;
    const faces=LEVELS.slice(1).map((_,l)=>{const m=unit(cross(sub(B.p[l+1],A.p[l]),sub(A.p[l+1],B.p[l])));return m[0]*(-f[1]*side)+m[2]*f[0]*side<0&&m[1]<.8?m.map(v=>-v):m;});
    // Courses lean on their neighbours, so a face reads as one fractured plane and not as a chequerboard.
    faces.forEach((m,l)=>{const u=faces[l-1]??m,o=faces[l+1]??m,n=unit([0,1,2].map(q=>m[q]+.55*(u[q]+o[q]))),q=[A.p[l],B.p[l],B.p[l+1],A.p[l+1]];
      for(const t of [[0,1,2],[0,2,3]]){const v=t.map(j=>q[j]);if(dot(cross(sub(v[1],v[0]),sub(v[2],v[0])),m)<0)v.reverse();tri(...v,0,seed,[n,n,n]);}});
  }
  // Drifted snow at the foot: one long smooth bank that the columns stand out of.
  const N=Math.round(sum/2.2),bank=[];
  for(let i=0;i<=N;i++){
    const t=i/N,{p,d}=spline(path,Math.min(.9999,t)),nx=-d[1]*side,nz=d[0]*side,end=smooth(0,.12,t)*smooth(0,.12,1-t);
    const k=(.10+bury+.42*smooth(-.35,.45,noise(i*.16+seed,seed*2)))*(.25+.75*end)*(h[0]+h[1])*.42,q=2.2+k*1.35,g=ground(p[0]+nx*2,p[1]+nz*2);
    bank.push([[q+3.2,-.5],[q*.62+.8,.25+k*.26],[q*.22+.4,.35+k*.72],[-1.6,.4+k]].map(([o,y])=>[p[0]+nx*o,g+y,p[1]+nz*o]));
  }
  sheet(bank);
  // Snow on top: a rolled lip, a swell behind it, then down to the plain out of sight.
  // Behind the lip it keeps to the lower neighbours, so tall pieces stand clear of it as bare ice.
  const T=LEVELS.length-1,crest=rail.map((_,i)=>{const near=rail.slice(Math.max(0,i-5),i+6).map(a=>a.p[T][1]).sort((a,b)=>a-b);return near[Math.floor(near.length*.4)];});
  const rows=rail.map((A,i)=>{
    const {d}=spline(path,Math.min(.9999,i/(rail.length-1))),nx=-d[1]*side,nz=d[0]*side,[x,y,z]=A.p[T],g=(b,k)=>[x-nx*b,k,z-nz*b],w=.35+.5*noise(x*.3,z*.3);
    return [g(.02,y-.12),g(.12,y+.24+w*.3),g(.7,y+.38+w*.4),g(2.4,Math.min(y+.7,crest[i]+.5)+w*.5),g(depth,Math.min(y,crest[i])*.72),g(depth*1.9,-1.4)];
  });
  sheet(rows);
  // Fallen pieces and the snow they lie in.
  cols.forEach(c=>{
    const {p,d}=spline(path,(c.s+c.w/2)/sum),nx=-d[1]*side,nz=d[0]*side;mounds.push([p[0]+nx*(c.out+1.6),p[1]+nz*(c.out+1.6),c.w*.8+1,.5+.7*r()]);
    if(r()<rubble){const s=.7+r()*r()*2.2,q=c.out+1.6+r()*3.4,x=p[0]+nx*q,z=p[1]+nz*q,fine=Math.hypot(x,z)<40;
      field.place(block(r,[s*1.5,s,s*1.2],{cuts:4,bevel:fine?.05:0,lean:.25,slant:.4}),{at:[x,ground(x,z)+s*.28,z],yaw:r()*6,tilt:(r()-.5)*.8,roll:(r()-.5)*.6,cap:.2,seed:r(),centre:fine});}
  });
  field.solids+=n;
}
