import { type Board, button } from '../menu/boards';
import { C, wrap, write } from '../menu/graphics';
export interface FlowPrompt {title:string;message:string;coach?:string;actions:readonly [string,string][]}
export function drawPrompt(board:Board,prompt:FlowPrompt){
  board.paint(c=>{
    if(prompt===heightPrompt){
      write(c,prompt.title,400,94,72,C.cream,'center',680);
      // Side view of the instructed stance, with a sight line and an extended arm.
      c.save();c.strokeStyle=C.edge;c.lineWidth=6;c.lineCap=c.lineJoin='round';
      c.beginPath();c.arc(152,210,26,0,2*Math.PI);c.stroke();
      c.beginPath();c.moveTo(142,240);c.lineTo(139,309);c.lineTo(121,358);
      c.moveTo(139,309);c.lineTo(159,358);c.moveTo(148,247);c.lineTo(179,263);c.lineTo(226,255);c.stroke();
      c.strokeStyle=C.mint;c.lineWidth=3;c.setLineDash([7,8]);c.beginPath();c.moveTo(184,207);c.lineTo(244,207);c.stroke();
      c.restore();
      write(c,'똑바로 서서',287,221,47,C.cream,'left',411);
      write(c,'양팔을 앞으로 뻗어 주세요.',287,285,39,C.cream,'left',446);
      for(let i=0;i<2;i++){c.fillStyle=i?C.edge+'44':C.mint;c.fillRect(287+i*73,343,62,5);}
    }else{
      write(c,prompt.title,400,135,57,C.cream,'center',685);
      wrap(c,prompt.message,642,32,3).forEach((line,i)=>write(c,line,400,232+42*i,32,C.edge,'center'));
    }
    const w=prompt.actions.length===1?350:302;
    const start=(800-prompt.actions.length*(w+16)+16)/2;
    prompt.actions.forEach(([id,label],i)=>button(board,c,'prompt/'+id,label,{x:start+i*(w+16),y:390,w,h:62},i===0,true,33));
  },'prompt/'+JSON.stringify(prompt));
}


export const heightPrompt:FlowPrompt={title:'눈높이 측정',message:'똑바로 서서 양팔을 앞으로 뻗은 뒤 측정하세요.',coach:'setup_height',actions:[['measure','지금 측정']]};
export const handsPrompt:FlowPrompt={title:'주먹 각도',message:'글러브가 손과 자연스럽게 맞는지 확인해 보세요.',coach:'setup_done',actions:[['hands','지금 맞추기'],['later','나중에']]};
export const loadErrorPrompt:FlowPrompt={title:'곡을 열지 못했어요',message:'음악이나 채보를 읽을 수 없어요. 연결을 확인하고 다시 시도하세요.',actions:[['retry','다시 시도'],['lobby','곡 선택']]};
