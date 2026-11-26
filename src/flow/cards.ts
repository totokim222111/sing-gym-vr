import * as T from 'three';
import { textWidth, wrap } from '../menu/graphics';
import { GAME_NAME, ink,wordmarkTracking } from './tuning';

export type CardKind='logo'|'call'|'song'|'count'|'finish';
export const cardW=1024,cardH=384;
export function makeCard(kind:CardKind,title:string,subtitle='',detail=''){
  const canvas=document.createElement('canvas');canvas.width=cardW;canvas.height=cardH;
  const c=canvas.getContext('2d')!;
  c.textAlign='center';c.textBaseline='middle';
  function text(label:string,x:number,y:number,size:number,color:string,width:number,glow=0){
    c.font='700 '+size+'px MenuOxanium, MenuNoto, sans-serif';
    c.fillStyle=color;c.shadowColor=ink.mint;c.shadowBlur=glow;
    c.fillText(label,x,y,width);c.shadowBlur=0;
  }
  const plate=kind==='song'||kind==='call';
  if(plate){
    c.beginPath();c.moveTo(48,25);c.lineTo(950,25);c.lineTo(1002,72);c.lineTo(1002,330);c.lineTo(970,359);c.lineTo(49,359);c.lineTo(21,332);c.lineTo(21,55);c.closePath();
    const g=c.createLinearGradient(0,0,780,390);g.addColorStop(0,ink.tint+'f6');g.addColorStop(1,ink.dark+'e8');c.fillStyle=g;c.fill();
    c.strokeStyle=ink.edge+'80';c.lineWidth=1.6;c.stroke();
    c.strokeStyle=ink.mint;c.lineWidth=4;
    for(const [x,y,dx,dy] of [[41,58,1,1],[979,326,-1,-1]]){c.beginPath();c.moveTo(x+48*dx,y);c.lineTo(x,y);c.lineTo(x,y+18*dy);c.stroke();}
    const x=kind==='call'?347:79,limit=kind==='call'?605:866;
    c.textAlign='left';
    text(subtitle,x,98,34,ink.mint,limit);
    const headingSize=kind==='call'?55:72;
    const size=textWidth(c,title,headingSize,700)<=limit?headingSize:kind==='call'?42:54;
    const lines=wrap(c,title,limit,size,2);
    const center=lines.length>1?184:196,step=kind==='call'?49:57;
    lines.forEach((line,i)=>text(line,x,center+(i-(lines.length-1)/2)*step,size,ink.text,limit));
    c.fillStyle=ink.edge+'50';c.fillRect(x,260,limit-12,1);
    text(detail,x,296,31,ink.edge,limit);
  }else if(kind==='logo'){
    c.font='700 200px MenuOxanium,sans-serif';c.letterSpacing=200*wordmarkTracking+'px';
    c.shadowBlur=10;c.shadowColor=ink.edge;c.fillStyle=ink.text;c.fillText(GAME_NAME,512,187,890);
    c.letterSpacing='0px';
  }else if(kind==='finish'){
    text(title,512,165,185,ink.text,926,16);
    // The portrait and its caption share this plate and the card's scale animation.
    c.beginPath();c.roundRect(206,267,612,99,16);c.fillStyle=ink.tint+'f2';c.fill();
    c.strokeStyle=ink.edge+'b8';c.lineWidth=2;c.stroke();
    c.beginPath();c.moveTo(310,278);c.lineTo(310,355);c.stroke();
    c.fillStyle=ink.mint;c.fillRect(224,267,63,3);
    const lines=wrap(c,detail,476,25,2);
    lines.forEach((line,i)=>text(line,559,316+(i-(lines.length-1)/2)*34,25,ink.edge,476));
  }else{
    const go=title==='GO';
    c.strokeStyle=ink.edge+'68';c.lineWidth=2;c.beginPath();c.arc(512,192,154,-1.32,1.32);c.stroke();c.beginPath();c.arc(512,192,154,1.82,4.46);c.stroke();
    text(title,512,190,go?195:title==='READY'?100:250,go?ink.mint:ink.text,510,12);
    for(let i=0;i<3;i++){c.fillStyle=i<(go?3:4-Number(title))?ink.yellow:ink.edge+'44';c.fillRect(451+i*43,345,35,5);}
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
  return map;
}
