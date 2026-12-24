// The hall as the lake shows it: node tools/gen/env/geode/lake.mjs --plain, then
// node tools/gen/env/geode/lake.mjs <folder with face0-4.png>
// Quartz reads this map too, so --plain first puts the bare plates back: otherwise every bake
// would feed on the last one and its colours would run away.
// Take the faces from the eye's mirror image under the water with the --mirror model in place (see the README).
// Azimuth runs across, elevation runs up as a square root: the shoreline needs most of the rows.
import sharp from 'sharp';

const W=2048,H=512,DOWN=3,ACROSS=2,DIR='public/environments/geode/',folder=process.argv[2];
if(folder==='--plain'){
  const {data,info}=await sharp(DIR+'panorama.webp').removeAlpha().raw().toBuffer({resolveWithObject:true}),out=Buffer.alloc(W*H*3);
  // The plate covers -4 to 56 degrees; its top row stands in for the vault.
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const y=Math.min(info.height-1,Math.max(0,Math.floor((56-(1-(j+.5)/H)**2*90)/60*info.height))),o=(y*info.width+Math.floor((i+.5)/W*info.width))*3;
    data.copy(out,(j*W+i)*3,o,o+3);
  }
  await sharp(out,{raw:{width:W,height:H,channels:3}}).webp({quality:88}).toFile(DIR+'lake.webp');process.exit();
}
const faces=await Promise.all(Array.from({length:5},(_,i)=>sharp(folder+'/face'+i+'.png').removeAlpha().raw().toBuffer({resolveWithObject:true})));
const size=faces[0].info.width,light=Float32Array.from({length:256},(_,i)=>(s=>s<=.04045?s/12.92:((s+.055)/1.055)**2.4)(i/255));
const shade=l=>Math.round(255*(l<=.0031308?l*12.92:1.055*l**(1/2.4)-.055)),out=Buffer.alloc(W*H*3);
// face0-3 look ahead, right, back, left; face4 looks up.
const pick=(x,y,z)=>{
  const m=Math.max(Math.abs(x),y,Math.abs(z));let face,right,up;
  if(m===y){face=4;right=x;up=z;}else if(m===Math.abs(z)){face=z<0?0:2;right=z<0?x:-x;up=y;}else{face=x>0?1:3;right=x>0?z:-z;up=y;}
  const i=Math.min(size-1,Math.floor((1+right/m)*size*.5)),j=Math.min(size-1,Math.floor((1-up/m)*size*.5));return [faces[face].data,3*(j*size+i)];
};
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const sum=[0,0,0];
  for(let v=0;v<DOWN;v++)for(let u=0;u<ACROSS;u++){
    const e=(1-(j+(v+.5)/DOWN)/H)**2*Math.PI/2,a=((i+(u+.5)/ACROSS)/W-.5)*2*Math.PI,c=Math.cos(e),[data,o]=pick(c*Math.sin(a),Math.sin(e),-c*Math.cos(a));
    for(let k=0;k<3;k++)sum[k]+=light[data[o+k]];
  }
  for(let k=0;k<3;k++)out[(j*W+i)*3+k]=shade(sum[k]/DOWN/ACROSS);
}
await sharp(out,{raw:{width:W,height:H,channels:3}}).webp({quality:88,smartSubsample:true,effort:5}).toFile(DIR+'lake.webp');
