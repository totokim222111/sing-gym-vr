import {scoreText} from '../records/scoreText';
import {modes} from '../game/modes';
import { getTotalScore,getSongBest,milestoneIds,milestones,type Progress,type MilestoneStage } from '../progress';
import { archive,workoutTime } from './workout';
import { countUnlocked,cumulative,drawMedal,earnedOn,gradeNames,ladder,nextStage,prepareArtwork } from './achievements';

export const difficulties={easy:'쉬움',normal:'보통',hard:'어려움'};
function node<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className=''){
  const el=document.createElement(tag);el.textContent=text;el.className=className;return el;
}
function button(title:string,action:()=>void){
  const b=node('button',title);b.type='button';b.onclick=action;return b;
}
function medal(stage:MilestoneStage,level:number,large=false){
  const canvas=node('canvas');canvas.width=large?720:240;canvas.height=large?540:180;
  const paint=()=>drawMedal(canvas.getContext('2d')!,stage,level,0,0,canvas.width,canvas.height,large);
  paint();void prepareArtwork([stage]).then(paint);
  return canvas;
}
export function setupArchive(home:HTMLElement){
  const page=node('section','','archive-page');home.append(page);
  let revision=0;
  async function render(){
    const nonce=++revision,section=location.hash.slice(1);
    const open=section==='records'||section==='milestones';
    home.classList.toggle('archive-open',open);page.hidden=!open;
    if(!open)return;
    const p=await archive.load();if(nonce!==revision)return;
    const back=node('a','← 타이틀');back.href='#';
    const other=node('a',section==='records'?'마일스톤':'기록');other.href=section==='records'?'#milestones':'#records';
    const nav=node('nav');nav.append(back,other);
    const title=node('h1',section==='records'?'운동 기록':'마일스톤');page.replaceChildren(nav,title);
    if(section==='records')records(page,p,render);else gallery(page,p);
    window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',()=>void render());void render();
}
function records(page:HTMLElement,p:Progress,refresh:()=>Promise<void>){
  const score=node('div','','archive-score');score.append(node('span','곡별 최고 합계'),node('strong',scoreText(getTotalScore(p))+'점'));page.append(score);
  const life=p.lifetime;page.append(node('p',`누적 운동 ${workoutTime(life.seconds)}　·　${life.kcal.toFixed(1)} kcal　·　타격 ${life.hits.toLocaleString()}회`,'fine'));
  const list=node('div','','record-list');
  for(const {songId:id,mode} of new Map(p.records.map(r=>[JSON.stringify([r.songId,r.mode??'boxing']),r])).values()){
    const rows=p.records.filter(r=>r.songId===id&&(r.mode??'boxing')===(mode??'boxing')),best=getSongBest(p,id,mode),row=node('article');
    const rank=best?.run?.rank,score=node('div','','record-best');
    if(rank)score.append(node('span',rank,'grade grade-'+rank));
    score.append(node('strong',best?scoreText(best.score)+'점':'완주 전'));
    const title=node('div','','record-title');
    title.append(node('h3',best?.run?.title??p.recent.find(r=>r.songId===id)?.title??id));
    const dates=rows.flatMap(record=>record.lastPlayedAt?[record.lastPlayedAt]:[]).sort();
    if(dates.length)title.append(node('time',new Date(dates.at(-1)!).toLocaleDateString('ko-KR',{dateStyle:'long'})));
    row.append(title,score);
    const levels=node('div','','record-levels');
    for(const r of rows){
      const detail=node('span',`${modes[r.mode??'boxing'].title} · ${difficulties[r.difficulty]} · ${r.plays}회`);
      if(r.best&&r.best.score!==best?.score)detail.append(document.createTextNode(' · '+scoreText(r.best.score)+'점'));
      levels.append(detail);
    }
    row.append(levels);list.append(row);
  }
  if(!list.children.length)list.append(node('p','첫 곡을 마치면 여기에 기록이 쌓여요.'));
  const tools=node('div','','archive-tools'),note=node('span');note.setAttribute('role','status');
  const file=node('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
  file.onchange=async()=>{const f=file.files?.[0];if(!f)return;
    try{if(await archive.importJSON(await f.text())){await refresh();page.querySelector('[role=status]')!.textContent='기록을 복구했어요.';}
      else note.textContent='기록 백업 파일을 확인해 주세요.';}catch{note.textContent='파일을 읽지 못했어요.';}file.value='';
  };
  tools.append(button('백업 내보내기',async()=>{
    const url=URL.createObjectURL(new Blob([await archive.exportJSON()],{type:'application/json'}));
    const a=node('a');a.href=url;a.download='vr-gym-records.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }),button('백업 가져오기',()=>file.click()),file,note);
  page.append(list,tools);
}
function gallery(page:HTMLElement,p:Progress){
  page.append(node('p',`달성 ${countUnlocked(p)} / ${milestones.length}`,'gallery-count'));
  const dialog=node('dialog','','bracket-glass');page.append(dialog);dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  const legend=node('div','','medal-legend');legend.append(...gradeNames.map(s=>node('small',s)));page.append(legend);
  for(const id of milestoneIds){
    const row=ladder(p,id),article=node('article','','milestone-row'),info=node('div'),tiles=node('div','','medal-strip');
    info.append(node('h3',row.name),node('b',cumulative(row)));
    const status=nextStage(row),meter=node('div','','milestone-meter');
    if(row.next){
      const grade=(stage:MilestoneStage)=>stage.title.slice(stage.name.length+3);
      const from=row.current?grade(row.current):'시작',to=grade(row.next);
      const range=`${from} → ${to}`,track=node('div','','meter'),fill=node('i');
      track.setAttribute('role','progressbar');track.setAttribute('aria-label',row.name+' · '+range);
      track.setAttribute('aria-valuenow',String(Math.round(row.fraction*100)));
      track.setAttribute('aria-valuetext',status);
      fill.style.width=row.fraction*100+'%';track.append(fill);
      meter.append(node('span',range,'milestone-range'),track);
    }
    meter.append(node('span',status));info.append(meter);
    for(const stage of row.tiles){
      const tile=button('',()=>{
        dialog.replaceChildren(medal(stage,row.level,true),node('h2',stage.title),node('p',stage.description),
          node('small',row.level>=stage.level?earnedOn(p,stage):'달성하면 그림이 열려요.'),button('닫기',()=>dialog.close()));dialog.showModal();
      });
      tile.title=stage.title+' · '+stage.description;tile.setAttribute('aria-label',tile.title);tile.append(medal(stage,row.level));tiles.append(tile);
    }
    article.append(info,tiles);page.append(article);
  }
}
