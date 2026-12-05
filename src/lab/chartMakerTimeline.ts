import type { GeneratedChart } from '../chartgen/generate';
import { endOf } from '../chartgen/generate';
import type { Analysis } from '../chartgen/analysis';
import { relativeDb } from '../chartgen/loudness';
import type { IntensityPoint, Span } from '../chartgen/pacing';
import type { Tap } from '../chartgen/taps';
import type { BodyNote, Direction, SwordChart } from '../game/types';
import { SQUAT_PUNCH_ENTRY,SQUAT_PUNCH_EXIT } from '../game/bodyJudge';
import { squatPunchIndices } from '../game/punchLayout';
import { LEAD_IN_SECONDS } from '../game/chart';

export const stamp = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const left = 54,
  right = 22,
  height = 272;
const rows = [55, 119, 183, 242];
const punchRow = (row: string) => rows[row === 'high' ? 0 : row === 'mid' ? 1 : 2];
const arrows: Record<Direction, number> = {
  F: 0,
  R: 0,
  DR: 45,
  D: 90,
  DL: 135,
  L: 180,
  UL: 225,
  U: 270,
  UR: 315,
};
function surface(canvas: HTMLCanvasElement, w: number, h: number) {
  const ratio = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}
function bodyLabel(n: BodyNote) {
  switch (n.k) {
    case 'step':
      return n.side === 'L' ? '스텝 ←' : '스텝 →';
    case 'guard':
      return '가드 ' + n.count + '회';
    case 'weave':
      return n.dir === 'LR' ? '위빙 ↗' : '위빙 ↖';
    case 'squat':
      return '스쿼트';
  }
}

function bodyMark(ctx: CanvasRenderingContext2D, note: BodyNote, start: number, end: number, origin: number, px: number) {
  const y = 253;
  if (note.k === 'squat') {
    ctx.fillStyle = '#ba79f7';
    ctx.fillRect(start, y - 4, Math.max(4, end - start), 9);
    ctx.fillStyle = '#e1b9ff';
    ctx.fillRect(start, y - 4, Math.max(4, end - start), 2);
    return;
  }
  if (note.k === 'guard') {
    ctx.strokeStyle = '#8e66b6';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(start, y); ctx.lineTo(end, y); ctx.stroke();
    ctx.fillStyle = '#d5adff';
    for (let i = 0; i < note.count; i++) {
      const x = origin + i * note.interval * px;
      if (x >= start - 1e-6 && x <= end + 1e-6) ctx.fillRect(x - 1, y - 3, 3, 6);
    }
    return;
  }
  const rightward = note.k === 'weave' ? note.dir === 'LR' : note.side === 'R';
  const size = Math.max(3, Math.min(9, px * 0.16));
  ctx.save();
  ctx.translate(start, y);
  if (!rightward) ctx.scale(-1, 1);
  ctx.strokeStyle = note.k === 'weave' ? '#f09adf' : '#a99cff';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (note.k === 'weave') {
    ctx.moveTo(-size, 4); ctx.lineTo(size, -4);
    ctx.moveTo(size, 0); ctx.lineTo(size, -4); ctx.lineTo(size - 5, -4);
  } else {
    ctx.moveTo(-size, -5); ctx.lineTo(-size, 5);
    ctx.moveTo(-size, 0); ctx.lineTo(size, 0);
    ctx.moveTo(size - 4, -4); ctx.lineTo(size, 0); ctx.lineTo(size - 4, 4);
  }
  ctx.stroke();
  ctx.restore();
}
function direction(ctx: CanvasRenderingContext2D, dir: Direction, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0d1a26';
  ctx.strokeStyle = '#0d1a26';
  ctx.beginPath();
  if (dir === 'F') {
    ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.rotate((arrows[dir] * Math.PI) / 180);
    const tip = r * 0.58;
    ctx.lineWidth = r * 0.23;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(-tip, 0);
    ctx.lineTo(tip, 0);
    ctx.moveTo(tip * 0.13, -tip * 0.78);
    ctx.lineTo(tip, 0);
    ctx.lineTo(tip * 0.13, tip * 0.78);
    ctx.stroke();
  }
  ctx.restore();
}
export class Timeline {
  selection?: Span;
  tapMarks?: readonly Tap[];
  private pixels = 1;
  private bars: number | null = 8;
  private bpm = 120;
  private duration = 1;
  private width = 1;
  private savedStart = 0;
  constructor(
    private scroll: HTMLElement,
    private rail: HTMLElement,
    private canvas: HTMLCanvasElement,
    private wave: HTMLCanvasElement,
    private intensity: HTMLCanvasElement,
  ) {}
  get start() {
    if (this.scroll.clientWidth) this.savedStart = this.scroll.scrollLeft / this.pixels;
    return this.savedStart;
  }
  get length() {
    return Math.max(1, this.width - left - right) / this.pixels;
  }
  private layout(duration: number, bpm: number) {
    const width = this.scroll.clientWidth;
    if (!width) return;
    const span = this.bars === null ? duration : Math.min(duration, (this.bars * 240) / bpm);
    const pixels = Math.max(1, width - left - right) / span;
    this.bpm = bpm;
    if (width === this.width && pixels === this.pixels && duration === this.duration) return;
    const start = this.start;
    this.duration = duration;
    this.width = width;
    this.pixels = pixels;
    this.canvas.style.width = width + 'px';
    this.rail.style.width =
      (span === duration ? width : Math.ceil(duration * pixels + left + right)) + 'px';
    this.moveTo(start);
  }
  moveTo(start: number) {
    this.savedStart = Math.max(0, Math.min(this.duration - this.length, start));
    this.restoreView();
  }
  restoreView() {
    if (this.scroll.clientWidth) this.scroll.scrollLeft = this.savedStart * this.pixels;
  }
  center(t: number) {
    this.moveTo(t - this.length * 0.32);
  }
  pan(seconds: number) {
    this.moveTo(this.start + seconds);
  }
  zoom(bars: number | null, time: number) {
    const anchor =
      time >= this.start && time <= this.start + this.length ? time : this.start + this.length / 2;
    const fraction = (anchor - this.start) / this.length;
    this.bars = bars;
    this.layout(this.duration, this.bpm);
    this.moveTo(anchor - this.length * fraction);
  }
  timeAt(e: MouseEvent) {
    return this.start + (e.clientX - this.canvas.getBoundingClientRect().left - left) / this.pixels;
  }
  noteAt(e: MouseEvent, chart: GeneratedChart) {
    const bounds = this.canvas.getBoundingClientRect();
    const y = e.clientY - bounds.top;
    const time = this.timeAt(e);
    const radius = Math.min(15, this.pixels * 0.205);
    let nearest: number | undefined;
    let distance = Infinity;
    for (const note of chart.notes) {
      const dx = (time - note.t) * this.pixels;
      if (dx < -Math.max(6, radius)) break;
      let hit: number;
      if (note.k === 'punch') {
        const lane = punchRow(note.row) + (note.hand === 'L' ? -1 : 1) * (radius < 3 ? 7 : radius + 1.5);
        hit = Math.hypot(dx, y - lane);
        if (hit > Math.max(5, radius)) continue;
      } else {
        const rightEdge = (endOf(note) - note.t) * this.pixels;
        if (y < 222 || y > 265 || dx > rightEdge + 6) continue;
        hit = Math.max(0, -dx, dx - rightEdge) + Math.abs(y - 248) / 6;
      }
      if (hit < distance) {
        nearest = note.t;
        distance = hit;
      }
    }
    return nearest;
  }
  private drawIntensity(duration: number, time: number, preview: { curve: IntensityPoint[]; midRest?: Span }) {
    const w = this.intensity.clientWidth;
    if (!w || !preview.curve.length) return;
    const ctx = surface(this.intensity, w, 42);
    const x = (t: number) => (t / duration) * (w - 2) + 1;
    const { curve, midRest } = preview;
    if (midRest) {
      ctx.fillStyle = '#7a498f63';
      ctx.fillRect(x(midRest.start), 0, Math.max(2, x(midRest.end) - x(midRest.start)), 42);
    }
    const ceiling = Math.max(90, ...curve.map((p) => p.rate));
    const pts = curve.map((p, i) => {
      const adjacent = [curve[i - 1]?.rate ?? p.rate, p.rate * 2, curve[i + 1]?.rate ?? p.rate];
      const rate = adjacent.reduce((sum, v) => sum + v, 0) / 4;
      return [x((p.start + p.end) / 2), 38 - 32 * rate / ceiling];
    });
    ctx.beginPath();
    ctx.moveTo(1, pts[0][1]);
    for (const [px, py] of pts) ctx.lineTo(px, py);
    ctx.lineTo(w - 1, pts.at(-1)![1]);
    ctx.strokeStyle = '#b6dff0';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineTo(w - 1, 41); ctx.lineTo(1, 41); ctx.closePath();
    const shade = ctx.createLinearGradient(0, 4, 0, 42);
    shade.addColorStop(0, '#89c9e64d');
    shade.addColorStop(1, '#89c9e60a');
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.fillStyle = '#edf6ff';
    ctx.fillRect(x(time), 0, 1, 42);
  }
  draw(a: Analysis, c: GeneratedChart, time: number, follow: boolean, preview?: { curve: IntensityPoint[]; midRest?: Span }, sword?: SwordChart) {
    this.layout(c.duration, c.bpm);
    if (follow && (time < this.start || time > this.start + this.length * 0.85)) this.center(time);
    const w = this.width,
      start = this.start,
      end = Math.min(c.duration, start + this.length),
      step = 60 / c.bpm;
    const waveWidth = this.wave.clientWidth,
      g = surface(this.wave, waveWidth, 76);
    const winX = (start / c.duration) * waveWidth,
      winEnd = (end / c.duration) * waveWidth,
      winWidth = winEnd - winX;
    g.fillStyle = '#304963';
    g.fillRect(winX, 1, winWidth, 74);
    for (let px = 0; px < waveWidth; px += 2) {
      const amp = Math.min(32, (a.waveform[Math.floor((px / waveWidth) * a.waveform.length)] ?? 0) * 30);
      g.fillStyle = px >= winX && px <= winEnd ? '#e3efff' : '#8792aa';
      g.fillRect(px, 38 - amp, 1.5, Math.max(1, amp * 2));
    }
    if (a.loudness && waveWidth >= 180) {
      const curve = a.loudness;
      g.beginPath();
      for (let px = 0; px < waveWidth; px += 2) {
        const db = relativeDb(curve, px * c.duration / waveWidth);
        const y = 69 - 17 * Math.max(0, Math.min(1, (db + 24) / 24));
        if (px === 0) g.moveTo(px, y);
        else g.lineTo(px, y);
      }
      g.strokeStyle = '#f2bf75';
      g.lineWidth = 1.25;
      g.stroke();
      g.font = '11px sans-serif';
      if (curve.effectiveEnd < c.duration - 0.05) {
        const endX = curve.effectiveEnd / c.duration * waveWidth;
        g.fillStyle = '#ffd298';
        g.fillRect(endX, 6, 1.5, 64);
        const label = '음악 끝';
        g.fillText(label, Math.max(7, endX - g.measureText(label).width - 5), 16);
      }
    }
    g.fillStyle = '#070e1c70';
    g.fillRect(0, 0, Math.min(1, LEAD_IN_SECONDS / c.duration) * waveWidth, 76);
    g.strokeStyle = '#c0edff';
    g.lineWidth = 2;
    g.strokeRect(winX + 1, 2, Math.max(0, winWidth - 2), 72);
    if (this.length < c.duration && winWidth >= 12) {
      g.fillStyle = '#e4f7ff';
      for (const handle of [winX + 3, winEnd - 5]) g.fillRect(handle, 28, 2, 20);
    }
    g.fillStyle = '#fff';
    g.fillRect(Math.min(waveWidth - 2, (time / c.duration) * waveWidth), 0, 2, 76);
    if (a.loudness && waveWidth >= 180) {
      g.fillStyle = '#0d1929';
      g.fillRect(5, 59, 27, 14);
      g.fillStyle = '#ffd298';
      g.fillText('음량', 7, 70);
    }
    if (preview) this.drawIntensity(c.duration, time, preview);
    if (!this.scroll.clientWidth) return;
    const ctx = surface(this.canvas, w, height),
      x = (t: number) => left + (t - start) * this.pixels;
    ctx.textBaseline = 'middle';
    ctx.font = '12px sans-serif';
    rows.forEach((y, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#101d30' : '#0e192a';
      ctx.fillRect(0, y - 30, w, i === 3 ? 60 : 62);
      ctx.fillStyle = '#b4c7d8';
      ctx.fillText(['상단', '중단', '하단', '몸'][i], 9, y);
    });
    if (start < LEAD_IN_SECONDS) {
      const boundary = x(Math.min(end, LEAD_IN_SECONDS));
      ctx.fillStyle = '#070e1c70';
      ctx.fillRect(left, 22, boundary - left, height - 24);
      if (end >= LEAD_IN_SECONDS) {
        ctx.fillStyle = '#9cb9d0';
        ctx.fillRect(boundary, 14, 1, height - 16);
      }
    }
    if (!sword && this.selection) {
      const a = Math.max(left, x(this.selection.start)), b = Math.min(w-right, x(this.selection.end));
      if (b > a) {
        ctx.fillStyle = '#b5dfff30'; ctx.fillRect(a, 23, b-a, height-25);
        ctx.fillStyle = '#c6e9ff'; ctx.fillRect(a, 22, b-a, 3);
        for (const t of [this.selection.start,this.selection.end]) if (x(t)>=left && x(t)<=w-right) ctx.fillRect(x(t),22,2,height-24);
      }
    }
    // Draw every bar tick even when the overview has too little space for every timestamp.
    ctx.font = '12px sans-serif';
    const leftLabel = stamp(start),
      rightLabel = stamp(end),
      rightLabelX = w - 5 - ctx.measureText(rightLabel).width;
    ctx.fillStyle = '#bdccdf';
    ctx.fillText(leftLabel, 5, 11);
    ctx.fillText(rightLabel, rightLabelX, 11);
    let lastLabel = 5 + ctx.measureText(leftLabel).width;
    for (let b = Math.ceil((start - c.offset) / step); c.offset + b * step <= end; b++) {
      const t = c.offset + b * step,
        pos = x(t),
        bar = b % 4 === 0;
      if (bar || step * this.pixels >= 5) {
        ctx.fillStyle = bar ? '#526982' : '#26384e';
        ctx.fillRect(pos, 22, bar && step * this.pixels > 5 ? 2 : 1, height - 30);
      }
      if (!bar) continue;
      ctx.fillStyle = '#9cb9d0';
      ctx.fillRect(pos, 14, 1, 8);
      const label = stamp(Math.max(0, t)),
        tw = ctx.measureText(label).width;
      if (pos > lastLabel + 4 && pos + tw < rightLabelX - 4) {
        ctx.fillText(label, pos + 2, 8);
        lastLabel = pos + tw + 2;
      }
    }
    ctx.fillStyle = '#f4f8ff';
    if (time >= start && time <= end) ctx.fillRect(x(time), 20, 2, height - 24);
    const radius = Math.min(15, this.pixels * 0.205);
    let bodyLabelEnd = -Infinity;

    const squatHits=squatPunchIndices(sword ? [] : c.notes);
    for(const i of new Set(squatHits.values())){
      const squat=c.notes[i] as Extract<BodyNote,{k:'squat'}>;
      const x1=x(Math.max(start,squat.t+SQUAT_PUNCH_ENTRY));
      const x2=x(Math.min(end,endOf(squat)-SQUAT_PUNCH_EXIT));
      if(x2<=x1)continue;
      ctx.fillStyle='#ba79f726';
      ctx.fillRect(x1,rows[2]-35,x2-x1,67);
    }

    for (const n of sword?.notes ?? c.notes) {
      if (n.t > end) break;
      if (n.k === 'slash') {
        if(n.t<start)continue;
        const size=Math.max(2,radius);
        const y=rows[2-n.row]+(n.hand==='L'?-1:1)*(size+1.5);
        ctx.fillStyle=n.hand==='L'?'#66e7b6':'#ff967e';
        ctx.fillRect(x(n.t)-size,y-size,2*size,2*size);
        if(size>=4)direction(ctx,n.dir==='any'?'F':n.dir,x(n.t),y,size);
      } else if (n.k === 'punch') {
        if (n.t < start) continue;
        const y =
          punchRow(n.row) + (n.hand === 'L' ? -1 : 1) * (radius + 1.5);
        ctx.fillStyle = n.hand === 'L' ? '#66e7b6' : '#ff967e';
        if (radius < 3) {
          const lane = punchRow(n.row) + (n.hand === 'L' ? -7 : 7);
          ctx.fillRect(x(n.t), lane - 3, 2, 6);
          continue;
        }
        ctx.beginPath();
        ctx.arc(x(n.t), y, radius, 0, 2 * Math.PI);
        ctx.fill();
        if (radius >= 4) direction(ctx, n.dir, x(n.t), y, radius);
      } else if (endOf(n) >= start) {
        const x1 = x(Math.max(start, n.t)),
          x2 = x(Math.min(end, endOf(n))),
          label = bodyLabel(n);
        bodyMark(ctx, n, x1, x2, x(n.t), this.pixels);
        ctx.fillStyle = '#e0b7fc';
        ctx.font = '600 13px sans-serif';
        const tw = ctx.measureText(label).width;
        const labelX = Math.max(left + 2, Math.min(w - tw - 6, x1));
        if (labelX > bodyLabelEnd + 4) {
          ctx.fillText(label, labelX, 232);
          bodyLabelEnd = labelX + tw;
        }
        ctx.font = '12px sans-serif';
      }
    }
    for (const tap of sword ? [] : this.tapMarks ?? []) {
      if (tap.t < start || tap.t > end) continue;
      const pos = x(tap.t);
      ctx.fillStyle = tap.hand === 'L' ? '#66e7b6' : tap.hand === 'R' ? '#ff967e' : '#f4f8ff';
      ctx.fillRect(pos - 1, 26, 2, height - 30);
      ctx.fillRect(pos - 3, 26, 6, 6);
    }
  }
}
