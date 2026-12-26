import type {BlockHand,Step} from './routine';

export const BLOCK_COLORS:Record<BlockHand,string>={L:'#3fd6b0',R:'#ff7a59',B:'#ffcf5a'};

// The shader uses these four styles on every housing. The stored value is the stable id.
export const skins=[
  {id:'latin',style:0,L:'L',R:'R'},
  {id:'korean',style:1,L:'왼',R:'오'},
  {id:'hanja',style:2,L:'左',R:'右'},
  {id:'core',style:3,L:'',R:''},
] as const;
export type Skin=typeof skins[number]['id'];
export const skinOf=(id?:string)=>skins.find(s=>s.id===id)??skins[0];

export function targetLabel(skin:Skin,step:Pick<Step,'hand'|'hits'>,left=step.hits){
  if(step.hits>1||step.hand==='B')return String(left);
  return skinOf(skin)[step.hand];
}

/** Draw the same bold stencil on the selector and in the static atlas. The bundled
 * Korean font subsets don't contain 左 or 右 and headset fallback fonts vary. */
export function drawMark(c:CanvasRenderingContext2D,g:string,x:number,y:number,size:number){
  c.save();c.translate(x-size/2,y-size/2);c.scale(size/100,size/100);
  if(g==='左'||g==='右'){
    c.strokeStyle=c.fillStyle;c.lineWidth=11;c.lineCap='square';c.lineJoin='bevel';
    c.beginPath();c.moveTo(10,24);c.lineTo(90,24);
    c.moveTo(43,8);c.quadraticCurveTo(40,46,9,71);
    if(g==='左'){
      c.moveTo(42,49);c.lineTo(83,49);c.moveTo(62,50);c.lineTo(62,86);
      c.moveTo(29,87);c.lineTo(91,87);
    }else c.rect(38,47,47,40);
    c.stroke();
  }else if(g==='L'||g==='R'){
    c.beginPath();
    if(g==='L'){
      c.moveTo(20,5);c.lineTo(41,5);c.lineTo(41,75);c.lineTo(87,75);
      c.lineTo(82,95);c.lineTo(20,95);
    }else{
      c.moveTo(15,5);c.lineTo(72,5);c.lineTo(86,19);c.lineTo(86,48);c.lineTo(72,62);
      c.lineTo(90,95);c.lineTo(66,95);c.lineTo(49,63);c.lineTo(36,63);
      c.lineTo(36,95);c.lineTo(15,95);c.closePath();
      c.moveTo(36,23);c.lineTo(61,23);c.lineTo(65,27);c.lineTo(65,41);c.lineTo(61,45);c.lineTo(36,45);
    }
    c.closePath();c.fill('evenodd');
  }else if(g){
    c.textAlign='center';c.textBaseline='middle';c.font='800 100px MenuNoto, HiitTitle, sans-serif';
    const m=c.measureText(g);c.fillText(g,50,50+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  }else{
    c.beginPath();c.arc(50,50,19,0,2*Math.PI);c.fill();
  }
  c.restore();
}
