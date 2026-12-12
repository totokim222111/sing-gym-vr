import {scoreText} from '../records/scoreText';
import { getTotalScore,milestoneIds,type MilestoneStage,type Progress,type SessionSummary,type Recommendation } from '../progress';
import { artImage,countUnlocked,cumulative,drawMedal,earnedOn,gradeNames,ladder,latestArtwork,metals,nextStage } from '../flow/achievements';
import { Board,button,durationText,labels,rankColors } from './boards';
import { C,write,rule,controlCell,ellipsis,type Ink } from './graphics';
import {modes} from '../game/modes';
import {modeIcon} from './modeIcon';
import { difficulties } from '../records/difficulty';
import type { Selection,SongEntry } from './types';

export const summarySize=5, recordsSize=7, categoriesSize=5, awardsSize=4;
const totalScore=(p:Progress)=>scoreText(getTotalScore(p))+'점';
const text=(c:Ink,value:string,x:number,y:number,size=29,color=C.cream,align:CanvasTextAlign='left',width?:number)=>{
  c.font=`650 ${size}px MenuOxanium, MenuNoto, sans-serif`;
  c.fillStyle=color;c.textBaseline='alphabetic';c.textAlign=align;c.fillText(value,x,y,width);
};
function heading(c:Ink,title:string,width:number,sub='',top=0){
  text(c,title,48,top+78,48);
  if(sub)text(c,sub,width-48,top+77,28,C.edge,'right');
  rule(c,48,top+103,width-96);
}
function pageButtons(b:Board,c:Ink,page:number,pages:number,y:number){
  if(pages<2)return;
  const w=b.surface.w;
  button(b,c,'page/-1','‹',{x:w-286,y,w:66,h:56},false,page>0,34);
  text(c,(page+1)+' / '+pages,w-167,y+38,29,C.edge,'center');
  button(b,c,'page/1','›',{x:w-114,y,w:66,h:56},false,page+1<pages,34);
}
export function drawNext(b:Board,recommendation:Recommendation|undefined,choice:Selection,songs:readonly SongEntry[],listLabel=''){
  const current=songs.find(song=>song.id===choice.songId);
  const available=difficulties.map(level=>songs.some(song=>!!song.charts[level]));
  const retry=!!current?.charts[choice.difficulty];
  const other=songs.some(song=>song.id!==choice.songId&&!!song.charts[choice.difficulty]);
  const suggested=recommendation?.song;
  const pick=suggested??(retry?current:undefined);
  const replay=pick?.id===choice.songId;
  b.paint(c=>{
    text(c,'다음 운동',48,78,46);
    difficulties.forEach((difficulty,i)=>{
      const enabled=available[i],selected=enabled&&choice.difficulty===difficulty;
      const r={x:315+i*148,y:30,w:139,h:68};
      controlCell(c,r,selected?'selected':'secondary');
      write(c,labels[difficulty],r.x+r.w/2,r.y+r.h/2,31,selected?C.navy:enabled?C.cream:'#9299b5','center',r.w-12,'',700);
      if(enabled&&!selected)b.mark('nextDifficulty/'+difficulty,r);
    });
    const area={x:48,y:124,w:702,h:160};
    if(pick){
      controlCell(c,area,'primary');
      b.mark(replay?'retry':'next',area);
      const metadata=[pick.duration>0?durationText(pick.duration):'',pick.bpm>0?Math.round(pick.bpm)+' BPM':''].filter(Boolean);
      const reason=recommendation&&!replay?recommendation.reason:'다시 하기';
      write(c,listLabel?listLabel+' · '+reason:reason,77,169,29,C.navy,'left',319,'',600);
      write(c,metadata.join('  ·  '),715,169,29,C.navy,'right',307,'',600);
      write(c,ellipsis(c,pick.title,570,41,700),76,232,41,C.navy,'left',570,'',700);
      c.fillStyle=C.navy;c.beginPath();c.moveTo(681,209);c.lineTo(715,230);c.lineTo(681,251);c.fill();
    }else{
      button(b,c,other?'random':'toSelect',other?'무작위 곡 시작':'곡 선택',area,true,true,40,true);
    }
    const options=[
      ...(pick&&other?[['random','무작위 곡']]:[]),
      ...(pick||other?[['toSelect','곡 선택']]:[]),
      ...(retry&&!replay?[['retry','다시 하기']]:[]),
    ];
    options.forEach(([id,label],i)=>{
      const width=717/options.length;
      button(b,c,id,label,{x:48+i*width,y:304,w:width-15,h:77},false,true,33);
    });
    rule(c,48,408,702);
    button(b,c,'summary','이번 운동 정리',{x:195,y:432,w:408,h:75},false,true,33);
  },JSON.stringify(['next',listLabel,choice,available,retry,other,pick?.id,pick?.title,pick?.bpm,pick?.duration,recommendation?.reason]));
}
export function drawSessionAwards(b:Board,p:Progress,s:SessionSummary,page:number){
  const distinct=latestArtwork(s.unlocked),pages=Math.ceil(distinct.length/awardsSize);
  const stages=distinct.slice(page*awardsSize,(page+1)*awardsSize);
  const height=74+Math.ceil(stages.length/2)*133+(pages>1?94:12);
  const top=Math.round((b.surface.h-height)/2);
  b.paint(c=>{
    text(c,'이번에 달성',34,top+52,37);
    text(c,s.unlocked.length.toLocaleString()+'단계',b.surface.w-34,top+51,30,C.edge,'right');
    stages.forEach((stage,i)=>{
      const x=126+i%2*212,y=top+67+Math.floor(i/2)*133;
      drawMedal(c,stage,p.unlocked[stage.id]??0,x-43,y,86,86,true);
      text(c,ellipsis(c,stage.name,199,31,650),x,y+117,31,C.cream,'center');
    });
    if(pages>1){
      const y=top+height-87;
      button(b,c,'awardPage/-1','‹',{x:30,y,w:121,h:69},false,page>0,50);
      text(c,`${page+1} / ${pages}`,b.surface.w/2,y+45,34,C.edge,'center');
      button(b,c,'awardPage/1','›',{x:b.surface.w-151,y,w:121,h:69},false,page+1<pages,50);
    }
  },JSON.stringify(['session-art',p.updatedAt,s.startedAt,s.results.length,page]),{x:9,y:top,w:b.surface.w-18,h:height});
}
export function drawLifetime(b:Board,p:Progress){
  const top=28, left=119, right=b.surface.w-left;
  b.paint(c=>{
    text(c,'누적 운동',left,top+72,40);
    rule(c,left,top+91,right-left);
    const rows=[['운동 시간',durationText(p.lifetime.seconds)],['칼로리',p.lifetime.kcal.toFixed(1)+' kcal'],['타격 수',p.lifetime.hits.toLocaleString()+'회'],['완주한 곡',p.lifetime.songs.toLocaleString()+'곡']];
    rows.forEach(([label,value],i)=>{
      const y=top+141+i*54;
      text(c,label,left,y,28,C.edge);
      text(c,value,right,y,33,C.cream,'right');
      if(i<rows.length-1)rule(c,left,y+16,right-left);
    });
  },'lifetime/'+p.updatedAt,{x:left-31,y:top,w:right-left+62,h:331});
}
function rank(c:Ink,value:string,x:number,y:number){
  const color=rankColors[value as keyof typeof rankColors]??C.edge;
  c.fillStyle=color+'26';c.fillRect(x-30,y-26,60,32);
  text(c,value,x,y,27,color,'center',54);
}
export function drawSummary(b:Board,p:Progress,s:SessionSummary,page:number){
  const runs=s.results.slice(page*summarySize,(page+1)*summarySize);
  const height=475+55*runs.length,top=Math.round((b.surface.h-height)/2);
  b.paint(c=>{
    heading(c,'이번 운동',960,s.results.length+'곡',top);
    const t=s.totals;
    text(c,'추정 칼로리',49,top+149,28,C.edge);
    text(c,'운동 시간',355,top+149,27,C.edge);
    text(c,t.kcal.toFixed(1),47,top+225,78,C.mint,'left',230);
    const kcalWidth=Math.min(230,c.measureText(t.kcal.toFixed(1)).width);
    text(c,'kcal',59+kcalWidth,top+223,30,C.edge);
    text(c,durationText(t.seconds),351,top+225,78,C.cream,'left',267);
    text(c,'타격 수',660,top+156,28,C.edge);
    text(c,t.hits.toLocaleString()+'회',911,top+156,34,C.cream,'right',154);
    text(c,'명중률',660,top+207,27,C.edge);
    text(c,t.hitRate===null?'—':t.hitRate.toFixed(1)+'%',911,top+207,34,C.cream,'right');
    rule(c,48,top+253,864);
    text(c,'곡',48,top+291,28,C.edge);
    text(c,'모드 · 난이도',480,top+291,28,C.edge,'center');
    text(c,'등급',646,top+291,28,C.edge,'center');
    text(c,'점수',912,top+291,28,C.edge,'right');
    runs.forEach((r,i)=>{
      const y=top+337+i*55;
      const sword=r.mode==='sword';
      text(c,ellipsis(c,r.title,296,27,650),49,y,32,C.cream,'left',296);
      modeIcon(c,sword?'sword':'boxing',370,y-10,31,C.mint);
      text(c,modes[r.mode??'boxing'].title+' · '+labels[r.difficulty],499,y,28,C.edge,'center',212);
      rank(c,r.partial?'중단':r.rank,646,y);
      if(s.newBests.some(best=>best.run.id===r.id))text(c,'신기록',689,y,26,C.mint,'left',75);
      text(c,scoreText(r.score),912,y,33,C.cream,'right',138);
      rule(c,48,y+15,864);
    });
    const bottom=top+height;
    text(c,'곡별 최고 합계   '+totalScore(p),49,bottom-123,30,C.edge,'left',566);
    pageButtons(b,c,page,Math.ceil(s.results.length/summarySize),bottom-154);
    button(b,c,'toSelect','계속 운동',{x:48,y:bottom-88,w:476,h:71},true,true,36,true);
    button(b,c,'exit','마치기',{x:540,y:bottom-88,w:372,h:71},false,true,34);
  },JSON.stringify(['session',s.startedAt,s.results.length,p.updatedAt,page]),{x:12,y:top,w:936,h:height});
}
export function drawRecords(b:Board,p:Progress,page:number){
  const rows=p.records,entries=rows.slice(page*recordsSize,(page+1)*recordsSize);
  const height=265+52*Math.max(1,entries.length),top=28;
  b.paint(c=>{
    heading(c,'운동 기록',960,'곡별 최고 합계  '+totalScore(p),top);
    text(c,'곡',50,top+151,28,C.edge);
    const difficultyX=439,gradeX=576,scoreRight=767,scoreWidth=145;
    text(c,'모드 · 난이도',difficultyX,top+151,26,C.edge,'center');
    text(c,'등급',gradeX,top+151,28,C.edge,'center');
    text(c,'최고 점수',scoreRight,top+151,28,C.edge,'right');
    text(c,'최근 플레이',912,top+151,28,C.edge,'right');
    rule(c,48,top+166,864);
    entries.forEach((row,i)=>{
      const best=row.best,y=top+208+i*52,title=best?.run?.title??p.recent.find(r=>r.songId===row.songId)?.title??row.songId;
      const date=row.lastPlayedAt?new Date(row.lastPlayedAt).toLocaleDateString('ko-KR',{month:'numeric',day:'numeric'}):'—';
      text(c,ellipsis(c,title,276,26,650),50,y,30,C.cream,'left',276);
      text(c,modes[row.mode??'boxing'].title+' · '+labels[row.difficulty],difficultyX,y,25,C.edge,'center',187);
      rank(c,best?.run?.rank??'—',gradeX,y);
      text(c,best?scoreText(best.score)+'점':'—',scoreRight,y,31,C.cream,'right',scoreWidth);
      text(c,date,912,y,28,C.edge,'right');
      rule(c,50,y+13,862);
    });
    if(!rows.length)text(c,'첫 곡을 마치면 기록이 쌓여요.',480,top+220,37,C.edge,'center');
    const y=top+height-80;
    button(b,c,'back','곡 선택',{x:48,y,w:266,h:64},true,true,33,true);
    pageButtons(b,c,page,Math.ceil(rows.length/recordsSize),y+2);
  },'records/'+p.updatedAt+'/'+page,{x:12,y:top,w:936,h:height});
}
export function drawMilestoneCategories(b:Board,p:Progress,page:number,selected:number){
  b.paint(c=>{
    heading(c,'마일스톤',b.surface.w);
    milestoneIds.slice(page*categoriesSize,(page+1)*categoriesSize).forEach((id,i)=>{
      const index=page*categoriesSize+i,row=ladder(p,id),y=130+i*79;
      const area={x:42,y,w:b.surface.w-84,h:64};
      controlCell(c,area,selected===index?'selected':'secondary');
      const color=selected===index?C.navy:C.cream;
      text(c,row.name,60,y+36,30,color);
      text(c,Math.floor(row.value).toLocaleString()+' '+row.unit,b.surface.w-65,y+36,30,color,'right',237);
      c.fillStyle=selected===index?'#103a5950':'#577a8888';c.fillRect(60,y+48,b.surface.w-125,4);
      c.fillStyle=selected===index?'#123a50':C.mint;c.fillRect(60,y+48,(b.surface.w-125)*row.fraction,4);
      b.mark('category/'+index,area);
    });
    button(b,c,'back','곡 선택',{x:43,y:568,w:170,h:52},false,true,31);
    pageButtons(b,c,page,Math.ceil(milestoneIds.length/categoriesSize),570);
  },JSON.stringify(['categories',p.updatedAt,page,selected]));
}
export function drawMilestones(b:Board,p:Progress,selected:number){
  const id=milestoneIds[selected],row=ladder(p,id);
  b.paint(c=>{
    heading(c,row.name,b.surface.w,'달성 '+countUnlocked(p)+' / '+milestoneIds.length*20);
    text(c,cumulative(row),49,167,45,C.cream);
    text(c,nextStage(row),912,167,29,C.edge,'right');
    c.fillStyle='#4b72836e';c.fillRect(49,195,863,8);
    c.fillStyle=C.mint;c.fillRect(49,195,863*row.fraction,8);
    row.tiles.forEach((stage,i)=>{
      const x=48+i*175,y=274,w=162;
      text(c,gradeNames[i],x+w/2,253,28,metals[i],'center');
      drawMedal(c,stage,row.level,x,y,w,w,true);
      const threshold=stage.threshold.toLocaleString()+' '+stage.unit;
      text(c,threshold,x+w/2,478,27,C.cream,'center',w);
      if(row.level>=stage.level)b.mark('medal/'+stage.id+'/'+stage.level,{x,y,w,h:w});
    });
    text(c,row.level?'달성한 그림을 선택해 자세히 보기':'첫 단계를 달성하면 그림이 열려요',49,579,28,C.edge);
  },JSON.stringify(['milestones',p.updatedAt,selected,row.tiles.map(stage=>!!artImage(stage))]));
}
export function drawAward(b:Board,p:Progress,s:MilestoneStage,step:number,count:number,unlock:boolean,hasArt:boolean,prepare=false){
  return b.paint(c=>{
    const width=b.surface.w, mid=width/2;
    heading(c,unlock?'마일스톤 해금':'마일스톤',width,unlock?step+1+' / '+count:earnedOn(p,s));
    if(!hasArt)drawMedal(c,s,p.unlocked[s.id]??s.level,mid-220,139,440,440,true);
    text(c,s.title,mid,651,52,metals[s.grade-1],'center',width-140);
    text(c,s.description,mid,698,36,C.cream,'center');
    if(unlock&&step+1<count){
      button(b,c,'awardNext','다음 보상',{x:mid-366,y:720,w:344,h:74},false,true,36);
      button(b,c,'awardSkip','다음 운동',{x:mid-6,y:720,w:372,h:74},true,true,37,true);
    }else{
      button(b,c,unlock?'awardNext':'gallery',unlock?'다음 운동':'돌아가기',{x:mid-206,y:720,w:412,h:74},true,true,37,true);
    }
  },JSON.stringify(['award',p.updatedAt,s.id,s.level,step,count,unlock,hasArt]),undefined,prepare);
}
