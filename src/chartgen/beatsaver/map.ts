import type { CutDirection, Hand, PunchNote } from '../../game/types';
import type { SwordBody } from '../swordMotion';
import type { SourceDifficulty, SourceNote, SourceWall } from './format';

/** Boxing: same-hand notes closer than this are one swing (stacks, windows, sliders). */
export const clusterSeconds = 0.07;
export type Arrow = Exclude<CutDirection, 'any'>;
export const arrows: readonly Arrow[] = ['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR'];
/** Source lane 0–3 → our sword column. The centre column stays empty. */
export const swordColumns = [-2, -1, 1, 2] as const;
const axes: Record<Arrow, readonly [number, number]> = {
  U: [0, 1], D: [0, -1], L: [-1, 0], R: [1, 0], UL: [-1, 1], UR: [1, 1], DL: [-1, -1], DR: [1, -1],
};

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
export const handOf = (color: 0 | 1): Hand => (color === 0 ? 'L' : 'R');

export interface TimedNote extends SourceNote {
  t: number;
  hand: Hand;
}

/** Place source notes in audio seconds, ordered by time and, inside a stack, by swing order. */
export function timeNotes(source: SourceDifficulty, clock: (beat: number) => number, duration: number) {
  let outside = 0;
  const notes: TimedNote[] = [];
  for (const n of source.notes) {
    const t = round6(clock(n.beat));
    if (!(t >= 0 && t <= duration)) {
      outside++;
      continue;
    }
    notes.push({ ...n, t, hand: handOf(n.color) });
  }
  const order = (n: TimedNote) => {
    if (n.dir > 7) return 0;
    const [x, y] = axes[arrows[n.dir]];
    return n.x * x + n.y * y;
  };
  notes.sort((a, b) => a.t - b.t || a.color - b.color || order(a) - order(b) || Number(a.from !== 'note') - Number(b.from !== 'note'));
  return { notes, outside };
}

/** Boxing: keep the first note of each same-hand cluster (successive gaps under 70 ms). */
export function collapseClusters(notes: readonly TimedNote[]) {
  const last: Partial<Record<Hand, number>> = {};
  const kept: TimedNote[] = [];
  let dropped = 0;
  for (const n of notes) {
    const previous = last[n.hand];
    last[n.hand] = n.t;
    if (previous !== undefined && n.t - previous < clusterSeconds - 1e-9) dropped++;
    else kept.push(n);
  }
  return { kept, dropped };
}

export type PunchKind = 'straight' | 'hook' | 'upper';
export interface Punch {
  t: number;
  beat: number;
  hand: Hand;
  kind: PunchKind;
  source: TimedNote;
}
export const punchKind = (dir: number): PunchKind => (dir === 2 || dir === 3 ? 'hook' : dir === 0 ? 'upper' : 'straight');

/** One punch per onset: notes of either hand within 70 ms form one hit. */
export function mapBoxing(notes: readonly TimedNote[]): Punch[] {
  const punches: Punch[] = [];
  for (let i = 0; i < notes.length; ) {
    let end = i + 1;
    while (end < notes.length && notes[end].t - notes[end - 1].t < clusterSeconds - 1e-9) end++;
    const group = notes.slice(i, end);
    const previous = punches.at(-1)?.hand;
    const n = group.find((g) => g.hand !== previous) ?? group[0];
    punches.push({ t: group[0].t, beat: group[0].beat, hand: n.hand, kind: punchKind(n.dir), source: n });
    i = end;
  }
  return punches;
}

export function punchNote(p: Punch, offset: number, period: number): PunchNote {
  return {
    t: p.t,
    b: round6((p.t - offset) / period),
    k: 'punch',
    hand: p.hand,
    row: p.kind === 'upper' ? 'high' : 'mid',
    col: p.hand === 'L' ? -1 : 1,
    dir: p.kind === 'hook' ? (p.hand === 'L' ? 'R' : 'L') : p.kind === 'upper' ? 'U' : 'F',
  };
}

export type WallOutcome = 'squat' | 'step' | 'weave' | 'short' | 'outer' | 'low' | 'blocked';
/** Longest squat our charts use. */
export const maxSquatSeconds = 4;

/**
 * A wall the player must duck under becomes a squat. A head-height wall over one
 * centre lane sends the player to the other side: a full-height wall is a step,
 * a raised one a weave. Outer-lane walls and walls under a quarter beat are ignored.
 */
export function classifyWall(w: SourceWall): WallOutcome {
  if (w.duration < 0.25 - 1e-9 || w.w <= 0 || w.h <= 0) return 'short';
  const first = Math.max(0, w.x),
    last = Math.min(3, w.x + w.w - 1);
  const one = first <= 1 && last >= 1,
    two = first <= 2 && last >= 2;
  if (!one && !two) return 'outer';
  if (w.y + w.h < 3) return 'low';
  if (one && two) return w.y >= 1 ? 'squat' : 'blocked';
  return w.y <= 0 ? 'step' : 'weave';
}

export function mapWalls(walls: readonly SourceWall[], clock: (beat: number) => number, offset: number, period: number, duration: number) {
  const counts: Partial<Record<WallOutcome, number>> = {};
  const bodies: SwordBody[] = [];
  for (const w of walls) {
    const outcome = classifyWall(w);
    counts[outcome] = (counts[outcome] ?? 0) + 1;
    const t = round6(clock(w.beat));
    if (!(t >= 0 && t < duration)) continue;
    const b = round6((t - offset) / period);
    const towardRight = w.x <= 1 && w.x + w.w - 1 >= 1;
    if (outcome === 'squat') {
      const len = Math.round(Math.min(maxSquatSeconds, clock(w.beat + w.duration) - t, duration - t) * 1000) / 1000;
      if (len > 0) bodies.push({ t, b, k: 'squat', len });
    } else if (outcome === 'step') bodies.push({ t, b, k: 'step', side: towardRight ? 'R' : 'L' });
    else if (outcome === 'weave') bodies.push({ t, b, k: 'weave', dir: towardRight ? 'LR' : 'RL' });
  }
  bodies.sort((x, y) => x.t - y.t);
  return { bodies, counts };
}

export const timed = round6;
