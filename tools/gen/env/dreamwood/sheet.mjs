import sharp from 'sharp';

const out='tools/shots/env3a';
const columns=[['dreamwood','몽환의 숲'],['threemoons','세 개의 달'],['aurora','오로라 빙원'],['abyss','심해 관측 돔']];
const rows=[['front-1','정면 · 덕 바'],['front-2','정면 · 칼날'],['left60','왼쪽 60°'],['right60','오른쪽 60°'],['back','뒤'],['up30','위 30°'],['lobby','로비']];
const width=480,height=270,gap=4,margin=110,top=46,tiles=[];
function label(text,w,h,size){
  return Buffer.from(`<svg width="${w}" height="${h}"><text x="10" y="${Math.round(h/2+size*.34)}" font-size="${size}" font-family="Malgun Gothic, sans-serif" fill="#ebedef">${text}</text></svg>`);
}
for(const [col,[id,title]] of columns.entries()){
  const x=margin+col*(width+gap);
  tiles.push({input:label(title,width,top,20),left:x,top:0});
  for(const [row,[view,caption]] of rows.entries()){
    const y=top+row*(height+gap);
    if(col===0)tiles.push({input:label(caption,margin,height,15),left:0,top:y});
    tiles.push({input:await sharp(out+'/'+id+'-'+view+'.webp').resize(width,height).png().toBuffer(),left:x,top:y});
  }
}
await sharp({create:{width:margin+columns.length*(width+gap)-gap,height:top+rows.length*(height+gap)-gap,channels:3,background:'#141c23'}})
  .composite(tiles).webp({quality:93}).toFile(out+'/sheet.webp');
