// Everything people built on the ice. Each maker works in metres around its own foot at y = 0.
import {paint,unit,cross,sub} from './kit.mjs';
import {seeded} from './ground.mjs';

const P={
  white:paint('#c3c7c8'),cream:paint('#b9b3a4'),grey:paint('#7f8a92'),navy:paint('#33465c'),slate:paint('#434d57'),ochre:paint('#b07a35'),
  metal:paint('#8d979e','metal'),dark:paint('#4a545d','metal'),steel:paint('#69747d','metal'),rubber:paint('#22272c','rubber'),
  foil:paint('#b48a4a','foil'),blanket:paint('#a9adb0','foil'),core:paint('#bfe0ea','core'),cable:paint('#2b3036','cable'),
  solar:paint('#152a4e','solar'),flag:paint('#c08a3a','flag'),flagBlue:paint('#37587f','flag'),flagWhite:paint('#c9cdcf','flag'),dish:paint('#c6cacb','dish'),dishDark:paint('#5a646c','dish'),
};
const glass=(light=1)=>paint('#ffd9a0','window',light),lamp=(light=1,hex='#ffd6a0')=>paint(hex,'lamp',light);
export {P,glass,lamp};
const ring=(n,f)=>Array.from({length:n},(_,i)=>f(i/n*Math.PI*2,i));

/** Round window: deep collar, bolts and a lit pane set back in it. Faces +Z. */
export function porthole(k,r=.34,light=1,bolts=8){
  const n=k.lod>1?7:k.lod?11:16;if(k.lod)bolts=0;
  k.put({pitch:Math.PI/2},()=>k.lathe(k.lod?[[r+.13,0],[r+.11,.11],[r+.01,.10],[r,.0]]:[[r+.13,0],[r+.13,.07],[r+.09,.11],[r+.02,.11],[r,.09],[r,-.02]],[0,0,0],P.steel,n,{facet:false}));
  const g=glass(light);for(let i=0;i<n;i++){const a=i/n*6.2832,b=(i+1)/n*6.2832;k.tri([0,0,.012],[Math.sin(a)*r,Math.cos(a)*r,.012],[Math.sin(b)*r,Math.cos(b)*r,.012],g,[[0,0],[Math.sin(a),Math.cos(a)],[Math.sin(b),Math.cos(b)]],[0,0,1]);}
  if(bolts)ring(bolts,a=>k.box(.035,.035,.03,[Math.sin(a)*(r+.075),Math.cos(a)*(r+.075),.115],P.dark,{bevel:0,bottom:true}));
}

/** Habitat drum lying along Z: ring frames, skin panels, belly tank, legs and round windows on one side. */
export function habitat(k,{len=8.4,r=1.95,y=3.05,windows=4,side=1,cap=true,lit=[1,.9,1,.8]}={}){
  const n=22,bays=4,bay=len/bays;
  const tube=(z0,z1,r0,r1,m)=>k.put({at:[0,y,z0],pitch:Math.PI/2},()=>k.lathe([[r0,0],[r1,z1-z0]],[0,0,0],m,n));
  for(let i=0;i<bays;i++){
    const z=-len/2+i*bay;tube(z+.07,z+bay-.07,r,r,i%3===1?P.cream:P.white);
  }
  for(let i=0;i<=bays;i++){
    const z=-len/2+i*bay;
    k.put({at:[0,y,z],pitch:Math.PI/2},()=>k.lathe([[r-.02,-.10],[r+.07,-.08],[r+.09,0],[r+.07,.08],[r-.02,.10]],[0,0,0],P.grey,n));
  }
  if(cap)for(const s of [-1,1])k.put({at:[0,y,s*len/2],pitch:s*Math.PI/2},()=>k.lathe([[r-.03,.05],[r*.96,.28],[r*.78,.62],[r*.46,.84],[.42,.90],[.42,.98],[.34,1.02],[0,1.02]],[0,0,0],P.white,n));
  // Handling rails, a service trunk along the spine and conduits low on the flank.
  k.box(.62,.20,len*.92,[0,y+r+.06,0],P.slate,{bevel:.03});
  for(const s of [-1,1]){
    const a=.52;k.pipe([[s*Math.sin(a)*(r+.17),y+Math.cos(a)*(r+.17),-len*.47],[s*Math.sin(a)*(r+.17),y+Math.cos(a)*(r+.17),len*.47]],.032,P.ochre,5);
    for(let i=0;i<=6;i++){const z=-len*.47+len*.94*i/6;k.rod([s*Math.sin(a)*(r-.02),y+Math.cos(a)*(r-.02),z],[s*Math.sin(a)*(r+.17),y+Math.cos(a)*(r+.17),z],.022,P.dark,{sides:4});}
    const b=2.02;k.pipe([[s*Math.sin(b)*(r+.07),y+Math.cos(b)*(r+.07),-len*.5],[s*Math.sin(b)*(r+.07),y+Math.cos(b)*(r+.07),len*.5]],.055,P.steel,6);
    k.pipe([[s*Math.sin(b+.14)*(r+.06),y+Math.cos(b+.14)*(r+.06),-len*.5],[s*Math.sin(b+.14)*(r+.06),y+Math.cos(b+.14)*(r+.06),len*.5]],.038,P.cable,5);
  }
  for(let i=0;i<windows;i++){
    const z=-len/2+(i+.5)*len/windows,a=1.36;
    k.put({at:[side*Math.sin(a)*(r+.015),y+Math.cos(a)*(r+.015),z],yaw:side*Math.PI/2},()=>k.put({pitch:-(Math.PI/2-a)},()=>porthole(k,.40,lit[i%lit.length])));
  }
  // Framed skin patches: hatches, vents, access doors.
  for(const [z,a,w,h,m] of [[-len*.25,1.95,.8,.55,P.grey],[len*.26,1.90,.55,.42,P.ochre],[0,.92,.9,.5,P.grey]])
    k.put({at:[side*Math.sin(a)*(r-.02),y+Math.cos(a)*(r-.02),z],yaw:side*Math.PI/2},()=>k.put({pitch:-(Math.PI/2-a)},()=>{k.box(w,h,.07,[0,0,.03],m,{bevel:.018,bottom:true});for(let j=0;j<3;j++)k.box(w*.72,.03,.02,[0,-h*.22+j*h*.2,.075],P.slate,{bevel:0,bottom:true});}));
  k.lathe([[.5,0],[.62,.1],[.62,.55],[.5,.65]],[0,y-r-.52,0],P.blanket,10);
  for(const s of [-1,1])for(const t of [-1,1])leg(k,[s*r*.62,y-r*.72,t*len*.34],[s*(r+.35),0,t*(len*.34+.1)]);
}
/** Jack leg with a shoe, a slide collar and a diagonal. */
export function leg(k,top,foot){
  const at=(t)=>[0,1,2].map(i=>top[i]+(foot[i]-top[i])*t);
  k.rod(top,at(.52),.115,P.steel,{sides:8});k.rod(at(.48),at(.56),.15,P.dark,{sides:8,cap:true});k.rod(at(.55),at(.97),.075,P.metal,{sides:7});
  k.lathe([[.40,0],[.40,.06],[.17,.13],[.10,.24]],foot,P.dark,10);
  k.rod(at(.50),[top[0]*.35,top[1]-.05,top[2]],.045,P.metal,{sides:5});
}
/** Steps with stringers and handrails, rising towards -Z over `run` metres. */
export function stairs(k,{w=1.1,rise=1.6,run=2,n=7,rails=true}={}){
  for(let i=0;i<n;i++)k.box(w-.10,.05,run/n*.88,[0,rise*(i+1)/n-.03,-run*(i+.5)/n],P.metal,{bevel:.010,bottom:true});
  for(const s of [-1,1]){
    k.put({at:[s*w/2,rise/2-.06,-run/2],pitch:Math.atan2(rise,run)},()=>k.box(.055,.22,Math.hypot(rise,run)+.1,[0,0,0],P.slate,{bevel:.012,bottom:true}));
    if(rails){
      k.pipe([[s*w/2,.92,-.02],[s*w/2,rise+.95,-run]],.026,P.ochre,6);k.pipe([[s*w/2,.50,-.02],[s*w/2,rise+.50,-run]],.018,P.metal,5);
      for(const t of [0,.5,1])k.rod([s*w/2,rise*t,-run*t],[s*w/2,rise*t+.93,-run*t],.023,P.metal,{sides:6});
    }
  }
}
/** Airlock porch: chamfered cabin on legs, a real door with a wheel and lamp, stairs in front (+Z). */
export function airlock(k){
  const y=1.42;
  k.slab([[-1.35,0],[1.35,0],[1.5,.4],[1.5,2.1],[1.12,2.62],[-1.12,2.62],[-1.5,2.1],[-1.5,.4]],3.4,[0,y,-1.7],P.white,{bevel:.09});
  k.slab([[-1.42,-.02],[1.42,-.02],[1.58,.38],[1.58,2.13],[1.17,2.70],[-1.17,2.70],[-1.58,2.13],[-1.58,.38]],.22,[0,y,-.22],P.grey,{bevel:.03});
  // Door recess: dark jamb, rounded leaf, window, wheel.
  k.slab([[-.60,.12],[.60,.12],[.68,.30],[.68,2.0],[.52,2.22],[-.52,2.22],[-.68,2.0],[-.68,.30]],.10,[0,y,-.06],P.slate,{bevel:.02});
  k.slab([[-.50,.20],[.50,.20],[.57,.34],[.57,1.94],[.44,2.12],[-.44,2.12],[-.57,1.94],[-.57,.34]],.08,[0,y,.02],P.ochre,{bevel:.022});
  k.put({at:[0,y+1.55,.055]},()=>porthole(k,.17,1.1,0));
  k.put({at:[0,y+.98,.11],pitch:Math.PI/2},()=>{for(let i=0;i<10;i++){const a=i/10*6.2832,b=(i+1)/10*6.2832;k.rod([Math.sin(a)*.17,0,Math.cos(a)*.17],[Math.sin(b)*.17,0,Math.cos(b)*.17],.016,P.dark,{sides:4});}
    for(const a of [0,2.09,4.19])k.rod([0,0,0],[Math.sin(a)*.17,0,Math.cos(a)*.17],.013,P.dark,{sides:4});});
  k.box(1.5,.09,.62,[0,y+2.44,.20],P.slate,{bevel:.02,bottom:true});k.box(.50,.05,.12,[0,y+2.37,.30],lamp(1.0),{bevel:0,bottom:true});
  k.box(.30,.42,.12,[1.02,y+1.35,-.05],P.slate,{bevel:.02,bottom:true});k.box(.18,.05,.02,[1.02,y+1.42,.02],lamp(.7),{bevel:0,bottom:true});
  k.box(2.1,.08,1.25,[0,y-.04,.55],P.metal,{bevel:.015,bottom:true});
  for(const s of [-1,1]){
    k.pipe([[s*1.02,y,.05],[s*1.02,y+.98,.05],[s*1.02,y+.98,1.15],[s*1.02,y,1.15]],.026,P.ochre,6);k.pipe([[s*1.02,y+.5,.05],[s*1.02,y+.5,1.15]],.018,P.metal,5);
    k.rod([s*.95,y-.05,1.0],[s*.95,0,1.05],.05,P.dark,{sides:6});k.lathe([[.2,0],[.2,.05],[.06,.1]],[s*.95,0,1.05],P.dark,8);
    for(const z of [-.6,-2.9])leg(k,[s*1.0,y+.1,z],[s*1.35,0,z]);
    for(const z of [-.9,-2.5])k.put({at:[s*1.5,y+1.35,z],yaw:s*Math.PI/2},()=>porthole(k,.27,.95,6));
  }
  k.put({at:[0,-.03,1.17+2.05],yaw:0},()=>stairs(k,{w:1.25,rise:y,run:2.05,n:7}));
  k.box(.9,.34,1.3,[0,y+2.80,-1.9],P.grey,{bevel:.05});k.lathe([[.2,0],[.2,.25],[.27,.28],[.27,.36],[0,.40]],[.75,y+2.6,-.9],P.steel,10);
}
/** Hub drum with a glazed cupola on top. */
export function hub(k){
  const n=20;
  k.lathe([[2.10,1.05],[2.35,1.35],[2.35,2.55],[2.42,2.58],[2.42,2.74],[2.35,2.77],[2.35,4.20],[2.42,4.23],[2.42,4.40],[2.25,4.50],[1.45,4.95]],[0,0,0],P.white,n);
  k.lathe([[1.9,.95],[2.10,1.05]],[0,0,0],P.slate,n);
  k.lathe([[1.55,4.90],[1.55,5.05],[1.42,5.10]],[0,0,0],P.grey,12,{facet:true});
  k.lathe([[1.40,5.10],[1.22,5.82]],[0,0,0],glass(.75),12,{facet:true});
  k.lathe([[1.30,5.80],[1.34,5.88],[1.1,6.02],[.35,6.18],[0,6.2]],[0,0,0],P.grey,12,{facet:true});
  ring(12,a=>k.rod([Math.sin(a+.262)*1.45,5.08,Math.cos(a+.262)*1.45],[Math.sin(a+.262)*1.27,5.86,Math.cos(a+.262)*1.27],.045,P.steel,{sides:4}));
  for(const a of [.55,1.05,2.1,2.6])k.put({at:[Math.sin(a)*2.33,3.45,Math.cos(a)*2.33],yaw:a},()=>porthole(k,.30,.9));
  ring(6,a=>leg(k,[Math.sin(a+.3)*1.75,1.35,Math.cos(a+.3)*1.75],[Math.sin(a+.3)*2.7,0,Math.cos(a+.3)*2.7]));
  k.rod([.9,6.0,-.4],[.9,9.2,-.4],.045,P.metal,{sides:6,r1:.02});k.rod([.55,8.2,-.4],[1.25,8.2,-.4],.02,P.metal,{sides:4});k.rod([.65,8.7,-.4],[1.15,8.7,-.4],.02,P.metal,{sides:4});
  k.rod([-.7,6.0,.5],[-.7,8.0,.5],.03,P.metal,{sides:5,r1:.012});
}
/** Covered passage between two drums along Z. */
export function passage(k,len,y=2.9){
  k.put({at:[0,y,-len/2],pitch:Math.PI/2},()=>{const p=[];const n=Math.round(len/.34);for(let i=0;i<=n;i++)p.push([i%2?1.02:1.12,len*i/n]);k.lathe(p,[0,0,0],P.slate,14);});
}
export function tanks(k){
  for(let i=0;i<3;i++){
    const x=(i-1)*2.55,h=i===1?4.5:4.0;
    k.lathe([[.55,.45],[.98,.72],[1.08,1.0],[1.08,1.75],[1.12,1.78],[1.12,1.90],[1.08,1.93],[1.08,h-1.0],[1.12,h-.97],[1.12,h-.85],[1.08,h-.82],[1.02,h-.55],[.72,h-.18],[.25,h],[0,h]],[x,0,0],i===1?P.cream:P.white,18);
    ring(4,a=>{const s=Math.sin(a+.78),c=Math.cos(a+.78);k.rod([x+s*.95,.85,c*.95],[x+s*1.12,0,c*1.12],.06,P.dark,{sides:6});k.box(.34,.05,.34,[x+s*1.12,.03,c*1.12],P.dark,{bevel:.01});});
    k.lathe([[.16,0],[.16,.18],[.24,.20],[.24,.27],[.10,.32],[.10,.42],[0,.42]],[x,h-.05,0],P.steel,8);
    // Ladder and level gauge.
    for(const s of [-1,1])k.rod([x+s*.18,.5,1.18],[x+s*.18,h-.6,1.18],.02,P.metal,{sides:4});
    for(let j=0;j<7;j++)k.rod([x-.18,.7+j*(h-1.4)/6,1.18],[x+.18,.7+j*(h-1.4)/6,1.18],.014,P.metal,{sides:4});
  }
  k.pipe([[-2.55,.62,0],[-2.55,.36,1.5],[3.9,.36,1.5],[3.9,.36,4.6]],.10,P.ochre,8);k.pipe([[-2.55,.30,1.78],[4.2,.30,1.78],[4.2,.30,4.6]],.065,P.steel,6);
  for(const x of [-1.6,.4,2.4]){k.box(.12,.36,.62,[x,.10,1.64],P.dark,{bevel:.015});k.lathe([[.15,0],[.15,.05]],[x+.8,.47,1.5],P.dark,8);k.lathe([[.17,0],[.17,.03],[0,.04]],[x+.8,.62,1.5],P.ochre,10);k.rod([x+.8,.40,1.5],[x+.8,.63,1.5],.025,P.dark,{sides:5});}
}
/** Fixed part of the big dish: pedestal, ladder cage and yoke. The reflector itself turns (see `reflector`). */
export function dishMast(k,h=6.7){
  k.lathe([[1.5,0],[1.5,.25],[1.25,.32],[1.1,.5]],[0,0,0],P.grey,12,{facet:true});
  k.lathe([[.85,.4],[.55,1.1],[.44,h-1.2],[.62,h-.7],[.72,h-.5],[.72,h-.1],[.5,h]],[0,0,0],P.white,14);
  k.lathe([[1.15,0],[1.15,.07]],[0,h-1.15,0],P.metal,12);ring(12,(a)=>k.rod([Math.sin(a)*1.12,h-1.12,Math.cos(a)*1.12],[Math.sin(a)*1.12,h-.18,Math.cos(a)*1.12],.018,P.ochre,{sides:4}));
  k.lathe([[1.13,0],[1.13,.04]],[0,h-.2,0],P.ochre,16);
  for(const s of [-1,1])k.rod([s*.2,.5,.72],[s*.2,h-1.1,.55],.022,P.metal,{sides:4});
  for(let i=0;i<14;i++)k.rod([-.2,.7+i*.38,.71-i*.012],[.2,.7+i*.38,.71-i*.012],.014,P.metal,{sides:4});
}
/** Moving reflector around the pivot, looking along +Z and tilted up in the maker. */
export function reflector(k,r=2.9,tilt=.62){
  k.lathe([[.60,-.2],[.66,0],[.66,.35],[.5,.5]],[0,-.1,0],P.dishDark,12);
  k.put({at:[0,.75,0],pitch:Math.PI/2-tilt},()=>{
    const n=28,prof=[0,.18,.42,.68,.88,1].map(t=>[t*r,.30+t*t*r*.27]);
    for(let j=0;j+1<prof.length;j++)for(let i=0;i<n;i++){
      const p=(q,a)=>[Math.sin(a)*q[0],q[1],Math.cos(a)*q[0]],a=i/n*6.2832,b=(i+1)/n*6.2832,m=(i%4===0)?{...P.dish,hex:'#b3b9bc'}:P.dish;
      const v=[p(prof[j],a),p(prof[j],b),p(prof[j+1],b),p(prof[j+1],a)],nn=(q,a)=>unit([-Math.sin(a)*q[0]*.54/r,1,-Math.cos(a)*q[0]*.54/r]);
      const N=[nn(prof[j],a),nn(prof[j],b),nn(prof[j+1],b),nn(prof[j+1],a)];
      for(const o of j?[[0,1,2],[0,2,3]]:[[0,2,3]])for(const q of o)k.vertex(v[q],N[q],m,[j,i]);
      // Back of the shell.
      const w=v.map((s,q)=>[s[0]-N[q][0]*.06,s[1]-N[q][1]*.06,s[2]-N[q][2]*.06]);
      for(const o of [[0,2,1],[0,3,2]])for(const q of o)k.vertex(w[q],N[q].map(x=>-x),P.dishDark,[j,i]);
    }
    k.lathe([[r-.01,.30+r*.27-.07],[r+.05,.30+r*.27-.03],[r,.30+r*.27+.02]],[0,0,0],P.dishDark,n);
    ring(8,a=>k.rod([Math.sin(a)*.35,.02,Math.cos(a)*.35],[Math.sin(a)*r*.78,.30+.6*r*.27-.10,Math.cos(a)*r*.78],.035,P.dishDark,{sides:4}));
    ring(3,a=>k.rod([Math.sin(a)*r*.8,.30+.64*r*.27,Math.cos(a)*r*.8],[Math.sin(a)*.14,r*.82,Math.cos(a)*.14],.032,P.dishDark,{sides:5}));
    k.lathe([[.10,-.25],[.22,-.1],[.24,.12],[.12,.25],[0,.25]],[0,r*.84,0],P.dishDark,8);
  });
}
/** Tracked rover facing -Z: cab with a wide screen, cargo bed, cleated belts. */
export function rover(k){
  const belt=[];const w=1.95,h=.42;
  for(let i=0;i<=8;i++){const a=-Math.PI/2+Math.PI*i/8;belt.push([-(w/2+.32)-Math.cos(a)*h+.0,.46+Math.sin(a)*h]);}
  for(let i=0;i<=8;i++){const a=Math.PI/2+Math.PI*i/8;belt.push([(w/2+.32)-Math.cos(a)*h,.46+Math.sin(a)*h]);}
  const loop=[...belt,belt[0]];
  for(const s of [-1,1])k.put({at:[s*.92,0,0],yaw:Math.PI/2},()=>{
    let run=0;
    for(let i=0;i+1<loop.length;i++){
      const [x0,y0]=loop[i],[x1,y1]=loop[i+1],l=Math.hypot(x1-x0,y1-y0),n=[-(y1-y0)/l,(x1-x0)/l],m=Math.max(1,Math.round(l/.17));
      const out=n[0]*((x0+x1)/2)+n[1]*((y0+y1)/2-.46)<0?-1:1;
      k.quad([x0,y0,-.24],[x1,y1,-.24],[x1,y1,.24],[x0,y0,.24],P.rubber,undefined,[n[0]*out,n[1]*out,0]);
      for(const t of [-.24,.24])k.quad([x0,y0,t],[x1,y1,t],[x1-n[0]*out*.09,y1-n[1]*out*.09,t],[x0-n[0]*out*.09,y0-n[1]*out*.09,t],P.rubber,undefined,[0,0,t]);
      for(let j=0;j<m;j++){const t=(j+.5)/m;k.put({at:[x0+(x1-x0)*t+n[0]*out*.018,y0+(y1-y0)*t+n[1]*out*.018,0],roll:Math.atan2(y1-y0,x1-x0)},()=>k.box(.06,.05,.50,[0,0,0],P.rubber,{bevel:0,bottom:true}));}
      run+=l;
    }
    for(const x of [-1.25,-.63,0,.63,1.25])k.put({at:[x,x*x>1.5?.46:.30,s*.0],pitch:Math.PI/2},()=>k.lathe([[0,-.27],[.12,-.26],[x*x>1.5?.31:.22,-.22],[x*x>1.5?.31:.22,.22],[.12,.26],[0,.27]],[0,0,0],P.steel,12));
  });
  k.box(1.42,.34,3.1,[0,.80,0],P.slate,{bevel:.05,bottom:true});
  // Cab: raked screen, side windows, roof rack, lamps.
  const cab=[[-1.62,.92],[-.02,.92],[-.02,2.12],[-.22,2.26],[-1.10,2.26],[-1.52,1.52],[-1.66,1.34]];
  k.put({at:[0,0,0],yaw:-Math.PI/2},()=>k.slab(cab.map(([x,y])=>[x,y]),1.62,[0,0,0],P.ochre,{bevel:.06}));
  const screen=glass(.42);
  k.quad([-.70,1.58,-1.605],[.70,1.58,-1.605],[.70,2.16,-1.215],[-.70,2.16,-1.215],screen,[[0,0],[0,0],[0,0],[0,0]],[0,.5,-1]);
  for(const s of [-1,1]){k.quad([s*.818,1.50,-1.36],[s*.818,1.50,-.18],[s*.818,2.10,-.18],[s*.818,2.10,-1.04],glass(.34),[[0,0],[0,0],[0,0],[0,0]],[s,0,0]);
    k.box(.02,.62,.03,[s*.83,1.80,-.72],P.ochre,{bevel:0});
    k.put({at:[s*.55,1.16,-1.70],pitch:-Math.PI/2},()=>k.lathe([[.13,-.05],[.13,.05],[.10,.06]],[0,0,0],P.dark,10));k.box(.16,.16,.02,[s*.55,1.16,-1.755],lamp(.8,'#fff0d6'),{bevel:0,bottom:true});
    k.pipe([[s*.72,2.24,-1.02],[s*.72,2.44,-1.02],[s*.72,2.44,-.10],[s*.72,2.24,-.10]],.024,P.dark,5);}
  for(const z of [-.95,-.55,-.15])k.rod([-.72,2.44,z],[.72,2.44,z],.02,P.dark,{sides:4});
  k.box(.9,.16,.42,[0,2.55,-.5],P.blanket,{bevel:.04});k.box(1.0,.09,.10,[0,2.33,-1.14],P.dark,{bevel:.02,bottom:true});
  // Bed with cases and a crane arm.
  k.box(1.60,.09,1.62,[0,1.02,.82],P.metal,{bevel:.02,bottom:true});
  for(const s of [-1,1])k.box(.05,.30,1.6,[s*.79,1.18,.82],P.ochre,{bevel:.012});
  k.box(.62,.46,.72,[-.36,1.29,.48],P.white,{bevel:.04});k.box(.54,.38,.56,[.38,1.25,.42],P.navy,{bevel:.04});k.box(.90,.30,.42,[.1,1.21,1.18],P.blanket,{bevel:.05});
  k.pipe([[.62,1.06,1.45],[.62,2.05,1.45],[.30,2.62,.55]],.05,P.metal,6);k.rod([.62,1.5,1.45],[.44,2.36,.95],.03,P.dark,{sides:5});
  k.rod([-.62,1.06,1.5],[-.62,3.4,1.5],.018,P.dark,{sides:4,r1:.007});
}
export function crate(k,w,h,d,m=P.white){
  k.box(w,h,d,[0,h/2,0],m,{bevel:.03});
  for(const s of [-1,1])for(const t of [-1,1])k.box(.10,h+.02,.10,[s*(w/2-.04),h/2,t*(d/2-.04)],P.slate,{bevel:.015});
  k.box(w+.02,.05,d+.02,[0,h*.80,0],P.slate,{bevel:.01});
  for(const s of [-1,1]){k.box(.07,.12,.03,[s*w*.24,h*.80,d/2+.02],P.metal,{bevel:0,bottom:true});k.box(w*.30,.03,.03,[0,h*.5,s*(d/2+.03)],P.dark,{bevel:0,bottom:true});}
}
/** Lattice column between two square sections. */
export function lattice(k,{w0=1.2,w1=.5,h=9,bays=7,r=.05,m=P.metal,x=true}={}){
  const w=y=>w0+(w1-w0)*y/h,c=[[-1,-1],[1,-1],[1,1],[-1,1]],at=(i,y)=>[c[i%4][0]*w(y)/2,y,c[i%4][1]*w(y)/2];
  for(let i=0;i<4;i++)k.rod(at(i,0),at(i,h),r,m,{sides:5,r1:r*.8});
  for(let b=0;b<bays;b++){const y0=h*b/bays,y1=h*(b+1)/bays;for(let i=0;i<4;i++){k.rod(at(i,y1),at(i+1,y1),r*.55,m,{sides:4});
    k.rod(at(i,(b%2)?y1:y0),at(i+1,(b%2)?y0:y1),r*.5,m,{sides:4});if(x&&b<2)k.rod(at(i,(b%2)?y0:y1),at(i+1,(b%2)?y1:y0),r*.5,m,{sides:4});}}
}
/** Core drill: braced tower over a working platform, winch, pipe rack, doghouse. */
export function drill(k){
  k.box(5.4,.16,4.6,[0,.78,0],P.metal,{bevel:.02,bottom:true});
  for(const x of [-2.4,0,2.4])for(const z of [-2,2]){k.rod([x,.74,z],[x,0,z],.10,P.dark,{sides:7});k.lathe([[.32,0],[.32,.05],[.12,.12]],[x,0,z],P.dark,9);}
  for(const s of [-1,1])k.box(5.4,.20,.10,[0,.62,s*2.2],P.slate,{bevel:.02,bottom:true});
  k.put({at:[0,.86,0]},()=>{
    lattice(k,{w0:1.9,w1:.72,h:9.6,bays:8,r:.062,m:P.ochre});
    k.box(1.15,.24,1.15,[0,9.72,0],P.slate,{bevel:.03,bottom:true});k.put({at:[0,9.98,0],roll:Math.PI/2},()=>k.lathe([[.10,-.14],[.34,-.12],[.27,-.05],[.27,.05],[.34,.12],[.10,.14]],[0,0,0],P.dark,14));
    k.rod([0,9.7,.0],[0,3.4,0],.022,P.cable,{sides:4});
    k.box(.62,.95,.62,[0,3.0,0],P.white,{bevel:.06,bottom:true});k.box(.70,.10,.70,[0,3.05,0],P.ochre,{bevel:.02,bottom:true});
    k.rod([0,2.55,0],[0,-.9,0],.075,P.steel,{sides:10});for(const y of [.35,1.2,2.05])k.rod([0,y,0],[0,y+.14,0],.11,P.dark,{sides:10,cap:true});
    k.lathe([[.55,0],[.55,.18],[.30,.26],[.13,.30]],[0,0,0],P.dark,12);
    // Winch and drive.
    k.box(1.2,.75,.8,[1.72,.375,-1.35],P.navy,{bevel:.06});k.put({at:[1.72,.66,-.62],roll:Math.PI/2},()=>k.lathe([[.38,-.5],[.38,-.44],[.24,-.42],[.24,.42],[.38,.44],[.38,.5]],[0,0,0],P.steel,14));k.rod([1.72,.95,-.62],[.05,9.8,-.05],.016,P.cable,{sides:4});
    k.pipe([[1.4,.75,-1.6],[1.4,1.6,-1.6],[1.25,1.85,-1.6]],.055,P.dark,7);
    // Doghouse: a heated cabin with a lit window.
    k.slab([[-1.0,0],[1.0,0],[1.0,1.85],[.55,2.25],[-1.0,2.25]],1.7,[-1.7,0,-1.35],P.white,{bevel:.05});
    k.put({at:[-1.75,1.32,-.49]},()=>{k.box(.98,.66,.06,[0,0,0],P.steel,{bevel:.02,bottom:true});k.quad([-.41,-.26,.035],[.41,-.26,.035],[.41,.26,.035],[-.41,.26,.035],glass(1),[[0,0],[0,0],[0,0],[0,0]],[0,0,1]);k.box(.03,.54,.02,[0,0,.045],P.steel,{bevel:0,bottom:true});});
    k.put({at:[-2.71,1.30,-1.35],yaw:-Math.PI/2},()=>{k.box(.80,.58,.06,[0,0,0],P.steel,{bevel:.02,bottom:true});k.quad([-.33,-.22,.035],[.33,-.22,.035],[.33,.22,.035],[-.33,.22,.035],glass(1),[[0,0],[0,0],[0,0],[0,0]],[0,0,1]);});
    k.box(.18,.9,.18,[-2.35,2.6,-1.7],P.steel,{bevel:.03});
    for(let i=0;i<5;i++)k.rod([-1.9+i*.16,.16+.07*(i%2),.7],[-1.9+i*.16,.16+.07*(i%2),2.2],.055,P.steel,{sides:7,cap:true});
    const y=1.0;for(const [a,b] of [[[-2.65,2.2],[2.65,2.2]],[[2.65,2.2],[2.65,-2.2]],[[-2.65,2.2],[-2.65,-.4]]]){k.rod([a[0],y,a[1]],[b[0],y,b[1]],.026,P.ochre,{sides:6});k.rod([a[0],y*.5,a[1]],[b[0],y*.5,b[1]],.018,P.metal,{sides:5});
      for(let i=0;i<=4;i++){const t=i/4,x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;k.rod([x,0,z],[x,y,z],.022,P.metal,{sides:5});}}
  });
  k.put({at:[-2.0,0,4.25],yaw:0},()=>stairs(k,{w:1.0,rise:.84,run:1.85,n:4}));
  k.box(.34,.10,.12,[0,6.3,1.05],P.dark,{bevel:.01,bottom:true});k.box(.28,.05,.10,[0,6.23,1.05],lamp(.9),{bevel:0,bottom:true});
  for(const [x,z] of [[-5.5,-3.8],[5.2,-4.6],[4.6,4.9]])k.rod([x,.05,z],[Math.sign(x)*.35,8.9,Math.sign(z)*.35],.014,P.cable,{sides:4});
}
/** Trestle rack with drilled cores lying in trays: banded, pale at one end and deep blue at the other. */
export function coreRack(k,{rows=3,per=3,len=2.5,seed=3}={}){
  const r=seeded(seed);
  for(const x of [-len*.36,len*.36]){
    for(const z of [-.42,.42])k.rod([x,0,z*1.25],[x,.42+rows*.36,z],.032,P.ochre,{sides:6});
    for(let j=0;j<rows;j++)k.box(.07,.05,1.0,[x,.42+j*.36,0],P.metal,{bevel:.01,bottom:true});
  }
  for(let j=0;j<rows;j++)for(let i=0;i<per;i++){
    if(r()<.10)continue;const y=.56+j*.36,z=(i-(per-1)/2)*.31,l=len*(.70+.28*r()),x0=-l/2+(r()-.5)*.12;
    k.sweep([[x0-.05,y-.10,z],[x0+l+.05,y-.10,z]],.22,.035,P.steel,{bottom:true});
    const cuts=1+(r()*2.4|0);for(let c=0;c<cuts;c++){const a=x0+l*c/cuts+.015,b=x0+l*(c+1)/cuts-.015;k.rod([a,y,z],[b,y,z],.105,P.core,{sides:14,cap:true});}
    k.box(.05,.09,.02,[x0+l*.5,y+.02,z+.118],P.white,{bevel:0,bottom:true});
  }
}
/** Sun-tracking wing: mast, torque tube and two trusses of framed cells. Faces +Z, leaning back. */
export function solarWing(k,{tilt=.42,cols=3,h=2.6}={}){
  k.lathe([[.8,0],[.8,.12],[.35,.24],[.17,.42],[.14,h]],[0,0,0],P.steel,10);k.box(.46,.42,.42,[0,h,0],P.slate,{bevel:.05,bottom:true});
  k.put({at:[0,h+.05,0],pitch:-tilt},()=>{
    const w=1.62,t=1.05,wide=cols*w+.35;k.rod([-wide,0,-.05],[wide,0,-.05],.075,P.metal,{sides:8,cap:true});
    for(const s of [-1,1])for(let i=0;i<cols;i++){
      const x=s*(.55+w*(i+.5));
      k.box(w-.06,t*2+.06,.05,[x,0,.04],P.metal,{bevel:.012,bottom:true});
      for(const v of [-1,1])k.quad([x-w/2+.07,v*t/2-t/2+.03,.069],[x+w/2-.07,v*t/2-t/2+.03,.069],[x+w/2-.07,v*t/2+t/2-.03,.069],[x-w/2+.07,v*t/2+t/2-.03,.069],P.solar,[[0,0],[4,0],[4,3],[0,3]],[0,0,1]);
      k.rod([x,-.9,-.02],[x-.0,.9,-.02],.03,P.metal,{sides:4});k.rod([x-w*.4,0,-.12],[x,.85,0],.02,P.dark,{sides:4});
    }
  });
}
/** Weather and seismic masts: tripod, boxes, cups, vane, guys. */
export function instrumentMast(k,{h=4.2,box=true}={}){
  for(let i=0;i<3;i++){const a=i*2.094+.4;k.rod([0,1.15,0],[Math.sin(a)*.95,.0,Math.cos(a)*.95],.034,P.steel,{sides:6});k.lathe([[.14,0],[.14,.04],[.04,.08]],[Math.sin(a)*.95,0,Math.cos(a)*.95],P.dark,7);k.rod([0,h*.82,0],[Math.sin(a+1)*2.1,.03,Math.cos(a+1)*2.1],.009,P.cable,{sides:3});}
  k.rod([0,.35,0],[0,h,0],.045,P.metal,{sides:8,r1:.03});k.rod([-.62,h-.12,0],[.62,h-.12,0],.022,P.metal,{sides:5});
  k.rod([.58,h-.12,0],[.58,h+.24,0],.016,P.dark,{sides:5});for(let i=0;i<3;i++){const a=i*2.094;k.rod([.58,h+.22,0],[.58+Math.sin(a)*.17,h+.22,Math.cos(a)*.17],.009,P.dark,{sides:3});k.lathe([[.0,-.05],[.052,-.02],[.055,.03]],[.58+Math.sin(a)*.19,h+.22,Math.cos(a)*.19],P.dark,7);}
  k.rod([-.58,h-.12,0],[-.58,h+.2,0],.016,P.dark,{sides:5});k.box(.02,.16,.26,[-.58,h+.2,.16],P.ochre,{bevel:0,bottom:true});k.rod([-.58,h+.2,.05],[-.58,h+.2,-.26],.014,P.dark,{sides:4});
  if(box){k.box(.52,.66,.30,[0,1.75,.20],P.cream,{bevel:.04,bottom:true});k.box(.40,.18,.02,[0,1.90,.36],P.slate,{bevel:0,bottom:true});k.box(.06,.06,.03,[-.14,1.60,.36],lamp(.5),{bevel:0,bottom:true});
    k.lathe([[.20,0],[.23,.03],[.23,.07],[.17,.09],[.23,.12],[.23,.16],[.17,.18],[.23,.21],[.23,.25],[.1,.30],[0,.30]],[0,h*.63,.28],P.white,10);k.rod([0,h*.70,0],[0,h*.70,.28],.018,P.dark,{sides:4});
    k.pipe([[.1,1.42,.2],[.14,.8,.3],[.5,.06,.7]],.018,P.cable,4);}
}
/** Route wand with a pennant; the cloth is moved by the runtime shader. */
export function wand(k,h=1.75,m=P.flag){
  k.rod([0,-.2,0],[0,h,0],.016,P.ochre,{sides:5,r1:.009});
  const n=5;for(let i=0;i<n;i++){const a=i/n,b=(i+1)/n,w=t=>.17*(1-t*.55);
    const p=[[a*.62,h-.21-w(a),0],[b*.62,h-.21-w(b),0],[b*.62,h-.21+w(b),0],[a*.62,h-.21+w(a),0]],uv=[[a,0],[b,0],[b,1],[a,1]];
    for(const s of [-1,1])for(const o of s>0?[[0,1,2],[0,2,3]]:[[0,2,1],[0,3,2]])for(const q of o)k.vertex(p[q],[0,0,s],m,uv[q]);}
}
/** Small lander: foil-wrapped descent stage on four legs, white cabin, bell, ladder. */
export function lander(k){
  const oct=(r,t=.3927)=>ring(8,a=>[Math.sin(a+t)*r,Math.cos(a+t)*r]);
  k.lathe([[1.55,1.35],[1.95,1.55],[1.95,2.55],[1.75,2.72]],[0,0,0],P.foil,8,{facet:true,turn:.3927});
  k.lathe([[0,1.33],[1.55,1.35]],[0,0,0],P.slate,8,{facet:true,turn:.3927});
  k.lathe([[2.02,2.5],[2.02,2.66],[1.7,2.74]],[0,0,0],P.metal,8,{facet:true,turn:.3927});
  k.lathe([[.62,.42],[.50,.75],[.32,1.12],[.22,1.36]],[0,0,0],P.dark,16);k.lathe([[.22,1.30],[.45,.75],[.57,.42]],[0,0,0],P.rubber,16);
  k.lathe([[1.42,2.70],[1.50,2.95],[1.50,3.95],[1.34,4.35],[.95,4.72],[.55,4.86],[.55,5.02],[.42,5.08],[0,5.10]],[0,0,0],P.white,16);
  k.lathe([[1.53,3.36],[1.56,3.40],[1.56,3.50],[1.53,3.54]],[0,0,0],P.ochre,16);
  for(const a of [-.52,.52])k.put({at:[Math.sin(a)*1.40,4.05,Math.cos(a)*1.40],yaw:a,pitch:0},()=>k.put({pitch:-.32},()=>porthole(k,.27,.95)));
  k.put({at:[0,2.98,1.47]},()=>{k.slab([[-.42,-.02],[.42,-.02],[.48,.1],[.48,.78],[.36,.92],[-.36,.92],[-.48,.78],[-.48,.1]],.12,[0,0,0],P.grey,{bevel:.025});});
  k.box(1.1,.07,.8,[0,2.72,1.98],P.metal,{bevel:.015,bottom:true});for(const s of [-1,1]){k.rod([s*.24,2.72,2.36],[s*.24,.25,3.0],.028,P.metal,{sides:5});k.pipe([[s*.52,2.75,2.36],[s*.52,3.55,2.36],[s*.52,3.55,1.6]],.02,P.ochre,5);}
  for(let i=0;i<8;i++){const t=i/7.5;k.rod([-.24,2.6-t*2.3,2.39+t*.6],[.24,2.6-t*2.3,2.39+t*.6],.018,P.metal,{sides:4});}
  ring(4,a0=>{const a=a0+Math.PI/4,s=Math.sin(a),c=Math.cos(a),q=[c,0,-s];
    k.rod([s*1.85,2.3,c*1.85],[s*3.0,.62,c*3.0],.085,P.metal,{sides:8});k.rod([s*2.8,.95,c*2.8],[s*3.28,.16,c*3.28],.055,P.steel,{sides:7});
    for(const e of [-1,1])k.rod([s*1.75+q[0]*e*.7,1.5,c*1.75+q[2]*e*.7],[s*2.72,1.02,c*2.72],.04,P.steel,{sides:5});
    k.lathe([[.46,.06],[.50,0],[.50,-.04]],[s*3.3,.08,c*3.3],P.dark,12);k.lathe([[0,.16],[.2,.14],[.46,.06]],[s*3.3,.08,c*3.3],P.steel,12);
    k.box(.26,.26,.26,[s*1.68,3.62,c*1.68],P.slate,{yaw:a,bevel:.03,bottom:true});for(const e of [-1,1])k.rod([s*1.7+q[0]*e*.12,3.62,c*1.7+q[2]*e*.12],[s*1.74+q[0]*e*.32,3.62,c*1.74+q[2]*e*.32],.03,P.dark,{sides:6,r1:.07});});
  for(const a of [2.2,3.6,4.9])k.put({at:[Math.sin(a)*1.55,2.05,Math.cos(a)*1.55]},()=>k.lathe([[0,-.55],[.38,-.40],[.5,-.05],[.5,.1],[.38,.42],[0,.55]],[0,0,0],P.blanket,12));
  k.rod([.5,4.8,-.4],[.5,6.5,-.4],.02,P.metal,{sides:4,r1:.008});k.put({at:[-.6,4.85,-.5],pitch:-.6,yaw:2.6},()=>{k.rod([0,0,0],[0,.5,0],.03,P.metal,{sides:5});k.lathe([[0,.5],[.24,.56],[.45,.70],[.43,.72],[.22,.60],[0,.55]],[0,0,0],P.white,14);});
}
/** Octagonal pad: kerb, deck plates, edge lights, blast fence behind. */
export function pad(k,r=6.6){
  const y=.34;
  k.lathe([[r+.35,-.7],[r+.35,y-.05],[r+.28,y]],[0,0,0],P.slate,16,{facet:true});k.lathe([[r+.28,y],[r-.25,y],[r-.3,y-.03]],[0,0,0],P.ochre,16,{facet:true});
  for(const [a,b,m] of [[r-.3,r*.62,P.steel],[r*.62,r*.58,P.white],[r*.58,r*.30,P.steel],[r*.30,r*.26,P.white],[r*.26,0,P.dark]])k.lathe([[a,y-.03],[b,y-.03]],[0,0,0],m,32);
  ring(16,a=>{const s=Math.sin(a),c=Math.cos(a);k.box(.24,.14,.24,[s*(r+.02),y+.07,c*(r+.02)],P.dark,{yaw:a,bevel:.02});k.box(.15,.09,.15,[s*(r+.02),y+.17,c*(r+.02)],lamp(.9),{yaw:a,bevel:.02});});
}
/** Handrail station on the walk: post, lamp hood, junction box with a dial, heater plinth. Lamp looks to -X. */
export function railPost(k,{box=0,lampOn=true}={}){
  k.box(.30,.05,.24,[0,.025,0],P.dark,{bevel:.012});if(!k.lod)for(const s of [-1,1])k.box(.04,.025,.04,[s*.11,.06,s*.085],P.metal,{bevel:0});
  k.box(.10,1.10,.12,[0,.58,0],P.steel,{bevel:.018});k.box(.13,.05,.15,[0,.40,0],P.dark,{bevel:.01,bottom:true});k.box(.13,.05,.15,[0,.74,0],P.dark,{bevel:.01,bottom:true});
  if(lampOn){k.box(.22,.07,.20,[-.05,1.155,0],P.dark,{bevel:.018,bottom:true});k.box(.12,.03,.14,[-.09,1.112,0],lamp(1),{bevel:0,bottom:true});}
  if(box===1){
    k.box(.34,.46,.24,[.02,.98,.0],P.cream,{bevel:.03,bottom:true});k.put({at:[-.155,1.04,0],yaw:-Math.PI/2},()=>{k.put({pitch:Math.PI/2},()=>k.lathe([[.085,0],[.085,.03],[.07,.035],[.07,.02],[0,.02]],[0,0,0],P.dark,14));k.rod([0,0,.03],[.04,.04,.03],.005,P.ochre,{sides:3});k.box(.05,.02,.02,[-.03,-.15,.01],lamp(.6),{bevel:0,bottom:true});k.box(.05,.02,.02,[.05,-.15,.01],P.ochre,{bevel:0,bottom:true});});
    k.pipe([[.05,.76,.08],[.09,.5,.10],[.12,.02,.12]],.018,P.cable,5);k.pipe([[.05,.76,-.05],[.12,.45,-.08],[.12,.02,-.12]],.014,P.ochre,5);
    k.rod([.08,1.2,.05],[.08,1.75,.05],.010,P.dark,{sides:4,r1:.004});
  }else if(box===2){
    k.lathe([[.12,0],[.14,.04],[.14,.36],[.10,.42],[0,.43]],[.06,.70,0],P.white,12);k.lathe([[.145,0],[.15,.02],[.145,.04]],[.06,.90,0],P.ochre,12);k.pipe([[.06,.70,0],[.14,.4,0],[.14,.02,0]],.022,P.cable,5);
  }
}
/** Floor heater: low finned box whose warmth keeps a patch of the plates bare and wet. */
export function heater(k){
  k.box(.34,.20,1.15,[0,.10,0],P.slate,{bevel:.03});for(let i=0;i<13;i++)k.box(.36,.12,.022,[0,.11,-.46+i*.077],P.steel,{bevel:0});k.box(.03,.03,1.0,[-.175,.035,0],lamp(.35,'#ff9a4c'),{bevel:0,bottom:true});
}

/** A far drum with ribs, legs and lit round windows on its -X side. */
function wing(k,lit,len=11,r=1.9,y=3.05){
  k.put({at:[0,y,-len/2],pitch:Math.PI/2},()=>{const p=[[0,-.95],[r*.5,-.82],[r*.9,-.35],[r,0]];for(let i=0;i<4;i++){const z=len*i/4;p.push([r+.08,z+.02],[r+.08,z+.20],[r,z+.24],[r,z+len/4]);}p.push([r+.08,len],[r*.9,len+.35],[r*.5,len+.82],[0,len+.95]);k.lathe(p,[0,0,0],P.white,22);});
  k.box(.62,.25,len*.9,[0,y+r+.06,0],P.slate);
  lit.forEach((l,i)=>k.put({at:[-r*1.01,y+.35,-len/2+(i+.5)*len/lit.length],yaw:-Math.PI/2},()=>porthole(k,.44,l)));
  for(const s of [-1,1])for(const t of [-1,1])k.rod([s*r*.6,y-r*.7,t*len*.34],[s*r*1.15,-.6,t*len*.4],.14,P.steel);
}

/** The observatory: round base with a lit window band, wings, stair, and an open geodesic shell over a dish. */
export function observatory(k){
  const steps=11,rise=1.95,r=8.8;
  for(let i=0;i<steps;i++)k.box(6.4,rise/steps+.05,.42,[0,rise*(i+.5)/steps-.02,11.5+(steps-1-i)*.40],P.metal,{bevel:0});
  for(const s of [-1,1]){k.box(.45,rise*.9,4.7,[s*3.5,rise*.40,13.4],P.slate,{bevel:0});k.rod([s*3.5,1.0,15.7],[s*3.5,rise+1.15,11.4],.06,P.ochre,{sides:4});for(const t of [0,.33,.67,1])k.rod([s*3.5,rise*t*.8,15.7-4.3*t],[s*3.5,1.0+(rise+.15)*t,15.7-4.3*t],.05,P.metal,{sides:4});}
  k.lathe([[11.9,-2.5],[11.9,rise-.12],[11.75,rise]],[0,0,0],P.slate,28);k.lathe([[11.75,rise],[r,rise]],[0,0,0],P.metal,28);
  ring(28,(a,i)=>{const s=Math.sin(a),c=Math.cos(a);if(Math.abs(s)<.32&&c>0)return;k.rod([s*11.5,rise,c*11.5],[s*11.5,rise+1.05,c*11.5],.045,P.metal,{sides:4});const b=(i+1)/28*6.2832;if(!(Math.abs(Math.sin(b))<.32&&Math.cos(b)>0))k.rod([s*11.5,rise+1.05,c*11.5],[Math.sin(b)*11.5,rise+1.05,Math.cos(b)*11.5],.05,P.ochre,{sides:4});});
  // Drum in twenty-four bays with pilasters; most bays have a tall window.
  const y0=rise,y1=rise+4.3,n=24;
  k.lathe([[r,y0],[r,y0+.7]],[0,0,0],P.slate,n,{facet:true,turn:Math.PI/n});k.lathe([[r,y0+.7],[r,y1-.75]],[0,0,0],P.navy,n,{facet:true,turn:Math.PI/n});k.lathe([[r,y1-.75],[r+.05,y1]],[0,0,0],P.white,n,{facet:true,turn:Math.PI/n});
  k.lathe([[r+.05,y1-.05],[r+.75,y1+.05],[r+.80,y1+.40],[r+.2,y1+.62],[r-.6,y1+.68]],[0,0,0],P.grey,n,{facet:true,turn:Math.PI/n});
  ring(n,(a,i)=>{
    const f=r*Math.cos(Math.PI/n);
    k.put({yaw:a},()=>{
      k.box(.34,y1-y0,.34,[0,(y0+y1)/2,0],P.white,{bevel:0});for(let j=k.pos.length-9*10;j<k.pos.length;j+=3){const b=Math.PI/n,x=k.pos[j],z=k.pos[j+2]+r;k.pos[j]=x*Math.cos(b)+z*Math.sin(b);k.pos[j+2]=-x*Math.sin(b)+z*Math.cos(b);}
      if(i===0){ // Main door between two lamps.
        k.box(1.95,2.9,.16,[0,y0+1.45,f+.02],P.white,{bevel:0});k.box(1.5,2.5,.08,[0,y0+1.25,f+.11],P.slate,{bevel:0});for(const s of [-1,1])k.quad([s*.36-.28,y0+.55,f+.16],[s*.36+.28,y0+.55,f+.16],[s*.36+.28,y0+2.2,f+.16],[s*.36-.28,y0+2.2,f+.16],glass(.95),[[0,0],[0,0],[0,0],[0,0]],[0,0,1]);
        return;
      }
      const lit=(i*7%5===3)?.12:.62+.38*((i*13%7)/7);
      k.box(1.56,2.3,.08,[0,y0+2.05,f+.0],P.steel,{bevel:0});
      for(const s of [-1,1])k.quad([s*.37-.32,y0+1.05,f+.05],[s*.37+.32,y0+1.05,f+.05],[s*.37+.32,y0+3.05,f+.05],[s*.37-.32,y0+3.05,f+.05],glass(lit),[[0,0],[0,0],[0,0],[0,0]],[0,0,1]);
    });
  });
  // Low wings on legs, tied in by short passages.
  for(const s of [-1,1]){
    k.put({at:[s*17.5,rise-1.35,1.0],yaw:Math.PI/2},()=>wing(k,[.9,.75,.15,.9,.7]));
    k.put({at:[s*10.4,0,1.0],yaw:Math.PI/2},()=>passage(k,3.4,rise+1.7));
    k.put({at:[s*25.6,rise-1.6,.6]},()=>{lattice(k,{w0:1.5,w1:.5,h:12.5,bays:5,r:.095});k.box(.5,.35,.5,[0,12.7,0],P.dark,{bevel:0});k.lathe([[.16,0],[.16,.3],[0,.36]],[0,12.85,0],lamp(.8),6);});
  }
  // Shell: icosahedral net of struts.
  const c=[0,y1+5.6,0],R=9.2,t=(1+Math.sqrt(5))/2,F=4;
  const V=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(unit);
  const faces=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  const tip=([x,y,z])=>{const a=.36,u=y*Math.cos(a)-z*Math.sin(a),w=y*Math.sin(a)+z*Math.cos(a);return [x,u,w];};
  const seen=new Set(),low=y1+.35;
  for(const f of faces)for(let i=0;i<F;i++)for(let j=0;j<F-i;j++)for(const up of [0,1]){
    if(up&&i+j>F-2)continue;
    const g=(a,b)=>{const w=[a/F,b/F,1-(a+b)/F],p=[0,1,2].map(q=>V[f[0]][q]*w[0]+V[f[1]][q]*w[1]+V[f[2]][q]*w[2]);return tip(unit(p)).map((v,q)=>c[q]+v*R);};
    const T=up?[g(i+1,j),g(i+1,j+1),g(i,j+1)]:[g(i,j),g(i+1,j),g(i,j+1)];
    if(T.some(p=>p[1]<low))continue;
    const mid=[0,1,2].map(q=>(T[0][q]+T[1][q]+T[2][q])/3),h=(mid[1]-low)/R;
    // The lowest courses are clad; the rest stays open to the sky.
    if(h<.30){
      const o=sub(mid,c),s=T.map(p=>[0,1,2].map(q=>mid[q]+(p[q]-mid[q])*.965));k.tri(...s,P.white,undefined,o);k.tri(...s,P.grey,undefined,o.map(v=>-v));
    }
    for(let e=0;e<3;e++){const a=T[e],b=T[(e+1)%3],key=[a,b].map(p=>p.map(v=>v.toFixed(2)).join()).sort().join('|');if(seen.has(key))continue;seen.add(key);k.rod(a,b,.12,P.metal,{sides:3});}
  }
  // The instrument inside, looking past the planet's edge.
  k.lathe([[1.6,0],[1.1,1.2],[.9,3.0],[1.3,3.6]],[0,y1+.5,0],P.slate,10);
  k.put({at:[0,y1+4.6,0],yaw:-.30},()=>k.put({pitch:.95},()=>{
    k.lathe([[0,.02],[2.2,.42],[4.1,1.45],[4.2,1.42],[2.3,.10],[.9,-.5],[0,-.6]],[0,0,0],P.white,20);
    for(const a of [0,2.09,4.19])k.rod([Math.sin(a)*4,1.4,Math.cos(a)*4],[Math.sin(a)*.3,4.2,Math.cos(a)*.3],.09,P.steel);
    k.lathe([[.4,0],[.45,.7],[0,.8]],[0,4,0],P.dark,8);
  }));
}
