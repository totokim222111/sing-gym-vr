import { LEAD_IN_SECONDS } from '../../game/chart';
import type { CutDirection, SlashNote } from '../../game/types';
import { chartStats } from '../../records/chartStats';
import type { GeneratedSword } from '../swordChart';
import { fitsNoteWindow } from '../ruleLimits';
import { lowerBound } from '../stemAnalysis';
import { bodyAllows, type SwordBody } from '../swordMotion';
import type { SourceDifficulty, SourceNote } from './format';
import { arrows, swordColumns, timed, timeNotes, type TimedNote } from './map';
import { bodyMargin, bodyQuota, limitBodies, placeBodies, type Drops, type RuleContext } from './rules';

/**
 * Sword import is literal: every colour note at or after the lead-in keeps its time, hand,
 * lane, row and arrow. Only bombs, chain links, notes before 5 s and unusable difficulties
 * are discarded; our chart rules are not applied.
 */

const noteKey = (n: SourceNote) => `${n.beat}|${n.color}|${n.x}|${n.y}`;

/**
 * The mapper's colour notes: plain notes and chain heads. A chain head placed on a colour
 * note is that note, not a second one. Arcs are ribbons between notes, not notes to cut.
 */
export function colourNotes(d: SourceDifficulty) {
  const plain = d.notes.filter((n) => n.from === 'note');
  const keys = new Set(plain.map(noteKey));
  const heads = d.notes.filter((n) => n.from === 'chain');
  const arcEnds = d.notes.filter((n) => n.from === 'arc');
  const notes = [...plain, ...heads.filter((n) => !keys.has(noteKey(n)))];
  return {
    notes,
    /** Chain heads that sit on a colour note. */
    headsOnNotes: heads.filter((n) => keys.has(noteKey(n))).length,
    /** Arc ends (ribbon ends, not notes) and how many of them sit on no colour note. */
    arcEnds: arcEnds.length,
    looseArcEnds: arcEnds.filter((n) => !keys.has(noteKey(n))).length,
  };
}

export const swordDirection = (dir: number): CutDirection => (dir === 8 ? 'any' : arrows[dir]);

/** One colour note as our slash note: colour → hand, lane 0–3 → column −2, −1, +1, +2, layer → row, arrow → direction, dot → any. */
export function literalSlash(n: TimedNote, offset: number, period: number): SlashNote {
  return { t: n.t, b: timed((n.t - offset) / period), k: 'slash', hand: n.hand, col: swordColumns[n.x], row: n.y as SlashNote['row'],
    dir: swordDirection(n.dir) };
}

export interface LiteralNotes {
  /** Kept notes, in time order (a stack in swing order). */
  notes: SlashNote[];
  /** The colour note behind each kept note. */
  source: TimedNote[];
  /** Colour notes in the difficulty (plain notes and chain heads). */
  sourceNotes: number;
  /** Discarded: before the lead-in, as the game itself drops them on load. */
  leadIn: number;
  /** Discarded: outside the song's audio. */
  outside: number;
  headsOnNotes: number;
  arcEnds: number;
  looseArcEnds: number;
}

/** Every colour note at or after the lead-in, as the mapper placed it. */
export function literalNotes(d: SourceDifficulty, clock: (beat: number) => number, duration: number, offset: number, period: number): LiteralNotes {
  const colour = colourNotes(d);
  const { notes: timedNotes, outside } = timeNotes({ ...d, notes: colour.notes }, clock, duration);
  const source = timedNotes.filter((n) => n.t >= LEAD_IN_SECONDS);
  return {
    notes: source.map((n) => literalSlash(n, offset, period)),
    source,
    sourceNotes: colour.notes.length,
    leadIn: timedNotes.length - source.length,
    outside,
    headsOnNotes: colour.headsOnNotes,
    arcEnds: colour.arcEnds,
    looseArcEnds: colour.looseArcEnds,
  };
}

/** Density of a literal chart: notes per second over the chart duration. */
export const swordDensity = (notes: number, duration: number) => notes / duration;

const byTime = (a: { t: number }, b: { t: number }) => a.t - b.t;
/** A body move that leaves every note playable (squat: low row and sideways or free cut; step and weave: the dodge side). */
const clearOf = (notes: readonly SlashNote[], b: SwordBody) => {
  const lo = b.t - 0.36,
    hi = b.t + (b.k === 'squat' ? b.len : 0.25) + 0.36;
  return notes.every((n) => n.t < lo || n.t > hi || bodyAllows(n, [b]));
};

export interface SwordBodies {
  /** Walls the map has (squat, step or weave after classification). */
  walls: number;
  /** Walls dropped because they conflict with a kept note. */
  wallsOnNotes: number;
  /** Walls dropped by the body-move limits (lead-in, quiet passage or song end, recovery between moves, leg load). */
  wallLimits: Drops;
  /** Walls kept as body moves. */
  wallsKept: number;
  /** Moves the generator's planner added where they displace no note, and planner moves rejected for touching a note. */
  added: number;
  addedRejected: number;
  quota: number;
}
export interface LiteralSword {
  chart: GeneratedSword;
  bodies: SwordBodies;
  /** Kept notes a body move leaves unplayable (0 by construction). */
  displaced: number;
}

/**
 * The literal sword chart: the kept notes untouched, wall moves that conflict with no note and
 * keep the body-move limits, then the generator's own planner on beats no note is near.
 * `cap` (the level's 15-second note cap, 0 for none) also keeps added moves inside that cap
 * (used by arranged imports; a literal BeatSaver chart passes none).
 */
export function literalSword(notes: readonly SlashNote[], wallBodies: readonly SwordBody[], ctx: RuleContext, beats: readonly number[],
  cap = 0): LiteralSword {
  const { s } = ctx;
  const build = (bodies: readonly SwordBody[]): GeneratedSword => {
    const chart: GeneratedSword = {
      format: 2,
      mode: 'sword',
      songId: s.id,
      title: s.title,
      audio: s.audio,
      duration: ctx.base.duration,
      bpm: s.bpm,
      offset: s.offset,
      difficulty: { ...ctx.base.difficulty, focus: '듀얼 소드' },
      notes: [...bodies, ...notes].sort(byTime),
      phrases: [],
      musicalRests: [],
    };
    const stats = chartStats(chart);
    chart.difficulty.avgHPM = Number(stats.avgHPM.toFixed(2));
    chart.difficulty.peakHPM = stats.peakHPM;
    return chart;
  };
  const clear = wallBodies.filter((b) => clearOf(notes, b));
  const wallLimits: Drops = {};
  const walls = limitBodies(clear, ctx, wallLimits);
  const placed = placeBodies(build(walls), ctx, beats, 0, bodyMargin.sword);
  let added = placed.filter((b) => clearOf(notes, b));
  if (cap > 0) {
    const occupied: { t: number }[] = [...notes, ...walls].map((n) => ({ t: n.t })).sort(byTime);
    added = added.filter((b) => {
      if (!fitsNoteWindow(occupied, b.t, cap)) return false;
      occupied.splice(lowerBound(occupied, b.t), 0, { t: b.t });
      return true;
    });
  }
  const bodies = [...walls, ...added].sort(byTime);
  const chart = build(bodies);
  const displaced = notes.filter((n) => !bodyAllows(n, bodies)).length;
  return {
    chart,
    displaced,
    bodies: { walls: wallBodies.length, wallsOnNotes: wallBodies.length - clear.length, wallLimits, wallsKept: walls.length,
      added: added.length, addedRejected: placed.length - added.length, quota: bodyQuota(ctx) },
  };
}
