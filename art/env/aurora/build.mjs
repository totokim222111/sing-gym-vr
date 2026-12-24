// 오로라 빙원: polar station, tent camp and the ship locked in the fjord ice.
// Run from the repo root: node art/env/aurora/build.mjs
// This file models the prototypes. bake.py then places them, grows the ice and the snowfield,
// ray-traces the light over everything and writes scenery.glb and ground.webp.
import {Kit,paint} from './kit.mjs';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const lerp=(a,b,t)=>a+(b-a)*t;
const shell=paint('#aeb8bf'),shellDark=paint('#77848f'),navy=paint('#3b5068'),ochre=paint('#c08a35'),ochreDark=paint('#8d6528');
const steel=paint('#7d8891','metal'),dark=paint('#262e37','metal'),black=paint('#0b0e12','rubber'),timber=paint('#97795a','timber'),plank=paint('#a58a6b','timber');
const canvas=paint('#8d6a2e','canvas'),snow=paint('#ffffff','snow'),rope=paint('#7d8a96','rope');
const glow=(power=1,hex='#ffb258')=>paint(hex,'window',power),lamp=(power=1,hex='#ffc27a')=>paint(hex,'lamp',power);
const pole=(k,a,b,r,m,sides=6)=>k.sweep([a,b],r*2,r*2,m,{sides,lift:-r,bottom:true});
/** Rounded cushion of snow that has settled on something. */
const cap=(k,w,d,at,h=.14,yaw=0)=>k.box(w,h,d,[at[0],at[1]+h/2-.02,at[2]],snow,{bevel:Math.min(h*.8,.12),yaw,taper:.96});

/** A framed, lit window on a wall that faces +Z (or -Z). */
function pane(k,x,y,z,w,h,power,{face=1,frame=shellDark,bars=1}={}){
  k.quad([x-w/2,y-h/2,z+face*.012],[x+w/2,y-h/2,z+face*.012],[x+w/2,y+h/2,z+face*.012],[x-w/2,y+h/2,z+face*.012],glow(power),[[0,0],[w,0],[w,h],[0,h]],[0,0,face]);
  const t=.075;
  for(const s of [-1,1]){k.box(t,h+t*2,.10,[x+s*(w+t)/2,y,z+face*.03],frame,{bevel:.018});k.box(w,t,.12,[x,y+s*(h+t)/2,z+face*.035],frame,{bevel:.018,bottom:true});}
  for(let i=1;i<=bars;i++)k.box(.035,h,.05,[x-w/2+w*i/(bars+1),y,z+face*.03],frame,{bevel:0});
  k.box(w+.2,.05,.16,[x,y-h/2-t-.01,z+face*.06],snow,{bevel:.02});
}

// ---- Station ---------------------------------------------------------------------------

/** Main hut: an eight-sided module on jack-up stilts. Windows, landing and steps face +Z. */
function hut(k){
  const L=11.4,f=1.55,h=3.05,w=2.6,c=.72;
  const section=[[-w+c,0],[w-c,0],[w,c],[w,h-c],[w-c,h],[-w+c,h],[-w,h-c],[-w,c]];
  k.slab(section,L,[0,f,0],shell,{yaw:Math.PI/2,bevel:.10});
  for(let i=0;i<=6;i++){ // Clamped joints between the wall panels.
    const x=-L/2+.28+i*(L-.56)/6;
    k.box(.09,h-2*c,.07,[x,f+h/2,w+.02],shellDark,{bevel:.02});
    k.sweep([[x,f+.02,w-c+.02],[x,f+c,w+.03]],.09,.05,shellDark,{cap:false});k.sweep([[x,f+h-c,w+.03],[x,f+h+.01,w-c+.02]],.09,.05,shellDark,{cap:false});
  }
  k.box(L+.02,.13,.05,[0,f+c-.12,w+.02],ochre,{bevel:.015});k.box(L+.02,.20,.05,[0,f+h-c+.06,w+.02],ochre,{bevel:.015});
  for(const [x,ww,p,b] of [[-4.35,1.35,.95,1],[-2.45,1.35,.80,1],[2.95,2.5,1,2],[4.95,.8,.55,0]])pane(k,x,f+1.62,w+.03,ww,.92,p,{bars:b,frame:navy});
  // Door, porch lamp and landing.
  k.box(1.06,2.02,.10,[.25,f+1.36,w+.03],navy,{bevel:.03});k.box(.34,.40,.05,[.25,f+1.86,w+.09],glow(.9),{bevel:.01});
  k.box(.05,.22,.07,[.62,f+1.25,w+.11],steel,{bevel:.01});
  k.box(1.7,.10,1.0,[.25,f+2.56,w+.45],navy,{bevel:.03,bottom:true});cap(k,1.7,.98,[.25,f+2.61,w+.46],.16);
  k.box(.36,.13,.20,[.25,f+2.44,w+.36],lamp(1),{bevel:.03,bottom:true});
  k.box(2.0,.09,1.5,[.25,f+.26,w+.80],steel,{bevel:.02,bottom:true});
  for(let i=0;i<6;i++)k.box(1.3,.06,.30,[.25,f+.08-i*.255,w+1.68+i*.29],i>3?snow:steel,{bevel:.015,bottom:true});
  for(const s of [-1,1]){
    const x=.25+s*.70;
    k.sweep([[x,f+.06,w+1.48],[x,-.02,w+3.32]],.06,.20,steel,{lift:-.12});
    pole(k,[x,f+.2,w+1.52],[x,f+1.18,w+1.52],.025,steel,4);pole(k,[x,-.1,w+3.22],[x,.98,w+3.22],.025,steel,4);
    pole(k,[x,f+1.18,w+1.52],[x,.98,w+3.22],.026,steel,5);pole(k,[x,f+.68,w+1.52],[x,.48,w+3.22],.016,steel,4);
    pole(k,[.25+s*.96,f+.25,w+.10],[.25+s*.96,f+1.22,w+.10],.022,steel,4);pole(k,[.25+s*.96,f+.25,w+1.48],[.25+s*.96,f+1.22,w+1.48],.022,steel,4);
    pole(k,[.25+s*.96,f+1.22,w+.10],[.25+s*.96,f+1.22,w+1.48],.024,steel,5);
  }
  // Legs, cross braces, feet.
  for(const x of [-4.6,-1.6,1.9,4.7])for(const z of [-1.75,1.75]){
    pole(k,[x,-.4,z],[x,f+.02,z],.11,steel,8);k.box(.66,.12,.66,[x,.04,z],steel,{bevel:.03});k.box(.34,.16,.34,[x,f-.06,z],dark,{bevel:.03,bottom:true});
  }
  for(const [a,b] of [[-4.6,-1.6],[1.9,4.7]]){pole(k,[a,.25,1.75],[b,f-.1,1.75],.035,steel,4);pole(k,[b,.25,1.75],[a,f-.1,1.75],.035,steel,4);}
  pole(k,[-L/2+.3,f-.18,1.0],[L/2+.9,f-.18,1.0],.09,shellDark,6);
  // Roof: snow, stove pipe, intake cowls, a small satellite dish and a whip aerial.
  k.box(L-.5,.20,3.1,[-.1,f+h+.07,-.1],snow,{bevel:.10,taper:.965});
  k.lathe([[.15,0],[.15,1.25],[.24,1.27],[.24,1.33],[.15,1.44],[0,1.46]],[-3.4,f+h,-.4],steel,9);
  k.lathe([[.19,0],[.19,.42],[.33,.50],[.33,.62],[.14,.72],[0,.72]],[1.2,f+h,.6],shellDark,8);k.lathe([[.19,0],[.19,.34],[.33,.42],[.33,.54],[.14,.62],[0,.62]],[2.1,f+h,.4],shellDark,8);
  pole(k,[4.4,f+h,-.3],[4.4,f+h+.75,-.3],.05,steel);
  k.lathe([[.0,0],[.30,.06],[.56,.21],[.66,.34],[.63,.34],[.30,.11],[0,.05]],[4.4,f+h+.62,-.2],shell,10);
  pole(k,[-5.2,f+h,-.9],[-5.2,f+h+3.6,-.9],.028,steel,4);
  // Far gable: a round-cornered end window.
  for(const s of [-1,1]){k.box(.08,1.5,2.5,[s*(L/2+.02),f+1.52,0],ochreDark,{bevel:.03});k.box(.06,.95,1.9,[s*(L/2+.055),f+1.6,0],glow(.72),{bevel:.02});k.box(.09,.97,.06,[s*(L/2+.07),f+1.6,0],navy,{bevel:0});}
}

/** Observatory: a drum with a gallery, a dome of raised ribs, and a telescope in the open slit (+Z). */
function observatory(k){
  const R=3.75,y=2.75,w=.86,at=[0,y,0];
  k.lathe([[3.75,-.5],[3.75,.18],[3.55,.30],[3.55,y-.42]],[0,0,0],shell,20,{facet:true});
  k.lathe([[3.95,y-.44],[4.02,y-.36],[4.02,y-.14],[3.92,y-.04],[3.6,y]],[0,0,0],steel,24);
  for(let i=0;i<10;i++){const a=(i+.5)*Math.PI/5;k.box(.14,y-.7,.10,[3.58*Math.sin(a),(y-.7)/2+.28,3.58*Math.cos(a)],shellDark,{yaw:a,bevel:.03});}
  const point=(x,t)=>{const r=Math.sqrt(Math.max(0,R*R-x*x));return [x,y+r*Math.sin(t),r*Math.cos(t)];};
  for(const s of [-1,1]) // Shell on each side of the slit, laid out in hoops parallel to it.
    k.sheet((u,v)=>point(s*R*Math.sin(lerp(Math.asin(w/R),Math.PI/2*.999,u)),lerp(-.03,Math.PI+.03,v)),6,16,shell,(u,v)=>[u*5,v*11],[s,0,0]);
  k.sheet((u,v)=>point(lerp(-w,w,u),lerp(1.92,Math.PI+.03,v)),2,7,shell,(u,v)=>[u*1.6,v*5],[0,.6,-1]);
  for(const s of [-1,1]){ // Slit rails, then lighter hoop ribs.
    const arc=(x,r,from=-.02,to=Math.PI+.02,n=16)=>Array.from({length:n+1},(_,i)=>{const t=lerp(from,to,i/n),q=Math.sqrt(R*R-x*x)+r;return [x,y+q*Math.sin(t),q*Math.cos(t)];});
    k.sweep(arc(s*(w+.06),-.10),.17,.27,steel,{cap:false});
    k.sweep(arc(s*2.05,-.03),.075,.09,shellDark,{cap:false});k.sweep(arc(s*3.05,-.03,-.02,Math.PI+.02,12),.075,.09,shellDark,{cap:false});
    // Inner walls of the opening hold a low amber work light.
    k.sheet((u,v)=>{const t=lerp(0,1.92,v),q=Math.sqrt(R*R-w*w);return [s*w,y+lerp(q-.7,q,u)*Math.sin(t),lerp(q-.7,q,u)*Math.cos(t)];},1,8,paint('#3a2b1c','paint',.35),(u,v)=>[u,v],[-s,0,0]);
  }
  k.box(1.74,.20,.5,[0,y+.16,3.42],steel,{bevel:.04}); // Lower shutter, folded down.
  k.quad([-w,y,2.2],[w,y,2.2],[w,y+3.3,.2],[-w,y+3.3,.2],paint('#2a1c10','window',.10),undefined,[0,.4,1]);
  const axis=(t,o=0)=>[0,y+.35+t*Math.sin(.86)+o*Math.cos(.86),-.4+t*Math.cos(.86)-o*Math.sin(.86)];
  k.sweep([axis(.4),axis(3.15)],.92,.92,shell,{sides:12,lift:-.46,bottom:true,cap:false});
  k.sweep([axis(3.1),axis(3.62)],1.08,1.08,navy,{sides:12,lift:-.54,bottom:true,cap:false});
  k.sweep([axis(3.3),axis(3.36)],1.0,1.0,dark,{sides:12,lift:-.5,bottom:true});
  k.sweep([axis(1.0,.66),axis(3.0,.66)],.24,.24,dark,{sides:8,lift:-.12,bottom:true});
  k.sweep([axis(1.5),axis(1.9)],1.10,1.10,steel,{sides:12,lift:-.55,bottom:true});
  // Snow left on the back of the dome, porch, door and a lit side window.
  k.sheet((u,v)=>{const p=point(lerp(-2.3,2.3,u),lerp(1.95,2.72,v)),e=Math.sin(Math.PI*Math.min(1,Math.max(0,u)))*Math.sin(Math.PI*v);return [p[0]*(1+.03*e),y+(p[1]-y)*(1+.035*e)+.0,p[2]*(1+.035*e)];},6,3,snow,(u,v)=>[u,v],[0,1,-.4]);
  k.box(1.5,2.25,1.1,[2.2,1.02,3.2],shell,{bevel:.05,yaw:.60});cap(k,1.55,1.15,[2.2,2.14,3.2],.2,.6);
  const co=Math.cos(.6),si=Math.sin(.6),put=(x,h,z)=>[2.2+x*co+z*si,h,3.2-x*si+z*co];
  k.box(.86,1.85,.07,put(0,.96,.56),navy,{yaw:.6,bevel:.02});k.box(.30,.34,.05,put(0,1.45,.60),glow(.9),{yaw:.6,bevel:.01});
  k.box(.30,.11,.16,put(0,2.02,.62),lamp(.9),{yaw:.6,bevel:.03,bottom:true});
  for(let i=0;i<3;i++)k.box(1.1,.10,.34,put(0,.02-i*.16,.76+i*.30),steel,{yaw:.6,bevel:.02});
  for(const a of [-.75,-.22,-1.32]){const c=Math.cos(a),s=Math.sin(a),r=3.57;
    k.box(.78,.62,.07,[r*s,1.42,r*c],navy,{yaw:a,bevel:.02});k.box(.60,.44,.05,[(r+.035)*s,1.42,(r+.035)*c],glow(.85),{yaw:a,bevel:.01});k.box(.035,.44,.05,[(r+.05)*s,1.42,(r+.05)*c],navy,{yaw:a,bevel:0});}
}

/** Lab container with a lean-to of drums: the smaller neighbour that closes the yard. */
function lab(k){
  k.box(6.1,2.55,2.5,[0,1.72,0],navy,{bevel:.07});
  for(let i=0;i<13;i++)k.box(.13,2.25,.06,[-2.85+i*.475,1.72,1.27],paint('#2f4256'),{bevel:.02});
  for(const x of [-2.4,2.4])k.box(.36,.55,2.7,[x,.22,0],timber,{bevel:.03});
  k.box(6.2,.24,2.6,[0,3.02,0],snow,{bevel:.11,taper:.96});
  pane(k,-1.3,1.95,1.30,1.25,.72,.75,{frame:steel});k.box(.95,1.95,.08,[1.7,1.55,1.30],ochreDark,{bevel:.03});k.box(.28,.10,.16,[1.7,2.68,1.38],lamp(.8),{bevel:.03,bottom:true});
  pole(k,[-2.7,2.9,-.9],[-2.7,5.4,-.9],.04,steel);k.box(.5,.32,.12,[-2.7,5.1,-.9],shell,{bevel:.03,yaw:.5});
}

/** Tracked snow carrier, cabin lit, facing +Z. */
function carrier(k){
  for(const s of [-1,1]){
    const track=[[-2.35,.20],[-1.95,.0],[1.75,.0],[2.45,.42],[2.45,.70],[2.15,.86],[-2.2,.86],[-2.5,.62]];
    k.slab(track.map(([z,y])=>[-z,y]),.62,[s*.98,.02,0],black,{yaw:Math.PI/2,bevel:.05});
    for(let i=0;i<5;i++){const z=-1.72+i*.82;for(const [r,m] of [[.31,steel],[.13,ochreDark]])
      k.sweep([[s*(r>.2?1.20:1.24),.37,z],[s*(r>.2?1.33:1.38),.37,z]],r*2,r*2,m,{sides:10,lift:-r,bottom:true});}
    k.box(.66,.07,4.9,[s*.98,1.0,-.05],ochreDark,{bevel:.025,bottom:true});k.box(.62,.10,3.0,[s*.98,1.07,-1.0],snow,{bevel:.05});
  }
  k.box(1.5,.55,4.7,[0,.78,0],dark,{bevel:.05,bottom:true});
  const profile=[[-2.30,1.0],[-.55,1.0],[.10,1.0],[.10,2.32],[-.12,2.50],[-1.30,2.50],[-1.98,1.72],[-2.30,1.62]]; // Side view, nose at -X.
  k.slab(profile,1.92,[0,0,0],ochre,{yaw:Math.PI/2,bevel:.07});
  // Side glass, windscreen and rear box.
  for(const s of [-1,1]){
    const z0=x=>-x;
    k.slab([[-1.72,1.70],[-1.28,2.32],[-.72,2.32],[-.72,1.70]],.04,[s*.965,0,0],glow(.8),{yaw:Math.PI/2});
    k.slab([[-.58,1.62],[-.58,2.32],[-.06,2.32],[-.06,1.62]],.04,[s*.965,0,0],glow(.62),{yaw:Math.PI/2});
    k.box(.05,1.35,.05,[s*.985,1.72,z0(-.65)],ochreDark,{bevel:.01});
    k.box(.09,.30,.18,[s*1.18,2.02,1.62],dark,{bevel:.03,bottom:true});pole(k,[s*.95,1.92,1.5],[s*1.16,2.0,1.6],.016,dark,4);
    k.box(.30,.20,.08,[s*.62,1.28,2.33],lamp(.95,'#ffd9a0'),{bevel:.03});
  }
  k.quad([-.84,1.76,2.0],[.84,1.76,2.0],[.84,2.40,1.44],[-.84,2.40,1.44],glow(.85),[[0,0],[1.6,0],[1.6,.8],[0,.8]],[0,.6,1]);
  for(const x of [-.90,0,.90])k.sweep([[x,1.72,2.045],[x,2.46,1.40]],.07,.05,ochreDark,{cap:false});
  k.box(1.55,.16,.10,[0,1.12,2.38],dark,{bevel:.03,bottom:true});k.box(2.25,.52,.10,[0,.72,2.72],steel,{bevel:.04,bottom:true,pitch:-.16});
  for(const s of [-1,1])pole(k,[s*.6,.68,2.2],[s*.6,.68,2.7],.05,dark,5);
  k.box(1.86,1.42,2.0,[0,1.86,-1.36],canvas,{bevel:.16});for(const z of [-.75,-1.36,-1.98])k.box(1.93,1.46,.06,[0,1.87,z],ochreDark,{bevel:.17});
  k.box(1.8,.20,1.9,[0,2.62,-1.36],snow,{bevel:.10,taper:.95});
  for(const x of [-.6,-.2,.2,.6])k.box(.24,.13,.12,[x,2.60,1.12],lamp(x*x>.2?.55:.85,'#ffd9a0'),{bevel:.03});k.box(1.7,.05,.07,[0,2.53,1.10],dark,{bevel:.01});
  pole(k,[-.86,2.4,.2],[-.86,4.0,-.05],.014,dark,4);k.lathe([[.06,0],[.06,.9],[.09,.92],[.09,1.0],[0,1.0]],[.82,2.3,-.3],dark,7);
}

function drum(k){ // Cable drum lying on its rims.
  for(const s of [-1,1]){const x=s*.42;
    k.sweep([[x-.045,.62,0],[x+.045,.62,0]],1.24,1.24,plank,{sides:16,lift:-.62,bottom:true});
    k.sweep([[x-.06,.62,0],[x+.06,.62,0]],.30,.30,paint('#4b4034','timber'),{sides:8,lift:-.15,bottom:true});}
  const wound=Array.from({length:8},(_,i)=>lerp(-.375,.375,i/7));
  k.sweep(wound.map(x=>[x,.62,0]),t=>.86+.05*Math.sin(t*22),t=>.86+.05*Math.sin(t*22),black,{sides:14,lift:-.43,bottom:true,cap:false});
  k.sheet((u,v)=>{const a=lerp(-.9,.9,u);return [lerp(-.46,.46,v),.62+.655*Math.cos(a)+.05*Math.cos(a*1.7),.655*Math.sin(a)];},5,2,snow,(u,v)=>[u,v],[0,1,0]);
}
function crate(k){
  k.box(1.2,.78,.82,[0,.45,0],plank,{bevel:.025});
  for(const s of [-1,1]){for(const x of [-.5,.5])k.box(.12,.80,.05,[x,.45,s*.42],timber,{bevel:.012});k.box(1.2,.11,.055,[0,.74,s*.42],timber,{bevel:.012});k.box(1.2,.11,.055,[0,.16,s*.42],timber,{bevel:.012});k.box(.05,.80,.84,[s*.605,.45,0],timber,{bevel:.012});}
  cap(k,1.22,.84,[0,.84,0],.17);
}
function chest(k){ // Aluminium instrument case.
  k.box(.92,.46,.58,[0,.27,0],paint('#6d7780','metal'),{bevel:.04});k.box(.94,.04,.60,[0,.36,0],dark,{bevel:.01});
  for(const x of [-.28,.28])k.box(.09,.11,.03,[x,.36,.30],steel,{bevel:.01});cap(k,.9,.56,[0,.49,0],.09);
}
function barrel(k){
  k.lathe([[.27,0],[.29,.02],[.29,.29],[.305,.31],[.29,.33],[.29,.58],[.305,.60],[.29,.62],[.29,.87],[.27,.89],[0,.89]],[0,0,0],ochreDark,12);
  k.lathe([[.29,.87],[.28,.95],[.18,1.0],[0,1.02]],[0,0,0],snow,10);
}
/** Fuel sled: a tank strapped to long runners, tow bar forward (+Z). */
function sled(k){
  for(const s of [-1,1]){
    k.sweep([[s*.72,.06,-2.1],[s*.72,.05,1.7],[s*.72,.16,2.15],[s*.72,.46,2.5]],.13,.07,steel);
    for(const z of [-1.6,0,1.45])k.box(.09,.36,.12,[s*.72,.27,z],timber,{bevel:.015});
    k.box(.10,.12,4.1,[s*.72,.48,-.1],timber,{bevel:.02,bottom:true});
  }
  for(const z of [-1.6,-.6,.45,1.45])k.box(1.6,.08,.22,[0,.57,z],plank,{bevel:.015,bottom:true});
  k.sweep([[0,1.16,-1.88],[0,1.16,-1.80],[0,1.16,1.55],[0,1.16,1.63]],t=>t<.2||t>.8?.86:1.12,t=>t<.2||t>.8?.86:1.12,shellDark,{sides:14,lift:-.5,bottom:true});
  for(const z of [-1.25,.95])k.sweep([[0,1.16,z-.05],[0,1.16,z+.05]],1.18,1.18,ochre,{sides:14,lift:-.53,bottom:true,cap:false});
  k.lathe([[.14,0],[.14,.16],[.19,.17],[.19,.22],[0,.23]],[0,1.71,.1],steel,8);
  k.sheet((u,v)=>{const a=lerp(-.75,.75,u);return [.60*Math.sin(a),1.21+.60*Math.cos(a)+.04*Math.cos(a*2),lerp(-1.75,-.15,v)];},4,2,snow,(u,v)=>[u,v],[0,1,0]);
  pole(k,[-.5,.42,2.35],[0,.36,3.6],.035,steel,5);pole(k,[.5,.42,2.35],[0,.36,3.6],.035,steel,5);
}
/** Three-legged lattice mast with cups, vane, sensors and guys. */
function mast(k){
  const H=8.6,leg=(i,y)=>{const a=i*Math.PI*2/3,r=lerp(.52,.16,y/H);return [r*Math.sin(a),y,r*Math.cos(a)];};
  for(let i=0;i<3;i++){pole(k,leg(i,-.3),leg(i,H),.034,steel,5);for(let j=0;j<9;j++){const y=j*H/9;pole(k,leg(i+(j%2),y),leg(i+1-(j%2),y+H/9),.016,steel,3);}}
  k.lathe([[.026,0],[.026,1.5]],[0,H,0],steel,5);
  k.sweep([[-1.2,7.4,0],[1.2,7.4,0]],.06,.06,steel);k.sweep([[-.7,5.2,0],[.9,5.2,0]],.05,.05,steel);
  for(let i=0;i<3;i++){const a=i*2.094+.4;pole(k,[1.15,7.7,0],[1.15+.24*Math.sin(a),7.7,.24*Math.cos(a)],.01,steel,3);k.lathe([[.0,-.05],[.06,-.01],[.05,.05]],[1.15+.26*Math.sin(a),7.7,.26*Math.cos(a)],dark,6);}
  pole(k,[1.15,7.42,0],[1.15,7.72,0],.018,steel,4);pole(k,[-1.15,7.42,0],[-1.15,7.8,0],.018,steel,4);k.box(.03,.20,.42,[-1.15,7.86,.1],ochre,{bevel:.005});
  k.lathe([[.11,0],[.15,.05],[.11,.10],[.15,.15],[.11,.2],[.15,.25],[.04,.32]],[.85,5.25,0],shell,8);k.box(.42,.52,.24,[0,1.7,.42],shell,{bevel:.03,bottom:true});
  k.box(.10,.08,.10,[0,H+1.5,0],lamp(.45,'#ff8a3c'),{bevel:.02});
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3+Math.PI/3;pole(k,[.12*Math.sin(a),7,.12*Math.cos(a)],[3.3*Math.sin(a),-.15,3.3*Math.cos(a)],.013,rope,3);}
}
/** Bamboo route marker. The pennant hangs in the shader's wind (chart.x runs out from the staff). */
function marker(k){
  pole(k,[0,-.3,0],[.02,1.62,.01],.016,plank,5);
  const y=1.30,h=.28,n=5,l=.50;
  for(let i=0;i<n;i++){const a=i/n,b=(i+1)/n,at=(t,s)=>[.03+l*t,y+h/2+s*h/2*(1-t*.62),.01];
    k.quad(at(a,-1),at(b,-1),at(b,1),at(a,1),paint('#a8742a','flag'),[[a,0],[b,0],[b,1],[a,1]],[0,0,1]);}
}
function stake(k){k.box(.09,1.5,.06,[0,.55,0],plank,{bevel:.012});k.box(.095,.14,.065,[0,1.12,0],paint('#1a2027'),{bevel:.01});k.lathe([[.07,0],[.06,.07],[0,.10]],[0,1.29,0],snow,6);}

// ---- Camp ------------------------------------------------------------------------------

/** Pyramid tent with sleeve door, snow valance and guys. Light seeps through the cloth. */
function tent(k,power=.5){
  const H=2.45,b=1.22,t=.14,cloth=paint('#a8782f','canvas',power),n=5;
  const sag=(u,v)=>.09*Math.sin(Math.PI*u)*Math.sin(Math.PI*Math.min(1,v*1.15));
  for(let s=0;s<4;s++){
    const a=s*Math.PI/2,c=Math.cos(a),q=Math.sin(a),turn=(x,y,z)=>[x*c+z*q,y,-x*q+z*c];
    k.sheet((u,v)=>{const r=lerp(b,t,v)-sag(u,v);return turn(lerp(-1,1,u)*lerp(b,t,v),v*H,r);},n,n,cloth,(u,v)=>[u*2,v*2],turn(0,.4,1));
    k.sweep([turn(-b,0,b),turn(-t,H+.10,t)],.06,.06,timber,{sides:5,lift:-.03,bottom:true});
    k.sheet((u,v)=>turn(lerp(-1,1,u)*(b+.34*v+.05),.16*(1-v)*(1-v)-.03+.05*Math.sin(u*9+s)*(1-v),b+.36*v+.03),4,2,snow,(u,v)=>[u,v],[0,1,0]);
    pole(k,turn(-t*1.3,H-.25,t*1.3),turn(-b-1.15,-.1,b+1.15),.011,rope,3);
  }
  k.box(.36,.10,.36,[0,H+.02,0],timber,{bevel:.03});
  k.sweep([[0,.62,b*.62],[0,.60,b*.62+.52],[0,.52,b*.62+.72]],t=>.86-.16*t,t=>.86-.20*t,cloth,{sides:12,lift:-.40,bottom:true,cap:false});
  k.sweep([[0,.60,b*.62+.50],[0,.60,b*.62+.52]],.70,.70,paint('#8d6528','canvas',power*.8),{sides:12,lift:-.35,bottom:true});
}
/** Lantern on a pole hook. */
function lantern(k){
  pole(k,[0,-.3,0],[0,1.95,0],.022,timber,6);k.sweep([[0,1.9,0],[.16,1.98,0],[.30,1.93,0]],.028,.028,steel);
  k.lathe([[.06,0],[.09,.02],[.09,.05],[.055,.07],[.055,.24],[.085,.27],[.05,.33],[0,.35]],[.30,1.54,0],dark,8);
  k.lathe([[.062,.075],[.074,.12],[.074,.19],[.062,.238]],[.30,1.54,0],lamp(1,'#ffbe6a'),8);
}
/** Hand sled with a lashed load and a pair of skis. */
function pulka(k){
  k.sweep([[0,.08,-1.0],[0,.06,.6],[0,.12,.95],[0,.32,1.25]],.62,.10,ochreDark);
  k.box(.56,.30,1.3,[0,.32,-.15],canvas,{bevel:.10});for(const z of [-.55,-.1,.3])k.box(.60,.33,.03,[0,.32,z],dark,{bevel:.09});
  cap(k,.5,1.15,[0,.46,-.15],.08);
  for(const s of [-1,1])k.sweep([[s*.42+.5,.03,-1.0],[s*.10+.62,.05,.8],[s*.10+.64,.16,1.02]],.08,.025,plank);
}

// ---- Ship ------------------------------------------------------------------------------

/** Ice-strengthened research ship, bow at +Z, waterline at y=0. 46 m. */
function ship(k){
  const L=46,hullLow=paint('#4a1f16'),hull=paint('#1c2c43'),white=paint('#97a2ab'),deckM=paint('#4b524f'),mastM=paint('#8a6a36');
  const beam=t=>4.9*Math.min(1,Math.pow(Math.max(0,(1-t)/.40),.62))*(t<.12?.80+.20*t/.12:1); // t: stern 0, bow 1
  const sheer=t=>3.1+2.5*Math.pow(Math.max(0,(t-.45)/.55),2)+.35*Math.pow(Math.max(0,(.25-t)/.25),2);
  const point=(s,t,v)=>{ // v: 0 below the ice, 1 at the rail. The stem rakes and the bow flares.
    const y=lerp(-1.3,sheer(t),v),low=Math.pow(Math.max(0,Math.min(1,(y+1.3)/4)),.5),fine=.45*Math.max(0,(t-.6)/.4);
    const z=lerp(-L/2,L/2,t)+(t>.6?((t-.6)/.4)**2*lerp(-4.4,1.7,v):0);
    return [s*beam(t)*lerp(1-fine-.10,1,low),y,z];
  };
  const T0=.0,n=22;
  for(const s of [-1,1]){
    for(const [a,b,m] of [[0,.36,hullLow],[.36,.42,white],[.42,1,hull]])
      k.sheet((u,v)=>point(s,lerp(T0,.9995,u),lerp(a,b,v)),n,b-a>.3?3:1,m,(u,v)=>[u*L,lerp(a,b,v)*4],[s,0,.06]);
    const rail=Array.from({length:n+1},(_,i)=>{const p=point(s,lerp(T0,.999,i/n),1);return p;});
    k.sweep(rail,.18,.16,white,{lift:-.04,cap:false});
    // Portholes: two rows, some dark. A steel ring round each.
    for(const [row,from,to,count] of [[.60,.08,.62,15],[.60,.68,.80,3]])for(let i=0;i<count;i++){
      const t=lerp(from,to,i/(count-1)),p=point(s,t,row),q=point(s,t+.01,row),lit=(i*7+(s>0?3:0))%5!==1;
      const out=[(q[2]-p[2])*s,0,-(q[0]-p[0])*s],l=Math.hypot(...out),nx=out[0]/l,nz=out[2]/l;
      for(const [r,d,m] of [[.31,.03,dark],[.21,.06,lit?glow(.95):paint('#0d141d')]]){
        const ring=Array.from({length:8},(_,j)=>{const a=(j+.5)*Math.PI/4,x=r*Math.sin(a);return [p[0]+nx*d-nz*x*s,p[1]+r*Math.cos(a),p[2]+nz*d+nx*x*s];});
        for(let j=1;j<7;j++)k.tri(ring[0],ring[j],ring[j+1],m,[[.5,.5],[.5,.5],[.5,.5]],[nx,0,nz]);
      }
    }
    // Ice that has run down from the scuppers.
    for(let i=0;i<9;i++){const t=.1+i*.085,p=point(s,t,.985),h=.7+((i*13)%7)*.18;k.lathe([[.0,-h],[.10,-h*.45],[.17,-.1],[.12,0]],[p[0]+s*.08,p[1],p[2]],rope,5);}
  }
  { // Transom and deck.
    const a=[0,1].map(v=>point(1,0,v)),b=[0,1].map(v=>point(-1,0,v));k.quad(a[0],b[0],b[1],a[1],hull,undefined,[0,0,-1]);
    k.sheet((u,v)=>{const t=lerp(0,.985,v),p=point(1,t,1);return [lerp(-1,1,u)*p[0]*.985,sheer(t)-.55,p[2]];},1,n,deckM,(u,v)=>[u*9,v*L],[0,1,0]);
    k.sheet((u,v)=>{const t=lerp(.70,.975,v),p=point(1,t,1);return [lerp(-1,1,u)*p[0]*.94,sheer(t)-.42+.10*Math.sin(u*7+v*9),p[2]];},4,6,snow,(u,v)=>[u*9,v*L],[0,1,0]);
  }
  // Deckhouse tiers, windows drawn as real panes.
  const tier=(w,h,d,y,z)=>{k.box(w,h,d,[0,y+h/2,z],white,{bevel:.10});k.box(w+.35,.10,d+.35,[0,y+h,z],steel,{bevel:.03,bottom:true});};
  const row=(w,y,z0,z1,count,h,ww,p)=>{for(const s of [-1,1])for(let i=0;i<count;i++){const z=lerp(z0,z1,count>1?i/(count-1):.5);k.box(.05,h,ww,[s*(w/2+.01),y,z],glow(((i*5+(s>0?1:0))%4===2?.12:p)),{bevel:.015});}};
  tier(8.0,2.6,17,2.7,-5.5);row(8.0,4.15,-12.8,1.6,9,.75,.62,.85);
  tier(7.2,2.5,12.5,5.35,-3.6);row(7.2,6.7,-8.8,1.4,7,.80,.72,.8);
  tier(8.2,2.45,5.4,7.9,-.4); // Bridge with a wrap of tall panes.
  for(let i=0;i<8;i++)k.box(.78,.95,.05,[-3.45+i*.985,9.35,2.32],glow(.62),{bevel:.015});row(8.2,9.35,-2.3,1.7,5,.95,.72,.62);
  for(let i=0;i<6;i++)k.box(.55,.62,.05,[-2.6+i*1.04,6.75,2.68],glow(i===2?.15:.8),{bevel:.015});
  for(let i=0;i<5;i++)k.box(.55,.62,.05,[-2.8+i*1.4,4.2,3.03],glow(i===3?.12:.85),{bevel:.015});
  k.box(8.0,.22,5.0,[0,10.42,-.45],snow,{bevel:.10,taper:.96});k.box(6.8,.20,6.4,[0,7.92,-6.6],snow,{bevel:.09,taper:.96});k.box(7.4,.2,3.2,[0,5.42,-12.2],snow,{bevel:.09,taper:.96});
  // Funnel, lifeboats, stern gantry.
  k.slab([[-1.5,0],[1.5,0],[1.15,3.3],[-1.2,3.0]],2.0,[0,7.9,-7.6],ochre,{yaw:Math.PI/2,bevel:.12});k.box(2.06,.55,2.72,[0,10.0,-7.62],navy,{bevel:.10});
  for(const x of [-.4,.4])k.lathe([[.22,0],[.22,.7],[.16,.75],[0,.76]],[x,10.9,-7.8],dark,8);
  for(const s of [-1,1]){
    k.lathe([[0,-.55],[.45,-.5],[.62,-.2],[.62,.1],[.5,.42],[0,.52]],[s*4.35,6.7,-7.4],ochre,10,{squash:2.6});
    for(const z of [-8.7,-6.1])k.sweep([[s*3.6,5.4,z],[s*3.9,7.6,z],[s*4.4,8.0,z],[s*4.5,7.2,z]],.14,.14,steel);
    k.sweep([[s*3.6,2.6,-20.6],[s*3.3,8.3,-21.9],[0,8.6,-21.9]],.42,.42,mastM);
    pole(k,[s*3.4,7.4,-21.7],[s*3.5,2.7,-17.2],.12,mastM,5);
  }
  // Main mast above the bridge: tripod, yards, lamps. The scanner itself is its own kind so it can turn.
  k.lathe([[.30,0],[.22,5.2],[.12,8.4],[0,8.5]],[0,10.3,-1.2],white,8);
  for(const s of [-1,1])pole(k,[s*1.6,10.3,-2.8],[0,15.1,-1.3],.08,white,5);
  for(const [y,w] of [[13.4,2.2],[16.0,1.5]]){k.sweep([[-w,y,-1.2],[w,y,-1.2]],.11,.11,white);for(const s of [-1,1])k.box(.20,.20,.20,[s*w,y+.18,-1.2],lamp(.9),{bevel:.04});}
  k.box(1.3,.12,1.1,[0,12.3,-.55],steel,{bevel:.03,bottom:true});k.lathe([[.22,0],[.22,.42],[.12,.5]],[0,12.36,-.3],white,8);
  const radar=paint('#a8b2ba','radar');k.box(3.1,.34,.20,[0,13.05,-.3],radar,{bevel:.05,bottom:true});k.box(2.9,.22,.06,[0,13.05,-.18],paint('#1a2027','radar'),{bevel:.01});
  k.lathe([[.0,.0],[.62,.18],[.78,.62],[.62,1.05],[0,1.25]],[-2.4,10.35,-1.6],white,10);
  // Foremast, cargo crane, hatch and winches on the foredeck.
  k.lathe([[.24,0],[.17,5.6],[.08,8.6],[0,8.7]],[0,3.9,14.4],mastM,7);k.sweep([[-1.3,10.2,14.4],[1.3,10.2,14.4]],.09,.09,mastM);k.box(.22,.22,.22,[0,9.4,14.65],lamp(1),{bevel:.04});
  k.lathe([[.62,0],[.55,2.4],[.62,2.5],[.62,2.9],[0,3.0]],[1.9,2.7,6.4],mastM,8);k.box(1.1,1.0,1.2,[1.9,5.9,6.4],ochre,{bevel:.08,bottom:true});
  k.sweep([[1.9,6.1,6.8],[.9,8.4,12.6]],t=>.5-.24*t,t=>.5-.24*t,ochre);pole(k,[.9,8.4,12.6],[.9,5.0,12.6],.03,rope,3);
  k.box(4.2,.9,4.4,[-.9,3.1,9.9],shellDark,{bevel:.06});cap(k,4.2,4.4,[-.9,3.55,9.9],.26);k.box(1.6,.8,1.0,[0,4.3,16.6],dark,{bevel:.08});
  // Rigging, sheathed in ice.
  const line=(a,b,sag=.35,r=.045)=>k.sweep(Array.from({length:7},(_,i)=>{const t=i/6;return [lerp(a[0],b[0],t),lerp(a[1],b[1],t)-sag*4*t*(1-t),lerp(a[2],b[2],t)];}),r*2,r*2,rope,{sides:3,bottom:true,cap:false});
  line([0,18.6,-1.2],[0,12.5,14.4],.5);line([0,12.5,14.4],[0,6.6,23.6],.2);line([0,18.4,-1.2],[0,8.8,-21.9],.6);
  for(const s of [-1,1]){line([0,16,-1.2],[s*4.6,3.6,-4.4],.1);line([0,16,-1.2],[s*4.6,3.6,3.2],.1);line([0,10.6,14.4],[s*3.7,4.6,11.4],.05);line([0,10.6,14.4],[s*3.1,5.2,16.6],.05);line([s*1.5,16,-1.2],[s*1.2,10.2,14.4],.5,.032);}
  // Rails with iced stanchions, deck lamps under the tiers.
  for(const s of [-1,1]){
    for(const [y,w,z0,z1] of [[5.35,4.1,-14,-9.8],[7.95,3.75,-9.8,-3.4],[2.75,4.45,-22,-14.6]]){
      for(const h of [.55,1.05])k.sweep([[s*w,y+h,z0],[s*w,y+h,z1]],.06,.06,white,{cap:false});
      for(let i=0;i<=6;i++)pole(k,[s*w,y,lerp(z0,z1,i/6)],[s*w,y+1.05,lerp(z0,z1,i/6)],.032,white,3);
    }
    for(const z of [-12.6,-7.5,-2.4,2.0])k.box(.16,.14,.30,[s*4.12,5.14,z],lamp(1),{bevel:.03,bottom:true});
    k.box(.30,.22,.16,[s*2.4,10.28,2.42],lamp(1,'#ffd9a0'),{bevel:.03,bottom:true});
  }
  // Gangway down to the ice on the port side (-X).
  k.sweep([[-4.75,2.9,-13.0],[-9.4,.15,-13.6]],.85,.10,steel,{lift:-.05});
  for(const z of [-.45,.45]){pole(k,[-4.75,3.9,-13+z],[-9.4,1.15,-13.6+z],.03,steel,4);for(let i=0;i<=4;i++){const t=i/4,x=lerp(-4.75,-9.4,t),y=lerp(2.9,.15,t),c=lerp(-13,-13.6,t)+z;pole(k,[x,y,c],[x,y+1,c],.022,steel,3);}}
}

const recipes={hut,observatory,lab,carrier,drum,crate,chest,barrel,sled,mast,marker,stake,tent,lantern,pulka,ship};
const out={};
for(const [name,make] of Object.entries(recipes)){
  const k=new Kit();make(k);
  out[name]={pos:k.pos.map(v=>+v.toFixed(4)),nor:k.nor.map(v=>+v.toFixed(3)),col:k.col.map(v=>+v.toFixed(4)),mat:k.mat,uv:k.uv.map(v=>+v.toFixed(3))};
  console.log(name.padEnd(14),String(k.triangles).padStart(6),'triangles');
}
const dir=await mkdtemp(join(tmpdir(),'aurora-'));
try{
  await writeFile(join(dir,'props.json'),JSON.stringify(out));
  const bake=spawnSync('python',['art/env/aurora/bake.py',join(dir,'props.json'),...process.argv.slice(2)],{stdio:'inherit'});
  process.exitCode=bake.status??1;
}finally{await rm(dir,{recursive:true,force:true});}
