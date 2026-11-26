import { readdir } from 'node:fs/promises';
import sharp from 'sharp';

const before='tools/shots/lobby1',after='tools/shots/lobby2';
const files=(await readdir(after)).filter(name=>/^\d\d-.+\.webp$/.test(name)).sort();
if(files.length!==19)throw Error('Expected 19 numbered captures, got '+files.length);
const names=[
  '곡 선택','가리킴','장소 목록','낮밤 고정','낮밤 목록','코치 목록','무작위 설정','로딩 카드','빠른 선택',
  '누르는 중','고정 확대','무작위 확대','로비 복귀','긴 제목','양 눈','산정 호수','가을 숲','사건의 지평선','중립 밤',
];
const make=async (name,title,slots)=>{
  const cells=await Promise.all(slots.map(async ({file,x,y,width,label})=>({
    label,input:await sharp(file).resize(width).toBuffer(),left:x,top:y,
  })));
  const titles=cells.map(({label,left,top})=>`<text x="${left}" y="${top-6}" font-size="15">${label}</text>`).join('');
  const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="810">
    <g fill="#ddf5fb" font-family="Malgun Gothic,Segoe UI,sans-serif">
      <text x="14" y="25" font-size="19" font-weight="700">${title}</text>${titles}
    </g></svg>`);
  await sharp({create:{width:1440,height:810,channels:3,background:'#091725'}})
    .composite([...cells.map(({input,left,top})=>({input,left,top})),{input:svg}])
    .webp({quality:92}).toFile(after+'/'+name+'.webp');
};
await make('sheet','LOBBY-2',files.map((file,i)=>({
  file:after+'/'+file,x:14+i%5*284,y:53+Math.floor(i/5)*187,width:276,label:file.slice(0,2)+'  '+names[i],
})));
await make('compare','LOBBY-1 / LOBBY-2',[
  ...['01-lobby.webp','03-places.webp'].flatMap((file,i)=>[before,after].map((path,j)=>({
    file:path+'/'+file,x:14+j*715,y:54+i*385,width:648,
    label:(j?'LOBBY-2':'LOBBY-1')+' · '+(i?'장소 목록':'곡 선택'),
  }))),
]);
