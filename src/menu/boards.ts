import * as T from 'three';
import type { BestRecord, RunReceipt } from '../records';
import type { chartStats } from '../records/chartStats';
import { bodyKinds } from '../records/chartStats';
import { difficulties } from '../records/difficulty';
import { GRADES } from '../game/judge';
import { POWER_COLORS } from '../game/punchPower';
import { calorieShares, type LastResult, type ResultRank } from '../game/results';
import type { BodyKind } from '../game/types';
import { C, Surface, controlCell, arrow, box, ellipsis, flame, outline, rule, textWidth, wrap, write } from './graphics';
import type { Ink, Rect } from './graphics';
import { settingRows,settingRowsPage,settingPages,settingPageLabels,type SettingsTab } from './settings';
import { SpriteAtlas, Sprites } from './sprites';
import type { MenuSettings, Selection, SongEntry } from './types';
import {modeIcon} from './modeIcon';

export const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
export const rankColors: Record<ResultRank, string> = { S: C.gold, A: C.coral, B: C.mint, C: C.lavender, D: '#aab1c2' };
const bodyLabels = { squat: '스쿼트', weave: '위빙', step: '스텝', guard: '가드' };
const gradeColors = [C.gold, C.mint, C.lavender, C.coral, '#aab1c2'];

export const leftRect = { x: 9, y: 10, w: 522, h: 523 };
export const centerRect = { x: 15, y: 10, w: 769, h: 523 };
export const settingsSize = { w: 800, h: 736 };
export const settingsRect = { ...centerRect, h: 716 };
export const pauseRect = { x: 10, y: 10, w: 389, h: 472 };
export const listSize = 5;
const rowX = 47, rowW = 446, rowH = 65, firstRow = 100, rowStep = 73;
const rowY = (i: number) => firstRow + i * rowStep;

export const durationText = (sec: number) => {
  const rounded = Math.max(0, Math.round(sec));
  return Math.floor(rounded / 60) + ':' + String(rounded % 60).padStart(2, '0');
};
const number = (n: number) => Math.round(n).toLocaleString('en-US');

export type Area = Rect & { id: string };
export class Board {
  readonly root = new T.Group();
  readonly surface: Surface;
  areas: Area[] = [];
  private bounds:Rect;
  get silhouette(){return this.bounds;}
  constructor(w: number, h: number, name: string, private readonly defaultBounds: Rect, cacheSize=10, density=w<500?1.5:1.15, private readonly framed=true, segments?:number) {
    this.bounds=defaultBounds;
    this.surface = new Surface(w,h,name,10,density,cacheSize,true,segments);
    this.cacheSize=cacheSize;
    this.root.add(this.surface.mesh);
  }
  private preparingAreas?:Area[];
  mark(id: string, area: Rect) { (this.preparingAreas??this.areas).push({ id, ...area }); }
  private cacheSize:number;
  reservePages(count:number){this.cacheSize=count;this.surface.reservePages(count);}
  private hits=new Map<string,Area[]>();
  private lastKey?:string;
  private *prepare(draw:(c:Ink)=>void|Generator<void>,key:string,bounds:Rect):Generator<void,T.Texture>{
    const cached=this.hits.has(key)&&this.surface.pageTexture(key);
    if(cached)return cached;
    const areas:Area[]=[];
    const page=this.surface.preparePage(key,c=>{if(this.framed)outline(c,bounds);return draw(c);});
    try{
      for(;;){
        this.preparingAreas=areas;
        let step;
        try{step=page.next();}finally{this.preparingAreas=undefined;}
        if(step.done){
          this.cacheHits(key,areas);
          return step.value;
        }
        yield;
      }
    }finally{page.return(undefined as never);}
  }
  paint(draw: (c: Ink) => void|Generator<void>,key='',bounds=this.defaultBounds,prepare=false) {
    if(prepare)return this.prepare(draw,key,bounds);
    this.bounds=bounds;
    const same=key===this.lastKey;
    const cached=this.surface.usePage(key);
    if(key&&(same||cached)&&this.hits.has(key)){
      const areas=this.hits.get(key)!;
      this.hits.delete(key);this.hits.set(key,areas);
      this.areas=[...areas];return;
    }
    this.lastKey=key;

    this.areas.length = 0;
    this.surface.paint(c => { if(this.framed)outline(c, this.silhouette); return draw(c); });
    if(key)this.cacheHits(key,[...this.areas]);
  }
  private cacheHits(key:string,areas:Area[]){
    this.hits.delete(key);this.hits.set(key,areas);
    while(this.hits.size>this.cacheSize+1)this.hits.delete(this.hits.keys().next().value!);
  }
  dispose() { this.surface.dispose(); }
}

function badge(c: Ink, rank: ResultRank | null | undefined, x: number, y: number, r: number) {
  if (!rank) return;
  c.beginPath();
  c.arc(x, y + 2, r + 2, 0, Math.PI * 2);
  c.fillStyle = C.dark;
  c.fill();
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = rankColors[rank];
  c.fill();
  write(c, rank, x, y, r * 1.55, C.navy, 'center', undefined, '', 700);
}

export class SongRows {
  private atlas = new SpriteAtlas(1400, 595, 'song-atlas');
  private sprites = new Sprites(this.atlas, listSize, 13);
  private tile(row:number,selected:boolean){
    return { x:selected?708:8, y:5+row*117, w:rowW*1.5, h:(rowH+7)*1.5 };
  }
  private mounted = 0;
  private contentKey='';
  private idle = false;

  constructor(private board: Board) {
    board.root.add(this.sprites.mesh);
  }

  draw(songs: readonly SongEntry[], first: number, rankFor: (id: string) => ResultRank | null | undefined,scoreFor?:(id:string)=>number|undefined) {
    this.mounted = Math.min(listSize, songs.length - first);
    const visible=songs.slice(first,first+this.mounted);
    const scores=visible.map(s=>scoreFor?.(s.id));
    const ranks=visible.map(song=>rankFor(song.id));
    const playable=visible.map(s=>difficulties.some(d=>s.charts[d]));
    const key=JSON.stringify(visible.map((s,i)=>[s.id,s.title,s.bpm,s.duration,s.source,ranks[i],scores[i],playable[i]]));
    this.board.paint(c => {
      write(c, '곡 선택', rowX + 10, 62, 47, C.cream, 'left', undefined, C.dark, 700);
      write(c, (first + 1 <= songs.length ? first + 1 : 0) + '–' + Math.min(first + listSize, songs.length) + ' / ' + songs.length,
        489, 62, 22, C.lavender, 'right');
      for (let i = 0; i < this.mounted; i++) {
        rule(c, rowX + 12, rowY(i) + rowH + 5, rowW - 24);
        // A song with no level in this mode stays listed but cannot be picked.
        if (difficulties.some((d) => visible[i].charts[d])) this.board.mark('song/' + (first + i), { x: rowX, y: rowY(i), w: rowW, h: rowH });
      }
      if (!this.mounted) write(c, '선택할 곡이 없어요', 275, 269, 34, C.lavender, 'center');
      if (first > 0) this.scrollButton(c, 'up', 87);
      if (first + listSize < songs.length) this.scrollButton(c, 'down', 482);
    },'rows/'+first+'/'+songs.length+'/'+playable.join());
    this.idle = false;if(this.contentKey===key)return;this.contentKey=key;
    for(const [i,song] of visible.entries()){
      for(const selected of [false,true]){
        const tile=this.tile(i,selected);
        this.atlas.paint(tile,c=>{
          c.save();
          if(!playable[i])c.globalAlpha*=.46;
          if(selected)controlCell(c,{x:2,y:2,w:rowW-4,h:rowH-4},'selected');
          const ink=selected?C.navy:C.cream,stroke=selected?'':C.dark;
          write(c,ellipsis(c,song.title,341,31,700),24,20,31,ink,'left',341,stroke,700);
          const meta=!playable[i]?'이 모드 채보 없음':`BPM ${Math.round(song.bpm)} · ${durationText(song.duration)}`+(song.source==='local'?'  ·  기기 곡':'')+(scores[i]!==undefined?'  ·  '+scores[i]!.toLocaleString()+'점':'');
          write(c,meta,24,47,24,ink,'left',338,stroke);
          badge(c,ranks[i],rowW-36,32,22);
          c.restore();
        },1.5);
      }
    }
  }

  private scrollButton(c: Ink, direction: 'up' | 'down', y: number) {
    const fade = c.createLinearGradient(0, y - 15, 0, y + 15);
    fade.addColorStop(direction === 'up' ? 0 : 1, C.navy);
    fade.addColorStop(direction === 'up' ? 1 : 0, '#2b2f4a00');
    c.fillStyle = fade;
    c.fillRect(rowX, y - 15, rowW, 30);
    box(c, 239, y - 11, 62, 22, 10, C.dark, '#62698d', 1.5);
    arrow(c, 270, y, direction, C.cream, 8);
    this.board.mark('scroll/' + direction, { x: 225, y: y - 12, w: 90, h: 24 });
  }

  update(age: number, dt: number, selected: number, hover: number, pressed: number) {
    const wasMoving = !this.idle;
    const state = [selected, hover, pressed];
    this.idle = age > .36;
    if (!wasMoving && this.idle && state.every((value, i) => value === this.previous[i])) return;
    this.previous = state;
    const x = (rowX + rowW / 2 - this.board.surface.w / 2) / 500;
    const y = (pixel: number) => (this.board.surface.h / 2 - pixel) / 500;
    this.sprites.begin();
    for (let i = 0; i < this.mounted; i++) {
      const row = this.tile(i,i===selected);
      const t = Math.max(0, Math.min(1, (age - i * .03) / .22));
      const depth = pressed === i ? -.004 : hover === i ? .01 : 0;
      this.sprites.quad(row, x, y(rowY(i) + (rowH + 7) / 2 + (1 - t) ** 3 * 15),
        .012 + depth, rowW / 500, (rowH+7) / 500, t);
    }
    this.sprites.end();
  }

  private previous: number[] = [];

  hide() {
    this.mounted = 0;
    this.sprites.mesh.visible = false;
    this.idle = false;
  }
  dispose() { this.sprites.dispose(); this.atlas.dispose(); }
}

export function button(board: Board, c: Ink, id: string, label: string, r: Rect, emphasis = false, enabled = true, fontSize = emphasis ? 34 : 27, primary = false) {
  const filled=enabled&&(primary||id==='resume'||id==='prompt/measure'||id==='prompt/retry');
  c.save();
  if(!enabled)c.globalAlpha*=.46;
  controlCell(c,r,filled?'primary':'secondary');
  write(c,label,r.x+r.w/2,r.y+r.h/2,fontSize,filled?C.navy:C.cream,'center',r.w-12,'',700);
  c.restore();
  if (enabled) board.mark(id, r);
}

function bodyIcon(c: Ink, kind: BodyKind, x: number, y: number, color: string, size = 1) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineCap = c.lineJoin = 'round';
  c.lineWidth = 2.5;
  c.beginPath();
  if (kind === 'guard') {
    c.moveTo(0, -11); c.lineTo(9, -7); c.lineTo(8, 1); c.quadraticCurveTo(7, 6, 0, 10);
    c.quadraticCurveTo(-7, 6, -8, 1); c.lineTo(-9, -7); c.closePath();
    c.moveTo(-3, 0); c.lineTo(-1, 3); c.lineTo(4, -3);
  } else if (kind === 'weave') {
    c.moveTo(-11, -5); c.quadraticCurveTo(0, 15, 11, -5);
    c.moveTo(5, -4); c.lineTo(12, -6); c.lineTo(12, 1);
  } else if (kind === 'step') {
    c.moveTo(-12, 0); c.lineTo(12, 0);
    c.moveTo(-8, -4); c.lineTo(-12, 0); c.lineTo(-8, 4);
    c.moveTo(8, -4); c.lineTo(12, 0); c.lineTo(8, 4);
  } else {
    c.moveTo(0, -10); c.lineTo(0, 5);
    c.moveTo(-5, 0); c.lineTo(0, 5); c.lineTo(5, 0);
    c.moveTo(-8, 10); c.lineTo(8, 10);
  }
  c.stroke();
  c.restore();
}

function metricChip(c: Ink, x: number, y: number, width: number, label: string, value: string | number) {
  box(c, x, y, width, 64, 10, C.dark);
  write(c, label, x + width / 2, y + 17, 24, C.lavender, 'center');
  write(c, value, x + width / 2, y + 43, 34, C.cream, 'center');
}

function bodyChip(c: Ink, x: number, y: number, width: number, kind: BodyKind, value: number | string) {
  const label = bodyLabels[kind];
  const labelWidth = textWidth(c, label, 22);
  const valueWidth = Math.min(width > 130 ? 58 : 30, textWidth(c, value, 25));
  const left = x + (width - (22 + 5 + labelWidth + 6 + valueWidth)) / 2;
  box(c, x, y - 23, width, 46, 9, C.dark);
  bodyIcon(c, kind, left + 11, y, C.mint, .88);
  write(c, label, left + 27, y, 22, C.lavender);
  write(c, value, left + 33 + labelWidth, y, 25, C.cream, 'left', width > 130 ? 58 : 30);
}

export function drawSelect(board: Board, song: SongEntry | undefined, selection: Selection,
  chart: { status: 'idle' | 'loading' | 'error' } | { status: 'ready'; stats: ReturnType<typeof chartStats>; kcal: number },
  best: BestRecord | undefined,archive=false,environmentTitle?:string) {
  board.paint(c => {
    if (!song) {
      write(c, '등록된 곡이 없어요', 400, 246, 61, C.cream, 'center');
      button(board, c, 'settings', '설정', { x: 48, y: 455, w: 133, h: 43 });
      return;
    }
    const lines = wrap(c, song.title, 700, 65, 2);
    lines.forEach((line, i) => write(c, line, 49, (lines.length === 1 ? 83 : 69) + i * 52, 65, C.cream, 'left', undefined, C.dark, 700));
    write(c, ellipsis(c, song.artist?.trim() || (song.source==='local'?'기기 곡':'기본 수록곡'), 700, 27), 49, 150, 27, C.lavender);
    difficulties.forEach((difficulty, i) => {
      const enabled = !!song.charts[difficulty];
      const r = { x: 48 + i * 150, y: 172, w: 135, h: 44 };
      const selected = selection.difficulty === difficulty && enabled;
      // A level this song lacks in the current mode: greyed out, named "없음", not selectable.
      c.save();
      if (!enabled) c.globalAlpha *= .46;
      controlCell(c,r,selected?'selected':'secondary');
      write(c, enabled ? labels[difficulty] : labels[difficulty] + ' 없음', r.x + r.w / 2, r.y + r.h / 2, enabled ? 29 : 23,
        selected ? C.navy : enabled ? C.cream : '#9299b5', 'center', r.w-12, selected?'':C.dark);
      c.restore();
      if (enabled) board.mark('difficulty/' + difficulty, r);
    });


    if (chart.status === 'ready') {
      const stats = chart.stats;
      const metrics = [
        ['BPM', Math.round(song.bpm)], ['길이', durationText(stats.duration)],
        ['평균 HPM', Math.round(stats.avgHPM)], ['최고 HPM', stats.peakHPM],
      ];
      metrics.forEach(([label, value], i) => metricChip(c, 48 + i * 178, 228, 168, String(label), value));
      bodyKinds.forEach((kind, i) => bodyChip(c, 48 + i * 124, 326, 116, kind, stats.body[kind]));
      box(c, 544, 303, 206, 46, 10, '#404566', '#62698d', 1.5);
      flame(c, 563, 326, 24);
      write(c, `${chart.kcal.toFixed(1)} kcal 추정`, 585, 326, 23, C.yellow, 'left', 150);
    } else {
      write(c, chart.status === 'error' ? '채보를 읽지 못했어요' : '채보를 읽는 중…', 400, 292, 33, C.lavender, 'center');
    }

    if (best?.rank && best.score !== null) {
      rule(c, 48, 361, 702);
      write(c, '내 기록', 49, 377, 22, C.lavender);
      badge(c, best.rank, 68, 406, 17);
      write(c, number(best.score), 96, 405, 32, C.gold, 'left', 123);
      const rest = [`정확도 ${best.accuracy?.toFixed(1)}%`, `콤보 ${best.maxCombo}`, `${best.calories?.toFixed(1)} kcal`, `${best.plays}회`];
      [240, 421, 555, 704].forEach((x, i) => write(c, rest[i], x, 405, 25, C.lavender));
    } else {
      box(c, 48, 362, 702, 53, 10, '#242840');
      write(c, best?.plays ? `완주 기록이 없어요 · 운동 ${best.plays}회` : '아직 기록이 없어요 · 첫 판을 쳐 보세요', 63, 389, 27, C.lavender);
    }
    if(environmentTitle){
      const area={x:507,y:171,w:243,h:46};
      button(board,c,'environments','장소 · '+environmentTitle,area,false,true,25);
    }
    if(archive){
      const actions=[['settings','설정'],['records','기록'],['gallery','마일스톤'],['exit','나가기'],...(chart.status==='error'?[['start','다시 시도']]:[])];
      const width=702/actions.length;
      actions.forEach(([id,label],i)=>button(board,c,id,label,{x:48+i*width,y:446,w:width-8,h:55},false,true,26));
      return;
    }
    const footer=chart.status==='error'?159:242;
    button(board,c,'settings','설정',{x:footer,y:447,w:150,h:53});
    button(board,c,'exit','그만하기',{x:footer+166,y:447,w:150,h:53});
    if(chart.status==='error')button(board,c,'start','다시 시도',{x:footer+332,y:447,w:150,h:53});
  },JSON.stringify(['song',song?.id,song?.title,song?.charts,selection.difficulty,chart,best,archive,environmentTitle]));
}

function settingTabs(board:Board,c:Ink,page:SettingsTab,x:number,y:number,w:number,paused=false,sword=false){
  const gap=paused?5:10,tab=(w-gap*(settingPages.length-1))/settingPages.length;
  const size=paused?21:28,h=paused?37:55;
  settingPages.forEach((item,i)=>{
    const r={x:x+i*(tab+gap),y,w:tab,h};
    controlCell(c,r,item===page?'selected':'secondary');
    const label=sword&&item==='hands'?'검':settingPageLabels[item];
    write(c,label,r.x+r.w/2,y+h/2,size,item===page?C.navy:C.cream,'center',r.w-16,'',650);
    board.mark('settingPage/'+item,r);
  });
}

export function drawSettings(board:Board,profile:MenuSettings,page:SettingsTab,environmentTitle:string,lobby=false,hand=0,rowPage=0){
  board.paint(c=>{
    write(c,'설정',48,55,43,C.cream,'left',undefined,'',750);
    modeIcon(c,profile.mode,profile.mode==='sword'?583:640,55,33,C.mint);
    write(c,profile.mode==='sword'?'듀얼 소드':'복싱',750,55,29,C.lavender,'right',undefined,'',650);
    settingTabs(board,c,page,48,93,702,false,profile.mode==='sword');
    const rows=settingRowsPage(settingRows(page,profile,false,lobby,hand),rowPage);
    settingsGrid(board,c,profile,rows.rows,false,environmentTitle);
    settingsPager(board,c,rows,48,653,false);
    button(board,c,'practice','연습',{x:400,y:647,w:154,h:58},false,true,30);
    button(board,c,'back','곡 선택',{x:568,y:647,w:182,h:58},false,true,30,true);
  },JSON.stringify(['settings',page,profile,environmentTitle,lobby,hand,rowPage]));
}

function settingsPager(board:Board,c:Ink,{count,index,other}:ReturnType<typeof settingRowsPage>,x:number,y:number,paused:boolean){
  if(count<=1)return;
  if(other){
    const r={x,y:paused?y:y-6,w:paused?158:298,h:paused?35:58};
    button(board,c,'settingsRows/'+(index?-1:1),index?'‹  '+other:other+'  ›',r,false,true,paused?20:30);
    return;
  }
  const h=paused?35:52,w=paused?48:58,gap=paused?57:74,size=paused?22:32;
  button(board,c,'settingsRows/-1','‹',{x,y,w,h},false,index>0,size);
  write(c,`${index+1} / ${count}`,x+w+gap/2,y+h/2,size,C.cream,'center');
  button(board,c,'settingsRows/1','›',{x:x+w+gap,y,w,h},false,index+1<count,size);
}

function settingsGrid(board:Board,c:Ink,profile:MenuSettings,rows:ReturnType<typeof settingRows>,paused:boolean,environmentTitle?:string){
  const x=paused?31:48,w=paused?351:702,top=paused?151:161;
  const step=Math.min(paused?52:94,Math.floor((paused?270:472)/Math.max(1,rows.length)));
  const controlHeight=Math.min(paused?40:64,step-(paused?6:10));
  rows.forEach((row,i)=>{
    const y=top+i*step,mid=y+step/2,controlY=mid-controlHeight/2;
    if('step' in row&&i+1<rows.length&&'step' in rows[i+1])rule(c,x,y+step,Math.floor(w*.71));
    if(row.key==='environments'&&environmentTitle!==undefined){
      write(c,row.label,x+4,mid,34,C.cream);
      button(board,c,row.key,environmentTitle+'  ›',{x:x+248,y:controlY,w:w-248,h:controlHeight},false,true,32);
      return;
    }
    if(!('step' in row)){
      button(board,c,row.key,row.label,{x,y:controlY,w,h:controlHeight},false,true,paused?19:31);
      return;
    }
    const size=paused?18:step>=70?36:33;
    const pair=row.choices?.length===2&&!row.toggle?row.choices:undefined;
    const slot=pair?(paused?83:158):(paused?41:82),gap=paused?6:12,buttons=x+w-2*slot-gap;
    const labelX=x+4,valueX=buttons-(paused?10:22),labelWidth=textWidth(c,row.label,size);
    const room=valueX-labelX;
    const maxLabel=row.toggle||pair?buttons-labelX-10:Math.min(w*.53,room*.7);
    write(c,row.label,labelX,mid,size,C.cream,'left',maxLabel,'',600);
    if(row.toggle||pair){
      const selected=row.toggle?Number(Boolean(profile[row.key])):pair!.indexOf(row.format(profile));
      for(const [i,label] of (pair??['끔','켬']).entries()){
        const r={x:buttons+i*(slot+gap),y:controlY,w:slot,h:controlHeight};
        controlCell(c,r,selected===i?'selected':'secondary');
        write(c,label,r.x+r.w/2,mid,paused?size:30,selected===i?C.navy:C.cream,'center',r.w-10,'',700);
        if(selected!==i)board.mark('setting/'+row.key+'/'+(pair&&i===0?-1:1),r);
      }
      return;
    }
    const maxValue=room-Math.min(labelWidth,maxLabel)-12;
    write(c,row.format(profile),valueX,mid,size,C.mint,'right',maxValue,'',700);
    for(const d of [-1,1]){
      const r={x:buttons+(d>0?slot+gap:0),y:controlY,w:slot,h:controlHeight};
      const arrow=row.choices||row.key==='cutSfx';
      const glyph=arrow?(d<0?'‹':'›'):(d<0?'−':'+');
      button(board,c,'setting/'+row.key+'/'+d,glyph,r,false,Object.keys(row.step(profile,d)).length>0,paused?22:36);
    }
  });
}

export function drawResult(board: Board, result: LastResult,postgame=false) {
  board.paint(c => {
    if(result.mode==='sword'){
      write(c,ellipsis(c,result.title,444,35,700),50,59,35,C.lavender,'left',444,C.dark,700);
      modeIcon(c,'sword',526,59,34,C.mint);
      write(c,'듀얼 소드 · '+labels[result.difficulty],747,59,27,C.mint,'right',201,C.dark,700);
    }else write(c, ellipsis(c, result.title+' · 복싱 · '+labels[result.difficulty], 695, 35, 700), 400, 59, 35, C.lavender, 'center', undefined, C.dark, 700);
    rule(c, 48, 85, 702);
    const total = GRADES.reduce((sum, grade) => sum + result.counts[grade], 0);
    const rate=total?100*(total-result.counts.MISS)/total:0;
    metricChip(c,344,213,196,'명중률',rate.toFixed(1)+'%');
    metricChip(c, 554, 213, 196, '최대 콤보', result.maxCombo);
    box(c, 48, 283, 702, 12, 6, C.dark);
    if (total) {
      c.save();
      c.beginPath();
      c.roundRect(48, 283, 702, 12, 6);
      c.clip();
      let x = 48;
      GRADES.forEach((grade, i) => {
        const width = 702 * result.counts[grade] / total;
        c.fillStyle = gradeColors[i];
        c.fillRect(x, 283, width, 12);
        x += width;
      });
      c.restore();
    }
    GRADES.forEach((grade, i) => {
      const x = 118 + i * 140;
      write(c, grade, x, 312, 25, gradeColors[i], 'center');
      write(c, result.counts[grade], x, 338, 28, C.cream, 'center');
    });
    const actions=result.mode==='sword'?bodyKinds.filter(kind=>kind!=='guard'):bodyKinds;
    actions.forEach((kind, i) => {
      const value = result.bodyAttempts[kind] ? Math.round(result.bodySuccess[kind] * 100 / result.bodyAttempts[kind]) + '%' : '—';
      bodyChip(c, 48 + i * (result.mode==='sword'?237:178), 368, result.mode==='sword'?227:168, kind, value);
    });
    rule(c,48,411,702);
    if(result.hitSummary)write(c,result.hitSummary,748,441,22,C.lavender,'right',700);
    if(postgame){
      const footer={x:260,y:459,w:280,h:50};
      button(board,c,'afterResult','다음으로',footer,true,true,30,true);
      return;
    }
    button(board, c, 'toSelect', '곡 선택', { x: 48, y: 459, w: 145, h: 50 },true,true,29,true);

    button(board,c,'exit','그만하기',{x:205,y:459,w:145,h:50});

  });
}

export function drawWorkout(board: Board, result: LastResult, receipt: RunReceipt,showTotals=true) {
  board.paint(c => {
    write(c, '소모 칼로리', 43, 64, 39, C.cream, 'left', undefined, C.dark, 700);
    write(c, '추정치', 496, 63, 26, C.lavender, 'right');
    const shares = calorieShares(result);
    box(c, 42, 86, 456, 114, 12, C.dark);
    if (shares) write(c, shares, 270, 163, 21, C.lavender, 'center', 416);
    if (result.defaultWeight) write(c, '몸무게를 넣으면 더 정확해요', 270, shares ? 185 : 173, 21, C.lavender, 'center');
    const rows = [
      ['운동 시간', durationText(result.duration)], [result.mode==='sword'?'총 베기 수':'총 타격 수', result.punches + '회'],
      [result.mode==='sword'?'평균 베기 속도':'평균 펀치 속도', result.averageSpeed.toFixed(1) + ' m/s'], [result.mode==='sword'?'최고 베기 속도':'최고 펀치 속도', result.maxSpeed.toFixed(1) + ' m/s'],
    ];
    rows.forEach(([label, value], i) => {
      const x=53+i%2*227,y=221+Math.floor(i/2)*71;
      write(c,label,x,y,24,C.lavender,'left',210,'',600);
      write(c,value,x,y+31,33,C.cream,'left',210,'',700);
    });
    rule(c,48,347,444);
    if(result.cutStats){
      const {before,center,after}=result.cutStats;
      write(c,'평균 베기 점수',53,373,25,C.cream,'left',220,'',700);
      write(c,(before+center+after).toFixed(1)+' / 115',486,373,29,C.mint,'right',200,'',700);
      const parts=[['진입',before,70],['중심',center,15],['마무리',after,30]] as const;
      parts.forEach(([label,actual,max],i)=>{
        const x=53+148*i;
        write(c,label,x,407,22,C.lavender,'left',124,'',600);
        write(c,actual.toFixed(1)+' / '+max,x,437,25,C.cream,'left',133,'',700);
        c.fillStyle='#30495C';c.fillRect(x,450,126,4);
        c.fillStyle=C.mint;c.fillRect(x,450,126*actual/max,4);
      });
    }else{
      const counts=result.powerCounts??[];
      const average=counts.some(Boolean)?result.averagePower.toFixed(1):'—';
      write(c,`POWER  ·  평균 ${average}`,53,373,26,C.cream,'left',undefined,'',700);
      for(const [i,color] of POWER_COLORS.entries()){
        const x=84+i*74;
        box(c,x-32,394,64,55,6,'#102A3C');
        c.fillStyle=color;c.fillRect(x-21,394,42,3);
        write(c,i===5?'100':`${i*20}–${i*20+19}`,x,410,23,C.lavender,'center',60);
        write(c,counts[i]??'—',x,435,28,C.cream,'center',60,'',700);
      }
    }
    if(!showTotals)return;
    rule(c,48,461,444);
    const totals = [
      ['오늘 누적', receipt.todayKcal.toFixed(1) + ' kcal'], ['이번 주', receipt.weekKcal.toFixed(1) + ' kcal'], ['연속', receipt.streakDays + '일'],
    ];
    totals.forEach(([label, value], i) => {
      const x = 116 + i * 154;
      write(c, label, x, 480, 20, C.lavender, 'center',140,'',600,'alphabetic');
      write(c, value, x, 512, 29, C.mint, 'center',140,'',700,'alphabetic');
    });
  },'workout/'+result.createdAt+'/'+showTotals);
}

export function drawPause(board:Board,profile:MenuSettings,page:SettingsTab,aligned=false,settings=false,hand=0,rowPage=0){
  board.paint(c=>{
    if(profile.mode==='sword'){
      write(c,settings?'설정':'일시정지',207,53,37,C.cream,'center');
      modeIcon(c,'sword',150,86,25,C.mint);
      write(c,'듀얼 소드',222,86,25,C.mint,'center');
    }else write(c,settings?'설정':'일시정지',207,75,42,C.cream,'center');
    if(settings){
      settingTabs(board,c,page,31,104,351,true,profile.mode==='sword');
      const rows=settingRowsPage(settingRows(page,profile,true,false,hand),rowPage);
      settingsGrid(board,c,profile,rows.rows,true);
      settingsPager(board,c,rows,31,432,true);
      button(board,c,'pauseMain','돌아가기',{x:204,y:432,w:178,h:35},false,true,22);
    }else{
      button(board,c,'resume','계속',{x:48,y:126,w:318,h:76},true,true,40);
      button(board,c,'restart','처음부터',{x:48,y:227,w:153,h:49},false,true,25);
      button(board,c,'toSelect','곡 선택',{x:213,y:227,w:153,h:49},false,true,25);
      rule(c,48,309,318);
      button(board,c,'pauseSettings','설정',{x:48,y:335,w:318,h:47},false,true,25);
      button(board,c,'align',aligned?'높이를 맞췄어요':'높이 정렬',{x:48,y:399,w:318,h:47},false,true,25);
    }
  },JSON.stringify(['pause',settings,settings?page:'',settings?profile:null,aligned,hand,profile.mode,rowPage]));
}
