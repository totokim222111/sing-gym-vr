import {housings} from '../objects/orbs/housingRegistry';
import {shellLabels,shellStyles} from '../objects/swords/shells';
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
import { clampListScroll, clampLobbyScroll, ensureListItemVisible, listScrollbar, lobbyListBounds, lobbyRowAt, lobbyRowHeightFor, lobbyScrollbar, lobbyScrollbarId, type LobbySongList } from './lobbySongs';
import { quickListLayout, quickScrollbarId } from './quickList';
import { hasLevels } from './levelChoice';

export const lobbyWidth = 958;
export const lobbyHeight = 794;
export const lobbyBounds = {x:8,y:8,w:942,h:603};
const listBounds = {...lobbyBounds,h:778};
const shellBounds = {...listBounds,h:322};
const stripWidth = 938, stripHeight = 188;
const edge = '#c9faff', white = '#f2fbff', secondary = '#b7d4df';
type Choice = import('../flow/songConditions').LobbyChoiceKind;
export type LobbyFocus = {id:string; pressed:boolean};
export type ChoiceIcon = 'lock' | 'random' | 'day' | 'night' | 'venue' | 'coach' | 'housing' | 'left' | 'right' | 'check' | 'list' | 'star';
type Option = {id:string; title:string; description?:string; thumb?:string; icon?:ChoiceIcon};
const random:Option = {id:'random',title:'무작위',icon:'random'};
const day:Option = {id:'day',title:'원래 모습',icon:'day'};
const night:Option = {id:'night',title:'밤',icon:'night'};
const fixed:Option = {id:'fixed',title:'원래 모습',icon:'lock'};
const options:Record<Choice,readonly Option[]> = {
  housing:[random,...housings.map(h=>({...h,thumb:'assets/housings/'+h.id+'/thumb.webp'}))],
  venue:[random,...environments],
  mood:[day,night,random],
  coach:[random,...availableCoaches.map(id=>({id,title:coachNames[id],thumb:'assets/coach/'+id+'/thumb.webp'}))],
};
const swordShells:readonly Option[]=[random,...shellStyles.map(id=>({id,title:shellLabels[id]}))];
const titles = {venue:'장소',mood:'낮밤',coach:'코치',housing:'기물'};
const kinds = ['venue','mood','coach','housing'] as const;
const tileWidth=156,arrowWidth=33,cardGap=12;
const nightThumbs=new Set(Object.keys(import.meta.glob('/public/environments/*/thumb-night.webp',{query:'?url'})).map(path=>path.slice(8)));
export const moodFixed = (choices:LobbyChoices) => !!environments.find(place=>place.id===choices.venue)?.fixedMood;

export function cycleChoice(kind:Choice, id:string, step:number, sword=false) {
  const cycle = kind==='mood' ? moodChoices : (kind==='housing'&&sword?swordShells:options[kind]).map(option=>option.id);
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

function shellIcon(c:Ink,x:number,y:number,size:number,stone:boolean){
  c.save();c.translate(x,y);c.scale(size/64,size/64);
  const gel=c.createLinearGradient(-10,6,10,25);
  gel.addColorStop(0,'#baf8df');gel.addColorStop(.5,'#51cbaa');gel.addColorStop(1,'#177f79');
  c.beginPath();c.arc(0,11,17,0,Math.PI*2);c.fillStyle=gel;c.fill();
  c.beginPath();c.moveTo(-20,9);c.lineTo(stone?-12:-14,-9);c.lineTo(0,-30);c.lineTo(stone?12:14,-9);
  c.lineTo(20,9);c.quadraticCurveTo(0,18,-20,9);c.closePath();
  const shell=c.createLinearGradient(-18,3,17,-4);
  shell.addColorStop(0,stone?'#6f5140':'#213a50');
  shell.addColorStop(.48,stone?'#be9b72':'#789cab');
  shell.addColorStop(.52,stone?'#8b694c':'#416179');
  shell.addColorStop(1,stone?'#715443':'#223b4d');
  c.fillStyle=shell;c.fill();
  c.strokeStyle=stone?'#d6ac82':'#a9c9d6';c.lineWidth=2;c.stroke();
  c.beginPath();c.moveTo(0,-29);c.lineTo(stone?-3:0,13);c.moveTo(-14,0);
  c.lineTo(stone?-8:-9,stone?-13:-4);c.lineTo(stone?11:13,3);
  c.strokeStyle=stone?'#543c32':'#243e52';c.stroke();
  c.restore();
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
  c.beginPath();c.roundRect(r.x+inset,r.y+inset,r.w-2*inset,r.h-2*inset,radius);
  c.fillStyle=selected?'#A2EBF2':focus?.pressed?'#0a202f':fill;c.fill();
  if(focus&&!focus.pressed){c.fillStyle='#e3fcff1a';c.fill();}
  c.strokeStyle=focus?'#ddfcff':selected?edge:'#7eacc783';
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
  const { x, y, w, h } = lobbyListBounds;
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
  const key=mode?JSON.stringify([mode,selection.songId,offset,count,focus,
    rows.map(({song,index},i)=>[song.id,song.title,song.bpm,song.duration,song.source,hasLevels(song),index,favorites.ids.has(song.id),grades[i]])]):'';
  return board.paint(function*(c){
    c.beginPath();c.rect(0,0,w,h);c.clip();
    if(!count){
      write(c,'등록된 곡이 없어요',w/2,h/2,29,secondary,'center');
      return;
    }
    const thumb = lobbyScrollbar(offset,count);
    // The widened scrollbar takes precedence where it overlaps the right edge of a row.
    if(thumb)board.mark(lobbyScrollbarId,{x:440-x,y:0,w:26,h});
    for(let i=first;i>=0&&i<end;i++){
      const { song, index } = list.visible[i];
      const y=i*height-offset;
      const r={x:0,y,w:446-x,h:height};
      const id='song/'+index;
      const playable=hasLevels(song);
      control(board,c,id,r,focus,state=>{
        cell(c,r,song.id===selection.songId,state,i%2?'#102b3eee':'#132e42ee',6);
        const middle=y+height/2;
        const favorite=favorites.ids.has(song.id);
        const right=438-x;
        const selected=song.id===selection.songId;
        const titleInk=selected?C.navy:white,metaInk=selected?C.navy:'#D1E8EF';
        const grade=grades[i-first];
        if(height>=56){
          const titleSize=Math.min(31,height*.43),metaSize=Math.min(25,height*.32);
          const titleY=middle-height*.18,metaY=middle+height*.23;
          if(favorite)drawGoldStar(c,44-x,titleY,27);
          const titleX=(favorite?63:43)-x;
          const titleWidth=right-titleX-6;
          write(c,ellipsis(c,song.title,titleWidth,titleSize,790),titleX,titleY,titleSize,titleInk,'left',790);
          const source=song.source==='local'?'  ·  기기 곡':'';
          write(c,playable?`BPM ${Math.round(song.bpm)}  ·  ${durationText(song.duration)}${source}`:noChartLabel,43-x,metaY,metaSize,metaInk,'left',670);
          if(grade){
            const badgeSize=Math.min(34,height*.52),cx=right-badgeSize/2-5;
            const badge={x:cx-badgeSize/2,y:metaY-badgeSize/2,w:badgeSize,h:badgeSize};
            cell(c,badge,false,undefined,selected?'#79CDD6':'#0B2130',6);
            write(c,grade,cx,metaY,Math.min(24,height*.40),titleInk,'center',780);
          }
          return;
        }
        if(favorite)drawGoldStar(c,39-x,middle,26);
        const titleX=(favorite?56:40)-x;
        const metadata=playable?Math.round(song.bpm)+' · '+durationText(song.duration):noChartLabel;
        // Oxanium uses equal advances for the digits, keeping the BPM and time visually aligned.
        let titleEnd=right-textWidth(c,metadata,19,720);
        write(c,metadata,right,middle,19,metaInk,'right',720);
        if(grade){
          titleEnd-=10;
          write(c,grade,titleEnd,middle,20,metaInk,'right',750);
          titleEnd-=textWidth(c,grade,20,750);
        }
        write(c,ellipsis(c,song.title,titleEnd-titleX-12,22,790),titleX,middle,22,titleInk,'left',790);
      },playable,false);
      // A song with no level in this mode stays listed but greyed out and cannot be picked.
      const top=Math.max(0,y);
      if(playable)board.mark(id,{x:r.x,y:top,w:r.w,h:Math.min(h,y+r.h)-top});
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
  const key=mode?JSON.stringify([mode,selection,selected?.title,selected?.artist,selected?.bpm,selected?.duration,
    difficulties.map(d=>!!selected?.charts[d]),selected?.stats?.[selection.difficulty],canRandom,list.hasFavorites,list.only,favorite,weight,focus,
    best?.rank,best?.score,best?.accuracy,best?.maxCombo,best?.plays]):'';
  return board.paint(function*(c){
    write(c,'곡 선택',28,49,47,white,'left',750);
    action(board,c,'randomSong','무작위 곡',{x:206,y:24,w:180,h:48},focus,canRandom,'random');
    action(board,c,'favoritesOnly','',{x:394,y:24,w:60,h:48},focus,list.hasFavorites,'star',list.only);
    for(const [id,label,x,w] of [['settings','설정',462,92],['records','기록',562,92],['gallery','마일스톤',662,142],['exit','나가기',812,111]] as const){
      action(board,c,id,label,{x,y:24,w,h:48},focus);
    }
    rule(c,25,79,908);
    c.fillStyle='#7fd6e447';c.fillRect(473,91,1,502);
    yield;
    if(selected){
      const x=490,max=443,titleMax=383,column=151;
      action(board,c,'favorite','',{x:881,y:96,w:52,h:52},focus,true,'star',favorite);
      let size=textWidth(c,selected.title,49,750)<=titleMax?49:42;
      let lines=titleLines(c,selected.title,titleMax,size,750);
      while(lines.length>4&&size>24)lines=titleLines(c,selected.title,titleMax,--size,750);
      if(lines.length>4)lines=wrap(c,selected.title,titleMax,size,4,750);
      const step=47;
      lines.forEach((line,i)=>write(c,line,x,122+i*step,size,white,'left',750));
      if(lines.length===1&&selected.artist)write(c,ellipsis(c,selected.artist,max,28),x,171,28,secondary);
      yield;
      const tabs=Math.max(207,122+(lines.length-1)*step+size/2+20);
      difficulties.forEach((difficulty,i)=>{
        const available=!!selected.charts[difficulty];
        action(board,c,'difficulty/'+difficulty,available?labels[difficulty]:missingLevelLabel(labels[difficulty]),
          {x:x+column*i,y:tabs,w:141,h:53},focus,available,undefined,available&&difficulty===selection.difficulty,available?30:24);
      });
      yield;
      const stats=selected.stats?.[selection.difficulty];
      const kcal=stats?.kcalPerKg===undefined?undefined:stats.kcalPerKg*(weight||65);
      const metrics=[
        ['BPM',String(Math.round(selected.bpm))],['길이',durationText(selected.duration)],
        ['평균 HPM',stats?String(Math.round(stats.hpm)):'—'],['최고 HPM',String(stats?.peakHPM??'—')],
        ['몸 동작',stats?.bodyMoves===undefined?'—':stats.bodyMoves+'회'],
        ['예상 kcal',kcal===undefined?'—':kcal.toFixed(1)],
      ];
      metrics.forEach(([label,value],i)=>{
        const left=x+(i%3)*column,y=tabs+63+Math.floor(i/3)*72;
        c.fillStyle='#10283be8';c.beginPath();c.roundRect(left,y,141,66,7);c.fill();
        write(c,label,left+11,y+16,27,secondary);
        write(c,value,left+11,y+46,36,white,'left',750);
      });
      const recordY=Math.max(464,tabs+225);
      rule(c,x,recordY-24,max);
      write(c,'최고 기록',x,recordY,27,secondary);
      const recordLines=best?.rank&&best.score!==null
        ? [best.rank+'  '+best.score.toLocaleString()+'점','정확도 '+best.accuracy?.toFixed(1)+'% · 콤보 '+best.maxCombo]
        : [best?.plays?'완주 기록 없음 · 운동 '+best.plays+'회':'아직 기록이 없어요'];
      recordLines.forEach((line,i)=>write(c,line,x+133,recordY+i*30,28,white));
    }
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
    if(kind==='housing'&&sword)return swordShells;
    if(kind!=='mood')return options[kind];
    const place=environments.find(item=>item.id===venue)??environments.find(item=>item.id==='lake');
    const original=place?.thumb;
    const dark='environments/'+place?.id+'/thumb-night.webp';
    return [{...day,thumb:original},{...night,thumb:nightThumbs.has(dark)?dark:original},random];
  }

  private candidates(kind:Choice,venue:string):readonly Option[]{
    if(kind==='mood'){
      return this.list(kind,venue).slice(0,2);
    }
    const indices=kind==='venue'?[4,8,10]:[1,2,3];
    return indices.map(i=>options[kind][i]).filter(Boolean);
  }

  prepareList(kind:Choice,venue:string,redraw:()=>void,sword=false){
    for(const option of this.list(kind,venue,sword))this.image(option.thumb,redraw);
    for(const option of this.candidates(kind,venue))this.image(option.thumb,redraw);
  }

  private art(c:Ink,r:Rect,option:Option,kind:Choice,venue:string,sword=false) {
    c.save();
    c.beginPath();c.roundRect(r.x,r.y,r.w,r.h,7);c.clip();
    const gradient=c.createLinearGradient(r.x,r.y,r.x+r.w,r.y+r.h);
    gradient.addColorStop(0,'#24536e');gradient.addColorStop(1,'#0e2237');
    c.fillStyle=kind==='housing'&&option.id!=='random'?'#132532':gradient;c.fillRect(r.x,r.y,r.w,r.h);
    const image=option.thumb?this.images.get(option.thumb):undefined;
    if(image)picture(c,r,image,kind==='coach'||kind==='housing');
    if(kind==='housing'&&sword){
      if(option.id==='random'){
        shellIcon(c,r.x+r.w*.29,r.y+r.h*.45,r.h*.61,false);
        shellIcon(c,r.x+r.w*.71,r.y+r.h*.45,r.h*.61,true);
        this.badge(c,'random',r.x+r.w/2,r.y+r.h*.72,Math.min(35,r.h*.34));
      }else shellIcon(c,r.x+r.w/2,r.y+r.h/2,r.h*.98,option.id!=='steel');
    }else if(option.id==='random'){
      const candidates=this.candidates(kind,venue);
      const side=Math.min(r.w/candidates.length-5,r.h*.57);
      candidates.forEach(({thumb},i)=>{
        const image=thumb&&this.images.get(thumb);
        if(!image)return;
        const x=r.x+(r.w-side)/2+(i-(candidates.length-1)/2)*(side+4);
        const photo={x,y:r.y+r.h*.06,w:side,h:side};
        c.save();c.beginPath();c.rect(photo.x,photo.y,side,side);c.clip();
        picture(c,photo,image,kind!=='venue'&&kind!=='mood');
        c.restore();
      });
      this.badge(c,'random',r.x+r.w/2,r.y+r.h*.79,Math.min(35,r.h*.31));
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
        if(option.id==='random')for(const candidate of self.candidates(kind,choices.venue))self.image(candidate.thumb,()=>{});
        const w=tileWidth,y=8,h=172,r={x:x+arrowWidth,y,w,h};
        cell(c,{x,y:y-4,w:w+2*arrowWidth,h:h+8},false,undefined,'#102c43fa');
        for(const [dir,left] of [[-1,x+3],[1,r.x+w]]){
          const button={x:left,y,w:arrowWidth-3,h};
          control(self.strip,c,'quickStep/'+kind+'/'+dir,button,focus,state=>{
            cell(c,button,false,state,'#26495e55',6);
            write(c,dir<0?'◀':'▶',left+button.w/2,y+h/2,30,edge,'center');
          },enabled);
        }
        control(self.strip,c,'quickList/'+kind,r,focus,state=>{
          const move=prepare?undefined:self.moves.get(kind),slide=move?7*move.dir*(1-(time-move.at)/.068):0;
          write(c,titles[kind],r.x+5,y+17,32,secondary,'left',700);
          const photoHeight=66;
          const photo={x:r.x,y:y+36,w,h:photoHeight};
          c.save();c.beginPath();c.roundRect(photo.x,photo.y,w,photoHeight,7);c.clip();
          self.art(c,{...photo,x:photo.x+slide},option,kind,choices.venue,sword);
          if(state){c.fillStyle=state.pressed?'#07162750':'#e3fcff22';c.fillRect(photo.x,photo.y,w,photoHeight);}
          c.restore();
          c.beginPath();c.roundRect(photo.x,photo.y,w,photoHeight,7);
          c.lineWidth=state?3.6:1.4;c.strokeStyle=state?'#ddfcff':'#7eacc783';c.stroke();
          choiceIcon(c,enabled?'list':'lock',r.x+w-17,y+17,24);
          if(kind==='mood'&&enabled&&option.id!=='random'&&option.icon){
            self.badge(c,option.icon,photo.x+w-18,photo.y+photo.h/2,27);
          }
          const caption=kind==='housing'?option.title.replace(/ 코어$/,''):option.title;
          tileLabel(c,caption,r.x+w/2,y+137,w-8,40,white,'strip');
        },true,enabled);
        x+=w+2*arrowWidth+cardGap;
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
      write(c,titles[kind]+' 선택',26,45,47,white,'left',750);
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
    },'',kind==='housing'&&sword?shellBounds:listBounds);
  }

  dispose(){this.disposed=true;}
}
