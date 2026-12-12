// Offline, seeded spherical sky and an independent, nearer waterfront strip.
// Run with node tools/gen/env/eclipse/sky.mjs from the project root.
import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';

const dir='public/environments/eclipse/';
await mkdir(dir,{recursive:true});
const W=8192,H=1920,Y=576,PI=Math.PI,TAU=PI*2;
let seed=911071;
const roll=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const byte=n=>Math.round(Math.min(255,Math.max(0,n)));
const sat=n=>Math.max(0,Math.min(1,n));
const ease=n=>n*n*(3-2*n);
const smooth=(a,b,x)=>ease(sat((x-a)/(b-a)));
const mix=(a,b,t)=>a+(b-a)*t;
const lattice=Float32Array.from({length:65536},()=>2*roll()-1);
function field(x,y){
  const ix=Math.floor(x),iy=Math.floor(y),i=(iy*317+ix)&65535;
  const sx=ease(x-ix),sy=ease(y-iy);
  return mix(mix(lattice[i],lattice[(i+1)&65535],sx),
    mix(lattice[(i+317)&65535],lattice[(i+318)&65535],sx),sy);
}
function fbm(x,y,n=6){
  let gain=.59,sum=0;
  for(let i=0;i<n;i++){
    sum+=gain*field(x,y);
    const a=x*1.74+y*1.087+27.51;
    y=y*1.74-x*1.087-6.84;x=a;gain*=.555;
  }
  return sum;
}
const expo=(x,width)=>Math.exp(-x*x/(width*width));
const sky=Buffer.alloc(W*H*3);
const sun=.414,solarRadius=.138;
const cos=Math.cos(sun),sin=Math.sin(sun);
for(let y=0;y<H;y++){
  const el=(1-(y+.5)/H)*1.46-.17,ce=Math.cos(el),se=Math.sin(el);
  const shade=smooth(-.06,.68,el),low=expo(el-.012,.16);
  for(let x=0;x<W;x++){
    const az=((x+.5)/W-.5)*TAU;
    const px=ce*Math.sin(az),pz=ce*Math.cos(az);
    const u=px*4.35+pz*2.46,v=se*8.75+pz*.83;
    // Broad tilted dust lanes cut through a spiral of smaller wisps.
    const a=fbm(u*.72+.03,v*.7);
    const b=fbm(u*1.63+9.-a,v*.96+a);
    const turbulence=fbm(u*4+b*1.4,v*4+a*2,7);
    const height=el-.475+.35*px-.095*Math.cos(az*2.0+1.3)+.225*a+.050*b;
    const band=expo(height,.235);
    const dusty=smooth(-.48,.47,b+.3*a+.41*turbulence);
    const rift=smooth(.045,.38,Math.abs(.88*b-.48*a+.20*turbulence));
    const ribbon=band*(.23+.77*dusty)*(.64+.61*rift)*smooth(-.04,.23,el);
    const dustLight=1.16*ribbon*(.63+.67*Math.abs(turbulence)+.35*a);
    const core=ribbon*expo(height-.034,.074)*smooth(-.31,.52,turbulence+.09);
    const blue=smooth(-.67,.42,px+.17*a-.24*b-.33*pz);
    const sea=low*(.8+.2*Math.cos(az*4.8)+.18*a+.17*b);
    const halo=expo(el-.118,.185)*expo(Math.sin(az*.5),.56);
    const cloud=expo(el-.135+.07*a,.074)*Math.pow(sat(.52+b+.3*turbulence),2);
    let r=mix(32,8,shade)+sea*38+halo*39+dustLight*mix(89,12,blue)+core*86-15*cloud;
    let g=mix(45,13,shade)+sea*18+halo*8+dustLight*mix(27,82,blue)+core*65-12*cloud;
    let h=mix(94,44,shade)+sea*20+halo*14+dustLight*mix(111,121,blue)+core*50-17*cloud;
    // Long, fine rays and closed loops in the corona. The eclipse rim remains analytic in GLSL.
    const dy=se*cos-pz*sin;
    const sep=Math.sqrt(Math.max(0,2-2*(se*sin+pz*cos)));
    const angle=Math.atan2(dy,px);
    const radius=Math.max(0,sep-solarRadius);
    if(radius<.84){
      const lobe=Math.cos(3*angle+.26)+Math.sin(6*angle-1.51)*.31;
      const k=angle+.3*radius+.032*Math.sin(12*radius+angle*3);
      const rays=fbm(28*Math.cos(k)+radius,28*Math.sin(k)-radius);
      const wisps=fbm(px*22-1+turbulence,dy*24+turbulence);
      const plume=.54+.45*lobe+.43*rays+.18*wisps;
      const light=Math.exp(-radius/.205)*(.78+.57*plume);
      const wind=smooth(0,.035,radius)*Math.exp(-radius/.122)*(.9+.66*plume)*(1+.52*rays);
      const flares=Math.exp(-radius/.027)*(1+.48*wisps+.37*Math.sin(9*angle)+.25*rays);
      r+=61*light+66*wind+101*flares;
      g+=25*light+28*wind+59*flares;
      h+=45*light+25*wind+12*flares;
    }
    const i=3*(y*W+x),grain=(roll()-.5)*1.7,fade=smooth(.97,1.27,el);
    sky[i]=byte(mix(r+grain,8,fade));sky[i+1]=byte(mix(g+grain,13,fade));sky[i+2]=byte(mix(h+grain,39,fade));
  }
}
function star(x,y,r,power,crackle){
  const n=Math.ceil(r*(crackle?11:3));
  const hue=roll(),rgb=[.77+hue*.23,.83+hue*.1,1.08-.27*hue];
  for(let j=-n;j<=n;j++)for(let i=-n;i<=n;i++){
    const xx=Math.floor(x)+i,yy=Math.floor(y)+j;
    if(yy<0||yy>=H)continue;
    const dx=(x-xx)/r,dy=(y-yy)/r,d=dx*dx+dy*dy;
    let light=power*(Math.exp(-d*1.29)+.11*Math.exp(-d*.17));
    if(crackle)light+=power*.41*(expo(dx,.32)*expo(dy,3.3)+expo(dy,.27)*expo(dx,4.8)+.1*Math.exp(-d*.022));
    const k=3*(yy*W+(xx+W)%W);
    for(let c=0;c<3;c++)sky[k+c]=byte(sky[k+c]+light*rgb[c]);
  }
}
for(let i=0;i<44420;i++){
  const x=roll()*W,y=(.11+.76*roll())*H;
  const size=roll()**18,level=roll();
  star(x,y,.41+.83*size,26+level*65+size*107,level>.984&&size>.22);
}
async function exportLayer(data,height,channels,name,quality){
  const img=sharp(data,{raw:{width:W,height,channels}});
  await img.clone().webp({quality,effort:5,smartSubsample:true}).toFile(dir+name+'-hires.webp');
  await img.clone().resize(W/2,height/2).webp({quality:quality+1,effort:5,smartSubsample:true}).toFile(dir+name+'.webp');
}
await exportLayer(sky,H,3,'firmament',94);

const city=Buffer.alloc(W*Y*4);
function rect(x,y,w,h,r,g,b,a=255){
  for(let j=Math.max(0,Math.floor(y));j<Math.min(Y,Math.floor(y+h));j++)for(let i=Math.floor(x);i<Math.floor(x+w);i++){
    const p=(j*W+(i+W)%W)*4;
    city[p]=byte(r);city[p+1]=byte(g);city[p+2]=byte(b);city[p+3]=a;
  }
}
// Atmospheric perspective, multiple rooflines, lit elevator shafts, mechanical penthouses and piers.
const quay=Y-44;
for(let row=0;row<4;row++){
  const d=1-row/3;
  for(let x=0;x<W;){
    const a=(x/W-.5)*TAU;
    const width=7+Math.floor(roll()*35+(3-row)*2);
    const cluster=.30+.47*expo(Math.abs(a)-.74,.28)+.50*expo(a+1.91,.23)+.48*expo(a-2.6,.42);
    const silhouette=(.85+.43*Math.sin(a*8+4.1)+.14*Math.cos(23*a));
    const height=12+(10+roll()**2.3*347)*(.27+.94*d)*cluster*silhouette;
    const top=quay-Math.floor(height)+row*4;
    const floor=3+Math.floor(3*roll()),spacing=2+Math.floor(4*roll());
    const k=roll(),tone=roll();
    const r=11+d*49+k*13,g=17+d*36+k*13,b=38+d*65+k*23;
    const lamp=tone<.64?[101,171,224]:tone<.88?[249,192,142]:[207,139,222];
    rect(x,top,width,Y-top,r,g,b);
    rect(x+width*.73,top,width*.24,Y-top,r*.74,g*.73,b*.81);
    if(roll()<.63)rect(x+3,top-floor*2,width*.61,floor*2,r,g,b);
    if(roll()<.27&&height>57){
      const spike=7+roll()*42;
      rect(x+width*.45,top-spike,1.5,spike,r,g,b);
      rect(x+width*.45,top-spike,2,2,240,108,132);
    }
    if(tone>.81&&width>14)rect(x+2,top+3,width-4,2,...lamp);
    if(tone<.18)rect(x+width*.66,top+1,1,height,...lamp);
    for(let j=top+5;j<quay-4;j+=floor){
      const lit=roll();
      for(let i=x+2;i<x+width-1;i+=spacing){
        if(roll()>.17+.59*lit)continue;
        const l=(.20+.70*roll())*(1-d*.32);
        rect(i,j,Math.max(1,spacing-1),floor-2,r+lamp[0]*l,g+lamp[1]*l,b+lamp[2]*l);
      }
    }
    x+=width+Math.floor(roll()*5-1);
  }
}
rect(0,quay+2,W,Y-quay-2,20,23,51);
for(let x=0;x<W;x+=3+Math.floor(roll()*13)){
  const l=roll();rect(x,quay-1,4+roll()*10,3,115+131*l,120+101*l,202);
}
await exportLayer(city,Y,4,'shoreline',95);
