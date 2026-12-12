// Pack registered animation cels from the owner's manga sheets. No generated
// facial features: the sampler only reads the approved illustration pixels.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { cast, release } from './landmarks.mjs';

const folder = process.argv[2];
if (!folder) throw Error('Pass a checkout of ai-character-sheets (' + release + ')');
const readJSON = async file => JSON.parse(await readFile(file, 'utf8'));
const profiles = await readJSON('src/coach/rig/profiles.json');
const cheer = await readJSON('src/coach/rig/cheer.json');
const atlasSize=2048, cellWidth=656, cellHeight=645;
const clamp=x=>Math.min(1,Math.max(0,x));
const fade=x=>{const k=clamp(x);return k*k*(3-2*k);};
const round=x=>Math.round(x*1000)/1000;
const radians=([x,y,u,v])=>Math.atan2(v-y,u-x);
const gaussian=(x,y)=>Math.exp(-x*x-y*y);
const separation=([x,y,u,v])=>Math.hypot(u-x,v-y);
// Resize the lip itself while keeping the source chin and nose outside the
// patch. A linear scale of the whole crop would pull both outlines inward.
function localScale(d,size,span,limit){
  if(size===1)return d;
  const t=Math.abs(d);
  if(t<=span*size)return d/size;
  return Math.sign(d)*(span+(limit-span)*clamp((t-span*size)/(limit-span*size)));
}
// Shift pivot and crop together so the finger stays beside the new face.
function arms(id,frames){
  const special={claude:[51,140],gemhwang:[-17,8],deepseek:[37,119],grok:[-37,0]};
  return frames.map(({rect:[x,y,w,h],elbow:[ex,ey]},i)=>{
    const [dx,dy]=[[-31,0],[-87,6],[-136,12],[-74,0]][i]??special[id];
    return {rect:[x+dx,y+dy,w,h],elbow:[ex+dx,ey+dy]};
  });
}

// Source matte under the twin tails. Trace the four open spaces by their
// outlines, leaving the line along the cheek and the blouse opaque.
const gaps=[
  [[190,391],[205,406],[213,426],[233,477],[257,502],[212,490],[195,493],[181,473],[174,446]],
  [[252,425],[272,430],[281,432],[296,446],[313,454],[333,460],[335,468],[327,471],[309,496],[296,502],[273,502],[263,483]],
  [[430,434],[443,420],[456,405],[450,431],[441,455],[434,468],[426,462]],
  [[502,379],[514,411],[521,449],[514,498],[485,518],[449,511],[445,493],[466,464],[484,429]],
];
function outsideHair(x,y){
  for(const outline of gaps){
    let inside=false,prev=outline.at(-1);
    for(const next of outline){
      if((prev[1]>y)!==(next[1]>y) && x<prev[0]+(y-prev[1])*(next[0]-prev[0])/(next[1]-prev[1]))inside=!inside;
      prev=next;
    }
    if(inside)return 1;
  }
  return 0;
}

// A registered cutout is specified in the coordinate system of the neutral
// bust. The reference eye line defines the tangent, even for a turned head.
function rig(id,spec,sheet,training,gym){
  const {marks,top,iris,pivot,hair}=spec, ref=marks[0];
  const tilt=radians(ref), cs=Math.cos(tilt), sn=Math.sin(tilt);
  const pixels=Buffer.alloc(atlasSize*atlasSize*4);
  const layers=[], atlas='portrait.webp';
  const scale=1448/618;
  const x0=543-328*scale, y0=-top*scale;
  const point=(x,y)=>[round(x0+x*scale),round(y0+y*scale)];
  const layer=(name,rect,tile,frames,stride,grid)=>{
    const [cols,rows]=grid, depth=[];
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const x=(rect[0]+rect[2]*i/cols-x0)/scale;
      const y=(rect[1]+rect[3]*j/rows-y0)/scale;
      const dx=x-(ref[0]+ref[2])/2,dy=y-(ref[1]+ref[3])/2;
      const u=cs*dx+sn*dy,v=cs*dy-sn*dx;
      const crown=gaussian(u/216,(v+70)/202);
      const cheek=gaussian(u/148,(v-12)/121);
      const nose=gaussian(u/47,(v-32)/40);
      depth.push(Math.round(255*clamp(.16+.43*crown+.25*cheek+.18*nose)));
    }
    layers.push({name,rect:rect.map(round),tile,frames,stride,grid,depth});
  };
  const rect=(x,y,w,h)=>[...point(x,y),w*scale,h*scale];
  // Copy the original RGBA samples. Feather only the perimeter of a patch;
  // alpha never erases the neutral surface beneath the mouth or eyelids.
  function sample(dest,src,width,x,y,opacity=1){
    const ix=Math.floor(x),iy=Math.floor(y),f=x-ix,g=y-iy;
    const a=(ix+iy*width)*4,c=a+width*4;
    for(let k=0;k<4;k++){
      const n=(1-g)*((1-f)*src[a+k]+f*src[a+k+4])+g*((1-f)*src[c+k]+f*src[c+k+4]);
      pixels[dest+k]=Math.round(k===3?n*opacity:n);
    }
  }
  function raster([left,y,w,h],fn){
    for(let j=0;j<h;j++)for(let i=0;i<w;i++)fn(((j+y)*atlasSize+i+left)*4,i,j);
  }
  const source=(dest,n,x,y,opacity)=>sample(dest,sheet,cellWidth*4,n%4*cellWidth+x,Math.floor(n/4)*cellHeight+y,opacity);
  const original=name=>training.layers.find(l=>l.name===name);
  function gymDetail(dest,x,y){
    // Reuse the gym star pin and blank inner shirt on the jacket.
    const [hx,hy]=original('fringe').tile;
    const u=x-435,v=y-184;
    // A three-point registration keeps the round corners of the pin intact.
    const b=(38*v-82*u)/(38*58+82*40),c=(40*v+58*u)/(38*58+82*40);
    const sx=Math.round(522-55*b+34*c),sy=Math.round(154+75*b+126*c);
    if(b>-.1&&c>-.1&&b+c<1.1&&gym[((hy+sy)*atlasSize+hx+sx)*4]<135){
      sample(dest,gym,atlasSize,hx+sx,hy+sy);
      return;
    }
    if(b>.10&&c>.10&&b+c<.88){
      sample(dest,gym,atlasSize,hx+sx,hy+sy);
      return;
    }
    const [tx,ty]=original('body').tile;
    if(y>=518){
      const dy=y-518, shoulder=fade((dy-17)/29);
      const left=320-.15*dy-shoulder*(33+.27*dy),right=417+.10*dy+shoulder*(38-.35*dy);
      const edge=fade(Math.min(x-left,right-x)/12)*fade((dy+1)/7);
      if(edge>0){
        const col=383+((x-left)/(right-left)-.5)*(126+shoulder*101);
        sample(dest,gym,atlasSize,tx+col,ty+22+dy*1.55);
        for(let k=0;k<3;k++)pixels[dest+k]=Math.round(pixels[dest+k]*edge+(1-edge)*sheet[(y*2624+x)*4+k]);
        return;
      }
    }
    source(dest,0,x,y,1);
  }
  const base=[8,8,656,645];
  layer('face',rect(0,0,656,645),base,1,656,[40,40]);
  raster(base,(dest,x,y)=>{
    if(id==='chatjip')gymDetail(dest,x,y);else source(dest,0,x,y,1);
    if(id==='gemhwang'&&y>375&&x>140&&x<548){
      const a=pixels[dest+3];
      pixels[dest+3]=Math.round(a*fade((a-239)/16));
      const gap=outsideHair(x-.33,y-.33)+outsideHair(x+.33,y-.33)
        +outsideHair(x-.33,y+.33)+outsideHair(x+.33,y+.33);
      pixels[dest+3]=Math.round(pixels[dest+3]*(1-gap*.25));
    }
    // Stop at the edge of the illustrated bust, before the next cell.
    pixels[dest+3]=Math.round(pixels[dest+3]*fade((642-y)/13)*fade((Math.min(x,655-x)-38)/19));
  });

  // The left and right patches share one reference plane but select their
  // frames independently. Include the brow, lash corners and spectacle rims.
  const eyeOrder=[spec.closed,7,0,2,6,1,4,8,spec.accent,9];
  for(const side of [0,1]){
    const k=side*2,cx=ref[k],cy=ref[k+1],w=180,h=176;
    const tile=[8,672+side*202,w,h],stride=200;
    layer(side?'eyeR':'eyeL',rect(cx-90,cy-106,w,h),tile,eyeOrder.length,stride,[10,10]);
    for(const [frame,n] of eyeOrder.entries()){
      const src=marks[n],angle=radians(src)-tilt;
      const ratio=Math.max(.95,Math.min(1.05,separation(src)/separation(ref)));
      const c=ratio*Math.cos(angle),s=ratio*Math.sin(angle);
      raster([tile[0]+frame*stride,tile[1],w,h],(dest,x,y)=>{
        const dx=x-90,dy=y-106,u=dx*cs+dy*sn,v=dy*cs-dx*sn;
        const inside=(side===0?u:-u),half=separation(ref)/2;
        const edge=Math.min(x,w-1-x,y,h-1-y);
        const weight=fade((edge-1)/12)*fade((half-inside)/13)*
          fade((1-Math.hypot(u/81,(v+18)/78))/.24)*fade((56-v)/20);
        if(weight>0)source(dest,n,src[k]+c*dx-s*dy,src[k+1]+s*dx+c*dy,weight);
      });
    }
  }

  // Preserve the exact original resting lip. Speech and expression cels each
  // have a local anchor, independent of the chin in their source drawing.
  const [mx,my]=ref.slice(4);
  const mouth=[8,1096,132,104],pitch=152;
  layer('mouth',rect(mx-66,my-52,132,104),mouth,spec.lips.length,pitch,[8,6]);
  for(const [i,[n,size=1]] of spec.lips.entries()){
    const src=marks[n],angle=radians(src)-tilt;
    const c=Math.cos(angle),s=Math.sin(angle);
    raster([mouth[0]+i*pitch,mouth[1],132,104],(dest,x,y)=>{
      const dx=x-66,dy=y-52,u=dx*cs+dy*sn,v=dy*cs-dx*sn;
      const radius=Math.hypot(u/51,v/35);
      const weight=fade((1-radius)/.25);
      if(weight>0){
        const rx=localScale(dx,size,25,48),ry=localScale(dy,size,22,32);
        const sx=src[4]+rx*c-ry*s,sy=src[5]+rx*s+ry*c;
        source(dest,n,sx,sy,weight);
      }
    });
  }
  const tint=[8,1216,310,160];
  const [bx,by,bw,bh]=original('blush').tile;
  const blushX=(ref[0]+ref[2])/2-32*sn,blushY=(ref[1]+ref[3])/2+32*cs;
  layer('blush',rect(blushX-155,blushY-80,310,160),tint,1,310,[10,6]);
  raster(tint,(dest,x,y)=>{
    const u=.5+((x-155)*cs+(y-80)*sn)/199,v=.5+((y-80)*cs-(x-155)*sn)/48;
    if(u>0&&u<1&&v>0&&v<1)sample(dest,gym,atlasSize,bx+u*(bw-1),by+v*(bh-1));
  });
  for(const name of ['hand','spark']){
    const old=original(name),[sx,sy,w,h]=old.tile;
    const tile=name==='hand'?old.tile:[400,1230,w,h];
    const width=(old.frames-1)*old.stride+w;
    for(let i=-2;i<h+2;i++){
      const a=((sy+i)*atlasSize+sx-2)*4;
      gym.copy(pixels,((tile[1]+i)*atlasSize+tile[0]-2)*4,a,a+(width+4)*4);
    }
    layers.push({...old,tile});
  }
  const definition={
    version:1,canvas:[1086,1448],atlas,size:[atlasSize,atlasSize],
    continuous:true,bustFade:[Math.round(point(0,553)[1]),Math.round(point(0,640)[1])],
    faceRig:{pivot:point(...pivot),iris:[round(iris[0]/180),round(iris[1]/176),round(tilt)],hair},
    layers,armFrames:arms(id,training.armFrames),
    animation:{...profiles[id],clips:{cheer,...profiles[id].clips}},
  };
  return {pixels,definition};
}

async function build(id,spec){
  const file=join(folder,'characters',id,'game',spec.file+'-moods.webp');
  const input=await readFile(file);
  if(createHash('sha256').update(input).digest('hex')!==spec.sha)throw Error('Expected v2 sheet at '+file);
  const base=join('public/assets/coach',id),out=join(base,'rig-v2');
  const training=await readJSON(join(base,'rig/rig.json'));
  const [sheet,gym]=await Promise.all([input,join(base,'rig',training.atlas)].map(
    image=>sharp(image).ensureAlpha().raw().toBuffer()));
  const {pixels,definition}=rig(id,spec,sheet,training,gym);
  await mkdir(out,{recursive:true});
  const data=await sharp(pixels,{raw:{width:atlasSize,height:atlasSize,channels:4}})
    .webp({lossless:true,effort:5}).toBuffer();
  await writeFile(join(out,definition.atlas),data);
  await writeFile(join(out,'rig.json'),JSON.stringify(definition)+'\n');
  console.log(id,data.length,'bytes');
}
await Promise.all(Object.entries(cast).map(([id,spec])=>build(id,spec)));
