import { C, flame, write } from './graphics';
import type { Rect } from './graphics';
import type { Board } from './boards';
import { rankColors } from './boards';
import { calorieShares, type LastResult } from '../game/results';
import { SpriteAtlas, Sprites } from './sprites';

import { timing } from '../flow/tuning';
const digits = '0123456789.,';
const tileW = 80, tileH = 120;
const digitTiles = Array.from(digits, (_, i) => ({ x: 12 + i * 100, y: 12, w: tileW, h: tileH }));
const ranks=['S','A','B','C','D'] as const;
const rankRect=(rank:LastResult['rank'])=>({x:12+ranks.indexOf(rank)%2*466,y:510+Math.floor(ranks.indexOf(rank)/2)*352,w:460,h:346});
const ribbonTile = { x: 492, y: 154, w: 334, h: 126 };
const glintTile={x:1031,y:157,w:80,h:80};
const fireTile = { x: 852, y: 154, w: 146, h: 158 };
const kcalTile = { x: 26, y: 154, w: 166, h: 94 };
const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

function drawDigits(sprites: Sprites, text: string, x: number, y: number, height: number, spacing = .88) {
  const unit = height * tileW / tileH;
  const advance = (char: string) => unit * (char === '.' || char === ',' ? .33 : spacing);
  const start = [...text].reduce((width, char) => width + advance(char), 0);
  let cursor = x - start / 2;
  for (const char of text) {
    const tile = digitTiles[digits.indexOf(char)];
    if (!tile) continue;
    const width = advance(char);
    sprites.quad(tile, cursor + width / 2, y, .009, unit, height);
    cursor += width;
  }
  return cursor;
}

function put(sprites: Sprites, tile: Rect, board: Board, x: number, y: number, opacity: number, scale = 1, rotation = 0) {
  sprites.quad(tile, (x - board.surface.w / 2) / 500, (board.surface.h / 2 - y) / 500, .01,
    tile.w / 1000 * scale, tile.h / 1000 * scale, opacity, rotation);
}

export class ResultMotion {
  private atlas = new SpriteAtlas(1216, 1572, 'result-atlas');
  private centerSprites = new Sprites(this.atlas, 20, 16);
  private leftSprites = new Sprites(this.atlas, 20, 16);
  private result?: LastResult;
  private newBest = false;
  private settled = false;
  private kcalY = 142;

  constructor(private center: Board, private left: Board) {
    center.root.add(this.centerSprites.mesh);
    left.root.add(this.leftSprites.mesh);
  }

  bake() {
    [...digits].forEach((char, i) => {
      this.atlas.paint(digitTiles[i], c => write(c, char, 40, 59, 101, C.cream, 'center', undefined, C.dark, 700));
    });
    this.atlas.paint(ribbonTile, c => {
      c.fillStyle=C.mint;c.beginPath();c.roundRect(3,11,160,39,11);c.fill();write(c,'신기록',83,31,29,C.navy,'center',137,'',700);
    }, 2);
    this.atlas.paint(glintTile,c=>{
      c.fillStyle=C.cream;c.beginPath();c.moveTo(20,0);c.quadraticCurveTo(22,17,40,20);
      c.quadraticCurveTo(22,22,20,40);c.quadraticCurveTo(18,22,0,20);
      c.quadraticCurveTo(18,18,20,0);c.fill();
    },2);
    this.atlas.paint(fireTile, c => flame(c, 36, 40, 62), 2);
    this.atlas.paint(kcalTile,c=>write(c,'kcal',3,64,48,C.cream,'left',undefined,'',700,'alphabetic'));
    for(const rank of ranks)this.atlas.paint(rankRect(rank), c => {
      const color = rankColors[rank];
      c.translate(143.75, 108);
      c.fillStyle = color;
      for (let i = 0; i < 12; i++) {
        c.rotate(Math.PI / 6);
        c.globalAlpha = .42 + (i % 2) * .24;
        c.beginPath();
        c.moveTo(71, -2); c.lineTo(99, -5); c.lineTo(95, 4); c.lineTo(71, 2); c.fill();
      }
      c.globalAlpha = 1;
      write(c, rank, 0, -1, 196, C.cream, 'center', undefined, C.dark, 700);
    }, 1.6);
  }

  show(result: LastResult, newBest: boolean) {
    this.result = result;
    this.newBest = newBest;
    this.settled = false;
    this.kcalY = result.defaultWeight || calorieShares(result) ? 122 : 142;
  }

  update(age: number) {
    if (!this.result) return;
    const t = Math.max(0, Math.min(1, age / timing.score));
    const counter = 1 - (1 - t) ** 3;
    if (!this.settled) {
      const batch = this.centerSprites;
      batch.begin();
      const hit = Math.max(0, Math.min(1, (age-timing.rank) / .28));
      const recoil = Math.sin(Math.PI * Math.max(0, Math.min(1, (hit - .61) / .39))) * .1;
      const rankScale = 1.52 * (1 + 1.2 * (1 - hit) ** 5 - recoil);
      const rankOpacity = Math.max(0, Math.min(1, (age-timing.rank) / .087));
      put(batch, rankRect(this.result.rank), this.center, 180, 183 - 44 * (1 - hit) ** 2, rankOpacity, rankScale);
      const score=formatter.format(this.result.score*counter);
      const height=Math.min(.147,(this.newBest?.53:.80)/(score.length*.54));
      drawDigits(batch,score,((this.newBest?446:547)-400)/500,(275-164)/500,height*1.10);
      if (this.newBest) {
        const slide = Math.max(0, Math.min(1, (age-timing.best) / .3));
        const flash=Math.sin(Math.PI*slide);
        put(batch,ribbonTile,this.center,685,163,slide,1.02+.10*flash);
        if(flash>.01)put(batch,glintTile,this.center,617+133*slide,143,flash,.65+.35*flash);
      }
      batch.end();
      this.settled = age >= timing.results;
    }
    this.leftSprites.begin();
    const kcal=(this.result.calories*Math.min(1,Math.max(0,(age-timing.calories)/(timing.best-timing.calories)))).toFixed(1);
    const y=this.kcalY;
    const end=drawDigits(this.leftSprites,kcal,(252-287.5)/500,(275-y)/500,Math.min(.197,.93/(kcal.length*.72)),.72);
    this.leftSprites.quad(kcalTile,end+.084,(275-y-11)/500,.009,.166,.094);
    put(this.leftSprites, fireTile, this.left, 99, y, 1, 1, Math.sin(age * 21) * (.11 * (1 - t) + .035));
    this.leftSprites.end();
  }

  hide() {
    this.result = undefined;
    this.centerSprites.mesh.visible = this.leftSprites.mesh.visible = false;
  }

  dispose() {
    this.centerSprites.dispose();
    this.leftSprites.dispose();
    this.atlas.dispose();
  }
}
