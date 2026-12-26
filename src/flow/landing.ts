import {scoreText} from '../records/scoreText';
import type { SessionSummary,Progress } from '../progress';
import { sessionCount } from '../progress/sessionCount';
import {modes} from '../game/modes';
import type { GameMode } from '../game/types';
import { archive,periods,playerSummary,workoutTime } from './workout';
import { difficulties,setupArchive } from './webArchive';
import { awardSource, latestArtwork } from './achievements';
import { GAME_NAME } from './tuning';
import './landing.css';
import './title.css';

const el=(id:string)=>document.getElementById(id)!;
/** The song modes, and the workout with a partner in builds that have it. */
export type Entry=GameMode|'hiit';
const entries:Partial<Record<Entry,{title:string;line:string;start:string;picture?:string}>>={
  boxing:{title:modes.boxing.title,line:'치고, 막고, 피해요',start:'복싱으로 시작'},
  sword:{title:modes.sword.title,line:'양손 검으로 베어요',start:'듀얼 소드로 시작'},
  ...(__HIIT__?{hiit:{title:'HIIT',line:'파트너와 8~15분 전신 운동',start:'HIIT로 시작',picture:'models/hiit/card.webp'}}:{}),
};
export function mountLanding(){
  const root=document.createElement('main');root.id='landing';
  root.innerHTML=`<section class="title-art"><div class="title-hero"><div class="title-stage"><div class="title-scene">
    <svg class="title-ring" viewBox="0 0 1664 936" aria-hidden="true"><path pathLength="100" d="M400 324C540 300 690 286 840 286S1140 300 1280 325"/></svg>
    </div></div><div class="title-lockup"><h1>${GAME_NAME}</h1><p>음악에 맞춰 즐기는 전신 운동</p></div></div>
    <footer class="title-footer"><div class="gate">
    <p id="landing-status" role="status"></p><div class="launch-actions">
    <div role="group" aria-label="운동 모드" class="entry-modes"></div>
    <div class="load-meter" role="progressbar" aria-label="입장 준비" aria-valuemin="0" aria-valuemax="100"><div class="meter"><i></i></div><span>0%</span></div>
    <button id="launch" hidden disabled>VR 입장</button>
    <div class="entry-secondary"><dl class="player-line" hidden></dl><button id="preview-launch" hidden>PC에서 미리보기</button>
    <nav aria-label="운동 기록"><a href="#records">기록</a><a href="#milestones">마일스톤</a><a href="licenses/Music-KevinMacLeod-CC-BY-4.0.txt" target="_blank" rel="noopener">음악 출처</a></nav></div></div></div></footer></section>
    <section class="web-recap" hidden>
      <article class="recap-panel bracket-glass">
        <div class="recap-heading"><h2>이번 운동</h2><span class="recap-count"></span></div>
        <dl class="recap-metrics"></dl>
        <section class="recap-awards" hidden><h3>이번에 달성</h3><div></div></section>
        <ul class="recap-songs"></ul>
        <div class="summary-bands"></div>
        <footer class="recap-footer"><div class="recap-enter"></div><nav><a href="#records">기록</a><a href="#milestones">마일스톤</a></nav></footer>
      </article>
    </section>`;
  // The cards stand from the first paint, so the picture above never jumps when loading ends.
  const cards=root.querySelector<HTMLElement>('.entry-modes')!;cards.classList.toggle('three',Object.keys(entries).length>2);
  cards.append(...Object.entries(entries).map(([mode,{title,line,picture}])=>{
    const button=make('button'),text=make('span','','mode-text');
    text.append(make('b',title),make('small',line));
    button.type='button';button.value=mode;button.disabled=true;
    const art=make('span','','mode-picture mode-'+mode);if(picture)art.style.backgroundImage=`url("${new URL(picture,document.baseURI).href}")`;
    button.append(art,text);
    return button;
  }));
  document.body.append(root);setupArchive(root);
}
export function entryProgress(value:number){
  const bar=document.querySelector<HTMLElement>('.load-meter');if(!bar)return;
  bar.setAttribute('aria-valuenow',String(value));bar.querySelector('i')!.style.width=value+'%';bar.querySelector('span')!.textContent=value+'%';
}
function make<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className=''){
  const item=document.createElement(tag);item.textContent=text;item.className=className;return item;
}
let songCount=0;
/** The player's own numbers, or what is waiting for someone who has not played yet. */
function showPlayer(p:Progress){
  const line=document.querySelector<HTMLElement>('.player-line');if(!line)return;
  const rows=playerSummary(p);
  if(!rows.length&&songCount)rows.push({name:'음악',value:songCount.toLocaleString('en-US')+'곡'},{name:'난이도',value:Object.values(difficulties).join(' · ')});
  line.hidden=!rows.length;
  line.replaceChildren(...rows.map(({name,value})=>{const cell=make('div');cell.append(make('dt',name),make('dd',value));return cell;}));
}
export function refreshLanding(session:SessionSummary,p:Progress){
  const home=document.querySelector('#landing');if(!home)return;
  showPlayer(p);
  const recap=home.querySelector<HTMLElement>('.web-recap')!;
  recap.hidden=!session.results.length&&!session.trainings.length;
  home.classList.toggle('home-result',!recap.hidden);
  home.querySelector(recap.hidden?'.gate':'.recap-enter')?.append(el('landing-status'),home.querySelector('.launch-actions')!);
  if(recap.hidden)return;

  const completed=session.results.filter(run=>!run.partial);
  const rank=['S','A','B','C','D'].find(grade=>completed.some(run=>run.rank===grade));
  recap.querySelector('.recap-count')!.textContent=sessionCount(session);
  const {kcal,seconds,hits,hitRate}=session.totals;
  recap.querySelector('.recap-metrics')!.replaceChildren(...[
    ['칼로리',kcal.toFixed(1),'kcal'],['운동 시간',workoutTime(seconds),''],
    ['최고 등급',rank??'—',''],['타격 수',hits.toLocaleString(),'회'],['명중률',hitRate?.toFixed(1)??'—',hitRate===null?'':'%'],
  ].map(([label,value,unit],index)=>{
    const cell=make('div','',index<3?'recap-primary':'recap-stat'),data=make('dd');
    data.append(make('strong',value,index===2&&rank?'grade grade-'+rank:''));if(unit)data.append(make('span',unit));
    cell.append(make('dt',label),data);return cell;
  }));

  const awardStrip=recap.querySelector<HTMLElement>('.recap-awards')!;
  const awards=latestArtwork(session.unlocked);awardStrip.hidden=!awards.length;
  awardStrip.querySelector('div')!.replaceChildren(...awards.map(stage=>{
    const badge=make('figure'),image=make('img');
    const path=awardSource(stage);
    image.src=new URL(path,document.baseURI).href;image.alt=stage.title;image.width=image.height=768;
    const fallback=stage.fallbackImagePath;
    if(fallback&&path!==fallback)image.onerror=()=>{image.onerror=null;image.src=new URL(fallback,document.baseURI).href;};
    badge.title=stage.title+' · '+stage.description;
    badge.append(image,make('figcaption',stage.name));return badge;
  }));

  recap.querySelector('.recap-songs')!.replaceChildren(...session.results.map(run=>{
    const row=make('li'),title=make('div','','recap-song-title');
    title.append(make('b',run.title),make('span',modes[run.mode??'boxing'].title+' · '+difficulties[run.difficulty]));
    row.append(title,make('span',run.partial?'중단':run.rank,run.partial?'':'grade grade-'+run.rank),
      make('span',scoreText(run.score)+'점','recap-points'));
    return row;
  }),...session.trainings.map(run=>{
    const row=make('li'),title=make('div','','recap-song-title');
    title.append(make('b',run.title),make('span',run.detail));
    row.append(title,make('span',run.partial?'중단':'완주'),make('span',scoreText(run.score)+'점','recap-points'));
    return row;
  }));

  const totals=periods(p);
  const periodsByValue=new Map<string,{labels:string[];value:string}>();
  for(const [name,sec,energy] of [
    ['오늘',totals.todaySeconds,totals.todayKcal],['이번 주',totals.weekSeconds,totals.weekKcal],['누적',p.lifetime.seconds,p.lifetime.kcal],
  ] as const){
    const value=energy.toFixed(1)+' kcal  ·  '+workoutTime(sec);
    const item=periodsByValue.get(value)??{labels:[],value};item.labels.push(name);periodsByValue.set(value,item);
  }
  recap.querySelector('.summary-bands')!.replaceChildren(...Array.from(periodsByValue.values(),({labels,value})=>{
    const cell=make('div');cell.append(make('span',labels.join(' · ')),make('b',value));return cell;
  }));
  window.scrollTo(0,0);
}
export function syncLandingMode(mode:Entry){
  document.getElementById('launch')?.setAttribute('data-line',entries[mode]!.start);
  for(const button of document.querySelectorAll<HTMLButtonElement>('.entry-modes button')){
    button.setAttribute('aria-pressed',String(button.value===mode));
  }
}

export async function enableLanding(count:number,start:(vr:boolean)=>void,current:Entry,select:(mode:Entry)=>void){
  if(!document.querySelector('#landing'))return;
  songCount=count;
  const xr=!!await navigator.xr?.isSessionSupported('immersive-vr').catch(()=>false);
  for(const button of document.querySelectorAll<HTMLButtonElement>('.entry-modes button')){
    button.disabled=!count;button.onclick=()=>select(button.value as Entry);
  }
  syncLandingMode(current);
  el('landing-status').textContent=!count?'등록된 곡이 없어요.':xr?'':'VR로 운동하려면 퀘스트 브라우저에서 열어 주세요';
  const button=el('launch') as HTMLButtonElement;
  const preview=el('preview-launch') as HTMLButtonElement;
  entryProgress(100);document.querySelector<HTMLElement>('.load-meter')!.hidden=true;
  button.hidden=false;button.disabled=false;button.classList.toggle('preview',!xr);
  button.textContent=button.ariaLabel=xr?'VR 입장':'PC에서 미리보기';button.onclick=()=>start(xr);
  preview.hidden=!xr;preview.onclick=()=>start(false);
  void archive.load().then(showPlayer,()=>{/* The title works without the archive. */});
}
