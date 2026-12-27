import type {Intensity} from './intensity';
import {Coach} from './coach';
import {coaches,coachAsset,lookOf,type CoachId,type Outfit} from './names';
import {secondsOf,script,type Partner,type Script} from './course';
import {Music,arrange,probe,type Slot,type Track} from './music';
import {CoachVoice,type Situation} from './voice';

/** One whole workout, drawn up before it starts: every round, every spoken line and the songs under it. */
export interface Workout {level:Intensity;partner:Partner;plan:Script[];opening:string;closing:string;slots:Slot[];length:number;needs:Set<string>}
/** Seconds from the last touch to the results. */
export const CLOSING=5;
export const membersOf=(partner:Partner):readonly CoachId[]=>partner==='relay'?coaches.map(c=>c.id):[partner];

/** What a workout needs from the network. Nothing here is heavy for the GPU, so it may run while the lobby is on. */
export class Supplies {
  readonly voice:CoachVoice;readonly music:Music;upcoming?:Workout;playing?:Workout;
  private songs:Track[]=[];private models=new Map<string,Promise<ArrayBuffer>>();private opened?:Promise<void>;private making=0;private gathering=0;private job?:{level:Intensity;partner:Partner;outfit:Outfit;done:Promise<void>};
  constructor(readonly ctx:AudioContext,readonly base:string,private heard:()=>readonly string[]){this.voice=new CoachVoice(ctx,base);this.music=new Music(ctx,base);}
  private open(){
    return this.opened??=Promise.all([this.voice.open(),fetch(this.base+'songs/index.json').then(r=>r.ok?r.json():[]).then(s=>{this.songs=s;},()=>{/* The rounds work without a song too. */}),
      // The boards and blocks are painted once, so their letters must be there first.
      ...([['HiitTitle','jua',undefined],['HiitDigits','oxanium','200 800'],['HiitText','noto-sans-kr','100 900']] as const).map(([name,file,weight])=>new FontFace(name,`url("${this.base}fonts/${file}.woff2")`,weight?{weight}:{}).load().then(f=>{document.fonts.add(f);},()=>{/* The system letters do. */}))])
      .then(()=>{},e=>{this.opened=undefined;throw e;});
  }
  private model(look:string){
    let file=this.models.get(look);
    if(!file){file=fetch(this.base+coachAsset(look+'.glb')).then(r=>{if(!r.ok)throw Error('코치 모델을 받지 못했어요. ('+r.status+')');return r.arrayBuffer();});this.models.set(look,file);file.catch(()=>this.models.delete(look));}
    return file;
  }
  /** The file is let go once the coach stands. */
  async coach(id:CoachId,outfit:Outfit){const look=lookOf(id,outfit),c=await Coach.parse(id,await this.model(look),`${this.base}models/hiit/`);this.models.delete(look);return c;}
  /** Fetches everything for `partner`. `here` names the models that stand in the room already. Asking again while it runs waits for the same work. */
  gather(partner:Partner,outfit:Outfit,here:ReadonlySet<string>=new Set(),level:Intensity='normal'){
    if(this.job?.partner===partner&&this.job.outfit===outfit&&this.job.level===level)return this.job.done;
    // Invalidate a previous choice even if the user switches back while the audio is loading.
    const request=++this.gathering;
    const done=Promise.all([this.open().then(()=>{
      if(request!==this.gathering)return;
      if(this.upcoming?.partner===partner&&this.upcoming.level===level)return;
      return this.renew(partner,level);
    }),...membersOf(partner).map(id=>lookOf(id,outfit)).filter(look=>!here.has(look)).map(look=>this.model(look))]).then(()=>{});
    const job={partner,outfit,done,level};this.job=job;const over=()=>{if(this.job===job)this.job=undefined;};done.then(over,over);return done;
  }
  private compose(partner:Partner,level:Intensity):Workout{
    const {voice}=this;
    const own=script(partner,{
      draw:(c,s)=>voice.draw(c,s as Situation),duration:(c,id)=>voice.duration(c,id),
    },Math.random,recentPatterns(level),level);
    const opening=voice.draw(own[0].coach,'welcome'),closing=voice.draw(own.at(-1)!.coach,'finish'),needs=new Set<string>();
    const lead=Math.max(2.8,voice.duration(own[0].coach,opening)+.7),slots=arrange(own.map((r,i)=>({lead:r.length+(i?0:lead),work:r.seconds})),this.songs,this.heard());
    const need=(c:CoachId,...ids:string[])=>{for(const id of ids)needs.add(c+'/'+id);};
    need(own[0].coach,opening);need(own.at(-1)!.coach,closing);
    own.forEach((r,i)=>{
      if(r.ending)need(own[i-1].coach,r.ending);need(r.coach,...r.lines,r.ten,'count_3','count_2','count_1','count_go',...voice.ids(r.coach,'fix-hand'),...voice.ids(r.coach,'faster'));
      if(r.exercise.id!=='react')need(r.coach,...voice.ids(r.coach,`fix-${r.exercise.id}`));
      if(r.exercise.id==='side'||r.exercise.family==='combo')need(r.coach,...voice.ids(r.coach,'fix-squat'));
      if(r.exercise.family==='combo'||r.exercise.family==='rise')need(r.coach,...voice.ids(r.coach,'fix-side'));
    });
    // One coach brings all her shouts. In the relay each has three rounds, so a hand of them is enough.
    for(const c of new Set(own.map(r=>r.coach)))for(const s of ['push','set'] as const){const all=voice.ids(c,s);need(c,...(partner==='relay'?Array.from({length:Math.min(7,all.length)},()=>voice.draw(c,s)):all));}
    return {partner,level,plan:own,opening,closing,slots,length:lead+secondsOf(own)+CLOSING,needs};
  }
  /** Draws up the next workout and fetches what it needs. The songs are listened to one by one, after the voices. */
  async renew(partner:Partner,level:Intensity='normal'){
    const mine=++this.making,next=this.compose(partner,level),{music}=this;
    this.upcoming=undefined;
    // What is playing now must stay until it is over.
    await this.voice.load([...next.needs,...this.playing?.needs??[]]);if(mine!==this.making)return;
    this.upcoming=next;if(next.slots[0])music.cue(next.slots[0].song);
    void (async()=>{for(const {song} of next.slots){if(mine!==this.making)return;try{Object.assign(song,await probe(this.ctx,music.url(song),song));}catch{/* played as it is */}}})();
  }
  /** Hands over the workout that was drawn up. */
  take(){if(this.upcoming){this.playing=this.upcoming;this.upcoming=undefined;}return this.playing;}
  dispose(){this.gathering++;this.making++;this.voice.stop();void this.voice.load([]);this.voice.output.disconnect();this.music.dispose();this.models.clear();}
}

const HISTORY='vrgym.hiit.patterns';
const historyKey=(level:Intensity)=>level==='normal'?HISTORY:HISTORY+'.'+level;
function recentPatterns(level:Intensity):string[]{
  try{
    const ids=JSON.parse(localStorage.getItem(historyKey(level))??'[]');
    if(Array.isArray(ids))return ids.filter(id=>typeof id==='string').slice(-240);
  }catch{/* disabled or damaged storage */}
  return [];
}
export function rememberPattern(key:string|undefined,level:Intensity='normal'){
  if(!key)return;
  const recent=recentPatterns(level).filter(id=>id!==key);
  try{localStorage.setItem(historyKey(level),JSON.stringify([...recent,key].slice(-240)));}catch{/* private window */}
}
