// The parts of the salt lake road: gates of one order in several states, posts and lamps, floating stairs,
// the harvesters' things on the left, the landing behind and the birds.
// +Y up, metres, local origin at the water line of the piece, faces look along +Z.
import {KIND,FRESH,MORTAR,add,clamp,cross,lerp,mix,mul,noise,pigment,pose,rng,smooth,sub,unit} from './kit.mjs';

export const stone=(random,warm=.35,c=1)=>({col:mul(pigment(random,warm),c),uv:[random(),0]});
const PALE=[.735,.680,.585],DARK=[.425,.360,.315];             // The two stones of the alternating arches.
const carved=c=>({col:mul(PALE,c??.92),kind:KIND.relief});
/** One slab of the carved course: number `i` of a row, so the pattern runs on from its neighbour. */
function frieze(k,i,l,h,d,[x,y,z],ends=true){
  const m=carved(.86+.14*noise(i*1.7,h*3)),u=i*l/h%8,g=.006;
  for(const s of [-1,1])k.face([x-l/2+g,y-h/2,z+s*d/2],[x+l/2-g,y-h/2,z+s*d/2],[x+l/2-g,y+h/2,z+s*d/2],[x-l/2+g,y+h/2,z+s*d/2],m,[0,0,s],[[u,0],[u+l/h,0],[u+l/h,1],[u,1]]);
  if(ends)for(const s of [-1,1])k.face([x+s*(l/2-g),y-h/2,z-d/2],[x+s*(l/2-g),y-h/2,z+d/2],[x+s*(l/2-g),y+h/2,z+d/2],[x+s*(l/2-g),y+h/2,z-d/2],m,[s,0,0],[[0,0],[d/h,0],[d/h,1],[0,1]]);
}
export const timber=(r=()=>.5,c=1)=>({col:mul([.330,.262,.200],(.72+.5*r())*c),kind:KIND.wood});
const bronze={col:[.235,.165,.085],kind:KIND.bronze},rope={col:[.46,.38,.26],kind:KIND.rope};
export const SALT=[.80,.79,.78];
const PI=Math.PI;

// ---- Arches --------------------------------------------------------------------------
/** Openings as curves over 0..1 from the right springing to the left one. h: height of the springing. */
const CURVE={
  round:(w,h)=>t=>[w*Math.cos(PI*t),h+w*Math.sin(PI*t)],
  horseshoe:(w,h)=>t=>{const a=lerp(-.46,PI+.46,t),r=w/Math.cos(.46);return [r*Math.cos(a),h+r*(Math.sin(a)+Math.sin(.46))];},
  pointed:(w,h)=>t=>{const s=t<.5?1:-1,u=t<.5?t*2:2-t*2,r=w*1.55,c=w-r,top=Math.acos(-c/r),a=u*top;return [s*(c+r*Math.cos(a)),h+r*Math.sin(a)];},
  // Three lobes: the outer two stand on the springing, the middle one crowns them.
  trefoil:(w,h)=>t=>{const s=t<.5?1:-1,u=t<.5?t*2:2-t*2,r=w*.5;
    if(u<.5){const a=lerp(-.16,1.605,u/.5);return [s*(r+r*Math.cos(a)),h+w*.08+r*Math.sin(a)];}
    const a=lerp(.263,PI/2,(u-.5)/.5);return [s*r*Math.cos(a),h+w*.45+r*Math.sin(a)];},
};
/** Stones of one order between an inner and an outer curve. `keep` leaves gaps, `tone` paints them. */
function ring(k,inner,outer,{n,thick,seed=1,keep=()=>true,tone,wear=.03,key=0,z=0,lite=false}){
  const random=rng(seed*31+7);
  for(let i=0;i<n;i++){
    if(!keep(i,n))continue;
    const middle=i===(n-1)/2,out=lite?0:(random()-.5)*.05,big=middle?key:0,m=tone(i,random);
    k.at(([x,y,q])=>{const t=(i+.5+x*.982)/n,a=inner(1-t),b=outer(1-t),u=y+.5;return [lerp(a[0],b[0],u),lerp(a[1],b[1],u)+big*(u-.3),q+z+out];},
      s=>{if(lite)s.bar(1,1,thick,[0,0,0],m);
        else{s.block(1,1,thick*(middle?1.10:1),[0,0,0],m,{wear,seed:seed+i*3,bottom:true,chip:6});}});
  }
  if(!lite)for(let i=0;i<n;i++)if(keep(i,n))k.at(([x,y,q])=>{const t=(i+.5+x)/n,a=inner(1-t),b=outer(1-t),u=y+.5;return [lerp(a[0],b[0],lerp(.06,.94,u)),lerp(a[1],b[1],lerp(.06,.94,u)),q+z];},
    s=>s.bar(1.0,1,thick-.12,[0,0,0],{col:MORTAR}));
}
const grow=(f,d)=>t=>{const e=.004,a=f(Math.max(0,t-e)),b=f(Math.min(1,t+e)),l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;const p=f(t);return [p[0]+(b[1]-a[1])/l*d,p[1]-(b[0]-a[0])/l*d];};

/** Engaged shaft with base and bell capital. */
function shaft(k,x,z,h,r,m,sides=10,y0=0){
  k.at(pose([x,y0,z]),b=>b.turned([[0,r*1.75],[.10,r*1.75],[.13,r*1.45],[.20,r*1.6],[.27,r*1.05],[h*.5,r*1.0],[h-.52,r*.95],[h-.48,r*1.22],[h-.42,r*1.02],[h-.10,r*1.75],[h-.09,r*1.95],[h,r*1.95]],sides,m,{cap:false}));
}

/** Rough underside of something torn from its bed: a noisy, tapering plug. */
export function fracture(k,w,d,h,{seed=1,sides=11}={}){
  const rows=[[0,1],[-.10,1.02],[-.30,.86],[-.52,.66],[-.74,.40],[-.92,.18],[-1,.03]],random=rng(seed*17+3),lean=[(random()-.5)*.5,(random()-.5)*.4];
  const at=(j,i)=>{const a=2*PI*i/sides,[y,r]=rows[j],c=Math.cos(a),s=Math.sin(a),p=.32; // Square plan above, crumbling below.
    const X=Math.sign(c)*Math.abs(c)**p,Z=Math.sign(s)*Math.abs(s)**p,sq=1-smooth(0,-.8,y),n=noise(c*2+seed*3,y*4+seed,s*2)-.5,q=r*(1+(j?1:0)*n*.95);
    return [lerp(c,X,sq)*w/2*q-lean[0]*w*y,y*h*(1+.35*(noise(c*3,seed,s*3)-.5)),lerp(s,Z,sq)*d/2*q-lean[1]*d*y];};
  for(let j=0;j+1<rows.length;j++)for(let i=0;i<sides;i++){
    const m={col:mul(mix(FRESH,[.42,.37,.33],noise(i*.9,j*1.3,seed)),.86+.3*random()),kind:KIND.fresh,uv:[random(),0],crease:.35},q=(i+1)%sides;
    k.quad(at(j+1,i),at(j+1,q),at(j,q),at(j,i),m);
  }
}
export function rubble(k,{s=1,seed=1,flat=.7,fresh=false}={}){
  const r=rng(seed*13+1),m=fresh?{col:mul(FRESH,.75+.3*r()),kind:KIND.fresh,uv:[r(),0]}:stone(r,.4);
  k.at(pose([0,0,0],r()*360,(r()-.5)*34,(r()-.5)*40),b=>b.at(([x,y,z])=>[x*(1+.22*y)+.18*z,y+x*.16,z*(1-.18*x)],
    c=>c.block(s*(.9+r()*.5),s*flat*(.7+r()*.5),s*(.7+r()*.5),[0,0,0],m,{wear:.10*s,seed,bottom:true})));
}

/**
 * One gate. style: opening curve or `lintel`; w: half opening; h: springing; ring: depth of the arch; thick: depth of the wall;
 * pier: width of a pier; wall: height of the masonry over the crown (0 leaves the bare arch).
 * keep(i,n): voussoirs that still stand. stump: height where the right pier is broken. lift: floats, with a torn underside.
 * lod 0 is carved, 1 keeps the masses, 2 is for reflections and the far stair.
 */
export function gate(k,{style='round',w=1.7,h=3.6,ringDepth=.72,thick=1.5,pier=1.25,wall=0,seed=1,lod=0,keep=()=>true,stump=0,lift=false,torn=0,cornice=true,course=.56,band=true}={}){
  const random=rng(seed*101+9),lite=lod>1,arch=style!=='lintel',u=Math.min(1,w/1.7),big=Math.max(1,w/3.2);
  const inner=thick*.60,step=arch?.30*u*big:0,X=w+step+pier/2,top=s=>stump&&s>0?stump:h;
  for(const s of [-1,1]){
    const H=top(s),cut=H<h;
    // Foot: two courses that spread the load, crusted by the lake.
    const foot=[[.34*big,pier+.44*big,thick+.44*big],[.26*big,pier+.22*big,thick+.22*big]];let y=lift?0:-.25;
    foot.forEach(([a,b,d],i)=>{const hh=a+(i||lift?0:.25);
      if(lite)k.bar(b,hh,d,[s*X,y+hh/2,0],stone(random),{bottom:lift});else for(const v of [-.5,.5]){const cutx=.5+(random()-.5)*.14;k.block(b*.5-.012,hh-.012,d,[s*X+v*b*.5,y+hh/2,0],stone(random,.5,.94),{wear:.055,seed:seed+i*7+v*2+s,bottom:lift,chip:8});}
      y+=hh;});
    const y0=y;
    // Coursed pier.
    for(let r=0;y<H-.02;r++){
      let c=Math.min(course*big*(.88+.26*random()),H-y);if(H-y-c<.2)c=H-y;const last=cut&&y+c>=H-.02;
      if(lite){k.bar(pier,H-y0,thick,[s*X,(H+y0)/2,0],{...stone(random),uv:[.3,0]});y=H;break;}
      const split=lod?[1]:[(r%2?.38:.62)+(random()-.5)*.08,1];let a=0;
      for(const e of split){const m=stone(random,.35),q=(e-a)*pier;
        k.at(pose([s*X+(random()-.5)*.02,y+c/2-(last&&e===1?c*.18:0),0],(random()-.5)*(last?5:.4),0,last?(random()-.5)*7:0),b=>b.block(q-.014,c-.014,thick+(random()-.5)*.03,[((a+e)/2-.5)*pier,0,0],m,{wear:r<2?.055:.032,seed:seed*3+r*5+a*9+s,top:cut&&last||true,chip:7}));a=e;}
      y+=c;
    }
    if(!lite)k.bar(pier-(lod?.16:.085),H-y0-.1,thick-(lod?.16:.085),[s*X,(H+y0)/2-.05,0],{col:MORTAR});
    if(arch){ // Inner order with a shaft in each corner of the reveal.
      const c={...stone(random,.15,1.03)};
      if(lite)k.bar(step+.1,H-y0,inner,[s*(w+step/2),(H+y0)/2,0],c);
      else{let q=y0;for(let r=0;q<H-.02;r++){const a=Math.min((lod?1.6:.92)*big*(.9+.2*random()),H-q);k.block(step+.16,a-.012,inner,[s*(w+step/2+.05),q+a/2,0],stone(random,.15,1.02),{wear:.028,seed:seed+r*11+s*3,chip:4});q+=a;}
        for(const f of [-1,1])if(!cut||f<0)shaft(k,s*(w+step*.42),f*(inner/2+(thick-inner)*.25),(cut?H*.7:H)-y0,.088*big*Math.min(1,thick),{...stone(random,.1,1.06),crease:1.1},lod?6:10,y0);}
    }
    if(cut){for(let i=0;i<(lite?0:5);i++)k.at(pose([s*X+(random()-.5)*pier*.7,H+.05,(random()-.5)*thick*.6]),b=>rubble(b,{s:.22+.2*random(),seed:seed+i,fresh:i%2>0}));}
    else{ // Carved necking, then an impost of three widening courses.
      const b=pier+(arch?step+.10:0),cx=s*(X-(arch?(step+.10)/2:0)),t=.075*big;
      if(band&&!lite){frieze(k,0,pier+.05,.36*big,thick+.05,[s*X,h-.62*big,0]);}
      if(lite)k.bar(b+.3,.34*big,thick+.3,[cx,h-.17*big,0],{col:mul(PALE,.95),uv:[.4,0]});
      else for(const [d,e,g] of [[.30*big,.13*big,.06],[.18*big,.12*big,.16],[.055*big,.15*big,.26]])k.block(b+g*2*big*.75,e,thick+g*2*big*.75,[cx,h-d,0],stone(random,.12,1.02),{wear:.022,seed:seed+d*50+s,bottom:true,chip:9});
    }
    if(lift)k.at(pose([s*X,0,0]),b=>fracture(b,pier+.42*big,thick+.42*big,(1.0+.9*random())*pier*1.05,{seed:seed+s*2,sides:lite?7:12}));
    if(lift&&!lite)for(let i=0;i<5;i++)k.at(pose([s*X+(random()-.5)*pier*1.5,-pier*(1.2+.35*i+.3*random()),(random()-.5)*thick]),b=>rubble(b,{s:(.34-.045*i)*pier,seed:seed*5+i+s,fresh:true}));
  }
  const n=q=>{const v=Math.round(q);return v%2?v:v+1;};
  if(arch){
    const f=CURVE[style](w,h),R=w+step,oc=CURVE[style==='horseshoe'||style==='pointed'?style:'round'],g=oc(R,h),o=style==='horseshoe'?grow(g,ringDepth):oc(R+ringDepth,h),span=PI*(R+ringDepth/2);
    const lower=style==='trefoil'?CURVE.round(R+.06,h):style==='horseshoe'?grow(f,step+.10):oc(R+.06,h);
    // Trefoil: everything between the lobes and the outer order is one thin plate of stones.
    ring(k,f,lower,{n:n(style==='trefoil'?lite?17:25:lite?9:span/(.62*big)),thick:inner*(style==='trefoil'?.8:1),seed:seed+2,keep,lite,wear:.022,tone:(i,r)=>stone(r,.12,1.03)});
    ring(k,g,o,{n:n(lite?11:span/(.58*big)),thick,seed:seed+5,keep,lite,key:.16*big,wear:.034,tone:(i,r)=>({col:mul(i%2?PALE:DARK,.88+.24*r()),uv:[r(),0]})});
    if(!lite)ring(k,grow(o,-.005),grow(o,.15*big),{n:n(span/(.95*big)),thick:thick+.20*big,seed:seed+8,keep:(i,m)=>keep(i,m)&&!(i%9===4&&!wall),lite,wear:.022,tone:(i,r)=>stone(r,.1,1.0)});
    if(wall){ // Masonry up to a cornice; `torn` eats its right corner.
      const W=R+pier,crown=h+R+ringDepth,T=crown+wall,inside=(q,y)=>Math.hypot(q-W,y-h)<R+ringDepth+.10,eat=q=>torn?T-Math.max(0,q/(2*W)-(1-torn))*2.9*(T-h)*(.8+.4*noise(q*.7,seed)):T;
      {const a=[],q=lite?.42:.375;for(let i=0;i<=10;i++){const x=-W+2*W*i/10,b=Math.abs(x)<R+ringDepth?h+Math.sqrt(Math.max(0,(R+ringDepth)**2-x*x)):h;a.push([x,b,Math.max(b+.1,eat(x+W))]);}
        for(let i=0;i<10;i++){const [x0,b0,t0]=a[i],[x1,b1,t1]=a[i+1],m=stone(random),z=thick*q;
          k.face([x0,b0,z],[x1,b1,z],[x1,t1,z],[x0,t0,z],m,[0,0,1]);k.face([x0,t0,z],[x1,t1,z],[x1,t1,-z],[x0,t0,-z],m,[0,1,0]);
          if(!i)k.face([x0,b0,z],[x0,b0,-z],[x0,t0,-z],[x0,t0,z],m,[-1,0,0]);if(i===9)k.face([x1,b1,z],[x1,b1,-z],[x1,t1,-z],[x1,t1,z],m,[1,0,0]);}}
      if(!lite)k.masonry([-W,0],[W,0],thick*.88,eat,{y0:h+.01,block:[(lod?1.7:1.25)*big,(lod?.86:.60)*big],seed:seed+4,wear:.036,gap:inside});
      const cb=Math.round(2*W/(.92*big));
      if(cornice){ // Carved frieze, corbels, two courses.
        for(let i=0;i<cb;i++){const x=-W+2*W*(i+.5)/cb;if(torn&&x+W>2*W*(1-torn)-.2)continue;const l=2*W/cb;
          if(lite){if(i%3===1)k.bar(l*3,.6*big,thick*1.2,[x,T+.3*big,0],{col:mul(PALE,.95),uv:[.4,0]});continue;}
          frieze(k,i,l,.44*big,thick*.96,[x,T+.22*big,0]);
          for(const f of [-1,1])k.block(l*.42,.24*big,.22*big,[x,T+.56*big,f*(thick*.5+.05*big)],stone(random,.1),{wear:.03,seed:i+3,bottom:true});
          k.block(l-.014,.24*big,thick+.14*big,[x,T+.56*big,0],stone(random,.2,.94),{wear:.03,seed:i+5});
          k.block(l-.014,.26*big,thick+.56*big,[x+(random()-.5)*.02,T+.81*big,(random()-.5)*.03],stone(random,.1),{wear:.05,seed:i+9,bottom:true,chip:12});}
      }
    }
  }else{ // Lintel gate: a jointed flat arch, a carved course and a heavy slab, one end slipped.
    const W=w+pier,L=ringDepth;
    if(lite){k.bar(2*W+.1,L,thick,[0,h+L/2,0],stone(random));k.bar(2*W+.7,.42*big,thick+.6,[0,h+L+.55*big,0],{col:mul(PALE,.95),uv:[.4,0]});}
    else{
      const c=9,half=W+.02;for(let i=0;i<c;i++){const a=(i-c/2)/c,b=(i+1-c/2)/c,key=i===(c-1)/2;
        k.at(([x,y,z])=>{const t=lerp(a,b,x*.988+.5),v=y/L+.5;return [t*2*half*(.90+.10*v),h+y+L/2-(key?.10:0),z];},s=>s.block(1,L,thick*(key?1.08:.98),[0,0,0],{col:mul(i%2?PALE:DARK,.88+.24*random()),uv:[random(),0]},{wear:.030,seed:seed+i,bottom:true,chip:5}));}
      k.bar(2*W-.3,L-.1,thick-.14,[0,h+L/2,0],{col:MORTAR});
      const y=h+L,m=Math.round(2*W/1.0);for(let i=0;i<m;i++){const x=-W+2*W*(i+.5)/m;frieze(k,i,2*W/m,.46,thick*.94,[x,y+.23,0]);}
      for(let i=0;i<4;i++){const l=(2*W+.5)/4,slip=i===3?.07:0;k.at(pose([-W-.25+l*(i+.5)+slip,y+.60+(random()-.5)*.01,0],i===3?2.6:(random()-.5)*.5,0,i===3?-1.6:0),b=>{b.block(l-.02,.24,thick+.30,[0,0,0],stone(random,.2),{wear:.05,seed:i+3,bottom:true});b.block(l-.02,.26,thick+.66,[0,.25,0],stone(random,.1),{wear:.065,seed:i+13,bottom:true,chip:12});});}
      for(let i=0;i<3;i++)k.at(pose([(-.6+i*.5)*W,y+1.14+.02*i,(random()-.5)*.2],random()*8-4),b=>b.block(.9*W*.5,.36,thick*.7,[0,0,0],stone(random,.3),{wear:.08,seed:i+23,chip:12}));
    }
  }
}

/** Two arches that share a slim middle column. */
export function arcade(k,{w=1.35,h=3.0,thick=1.15,pier=1.0,seed=1,lod=0,keep=()=>true}={}){
  const random=rng(seed*7+1),lite=lod>1,C=w+.24;
  for(const s of [-1,1])k.at(pose([s*C,0,0]),b=>{
    for(const e of [s]){ // Outer pier only.
      let y=-.25;const X=w+pier/2;for(const [a,p] of [[.58,.40],[.26,.20]]){b[lite?'bar':'block'](pier+p,a-.012,thick+p,[e*X,y+a/2,0],stone(random,.5,.94),{wear:.055,seed:seed+a*9});y+=a;}
      while(y<h-.02){const c=Math.min((lite?9:.54)*(.88+.26*random()),h-y);b[lite?'bar':'block'](pier,c-.014,thick,[e*X,y+c/2,0],stone(random),{wear:.034,seed:seed+y*9,chip:7});y+=c;}
      if(!lite)b.bar(pier-.12,h,thick-.12,[e*X,h/2,0],{col:MORTAR});
      for(const [d,g] of [[.26,.10],[.09,.24]])b[lite?'bar':'block'](pier+g*2,.16,thick+g*2,[e*X,h-d,0],stone(random,.1,1.02),{wear:.022,seed:seed+d*50,bottom:true});
    }
    const f=CURVE.horseshoe(w,h),stands=(i,n)=>s<0||keep(i,n);
    ring(b,f,grow(f,.52),{n:lite?9:13,thick,seed:seed+s+3,keep:stands,lite,key:.10,wear:.03,tone:(i,r)=>({col:mul(i%2?PALE:DARK,.88+.24*r()),uv:[r(),0]})});
    if(!lite)ring(b,grow(f,.515),grow(f,.64),{n:11,thick:thick+.18,seed:seed+s+6,keep:stands,wear:.02,tone:(i,r)=>stone(r,.1)});
  });
  // Twin shafts in the middle.
  if(lite)k.bar(.42,h+.2,.9,[0,h/2,0],stone(random,.1));
  else{for(const z of [-.28,.28])shaft(k,0,z,h-.1,.165,{...stone(random,.1,1.05),crease:1.1},12,.1);k.block(.98,.42,1.3,[0,-.02,0],stone(random,.4,.94),{wear:.05,seed:4});k.block(.86,.22,1.24,[0,h-.10,0],stone(random,.1),{wear:.03,seed:5,bottom:true});}
}

// ---- Along the lane ------------------------------------------------------------------
/** Low mooring post of the road. With a lamp it carries a square lantern. */
export function post(k,{h=.92,seed=1,lod=0,lamp=false,broken=0}={}){
  const r=rng(seed*19+5),m=stone(r,.3),lite=lod>1,n=lod?6:8;
  if(lite){k.bar(.40,h+.2,.40,[0,h/2-.1,0],m,{taper:.82});}
  else{
    k.block(.60,.42,.60,[0,-.05,0],stone(r,.5,.92),{wear:.05,seed,chip:9});
    const H=broken?h*broken:h;
    k.turned([[.14,.235],[.20,.235],[.24,.205],[H*.55,.192],[H-.16,.178],[H-.13,.225],[H-.05,.225],[H,.15]],n,{...m,crease:.9},{centre:[0,H+(broken?-.05:.07),0],shape:(a,y,q,j)=>{const e=broken&&j>5?(noise(Math.sin(a)*3+seed,y*4,Math.cos(a)*3)-.5)*.3:0;return [q*Math.sin(a+PI/n),y+e,q*Math.cos(a+PI/n)];}});
  }
  if(lamp)k.at(pose([0,h,0]),b=>lantern(b,{lod,seed}));
}
/** Small square lantern: four panes in a bronze frame under a pyramid. */
export function lantern(k,{s=1,lod=0}={}){
  const w=.13*s,h=.30*s;
  k.bar(w*2.5,.045*s,w*2.5,[0,.03*s,0],bronze);
  const g={col:[1,.70,.36],kind:KIND.glow};
  for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]){const t=[z,0,-x];
    const P=(u,y)=>[x*w*.86+t[0]*w*.86*u,y,z*w*.86+t[2]*w*.86*u];k.face(P(-1,.055*s),P(1,.055*s),P(1,.055*s+h),P(-1,.055*s+h),g,[x,0,z],[[-1,-1],[1,-1],[1,1],[-1,1]]);}
  if(lod<2)for(const x of [-1,1])for(const z of [-1,1])k.bar(.028*s,h+.02,.028*s,[x*w*.92,.055*s+h/2,z*w*.92],bronze);
  k.turned([[.055*s+h,w*1.62],[.085*s+h,w*1.62],[.20*s+h,w*.50],[.235*s+h,w*.50]],4,{...bronze,crease:.4},{shape:(a,y,r)=>[r*Math.sin(a+PI/4),y,r*Math.cos(a+PI/4)],base:true,centre:[0,.33*s+h,0]});
}

// ---- The road into the clouds --------------------------------------------------------
/** Broad flight of steps along the points [x,y,z]; torn underneath, open where `gap(t)` says so. */
export function stair(k,points,{wide=7,rise=.52,seed=1,lod=0,gap=()=>false}={}){
  const seg=points.slice(1).map((p,i)=>Math.hypot(...sub(p,points[i]))),L=seg.reduce((a,b)=>a+b,0);
  const at=t=>{let s=clamp(t)*L,i=0;while(i<seg.length-1&&s>seg[i]){s-=seg[i];i++;}
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)],u=s/seg[i];
    return [0,1,2].map(q=>.5*(2*b[q]+(c[q]-a[q])*u+(2*a[q]-5*b[q]+4*c[q]-d[q])*u*u+(3*b[q]-a[q]-3*c[q]+d[q])*u**3));};
  const n=Math.round((points.at(-1)[1]-points[0][1])/(rise*(lod?2:1))),random=rng(seed*5+1);
  for(let i=0;i<n;i++){
    const t=(i+.5)/n;if(gap(t))continue;
    const p=at(t),a=at(t-.5/n),b=at(t+.5/n),d=unit([b[0]-a[0],0,b[2]-a[2]]),side=[-d[2],0,d[0]],run=Math.hypot(b[0]-a[0],b[2]-a[2]),h=b[1]-a[1];
    const edge=Math.min(1,...[1,2].flatMap(q=>[gap(t+q/n)?q*.34+.2:1,gap(t-q/n)?q*.34+.2:1])),W=wide*(.88+.12*edge+(random()-.5)*.05*(1-edge*.6)),m=stone(random,.2,1.0),low=h*(1.9+1.5*edge+1.3*noise(i*.8,seed));
    const P=(u,y,v)=>[p[0]+side[0]*u*W/2+d[0]*v*run*.53,p[1]+y,p[2]+side[2]*u*W/2+d[2]*v*run*.53];
    k.face(P(-1,h/2,-1),P(1,h/2,-1),P(1,h/2,1),P(-1,h/2,1),m,[0,1,0]);
    k.face(P(-1,-h*.7,-1),P(1,-h*.7,-1),P(1,h/2,-1),P(-1,h/2,-1),m,mul(d,-1));
    const dark={col:mul(m.col,.80),kind:KIND.fresh,uv:m.uv};
    for(const s of [-1,1]){k.face(P(s,-low*.55,-1),P(s,-low*.55,1),P(s,h/2,1),P(s,h/2,-1),m,mul(side,s));}
    k.face(P(-1,-low*.55,-1),P(0,-low,-.6),P(0,-low,1),P(-1,-low*.55,1),dark,[0,-1,0]);k.face(P(1,-low*.55,-1),P(0,-low,-.6),P(0,-low,1),P(1,-low*.55,1),dark,[0,-1,0]);
    if(gap(t-1/n)||gap(t+1/n))for(let q=0;q<(lod?1:4);q++)k.at(pose([...P((random()-.5)*1.6,-low-.6-1.6*random(),gap(t-1/n)?-2*random()-1:1+2*random())]),c=>rubble(c,{s:.5+.9*random(),seed:seed+i+q,fresh:true}));
  }
  return at;
}

// ---- Left: the salt harvest ----------------------------------------------------------
export function saltCone(k,{r=.95,h=1.02,seed=1,sides=18,cut=false}={}){
  const m={col:SALT,kind:KIND.salt,crease:1.0,uv:[noise(seed,2)*3,0]},rows=[[-.12,1.30],[.0,1.20],[.05,1.04],[.18,.86],[.40,.64],[.62,.42],[.80,.23],[.93,.10]];
  k.turned(rows.map(([y,q])=>[y*h,q*r]),sides,j=>({...m,col:mul(SALT,j<2?.86:1)}),{centre:[.02,h*.985,0],shape:(a,y,q,j)=>{
    const n=noise(Math.sin(a)*2.0+seed*3,y*2.2,Math.cos(a)*2.0)-.5,f=noise(Math.sin(a)*6+seed,y*6,Math.cos(a)*6)-.5;let e=q*(1+.34*n+.12*f);
    if(cut){const g=Math.cos(a-.6);if(g>.35)e*=1-.42*smooth(.35,.95,g)*(1-y/h);}return [e*Math.sin(a),y,e*Math.cos(a)];}});
}
export function rake(k,{l=2.1,seed=1}={}){ // Head at the origin, pole up +Y.
  const r=rng(seed),m=timber(r,1.1);k.rod([0,.0,0],[.02,l,.03],.021,m,6,.017);k.bar(.62,.055,.05,[0,.0,0],m);
  for(let i=0;i<9;i++)k.bar(.018,.13,.018,[-.27+i*.0675,-.085,0],timber(r,.85),{taper:1.5});
}
export function plank(k,a,b,w,t,m,up=[0,1,0]){const d=unit(sub(b,a)),s=unit(cross(d,up)),u=cross(s,d),P=(p,i,j)=>add(p,add(mul(s,i*w/2),mul(u,j*t/2)));
  for(const j of [-1,1])k.face(P(a,-1,j),P(b,-1,j),P(b,1,j),P(a,1,j),m,mul(u,j));for(const i of [-1,1])k.face(P(a,i,-1),P(b,i,-1),P(b,i,1),P(a,i,1),m,mul(s,i));
  k.face(P(a,-1,-1),P(a,1,-1),P(a,1,1),P(a,-1,1),m,mul(d,-1));k.face(P(b,-1,-1),P(b,1,-1),P(b,1,1),P(b,-1,1),m,d);}
/** Two-wheeled hand cart with a heap of salt. */
export function cart(k,{seed=1}={}){
  const r=rng(seed*3),R=.52,cy=R;
  for(const s of [-1,1]){const x=s*.62;
    k.at(pose([x,cy,0],0,0,0),b=>{const n=18,m=timber(r,.9),iron={col:[.15,.12,.10],kind:KIND.bronze};
      for(let i=0;i<n;i++){const a=2*PI*i/n,c=2*PI*(i+1)/n,P=(t,q,z)=>[z,q*Math.sin(t),q*Math.cos(t)],mid=(a+c)/2,o=[0,Math.sin(mid),Math.cos(mid)];
        b.face(P(a,R,-.035),P(c,R,-.035),P(c,R,.035),P(a,R,.035),iron,o);b.face(P(a,R-.085,-.03),P(c,R-.085,-.03),P(c,R-.085,.03),P(a,R-.085,.03),m,mul(o,-1));
        for(const z of [-1,1])b.face(P(a,R-.085,z*.032),P(c,R-.085,z*.032),P(c,R,z*.032),P(a,R,z*.032),m,[z,0,0]);}
      for(let i=0;i<8;i++){const a=2*PI*(i+.5)/8;b.rod([0,.06*Math.sin(a),.06*Math.cos(a)],[0,(R-.08)*Math.sin(a),(R-.08)*Math.cos(a)],.022,m,4,.017);}
      b.rod([-.09,0,0],[.09,0,0],.075,m,8);b.rod([-.10,0,0],[.10,0,0],.03,iron,6);});}
  k.rod([-.7,cy,0],[.7,cy,0],.034,timber(r,.8),6);
  const floor=cy+.09;for(let i=0;i<5;i++)k.bar(.17,.035,1.42,[-.38+i*.19,floor,0],timber(r));
  for(const s of [-1,1]){k.bar(.035,.19,1.46,[s*.485,floor+.115,0],timber(r,1.05));k.bar(.035,.17,1.46,[s*.505,floor+.30,0],timber(r,.95));for(const z of [-.62,0,.62])k.bar(.05,.44,.05,[s*.535,floor+.19,z],timber(r,.8));
    plank(k,[s*.40,floor-.06,-.7],[s*.33,.30,2.0],.055,.065,timber(r,1.05));}
  for(const z of [-.72,.72])for(const y of [.115,.30])k.bar(.98,.17,.032,[0,floor+y,z],timber(r));
  k.rod([-.37,.33,1.86],[.37,.33,1.86],.024,timber(r,1.1),6);for(const s of [-1,1])k.rod([s*.36,floor-.02,1.05],[s*.36,-.03,1.12],.026,timber(r,.8),5);
  k.at(([x,y,z])=>[x*.47,floor+.20+y*.36,z*.68],b=>saltCone(b,{r:.98,h:1.0,seed:7,sides:16}));
}
/** Flat punt lying dry: lofted sides, ribs, thwarts, bottom boards. */
export function punt(k,{l=4.6,seed=1}={}){
  const r=rng(seed*11),N=10,sec=u=>{const e=Math.abs(u*2-1),w=.62*(1-.52*e**2.6),y=.06+.30*e**2.4;return {z:(u-.5)*l*(1),w,y,g:.46+.22*e**2,f:w*.74};};
  for(let i=0;i<N;i++){const a=sec(i/N),b=sec((i+1)/N),m=timber(r,.95),im=timber(r,.70),paint={col:mul([.185,.255,.300],.85+.3*r()),kind:KIND.wood};
    k.face([-a.f,a.y,a.z],[a.f,a.y,a.z],[b.f,b.y,b.z],[-b.f,b.y,b.z],m,[0,-1,0]);k.face([-a.f,a.y+.03,a.z],[a.f,a.y+.03,a.z],[b.f,b.y+.03,b.z],[-b.f,b.y+.03,b.z],im,[0,1,0]);
    for(const s of [-1,1]){const M=(q,t)=>[s*lerp(q.f,q.w,t),lerp(q.y,q.g,t),q.z];
      k.face(M(a,0),M(b,0),M(b,.5),M(a,.5),m,[s,-.3,0]);k.face(M(a,.5),M(b,.5),M(b,1),M(a,1),paint,[s,-.3,0]);
      const I=(q,t)=>[s*(lerp(q.f,q.w,t)-.032),lerp(q.y+.03,q.g,t),q.z];k.face(I(a,0),I(b,0),I(b,1),I(a,1),im,[-s,.2,0]);
      k.face([s*(a.w+.03),a.g+.02,a.z],[s*(b.w+.03),b.g+.02,b.z],[s*(b.w-.05),b.g+.02,b.z],[s*(a.w-.05),a.g+.02,a.z],timber(r,1.15),[0,1,0]);
      k.face([s*(a.w+.03),a.g+.02,a.z],[s*(b.w+.03),b.g+.02,b.z],[s*(b.w+.03),b.g-.04,b.z],[s*(a.w+.03),a.g-.04,a.z],timber(r,1.05),[s,0,0]);}}
  for(const e of [0,1]){const a=sec(e),s=e?1:-1;k.face([-a.f,a.y,a.z],[a.f,a.y,a.z],[a.w,a.g+.02,a.z],[-a.w,a.g+.02,a.z],timber(r),[0,0,s]);k.face([-a.f,a.y,a.z-s*.03],[a.f,a.y,a.z-s*.03],[a.w,a.g+.02,a.z-s*.03],[-a.w,a.g+.02,a.z-s*.03],timber(r,.8),[0,0,-s]);}
  for(const u of [.22,.5,.76]){const q=sec(u);k.bar(q.w*1.94,.04,.24,[0,q.g-.09,q.z],timber(r,1.1));}
  for(const u of [.12,.32,.42,.62,.88]){const q=sec(u);for(const s of [-1,1])plank(k,[s*(q.f-.04),q.y+.03,q.z],[s*(q.w-.05),q.g,q.z],.05,.035,timber(r,.85),[0,0,1]);k.bar(q.f*1.8,.035,.05,[0,q.y+.045,q.z],timber(r,.85));}
  plank(k,[-.30,.50,-1.5],[.12,.50,1.75],.045,.04,timber(r,1.2));plank(k,[.05,.505,1.7],[.20,.505,2.15],.17,.025,timber(r,1.2));
}
/** Sagging line between two points. */
export function line(k,a,b,sag,r=.012,n=7,m=rope){let p=a;for(let i=1;i<=n;i++){const t=i/n,q=mix(a,b,t);q[1]-=sag*4*t*(1-t);k.rod(p,q,r,m,3);p=q;}}
export function stake(k,{h=1.3,seed=1,tilt=0}={}){const r=rng(seed*7+2),m=timber(r,.8);k.at(pose([0,0,0],r()*360,tilt),b=>{b.turned([[-.2,.062],[.05,.066],[h*.5,.056],[h-.05,.052],[h,.036]],7,{...m,crease:.9},{shape:(a,y,q)=>[q*(1+.18*(noise(a*2,y*3,seed)-.5))*Math.sin(a),y,q*Math.cos(a)]});b.turned([[h*.70,.074],[h*.70+.05,.080],[h*.70+.10,.074]],7,rope,{cap:false});});}

// ---- Behind: the landing -------------------------------------------------------------
export function bellFrame(k,{h=3.5,w=1.5,seed=1,lod=0}={}){
  const r=rng(seed*5);
  for(const s of [-1,1]){k.block(.78,.42,.86,[s*w,.21,0],stone(r,.4),{wear:.05,seed:s+3});k.block(.62,.20,.70,[s*w,.52,0],stone(r,.1),{wear:.04,seed:s+5});
    let y=.62;for(let i=0;y<h-.5;i++){const c=Math.min(.62,h-.5-y);k.block(.46-.012*i,c-.012,.52-.012*i,[s*w,y+c/2,0],stone(r),{wear:.035,seed:i*3+s});y+=c;}
    k.block(.66,.16,.72,[s*w,h-.42,0],stone(r,.1),{wear:.03,seed:s+8,bottom:true});
    plank(k,[s*w,h-.75,0],[s*(w-.72),h-.14,0],.12,.13,timber(r,.8),[0,0,1]);}
  k.bar(w*2+1.1,.22,.26,[0,h-.22,0],timber(r,.85));k.bar(w*2+.7,.16,.20,[0,h+.02,0],timber(r,.75));
  for(const s of [-1,1])for(let i=0;i<7;i++)k.at(pose([-w-.75+(i+.5)*(2*w+1.5)/7,h+.27,s*.30],0,s*32),b=>b.bar((2*w+1.5)/7-.012,.045,.74,[0,0,0],timber(r,.8)));
  k.bar(w*2+1.6,.09,.13,[0,h+.47,0],timber(r,.9));
  k.at(pose([0,h-1.42,0]),b=>{b.turned([[0,.44],[.05,.455],[.10,.41],[.30,.335],[.58,.285],[.74,.245],[.84,.15],[.88,.06]],lod?10:18,{...bronze,crease:1.0},{centre:[0,.90,0]});b.turned([[0,.40],[.4,.30]],lod?8:14,{col:mul(bronze.col,.35),kind:KIND.bronze},{cap:false,shape:(a,y,q)=>[-q*Math.sin(a),y,q*Math.cos(a)]});b.rod([0,.86,0],[0,1.12,0],.035,bronze,6);b.rod([0,.45,0],[0,-.10,0],.022,bronze,5);b.turned([[-.18,.03],[-.12,.06],[-.05,.03]],6,bronze,{base:true});});
  line(k,[0,h-1.56,0],[.05,1.05,.05],0,.013,2);
}
/** Keeper's lamp house: a small square room, four lit openings, stone roof. */
export function lampHouse(k,{seed=1}={}){
  const r=rng(seed*9),w=1.15;
  k.block(3.0,.34,3.0,[0,.12,0],stone(r,.4),{wear:.05,seed:2,cells:[2,1,2]});k.block(2.7,.20,2.7,[0,.38,0],stone(r,.1),{wear:.04,seed:3,cells:[2,1,2]});
  for(let q=0;q<4;q++)k.at(pose([0,.48,0],q*90),b=>{
    for(const s of [-1,1])for(let i=0;i<5;i++)b.block(.52+(i%2?.14:0),.40,.34,[s*(w-.26-(i%2?.07:0)),.20+i*.41,w-.17],stone(r),{wear:.03,seed:q*9+i+s});
    b.block(1.36,.42,.34,[0,.21,w-.17],stone(r),{wear:.03,seed:q+30});
    b.at(pose([0,0,w-.17]),c=>ring(c,CURVE.round(.46,1.42),CURVE.round(.80,1.42),{n:7,thick:.36,seed:q+3,wear:.02,tone:(i,z)=>({col:mul(i%2?PALE:DARK,.9+.2*z()),uv:[z(),0]})}));
    b.face([-.62,.42,w-.26],[.62,.42,w-.26],[.62,1.95,w-.26],[-.62,1.95,w-.26],{col:[1,.70,.36],kind:KIND.glow},[0,0,1],[[-1.6,-1.2],[1.6,-1.2],[1.6,1.2],[-1.6,1.2]]);
    for(const x of [0])b.bar(.05,1.5,.05,[x,1.15,w-.21],bronze);b.bar(.92,.04,.05,[0,1.28,w-.21],bronze);
    for(const s of [-1,1])b.block(.42,.36,.34,[s*.92,2.24,w-.17],stone(r),{wear:.03,seed:q+s+40});});
  k.block(2.62,.16,2.62,[0,2.96,0],stone(r,.1),{wear:.03,seed:7,bottom:true,cells:[2,1,2]});k.block(2.95,.16,2.95,[0,3.12,0],stone(r,.1),{wear:.05,seed:8,bottom:true,cells:[2,1,2]});
  k.turned([[3.20,1.90],[3.46,1.62],[3.50,1.66],[3.78,1.26],[3.82,1.30],[4.12,.84],[4.16,.88],[4.50,.34],[4.62,.20],[4.70,.26],[4.78,.10]],4,{...stone(r,.2,.92),crease:.3},{shape:(a,y,q)=>[q*Math.sin(a+PI/4),y,q*Math.cos(a+PI/4)],centre:[0,5.0,0]});
}

// ---- Birds ---------------------------------------------------------------------------
/** White wader, faces +Z. chart: part (0 body, 1 left leg, 2 right leg, 3 neck) and the number of the bird. */
export function wader(k,{id=0,feed=false}={}){
  const white={col:[.86,.85,.83],kind:KIND.bird,crease:1.2},black={col:[.075,.07,.075],kind:KIND.bird,crease:1},leg={col:[.46,.25,.19],kind:KIND.bird};
  const P=part=>[part,id],body=(rows,m,part,n=9)=>{ // Rings [z,y,rx,ry]
    const at=(j,i)=>{const [z,y,a,b]=rows[j],t=2*PI*i/n;return [a*Math.sin(t),y+b*Math.cos(t),z];};
    for(let j=0;j+1<rows.length;j++)for(let i=0;i<n;i++)k.quad(at(j,i),at(j,(i+1)%n),at(j+1,(i+1)%n),at(j+1,i),{...m,uv:P(part)});};
  body([[-.52,.95,.012,.012],[-.40,.97,.06,.035],[-.22,1.00,.125,.10],[0,1.03,.155,.145],[.18,1.06,.13,.13],[.28,1.10,.07,.08],[.32,1.12,.035,.04]].reverse(),white,0);
  body([[-.60,.92,.012,.010],[-.42,.965,.055,.028],[-.24,1.03,.10,.055]].reverse(),black,0,7);
  const neck=feed?[[.27,1.10,.050],[.37,1.02,.036],[.43,.84,.028],[.45,.62,.025],[.47,.45,.027],[.50,.36,.040],[.54,.31,.030]]:[[.26,1.10,.052],[.35,1.20,.038],[.37,1.36,.029],[.33,1.52,.026],[.32,1.66,.027],[.37,1.74,.042],[.44,1.74,.030]];
  for(let j=0;j+1<neck.length;j++)k.rod([0,neck[j][1],neck[j][0]],[0,neck[j+1][1],neck[j+1][0]],neck[j][2],{...white,uv:P(3)},6,neck[j+1][2]);
  const tip=neck.at(-1);k.rod([0,tip[1],tip[0]],feed?[0,tip[1]-.22,tip[0]+.10]:[0,tip[1]-.05,tip[0]+.24],.018,{...black,uv:P(3)},4,.004);
  for(const s of [-1,1]){const u=P(s<0?1:2);k.rod([s*.055,.93,-.02],[s*.055,.50,-.05],.014,{...leg,uv:u},4,.012);k.rod([s*.055,.50,-.05],[s*.055,.0,.0],.012,{...leg,uv:u},4,.009);k.bar(.05,.012,.13,[s*.055,.006,.035],{...leg,uv:u});}
}
