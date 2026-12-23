import * as T from 'three';

export type Hand = 'L' | 'R';
/** The glowing sphere in the hand's colour. The index in this list is the shader's BEAD define. */
export const beadStyles = ['gel','plasma','crystal'] as const;
/** The hard cone around it. The index in this list is the shader's SHELL define. */
export const shellStyles = ['steel','rune','lacquer','bamboo'] as const;
export type BeadStyle = typeof beadStyles[number];
export type ShellStyle = typeof shellStyles[number];
export type NoteKind = 'directional' | 'any';
export type XYZ = Readonly<{x:number; y:number; z:number}>;
export interface SwordNote {
  position: XYZ;
  /** Counterclockwise radians from local +Y toward -X, viewed from +Z. */
  angle: number;
  hand: Hand;
  kind: NoteKind;
  scale?: number;
  /**
   * A stable per-note value in [0,1): the phase of the jelly wobble, the turn of the plasma filaments and the
   * timing of the crystal sparkle. The game passes the chart index; without it the art hashes the note's
   * lattice position (x, y and angle, not the flight depth), so a flying note keeps its phase.
   */
  seed?: number;
}
/** Geometry units: the gel sphere's radius in the note model. */
export const CORE_RADIUS = .104;
/** Visual sphere radius at target size 1, matching slashRadius(1): 95% of the boxing orb. */
export const SPHERE_RADIUS = .152;
/** Constant model-to-game scale that brings the sphere to SPHERE_RADIUS × target size. */
export const NOTE_GROWTH = SPHERE_RADIUS / CORE_RADIUS;
/** The cone tip stands out beyond the sphere by this fraction of its earlier length. */
export const CONE_PROTRUSION = .45;
export const NOTE_SCALE = 1.25;
export const CUT_SECONDS = .32;
// Fraction of the burst occupied by the two large fragments. Only fine sparks
// linger through the last beat subdivision of a fast sequence.
export const SPLIT_END = .78;
export const CLANG_SECONDS = .19;
export const DEFAULT_BLADE = 1;
export const bladeLength = (m:number) => T.MathUtils.clamp(m,.8,1.2);
// The project palette lives in render/style, whose import also loads DOM fonts.
// Keep these two sRGB swatches usable in workers and standalone three.js scenes.
export const HAND_COLORS = {L:'#3fd6b0', R:'#ff7a59'} as const;
export const handTint = {L:new T.Color(HAND_COLORS.L), R:new T.Color(HAND_COLORS.R)};
