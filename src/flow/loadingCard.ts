import * as T from 'three';
import { drawCoachCall } from '../menu/coach';
import { Surface, wrap, wrapWords } from '../menu/graphics';
import type { RigCoachId } from '../coach/rig/selection';
import { coachNames } from '../coach/rig/selection';
import type { EnvironmentMeta } from '../environments/types';
import { choiceIcon, titleLines, type ChoiceIcon } from '../menu/quickChoices';
import type { SongConditions } from './songConditions';
import { ink } from './tuning';
import {modeIcon} from '../menu/modeIcon';
import type {GameMode} from '../game/types';
import swordPictureURL from '../objects/swordArt/loading-sabers.webp?url';

export type LoadingChoices = {venue:EnvironmentMeta;mood:SongConditions['mood'];coach:RigCoachId;random:readonly ('venue'|'mood'|'coach')[];mode?:GameMode};
const panelWidth=1.4,panelHeight=1.67,pictureWidth=1.30,pictureHeight=.947;
const width=850,height=1014;
const plane=(w:number,h:number,color:string,order:number)=>{
  const material=new T.MeshBasicMaterial({color,depthTest:false,depthWrite:false,toneMapped:false,fog:false,transparent:true});
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),material);mesh.renderOrder=order;return mesh;
};
export class LoadingCard{
  readonly root=new T.Group();
  readonly call=new T.Group();
  private callPlate=new Surface(540,507,'loading-call',27,1,2,false);
  private base=plane(panelWidth,panelHeight,'#ffffff',5);
  private picture=plane(pictureWidth,pictureHeight,'#162d42',6);
  private placeholder=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  private frame=plane(panelWidth,panelHeight,'#ffffff',7);
  private track=plane(1.18,.013,'#466673',8);
  private fill=plane(1,.013,ink.edge,9);
  private textures=new Map<RigCoachId,T.Texture>();
  private swordPicture?:T.Texture;
  private names?:string[];
  private pictureCoach?:RigCoachId;
  private disposed=false;
  private canvas=document.createElement('canvas');
  private baseMap:T.CanvasTexture;
  private frameMap:T.CanvasTexture;
  private target=0;
  displayed=0;
  private last=0;
  private title='';
  private meta='';
  private choices?:LoadingChoices;
  private chipImages=new Map<string,HTMLImageElement>();
  private chipRequests=new Set<string>();
  constructor(){
    this.root.add(this.base,this.picture,this.frame,this.track,this.fill,this.call);
    this.call.add(this.callPlate.mesh);
    this.call.position.set(-1.33,.11,-.13);
    this.call.rotation.y=.34;
    this.call.scale.setScalar(.80);
    this.callPlate.mesh.material.depthTest=false;
    this.picture.position.y=.31;
    this.placeholder.needsUpdate=true;
    this.picture.material.map=this.placeholder;
    this.track.position.y=this.fill.position.y=-.76;
    this.canvas.width=width;this.canvas.height=height;
    this.frameMap=new T.CanvasTexture(this.canvas);
    const glass=document.createElement('canvas');glass.width=425;glass.height=507;
    const c=glass.getContext('2d')!;c.scale(.5,.5);
    const tint=c.createLinearGradient(0,0,850,1014);
    tint.addColorStop(0,'#102E43b8');tint.addColorStop(.68,'#142C3ff0');tint.addColorStop(1,'#071623f5');
    c.fillStyle=tint;c.fillRect(6,6,width-12,height-12);
    this.baseMap=new T.CanvasTexture(glass);
    for(const map of [this.baseMap,this.frameMap]){map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;}
    this.base.material.map=this.baseMap;this.frame.material.map=this.frameMap;
    this.root.visible=false;
  }
  async preparePicture(coach:RigCoachId,signal:AbortSignal,mode?:GameMode){
    if(mode==='sword'){
      if(this.swordPicture)return;
      try{
        const map=await new T.TextureLoader().loadAsync(swordPictureURL);
        if(this.disposed||signal.aborted){map.dispose();return;}
        this.framePicture(map,.5);
        this.swordPicture=map;
        if(this.root.visible&&this.choices?.mode==='sword')this.setPicture(map);
      }catch{/* Keep the loading panel visible while its picture is unavailable. */}
      return;
    }
    if(this.textures.has(coach))return;
    const base=new URL('assets/loading/',document.baseURI);
    if(!this.names){
      try{
        const response=await fetch(new URL('index.json',base),{signal});
        if(!response.ok)return;
        this.names=await response.json() as string[];
      }catch{return;}
    }
    const preferred=this.names.filter(name=>name.startsWith(coach+'-'));
    const fallback=this.names.filter(name=>!name.startsWith(coach+'-'));
    for(const name of [...preferred,...fallback]){
      if(signal.aborted||this.disposed)return;
      let map:T.Texture<HTMLImageElement>|undefined;
      try{
        map=await new T.TextureLoader().loadAsync(new URL(encodeURIComponent(name),base).href);
        if(this.disposed||signal.aborted){map.dispose();return;}
        this.framePicture(map,.79);
        this.textures.set(coach,map);
        if(this.pictureCoach===coach&&this.root.visible&&this.choices?.mode!=='sword')this.setPicture(map);
        if(this.textures.size>2){
          const stale=this.textures.keys().next().value!;
          this.textures.get(stale)?.dispose();this.textures.delete(stale);
        }
        return;
      }catch{map?.dispose();}
    }
  }
  private framePicture(map:T.Texture<HTMLImageElement>,verticalFocus:number){
    const aspect=map.image.width/map.image.height,crop=pictureWidth/pictureHeight;
    map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
    map.repeat.set(Math.min(1,crop/aspect),Math.min(1,aspect/crop));
    map.offset.set((1-map.repeat.x)/2,(1-map.repeat.y)*verticalFocus);
  }
  private currentPicture(){
    return (this.choices?.mode==='sword'?this.swordPicture:this.pictureCoach?this.textures.get(this.pictureCoach):undefined)??this.placeholder;
  }
  private setPicture(map:T.Texture){
    const material=this.picture.material;
    material.map=map;material.color.set(map===this.placeholder?'#162d42':'#ffffff');
  }
  show(eye:number,title:string,meta:string,choices:LoadingChoices){
    const {coach,venue}=choices;
    this.root.position.set(.17,eye,-2.2);this.fade(1);
    this.pictureCoach=coach;this.title=title;this.meta=meta;this.choices=choices;
    this.setPicture(this.currentPicture());this.paint();
    this.prepareChip(venue.thumb);this.prepareChip('assets/coach/'+coach+'/thumb.webp');
    this.voice(coach,choices.mode==='sword'?'어깨 힘을 빼고 손잡이를 가볍게 쥐세요':'어깨 힘을 빼고 주먹을 가볍게 쥐세요');
    this.target=this.displayed=0;this.last=performance.now();this.tick();
  }
  reveal(){
    this.setPicture(this.currentPicture());
    this.paint();this.fade(1);
  }
  private paint(){
    const c=this.canvas.getContext('2d')!;c.clearRect(0,0,width,height);
    const x=30,y=32,w=790,h=574;
    const vignette=c.createRadialGradient(425,315,216,425,349,466);
    vignette.addColorStop(0,'#07172600');vignette.addColorStop(.65,'#07172616');vignette.addColorStop(1,'#071726a5');
    c.fillStyle=vignette;c.fillRect(x,y,w,h);
    c.strokeStyle='#c2ecfa63';c.lineWidth=2;c.strokeRect(x,y,w,h);
    c.strokeStyle='#80c2dc71';c.strokeRect(6,6,width-12,height-12);
    c.strokeStyle='#a2edfa';c.lineWidth=4;
    for(const [cx,cy,dx,dy] of [[13,13,1,1],[837,13,-1,1],[13,1001,1,-1],[837,1001,-1,-1]]){
      c.beginPath();c.moveTo(cx+46*dx,cy);c.lineTo(cx,cy);c.lineTo(cx,cy+27*dy);c.stroke();
    }
    const text=(value:string,py:number,size:number,color:string)=>{
      c.textBaseline='middle';c.textAlign='center';
      c.font='650 '+size+'px MenuOxanium,MenuNoto,sans-serif';c.fillStyle=color;c.fillText(value,width/2,py,745);
    };
    const full=titleLines(c,this.title,745,49,650);
    const titleSize=full.length>1?42:49;
    const lines=titleSize===49?full:wrap(c,this.title,745,titleSize,2,650);
    lines.forEach((line,i)=>text(line,647+i*43,titleSize,ink.text));
    const metaY=lines.length===1?716:766;
    if(this.choices?.mode==='sword'){
      const meta='듀얼 소드  ·  '+this.meta;
      text(meta,metaY,34,ink.edge);
      modeIcon(c,'sword',width/2-c.measureText(meta).width/2-27,metaY,34,ink.edge);
    }else text(this.meta,metaY,34,ink.edge);
    if(this.choices){
      const {venue,mood,coach,random}=this.choices;
      const chips:[
        'venue'|'mood'|'coach',string,ChoiceIcon,string?
      ][]=[
        ['venue',venue.title,'venue',venue.thumb],
        ['mood',venue.fixedMood?'원래 모습':mood==='day'?'원래 모습':'밤',venue.fixedMood?'lock':mood],
        ['coach',coachNames[coach],'coach','assets/coach/'+coach+'/thumb.webp'],
      ];
      chips.forEach(([kind,label,icon,path],i)=>{
        const x=31+i*266,y=799,w=256,h=120;
        c.beginPath();c.roundRect(x,y,w,h,11);c.fillStyle='#112d42';c.fill();
        c.strokeStyle='#87b7ce99';c.lineWidth=2;c.stroke();
        const image=path&&this.chipImages.get(path);
        if(image){
          c.save();c.beginPath();c.roundRect(x+9,y+26,70,68,6);c.clip();
          const k=Math.max(70/image.width,68/image.height),dw=image.width*k,dh=image.height*k;
          c.drawImage(image,x+44-dw/2,y+60-dh/2,dw,dh);c.restore();
        }else choiceIcon(c,icon,x+43,y+60,59);
        const labels=wrapWords(c,label,w-100,34,2);
        labels.forEach((part,j)=>{
          c.font='700 34px MenuOxanium,MenuNoto,sans-serif';c.textAlign='left';c.textBaseline='middle';c.fillStyle=ink.text;
          c.fillText(part,x+87,y+60+(j-(labels.length-1)/2)*40);
        });
        if(random.includes(kind)){
          c.beginPath();c.roundRect(x+w-45,y-14,38,38,7);c.fillStyle='#092438';c.fill();
          c.strokeStyle=ink.edge;c.lineWidth=1.8;c.stroke();
          choiceIcon(c,'random',x+w-26,y+5,37);
        }
      });
    }
    this.frameMap.needsUpdate=true;
  }
  private prepareChip(path?:string){
    if(!path||this.chipRequests.has(path))return;
    this.chipRequests.add(path);
    const image=new Image();image.fetchPriority='low';image.src=new URL(path,document.baseURI).href;
    void image.decode().then(()=>{
      if(this.disposed)return;
      this.chipImages.set(path,image);
      if(this.root.visible)this.paint();
    }).catch(()=>{});
  }
  voice(coach:RigCoachId,line:string){
    if(!this.callPlate.usePage(coach+'/'+line))this.callPlate.paint(c=>drawCoachCall(c,coach,line,false,35));
  }
  fade(value:number){
    this.root.visible=value>.001;
    this.callPlate.mesh.material.opacity=value;
    for(const mesh of [this.base,this.picture,this.frame,this.track,this.fill])mesh.material.opacity=value;
  }
  complete(){this.target=this.displayed=1;this.tick();}
  progress(v:number){this.target=Math.max(this.target,Math.min(1,v));}
  tick(){
    const now=performance.now();this.displayed=Math.min(this.target,this.displayed+(now-this.last)/700);this.last=now;
    const w=1.18*this.displayed;this.fill.scale.x=Math.max(.0001,w);this.fill.position.x=(w-1.18)/2;
  }
  dispose(){
    this.disposed=true;
    this.callPlate.dispose();
    for(const mesh of [this.base,this.picture,this.frame,this.track,this.fill]){mesh.geometry.dispose();mesh.material.dispose();}
    for(const map of [...this.textures.values(),this.frameMap,this.baseMap,this.placeholder])map.dispose();
    this.swordPicture?.dispose();
  }
}
