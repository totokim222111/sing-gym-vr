import { SHELL_RADIUS } from '../game/punchLayout';
import { SpriteAtlas, Sprites } from './sprites';
import { C, write } from './graphics';
import type { PunchTarget } from './types';
import type { Group } from 'three';

const ids = ['start', 'practice', 'next', 'retry', 'start-sword'] as const;
export const startLabel=(sword:boolean)=>sword?'베어서 시작':'쳐서 시작';
const width = 126;
const height = 46;
const density = 1.65;
const tileWidth = Math.ceil(width * density);
const tileHeight = Math.ceil(height * density);
const tileFor = (index: number) => ({
  x: 8 + (index % 2) * (tileWidth + 16),
  y: 8 + Math.floor(index / 2) * (tileHeight + 16),
  w: tileWidth,
  h: tileHeight,
});

export class PunchLabels {
  private atlas = new SpriteAtlas(2 * tileWidth + 32, 3 * (tileHeight + 16), 'punch-labels');
  private sprites = new Sprites(this.atlas, 2, 32);
  private labels = new Map<number, string>();
  private targets?: readonly PunchTarget[];
  private y?: number;
  private sword=false;

  constructor(root: Group) { root.add(this.sprites.mesh); }

  update(targets: readonly PunchTarget[],sword=false) {
    const y = targets[0]?.position.y;
    if (targets === this.targets && y === this.y && sword===this.sword) return;
    this.targets = targets;
    this.y = y;
    this.sword=sword;
    this.sprites.begin();
    for (const { id, label, position, scale=1 } of targets) {
      const index=ids.indexOf(sword&&id==='start'?'start-sword':id);
      const tile = tileFor(index);
      this.paintLabel(index,id,label);
      const yaw = Math.atan2(-position.x, -position.z);
      const gap=id==='start'?(sword?-.007:.028):.048;
      this.sprites.quad(tile, position.x, position.y + SHELL_RADIUS*scale + gap, position.z+.018, width*scale*(id==='start'?.86:1) / 500, height*scale*(id==='start'?.74:1) / 500, 1, 0, id==='start'?0:yaw);
    }
    this.sprites.end();
  }

  prepareStart(sword:boolean){
    const index=ids.indexOf(sword?'start-sword':'start');
    this.paintLabel(index,'start',startLabel(sword),false);
  }

  private paintLabel(index:number,id:PunchTarget['id'],label:string,dirty=true){
    if(this.labels.get(index)===label)return;
    this.atlas.paint(tileFor(index),c=>{
      const primary=id==='next'||id==='start';
      c.fillStyle=id==='start'?'#122235':primary?C.yellow:'#132c40e8';
      c.beginPath();c.roundRect(5,5,width-10,height-10,id==='start'?7:18);c.fill();
      if(id==='start'){c.lineWidth=2;c.strokeStyle=C.yellow;c.stroke();}
      write(c,label,width/2,height/2,primary?30:27,id==='start'?C.yellow:primary?C.navy:C.cream,'center',width-22,'',700);
    },density,dirty);
    this.labels.set(index,label);
    if(!dirty)this.needsUpload=true;
  }
  private needsUpload=false;
  uploadStart(upload:(texture:import('three').Texture)=>void){
    if(!this.needsUpload)return;
    this.atlas.texture.needsUpdate=true;
    upload(this.atlas.texture);
    this.needsUpload=false;
  }

  dispose() { this.sprites.dispose(); this.atlas.dispose(); }
}
