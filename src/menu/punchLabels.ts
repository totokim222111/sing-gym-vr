import { SHELL_RADIUS } from '../game/punchLayout';
import { SpriteAtlas, Sprites } from './sprites';
import { C, write } from './graphics';
import type { PunchTarget } from './types';
import type { Group } from 'three';

const ids = ['start', 'practice', 'next', 'retry'] as const;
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
  private atlas = new SpriteAtlas(2 * tileWidth + 32, 2 * tileHeight + 32, 'punch-labels');
  private sprites = new Sprites(this.atlas, 2, 32);
  private labels = new Map<PunchTarget['id'], string>();
  private targets?: readonly PunchTarget[];
  private y?: number;

  constructor(root: Group) { root.add(this.sprites.mesh); }

  update(targets: readonly PunchTarget[]) {
    const y = targets[0]?.position.y;
    if (targets === this.targets && y === this.y) return;
    this.targets = targets;
    this.y = y;
    this.sprites.begin();
    for (const { id, label, position, scale=1 } of targets) {
      const tile = tileFor(ids.indexOf(id));
      if (this.labels.get(id) !== label) {
        this.atlas.paint(tile, c => {
          const primary=id==='next'||id==='start';
          c.fillStyle=primary?C.yellow:'#132c40e8';
          c.beginPath();c.roundRect(5,5,width-10,height-10,18);c.fill();

          write(c,label,width/2,height/2,primary?30:27,primary?C.navy:C.cream,'center',width-22,'',700);
        }, density);
        this.labels.set(id, label);
      }
      const yaw = Math.atan2(-position.x, -position.z);
      this.sprites.quad(tile, position.x, position.y + SHELL_RADIUS*scale + (id==='start'?.032:.048), position.z+.018, width*scale*(id==='start'?.86:1) / 500, height*scale*(id==='start'?.74:1) / 500, 1, 0, yaw);
    }
    this.sprites.end();
  }

  dispose() { this.sprites.dispose(); this.atlas.dispose(); }
}
