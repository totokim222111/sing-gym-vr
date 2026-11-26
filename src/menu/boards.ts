import * as T from 'three';
import type { BestRecord, RunReceipt } from '../records';
import type { chartStats } from '../records/chartStats';
import { bodyKinds } from '../records/chartStats';
import { difficulties } from '../records/difficulty';
import { GRADES } from '../game/judge';
import { POWER_COLORS } from '../game/punchPower';
import { calorieShares, type LastResult, type ResultRank } from '../game/results';
import type { BodyKind } from '../game/types';
import { C, Surface, accentPill, arrow, box, ellipsis, flame, outline, rule, sticker, textWidth, wrap, write } from './graphics';
import type { Ink, Rect } from './graphics';
import { settingRows,settingPages,settingPageLabels,type SettingPage } from './settings';
import { SpriteAtlas, Sprites } from './sprites';
import type { MenuSettings, Selection, SongEntry } from './types';

export const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
export const rankColors: Record<ResultRank, string> = { S: C.gold, A: C.coral, B: C.mint, C: C.lavender, D: '#aab1c2' };
const bodyLabels = { squat: '스쿼트', weave: '위빙', step: '스텝', guard: '가드' };
const gradeColors = [C.gold, C.mint, C.lavender, C.coral, '#aab1c2'];

export const leftRect = { x: 9, y: 10, w: 522, h: 523 };
export const centerRect = { x: 15, y: 10, w: 769, h: 523 };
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
  mark(id: string, area: Rect) { this.areas.push({ id, ...area }); }
  private cacheSize:number;
  reservePages(count:number){this.cacheSize=count;this.surface.reservePages(count);}
  private hits=new Map<string,Area[]>();
  private lastKey?:string;
  paint(draw: (c: Ink) => void,key='',bounds=this.defaultBounds) {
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
    this.surface.paint(c => { if(this.framed)outline(c, this.silhouette); draw(c); });
    if(key){this.hits.set(key,[...this.areas]);while(this.hits.size>this.cacheSize+1)this.hits.delete(this.hits.keys().next().value!);}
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
    const key=JSON.stringify(visible.map((s,i)=>[s.id,s.title,s.bpm,s.duration,s.source,ranks[i],scores[i]]));
    this.board.paint(c => {
      write(c, '곡 선택', rowX + 10, 62, 47, C.cream, 'left', undefined, C.dark, 700);
      write(c, (first + 1 <= songs.length ? first + 1 : 0) + '–' + Math.min(first + listSize, songs.length) + ' / ' + songs.length,
        489, 62, 22, C.lavender, 'right');
      for (let i = 0; i < this.mounted; i++) {
        rule(c, rowX + 12, rowY(i) + rowH + 5, rowW - 24);
        this.board.mark('song/' + (first + i), { x: rowX, y: rowY(i), w: rowW, h: rowH });
      }
      if (!this.mounted) write(c, '선택할 곡이 없어요', 275, 269, 34, C.lavender, 'center');
      if (first > 0) this.scrollButton(c, 'up', 87);
      if (first + listSize < songs.length) this.scrollButton(c, 'down', 482);
    },'rows/'+first+'/'+songs.length);
    this.idle = false;if(this.contentKey===key)return;this.contentKey=key;
    for(const [i,song] of visible.entries()){
      for(const selected of [false,true]){
        const tile=this.tile(i,selected);
        this.atlas.paint(tile,c=>{
          if(selected)accentPill(c,{x:2,y:2,w:rowW-4,h:rowH-4},'selected');
          const ink=selected?C.navy:C.cream,stroke=selected?'':C.dark;
          write(c,ellipsis(c,song.title,341,31,700),24,20,31,ink,'left',341,stroke,700);
          const meta=`BPM ${Math.round(song.bpm)} · ${durationText(song.duration)}`+(song.source==='local'?'  ·  기기 곡':'')+(scores[i]!==undefined?'  ·  '+scores[i]!.toLocaleString()+'점':'');
          write(c,meta,24,47,24,ink,'left',338,stroke);
          badge(c,ranks[i],rowW-36,32,22);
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
  if ((primary||id === 'resume'||id==='prompt/measure'||id==='prompt/retry') && enabled) {
    accentPill(c, r, 'primary');
    write(c, label, r.x + r.w / 2, r.y + r.h / 2, fontSize, C.navy, 'center', r.w - 12, '', 700);
  } else {
    if (!enabled) c.globalAlpha = .48;
    sticker(c, label, r, C.yellow, fontSize, !emphasis);
    c.globalAlpha = 1;
  }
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
      if (selected) accentPill(c, r, 'selected');
      else box(c, r.x, r.y, r.w, r.h, 21, enabled ? '#383e60' : '#272b44', '#484e6c', 2);
      write(c, labels[difficulty], r.x + r.w / 2, r.y + r.h / 2, 29, selected ? C.navy : enabled ? C.cream : '#9299b5', 'center', r.w-12, selected?'':C.dark);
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

function settingTabs(board:Board,c:Ink,page:SettingPage,x:number,y:number,w:number,paused=false){
  const pages=paused?settingPages.filter(item=>item!=='other'):settingPages,gap=5,tab=(w-gap*(pages.length-1))/pages.length;
  const size=paused?21:25,h=paused?37:44;
  pages.forEach((item,i)=>{
    const r={x:x+i*(tab+gap),y,w:tab,h};
    if(item===page)accentPill(c,r,'selected');
    else box(c,r.x,r.y,r.w,r.h,h/2,'#2D819B22',C.edge);
    write(c,settingPageLabels[item],r.x+r.w/2,y+h/2,size,item===page?C.navy:C.cream,'center',r.w-16,'',650);
    board.mark('settingPage/'+item,r);
  });
}

export function drawSettings(board: Board, profile: MenuSettings, page:SettingPage, environmentTitle:string,lobby=false,hand=0) {
  board.paint(c => {
    write(c, '설정', 48, 64, 49, C.cream, 'left', undefined, C.dark, 700);
    button(board, c, 'practice', '연습', { x: 477, y: 44, w: 131, h: 38 });
    button(board, c, 'back', '곡 선택', { x: 617, y: 44, w: 133, h: 38 });
    settingTabs(board,c,page,48,111,702);
    settingsGrid(board,c,profile,page,false,environmentTitle,lobby,hand);
  },JSON.stringify(['settings',page,profile,environmentTitle,lobby,hand]));
}
function settingsGrid(board:Board,c:Ink,profile:MenuSettings,page:SettingPage,paused:boolean,environmentTitle?:string,lobby=false,hand=0){
  const rows=settingRows(page,profile,paused,lobby,hand);
  const x=paused?31:48,w=paused?351:702,top=paused?154:167;
  const step=page==='voice'?Math.min(62,Math.floor((paused?264:338)/rows.length)):Math.floor((paused?264:338)/rows.length);
  rows.forEach((row,i)=>{
    const y=top+i*step,mid=y+step/2;
    rule(c,x,y+step-1,w);
    if(row.key==='environments'&&environmentTitle!==undefined){
      write(c,row.label,x+4,mid,26,C.cream);
      button(board,c,row.key,environmentTitle+'  ›',{x:x+280,y:y+2,w:w-280,h:step-5},false,true,26);
      return;
    }
    if(!('step' in row)){button(board,c,row.key,row.label,{x,y:y+2,w,h:step-5},false,true,paused?17:22);return;}
    const slot=paused?36:52,buttons=x+w-2*slot-6,valueX=x+w*(paused?.55:.58);
    write(c,row.label,x+4,mid,paused?18:Math.min(26,step-7),C.cream,'left',w*.38);
    write(c,row.format(profile),valueX,mid,paused?18:Math.min(25,step-7),C.mint,'center',w*.27);
    for(const d of [-1,1]){
      const r={x:buttons+(d>0?slot+6:0),y:y+3,w:slot,h:step-7};
      button(board,c,'setting/'+row.key+'/'+d,d<0?'−':'+',r,false,Object.keys(row.step(profile,d)).length>0,paused?22:27);
    }
  });
}

export function drawResult(board: Board, result: LastResult,postgame=false) {
  board.paint(c => {
    write(c, ellipsis(c, result.title+' · '+labels[result.difficulty], 695, 35, 700), 400, 59, 35, C.lavender, 'center', undefined, C.dark, 700);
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
    bodyKinds.forEach((kind, i) => {
      const value = result.bodyAttempts[kind] ? Math.round(result.bodySuccess[kind] * 100 / result.bodyAttempts[kind]) + '%' : '—';
      bodyChip(c, 48 + i * 178, 368, 168, kind, value);
    });
    rule(c,48,408,702);
    const counts=result.powerCounts??[];
    write(c,'평균 POWER',48,425,24,C.lavender);
    write(c,counts.some(Boolean)?result.averagePower.toFixed(1):'—',48,452,30,C.cream);
    for(const [i,color] of POWER_COLORS.entries()){
      const x=240+i*92;
      write(c,i===5?'100':`${i*20}–${i*20+19}`,x,425,23,color,'center');
      write(c,counts[i]??'—',x,452,27,C.cream,'center');
    }
    if(postgame){
      const footer={x:260,y:476,w:280,h:46};
      button(board,c,'afterResult','다음으로',footer,true,true,30,true);
      return;
    }
    button(board, c, 'toSelect', '곡 선택', { x: 48, y: 476, w: 145, h: 46 },true);

    button(board,c,'exit','그만하기',{x:205,y:476,w:145,h:46});

  });
}

export function drawWorkout(board: Board, result: LastResult, receipt: RunReceipt,showTotals=true) {
  board.paint(c => {
    write(c, '소모 칼로리', 43, 64, 39, C.cream, 'left', undefined, C.dark, 700);
    write(c, '추정치', 496, 63, 26, C.lavender, 'right');
    const shares = calorieShares(result);
    box(c, 42, 90, 456, shares && result.defaultWeight ? 134 : 123, 12, C.dark);
    write(c, 'kcal', 446, 134, 30, C.yellow, 'right');
    if (shares) write(c, shares, 270, 183, 24, C.lavender, 'center', 416);
    if (result.defaultWeight) write(c, '몸무게를 넣으면 더 정확해요', 270, shares ? 207 : 186, 24, C.lavender, 'center');
    const rows = [
      ['운동 시간', durationText(result.duration)], ['평균 펀치 속도', result.averageSpeed.toFixed(1) + ' m/s'],
      ['최고 펀치 속도', result.maxSpeed.toFixed(1) + ' m/s'], ['총 타격 수', result.punches + '회'],
    ];
    rows.forEach(([label, value], i) => {
      const y = 234 + i * 41;
      write(c, label, 53, y+10, 25, C.lavender, 'left',undefined,'',600,'alphabetic');
      write(c, value, 487, y+10, 32, C.cream, 'right',undefined,'',650,'alphabetic');
      rule(c, 53, y + 20, 434);
    });
    if(!showTotals)return;
    const totals = [
      ['오늘 누적', receipt.todayKcal.toFixed(1) + ' kcal'], ['이번 주', receipt.weekKcal.toFixed(1) + ' kcal'], ['연속', receipt.streakDays + '일'],
    ];
    totals.forEach(([label, value], i) => {
      const x = 116 + i * 154;
      write(c, label, x, 424, 21, C.lavender, 'center');
      write(c, value, x, 465, 31, C.mint, 'center');
    });
  },'workout/'+result.createdAt+'/'+showTotals);
}

export function drawPause(board:Board,profile:MenuSettings,page:SettingPage,aligned=false,settings=false,hand=0){
  board.paint(c=>{
    write(c,settings?'설정':'일시정지',207,75,42,C.cream,'center');
    if(settings){
      settingTabs(board,c,page,31,104,351,true);
      settingsGrid(board,c,profile,page,true,undefined,false,hand);
      button(board,c,'pauseMain','돌아가기',{x:55,y:432,w:305,h:35},false,true,22);
    }else{
      button(board,c,'resume','계속',{x:48,y:126,w:318,h:76},true,true,40);
      button(board,c,'restart','처음부터',{x:48,y:227,w:153,h:49},false,true,25);
      button(board,c,'toSelect','곡 선택',{x:213,y:227,w:153,h:49},false,true,25);
      rule(c,48,309,318);
      button(board,c,'pauseSettings','설정',{x:48,y:335,w:318,h:47},false,true,25);
      button(board,c,'align',aligned?'높이를 맞췄어요':'높이 정렬',{x:48,y:399,w:318,h:47},false,true,25);
    }
  },JSON.stringify(['pause',settings,settings?page:'',settings?profile:null,aligned,hand]));
}
