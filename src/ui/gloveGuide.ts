import {
  CapsuleGeometry, CanvasTexture, CylinderGeometry, EdgesGeometry, Group,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry,
  SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3, type BufferGeometry,
} from 'three';
import { gloveCalibrationRows } from '../menu/settings';
import type { MenuSettings } from '../menu/types';

const font='system-ui, "Malgun Gothic", sans-serif';
const cream='#f4f5ee', muted='#a9bbc8', mint='#88e9d1';

export class GloveGuide {
  readonly mesh:Mesh<PlaneGeometry,MeshBasicMaterial>;
  private readonly canvas=document.createElement('canvas');
  private readonly context=this.canvas.getContext('2d')!;
  private readonly texture=new CanvasTexture(this.canvas);
  private last='';

  constructor(){
    this.canvas.width=1024;
    this.canvas.height=544;
    this.texture.colorSpace=SRGBColorSpace;
    this.mesh=new Mesh(new PlaneGeometry(1.45,.77),new MeshBasicMaterial({
      map:this.texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    }));
    this.mesh.name='glove-calibration-panel';
    this.mesh.layers.set(4);
    this.mesh.renderOrder=20;
    this.mesh.visible=false;
  }

  place(head:Vector3,forward:Vector3){
    const yaw=Math.atan2(-forward.x,-forward.z);
    this.mesh.position.set(head.x-1.85*Math.sin(yaw),head.y+.09,head.z-1.85*Math.cos(yaw));
    this.mesh.rotation.y=yaw;
  }

  draw(settings:MenuSettings,selected:number,hand:number,practice:boolean){
    const rows=gloveCalibrationRows(settings,hand);
    const values=rows.map(row=>'format' in row?row.format(settings):'');
    const key=JSON.stringify([values,selected,hand,practice]);
    if(key===this.last)return;
    this.last=key;
    const c=this.context;
    const text=(value:string,x:number,y:number,size:number,color:string,align:CanvasTextAlign='left',weight=600)=>{
      c.font=`${weight} ${size}px ${font}`;
      c.textBaseline='middle';
      c.textAlign=align;
      c.fillStyle=color;
      c.fillText(value,x,y);
    };
    const box=(x:number,y:number,w:number,h:number,r:number,color:string)=>{
      c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
    };
    c.clearRect(0,0,1024,544);
    box(0,0,1024,544,27,'#10232f');
    text('글러브 맞추기',44,59,47,cream,'left',750);
    text(`조이스틱 기준 · ${settings.separateHands?(hand===0?'왼손 조정 중':'오른손 조정 중'):'양손 공통'}`,980,64,29,mint,'right');
    rows.forEach((row,i)=>{
      const x=(i>=3&&i<=5)||i===7?526:44;
      const y=i<6?117+(i%3)*70:336;
      box(x,y,454,58,12,i===selected?'#245d62':'#192f3f');
      if(i===selected)box(x,y+12,5,34,3,mint);
      text(row.label,x+20,y+31,31,cream);
      text(values[i],x+434,y+31,32,i===selected?'#baffea':mint,'right');
    });
    const change=selected===7?'오른쪽 스틱 ← → 초기화':'오른쪽 스틱 ← → 값 조정';
    text(`A/X 다음 항목   ·   ${change}${settings.separateHands?'   ·   왼쪽 스틱 ← → 손 선택':''}`,44,450,25,cream);
    text(practice?'앞 구슬로 연습 · 트리거 시작':'트리거 또는 B/Y 돌아가기',44,500,25,muted);
    text('노란 점 타격 위치',980,500,25,muted,'right');
    this.texture.needsUpdate=true;
  }
}

export type AlignmentNotice=''|'saved'|'limit';
const alignmentActions=['되돌리기','기본값으로','완료'];

export class TriggerAlignGuide {
  readonly mesh:Mesh<PlaneGeometry,MeshBasicMaterial>;
  private readonly canvas=document.createElement('canvas');
  private readonly context=this.canvas.getContext('2d')!;
  private readonly texture=new CanvasTexture(this.canvas);
  private previousSword?:boolean;
  private previousFocus?:number;
  private previousHand?:number;
  private previousUndo?:boolean;
  private previousNotice?:AlignmentNotice;

  constructor(){
    this.canvas.width=1024;
    this.canvas.height=408;
    this.texture.colorSpace=SRGBColorSpace;
    this.mesh=new Mesh(new PlaneGeometry(1.45,.578),new MeshBasicMaterial({
      map:this.texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    }));
    this.mesh.name='trigger-alignment-panel';
    this.mesh.layers.set(4);
    this.mesh.renderOrder=20;
    this.mesh.visible=false;
  }

  draw(sword:boolean,focus:number,hand:number,undo:boolean,notice:AlignmentNotice){
    if(sword===this.previousSword&&focus===this.previousFocus&&hand===this.previousHand&&
      undo===this.previousUndo&&notice===this.previousNotice)return;
    this.previousSword=sword;this.previousFocus=focus;this.previousHand=hand;
    this.previousUndo=undo;this.previousNotice=notice;
    const c=this.context;
    const text=(value:string,x:number,y:number,size:number,color:string,align:CanvasTextAlign='left',weight=600)=>{
      c.font=`${weight} ${size}px ${font}`;
      c.textBaseline='middle';c.textAlign=align;c.fillStyle=color;c.fillText(value,x,y);
    };
    const box=(x:number,y:number,w:number,h:number,r:number,color:string)=>{
      c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
    };
    c.clearRect(0,0,1024,408);
    box(0,0,1024,408,27,'#10232f');
    text('트리거로 맞추기',44,57,47,cream,'left',750);
    text(sword?'트리거를 누르고 있는 동안 검이 멈춰요.':'트리거를 누르고 있는 동안 주먹이 멈춰요.',44,124,34,cream);
    text(sword?'손을 손잡이에 겹치고 트리거를 놓으면 저장돼요.':'손을 주먹에 겹치고 트리거를 놓으면 저장돼요.',44,173,34,cream);
    if(hand>=0)text(hand===0?'왼손 고정 중':'오른손 고정 중',44,230,32,mint);
    else if(notice)text(notice==='limit'?'범위를 넘어 한계값으로 맞췄어요.':'양손에 저장했어요.',44,230,32,notice==='limit'?'#ffda9b':mint);
    for(let i=0;i<alignmentActions.length;i++){
      const x=44+i*318,enabled=i===2||hand<0&&(i!==0||undo);
      box(x,270,300,62,12,i===focus?'#245d62':'#192f3f');
      if(i===focus)box(x,283,5,36,3,mint);
      text(alignmentActions[i],x+150,302,32,enabled?cream:muted,'center');
    }
    text('스틱 ← → 항목 선택   ·   A/X 실행   ·   B/Y 돌아가기',44,371,27,muted);
    this.texture.needsUpdate=true;
  }
}

function outline(geometry:BufferGeometry,color:number,opacity:number){
  const mesh=new LineSegments(new EdgesGeometry(geometry,12),
    new LineBasicMaterial({color,transparent:true,opacity,depthTest:false,depthWrite:false,toneMapped:false}));
  geometry.dispose();
  mesh.layers.set(4);
  mesh.renderOrder=11;
  return mesh;
}

/** Grip-space primitives measured from the Touch shell and thumbstick. */
export function controllerOutline(hand:number){
  const mirror=hand===0?1:-1,root=new Group();
  root.name='glove-controller-outline';
  root.visible=false;
  const color=0x9fffea;
  const handle=outline(new CapsuleGeometry(.016,.055,4,12),color,.66);
  handle.scale.z=1.28;
  handle.rotation.x=Math.PI/2;
  handle.position.set(-mirror*.011,0,.030);
  const face=outline(new CapsuleGeometry(.017,.018,3,12),color,.43);
  face.rotation.z=-Math.PI/2;
  face.position.set(mirror*.003,-.006,-.020);
  const ring=outline(new TorusGeometry(.041,.0035,6,32),color,.65);
  ring.position.set(mirror*.008,.019,-.037);
  ring.rotation.x=-.24;
  ring.name='tracking-ring';
  const stick=outline(new CylinderGeometry(.008,.005,.009,12),color,.92);
  stick.position.set(mirror*.005,.013,.005);
  stick.name='thumbstick-outline';
  const dot=new Mesh(new SphereGeometry(.005,12,8),new MeshBasicMaterial({
    color:0xffe19b,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
  }));
  dot.name='glove-hit-point';
  dot.layers.set(4);
  dot.renderOrder=12;
  root.add(handle,face,ring,stick,dot);
  return {root,ring,dot};
}
