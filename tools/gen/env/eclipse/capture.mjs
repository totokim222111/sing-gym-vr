// Rebuild the scene's six-view lighting and selection images with the game's renderer.
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import sharp from 'sharp';
import {inspection,openGame,picture} from '../env1-browser.mjs';
import {bakeProbe} from '../mirror/probe.mjs';

const root='public/environments/eclipse/';
const out='.local/review/eclipse/';
await mkdir(out,{recursive:true});
await inspection(async page=>{
  if(!existsSync(root+'probe.png')){
    // The architecture, skyline and lagoon are independent of the avatar's probe.
    const empty=await sharp({create:{width:1,height:4,channels:4,background:'#202232'}}).png().toBuffer();
    await page.route('**/environments/eclipse/probe.png',r=>r.fulfill({contentType:'image/png',body:empty}));
  }
  await openGame(page,'env=eclipse&fx=high&mood=day');
  await page.evaluate(()=>vrgym.renderer.setAnimationLoop(null));
  const render=async(yaw=0,pitch=0,width=1440,height=900,fov=72)=>{
    const capture=await picture(page,{yaw,pitch,width,height,fov,time:14,mode:'landscape'});
    console.log(yaw,pitch,capture.calls,capture.triangles,capture.stats.textureBytes);
    return Buffer.from(capture.bytes,'base64');
  };
  for(const [id,yaw,pitch] of [['front',0,0],['left',60,0],['right',-60,0],['aft',180,0],['up',0,40]]){
    await writeFile(out+id+'.png',await render(yaw,pitch));
  }
  if(process.argv.includes('--preview'))return;
  const thumb=await render(0,5,1280,720,67);
  await sharp(thumb).resize(512,288).webp({quality:90}).toFile(root+'thumb.webp');
  const faces=[],small=[],size=1024;
  for(const [yaw,pitch] of [[0,0],[-90,0],[180,0],[90,0],[0,90],[0,-90]]){
    const img=sharp(await render(yaw,pitch,size,size,90)).removeAlpha();
    faces.push(await img.clone().raw().toBuffer());
    small.push(await img.resize(256,256).png().toBuffer());
  }
  await bakeProbe(small,root+'probe.png');
  await ambient(faces,size);
});

// Invert the weighted ambient chart in kit/background.ts, keeping the central
// board region and the longitudinal seam continuous on the panoramic lobby.
function inverse(inner,ramp,boost){
  function area(x){
    const t=Math.max(0,Math.min(1,(x-inner)/ramp));
    return Math.min(inner,x)+ramp*(t-t**3*(1-t*.5));
  }
  const norm=1+2*boost*area(.5);
  return target=>{
    let lo=0,hi=.5;
    for(let i=0;i<20;i++){
      const x=(lo+hi)/2;
      if((x+boost*area(x))/norm>Math.abs(target))hi=x;else lo=x;
    }
    return Math.sign(target)*(lo+hi)/2;
  };
}
async function ambient(faces,size){
  const az=inverse(1/6,1/24,8.3/12);
  const density=3600/384;
  const el=inverse(4/180,4/180,(density-1)/(1-density/15));
  for(const [width,height,suffix] of [[1024,512,''],[5504,384,'-hires']]){
    const result=Buffer.alloc(width*height*3);
    const angles=Array.from({length:width},(_,x)=>{
      const u=(x+.5)/width-.5;
      return (suffix?az(u):u)*Math.PI*2;
    });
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
        const a=3*(j*size+i),b=3*(y*width+x);
        const raw=faces[face];
        result[b]=raw[a];result[b+1]=raw[a+1];result[b+2]=raw[a+2];
      }
    }
    await sharp(result,{raw:{width,height,channels:3}}).blur(suffix?.82:1.2).webp({quality:82}).toFile(root+'ambient'+suffix+'.webp');
  }
}
