// Write mirror.webp, the picture that the river and the ice reflect:
// node tools/gen/env/aurora/mirror.mjs <folder with face0-5.png>   (1024², 90°, in the order of mirror/probe.mjs)
// The faces show the old reflection, so capture and bake twice after a big change.
import sharp from 'sharp';

const from=process.argv[2],size=1024;
const faces=await Promise.all(Array.from({length:6},(_,i)=>sharp(from+'/face'+i+'.png').removeAlpha().raw().toBuffer()));
// Everything above the horizon, linear in azimuth and elevation.
const w=2048,h=512,out=Buffer.alloc(w*h*3);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=(1-(y+.5)/h)*Math.PI/2,a=((x+.5)/w-.5)*Math.PI*2;
  const dx=Math.cos(p)*Math.sin(a),dy=Math.sin(p),dz=-Math.cos(p)*Math.cos(a),m=Math.max(Math.abs(dx),dy,Math.abs(dz));
  const [face,right,up]=m===Math.abs(dz)?[dz<0?0:2,dz<0?dx:-dx,dy]:m===Math.abs(dx)?[dx>0?1:3,dx>0?dz:-dz,dy]:[4,dx,dz];
  const i=Math.min(size-1,Math.floor((1+right/m)*size*.5)),j=Math.min(size-1,Math.floor((1-up/m)*size*.5)),at=3*(j*size+i);
  faces[face].copy(out,3*(y*w+x),at,at+3);
}
await sharp(await sharp(out,{raw:{width:w,height:h,channels:3}}).png().toBuffer()).resize(1024,256).webp({quality:88}).toFile('public/environments/aurora/mirror.webp');
