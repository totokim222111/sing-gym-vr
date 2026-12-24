// Turn captured pictures of a venue into its reflection probe, lobby ambient and selection card.
// node tools/gen/env/bake-venue.mjs <id> <day folder> [night folder] [--lobby <folder>]
// Each folder holds face0-5.png (1024², 90°, in the order of mirror/probe.mjs) and card.png (16:9).
// The lobby folder holds day faces taken with the player's platform in place: the paving stops under it.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import sharp from 'sharp';
import {bakeProbe} from './mirror/probe.mjs';

const size=1024;

// The high chart spends its columns on the middle of the picture (kit/background.ts); this inverts that weighting.
function inverse(inner,ramp,boost){
  const area=x=>{const t=Math.max(0,Math.min(1,(x-inner)/ramp));return Math.min(inner,x)+ramp*(t-t**3*(1-t*.5));};
  const norm=1+2*boost*area(.5);
  return target=>{
    let lo=0,hi=.5;
    for(let i=0;i<20;i++){const x=(lo+hi)/2;if((x+boost*area(x))/norm>Math.abs(target))hi=x;else lo=x;}
    return Math.sign(target)*(lo+hi)/2;
  };
}
/** Face and byte offset of the pixel that a direction meets, in square RGB faces. */
function pixel(dx,dy,dz,size){
  const m=Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz));
  let face,right,up;
  if(m===Math.abs(dz)){face=dz<0?0:2;right=dz<0?dx:-dx;up=dy;}
  else if(m===Math.abs(dx)){face=dx>0?1:3;right=dx>0?dz:-dz;up=dy;}
  else{face=dy>0?4:5;right=dx;up=dy>0?dz:-dz;}
  const i=Math.min(size-1,Math.floor((1+right/m)*size*.5)),j=Math.min(size-1,Math.floor((1-up/m)*size*.5));
  return [face,3*(j*size+i)];
}
const light=Float32Array.from({length:256},(_,i)=>(s=>s<=.04045?s/12.92:((s+.055)/1.055)**2.4)(i/255));
const shade=l=>Math.round(255*(l<=.0031308?l*12.92:1.055*l**(1/2.4)-.055));
async function ambient(faces,root){
  const density=8*180/704,az=inverse(1/6,1/24,8.3/12),el=inverse(5/180,8/180,(density-1)/(1-density*18/180));
  // Below the horizon one pixel spans several of the capture: average them, or thin joints break into dots.
  const across=4,down=6;
  for(const [width,height,suffix] of [[1024,512,''],[2880,704,'-hires']]){
    const result=Buffer.alloc(width*height*3),row=new Float32Array(width*3);
    const turns=Array.from({length:width*across},(_,x)=>{const u=(x+.5)/(width*across)-.5,a=(suffix?az(u):u)*Math.PI*2;return [Math.sin(a),-Math.cos(a)];});
    for(let y=0;y<height;y++){
      row.fill(0);
      for(let j=0;j<down;j++){
        const v=.5-(y+(j+.5)/down)/height,p=(suffix?el(v):v)*Math.PI,flat=Math.cos(p),dy=Math.sin(p);
        for(let x=0;x<turns.length;x++){
          const [face,at]=pixel(flat*turns[x][0],dy,flat*turns[x][1],size),to=3*Math.floor(x/across);
          for(let k=0;k<3;k++)row[to+k]+=light[faces[face][at+k]];
        }
      }
      for(let x=0;x<row.length;x++)result[y*width*3+x]=shade(row[x]/(across*down));
    }
    await sharp(result,{raw:{width,height,channels:3}}).blur(suffix?.82:1.2).webp({quality:82}).toFile(root+'ambient'+suffix+'.webp');
  }
}

/** Soft picture behind the menu glass. The projections are those of src/ui/glass.ts. */
const panes={
  lake:{radius:300,height:230,center:55},isles:{radius:340,height:330,center:65},coast:null,
};
async function glass(id,faces){
  const width=256,height=80,small=64,result=Buffer.alloc(width*height*3),cylinder=panes[id];
  const soft=await Promise.all(faces.map(face=>sharp(face).removeAlpha().resize(small,small).raw().toBuffer()));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)/width-.5,v=1-(y+.5)/height,a=(cylinder?-u:u)*Math.PI*2;
    const rise=cylinder?((v-.5)*cylinder.height+cylinder.center-1.6)/cylinder.radius:Math.tan((v-.115)/.885*.95);
    const [face,at]=pixel(Math.sin(a),rise,-Math.cos(a),small);
    soft[face].copy(result,3*(y*width+x),at,at+3);
  }
  await sharp(result,{raw:{width,height,channels:3}}).blur(4.5).webp({quality:82}).toFile('public/ui/glass/'+id+'.webp');
}

/** `faces` are six encoded pictures; the lobby ambient and the glass always come from the day. */
export async function bakeVenue(id,{faces,card,mood='day'}){
  const root='public/environments/'+id+'/',night=mood==='night'?'-night':'';
  // Venues with a zenith cap read the probe that includes it.
  const caps=JSON.parse(await readFile('src/environments/zenithProbes.json','utf8'));
  const small=await Promise.all(faces.map(face=>sharp(face).removeAlpha().resize(256,256).png().toBuffer()));
  await bakeProbe(small,root+'probe'+(caps[id]?.includes(mood)?'-zenith':'')+night+'.png');
  await sharp(card).resize(512,288).webp({quality:90}).toFile(root+'thumb'+night+'.webp');
  if(night)return;
  await bakeLobby(id,faces);
  if(id in panes)await glass(id,faces);
}

/** The picture around the lobby, always from the day. */
export async function bakeLobby(id,faces){
  await ambient(await Promise.all(faces.map(face=>sharp(face).removeAlpha().raw().toBuffer())),'public/environments/'+id+'/');
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const {positionals:[id,...folders],values:{lobby}}=parseArgs({allowPositionals:true,options:{lobby:{type:'string'}}});
  const read=from=>Promise.all(Array.from({length:6},(_,k)=>readFile(from+'/face'+k+'.png')));
  await Promise.all(folders.map(async(from,i)=>bakeVenue(id,{
    faces:await read(from),card:await readFile(from+'/card.png'),mood:i?'night':'day'})));
  if(lobby)await bakeLobby(id,await read(lobby));
}
