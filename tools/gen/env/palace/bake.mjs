// Bake the pictures stage.ts captured: node tools/gen/env/palace/bake.mjs <folder with face0-5.png and card.png>
// Faces are 1024² at 90° in the order of mirror/probe.mjs. The charts match postcards.mjs.
import sharp from 'sharp';
import {bakeProbe} from '../mirror/probe.mjs';

const from=process.argv[2],root='public/environments/palace/',size=1024;
const faces=[],small=[];
for(let i=0;i<6;i++){
  const image=sharp(from+'/face'+i+'.png').removeAlpha();
  faces.push(await image.clone().raw().toBuffer());small.push(await image.resize(256,256).png().toBuffer());
}
await bakeProbe(small,root+'probe.png');
await sharp(from+'/card.png').resize(512,288).webp({quality:90}).toFile(root+'thumb.webp');

// The high chart spends its columns on the middle of the picture; this inverts that weighting.
function inverse(inner,ramp,boost){
  const area=x=>{const t=Math.max(0,Math.min(1,(x-inner)/ramp));return Math.min(inner,x)+ramp*(t-t**3*(1-t*.5));};
  const norm=1+2*boost*area(.5);
  return target=>{
    let lo=0,hi=.5;
    for(let i=0;i<20;i++){const x=(lo+hi)/2;if((x+boost*area(x))/norm>Math.abs(target))hi=x;else lo=x;}
    return Math.sign(target)*(lo+hi)/2;
  };
}
const density=8*180/704,az=inverse(1/6,1/24,8.3/12),el=inverse(5/180,8/180,(density-1)/(1-density*18/180));
for(const [width,height,suffix] of [[1024,512,''],[2880,704,'-hires']]){
  const result=Buffer.alloc(width*height*3);
  const angles=Array.from({length:width},(_,x)=>{const u=(x+.5)/width-.5;return (suffix?az(u):u)*Math.PI*2;});
  for(let y=0;y<height;y++){
    const v=.5-(y+.5)/height,p=(suffix?el(v):v)*Math.PI;
    for(let x=0;x<width;x++){
      const dx=Math.cos(p)*Math.sin(angles[x]),dy=Math.sin(p),dz=-Math.cos(p)*Math.cos(angles[x]);
      const m=Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz));
      let face,right,up;
      if(m===Math.abs(dz)){face=dz<0?0:2;right=dz<0?dx:-dx;up=dy;}
      else if(m===Math.abs(dx)){face=dx>0?1:3;right=dx>0?dz:-dz;up=dy;}
      else{face=dy>0?4:5;right=dx;up=dy>0?dz:-dz;}
      const i=Math.min(size-1,Math.floor((1+right/m)*size*.5)),j=Math.min(size-1,Math.floor((1-up/m)*size*.5));
      faces[face].copy(result,3*(y*width+x),3*(j*size+i),3*(j*size+i)+3);
    }
  }
  await sharp(result,{raw:{width,height,channels:3}}).blur(suffix?.82:1.2).webp({quality:82}).toFile(root+'ambient'+suffix+'.webp');
}
