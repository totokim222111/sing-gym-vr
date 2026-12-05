import sharp from 'sharp';
import {fileURLToPath} from 'node:url';

const root=new URL('../../../',import.meta.url);
const svg=fileURLToPath(new URL('public/assets/title/wordmark.svg',root));
const output=fileURLToPath(new URL('public/environments/kit/flow-wordmark.webp',root));
const mark=await sharp(svg,{density:384}).resize(1840,542,{fit:'fill'}).png().toBuffer();
await sharp({create:{width:2048,height:768,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
  .composite([{input:mark,left:104,top:112}]).webp({lossless:true}).toFile(output);
