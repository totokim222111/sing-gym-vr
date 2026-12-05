import * as T from 'three';
import type { SkinHud, HudState } from '../types';
import type { VoiceCaption } from '../../coach/voice/director';
import { voiceExpression } from '../../coach/voice/rig';
import { speechLines } from '../../menu/speech';
import { fontsReady, PALETTE } from './common';

/** Every panel is unlit and uploaded only when its content changes. 2048px/m. */
export class Board {
  readonly canvas=document.createElement('canvas');readonly c:CanvasRenderingContext2D;
  readonly texture:T.CanvasTexture;readonly mesh:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
  private text='';
  constructor(readonly width:number,readonly height:number) {
    this.canvas.width=Math.ceil(width*2048);this.canvas.height=Math.ceil(height*2048);this.c=this.canvas.getContext('2d')!;
    this.texture=new T.CanvasTexture(this.canvas);this.texture.colorSpace=T.SRGBColorSpace;
    this.mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:this.texture,transparent:true,depthWrite:false,toneMapped:false,fog:false}));
    this.mesh.renderOrder=10;
  }
  paint(draw:(c:CanvasRenderingContext2D,w:number,h:number)=>void) {const c=this.c;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.canvas.width,this.canvas.height);const k=this.canvas.width/1000;c.scale(k,k);draw(c,1000,this.canvas.height/k);this.texture.needsUpdate=true;}
  draw(text:string){if(text===this.text)return;this.text=text;this.paint((c,w,h)=>{sticker(c,8,8,w-24,h-24);c.fillStyle=PALETTE.cream;c.textAlign='center';c.textBaseline='middle';const lines=text.split('\n'),size=Math.min(58,(h-60)/(lines.length*1.45));c.font=`${size}px Jua`;for(let i=0;i<lines.length;i++)c.fillText(lines[i],w/2,35+(h-70)*(i+.5)/lines.length,w-60);});}
}
function rounded(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,color:string){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
function sticker(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){rounded(c,x+6,y+6,w,h,h*.12,'#191c35');rounded(c,x,y,w,h,h*.12,PALETTE.navy);c.strokeStyle='#fff7e8';c.lineWidth=8;c.beginPath();c.roundRect(x+12,y+12,w-24,h-24,h*.10);c.stroke();}
function text(c:CanvasRenderingContext2D,value:string,x:number,y:number,size:number,color:string,font='Fredoka',weight=700){c.font=`${weight} ${size}px ${font}`;c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.fillText(value,x,y);}

export class Hud implements SkinHud {
  readonly ready:Promise<void>;
  private left=new T.Group();private right=new T.Group();
  private score=new Board(.66,.25);private portrait=new Board(.30,.36);private bubble=new Board(.57,.28);
  private combo=new Board(.48,.24);private meter=new Board(.18,.53);private info=new Board(1.6,1.08);
  private images=new Map<string,HTMLImageElement>();private expression='deadpan';
  private caption?:VoiceCaption;private bubbleAt=-100;private comboAt=-100;private shakeAt=-100;private now=0;
  private lastScore=-1;private lastCombo=-1;private lastProgress=-1;private powerAt=-100;private powerValue=0;private peak=0;private peakAt=-100;private peakTick=-1;private powerTick=-1;
  constructor(stage:T.Group) {
    stage.add(this.left,this.right,this.info.mesh);this.left.add(this.score.mesh,this.portrait.mesh,this.bubble.mesh);this.right.add(this.combo.mesh,this.meter.mesh);
    this.score.mesh.position.y=.12;this.portrait.mesh.position.set(-.12,-.23,.005);this.bubble.mesh.position.set(.30,-.18,.015);this.bubble.mesh.visible=false;
    this.combo.mesh.position.y=.13;this.meter.mesh.position.set(0,-.26,0);this.combo.mesh.visible=false;
    this.ready=Promise.all([fontsReady,...['deadpan','smug','delight','shock','apology'].map(expression=>new Promise<void>((resolve,reject)=>{const image=new Image();image.onload=()=>{this.images.set(expression,image);resolve();};image.onerror=()=>reject(new Error(`초상화 읽기 실패: ${expression}`));image.src=new URL(`assets/coach/chatjip/chibi/expr/${expression}.png`,document.baseURI).href;}))]).then(()=>{this.drawPortrait();this.lastScore=-1;});
    this.playing(false);
  }
  place(eye:number,sword=false){
    const x=sword?1.61:.95,d=sword?2.06:1.55;
    this.left.position.set(-x,eye+(sword?.48:-.15),-d);this.right.position.set(x,eye+(sword?.20:-.15),-d);
    this.left.rotation.y=Math.atan2(x,d);this.right.rotation.y=-Math.atan2(x,d);this.info.mesh.position.set(0,eye-.12,-2.2);
  }
  playing(value:boolean){this.left.visible=value;this.right.visible=value;this.info.mesh.visible=!value;}
  panel(value:string,visible=true){this.info.mesh.visible=visible;if(value)this.info.draw(value);}
  state(s:HudState){
    const progress=Math.floor(s.progress*250);
    if(s.score!==this.lastScore||s.combo!==this.lastCombo||progress!==this.lastProgress){this.score.paint((c,w,h)=>{
      sticker(c,12,10,750,h-54);text(c,'SCORE',390,65,41,PALETTE.yellow);text(c,Math.round(s.score).toLocaleString('en-US'),390,166,105,PALETTE.cream);
      rounded(c,790,65,195,160,80,PALETTE.yellow);text(c,`×${s.multiplier}`,886,148,65,PALETTE.navy);
      rounded(c,30,h-34,710,18,9,'#191c35');if(progress)rounded(c,30,h-34,710*progress/250,18,9,PALETTE.mint);
    });this.lastScore=s.score;this.lastProgress=progress;}
    if(s.combo!==this.lastCombo){if(s.combo>this.lastCombo){this.comboAt=this.now;if([10,25,50,100].includes(s.combo))this.shakeAt=this.now;}
      this.combo.mesh.visible=s.combo>=5;this.combo.paint((c,w,h)=>{const color=s.combo>=50?PALETTE.coral:s.combo>=25?PALETTE.yellow:'#ffffff';c.font='700 320px Fredoka';c.textAlign='center';c.textBaseline='middle';c.strokeStyle=PALETTE.navy;c.lineWidth=20;c.lineJoin='round';c.strokeText(String(s.combo),w/2,190);c.fillStyle=color;c.fillText(String(s.combo),w/2,190);text(c,'COMBO',w/2,425,62,PALETTE.navy);});this.lastCombo=s.combo;
    }
  }
  private drawPortrait(){this.portrait.paint((c,w,h)=>{const cx=w/2,cy=460,r=425;c.fillStyle=PALETTE.yellow;c.beginPath();c.arc(cx,cy,r+18,0,Math.PI*2);c.fill();c.fillStyle=PALETTE.navy;c.beginPath();c.arc(cx,cy,r+5,0,Math.PI*2);c.fill();c.save();c.beginPath();c.arc(cx,cy,r-30,0,Math.PI*2);c.clip();c.fillStyle='#fff';c.fillRect(0,0,w,h);const image=this.images.get(this.expression);if(image){const scale=(r*2-50)/image.height;c.drawImage(image,cx-image.width*scale/2,cy-r+25,image.width*scale,image.height*scale);}c.restore();rounded(c,235,940,530,150,75,PALETTE.navy);text(c,'지피짱',500,1018,84,PALETTE.cream,'Jua',400);});}
  coach(caption:VoiceCaption,time:number){this.caption=caption;this.bubbleAt=time;this.expression=voiceExpression(caption);this.drawPortrait();this.bubble.mesh.visible=true;this.bubble.paint((c,w,h)=>{
    rounded(c,15,15,w-35,h-55,50,'#fff');c.strokeStyle=PALETTE.navy;c.lineWidth=6;c.beginPath();c.roundRect(15,15,w-35,h-55,50);c.stroke();c.fillStyle='#fff';c.beginPath();c.moveTo(50,h-80);c.lineTo(7,h-10);c.lineTo(145,h-55);c.fill();c.stroke();
    c.font='400 64px Jua, sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle=PALETTE.navy;
    const lines=speechLines(caption.text,w-95,value=>c.measureText(value).width);
    lines.forEach((line,i)=>c.fillText(line,w/2+20,(h-45)*(i+.5)/lines.length,w-95));
  });}
  power(fraction:number,time:number){this.powerValue=Math.min(1,Math.max(0,fraction));if(time-this.peakAt>1.2||this.powerValue>=this.peak){this.peak=this.powerValue;this.peakAt=time;}this.powerAt=time;}
  update(time:number){this.now=time;const a=time-this.comboAt;this.combo.mesh.scale.setScalar(1+(a<.22?.12*Math.sin(Math.PI*a/.22):0));
    const shake=time-this.shakeAt;this.score.mesh.rotation.z=shake<.25?Math.sin(shake*95)*.025*(1-shake/.25):0;this.combo.mesh.rotation.z=shake<.3?Math.sin(shake*85)*.04*(1-shake/.3):0;
    const age=time-this.bubbleAt;this.portrait.mesh.position.y=-.23+Math.sin(time*2)*.01;this.portrait.mesh.scale.setScalar(1+(age<.28?.12*Math.sin(Math.PI*age/.28):0));this.bubble.mesh.visible=this.caption?.playing()??false;
    const pa=time-this.powerAt,value=this.powerValue*(pa<.06?Math.max(0,pa)/.06:Math.max(0,1-(pa-.06)/.8));const tick=Math.round(value*100);
    const heldPeak=Math.max(value,this.peak*Math.max(0,1-Math.max(0,time-this.peakAt-1.2)/.8)),peakTick=Math.round(heldPeak*100);
    if(tick!==this.powerTick||peakTick!==this.peakTick){this.powerTick=tick;this.peakTick=peakTick;this.meter.paint((c,w,h)=>{sticker(c,80,10,w-160,h-25);text(c,'POWER',w/2,150,110,PALETTE.yellow);text(c,String(tick),w/2,430,190,PALETTE.cream);
      rounded(c,310,650,380,1950,190,'#191c35');for(let i=0;i<12;i++){const on=tick>=i*100/12+1;rounded(c,350,2430-i*146,300,118,40,on?(i<5?PALETTE.mint:i<9?PALETTE.yellow:PALETTE.coral):'#43465f');}
      c.strokeStyle='#fff';c.lineWidth=16;const y=2540-heldPeak*1750;c.beginPath();c.moveTo(280,y);c.lineTo(720,y);c.stroke();
    });}
  }
  reset(){this.caption=undefined;this.lastScore=this.lastCombo=this.lastProgress=-1;this.powerAt=this.comboAt=this.shakeAt=-100;this.powerValue=this.peak=0;this.bubble.mesh.visible=false;}
}
