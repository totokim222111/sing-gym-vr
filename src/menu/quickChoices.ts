import {scoreText} from '../records/scoreText';
import {housings} from '../objects/orbs/housingRegistry';
import {shellLabels,shellStyles} from '../objects/swords/shells';
import {bladeChoices,bladeLabels} from '../objects/swords/blades';
import {gloveLabels,gloveShapes} from '../render/models';
import { Board, durationText, labels } from './boards';
import { C, baseURL, ellipsis, place, rule, textWidth, wrap, wrapWords, type Ink, type Rect } from './graphics';
import { registerGlassBoard } from '../ui/menuGlass';
import { difficulties } from '../records/difficulty';
import { environments } from '../environments/catalog';
import { availableCoaches } from '../flow/coachSelection';
import { coachNames } from '../coach/rig/selection';
import { moodChoices, type LobbyChoices } from '../flow/songConditions';
import type { Selection, SongEntry } from './types';
import type { BestRecord } from '../records';
import type { ResultRank } from '../game/results';
import { timingSpan } from '../flow/timingTrace';
import type { FavoritesState } from '../songs/favorites';
import { clampListScroll, clampLobbyScroll, ensureListItemVisible, listScrollbar, lobbyListBounds, lobbyPaneHeight, lobbyRowAt, lobbyRowHeightFor, lobbyScrollbar, lobbyScrollbarId, orderLabels, sourceLabel, type LobbySongList } from './lobbySongs';
import { quickListLayout, quickScrollbarId } from './quickList';
import { hasLevels } from './levelChoice';

export const lobbyWidth = 958;
export const lobbyHeight = 794;
export const lobbyBounds = {x:8,y:8,w:942,h:603};
const listBounds = {...lobbyBounds,h:778};
const stripWidth = 938, stripHeight = 188;
const edge = '#c9faff', white = '#f2fbff', secondary = '#b7d4df';
type Choice = import('../flow/songConditions').LobbyChoiceKind;
export type LobbyFocus = {id:string; pressed:boolean};
export type ChoiceIcon = 'lock' | 'random' | 'day' | 'night' | 'venue' | 'coach' | 'housing' | 'gear' | 'left' | 'right' | 'check' | 'list' | 'star';
type Option = {id:string; title:string; description?:string; thumb?:string; icon?:ChoiceIcon};
const random:Option = {id:'random',title:'무작위',icon:'random'};
const day:Option = {id:'day',title:'기본',icon:'day'};
const night:Option = {id:'night',title:'밤',icon:'night'};
const fixed:Option = {id:'fixed',title:'원래 모습',icon:'lock'};
const options:Record<Choice,readonly Option[]> = {
  housing:[random,...housings.map(h=>({...h,thumb:'assets/housings/'+h.id+'/thumb.webp'}))],
  venue:[random,...environments],
  mood:[day,night,random],
  coach:[random,...availableCoaches.map(id=>({id,title:coachNames[id],thumb:'assets/coach/'+id+'/thumb.webp'}))],
  gear:gloveShapes.map(id=>({id,title:gloveLabels[id],thumb:'assets/fists/'+id+'.webp'})),
};
const swordBlades:readonly Option[]=bladeChoices.map(id=>({id,title:bladeLabels[id],thumb:'assets/swords/'+id+'.webp'}));
const swordShells:readonly Option[]=[random,...shellStyles.map(id=>({id,title:shellLabels[id],thumb:'assets/swords/cone-'+id+'.webp'}))];
const titles = {venue:'장소',mood:'시간대',coach:'코치',housing:'타깃',gear:'주먹'};
const titleOf=(kind:Choice,sword:boolean)=>kind==='gear'&&sword?'검':titles[kind];
const kinds = ['venue','mood','coach','housing','gear'] as const;
const cardWidth=178,arrowWidth=42,cardGap=8;
const nightThumbs=new Set(Object.keys(import.meta.glob('/public/environments/*/thumb-night.webp',{query:'?url'})).map(path=>path.slice(8)));
const swordOptions:Partial<Record<Choice,readonly Option[]>>={housing:swordShells,gear:swordBlades};
export const moodFixed = (choices:LobbyChoices) => !!environments.find(place=>place.id===choices.venue)?.fixedMood;

export function cycleChoice(kind:Choice, id:string, step:number, sword=false) {
  const cycle = kind==='mood' ? moodChoices : (sword&&swordOptions[kind]||options[kind]).map(option=>option.id);
  return cycle[(cycle.findIndex(value=>value===id)+step+cycle.length)%cycle.length];
}

export function choiceIcon(c:Ink, type:ChoiceIcon, x:number, y:number, size:number, filled=false) {
  c.save();
  c.translate(x,y);
  c.scale(size/48,size/48);
  c.strokeStyle=edge;c.fillStyle=edge;c.lineWidth=2.6;c.lineCap='round';c.lineJoin='round';
  c.beginPath();
  if(type==='random'){
    c.roundRect(-17,-17,34,34,7);c.stroke();
    for(const [dx,dy] of [[-8,-8],[8,-8],[0,0],[-8,8],[8,8]]){
      c.beginPath();c.arc(dx,dy,2.5,0,Math.PI*2);c.fill();
    }
  }else if(type==='lock'){
    c.roundRect(-14,-2,28,20,4);
    c.moveTo(-8,-2);c.lineTo(-8,-9);c.arc(0,-9,8,Math.PI,0);
    c.lineTo(8,-2);c.stroke();
  }else if(type==='day'){
    c.arc(0,0,8.5,0,Math.PI*2);c.closePath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
      c.moveTo(dx*13,dy*13);c.lineTo(dx*20,dy*20);
    }
    c.stroke();
  }else if(type==='night'){
    c.arc(0,0,16,-.30,4.35);c.quadraticCurveTo(-7,9,15,-5);c.stroke();
  }else if(type==='venue'){
    c.moveTo(-19,11);c.lineTo(-7,-6);c.lineTo(1,4);c.lineTo(9,-9);c.lineTo(20,11);c.stroke();
  }else if(type==='housing'){
    c.arc(0,0,16,0,Math.PI*2);c.moveTo(5,-8);c.ellipse(5,0,7,8,0,-Math.PI/2,3*Math.PI/2);c.stroke();
  }else if(type==='gear'){
    c.moveTo(-14,14);c.lineTo(14,-14);c.moveTo(14,14);c.lineTo(-14,-14);c.moveTo(-16,4);c.lineTo(-4,16);c.moveTo(16,4);c.lineTo(4,16);c.stroke();
  }else if(type==='coach'){
    c.arc(0,-5,7,0,Math.PI*2);c.moveTo(-14,14);c.quadraticCurveTo(0,0,14,14);c.stroke();
  }else if(type==='check'){
    c.moveTo(-11,0);c.lineTo(-3,8);c.lineTo(12,-9);c.stroke();
  }else if(type==='list'){
    for(const dx of [-10,4])for(const dy of [-10,4])c.fillRect(dx,dy,7,7);
  }else if(type==='star'){
    // 바깥 반지름 20: 다른 아이콘(주사위 34칸)과 같은 무게로 보이게 한다.
    c.moveTo(0,-20);
    for(let i=1;i<10;i++){
      const angle=i*Math.PI/5, radius=i%2?8.8:20;
      c.lineTo(Math.sin(angle)*radius,-Math.cos(angle)*radius);
    }
    c.closePath();
    if(filled){
      c.fillStyle='#ffd66b';c.fill();
      c.strokeStyle='#0a202f';c.lineWidth=1.5;
    }
    c.stroke();
  }else{
    const d=type==='left'?-1:1;
    c.moveTo(-5*d,-12);c.lineTo(7*d,0);c.lineTo(-5*d,12);c.stroke();
  }
  c.restore();
}

function drawGoldStar(c:Ink,x:number,y:number,size:number){
  choiceIcon(c,'star',x,y,size,true);
}

function font(c:Ink,size:number,weight:number){
  c.font=weight+' '+size+'px MenuOxanium,MenuNoto,sans-serif';
}
function write(c:Ink,value:string|number,x:number,y:number,size:number,color:string,
  align:CanvasTextAlign='left',weight=650,maxWidth?:number){
  font(c,size,weight);
  c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
  if(maxWidth===undefined)c.fillText(String(value),x,y);
  else c.fillText(String(value),x,y,maxWidth);
}

export function titleLines(c:Ink,title:string,width:number,size:number,weight:number):string[]{
  font(c,size,weight);
  if(c.measureText(title).width<=width)return [title];
  const words=title.split(/\s+/);
  let pair:string[]|undefined,imbalance=Infinity;
  for(let i=1;i<words.length;i++){
    const before=words.slice(0,i).join(' '),after=words.slice(i).join(' ');
    const a=c.measureText(before).width,b=c.measureText(after).width;
    if(Math.max(a,b)<=width&&Math.abs(a-b)<imbalance){
      pair=[before,after];imbalance=Math.abs(a-b);
    }
  }
  if(pair)return pair;
  const lines:string[]=[];
  let line='';
  for(const word of words){
    const next=line?line+' '+word:word;
    if(c.measureText(next).width<=width){line=next;continue;}
    if(line)lines.push(line);
    line='';
    for(const letter of word){
      if(line&&c.measureText(line+letter).width>width){lines.push(line);line='';}
      line+=letter;
    }
  }
  if(line)lines.push(line);
  return lines;
}

function cell(c:Ink,r:Rect,selected=false,focus?:LobbyFocus,fill='#123044e8',radius=10) {
  const inset=2;
  c.beginPath();c.roundRect(r.x+inset,r.y+inset,r.w-2*inset,r.h-2*inset,Math.min(4,radius));
  c.fillStyle=selected?'#82E8DC':focus?.pressed?'#0a202f':fill;c.fill();
  if(focus&&!focus.pressed){c.fillStyle='#e3fcff1a';c.fill();}
  c.strokeStyle=focus?'#ddfcff':selected?edge:'#7eacc73D';
  c.lineWidth=focus?3.6:selected?3:1.25;c.stroke();
}

function control(b:Board,c:Ink,id:string,r:Rect,focus:LobbyFocus|undefined,draw:(state?:LobbyFocus)=>void,enabled=true,mark=enabled){
  const state=enabled&&focus?.id===id?focus:undefined;
  c.save();
  if(!enabled)c.globalAlpha=.46;
  if(state?.pressed){
    const x=r.x+r.w/2,y=r.y+r.h/2;
    c.translate(x,y);c.scale(.96,.96);c.translate(-x,-y);
  }
  draw(state);
  c.restore();
  if(mark)b.mark(id,r);
}

function action(b:Board,c:Ink,id:string,label:string,r:Rect,focus?:LobbyFocus,enabled=true,symbol?:ChoiceIcon,selected=false,size=30) {
  control(b,c,id,r,focus,state=>{
    cell(c,r,selected,state);
    if(symbol)choiceIcon(c,symbol,r.x+(label?29:r.w/2),r.y+r.h/2,label?38:45,selected);
    if(label)write(c,label,r.x+r.w/2+(symbol?16:0),r.y+r.h/2,size,selected?C.navy:white,'center',700);
  },enabled);
}
/** A level the selected song lacks in this mode: greyed out, named "없음", never marked. */
export const missingLevelLabel = (label:string) => label+' 없음';
/** The row text of a song with no level in this mode. */
export const noChartLabel = '이 모드 채보 없음';

function picture(c:Ink,r:Rect,image:HTMLImageElement,contain=false) {
  const k=(contain?Math.min:Math.max)(r.w/image.width,r.h/image.height);
  const w=image.width*k,h=image.height*k;
  c.drawImage(image,r.x+(r.w-w)/2,r.y+(r.h-h)/2,w,h);
}

function tileLabel(c:Ink,label:string,x:number,y:number,width:number,size:number,color=white,layout:'wrap'|'strip'|'venue'='wrap') {
  const weight=750;
  const measureWidth=width*(layout==='venue'?1.27:1.12);
  let lines=layout==='wrap'?wrapWords(c,label,width,size,2,weight):titleLines(c,label,measureWidth,size,weight);
  if(layout==='strip'&&lines.length>2)lines=titleLines(c,label,width*1.20,size,weight);
  if(lines.length>2)lines=wrapWords(c,label,width,size,2,weight);
  const pitch=layout==='strip'?size*.91:size+2;
  lines.forEach((line,i)=>write(c,line,x,y+(i-(lines.length-1)/2)*pitch,size,color,'center',weight,width));
}

function fadeListEdges(c:Ink,{x,y,w,h}:Rect,topClipped:boolean,bottomClipped:boolean,depth:number) {
  c.save();c.globalCompositeOperation='destination-out';
  const fade=(top:number,inverted:boolean)=>{
    const gradient=c.createLinearGradient(0,top,0,top+depth);
    gradient.addColorStop(inverted?1:0,'#000');gradient.addColorStop(inverted?0:1,'#0000');
    c.fillStyle=gradient;c.fillRect(x,top,w,depth);
  };
  if(topClipped)fade(y,false);
  if(bottomClipped)fade(y+h-depth,true);
  c.restore();
}

export function makeLobbyListBoard(parent: Board) {
  const { x, y, w } = lobbyListBounds, h=lobbyPaneHeight;
  // Keep the parent board's curvature and animation origin, with a smaller canvas over its glass.
  const board = new Board(w,h,'lobby-song-list',{x:0,y:0,w:466-x,h},2,1.15,false,8);
  place(board.surface,parent.surface,x+w/2,y+h/2,.004);
  board.surface.mesh.renderOrder = parent.surface.mesh.renderOrder + 1;
  registerGlassBoard(board.root,parent.surface.w);
  return board;
}

export function drawLobbySongList(board:Board,list:LobbySongList,selection:Selection,offset:number,favorites:FavoritesState,
  rank:(id:string)=>ResultRank|null|undefined,focus?:LobbyFocus,mode?:string,prepare=false) {
  const { x, w, h } = lobbyListBounds;
  const count = list.visible.length;
  const height = lobbyRowHeightFor(count);
  offset=clampLobbyScroll(offset,count);
  const first=lobbyRowAt(0,offset,count),end=Math.min(count,Math.ceil((offset+h)/height));
  const rows=list.visible.slice(Math.max(0,first),end);
  const grades=rows.map(({song})=>rank(song.id));
  const key=mode?JSON.stringify([mode,selection.songId,offset,count,list.imports,focus,
    rows.map(({song,index},i)=>[song.id,song.title,song.bpm,song.duration,song.source,song.imported?.kind,hasLevels(song),index,favorites.ids.has(song.id),grades[i]])]):'';
  return board.paint(function*(c){
    if(!count){
      write(c,'등록된 곡이 없어요',w/2,h/2,29,secondary,'center');
      return;
    }
    const thumb = lobbyScrollbar(offset,count);
    // The widened scrollbar takes precedence where it overlaps the right edge of a row.
    if(thumb){
      board.mark(lobbyScrollbarId,{x:440-x,y:0,w:26,h});
      const y=h+10;
      action(board,c,'libraryPage/-1','',{x:0,y,w:106,h:64},focus,offset>0,'left');
      action(board,c,'libraryPage/1','',{x:w-106,y,w:106,h:64},focus,offset<count*height-h,'right');
      write(c,(first+1)+'–'+end+' / '+count,w/2,y+32,28,secondary,'center',650,w-226);
    }
    c.beginPath();c.rect(0,0,w,h);c.clip();
    for(let i=first;i>=0&&i<end;i++){
      const { song, index } = list.visible[i];
      const y=i*height-offset;
      const r={x:0,y,w:446-x,h:height};
      const id='song/'+index;
      const playable=hasLevels(song);
      control(board,c,id,r,focus,state=>{
        const selected=song.id===selection.songId, favorite=favorites.ids.has(song.id);
        const middle=y+height/2;
        const right=438-x;
        const grade=grades[i-first];
        c.fillStyle=selected?'#19485A':state?.pressed?'#143143':state?'#234459':i%2?'#102A3E':'#0D2437';
        c.fillRect(0,y+1,r.w,height-2);
        if(selected||state){
          c.fillStyle=selected?'#84EADA':'#BCD9E7';
          c.fillRect(0,y+1,selected?7:4,height-2);
        }
        if(state){c.lineWidth=3;c.strokeStyle=state.pressed?C.yellow:white;c.strokeRect(2,y+2,r.w-4,height-4);}
        const titleSize=Math.min(31,height*.40),metaSize=Math.min(25,height*.315);
        const titleY=middle-height*.18,metaY=middle+height*.235;
        const titleX=favorite?50:18;
        if(favorite)drawGoldStar(c,31,titleY,25);
        const titleWidth=right-titleX-6;
        write(c,ellipsis(c,song.title,titleWidth,titleSize,760),titleX,titleY,titleSize,white,'left',760,titleWidth);
        const source=song.imported?(list.imports?'':'  ·  '+(song.imported.kind==='osu'?'osu!':'BeatSaver')):song.source==='local'?'  ·  기기 곡':'';
        const meta=playable?`${durationText(song.duration)}   ·   ${Math.round(song.bpm)} BPM${source}`:noChartLabel;
        write(c,meta,18,metaY,metaSize,selected?'#95F4E3':'#B5CFDC','left',620,right-66);
        if(grade)write(c,grade,right-12,metaY,Math.min(27,height*.35),grade==='S'?C.yellow:white,'right',780);
      },playable,false);
      // A song with no level in this mode stays listed but greyed out and cannot be picked.
      const top=Math.max(0,y);
      const exposed=Math.min(h,y+r.h)-top;
      if(playable&&exposed>=18)board.mark(id,{x:r.x,y:top,w:r.w,h:exposed});
      yield;
    }
    fadeListEdges(c,{x:0,y:0,w:446-x,h},offset>0,offset<count*height-h-.5,16);
    if(thumb){
      c.beginPath();c.roundRect(450-x,0,6,h,3);c.fillStyle='#7eacc755';c.fill();
      c.beginPath();c.roundRect(450-x,thumb.y,6,thumb.height,3);
      c.fillStyle=focus?.id!==lobbyScrollbarId?edge+'b3':focus.pressed?edge:edge+'e6';c.fill();
    }
  },key,undefined,prepare);
}

export function drawLobbySongs(board:Board,selected:SongEntry|undefined,selection:Selection,list:LobbySongList,favorites:FavoritesState,
  best:BestRecord|undefined,weight:number,focus?:LobbyFocus,mode?:string,prepare=false) {
  const canRandom=list.visible.filter(({song})=>hasLevels(song)).length>1;
  const favorite=selected?favorites.ids.has(selected.id):false;
  const origin=sourceLabel(selected,mode,selection.difficulty);
  const ink='#0C2533',active='#82E8DC';
  const key=mode?JSON.stringify([mode,selection,selected?.title,selected?.artist,selected?.bpm,selected?.duration,
    difficulties.map(d=>!!selected?.charts[d]),selected?.stats,canRandom,list.hasFavorites,list.only,list.latest,list.hasRecent,
    list.total,list.order,list.hasImports,list.imports,origin,favorite,weight,focus,best?.rank,best?.score,best?.accuracy,best?.maxCombo,best?.plays]):'';
  return board.paint(function*(c){
    // The library stays in place while the selected track, level and action change.
    const tabs=list.hasImports?[
      ['allSongs','전체',23,84,!list.only&&!list.latest&&!list.imports,true],
      ['recentSongs','최근',112,80,list.latest,list.hasRecent],
      ['favoritesOnly','즐겨찾기',197,137,list.only,list.hasFavorites],
      ['importedSongs','외부 맵',339,117,list.imports,true],
    ] as const:[
      ['allSongs','전체 '+list.total,23,142,!list.only&&!list.latest,true],
      ['recentSongs','최근',170,110,list.latest,list.hasRecent],
      ['favoritesOnly','즐겨찾기',285,171,list.only,list.hasFavorites],
    ] as const;
    for(const [id,title,x,w,chosen,enabled] of tabs){
      const r={x,y:19,w,h:61};
      control(board,c,id,r,focus,state=>{
        if(state||chosen){c.fillStyle=state?.pressed?'#236372':state?'#204D61':'#153F4D';c.fillRect(x,19,w,61);}
        write(c,title,x+w/2,49,29,chosen?active:white,'center',chosen?800:650,w-10);
        if(chosen){c.fillStyle=active;c.fillRect(x,77,w,5);}
      },enabled);
    }
    const sort={x:488,y:20,w:218,h:59};
    control(board,c,'sortSongs',sort,focus,state=>{
      if(state){c.fillStyle=state.pressed?'#163E4E':'#234B5D';c.fillRect(sort.x,sort.y,sort.w,sort.h);}
      c.fillStyle=secondary;
      for(let i=0;i<3;i++)c.fillRect(500,38+i*10,30-8*i,4);
      write(c,list.latest?'최근 재생순':orderLabels[list.order],548,50,28,white,'left',660,152);
    },!list.latest);
    action(board,c,'randomSong','무작위 곡',{x:718,y:19,w:214,h:61},focus,canRandom,'random',false,28);
    rule(c,25,85,908);
    c.fillStyle='#7fd6e447';c.fillRect(471,102,1,476);
    yield;
    if(!selected){
      write(c,'재생할 곡이 없어요',706,301,37,white,'center',750);
      write(c,'다른 모드를 선택해 보세요',706,364,28,secondary,'center');
      return;
    }
    const x=491,w=438;
    const stats=selected.stats?.[selection.difficulty];
    const titleMax=368;
    const titleSize=textWidth(c,selected.title,46,770)<=titleMax?46:40;
    let lines=titleLines(c,selected.title,titleMax,titleSize,770);
    if(lines.length>2)lines=wrap(c,selected.title,titleMax,35,2,770);
    const size=lines.length>1?36:titleSize;
    for(let i=0;i<lines.length;i++)write(c,lines[i],x,128+i*42,size,white,'left',780,titleMax);
    action(board,c,'favorite','',{x:867,y:98,w:63,h:64},focus,true,'star',favorite);
    if(lines.length===1&&selected.artist)write(c,ellipsis(c,selected.artist,w,26,630),x,175,26,secondary,'left',630,w);
    const detail=origin?ellipsis(c,origin,w,28,720):durationText(selected.duration)+'    ·    '+Math.round(selected.bpm)+' BPM';
    write(c,detail,x,217,28,active,'left',720,w);
    yield;
    // Compare attainable effort before changing difficulty. No disabled level can be started.
    for(const [i,d] of difficulties.entries()){
      const available=!!selected.charts[d],chosen=available&&d===selection.difficulty;
      const area={x:x+149*i,y:248,w:140,h:87},id='difficulty/'+d;
      control(board,c,id,area,focus,state=>{
        c.fillStyle=chosen?(state?'#B8FFF3':active):state?'#265269':'#163349';
        c.fillRect(area.x,area.y,area.w,area.h);
        const hpm=selected.stats?.[d]?.hpm;
        const sub=available&&hpm!==undefined?Math.round(hpm)+'타/분':'';
        write(c,available?labels[d]:missingLevelLabel(labels[d]),area.x+70,sub?274:292,available?32:24,chosen?ink:white,'center',770,131);
        if(sub)write(c,sub,area.x+70,311,24,chosen?'#144551':secondary,'center',640,132);
        if(state){c.strokeStyle=state.pressed?C.yellow:white;c.lineWidth=3;c.strokeRect(area.x,area.y,area.w,area.h);}
      },available);
    }
    yield;
    const kcal=stats?.kcalPerKg===undefined?undefined:stats.kcalPerKg*(weight||65);
    const metrics=[
      ['최대 타/분',stats?.peakHPM===undefined?'—':String(Math.round(stats.peakHPM))],
      ['몸 동작',stats?.bodyMoves===undefined?'—':stats.bodyMoves+'회'],
      ['예상 kcal',kcal===undefined?'—':kcal.toFixed(1)],
    ];
    metrics.forEach(([label,value],i)=>{
      const left=x+149*i;
      write(c,label,left+70,370,24,secondary,'center',620,137);
      write(c,value,left+70,404,32,white,'center',750,136);
    });
    rule(c,x,431,w);
    if(best?.rank&&best.score!==null){
      write(c,best.rank,x+4,464,35,C.yellow,'left',800);
      write(c,scoreText(best.score)+'점',x+43,464,28,white,'left',750,183);
      write(c,'정확도 '+(best.accuracy?.toFixed(1)??'—')+'%',x+w,464,25,secondary,'right',670,195);
    }else{
      const hint=mode==='sword'?'손 색에 맞춰 열린 쪽에서 베세요':'같은 색의 주먹으로 타깃을 치세요';
      write(c,hasLevels(selected)?hint:noChartLabel,x+w/2,464,26,secondary,'center',640,w);
    }
    const start={x,y:503,w,h:81};
    control(board,c,'start',start,focus,state=>{
      const label=mode==='sword'?'듀얼 소드 시작':'복싱 시작';
      c.fillStyle=state?.pressed?'#E4AA3D':state?'#FFE892':'#FFD25A';c.fillRect(x,503,w,81);
      const offset=x+w/2-textWidth(c,label,36,800)/2;
      c.beginPath();c.moveTo(offset-32,528);c.lineTo(offset-32,559);c.lineTo(offset-9,543.5);c.fillStyle=ink;c.fill();
      write(c,label,x+w/2+17,544,36,ink,'center',800,w-68);
    },!!selected.charts[selection.difficulty]);
  },key,undefined,prepare);
}

export class QuickChoices {
  readonly strip = new Board(stripWidth,stripHeight,'quick-choices',{x:5,y:4,w:928,h:180},2,1.15,false);
  private images = new Map<string,HTMLImageElement>();
  private requests = new Set<string>();
  revision=0;
  private frameKey='';
  private moves=new Map<Choice,{at:number;dir:number}>();
  private disposed=false;

  constructor(){registerGlassBoard(this.strip.root,stripWidth);}

  private image(path:string|undefined, redraw:()=>void){
    if(!path||this.requests.has(path))return;
    this.requests.add(path);
    const image=new Image();
    image.fetchPriority='low';image.src=baseURL(path);
    void image.decode().then(()=>{
      if(this.disposed)return;
      this.images.set(path,image);this.revision++;redraw();
    }).catch(()=>{});
  }

  private list(kind:Choice,venue:string,sword=false):readonly Option[]{
    if(sword&&swordOptions[kind])return swordOptions[kind];
    if(kind!=='mood')return options[kind];
    const place=environments.find(item=>item.id===venue)??environments.find(item=>item.id==='lake');
    const original=place?.thumb;
    const dark='environments/'+place?.id+'/thumb-night.webp';
    return [{...day,thumb:original},{...night,thumb:nightThumbs.has(dark)?dark:original},random];
  }

  private candidates(kind:Choice,venue:string,sword=false):readonly Option[]{
    const list=this.list(kind,venue,sword);
    if(kind==='mood')return list.slice(0,2);
    const indices=kind==='venue'?[4,8,10]:[1,2,3];
    return indices.map(i=>list[i]).filter(Boolean);
  }

  prepareList(kind:Choice,venue:string,redraw:()=>void,sword=false){
    for(const option of this.list(kind,venue,sword))this.image(option.thumb,redraw);
    for(const option of this.candidates(kind,venue,sword))this.image(option.thumb,redraw);
  }

  private art(c:Ink,r:Rect,option:Option,kind:Choice,venue:string,sword=false) {
    c.save();
    c.beginPath();c.roundRect(r.x,r.y,r.w,r.h,7);c.clip();
    const gradient=c.createLinearGradient(r.x,r.y,r.x+r.w,r.y+r.h);
    gradient.addColorStop(0,'#24536e');gradient.addColorStop(1,'#0e2237');
    const object=kind==='housing'||kind==='gear';
    c.fillStyle=object&&option.id!=='random'?'#132532':gradient;c.fillRect(r.x,r.y,r.w,r.h);
    const image=option.thumb?this.images.get(option.thumb):undefined;
    if(image)picture(c,r,image,kind==='coach'||object);
    if(image&&kind==='gear'&&!sword){
      // The forearm leaves the picture on the left: let it sink into the tile instead of ending on a line.
      const side=Math.min(r.w,r.h),left=r.x+(r.w-side)/2,fade=c.createLinearGradient(left,0,left+side*.24,0);
      fade.addColorStop(0,'#132532');fade.addColorStop(1,'#13253200');
      c.fillStyle=fade;c.fillRect(left-1,r.y,side*.24+1,r.h);
    }
    if(option.id==='random'){
      const candidates=this.candidates(kind,venue,sword);
      const side=Math.min(r.w/candidates.length-5,r.h*.57);
      // Low tiles start at the top edge; tall ones hold the pictures and the die in the middle.
      const top=Math.max(r.h*.06,(r.h-side-46)/2);
      candidates.forEach(({thumb},i)=>{
        const image=thumb&&this.images.get(thumb);
        if(!image)return;
        const x=r.x+(r.w-side)/2+(i-(candidates.length-1)/2)*(side+4);
        const photo={x,y:r.y+top,w:side,h:side};
        c.save();c.beginPath();c.rect(photo.x,photo.y,side,side);c.clip();
        picture(c,photo,image,kind!=='venue'&&kind!=='mood');
        c.restore();
      });
      this.badge(c,'random',r.x+r.w/2,r.y+Math.min(r.h*.79,top+side+28),Math.min(35,r.h*.31));
    }else if(!image){
      choiceIcon(c,option.icon??(kind==='mood'?'day':kind),r.x+r.w/2,r.y+r.h/2,Math.min(r.h*.62,90));
    }
    c.restore();
  }

  private badge(c:Ink,symbol:ChoiceIcon,x:number,y:number,size:number){
    c.beginPath();c.roundRect(x-size/2,y-size/2,size,size,6);c.fillStyle='#0a2035ee';c.fill();
    c.lineWidth=1.4;c.strokeStyle='#bcecf2ad';c.stroke();
    choiceIcon(c,symbol,x,y,size*.87);
  }

  move(kind:Choice,at:number,dir:number){this.moves.set(kind,{at,dir:Math.sign(dir)});}

  update(choices:LobbyChoices,time:number,show:boolean,focus?:LobbyFocus){
    this.strip.root.visible=show;
    if(!show)return;
    for(const [kind,move] of this.moves)if(time-move.at>=.068)this.moves.delete(kind);
    const frameKey=JSON.stringify([choices,this.revision,focus,this.moves.size?time:0]);
    if(frameKey===this.frameKey&&this.strip.areas.length)return;
    this.frameKey=frameKey;
    this.drawStrip(choices,time,focus,frameKey);
  }

  prepareStrip(choices:LobbyChoices){
    return this.drawStrip(choices,0,undefined,JSON.stringify([choices,this.revision,undefined,0]),true);
  }

  private drawStrip(choices:LobbyChoices,time:number,focus:LobbyFocus|undefined,key:string,prepare=false){
    const paintStart=performance.now();
    const texture=this.strip.paint(this.drawStripCards(choices,time,focus,prepare),!prepare&&this.moves.size?'':key,undefined,prepare);
    timingSpan('lobby/strip-paint',paintStart);
    return texture;
  }

  private drawStripCards(choices:LobbyChoices,time:number,focus:LobbyFocus|undefined,prepare:boolean){
    const self=this,disabled=moodFixed(choices);
    return function*(c:Ink){
      let x=8;
      for(const kind of kinds){
        const enabled=kind!=='mood'||!disabled;
        const sword=choices.mode==='sword',list=self.list(kind,choices.venue,sword);
        const option=!enabled?{...fixed,thumb:list[0].thumb}:list.find(item=>item.id===choices[kind])??random;
        self.image(option.thumb,()=>{});
        if(option.id==='random')for(const candidate of self.candidates(kind,choices.venue,sword))self.image(candidate.thumb,()=>{});
        const w=cardWidth,y=8,h=172,card={x,y,w,h},photo={x:x+6,y:y+36,w:w-12,h:76};
        c.fillStyle='#102B40';
        c.fillRect(x,y,w,h);
        // The arrows lie over the ends of the picture. They come first, so they win over the card under them.
        const arrows=([[-1,x],[1,x+w-arrowWidth]] as const).map(([dir,left])=>({dir,id:'quickStep/'+kind+'/'+dir,rect:{x:left,y:photo.y-6,w:arrowWidth,h:photo.h+12}}));
        if(enabled)for(const {id,rect} of arrows)self.strip.mark(id,rect);
        control(self.strip,c,'quickList/'+kind,card,focus,state=>{
          const move=prepare?undefined:self.moves.get(kind),slide=move?7*move.dir*(1-(time-move.at)/.068):0;
          write(c,titleOf(kind,sword),x+w/2,y+20,26,secondary,'center',640);
          c.save();c.beginPath();c.roundRect(photo.x,photo.y,photo.w,photo.h,7);c.clip();
          self.art(c,{...photo,x:photo.x+slide},option,kind,choices.venue,sword);
          if(state){c.fillStyle=state.pressed?'#07162750':'#e3fcff22';c.fillRect(photo.x,photo.y,photo.w,photo.h);}
          if(enabled)for(const {dir,id} of arrows){
            const near=focus?.id===id?focus:undefined,edgeX=dir<0?photo.x:photo.x+photo.w,inner=edgeX-dir*(arrowWidth-6);
            if(near)c.fillStyle=near.pressed?'#156659':'#285369ee';
            else{
              const shade=c.createLinearGradient(edgeX,0,inner,0);
              shade.addColorStop(0,'#071627e6');shade.addColorStop(.55,'#071627a6');shade.addColorStop(1,'#07162700');
              c.fillStyle=shade;
            }
            c.fillRect(Math.min(edgeX,inner),photo.y,arrowWidth-6,photo.h);
            const center=edgeX-dir*15,middle=photo.y+photo.h/2;
            c.strokeStyle=near?white:'#D2EEF4';c.lineWidth=4;c.lineCap='round';c.lineJoin='round';
            c.beginPath();c.moveTo(center-dir*5,middle-11);c.lineTo(center+dir*6,middle);c.lineTo(center-dir*5,middle+11);c.stroke();
          }
          c.restore();
          c.beginPath();c.roundRect(photo.x,photo.y,photo.w,photo.h,7);
          c.lineWidth=state?3.6:1.4;c.strokeStyle=state?'#ddfcff':'#7eacc783';c.stroke();
          if(!enabled)choiceIcon(c,'lock',x+w-20,y+18,24);
          if(kind==='mood'&&enabled&&option.id!=='random'&&option.icon){
            self.badge(c,option.icon,photo.x+photo.w/2,photo.y+photo.h-17,27);
          }
          const caption=kind==='housing'?option.title.replace(/ 코어$/,''):option.title;
          tileLabel(c,caption,x+w/2,y+142,w-10,31,white,'strip');
        },true,enabled);
        x+=w+cardGap;
        yield;
      }
    };
  }

  listLayout(kind:Choice,choices:LobbyChoices){
    return quickListLayout(kind,this.list(kind,choices.venue,choices.mode==='sword').length);
  }

  listStart(kind:Choice,choices:LobbyChoices,{bounds,content,height,itemTop}:ReturnType<typeof quickListLayout>){
    const index=this.list(kind,choices.venue,choices.mode==='sword').findIndex(option=>option.id===choices[kind]);
    return ensureListItemVisible(0,itemTop(index),height,content,bounds.h);
  }

  drawList(board:Board,kind:Choice,choices:LobbyChoices,offset:number,focus?:LobbyFocus){
    const sword=choices.mode==='sword',list=this.list(kind,choices.venue,sword);
    const {bounds,content,tiles}=quickListLayout(kind,list.length);
    offset=clampListScroll(offset,content,bounds.h);
    const visible=tiles(offset);
    const bottom=bounds.y+bounds.h;
    board.paint(c=>{
      write(c,titleOf(kind,sword)+' 선택',26,45,47,white,'left',750);
      action(board,c,'quickBack','돌아가기',{x:773,y:17,w:160,h:55},focus);
      const hovered=list.find(option=>focus?.id==='quickPick/'+kind+'/'+option.id);
      const detail=hovered?.description??(kind==='venue'?'운동할 장소를 고르세요':undefined);
      if(detail&&kind==='venue'){
        const lines=wrap(c,detail,520,26,2,650);
        lines.forEach((line,i)=>write(c,line,755,45+(i-(lines.length-1)/2)*28,26,secondary,'right'));
      }
      rule(c,25,79,908);
      c.save();
      c.beginPath();c.rect(bounds.x,bounds.y,bounds.w,bounds.h);c.clip();
      for(const {index,rect,hit} of visible){
        const option=list[index],active=option.id===choices[kind];
        const {x,y,w,h}=rect,id='quickPick/'+kind+'/'+option.id;
        control(board,c,id,rect,focus,state=>{
          cell(c,rect,active,state);
          const photo={x:x+7,y:y+7,w:w-14,h:h-(kind==='venue'?73:70)};
          this.art(c,photo,option,kind,choices.venue,sword);
          if(state?.pressed){
            c.fillStyle='#07162750';c.beginPath();c.roundRect(photo.x,photo.y,photo.w,photo.h,7);c.fill();
          }
          if(kind==='mood'&&option.id!=='random'&&option.icon)this.badge(c,option.icon,x+29,y+29,40);
          const captionY=y+h-34;
          if(captionY-34>=bounds.y&&captionY+34<=bottom){
            tileLabel(c,option.title,x+w/2,captionY,w-(kind==='venue'?10:14),kind==='venue'?29:33,active?C.navy:white,kind==='venue'?'venue':'wrap');
          }
          if(active)this.badge(c,'check',x+w-25,y+25,33);
        },true,false);
        board.mark(id,hit);
      }
      c.restore();
      if(kind==='venue'){
        const topClipped=visible.some(({rect})=>rect.y<bounds.y);
        const bottomClipped=visible.some(({rect})=>rect.y+rect.h>bottom);
        fadeListEdges(c,bounds,topClipped,bottomClipped,58);
      }
      const thumb=listScrollbar(offset,content,bounds.h);
      if(thumb){
        board.mark(quickScrollbarId,{x:935,y:bounds.y,w:14,h:bounds.h});
        c.beginPath();c.roundRect(940,bounds.y,6,bounds.h,3);
        c.fillStyle='#7eacc755';c.fill();
        c.beginPath();c.roundRect(940,bounds.y+thumb.y,6,thumb.height,3);
        c.fillStyle=focus?.id!==quickScrollbarId?edge+'b3':focus.pressed?edge:edge+'e6';c.fill();
      }
    },'',listBounds);
  }

  dispose(){this.disposed=true;}
}
