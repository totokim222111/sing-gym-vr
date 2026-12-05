import { LEAD_IN_SECONDS } from '../../game/chart';
import type { CutDirection, GuardNote, Hand, SlashNote } from '../../game/types';
import type { Difficulty } from '../../songs/library';
import { loudnessScale } from '../loudness';
import { fitsNoteWindow } from '../ruleLimits';
import { resolveSwordLimits, type Settings } from '../settings';
import { lowerBound } from '../stemAnalysis';
import { swordPacer } from '../swordChart';
import { armWindow, chooseCut, compass, handRest, opposite, type Counts } from '../swordMotion';
import type { Punch, PunchKind } from '../beatsaver/map';
import type { RuleContext } from '../beatsaver/rules';
import { hitSounds, type OsuBeatmap, type OsuObject } from './parse';

/**
 * The osu! arrangement rules (OSU-IMPORT §2, decided from the 77-difficulty study):
 * a hit is a circle or a slider head; slider bodies, repeats, ends and ticks, spinners and
 * notes before 5 s add nothing. Hands, cut directions, lanes, punch kinds, rests and body
 * moves come from our own rules.
 */

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

export interface OsuHit {
  /** Audio seconds. */
  t: number;
  /** Beats since the uninherited point in force (the grid our thinning weighs). */
  beat: number;
  x: number;
  y: number;
  /** The map's movement into this object from the previous one's end, screen up; 'any' when stacked or first. */
  move: CutDirection;
  /** Boxing accent: power (finish, taiko big note), hook (taiko kat) or plain. */
  accent: PunchKind;
  object: OsuObject;
}

/** Playfield 512 × 384: x in four equal bands → lanes −2, −1, +1, +2; y in three equal bands, top of the screen = top row. */
export const laneOf = (x: number) => ([-2, -1, 1, 2] as const)[Math.max(0, Math.min(3, Math.floor(x / 128)))];
export const rowOf = (y: number) => (2 - Math.max(0, Math.min(2, Math.floor(y / 128)))) as 0 | 1 | 2;
/** Movement shorter than this many osu! pixels is a stack: no direction. */
const stackPixels = 3;
const moveOf = (dx: number, dy: number): CutDirection =>
  Math.hypot(dx, dy) < stackPixels ? 'any' : compass[(Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8];
const reverse = (d: CutDirection): CutDirection => (d === 'any' ? 'any' : compass[(compass.indexOf(d) + 4) % 8]);

const isKat = (sound: number) => (sound & (hitSounds.whistle | hitSounds.clap)) !== 0;
const isFinish = (sound: number) => (sound & hitSounds.finish) !== 0;

/** Circles and slider heads (taiko: dons, kats and drumroll heads) inside the audio, in time order. */
export function osuHits(map: OsuBeatmap, duration: number): OsuHit[] {
  const out: OsuHit[] = [];
  let previous: [number, number] | undefined;
  for (const o of map.objects) {
    if (o.kind === 'spinner' || o.kind === 'hold') continue;
    // Movement in screen-up terms: osu! y grows downward.
    const move = map.mode === 0 && previous ? moveOf(o.x - previous[0], -(o.y - previous[1])) : 'any';
    previous = [o.endX, o.endY];
    const t = round6(o.time / 1000);
    if (!(t >= 0 && t <= duration)) continue;
    const accent: PunchKind = map.mode === 1
      ? isFinish(o.headSound) ? 'upper' : isKat(o.headSound) ? 'hook' : 'straight'
      : isFinish(o.headSound) ? 'upper' : 'straight';
    out.push({ t, beat: round6(o.localBeat), x: o.x, y: o.y, move, accent, object: o });
  }
  return out;
}
/** Circles and slider heads in the whole difficulty (the "hits in" a kept share is measured against). */
export const hitCount = (map: OsuBeatmap) => map.objects.filter((o) => o.kind === 'circle' || o.kind === 'slider').length;

/** The map's beat times from its uninherited points (where body moves may go). */
export function osuBeats(map: OsuBeatmap, duration: number) {
  const red = map.timing.filter((t) => t.uninherited);
  const beats: number[] = [];
  red.forEach((r, i) => {
    const until = Math.min(duration * 1000, i + 1 < red.length ? red[i + 1].time : Infinity);
    for (let k = i ? 0 : Math.ceil(-r.time / r.beatLength); r.time + k * r.beatLength < until - 1e-6 && beats.length < 20000; k++) {
      const t = round6((r.time + k * r.beatLength) / 1000);
      if (t >= 0) beats.push(t);
    }
  });
  return beats;
}

/** One punch per onset (hits within 70 ms are one), hands alternating; the accent is the punch-kind preference. */
export const clusterSeconds = 0.07;
export function osuPunches(hits: readonly OsuHit[]): Punch[] {
  const punches: Punch[] = [];
  let hand: Hand = 'L';
  for (const h of hits) {
    const last = punches.at(-1);
    if (last && h.t - last.t < clusterSeconds - 1e-9) continue;
    punches.push({ t: h.t, beat: h.beat, hand, kind: h.accent,
      source: { t: h.t, beat: h.beat, x: laneOf(h.x), y: rowOf(h.y), color: hand === 'L' ? 0 : 1, dir: 8, from: 'note', hand } });
    hand = opposite(hand);
  }
  return punches;
}

/** Spinner (taiko swell) → a guard sequence over its span: half-beat blocks, 2–8 of them, where the span holds two. */
export function osuGuards(map: OsuBeatmap, ctx: RuleContext): GuardNote[] {
  const { a, s, end } = ctx;
  const period = 60 / s.bpm;
  const interval = round6(Math.max(0.25, period / 2));
  const out: GuardNote[] = [];
  for (const o of map.objects) {
    if (o.kind !== 'spinner') continue;
    const t = round6(o.time / 1000),
      span = (o.endTime - o.time) / 1000;
    const count = Math.min(8, Math.floor(span / interval + 1e-6));
    if (count < 2 || t < LEAD_IN_SECONDS || t + count * interval > end || !loudnessScale(a.loudness, t)) continue;
    out.push({ t, b: round6((t - s.offset) / period), k: 'guard', count, interval });
  }
  return out;
}

export interface SwordDrops {
  /** Before the lead-in (5 s). */
  leadIn: number;
  /** After the music ends or in a silent passage. */
  loudness: number;
  /** The level's 15-second note cap. */
  cap: number;
  /** `swordPacer`: the level's minimum gap between strikes and the breather after a burst. */
  pacer: number;
  /** `chooseCut` found no cut that keeps R1–R3, reach and hand return. */
  cut: number;
}
export interface SwordArrangement {
  notes: SlashNote[];
  drops: SwordDrops;
  /** Kept notes whose lane or row differ from the map's hint. */
  moved: number;
  /** Hits offered (inside the audio). */
  offered: number;
}

/**
 * Sword from osu!standard: hands alternate within a run and, after `handRest` without a cut,
 * start on the hint's side; `chooseCut` picks direction, lane and row with the hint position and
 * the map's movement as preferences; `swordPacer` and the 15-second cap keep the level's spacing.
 * Arms never cross (no crossover pattern) and there are no arcs or added doubles.
 */
export function arrangeSword(hits: readonly OsuHit[], d: Difficulty, s: Settings, ctx: Pick<RuleContext, 'a' | 'end'>,
  /** Measurement only (the import report): leave out the pacer and the 15-second cap to see what `chooseCut` alone drops. */
  measure: { spacing: boolean } = { spacing: true }): SwordArrangement {
  const limits = resolveSwordLimits(s, d);
  const dirs: CutDirection[] = limits.patterns === 'cardinal' ? ['U', 'D', 'L', 'R', 'any'] : [...compass, 'any'];
  const period = 60 / s.bpm;
  const pace = swordPacer(limits);
  const notes: SlashNote[] = [];
  const last: Partial<Record<Hand, SlashNote>> = {};
  const counts: Counts = { row: [0, 0, 0], col: [0, 0, 0, 0, 0], dir: {}, total: 0 };
  const drops: SwordDrops = { leadIn: 0, loudness: 0, cap: 0, pacer: 0, cut: 0 };
  let moved = 0;
  for (const h of hits) {
    if (h.t < LEAD_IN_SECONDS) { drops.leadIn++; continue; }
    if (h.t >= ctx.end || !loudnessScale(ctx.a.loudness, h.t)) { drops.loudness++; continue; }
    if (measure.spacing && limits.notes15s && !fitsNoteWindow(notes, h.t, limits.notes15s)) { drops.cap++; continue; }
    if (measure.spacing && !pace.allows(h.t)) { drops.pacer++; continue; }
    const lane = laneOf(h.x),
      row = rowOf(h.y);
    const previous = notes.at(-1);
    const hand: Hand = !previous || h.t - previous.t >= handRest - 1e-6 ? (lane < 0 ? 'L' : 'R') : opposite(previous.hand);
    const prior = last[hand];
    const preferred: CutDirection = h.move !== 'any' ? h.move
      : prior && prior.dir !== 'any' && h.t - prior.t < handRest - 1e-6 ? reverse(prior.dir) : 'D';
    const recent = notes.slice(lowerBound(notes, h.t - armWindow + 1e-9));
    const n = chooseCut({ t: h.t, b: round6((h.t - s.offset) / period), hand }, prior, limits, counts, dirs, preferred, lane, row,
      [], undefined, undefined, recent, false);
    if (!n) { drops.cut++; continue; }
    if (n.col !== lane || n.row !== row) moved++;
    pace.accept(h.t);
    notes.push(n);
    last[hand] = n;
    counts.total++;
    counts.row[n.row]++;
    counts.col[n.col + 2]++;
    counts.dir[n.dir] = (counts.dir[n.dir] ?? 0) + 1;
  }
  return { notes, drops, moved, offered: hits.length };
}
