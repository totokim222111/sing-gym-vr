import * as T from 'three';
import { Builder,C,KoreanPlate } from './geometry';
import { Type3D } from '../../render/type3d';
import type { LastResult } from '../../game/results';
/** All result furniture shares a thick frame; rows upload only on reveal changes. */
export class ResultBoard extends T.Group {
  readonly score=new Type3D(7,.36,C.navy);
  readonly instructions=new KoreanPlate(4.25,.25);
  private canvas=document.createElement('canvas');private texture:T.CanvasTexture;private ctx:CanvasRenderingContext2D;private result?:LastResult;private row=-1;
  constructor(){super();
    new Builder().box(4.5,2.3,.22,C.navy,0,0,-.15,.13).box(4.34,2.14,.07,C.yellow,0,0,-.005,.10).box(4.23,2.03,.035,C.cream,0,0,.04,.08).mesh(this);
    this.canvas.width=1700;this.canvas.height=810;this.ctx=this.canvas.getContext('2d')!;this.texture=new T.CanvasTexture(this.canvas);this.texture.colorSpace=T.SRGBColorSpace;
    const face=new T.Mesh(new T.PlaneGeometry(4.18,1.98),new T.MeshBasicMaterial({map:this.texture,toneMapped:false}));face.position.z=.065;this.add(face,this.score,this.instructions);this.score.position.set(0,.75,.09);this.instructions.position.set(0,-1.36,0);this.instructions.draw('트리거 다시 · 그립 곡 선택 · 스틱 조정');this.visible=false;
  }
  show(result:LastResult){this.result=result;this.row=-1;this.visible=true;}
  reveal(row:number){if(row===this.row||!this.result)return;this.row=row;const r=this.result,c=this.ctx,w=this.canvas.width,h=this.canvas.height;c.fillStyle=C.cream;c.fillRect(0,0,w,h);c.fillStyle=C.navy;c.textAlign='center';c.textBaseline='middle';c.font='70px Jua';
    const b=r.bodySuccess??{squat:0,weave:0,step:0,guard:0};
    const left=[`최대 콤보  ${r.maxCombo}`,`정확도  ${r.accuracy.toFixed(1)}%`,`펀치  ${r.punches}회`,`스쿼트  ${b.squat}회 · 유지 ${(r.squatHoldSeconds??0).toFixed(1)}초`,`위빙  ${b.weave}회 · 스텝 ${b.step}회`,`가드  ${b.guard}타 · 운동 ${r.duration.toFixed(0)}초`];
    const right=[`PERFECT  ${r.counts.PERFECT}`,`GREAT ${r.counts.GREAT} · GOOD ${r.counts.GOOD}`,`WEAK ${r.counts.WEAK} · MISS ${r.counts.MISS}`,`평균 속도  ${r.averageSpeed.toFixed(1)} m/s`,`최고 속도  ${r.maxSpeed.toFixed(1)} m/s`,`${r.calories.toFixed(1)} kcal  (추정치)`];
    for(let i=0;i<Math.min(6,row);i++){c.fillText(left[i],w*.265,h*(.34+i*.105),w*.44);c.fillText(right[i],w*.755,h*(.34+i*.105),w*.43);}this.texture.needsUpdate=true;
  }
}
