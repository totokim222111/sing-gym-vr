import type { RawNote, SourceDifficulty, SourceNote } from './format';

/**
 * Approximate import of a difficulty that needs Noodle Extensions or Mapping Extensions:
 * fake and uninteractable notes go, every remaining note is snapped to the nearest of our
 * four lanes and three rows and its cut angle to the nearest of the eight directions (dots
 * stay free cuts). Time, hand and order do not change.
 *
 * Positions: Mapping Extensions precision values (≥ 1000: value / 1000 − 1, ≤ −1000:
 * value / 1000 + 1, both in lanes or layers) and extra lanes and layers (integers outside
 * the grid); Noodle custom coordinates (x = lane − 2, y = layer).
 * Angles in degrees, 0 a down cut and positive toward a right cut (the game's rotation):
 * Mapping Extensions 1000–1360 is measured clockwise (1090 is a left cut, so the angle is
 * −(value − 1000)); 2000–2360 are dots. Noodle v2 `_cutDirection` and the v3 offset `a`
 * use the game's sense.
 */

/** Reject when fewer notes than this remain (a judgement). */
export const minApproxNotes = 20;
/** Reject when more than this share of the notes moved further than one lane or row (an estimate, to be tuned). */
export const maxFarShare = 0.25;

/** How far each note moved when snapped (the larger of its lane and row distances). */
export interface SnapDistances {
  /** Not moved. */
  none: number;
  /** Up to half a lane or row. */
  half: number;
  /** Up to one lane or row. */
  one: number;
  /** Up to two. */
  two: number;
  /** Further than two. */
  more: number;
}
export interface ApproxReport {
  /** Colour notes as written (plain notes, arc ends and chain heads), fake ones in their own arrays included. */
  sourceNotes: number;
  /** Fake or uninteractable notes dropped. */
  dropped: number;
  /** Notes whose lane, row or angle changed. */
  snapped: number;
  /** Notes whose cut angle was snapped to one of the eight directions. */
  angles: number;
  /** Notes moved further than one lane or row, and their share of the interactable notes. */
  far: number;
  farShare: number;
  distances: SnapDistances;
  /** Same hand, same cell, same time after snapping: one kept. */
  duplicates: number;
  /** Notes kept (arc ends excluded). */
  kept: number;
  /** Walls an extension changed (fake, custom position or size, precision lanes): dropped. */
  wallsDropped: number;
  reject?: string;
}

/** A position written with Mapping Extensions precision or as an extra lane, in lanes or layers. */
export function extendedPosition(value: number) {
  if (value >= 1000) return value / 1000 - 1;
  if (value <= -1000) return value / 1000 + 1;
  return value;
}

/** The game's rotation of each arrow (0 down, positive toward right). */
const arrowAngles = [180, 0, -90, 90, -135, 135, -45, 45];
const byAngle = new Map(arrowAngles.map((a, dir) => [(a + 360) % 360, dir]));

/** The cut angle in degrees, or undefined for a dot. */
export function cutAngle(n: Pick<RawNote, 'dir' | 'angle' | 'offset'>): number | undefined {
  const { dir } = n;
  if (dir >= 1000 && dir <= 1360) return -(dir - 1000) + (n.offset ?? 0);
  if ((dir >= 2000 && dir <= 2360) || dir === 8) return undefined;
  if (!Number.isInteger(dir) || dir < 0 || dir > 8) return undefined;
  if (n.angle !== undefined) return n.angle + (n.offset ?? 0);
  return arrowAngles[dir] + (n.offset ?? 0);
}
/** The nearest of the eight arrows to an angle (ties go clockwise from down: the lower multiple of 45°). */
export function snapAngle(angle: number) {
  const step = Math.round(angle / 45 - 1e-9);
  return byAngle.get((((step * 45) % 360) + 360) % 360)!;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function approximate(d: SourceDifficulty): { data: SourceDifficulty; report: ApproxReport } {
  const raw = d.raw ?? d.notes;
  const distances: SnapDistances = { none: 0, half: 0, one: 0, two: 0, more: 0 };
  let dropped = d.fakeNotes ?? 0,
    snapped = 0,
    angles = 0,
    far = 0,
    duplicates = 0;
  const seen = new Set<string>();
  const notes: SourceNote[] = [];
  let interactable = 0;
  for (const n of raw as readonly RawNote[]) {
    if (n.fake) { dropped++; continue; }
    interactable++;
    const lane = n.position ? n.position[0] + 2 : extendedPosition(n.x);
    const row = n.position ? n.position[1] : extendedPosition(n.y);
    // A missing lane or layer counts as moved further than any snap.
    const known = Number.isFinite(lane) && Number.isFinite(row);
    const x = known ? clamp(Math.round(lane), 0, 3) : 0,
      y = known ? clamp(Math.round(row), 0, 2) : 0;
    const moved = known ? Math.max(Math.abs(lane - x), Math.abs(row - y)) : Infinity;
    if (moved <= 1e-9) distances.none++;
    else if (moved <= 0.5 + 1e-9) distances.half++;
    else if (moved <= 1 + 1e-9) distances.one++;
    else if (moved <= 2 + 1e-9) distances.two++;
    else distances.more++;
    if (moved > 1 + 1e-9) far++;
    const angle = cutAngle(n);
    const dir = angle === undefined ? 8 : snapAngle(angle);
    const turned = angle !== undefined && Math.abs((((angle - arrowAngles[dir]) % 360) + 540) % 360 - 180) > 1e-6;
    const unknown = angle === undefined && n.dir !== 8 && !(n.dir >= 2000 && n.dir <= 2360);
    if (turned || unknown) angles++;
    if (moved > 1e-9 || turned || unknown) snapped++;
    if (n.from !== 'arc') {
      const key = `${n.beat}|${n.color}|${x}|${y}|${n.from}`;
      if (seen.has(key)) { duplicates++; continue; }
      seen.add(key);
    }
    notes.push({ beat: n.beat, x, y, color: n.color as 0 | 1, dir, from: n.from });
  }
  const customWalls = new Set(d.customWalls ?? []);
  const kept = notes.filter((n) => n.from !== 'arc').length;
  const farShare = far / Math.max(1, interactable);
  const report: ApproxReport = { sourceNotes: raw.length + (d.fakeNotes ?? 0), dropped, snapped, angles, far, farShare, distances, duplicates, kept,
    wallsDropped: customWalls.size };
  if (kept < minApproxNotes) report.reject = `근사 후 노트 ${kept}개 (${minApproxNotes}개 미만)`;
  else if (farShare > maxFarShare + 1e-9)
    report.reject = `노트의 ${(farShare * 100).toFixed(1)}%가 한 칸보다 멀리 옮겨짐 (${maxFarShare * 100}% 초과)`;
  const data: SourceDifficulty = { ...d, notes, offGrid: 0, walls: d.walls.filter((_, i) => !customWalls.has(i)), customWalls: undefined, raw: undefined };
  return { data, report };
}
