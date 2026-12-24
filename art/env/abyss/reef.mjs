// The sea outside: a reef that climbs on the left, the edge of the shelf on the right, a wreck on its ledge.
import * as T from 'three';
import {add,cross,dot,fbm,Kit,lerp,noise,paint,seeded,smooth,unit} from './kit.mjs';
const PI=Math.PI,D=PI/180;
const mixed=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t)),lin=hex=>new T.Color(hex).toArray();
const tone=(hex,kind='coral')=>paint(hex,kind);
/** The ledge that carries the wreck. */
export const LEDGE={x:33,z:-17,top:.1,rx:17,rz:10,turn:.45};
export function ledgeLocal(x,z){const c=Math.cos(LEDGE.turn),s=Math.sin(LEDGE.turn),u=x-LEDGE.x,v=z-LEDGE.z;return [u*c-v*s,u*s+v*c];}

/** Height of the ground anywhere outside the glass. */
export function ground(x,z){
  const r=Math.hypot(x,z),az=Math.atan2(x,-z)/D,far=smooth(12,60,r);
  const bump=(fbm(x*.13+4,z*.13,1.7,4)-.5)*2,small=(fbm(x*.55,z*.55,7,3)-.5)*2;
  let h=-1.30+.35*small+bump*.55;
  // Reef slope to the left: three uneven terraces that turn round behind the dome.
  const reach=-x+5*bump+3.2*Math.sin(z*.11+.6),side=smooth(9.5,34,reach)*4.6+smooth(26,62,reach)*7.4+smooth(55,95,reach)*5;
  const step=side/1.9+bump*.5,terrace=(Math.floor(step)+smooth(.30,.85,step-Math.floor(step)))*1.9;
  h+=lerp(side,terrace,.62)*smooth(-95,-50,z+15*bump);
  // Buttresses run down towards the dome.
  h+=smooth(.52,.80,fbm(x*.055+9,z*.055+2,3,3))*3.4*smooth(13,26,r)*smooth(6,14,-x);
  h+=smooth(17,46,z+4*bump)*5.2*(1-smooth(6,30,x));
  // The edge of the shelf.
  const rim=12.8+1.8*bump+1.1*Math.sin(z*.31)+smooth(-24,-60,z)*10+smooth(14,40,z)*3;
  const drop=smooth(rim,rim+5.5,x)*(1-.0*far);h=lerp(h+smooth(rim-3,rim,x)*.35,-15-9*smooth(rim+4,rim+30,x)+3*bump,drop);
  // Ledge with a steep, broken face.
  const [u,v]=ledgeLocal(x,z),q=Math.hypot(u/LEDGE.rx,v/LEDGE.rz)+.17*bump+.06*small;
  if(q<1.45)h=Math.max(h,lerp(LEDGE.top+.5*small+.35*bump,-15,Math.pow(smooth(.86,1.30,q),.75)));
  // The tunnel and the station lie on level ground.
  const lane=1-smooth(3.9,7.5,Math.abs(x)),flat=z<0?lane:0;h=lerp(h,Math.min(h,-1.15-.25*small),flat);
  const home=1-smooth(24,34,Math.hypot(x,z+106));h=lerp(h,-5.6,home);
  return r<11.4?Math.min(h,-.75+.22*small+.1*bump):h;
}
export function groundNormal(x,z,e=.35){return unit([ground(x-e,z)-ground(x+e,z),2*e,ground(x,z-e)-ground(x,z+e)]);}

const SAND=lin('#b8ab86'),ROCK=lin('#6d675a'),DARK=lin('#3f4240'),MOSS=lin('#6d6f38'),CRUST=lin('#8c5f3c'),GREY=lin('#77796c');
function rockTone(p,n){
  const a=fbm(p[0]*.21,p[1]*.35,p[2]*.21+5,3),b=noise(p[0]*.9+3,p[1]*.9,p[2]*.9),flat=smooth(.80,.97,n[1]);
  let c=mixed(DARK,ROCK,smooth(.28,.62,a+.25*n[1]-.1));
  c=mixed(c,MOSS,smooth(.50,.72,a*.7+b*.3)*smooth(.2,.7,n[1])*.75);c=mixed(c,CRUST,smooth(.62,.82,b)*.55);c=mixed(c,GREY,smooth(.60,.8,1-a)*.35);
  return mixed(c,SAND,flat*smooth(.36,.60,1-a+.1*b)*.85);
}
/** Sheet of ground around the dome, finer near the glass. */
export function terrain(kits,sectorOf,quick){
  const n=quick?100:112,radii=[10.35,10.9];while(radii.at(-1)<118)radii.push(radii.at(-1)*(1.072+.0011*radii.length));
  const pts=[],nor=[];
  for(const r of radii)for(let i=0;i<n;i++){const a=2*PI*(i+.5*(radii.indexOf(r)%2))/n,x=r*Math.sin(a),z=-r*Math.cos(a);pts.push([x,ground(x,z),z]);nor.push(null);}
  for(let j=0;j+1<radii.length;j++)for(let i=0;i<n;i++){
    const o=j%2,a=j*n+i,b=j*n+(i+1)%n,c=(j+1)*n+i,d=(j+1)*n+(i+1)%n,tris=o?[[a,b,d],[a,d,c]]:[[a,b,c],[b,d,c]];
    for(const t of tris){
      const m=t.reduce((s,v)=>add(s,pts[v],1/3),[0,0,0]),k=kits[sectorOf(m[0],m[2])];if(!k)continue;
      if(Math.hypot(m[0],m[2]+106)<20)continue;
      const f=cross(add(pts[t[1]],pts[t[0]],-1),add(pts[t[2]],pts[t[0]],-1)),q=f[1]<0?[t[0],t[2],t[1]]:t;
      for(const v of q){nor[v]??=groundNormal(pts[v][0],pts[v][2],.16+.012*Math.hypot(pts[v][0],pts[v][2]));k.vertex(pts[v],nor[v],{rgb:rockTone(pts[v],nor[v]),kind:16,light:0});}
    }
  }
}
/** Free-standing rock pinnacle rising out of the deep. */
export function pinnacle(k,x,z,foot,top,r,seed){
  const n=k.lod?15:20,m=k.lod?9:13;
  const ring=t=>Array.from({length:n},(_,i)=>{const a=2*PI*i/n,w=r*(1-.86*Math.pow(t,1.5))*(1+.55*(fbm(Math.sin(a)*1.3+seed,t*3.4,Math.cos(a)*1.3,3)-.5)*2*(1-.4*t))*(1+.10*Math.sin(t*19+seed+Math.sin(a*2)));return [x+w*Math.sin(a)+1.6*Math.sin(t*3+seed)*t,lerp(foot,top,t)+(fbm(a*2,t*4,seed)-.5)*2,z+w*Math.cos(a)];});
  const rings=Array.from({length:m},(_,i)=>ring(i/(m-1))),pts=rings.flat(),index=[];
  for(let i=0;i+1<m;i++)for(let j=0;j<n;j++){const a=i*n+j,b=i*n+(j+1)%n;index.push(a,b,a+n,b,b+n,a+n);}
  const c=pts.push([x+1.6*Math.sin(3+seed),top+.6,z])-1;for(let j=0;j<n;j++)index.push((m-1)*n+j,(m-1)*n+(j+1)%n,c);
  k.surface(pts,index,(p,q)=>({rgb:rockTone(p,q),kind:16,light:0}));
}

// ---------------------------------------------------------------- things that grow. Origin at the foot, metres, +y up.
const swell=(h,p=1.6)=>p3=>Math.min(1,Math.pow(Math.max(0,p3[1])/h,p));
/** Table coral: a short stem under wide tiers with a raised, knobbly rim. */
export function table(seed,hex,tip){return k=>{
  const r=seeded(seed),L=k.lod,base=lin(hex),pale=lin(tip),n=[26,16,10][L];
  k.lathe([[.20,-.25],[.12,.02],[.10,.22],[.17,.36]],[0,0,0],{rgb:base.map(v=>v*.55),kind:17,light:0},[9,6,4][L]);
  const tier=(cx,cy,cz,R,tilt)=>{
    const edge=Array.from({length:n},(_,i)=>1+.16*Math.sin(i/n*2*PI*3+seed)+.20*(r()-.5)),pts=[],q=[];
    for(const [f,y] of [[0,.0],[.38,.012],[.74,.05],[1,.085]])for(let i=0;i<n;i++){const a=2*PI*i/n,w=R*f*lerp(1,edge[i],f);pts.push([cx+w*Math.sin(a),cy+R*(y+.018*Math.sin(a*7+f*5)*f)+tilt*w*Math.sin(a),cz+w*Math.cos(a)]);q.push(f);}
    const under=pts.length;for(const [f,y] of [[1,.055],[.6,-.04],[.16,-.20]])for(let i=0;i<n;i++){const a=2*PI*i/n,w=R*f*lerp(1,edge[i],f)*.985;pts.push([cx+w*Math.sin(a),cy+R*y+tilt*w*Math.sin(a),cz+w*Math.cos(a)]);q.push(-1);}
    const idx=[],band=(o,p,flip)=>{for(let i=0;i<n;i++){const a=o+i,b=o+(i+1)%n,c=p+i,d=p+(i+1)%n;flip?idx.push(a,b,c,b,d,c):idx.push(a,c,b,b,c,d);}};
    for(let j=0;j<3;j++)band(j*n,(j+1)*n,false);band(3*n,under,false);if(L<2)for(let j=0;j<2;j++)band(under+j*n,under+(j+1)*n,false);
    k.surface(pts,idx,(_,nn,i)=>({rgb:q[i]<0?base.map(v=>v*.38):mixed(base,pale,smooth(.6,1,q[i])*.75),kind:17,light:0}),{uv:(p)=>[p[0],p[2]]});
    // Short upright branchlets give the plate its fur.
    const nubs=[46,10,0][L];for(let i=0;i<nubs;i++){const a=i*2.39996,f=Math.sqrt((i+.5)/nubs)*.96,j=Math.floor(((a/(2*PI))%1)*n),w=R*f*lerp(1,edge[j],f)*.97,x=cx+w*Math.sin(a),z=cz+w*Math.cos(a),y=cy+R*(.085*f*f)+tilt*w*Math.sin(a),h=(L?.085:.062)*(.7+.6*r()),s=h*(L?.34:.27);
      const t=[x+(r()-.5)*.03+.03*Math.sin(a)*f,y+h,z+(r()-.5)*.03+.03*Math.cos(a)*f];for(let e=0;e<3;e++){const u=e*2.094+a,v=u+2.094,p=[x+s*Math.sin(u),y-.01,z+s*Math.cos(u)],g=[x+s*Math.sin(v),y-.01,z+s*Math.cos(v)],nn=unit([Math.sin(u+1.047),.7,Math.cos(u+1.047)]);
        k.vertex(p,nn,{rgb:base,kind:17,light:0});k.vertex(g,nn,{rgb:base,kind:17,light:0});k.vertex(t,unit([nn[0]*.4,1,nn[2]*.4]),{rgb:pale,kind:17,light:0});}}
  };
  tier(0,.40,0,.95,.05);if(seed%2)tier(.38,.18,.42,.52,-.10);
};}
/** Boulder coral: a lobed dome with winding furrows. */
export function brain(seed,hex,kind='brain'){return k=>{
  const n=[20,13,9][k.lod],m=[9,6,4][k.lod],c=lin(hex),pts=[],idx=[];
  for(let j=0;j<=m;j++)for(let i=0;i<n;i++){const a=2*PI*i/n,b=.02+(PI*.62)*j/m,d=[Math.sin(b)*Math.sin(a),Math.cos(b),Math.sin(b)*Math.cos(a)],w=.62*(1+.34*(fbm(d[0]*1.9+seed,d[1]*1.9,d[2]*1.9,3)-.5)*2);pts.push([d[0]*w*1.12,d[1]*w*.86,d[2]*w]);}
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,a+n,b,b,a+n,b+n);}
  k.surface(pts,idx,(p,q)=>({rgb:c.map(v=>v*lerp(.45,1,smooth(-.5,.6,q[1]))),kind:kind==='brain'?22:17,light:0}),{uv:p=>[Math.atan2(p[0],p[2])*.62,Math.acos(Math.max(-1,Math.min(1,p[1]/.62)))*.62]});
};}
/** Staghorn thicket: forked antlers with pale growing tips. */
export function staghorn(seed,hex,tip){return k=>{
  const r=seeded(seed),L=k.lod,base=lin(hex),pale=lin(tip),sides=[5,4,3][L];
  const branch=(p,d,l,w,depth)=>{
    const q=add(p,d,l),end=depth===0,ring=(c,rad,t)=>{const u=unit(cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0])),v=cross(u,d);return Array.from({length:sides},(_,i)=>{const a=2*PI*i/sides,n=add(u.map(x=>x*Math.cos(a)),v,Math.sin(a));return [add(c,n,rad),n,t];});};
    const A=ring(p,w,0),B=ring(q,end?w*.42:w*.78,1),m=t=>({rgb:end?mixed(base,pale,t):base.map(v=>v*(depth>1?.6:.85)),kind:17,light:0});
    for(let i=0;i<sides;i++){const j=(i+1)%sides;for(const v of [A[i],B[i],A[j],A[j],B[i],B[j]])k.vertex(v[0],v[1],m(v[2]),[0,0]);}
    if(end){for(let i=0;i<sides&&L<2;i++){k.vertex(B[i][0],B[i][1],m(1));k.vertex(add(q,d,w*.8),d,m(1));k.vertex(B[(i+1)%sides][0],B[(i+1)%sides][1],m(1));}return;}
    const forks=depth>1&&r()<.45&&!L?3:2;for(let f=0;f<forks;f++)branch(q,unit(add(add(d.map(v=>v*1.1),[(r()-.5)*1.7,(r()-.25)*.9,(r()-.5)*1.7]),[0,.35,0])),l*(.72+.25*r()),w*.76,depth-1);
  };
  const arms=[8,6,5][L];for(let i=0;i<arms;i++){const a=i*2.4+r(),o=.30*Math.sqrt(i/arms);branch([o*Math.sin(a),-.08,o*Math.cos(a)],unit([Math.sin(a)*(.35+.5*r()),.9,Math.cos(a)*(.35+.5*r())]),.27*(.8+.4*r()),L?.055:.042,L===2?1:2);}
};}
/** Sea fan: one plane of forking ribs that leans with the swell. */
export function fan(seed,hex){return k=>{
  const r=seeded(seed),L=k.lod,c=lin(hex),depth=[6,5,3][L];k.flex=swell(1.5);
  const strip=(a,b,wa,wb,t)=>{const d=unit(add(b,a,-1)),s=[d[1],-d[0],0],nn=unit([d[0]*.2,.25,1]),m={rgb:c.map(v=>v*lerp(.55,1.1,t)),kind:18,light:0},q=[add(a,s,-wa),add(a,s,wa),add(b,s,wb),add(b,s,-wb)];for(const v of [0,1,2,0,2,3])k.vertex(q[v],nn,m);};
  const grow=(p,a,l,w,n)=>{const q=[p[0]+Math.sin(a)*l,p[1]+Math.cos(a)*l,p[2]+(r()-.5)*.10*l+.04*Math.sin(a*2)];strip(p,q,w,w*.75,1-n/depth);if(n<=0)return;const open=.34+.16*r();grow(q,a-open*(.7+.5*r()),l*(.80+.12*r()),w*.72,n-1);grow(q,a+open*(.7+.5*r()),l*(.80+.12*r()),w*.72,n-1);};
  grow([0,-.05,0],.05*(r()-.5),.26,L?.022:.016,depth);if(L<2)grow([.02,.18,0],.9,.20,.012,depth-2),grow([-.02,.16,0],-.95,.20,.012,depth-2);k.flex=0;
};}
export function barrel(seed,hex){return k=>{
  const n=[22,14,9][k.lod],c=lin(hex),prof=[[.26,-.1],[.34,.15],[.42,.45],[.40,.74],[.31,.90],[.25,.86],[.20,.50],[.0,.35]],pts=[],idx=[];
  for(const [j,[w,y]] of prof.entries())for(let i=0;i<n;i++){const a=2*PI*i/n,q=w*(1+(j<5?.13:.0)*(i%2?-1:1)+.05*Math.sin(a*2+seed));pts.push([q*Math.sin(a),y+.04*Math.sin(a+seed)*y,q*Math.cos(a)]);}
  for(let j=0;j+1<prof.length;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,b,a+n,b,b+n,a+n);}
  k.surface(pts,idx,(p,q,i)=>({rgb:c.map(v=>v*(i>=5*n?.22:lerp(.5,1,smooth(-.1,.8,p[1])))),kind:21,light:0}),{uv:p=>[Math.atan2(p[0],p[2])*.4,p[1]]});
};}
export function tubes(seed,hex){return k=>{
  const r=seeded(seed),c=lin(hex),n=[9,7,5][k.lod];
  for(let i=0;i<[7,5,4][k.lod];i++){const a=i*2.4+seed,h=.45+.55*r(),w=.065+.03*r(),b=[.17*Math.sin(a)*Math.sqrt(i/3),-.06,.17*Math.cos(a)*Math.sqrt(i/3)],t=[b[0]*2+.08*(r()-.5),h,b[2]*2+.08*(r()-.5)];
    const at=f=>[lerp(b[0],t[0],f*f),lerp(b[1],t[1],f),lerp(b[2],t[2],f*f)],ring=(f,q)=>Array.from({length:n},(_,j)=>{const g=2*PI*j/n,p=at(f);return [p[0]+q*Math.sin(g),p[1],p[2]+q*Math.cos(g)];});
    const rings=[ring(0,w*.8),ring(.5,w),ring(.96,w*1.22),ring(1,w*1.05),ring(.90,w*.72)];k.loft(rings,(ii)=>({rgb:c.map(v=>v*(ii>2?.25:ii?1:.6)),kind:21,light:0}),{crease:.1,caps:[false,true]});}
};}
/** Anemone: a skirt of soft tentacles around a pale mouth. */
export function anemone(seed,hex,tip){return k=>{
  const r=seeded(seed),c=lin(hex),pale=lin(tip),n=[46,20,10][k.lod],seg=k.lod?2:4;
  k.lathe([[.20,-.08],[.17,.06],[.21,.16],[.10,.20],[0,.17]],[0,0,0],{rgb:c.map(v=>v*.7),kind:18,light:0},[12,8,6][k.lod]);
  for(let i=0;i<n;i++){const a=i*2.39996,f=Math.sqrt((i+.5)/n),b=[.19*f*Math.sin(a),.16,.19*f*Math.cos(a)],l=.20+.12*r(),out=.25+1.0*f,w=k.lod?.026:.017;
    const p=t=>[b[0]+Math.sin(a+t*.5)*out*l*t,b[1]+l*t*(1.1-.55*t*f),b[2]+Math.cos(a+t*.5)*out*l*t],s=[Math.cos(a),0,-Math.sin(a)];
    k.flex=q=>Math.min(1,Math.max(0,q[1]-.14)*1.5+.25*Math.max(0,Math.hypot(q[0],q[2])-.2));
    for(let j=0;j<seg;j++){const A=p(j/seg),B=p((j+1)/seg),wa=w*(1-.55*j/seg),wb=w*(1-.55*(j+1)/seg)*(j+1===seg?.7:1),m=t=>({rgb:mixed(c,pale,t*t),kind:18,light:0}),nn=unit([Math.sin(a)*.6,.9,Math.cos(a)*.6]),v=[[add(A,s,-wa),j/seg],[add(A,s,wa),j/seg],[add(B,s,wb),(j+1)/seg],[add(B,s,-wb),(j+1)/seg]];
      for(const e of [0,1,2,0,2,3])k.vertex(v[e][0],nn,m(v[e][1]));}
    k.flex=0;}
};}
/** Ruffled leaf coral: overlapping upright sheets. */
export function lettuce(seed,hex,tip){return k=>{
  const r=seeded(seed),c=lin(hex),pale=lin(tip),nu=[9,6,4][k.lod],nv=[3,2,2][k.lod];
  for(let s=0;s<[6,4,3][k.lod];s++){const a0=s*2.4+seed,R=.16+.32*(s/6),wide=1.5+.6*r(),h=.30+.24*r();
    const pts=[],idx=[],q=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const t=j/nv,a=a0+(i/nu-.5)*wide,w=R+(.30+.05*Math.sin(i*2.2+s))*t*t*.8;pts.push([w*Math.sin(a),-.05+h*t*(1-.25*Math.abs(i/nu-.5)*2)+.03*Math.sin(i*1.9)*t,w*Math.cos(a)]);q.push(t);}
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*(nu+1)+i,b=a+nu+1;idx.push(a,a+1,b,a+1,b+1,b);}
    k.surface(pts,idx,(_,n,i)=>({rgb:mixed(c.map(v=>v*lerp(.35,1,q[i])),pale,smooth(.7,1,q[i])*.8),kind:23,light:0}));}
};}
/** Long kelp: a rope with paired blades, all the way up into the light. */
export function kelp(seed,h=7){return k=>{
  const r=seeded(seed),L=k.lod,stem=lin('#5c5a26'),leaf=lin('#5d6029'),tip=lin('#8a8238');k.flex=p=>Math.min(1,Math.max(0,p[1]/9));
  const curve=t=>[.35*Math.sin(t*3.1+seed)*t*h*.12+.5*t*t,h*t,.30*Math.cos(t*2.6+seed)*t*h*.12],n=[14,7,5][L];
  k.tube(Array.from({length:n+1},(_,i)=>curve(i/n)),t=>.040*(1-.6*t),{rgb:stem,kind:23,light:0},L?3:4,[false,false]);
  const blades=Math.round(h*[4.6,4.4,3.4][L]);
  for(let i=0;i<blades;i++){const t=.10+.88*i/blades,b=curve(t),a=i*2.4+seed,l=(.75+.45*r())*(1-.35*t),w=[.10,.12,.15][L]*(1-.3*t),d=[Math.sin(a),0,Math.cos(a)],s=[d[2],0,-d[0]],seg=L?2:3;
    const p=f=>[b[0]+d[0]*l*f*.8,b[1]+l*(.62*f-.45*f*f),b[2]+d[2]*l*f*.8],c=mixed(leaf,tip,t*.8*r());
    for(let j=0;j<seg;j++){const f=j/seg,g=(j+1)/seg,wa=w*Math.sin(PI*(.12+.80*f)),wb=j+1===seg?.004:w*Math.sin(PI*(.12+.80*g)),A=p(f),B=p(g),v=[add(A,s,-wa),add(A,s,wa),add(B,s,wb),add(B,s,-wb)],nn=unit([d[0]*.3,.9,d[2]*.3]);for(const e of [0,1,2,0,2,3])k.vertex(v[e],nn,{rgb:c.map(x=>x*(.8+.35*f)),kind:23,light:0});}}
  k.flex=0;
};}
export function grass(seed){return k=>{
  const r=seeded(seed),n=[26,14,8][k.lod],c=lin('#77803a'),pale=lin('#b3b061');k.flex=swell(.9,1.4);
  for(let i=0;i<n;i++){const a=r()*6.28,o=.34*Math.sqrt(r()),h=.42+.55*r(),b=[o*Math.sin(a),-.05,o*Math.cos(a)],f=r()*6.28,s=[Math.cos(f),0,-Math.sin(f)],lean=.16+.2*r(),w=[.014,.022,.034][k.lod],p=t=>[b[0]+Math.sin(f)*lean*t*t,h*t,b[2]+Math.cos(f)*lean*t*t],nn=unit([Math.sin(f)*.5,.8,Math.cos(f)*.5]);
    for(const [u,v] of k.lod?[[0,1]]:[[0,.55],[.55,1]]){const A=p(u),B=p(v),wa=w*(1-.5*u),wb=v===1?.002:w*(1-.5*v);const q=[add(A,s,-wa),add(A,s,wa),add(B,s,wb),add(B,s,-wb)];for(const e of [0,1,2,0,2,3])k.vertex(q[e],nn,{rgb:mixed(c.map(x=>x*.6),pale,e>1||e===3?v*.8:u*.8),kind:23,light:0});}}
  k.flex=0;
};}
export function boulder(seed,stretch=1){return k=>{
  const g=new T.IcosahedronGeometry(1,[3,2,1][k.lod]),p=g.attributes.position,map=new Map(),pts=[],idx=[],v=new T.Vector3();
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const key=v.toArray().map(x=>x.toFixed(4)).join();if(!map.has(key)){const n=v.toArray(),w=1+.75*(fbm(n[0]*1.15+seed,n[1]*1.15,n[2]*1.15,3)-.5)*2+.10*Math.sin(n[1]*7+seed);map.set(key,pts.push([n[0]*w*stretch,Math.max(-.55,n[1]*w*.78),n[2]*w])-1);}idx.push(map.get(key));}
  k.surface(pts,idx,(q,n)=>({rgb:rockTone([q[0]*2+seed*3,q[1]*2,q[2]*2],n),kind:16,light:0}));
};}

// ---------------------------------------------------------------- scatter
export const GROWTH={
  tableOchre:table(3,'#a9803f','#e3cf9a'),tableOlive:table(5,'#7f7d3a','#cfc888'),tableBlue:table(8,'#5f7684','#b9cbd0'),
  brainCream:brain(2,'#b9a978'),brainOlive:brain(6,'#8b8a4c'),brainRust:brain(11,'#9b6a44'),mound:brain(15,'#8a8468'),
  stagCream:staghorn(4,'#b08f57','#f0e3bd'),stagBlue:staghorn(9,'#5b7f98','#cfe0e6'),stagGold:staghorn(14,'#b98a2c','#f1d889'),
  fanRust:fan(3,'#a4562b'),fanGold:fan(7,'#c79431'),fanGrey:fan(12,'#7d93a3'),
  barrel:barrel(2,'#9a6d4b'),barrelGrey:barrel(5,'#7e8b88'),tubesGold:tubes(3,'#c9a03a'),tubesGrey:tubes(6,'#8ba0ad'),
  anemone:anemone(4,'#a98d58','#efe4bf'),anemoneOlive:anemone(9,'#6f7a3f','#d5d39a'),lettuce:lettuce(3,'#8a6a35','#d9bd78'),lettuceGrey:lettuce(8,'#667a80','#bccbca'),
  kelpA:kelp(2,7.5),kelpB:kelp(5,9.5),kelpC:kelp(9,5.5),grass:grass(4),grassB:grass(8),rockA:boulder(2,1.25),rockB:boulder(7,1),rockC:boulder(13,1.5),
};
const cache=new Map();
function model(name,lod){const key=name+lod;if(!cache.has(key)){const k=new Kit(lod);GROWTH[name](k);cache.set(key,k);}return cache.get(key);}
export function plant(kits,sectorOf,name,x,z,{scale=1,yaw=0,sink=.04,upright=.6,lod,y,pitch=0,squash=1}={}){
  const r=Math.hypot(x,z),level=lod??(r<12.5?0:r<17.5?1:2),k=kits[sectorOf(x,z)];if(!k)return;
  const n=groundNormal(x,z),tx=Math.atan2(n[2],n[1])*(1-upright),tz=-Math.atan2(n[0],n[1])*(1-upright),h=(y??ground(x,z))-sink*scale;
  // Tilt with the ground first, then turn: carried out as one matrix.
  const shade=.82+.36*noise(x*3.1,z*3.1,9),model1=model(name,level),part=new Kit(level);part.stamp(model1,{yaw,scale,squash,pitch});
  k.stamp(part,{at:[x,h,z],pitch:tx,roll:tz,tint:c=>c.map(v=>Math.min(1,v*shade))});
}
/** Colonies: each patch has a leading kind and a few companions, thick near the glass and thinner uphill. */
export function dress(kits,sectorOf,rich=1){
  const r=seeded(2024),taken=[],free=(x,z,q)=>{for(const [a,b,c] of taken)if((a-x)**2+(b-z)**2<(c+q)**2)return false;return true;};
  const mixes=[ // Leading kinds by patch, weights fall along the list.
    ['tableOchre','stagCream','brainCream','lettuce','fanRust','grass','tableOlive'],['stagBlue','tableBlue','mound','tubesGrey','lettuceGrey','fanGrey','anemone'],
    ['brainOlive','grass','tubesGrey','tableOlive','stagCream','anemoneOlive','grassB'],['stagGold','fanGold','tubesGold','tableOchre','brainRust','lettuce','fanRust'],['barrelGrey','rockB','brainCream','tableBlue','stagCream','grass','fanGrey']];
  const size={table:1.0,brain:.62,mound:.7,stag:.62,fan:.42,barrel:.45,tubes:.36,anemone:.34,lettuce:.5,grass:.3,rock:1},radius=name=>Object.entries(size).find(([k])=>name.startsWith(k))[1];
  const place=(name,x,z,s,o)=>{const q=radius(name)*s*.70;if(!free(x,z,q))return false;taken.push([x,z,q]);plant(kits,sectorOf,name,x,z,{scale:s,yaw:r()*6.28,...o});return true;};
  // Heroes, placed by hand where the eye rests.
  for(const [name,az,d,s,yaw] of [['rockA',-52,13.8,1.5,1],['tableOchre',-57,12.6,1.25,.4],['fanRust',-44,12.6,1.5,.75],['stagCream',-64,12.1,1.1,0],['brainCream',-50,11.9,.9,2],['barrel',-71,12.8,1.05,0],['anemone',-68,11.6,1.2,0],['tableBlue',-79,12.9,1.3,2],['fanGold',-88,12.3,1.5,1.55],['stagBlue',-84,11.9,1.0,1],['tubesGold',-94,12.4,1.4,0],['brainOlive',-98,13.4,1.5,1],['rockC',-105,14.2,1.7,2],['tableOlive',-108,12.4,1.2,1],['anemoneOlive',-60,11.5,1.0,2],['stagGold',-114,12.2,1.1,0],['fanRust',-120,12.6,1.6,2.1],['lettuce',-39,12.2,1.2,0],['rockB',-34,14.0,1.2,0],['tableOlive',-31,13.0,1.0,1],['stagBlue',-29,15.4,1.2,0],['fanGrey',-36,16.0,1.6,.6],
    ['rockB',38,12.9,1.0,1],['brainRust',33,12.0,.8,1],['fanGrey',47,12.0,1.2,-.8],['lettuceGrey',62,11.9,1.1,0],['stagCream',71,11.8,.9,0],['tubesGrey',84,11.9,1.2,0],['tableBlue',103,12.0,.9,1],['fanGold',112,12.1,1.2,-2],['rockA',118,12.8,.9,0]]){
    const x=d*Math.sin(az*D),z=-d*Math.cos(az*D);taken.push([x,z,radius(name)*s*.6]);plant(kits,sectorOf,name,x,z,{scale:s,yaw});}
  const tries=Math.round(840*rich);
  for(let i=0;i<tries;i++){
    const az=-24-r()*150,d=11.6+38*Math.pow(r(),1.75),x=d*Math.sin(az*D),z=-d*Math.cos(az*D);if(Math.abs(x)<5.6||ground(x,z)<-3)continue;
    if(d>16&&r()<(az<-116?.65:az<-84?.35:.08))continue; // Thinner where nobody looks while playing.
    const patch=fbm(x*.17+3,z*.17+8,2,2),mix=mixes[Math.floor(Math.min(.999,Math.max(0,(patch-.22)*1.75))*mixes.length)],thick=.35+.65*smooth(.40,.58,fbm(x*.24,z*.24+20,5,2));
    if(r()>thick*(d<20?1:.62))continue;
    const name=mix[Math.floor(Math.pow(r(),1.5)*mix.length)],s=(.55+.75*r())*(1+.028*Math.max(0,d-14));place(name,x,z,s);
  }
  for(let i=0;i<48*rich;i++){const az=-28-r()*150,d=17+34*r(),x=d*Math.sin(az*D),z=-d*Math.cos(az*D);place(['rockA','rockB','rockC'][i%3],x,z,.7+1.9*r(),{sink:.25});}
  for(let i=0;i<46*rich;i++){const az=26+r()*122,d=11.5+1.9*r(),x=d*Math.sin(az*D),z=-d*Math.cos(az*D);if(ground(x,z)<-2.2)continue;place(mixes[i%5][Math.floor(r()*6)],x,z,.4+.4*r());}
  // Beside the tunnel: low growth only.
  for(let i=0;i<80*rich;i++){const z=-13-46*r(),x=(r()<.62?-1:1)*(5.3+5.5*r());if(ground(x,z)<-3)continue;place(mixes[i%5][Math.floor(r()*7)],x,z,.55+.6*r());}
  // Kelp stands: behind on the left, a few ropes ahead on the left.
  for(const [az,d,n,w] of [[-134,18,7,3.2],[-160,21,6,3.6],[-37,26,5,3.2],[-101,27,5,4],[154,19,5,3]])for(let i=0;i<n;i++){const x=d*Math.sin(az*D)+(r()-.5)*2*w,z=-d*Math.cos(az*D)+(r()-.5)*2*w;if(Math.hypot(x,z)<13.5||Math.abs(x)<7||ground(x,z)<-3)continue;plant(kits,sectorOf,['kelpA','kelpB','kelpC'][i%3],x,z,{scale:.8+.4*r(),yaw:r()*6.28,upright:1,lod:Math.hypot(x,z)<17?1:2});}
}

// ---------------------------------------------------------------- the wreck
const wood=(hex='#6b5a42')=>paint(hex,'wood');
/** Broken hull of a wooden ship, bow to +x, keel on the ground. About 22 m long. */
export function wreck(k){
  const r=seeded(88),L=11.5,tones=['#6f5d43','#5f523f','#7b6a4c','#5a5546','#6a6b52'].map(lin);
  // Half section: keel to sheer. t along the hull (-1 stern, 1 bow), s up the side.
  const side=(t,s)=>{const full=Math.pow(Math.max(0,1-Math.pow(Math.abs(t+.08)/1.06,2.6)),.62)*(t<-.6?.94:1),b=3.3*full,y=.15+5.0*(s*.55+.45*s*s)+Math.pow(Math.abs(t),2.6)*(t>0?1.9:1.6)*(.3+.7*s);return [t*L+(t>.5?1.6*Math.pow(t-.5,1.2)*s:0)-(t<-.6?.8*(-.6-t)*s:0),y,b*Math.pow(Math.sin(Math.min(1,s*1.08+.02)*PI/2),.72)*(1-.12*smooth(.7,1,s))];};
  const point=(t,s,q)=>{const p=side(t,s);return [p[0],p[1],p[2]*q];};
  // Keel, stem and sternpost.
  k.sweep(Array.from({length:13},(_,i)=>{const t=-1+i/6;const p=side(t,0);return [p[0],p[1]-.45,0];}),.38,.55,wood('#54483a'));
  k.tube([[L-.2,1.8,0],[L+.9,3.6,0],[L+1.5,5.6,0],[L+1.7,7.6,0]],.24,wood('#54483a'),6);k.tube([[-L+.1,1.4,0],[-L-.5,4.0,0],[-L-.9,6.9,0]],.24,wood('#54483a'),6);
  const gone=(t,s,q)=>{const a=fbm(t*3.1+5+q,s*2.4,3,3);return q>0?a>.60-.10*s||(t>.18&&t<.62&&s>.36+.2*Math.sin(t*9)):a>.56-.22*s;};
  // Frames.
  for(let i=0;i<22;i++){const t=-.93+i*.0875;for(const q of [-1,1]){const top=q>0?(t>.1&&t<.7?.72+.25*r():.86+.16*r()):.75+.3*r(),pts=Array.from({length:7},(_,j)=>{const p=point(t,.03+j/6*(top-.03),q);return [p[0],p[1],p[2]-q*.12];});k.sweep(pts,.20,.17,wood(i%3?'#5e5140':'#6d604a'),{lift:-.08,bottom:true});}}
  // Strakes: short planks with open butts and holes.
  const rows=11;for(const q of [-1,1])for(let j=0;j<rows;j++){let t=-.97;while(t<.96){const l=.20+.16*r(),t1=Math.min(.97,t+l),s0=j/rows+.006,s1=(j+1)/rows-.008,mid=(t+t1)/2;
    if(!gone(mid,(s0+s1)/2,q)){const n=3,c=mixed(tones[Math.floor(r()*5)],lin('#6e7340'),.35*r()*(j/rows)),lift=.02+.05*r()*r(),sag=r()<.12?.25*r():0;
      for(let i=0;i<n;i++){const u0=lerp(t+.004,t1-.004,i/n),u1=lerp(t+.004,t1-.004,(i+1)/n),P=(u,s)=>{const p=point(u,s,q);return [p[0],p[1]-sag*(u-t)/l,p[2]+q*(lift+sag*(u-t)/l)];},c4=[P(u0,s0),P(u1,s0),P(u1,s1),P(u0,s1)],e=[[u0*L,s0*6],[u1*L,s0*6],[u1*L,s1*6],[u0*L,s1*6]];
        k.quad(...c4,{rgb:c,kind:19,light:0},e,[0,.1,q]);k.quad(...c4.map(p=>add(p,[0,0,-q*.07])),{rgb:c.map(v=>v*.6),kind:19,light:0},e,[0,.1,-q]);if(i===0||i===n-1||gone(mid,s1+.05,q))k.quad(c4[3],c4[2],add(c4[2],[0,0,-q*.07]),add(c4[3],[0,0,-q*.07]),{rgb:c.map(v=>v*.8),kind:19,light:0},[[0,0],[1,0],[1,.1],[0,.1]],[0,1,0]);}}
    t=t1;}}
  // Wales and the remains of the rail.
  for(const q of [-1,1])for(const [s,w] of [[.70,.22],[.99,.16]]){const a=q>0&&s>.9?[-.95,-.1]:[-.95,.92];k.sweep(Array.from({length:13},(_,i)=>{const p=point(lerp(a[0],a[1],i/12),s,q);return add(p,[0,0,q*.06]);}),.18,w,wood('#4f4537'),{lift:-w/2,bottom:true});}
  // Deck beams, some planks left on them, hatch coaming.
  for(let i=0;i<13;i++){const t=-.78+i*.125,p=point(t,.84,1),fall=r()<.3;if(i===7||i===9)continue;k.put({at:[p[0],p[1]-(fall?.9:0),0],pitch:fall?.28:0},k=>k.box(.24,.26,p[2]*1.94,[0,0,0],wood('#5d503d'),{bevel:.03,bottom:true}));}
  for(let i=0;i<30;i++){const t=-.80+r()*.95,w=point(t,.84,1),z=(r()-.5)*2*(w[2]-.4);if(Math.abs(z)<.9&&t>-.2)continue;k.put({at:[w[0],w[1]+.17,z],yaw:(r()-.5)*.05},k=>k.box(1.6+r()*1.8,.06,.26,[0,0,0],wood(i%2?'#7a6a4e':'#66593f'),{bevel:0,bottom:true}));}
  // Masts: one stump, one broken and leaning over the rail with its yard; the bowsprit.
  k.tube([[-3.6,1.2,0],[-3.7,5.2,.05],[-3.9,9.6,.15]],t=>.30-.05*t,wood('#75654a'),9);k.put({at:[-3.9,9.55,.15]},k=>{for(let i=0;i<6;i++)k.rod([.14*Math.sin(i),0,.14*Math.cos(i)],[.2*Math.sin(i),.5+.5*r(),.2*Math.cos(i)],.09,wood('#75654a'),{r1:.01,sides:4});});
  k.tube([[2.6,1.0,0],[2.7,4.6,.2]],.32,wood('#75654a'),9);k.tube([[2.7,4.9,.4],[4.2,6.6,2.6],[6.4,6.3,5.6],[8.6,5.0,8.6]],t=>.27-.15*t,wood('#6b5b42'),8);k.tube([[2.9,8.0,3.2],[5.4,6.6,4.2],[8.0,5.0,5.2]],t=>.14-.03*t,wood('#6b5b42'),6);
  k.tube([[L-.6,5.6,0],[L+3.2,7.6,.1],[L+6.4,9.0,.2]],t=>.24-.12*t,wood('#75654a'),7);k.tube([[L+1.6,7.4,0],[L+4.2,8.0,.1]],.02,wood('#3e3a30'),3);
  // Slack shrouds from the stump to the rail.
  for(const q of [-1,1])for(let i=0;i<4;i++){const e=point(-.38+i*.05,.99,q),m=[lerp(e[0],-3.8,.5),lerp(e[1],9.0,.5)-.5,lerp(e[2],.1,.5)];k.tube([e,m,[-3.85,9.0,.1]],.025,wood('#4b4a33'),3,[false,false]);}
  // Spilled cargo.
  for(const [x,z,s] of [[1.5,4.6,1],[3.0,5.2,.9],[2.4,6.0,1.05],[-5.5,5.0,.95],[6.4,4.4,.8]])k.put({at:[x,.35*s,z],yaw:r()*6,roll:r()<.6?PI/2:.2,scale:s},k=>k.lathe([[.0,-.5],[.30,-.5],[.38,-.2],[.39,.05],[.36,.30],[.29,.5],[0,.47]],[0,0,0],wood('#6d5536'),10));
}
/** Old stocked anchor, 3 m long, with a run of chain. Lies against the rim. */
export function anchor(k){
  const iron=paint('#7a5a44','rust'),old=paint('#5b574c','rust');
  k.tube([[0,.2,0],[0,3.1,0]],t=>.13-.05*t,iron,8);k.tube([[-1.15,1.05,0],[-.95,.52,0],[-.50,.16,0],[0,.03,0],[.50,.16,0],[.95,.52,0],[1.15,1.05,0]],t=>.10+.06*Math.sin(t*PI),iron,8);
  for(const s of [-1,1])k.put({at:[s*1.05,.90,0],roll:s*.55},k=>k.loft([[-.30,.02],[0,.36],[.34,.05]].map(([y,w])=>[[-w,y,.05],[w,y,.05],[w,y,-.05],[-w,y,-.05]]),iron,{crease:.7}));
  k.put({at:[0,2.75,0]},k=>k.tube([[0,0,-1.15],[0,.0,-.4],[0,0,.4],[0,0,1.15]],t=>.07+.07*Math.sin(t*PI),old,7));
  k.put({at:[0,3.28,0],pitch:PI/2},k=>k.tube(Array.from({length:13},(_,i)=>[.20*Math.sin(i*PI/6),0,.20*Math.cos(i*PI/6)]),.045,iron,6,[false,false]));
}
export function chain(k,points,s=.17){
  const iron=paint('#6b5848','rust');points.forEach((p,i)=>{const q=points[Math.min(points.length-1,i+1)],o=points[Math.max(0,i-1)],d=unit(add(q,o,-1)),u=i%2?[0,1,0]:unit(cross(d,[0,1,0]));const ring=Array.from({length:9},(_,j)=>{const a=j*PI/4;return add(add(p,d,s*1.1*Math.cos(a)),u,s*.62*Math.sin(a));});k.tube(ring,.034,iron,4,[false,false]);});
}
export function vent(k){ // Chimneys of a small warm spring.
  const c=lin('#5b554c'),top=lin('#b98a4a');for(const [x,z,h,w] of [[0,0,2.3,.42],[.7,.3,1.5,.32],[-.5,.5,1.1,.30],[.2,-.7,.8,.34]]){const n=k.lod?8:11,m=6,pts=[],idx=[];
    for(let j=0;j<=m;j++)for(let i=0;i<n;i++){const t=j/m,a=2*PI*i/n,q=w*(1.5-1.0*Math.pow(t,.6))*(1+.4*(noise(Math.sin(a)*2+x*9,t*6,Math.cos(a)*2)-.5));pts.push([x+q*Math.sin(a)+.1*Math.sin(t*4+x),h*t-.2,z+q*Math.cos(a)]);}
    for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,b,a+n,b,b+n,a+n);}
    k.surface(pts,idx,p=>({rgb:mixed(c,top,smooth(.55,1,p[1]/h)*.7),kind:16,light:0}));}
}
/** Everything outside that is modelled. Returns the place of the vent for the smoke. */
export function buildReef(kits,sectorOf,{quick=false}={}){
  terrain(kits,sectorOf,quick);
  const deep=kits.deep;deep.lod=1;
  pinnacle(deep,54,-47,-30,8.5,8.5,3);pinnacle(deep,70,-14,-32,3.5,9,8);pinnacle(deep,58,26,-30,10,8,5);pinnacle(deep,38,-72,-30,4,8,12);deep.lod=0;
  const w=[LEDGE.x-1.5,LEDGE.top-.35,LEDGE.z+.6];
  kits.wreck.put({at:w,yaw:LEDGE.turn+.42,roll:.05,pitch:-.30},wreck);
  dress(kits,sectorOf);
  // Growth on the ledge around the wreck.
  const r=seeded(5);for(let i=0;i<64;i++){const u=(r()-.5)*1.7*LEDGE.rx,v=(r()-.35)*1.5*LEDGE.rz,c=Math.cos(LEDGE.turn),s=Math.sin(LEDGE.turn),x=LEDGE.x+u*c+v*s,z=LEDGE.z-u*s+v*c;if(ground(x,z)<-1.4)continue;plant(kits,()=>'wreck',['tableOchre','fanRust','stagCream','brainCream','rockA','grass','tubesGold','fanGold','rockB','tableOlive','kelpC'][i%11],x,z,{scale:.9+1.0*r(),yaw:r()*6.28,lod:1});}
  const a=[12.5*Math.sin(56*D),0,-12.5*Math.cos(56*D)];a[1]=ground(a[0],a[2]);
  kits.shelf.put({at:add(a,[0,.12,0]),yaw:-56*D+.5,roll:-.52,pitch:-.26},anchor);
  const link=[];for(let i=0;i<17;i++){const t=i/16,az=(51-t*17)*D,d=12.2+.45*Math.sin(t*7),x=d*Math.sin(az),z=-d*Math.cos(az);link.push([x,ground(x,z)+.08+1.1*Math.pow(1-t,6),z]);}chain(kits.shelf,link,.15);
  const at=[24.5,0,-21];const vx=LEDGE.x+10.5*Math.cos(LEDGE.turn)+4*Math.sin(LEDGE.turn),vz=LEDGE.z-10.5*Math.sin(LEDGE.turn)+4*Math.cos(LEDGE.turn);
  kits.wreck.lod=1;kits.wreck.put({at:[vx,ground(vx,vz),vz],scale:1.25},vent);kits.wreck.lod=0;
  return [vx,ground(vx,vz)+2.6,vz];
}
