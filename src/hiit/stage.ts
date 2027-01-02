import * as T from 'three';
import {drawMedal} from '../flow/achievements';
import type {MilestoneStage} from '../progress';
import {plate,Panel,fitted,text} from './panel';
import {Digits} from './blocks';
import type {Exercise} from './routine';
import type {RoundResult} from './session';

export const COACH_Z=-2.10,PODIUM=.14;
/** The low round step the coach stands on, with her soft shadow painted in. */
export function podium(parent:T.Object3D){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const c=canvas.getContext('2d')!,g=c.createRadialGradient(256,256,20,256,256,256);
  g.addColorStop(0,'#10151f');g.addColorStop(.34,'#1b2332');g.addColorStop(.62,'#2b3548');g.addColorStop(1,'#323d52');c.fillStyle=g;c.fillRect(0,0,512,512);
  for(const [r,w,color] of [[236,9,'#c79a56'],[206,2,'#4a5872'],[128,2,'#3a465d']] as const){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(256,256,r,0,Math.PI*2);c.stroke();}
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  const profile=[[.90,0],[.90,PODIUM-.03],[.875,PODIUM],[0,PODIUM]].map(([x,y])=>new T.Vector2(x,y)),geometry=new T.LatheGeometry(profile,48);
  const p=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');for(let i=0;i<p.count;i++)uv.setXY(i,.5+p.getX(i)/1.8*.995,.5-p.getZ(i)/1.8*.995);
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({map,toneMapped:false,fog:false,side:T.DoubleSide}));mesh.name='hiit-podium';mesh.position.z=COACH_Z;parent.add(mesh);return mesh;
}
/** A column of light that covers the change from one coach to the next. */
export class Beam {
  readonly mesh:T.Mesh<T.CylinderGeometry,T.ShaderMaterial>;private t=1;
  constructor(parent:T.Object3D){
    this.mesh=new T.Mesh(new T.CylinderGeometry(.74,.74,2.6,40,1,true),new T.ShaderMaterial({uniforms:{amount:{value:0},color:{value:new T.Color('#bfe8ff')}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false,
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform float amount;uniform vec3 color;varying vec2 vUv;void main(){float lines=.55+.45*sin(vUv.x*150.+vUv.y*3.);float a=amount*(1.-vUv.y)*(.35+.65*lines)*smoothstep(0.,.04,vUv.y);gl_FragColor=vec4(color*a,a);}'}));
    this.mesh.position.set(0,PODIUM+1.3,COACH_Z);this.mesh.visible=false;this.mesh.renderOrder=3;parent.add(this.mesh);
  }
  play(color:string){this.t=0;this.mesh.material.uniforms.color.value.set(color);}
  /** 0..1 through the change. The coach is swapped at the brightest moment. */
  update(dt:number){this.t=Math.min(1,this.t+dt/.7);const a=Math.sin(this.t*Math.PI);this.mesh.visible=this.t<1;this.mesh.material.uniforms.amount.value=a*1.5;this.mesh.scale.set(1.12-.2*a,1,1.12-.2*a);return this.t;}
}

const W=3.0,H=.94,INK='#f6f2e8',SOFT='#a9b6c9',GOLD='#ffcf5a',MINT='#5fe3c0';
/** The board above the coach. Its plate is painted between rounds; the numbers on it are drawn from the shared atlas. */
export class Board {
  readonly root=new T.Group();private panel:Panel;private digits:Digits;private demo:Panel;private work:Panel;private rest:Panel;
  constructor(parent:T.Object3D){
    this.root.position.set(0,2.70,-3.15);this.root.rotation.x=.20;parent.add(this.root);this.root.name='hiit-board';
    this.panel=new Panel(this.root,W,H,1536);
    const chip=(label:string,fill:string,ink:string)=>{const p=new Panel(this.root,.42,.13,256);p.mesh.position.set(0,.342,.012);p.mesh.renderOrder=6;p.paint((c,w,h)=>{plate(c,2,2,w-4,h-4,h/2-2,fill);text(c,label,w/2,h/2+2,h*.56,ink,'center','HiitTitle',400);});return p;};
    this.demo=chip('시범','#ffcf5a','#1b1407');this.work=chip('실전','#5fe3c0','#04211a');this.rest=chip('휴식','#a9c4ee','#0d1828');
    this.digits=new Digits(this.root);this.digits.mesh.position.z=.014;
  }
  upload(renderer:T.WebGLRenderer){this.panel.upload(renderer);this.demo.upload(renderer);this.work.upload(renderer);this.rest.upload(renderer);}
  /** `at` counts from 0. The strip at the foot shows the whole workout, the song and the time that is left. */
  round(e:Exercise,at:number,total:number,coach:string,color:string,more:{extra?:boolean;title?:string;left?:number}={}){
    this.panel.paint((c,w,h)=>{
      const u=w/W;plate(c,0,0,w,h,.075*u,'rgba(9,15,26,.90)');c.strokeStyle='rgba(160,185,220,.28)';c.lineWidth=3;c.beginPath();c.roundRect(2,2,w-4,h-4,.073*u);c.stroke();
      const place=more.extra?'하나 더!':`${at+1} / ${total}`,after=more.extra?.42:total>9?.40:.335;
      if(more.extra)text(c,place,.10*u,.137*u,.090*u,GOLD,'left','HiitTitle',400);else text(c,place,.10*u,.135*u,.085*u,SOFT,'left','HiitDigits',600);
      c.fillStyle=color;c.beginPath();c.arc(after*u,.133*u,.022*u,0,Math.PI*2);c.fill();text(c,coach,(after+.04)*u,.137*u,.078*u,INK,'left','HiitText',600);
      fitted(c,e.title,.10*u,.345*u,.185*u,.98*u,INK,'left','HiitTitle',400);
      // Two short lines read faster than one long one.
      const [a,b='']=e.hint.split(/, |\. /);fitted(c,a,.10*u,.535*u,.078*u,.98*u,SOFT);fitted(c,b,.10*u,.645*u,.078*u,.98*u,SOFT);
      c.fillStyle='rgba(160,185,220,.20)';c.fillRect(1.16*u,.12*u,2,.54*u);c.fillRect(1.84*u,.12*u,2,.54*u);
      text(c,e.grid?'타격':'세트',2.02*u,.255*u,.090*u,SOFT);text(c,'점수',2.02*u,.555*u,.090*u,SOFT);
      const wide=2.80/total,now=Math.min(at,total-1);for(let i=0;i<total;i++)plate(c,(.10+wide*i)*u,.735*u,(wide-.016)*u,.022*u,.010*u,i<now||more.extra?color:i===now?GOLD:'rgba(160,185,220,.26)');
      if(more.title)fitted(c,'♪ '+more.title,.10*u,.835*u,.068*u,1.85*u,SOFT);
      if(more.left!==undefined)text(c,more.left<75?'이제 1분 남짓':`약 ${Math.round(more.left/60)}분 남음`,2.90*u,.835*u,.068*u,SOFT,'right');
    });
  }
  numbers(seconds:number,sets:number,score:number,kind:'rest'|'demo'|'work',kcal?:number){
    const demo=kind!=='work';this.demo.mesh.visible=kind==='demo';this.work.mesh.visible=!demo;this.rest.mesh.visible=kind==='rest';
    const s=Math.max(0,Math.ceil(seconds-.001)),late=!demo&&s<=10;
    const lines:Parameters<Digits['set']>[0][number][]=[{text:String(s),x:0,y:-.005,size:.44,color:demo?GOLD:late?'#ff9a7c':INK},
      {text:String(sets),x:1.40,y:.215,size:.24,color:MINT,align:1},{text:score.toLocaleString('en-US'),x:1.40,y:-.085,size:score>=1e5?.17:.21,color:INK,align:1}];
    if(kcal!==undefined)lines.push({text:kcal.toFixed(1)+' kcal',x:0,y:-.237,size:.086,color:MINT,align:0});
    this.digits.set(lines);
    this.digits.mesh.visible=true;
  }
  results(rounds:readonly RoundResult[],total:number,best:number,record:boolean,sum:string,awards:readonly MilestoneStage[]=[]){
    this.demo.mesh.visible=this.work.mesh.visible=this.rest.mesh.visible=false;this.digits.mesh.visible=false;
    this.panel.paint((c,w,h)=>{
      const u=w/W;plate(c,0,0,w,h,.075*u,'rgba(9,15,26,.92)');
      text(c,record?'최고 기록':'오늘의 점수',.12*u,.16*u,.095*u,record?GOLD:SOFT,'left','HiitTitle',400);
      fitted(c,total.toLocaleString('en-US'),.12*u,.385*u,.30*u,.98*u,INK,'left','HiitDigits',700);
      if(awards.length){
        if(!record&&best)fitted(c,'최고 '+best.toLocaleString('en-US'),1.13*u,.16*u,.063*u,.51*u,SOFT,'right');
        text(c,'새 업적',.12*u,.62*u,.073*u,GOLD);
        awards.forEach((stage,i)=>drawMedal(c,stage,stage.level,(.395+i*.193)*u,.529*u,.18*u,.18*u));
      }else text(c,record?'지금까지 가장 높아요':best?`최고 ${best.toLocaleString('en-US')}점`:'미리 보기 점수예요',.12*u,.625*u,.075*u,SOFT);
      fitted(c,sum,.12*u,.80*u,.075*u,1.02*u,SOFT);
      rounds.forEach((r,i)=>{const y=(.135+.165*i)*u;text(c,r.title,1.24*u,y,.080*u,INK);text(c,`${r.sets}세트`,2.24*u,y,.080*u,MINT,'right');text(c,r.score.toLocaleString('en-US'),2.88*u,y,.084*u,INK,'right','HiitDigits',600);});
    });
  }
}

/** A word on a block, for the two choices after the workout. */
export class Choice {
  readonly panel:Panel;private held=0;
  constructor(parent:T.Object3D,readonly label:string,readonly color:string,readonly at:{x:number;y:number;z:number}){
    this.panel=new Panel(parent,.40,.17,512);this.panel.mesh.position.set(at.x,at.y,at.z);this.panel.mesh.rotation.y=Math.atan2(-at.x,-at.z);this.panel.mesh.visible=false;this.paint(0);
  }
  private paint(amount:number){this.panel.paint((c,w,h)=>{plate(c,2,2,w-4,h-4,h*.26,'rgba(9,15,26,.94)');c.save();c.beginPath();c.roundRect(2,2,w-4,h-4,h*.26);c.clip();c.globalAlpha=.55;c.fillStyle=this.color;c.fillRect(0,0,w*amount,h);c.restore();c.strokeStyle=this.color;c.lineWidth=8;c.beginPath();c.roundRect(6,6,w-12,h-12,h*.24);c.stroke();text(c,this.label,w/2,h*.40,h*.38,INK,'center','HiitTitle',400);text(c,'주먹을 대고 있기',w/2,h*.76,h*.155,SOFT,'center');});}
  place(eye:number){this.panel.mesh.position.y=this.at.y*eye;}
  /** True once a fist has rested on it for a moment, so a swinging arm does not choose. */
  update(dt:number,fists:readonly {x:number;y:number;z:number;tracked:boolean}[]){
    const p=this.panel.mesh.position,near=fists.some(f=>f.tracked&&Math.abs(f.x-p.x)<.24&&Math.abs(f.y-p.y)<.13&&Math.abs(f.z-p.z)<.13),was=Math.ceil(this.held*8);
    this.held=near?this.held+dt/.55:0;const now=Math.ceil(this.held*8);if(now!==was)this.paint(Math.min(1,now/8));
    if(this.held<1)return false;this.held=0;this.paint(0);return true;
  }
}
