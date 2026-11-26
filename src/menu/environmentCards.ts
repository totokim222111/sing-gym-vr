import type { MenuSettings } from './types';
import type { EnvironmentMeta } from '../environments/types';
import { environments } from '../environments/catalog';
import { Board,button } from './boards';
import { C,baseURL,ellipsis,rule,write } from './graphics';

export const environmentPageSize=5;
const randomEntry:EnvironmentMeta={id:'random',title:'무작위',description:'곡을 시작할 때 장소를 고릅니다.'};
export class EnvironmentCards {
  private images=new Map<string,HTMLImageElement>();
  private pages=new Map<number,Promise<void[]>>();
  readonly options:readonly EnvironmentMeta[]=[randomEntry,...environments];
  private page(index:number){return this.options.slice(index*environmentPageSize,(index+1)*environmentPageSize);}
  prepare(index:number){
    const pending=this.pages.get(index);
    if(pending)return pending;
    const load=Promise.all(this.page(index).map(async entry=>{
      if(!entry.thumb)return;
      const image=new Image();
      image.src=baseURL(entry.thumb);
      try{await image.decode();this.images.set(entry.id,image);}catch{/* Keep the environment selectable. */}
    }));
    this.pages.set(index,load);
    return load;
  }
  draw(b:Board,profile:MenuSettings,page:number){
    const pages=Math.ceil(this.options.length/environmentPageSize);
    b.paint(c=>{
      write(c,'장소 선택',48,65,46,C.cream);
      button(b,c,'environmentBack','돌아가기',{x:585,y:42,w:164,h:46},false,true,28);
      rule(c,48,102,702);
      this.page(page).forEach((entry,i)=>{
        const w=i<3?224:345, x=i<3?48+i*237:48+(i-3)*357;
        const y=i<3?119:291,h=153;
        const active=entry.id===profile.environment,image=this.images.get(entry.id);
        c.fillStyle='#123447B0';c.fillRect(x,y,w,h);
        if(image){
          const k=Math.max(w/image.width,111/image.height);
          const dw=image.width*k,dh=image.height*k;
          c.save();c.beginPath();c.rect(x,y,w,111);c.clip();
          c.drawImage(image,x+(w-dw)/2,y+(111-dh)/2,dw,dh);c.restore();
        }else if(entry.id==='random'){
          const beam=c.createLinearGradient(x,y,x+w,y+111);
          beam.addColorStop(0,'#15384f');beam.addColorStop(1,'#0a1a30');
          c.fillStyle=beam;c.fillRect(x,y,w,111);
          c.strokeStyle='#b2f0fa';c.lineWidth=3;c.lineJoin='round';c.lineCap='round';
          for(const direction of [1,-1]){
            const cx=x+w/2,cy=y+56,ex=cx+30,ey=cy+direction*17;
            c.beginPath();c.moveTo(cx-33,cy-direction*17);c.lineTo(cx-15,cy-direction*17);
            c.lineTo(cx+15,ey);c.lineTo(ex,ey);c.lineTo(ex-6,ey-6);
            c.moveTo(ex,ey);c.lineTo(ex-6,ey+6);c.stroke();
          }
        }
        if(active){c.fillStyle=C.edge;c.fillRect(x,y+111,w,42);}
        c.strokeStyle=active?'#63f0ff':'#80c4d87a';c.lineWidth=active?6:1;
        c.strokeRect(x+3,y+3,w-6,h-6);
        write(c,ellipsis(c,entry.title,w-20,28),x+w/2,y+132,28,active?C.navy:C.cream,'center',w-20,'',700);
        b.mark('environment/'+entry.id,{x,y,w,h});
      });
      button(b,c,'environmentPage/-1','‹',{x:272,y:464,w:66,h:45},false,page>0,33);
      write(c,page+1+' / '+pages,400,486,28,C.edge,'center');
      button(b,c,'environmentPage/1','›',{x:462,y:464,w:66,h:45},false,page+1<pages,33);
    },`environments/${page}/${profile.environment}/${this.page(page).filter(entry=>this.images.has(entry.id)).length}`);
  }
}
