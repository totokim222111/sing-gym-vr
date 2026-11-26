import sharp from 'sharp';

const env6a=process.argv.includes('--env6a');
const out='tools/shots/'+(env6a?'env6a':'env4a'),before='tools/shots/'+(env6a?'env4a':'env3a');
const environments=[['dreamwood','몽환의 숲'],['threemoons','세 개의 달'],['aurora','오로라 빙원'],['abyss','심해 관측 돔']].slice(0,env6a?2:4);
const views=[['front-1','정면 · 덕 바'],['front-2','정면 · 칼날'],['left60','왼쪽 60°'],
  ['right60','오른쪽 60°'],['back','뒤'],['up30','위 30°'],['lobby','로비']];
const width=440,height=248,labelWidth=118,heading=54,gap=5;

function caption(text,w,h,size,secondary=false){
  return Buffer.from(`<svg width="${w}" height="${h}"><text x="10" y="${Math.round(h/2+size*.34)}"
    font-size="${size}" font-family="Malgun Gothic, sans-serif" fill="${secondary?'#9ca9b7':'#eef1f5'}">${text}</text></svg>`);
}

async function montage(compare){
  const tiles=[];
  for(const [row,[view,title]] of views.entries()){
    const y=heading+row*(height+gap);
    tiles.push({input:caption(title,labelWidth,height,17),left:0,top:y});
  }
  for(const [col,[id,title]] of environments.entries()){
    const start=labelWidth+col*((width+gap)*(compare?2:1)+(compare?gap:0));
    tiles.push({input:caption(title,width,compare?28:heading,20),left:start,top:0});
    const sources=compare?[[before,'수정 전'],[out,'수정 후']]:[[out,'']];
    for(const [i,[dir,label]] of sources.entries()){
      const x=start+i*(width+gap);
      if(compare)tiles.push({input:caption(label,width,24,15,true),left:x,top:27});
      for(const [row,[view]] of views.entries()){
        const input=await sharp(`${dir}/${id}-${view}.webp`).resize(width,height).png().toBuffer();
        tiles.push({input,left:x,top:heading+row*(height+gap)});
      }
    }
  }
  return sharp({create:{
    width:labelWidth+environments.length*((width+gap)*(compare?2:1)+(compare?gap:0))-gap*(compare?2:1),
    height:heading+views.length*(height+gap)-gap,channels:3,background:'#141c23',
  }}).composite(tiles).webp({quality:93}).toFile(`${out}/${compare?'compare':'sheet'}.webp`);
}

await montage(false);
await montage(true);
