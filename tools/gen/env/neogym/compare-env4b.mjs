import sharp from 'sharp';

const ids=['neogym','rooftop','ruins','blossom'];
const angles=['front-1','front-2','left60','right60','back','up30','lobby'];
const phase=['env3b','env4b'];
const w=640,h=360,header=35,space=10;
const width=4*w+3*space,rowHeight=h+header+space,height=angles.length*2*rowHeight-space;
const tiles=[];

for(const [i,id] of ids.entries()){
  for(const [row,view] of angles.entries()){
    const top=(Math.floor(i/2)*angles.length+row)*rowHeight;
    for(const [j,folder] of phase.entries()){
      const left=(2*(i%2)+j)*(w+space);
      const path='tools/shots/'+folder+'/'+id+'-'+view+'.webp';
      tiles.push({input:await sharp(path).resize(w,h).png().toBuffer(),left,top:top+header});
      const label=folder==='env3b'?'ENV-3B':'ENV-4B';
      const caption=Buffer.from(`<svg width="${w}" height="${header}"><text x="13" y="23" fill="#e1e6ef" font-size="16" font-family="Arial">${id} / ${view} / ${label}</text></svg>`);
      tiles.push({input:await sharp(caption).png().toBuffer(),left,top});
    }
  }
}
await sharp({create:{width,height,channels:3,background:'#131a23'}}).composite(tiles)
  .webp({quality:91}).toFile('tools/shots/env4b/compare.webp');
