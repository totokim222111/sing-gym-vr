import { LEAD_IN_SECONDS } from '../game/chart';
import type { CutDirection, SlashNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import type { RuleContext } from './beatsaver/rules';
import { weakness } from './beatsaver/levels';
import { loudnessScale } from './loudness';
import { fitsNoteWindow } from './ruleLimits';
import { resolveSwordLimits, seededRandom, type Settings } from './settings';
import { swordPacer } from './swordChart';
import { SwordFlow } from './swordFlow';
import { handRest } from './swordMotion';

export interface SwordHint {
  t: number;
  lane: SlashNote['col'];
  row: SlashNote['row'];
  move: CutDirection;
}

/** Thin a missing level in short musical phrases. Keep real onset times and the downbeat of each phrase.
 * A chord is one gesture here. Native motion rules choose alternating hands and reachable lanes below. */
export function reducedHints(notes: readonly SlashNote[], beats: readonly { beat: number }[],
  d: 'easy' | 'normal', bpm: number) {
  const hints: SwordHint[] = [];
  const gap = d === 'easy' ? .58 : .35;
  const ratio = d === 'easy' ? .48 : .74;
  for (let start = 0; start < notes.length;) {
    const endBeat = Math.floor(beats[start].beat / 8) * 8 + 8;
    let end = start + 1;
    while (end < notes.length && beats[end].beat < endBeat - 1e-6) end++;
    const indices: number[] = [];
    for (let i = start; i < end; i++) if (i === start || notes[i].t > notes[i - 1].t + .04) indices.push(i);
    const target = Math.max(1, Math.min(Math.round(indices.length * ratio),
      Math.round(480 / bpm * (d === 'easy' ? 1.1 : 1.8))));
    // Spread selections across the actual phrase, then favour stronger subdivisions inside each group.
    for (let chunk = 0; chunk < target; chunk++) {
      const left = Math.floor(chunk * indices.length / target);
      const right = Math.floor((chunk + 1) * indices.length / target);
      let best = -1;
      for (let j = left; j < right; j++) {
        const i = indices[j];
        if (notes[i].t < (hints.at(-1)?.t ?? -Infinity) + gap - 1e-6) continue;
        if (best < 0 || weakness(beats[i].beat) < weakness(beats[best].beat)) best = i;
      }
      if (best >= 0) {
        const { t, col, row, dir } = notes[best];
        hints.push({ t, lane: col, row, move: dir });
      }
    }
    start = end;
  }
  return hints;
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

export interface SwordDrops {
  /** Before the lead-in (5 s). */
  leadIn: number;
  /** After the music ends or in a silent passage. */
  loudness: number;
  /** The level's 15-second note cap. */
  cap: number;
  /** `swordPacer`: the level's minimum gap between strikes and the breather after a burst. */
  pacer: number;
  /** `SwordFlow` found no cut that keeps R1–R4, reach and hand return. */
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
 * Arrange both osu!standard and derived BeatSaver levels with the native sword rules: hands alternate within a run and, after a rest,
 * start on the hint's side; `SwordFlow` picks direction, lane and row with the hint position and
 * the map's movement as preferences; `swordPacer` and the 15-second cap keep the level's spacing.
 * Arms never cross (no crossover pattern) and there are no arcs or added doubles.
 */
export function arrangeHints(hits: readonly SwordHint[], d: Difficulty, s: Settings, ctx: Pick<RuleContext, 'a' | 'end'>,
  /** Measurement only (the import report): leave out the pacer and the 15-second cap to see what `SwordFlow` alone drops. */
  measure: { spacing: boolean } = { spacing: true }): SwordArrangement {
  const limits = resolveSwordLimits(s, d);
  const period = 60 / s.bpm;
  const pace = swordPacer(limits);
  const flow = new SwordFlow(d, limits, limits.patterns, seededRandom(s.id, d, s.seed));
  const notes = flow.cuts;
  const drops: SwordDrops = { leadIn: 0, loudness: 0, cap: 0, pacer: 0, cut: 0 };
  let moved = 0;
  for (const h of hits) {
    if (h.t < LEAD_IN_SECONDS) { drops.leadIn++; continue; }
    if (h.t >= ctx.end || !loudnessScale(ctx.a.loudness, h.t)) { drops.loudness++; continue; }
    if (measure.spacing && limits.notes15s && !fitsNoteWindow(notes, h.t, limits.notes15s)) { drops.cap++; continue; }
    if (measure.spacing && !pace.allows(h.t)) { drops.pacer++; continue; }
    const previous = notes.at(-1);
    const rested = !previous || h.t - previous.t >= handRest - 1e-6;
    const [n] = flow.place({ t: h.t, b: round6((h.t - s.offset) / period), high: 1, energy: .6,
      hint: { lane: h.lane, row: h.row, move: h.move } }, [], false, rested ? (h.lane < 0 ? 'L' : 'R') : undefined);
    if (!n) { drops.cut++; continue; }
    if (n.col !== h.lane || n.row !== h.row) moved++;
    pace.accept(h.t);
  }
  return { notes, drops, moved, offered: hits.length };
}
