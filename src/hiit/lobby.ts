import {levels,levelOf,bestKey,type Intensity} from './intensity';
import {shells,venues,type Shell} from './choices';
import type {Board} from '../menu/boards';
import {C,baseURL,ellipsis,rule,write} from '../menu/graphics';
import type {PartnerPage} from '../menu/types';
import {changes,coaches,coachAsset,lookOf,outfits,type CoachId,type Outfit} from './names';
import {courses,minutesOf,relayOrder,type Partner} from './course';
import {BLOCK_COLORS,drawMark,skinOf,skins,type Skin} from './skins';

/** What stays between visits. `heard` keeps the last songs, so the next set brings others. */
export interface Store {level:Intensity;coach:Partner;outfit:Outfit;skin:Skin;shell:Shell;venue:string;best:Record<string,number>;heard:string[];
  /** The player was here last, so the title opens on this mode again. */
  open?:boolean}
const KEY='vrgym.hiit';
export function readStore(raw:string|null):Store{
  let s:Partial<Store>={};try{s=JSON.parse(raw||'{}')??{};}catch{/* first visit */}
  return {level:levelOf(s.level).id,coach:partners.some(p=>p.id===s.coach)?s.coach!:'relay',outfit:s.outfit==='casual'?'casual':'gym',skin:skinOf(s.skin).id,shell:shells.find(t=>t.id===s.shell)?.id??'random',venue:venues.find(t=>t.id===s.venue)?.id??'random',best:s.best&&typeof s.best==='object'?s.best:{},heard:Array.isArray(s.heard)?s.heard.filter(id=>typeof id==='string'):[],open:s.open===true};
}
export const partners:readonly {id:Partner;name:string;color:string}[]=[...coaches,{id:'relay',name:'이어달리기',color:'#5fe3c0'}];
const load=():Store=>{let raw:string|null=null;try{raw=localStorage.getItem(KEY);}catch{/* private window */}return readStore(raw);};

const W=958,H=794,CARD={w:293,h:156},FACE=119;
const WEAR={x:646,y:603,w:137,h:62};
const cell=(i:number)=>({x:28+i%3*304.5,y:177+Math.floor(i/3)*166,...CARD});
function skinPicker(c:CanvasRenderingContext2D,board:Board,selected:Skin){
  write(c,'표적 스킨',332,54,26,C.edge,'right',120,'',700);
  skins.forEach((skin,i)=>{
    const x=356+i*145,y=15,w=139,h=72,on=selected===skin.id;
    c.save();
    c.fillStyle=on?'#1D5B66':'#123447C0';c.fillRect(x,y,w,h);
    c.strokeStyle=on?'#78E5D2':'#80C4D85A';c.lineWidth=on?4:1.5;c.strokeRect(x+2,y+2,w-4,h-4);
    for(const hand of ['L','R'] as const){
      const cx=x+w/2+(hand==='L'?-31:31),cy=y+h/2,color=BLOCK_COLORS[hand];
      c.fillStyle='#081B28';c.beginPath();c.arc(cx,cy,26,0,Math.PI*2);c.fill();
      c.lineWidth=3;c.strokeStyle=color;c.shadowColor=color;c.shadowBlur=on?8:4;
      if(skin.id==='latin')c.setLineDash([32,5]);
      c.beginPath();c.arc(cx,cy,23.5,0,Math.PI*2);c.stroke();c.setLineDash([]);
      if(skin.id==='core'||skin.id==='korean'){
        c.lineWidth=1.5;c.beginPath();c.arc(cx,cy,skin.id==='core'?13:19.5,0,2*Math.PI);c.stroke();
      }
      c.shadowBlur=0;c.fillStyle=C.cream;drawMark(c,skin[hand],cx,cy,skin.id==='korean'?28:31);
    }
    c.restore();board.mark('partner/skin-'+skin.id,{x,y,w,h});
  });
}
/** The HIIT page of the lobby: the partner is chosen here, and what she wears. */
export class HiitLobby implements PartnerPage {
  readonly title='HIIT';readonly size={w:W,h:H,bounds:{x:8,y:8,w:942,h:778}};readonly store=load();
  changed?:()=>void;
  /** Whose picture stands next to the page: the relay begins with its first coach. */
  get portrait(){return baseURL(coachAsset(this.look(this.face)+'.webp'));}
  get face(){return this.partner==='relay'?relayOrder[0]:this.partner;}
  /** Called for every new choice, and when the page opens or closes. */
  chosen?:()=>void;
  private faces=new Map<string,HTMLImageElement>();private notice='';private bad=false;private asked=new Set<string>();
  readonly startable=true;
  get level(){return this.store.level;}
  get partner(){return this.store.coach;}
  get outfit(){return this.store.outfit;}
  /** The player chose this mode, on the title or in the lobby. */
  get opened(){return this.store.open===true;}
  /** What the loading card says. */
  get card(){const id=this.partner;return {title:partners.find(p=>p.id===id)!.name,detail:`${levelOf(this.level).name} · ${courses[id].order.length}라운드 · 약 ${minutesOf(id,this.level)}분`};}
  keep(){try{localStorage.setItem(KEY,JSON.stringify(this.store));}catch{/* private window */}}
  say(text:string,bad=false){if(this.notice===text&&this.bad===bad)return;this.notice=text;this.bad=bad;this.changed?.();}
  open(shown:boolean){this.store.open=shown;this.keep();this.chosen?.();}
  /** Changing the targets never reloads the coach or restarts the voice sample. */
  choose(id:string){
    const level=levels.find(l=>id==='intensity-'+l.id);
    if(level){
      if(this.level===level.id)return;
      this.store.level=level.id;this.notice='';this.keep();this.changed?.();this.chosen?.();return;
    }
    const change=/^(shell|venue)-(prev|next)$/.exec(id);
    if(change){
      const key=change[1] as 'shell'|'venue',items=key==='shell'?shells:venues;
      const i=items.findIndex(item=>item.id===this.store[key]);
      const index=(i+(change[2]==='next'?1:-1)+items.length)%items.length;
      if(key==='shell')this.store.shell=shells[index].id;else this.store.venue=venues[index].id;
      this.keep();this.changed?.();return;
    }
    const skin=skins.find(s=>id==='skin-'+s.id);
    if(skin){if(skin.id!==this.store.skin){this.store.skin=skin.id;this.keep();this.changed?.();}return;}
    const wear=outfits.find(o=>o.id===id);
    if(wear){if(wear.id===this.store.outfit)return;this.store.outfit=wear.id;this.notice='';this.keep();this.portraits();this.changed?.();this.chosen?.();return;}
    if(id==='random'){
      const pool=coaches.filter(c=>c.id!==this.store.coach);
      id=pool[Math.floor(Math.random()*pool.length)].id;
    }
    const next=partners.find(p=>p.id===id);if(!next||next.id===this.store.coach)return;
    this.store.coach=next.id;this.notice='';this.keep();this.changed?.();this.chosen?.();
  }
  private look(id:Partner){return id==='relay'?id:lookOf(id as CoachId,this.store.outfit);}
  private portraits(){
    for(const {id} of partners){
      if(id==='relay')continue;
      const look=this.look(id);if(this.asked.has(look))continue;this.asked.add(look);
      const image=new Image();image.src=baseURL(coachAsset(look+'.webp'));void image.decode().then(()=>{this.faces.set(look,image);this.changed?.();},()=>{/* The name is enough. */});
    }
  }
  draw(board:Board){
    this.portraits();
    const {coach,best,outfit}=this.store,fixed=coach!=='relay'&&!changes(coach);
    board.paint(c=>{
      write(c,'HIIT',36,53,48,C.cream,'left',undefined,'',750);
      skinPicker(c,board,this.store.skin);
      rule(c,28,94,902);
      write(c,'운동 강도',32,135,27,C.edge,'left',121,'',700);
      levels.forEach((level,i)=>{
        const x=164+i*139,y=104,w=132,h=61,on=level.id===this.level;
        c.fillStyle=on?'#78E5D2':'#153747';c.fillRect(x,y,w,h);
        write(c,level.name,x+w/2,y+h/2+1,29,on?'#072330':C.cream,'center',w-8,'',on?800:650);
        board.mark('partner/intensity-'+level.id,{x,y,w,h});
      });
      write(c,levelOf(this.level).note,926,135,25,C.edge,'right',340);
      partners.forEach((p,i)=>{
        const relay=p.id==='relay',on=p.id===coach,face=this.faces.get(this.look(p.id));
        const {x,y,w,h}=relay?{x:28,y:509,w:598,h:76}:cell(i),photo=relay?82:FACE,left=x+photo+14,room=w-photo-24;
        c.fillStyle=on?'#1D5B66':'#123447C0';c.fillRect(x,y,w,h);
        c.fillStyle=p.color+(on?'59':'2E');c.fillRect(x,y,photo,h);
        if(relay){
          coaches.forEach(({id},n)=>{
            const portrait=this.faces.get(this.look(id));if(!portrait)return;
            const k=portrait.width;
            c.drawImage(portrait,0,k*.06,k,k*1.3,x+n%3*28,y+Math.floor(n/3)*38,27,37);
          });
        }else if(face){const k=Math.max(photo/face.width,h/face.height),dw=face.width*k,dh=face.height*k;c.save();c.beginPath();c.rect(x,y,photo,h);c.clip();c.drawImage(face,x+(photo-dw)/2,y+(h-dh)/2,dw,dh);c.restore();}
        write(c,p.name,left,y+(relay?39:26),30,C.cream,'left',room,'',750);
        write(c,`약 ${minutesOf(p.id,this.level)}분`,left+(relay?157:0),y+(relay?39:65),30,on?C.mint:C.cream,'left',room,'',700);
        write(c,`${courses[p.id].order.length}라운드`,left+(relay?275:0),y+(relay?39:99),24,C.lavender,'left',room);
        const record=best[bestKey(p.id,this.level)];
        if(record){
          write(c,'최고',relay?x+w-63:left,y+(relay?22:132),21,C.edge);
          write(c,record.toLocaleString('en-US'),left+room,y+(relay?52:132),23,C.cream,'right',room-46,'',700);
        }
        c.strokeStyle=on?'#78E5D2':'#80C4D85A';c.lineWidth=on?6:1.5;c.strokeRect(x+(on?3:1),y+(on?3:1),w-(on?6:2),h-(on?6:2));
        board.mark('partner/'+p.id,{x,y,w,h});
      });
      const shuffle={x:637,y:509,w:293,h:76};
      c.fillStyle='#1D465A';c.fillRect(shuffle.x,shuffle.y,shuffle.w,shuffle.h);
      write(c,'무작위 코치 뽑기',784,548,28,C.cream,'center',265,'',700);
      board.mark('partner/random',shuffle);
      write(c,this.notice||ellipsis(c,courses[coach].note,590,30,650),36,634,30,this.bad?C.coral:C.cream,'left',590,'',650);
      for(const key of ['shell','venue'] as const){
        const isShape=key==='shell',x=isShape?28:446,w=isShape?402:484,y=680,h=65;
        const options=isShape?shells:venues,current=options.find(item=>item.id===this.store[key])!;
        c.fillStyle='#123447E0';c.fillRect(x,y,w,h);
        write(c,isShape?'기물':'장소',x+78,y+34,26,C.edge,'left',60);
        write(c,current.title,x+w*.57,y+34,29,C.cream,'center',w-222,'',750);
        for(const dir of ['prev','next'] as const){
          const side=dir==='prev'?-1:1,start=side<0?x:x+w-66,cx=start+33;
          c.fillStyle='#1D5B66';c.fillRect(start,y,66,h);
          c.beginPath();c.moveTo(cx-side*5,y+20);c.lineTo(cx+side*7,y+32);c.lineTo(cx-side*5,y+44);
          c.lineWidth=5;c.strokeStyle=C.mint;c.stroke();
          board.mark('partner/'+key+'-'+dir,{x:start,y,w:66,h});
        }
      }
      write(c,'시범을 보고 따라 해요. B나 Y를 길게 누르면 멈춰요.',36,768,23,C.edge,'left',895);
      outfits.forEach((o,i)=>{
        const r={...WEAR,x:WEAR.x+i*(WEAR.w+2)},on=!fixed&&o.id===outfit;
        c.fillStyle=on?'#1D5B66':'#123447C0';c.fillRect(r.x,r.y,r.w,r.h);c.strokeStyle=on?'#78E5D2':'#80C4D85A';c.lineWidth=on?4:1.5;c.strokeRect(r.x+2,r.y+2,r.w-4,r.h-4);
        write(c,o.name,r.x+r.w/2,r.y+r.h/2+1,28,fixed?C.lavender:C.cream,'center',r.w-12,'',on?750:600);
        if(!fixed)board.mark('partner/'+o.id,r);
      });
    },['partner-page',coach,outfit,this.level,this.store.skin,this.store.shell,this.store.venue,this.notice,this.faces.size,best[bestKey(coach,this.level)]??0].join('/'));
  }
}
