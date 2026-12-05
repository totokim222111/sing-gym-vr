import { getTotalScore,milestoneIds,type MilestoneStage,type Progress,type SessionSummary,type Recommendation } from '../progress';
import { artImage,countUnlocked,cumulative,drawMedal,earnedOn,gradeNames,ladder,latestArtwork,metals,nextStage } from '../flow/achievements';
import { Board,button,durationText,labels,rankColors } from './boards';
import { C,write,rule,controlCell,ellipsis,type Ink } from './graphics';
import {modes} from '../game/modes';
import {modeIcon} from './modeIcon';
import { difficulties } from '../records/difficulty';
import type { Selection,SongEntry } from './types';

export const summarySize=8, recordsSize=7, categoriesSize=5, awardsSize=4;
const totalScore=(p:Progress)=>getTotalScore(p).toLocaleString()+'점';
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
  button(b,c,'page/-1','‹',{x:w-254,y,w:51,h:48},false,page>0,34);
  text(c,(page+1)+' / '+pages,w-150,y+33,27,C.edge,'center');
  button(b,c,'page/1','›',{x:w-99,y,w:51,h:48},false,page+1<pages,34);
}
export function drawNext(b:Board,recommendation:Recommendation|undefined,choice:Selection,songs:readonly SongEntry[]){
  const current=songs.find(song=>song.id===choice.songId);
  b.paint(c=>{
    heading(c,'다음 운동',800);
    // 이어 갈 곡의 난이도. 추천 곡·무작위 곡·다시 하기가 모두 이 난이도로 시작한다.
    difficulties.forEach((difficulty,i)=>{
      const enabled=songs.some(song=>song.charts[difficulty]);
      const r={x:348+i*138,y:36,w:128,h:50},selected=enabled&&choice.difficulty===difficulty;
      controlCell(c,r,selected?'selected':'secondary');
      write(c,labels[difficulty],r.x+r.w/2,r.y+r.h/2,29,selected?C.navy:enabled?C.cream:'#9299b5','center',r.w-12,selected?'':C.dark);
      if(enabled&&!selected)b.mark('nextDifficulty/'+difficulty,r);
    });
    if(recommendation){
      const area={x:48,y:125,w:702,h:146};controlCell(c,area,'primary');b.mark('next',area);
      write(c,'다음 곡　→',79,165,39,C.navy,'left',500,'',700);
      write(c,ellipsis(c,recommendation.song.title,610,31),79,216,31,C.navy,'left',610);
      write(c,labels[choice.difficulty]+' · '+recommendation.reason,725,163,27,C.navy,'right',400);
    }
    const enabled=[songs.some(song=>song.charts[choice.difficulty]),true,!!current?.charts[choice.difficulty]];
    ['무작위 곡','곡 선택','다시 하기'].forEach((label,i)=>{
      const r={x:48+i*238,y:301,w:224,h:67};
      button(b,c,['random','toSelect','retry'][i],label,r,false,enabled[i],30,i===0&&!recommendation);
    });
    rule(c,48,399,702);button(b,c,'summary','결과 보기',{x:216,y:427,w:368,h:63});
  },JSON.stringify(['next',choice,recommendation?.song.title,recommendation?.reason]));
}
export function drawSessionAwards(b:Board,p:Progress,s:SessionSummary,page:number){
  const distinct=latestArtwork(s.unlocked),pages=Math.ceil(distinct.length/awardsSize);
  const stages=distinct.slice(page*awardsSize,(page+1)*awardsSize);
  const height=68+Math.ceil(stages.length/2)*112+(pages>1?60:12);
  const top=Math.round((b.surface.h-height)/2);
  b.paint(c=>{
    text(c,'이번에 달성',27,top+42,34);
    text(c,s.unlocked.length.toLocaleString()+'단계',b.surface.w-27,top+41,29,C.edge,'right');
    stages.forEach((stage,i)=>{
      const x=110+i%2*190,y=top+56+Math.floor(i/2)*112;
      drawMedal(c,stage,p.unlocked[stage.id]??0,x-37,y,74,74,true);
      text(c,ellipsis(c,stage.name,181,29,650),x,y+102,29,C.cream,'center');
    });
    if(pages>1){
      const y=top+height-55;
      button(b,c,'awardPage/-1','‹',{x:60,y,w:57,h:43},false,page>0,34);
      text(c,page===0?'+'+(distinct.length-stages.length):`${page+1} / ${pages}`,b.surface.w/2,y+31,29,C.edge,'center');
      button(b,c,'awardPage/1','›',{x:b.surface.w-117,y,w:57,h:43},false,page+1<pages,34);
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
  const height=443+39*runs.length,top=Math.round((b.surface.h-height)/2);
  b.paint(c=>{
    heading(c,'이번 운동',960,s.results.length+'곡',top);
    const t=s.totals;
    text(c,'칼로리',49,top+149,27,C.edge);
    text(c,'운동 시간',355,top+149,27,C.edge);
    text(c,t.kcal.toFixed(1),47,top+225,78,C.mint,'left',230);
    const kcalWidth=Math.min(230,c.measureText(t.kcal.toFixed(1)).width);
    text(c,'kcal',59+kcalWidth,top+223,30,C.edge);
    text(c,durationText(t.seconds),351,top+225,78,C.cream,'left',267);
    text(c,'타격 수',660,top+156,27,C.edge);
    text(c,t.hits.toLocaleString()+'회',911,top+156,34,C.cream,'right',154);
    text(c,'명중률',660,top+207,27,C.edge);
    text(c,t.hitRate===null?'—':t.hitRate.toFixed(1)+'%',911,top+207,34,C.cream,'right');
    rule(c,48,top+253,864);
    text(c,'곡',48,top+284,26,C.edge);
    text(c,'난이도',514,top+284,26,C.edge,'center');
    text(c,'등급',662,top+284,26,C.edge,'center');
    text(c,'점수',912,top+284,26,C.edge,'right');
    runs.forEach((r,i)=>{
      const y=top+322+i*39;
      const sword=r.mode==='sword';
      text(c,ellipsis(c,r.title,sword?366:394,29,650),49,y);
      if(sword)modeIcon(c,'sword',432,y-7,25,C.mint);
      text(c,modes[r.mode??'boxing'].title+' · '+labels[r.difficulty],sword?529:514,y,20,C.edge,'center');
      rank(c,r.partial?'중단':r.rank,662,y);
      if(s.newBests.some(best=>best.run.id===r.id))text(c,'신기록',713,y,27,C.mint,'left',83);
      text(c,r.score.toLocaleString(),912,y,30,C.cream,'right');
      rule(c,48,y+10,864);
    });
    const bottom=top+height;
    text(c,'곡별 최고 합계   '+totalScore(p),49,bottom-108,27,C.edge);
    pageButtons(b,c,page,Math.ceil(s.results.length/summarySize),bottom-141);
    button(b,c,'toSelect','계속 운동',{x:48,y:bottom-78,w:255,h:62},true,true,36,true);
    button(b,c,'exit','마치기',{x:323,y:bottom-78,w:178,h:62},false,true,31);
  },JSON.stringify(['session',s.startedAt,s.results.length,p.updatedAt,page]),{x:12,y:top,w:936,h:height});
}
export function drawRecords(b:Board,p:Progress,page:number){
  const rows=p.records,entries=rows.slice(page*recordsSize,(page+1)*recordsSize);
  const height=257+52*Math.max(1,entries.length),top=28;
  b.paint(c=>{
    heading(c,'운동 기록',960,'곡별 최고 합계  '+totalScore(p),top);
    text(c,'곡',50,top+151,28,C.edge);
    const difficultyX=420,gradeX=531,scoreRight=760,scoreWidth=182;
    text(c,'난이도',difficultyX,top+151,28,C.edge,'center');
    text(c,'등급',gradeX,top+151,28,C.edge,'center');
    text(c,'최고 점수',scoreRight,top+151,28,C.edge,'right');
    text(c,'최근 플레이',912,top+151,28,C.edge,'right');
    rule(c,48,top+166,864);
    entries.forEach((row,i)=>{
      const best=row.best,y=top+208+i*52,title=best?.run?.title??p.recent.find(r=>r.songId===row.songId)?.title??row.songId;
      const date=row.lastPlayedAt?new Date(row.lastPlayedAt).toLocaleDateString('ko-KR',{month:'numeric',day:'numeric'}):'—';
      text(c,ellipsis(c,title,302,30,650),50,y,30);
      text(c,modes[row.mode??'boxing'].title+' · '+labels[row.difficulty],difficultyX,y,20,C.edge,'center');
      rank(c,best?.run?.rank??'—',gradeX,y);
      text(c,best?best.score.toLocaleString()+'점':'—',scoreRight,y,31,C.cream,'right',scoreWidth);
      text(c,date,912,y,28,C.edge,'right');
      rule(c,50,y+13,862);
    });
    if(!rows.length)text(c,'첫 곡을 마치면 기록이 쌓여요.',480,top+220,37,C.edge,'center');
    const y=top+height-70;
    button(b,c,'back','곡 선택',{x:48,y,w:187,h:52},false,true,31);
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
export function drawAward(b:Board,p:Progress,s:MilestoneStage,step:number,count:number,unlock:boolean,hasArt:boolean){
  b.paint(c=>{
    const width=b.surface.w, mid=width/2;
    heading(c,unlock?'마일스톤 해금':'마일스톤',width,unlock?step+1+' / '+count:earnedOn(p,s));
    if(!hasArt)drawMedal(c,s,p.unlocked[s.id]??s.level,mid-220,139,440,440,true);
    text(c,s.title,mid,651,52,metals[s.grade-1],'center',width-140);
    text(c,s.description,mid,698,36,C.cream,'center');
    button(b,c,unlock?'awardNext':'gallery',unlock?'다음으로':'돌아가기',{x:mid-144,y:727,w:288,h:62},true,true,36,true);
  },JSON.stringify(['award',p.updatedAt,s.id,s.level,step,count,unlock,hasArt]));
}
