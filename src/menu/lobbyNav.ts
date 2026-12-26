import { modes } from '../game/modes';
import type { GameMode } from '../game/types';
import type { Board } from './boards';
import { C, rule, write, type Ink } from './graphics';
import { modeIcon } from './modeIcon';
import type { LobbyFocus } from './quickChoices';

const actions = [
  ['records', '운동 기록'], ['gallery', '마일스톤'], ['settings', '설정'], ['exit', '나가기'],
] as const;

// Paths use board units. Both hands see the same silhouette and text.
function navIcon(c: Ink, id: string, y: number, color: string) {
  c.save();
  c.translate(56, y);
  c.lineWidth=3.5;
  c.strokeStyle=color;
  c.lineCap='round';
  c.lineJoin='round';
  c.beginPath();
  if(id==='records'){
    c.moveTo(-16,-14);c.lineTo(-16,15);c.lineTo(16,15);
    for(const [x,h] of [[-7,-1],[2,-12],[11,-6]]){c.moveTo(x,7);c.lineTo(x,h);}
  }else if(id==='gallery'){
    c.arc(0,-5,12,0,2*Math.PI);
    c.moveTo(-8,5);c.lineTo(-12,18);c.lineTo(0,13);c.lineTo(12,18);c.lineTo(8,5);
  }else if(id==='settings'){
    for(const [y,x] of [[-11,-5],[0,6],[11,-2]]){
      c.moveTo(-15,y);c.lineTo(x-4,y);c.moveTo(x+4,y);c.lineTo(15,y);
      c.moveTo(x+4,y);c.arc(x,y,4,0,2*Math.PI);
    }
  }else{
    c.moveTo(1,-15);c.lineTo(-13,-15);c.lineTo(-13,15);c.lineTo(1,15);
    c.moveTo(-2,0);c.lineTo(17,0);c.moveTo(10,-8);c.lineTo(18,0);c.lineTo(10,8);
  }
  c.stroke();
  c.restore();
}

/** `third` is the name of the mode with a partner, where the build has one. The rows close up a little to make room. */
export function drawLobbyNav(board:Board,current:GameMode|'hiit',focus?:LobbyFocus,prepare=false,third?:string) {
  const active=focus&&(focus.id.startsWith('mode/')||actions.some(([id])=>id===focus.id))?focus:undefined;
  const names=third?(['boxing','sword','hiit'] as const):(['boxing','sword'] as const);
  const step=third?85:110,tall=third?78:102,top=third?291:270,pitch=third?71:77,row=third?67:73,gap=third?15:17;
  return board.paint(c=>{
    for(const [i,mode] of names.entries()){
      const id='mode/'+mode,y=20+i*step,area={x:18,y,w:270,h:tall},chosen=current===mode;
      const over=active?.id===id;
      const ink=chosen?'#06212B':C.cream;
      c.fillStyle=chosen?(over?'#BAFCF0':'#78E5D2'):over?'#245368':'#132E43';
      c.fillRect(area.x,y,area.w,area.h);
      modeIcon(c,mode,59,y+tall/2,third?43:48,ink);
      write(c,mode==='hiit'?third!:modes[mode].title,100,y+tall/2+1,34,ink,'left',179,'',750);
      if(over){c.strokeStyle=active.pressed?C.yellow:C.cream;c.lineWidth=4;c.strokeRect(area.x,y,area.w,area.h);}
      board.mark(id,area);
    }
    rule(c,28,third?280:252,249);
    for(const [i,[id,label]] of actions.entries()){
      const area={x:18,y:top+i*pitch+(i===3?gap:0),w:270,h:row};
      const over=active?.id===id;
      if(i===3)rule(c,28,top+3*pitch+gap/2-2,249);
      if(over){
        c.fillStyle=active.pressed?'#26596C':'#20485E';c.fillRect(area.x,area.y,area.w,area.h);
        c.fillStyle='#8EEEDF';c.fillRect(area.x,area.y,5,area.h);
      }
      navIcon(c,id,area.y+row/2,over?C.cream:'#A2D4DF');
      write(c,label,98,area.y+row/2+1,32,i===3?'#B7D1DB':C.cream,'left',179,'',650);
      board.mark(id,area);
    }
  },[current,active?.id,active?.pressed,third].join('/'),undefined,prepare);
}
