import type { ContactMargin } from './judge';
import type { DuckDepth } from './playerHeight';
import type { HitImpact } from './hitImpact';
import type { OrbSpeedMode } from './punchSpeed';
import type { GloveAngles,GlovePosition } from './gloveCalibration';

export type Hand = 'L' | 'R';
export type Direction = 'F' | 'U' | 'D' | 'L' | 'R' | 'UL' | 'UR' | 'DL' | 'DR';
export type PunchRow = 'high' | 'mid' | 'low';
export type GloveForward = readonly [number, number, number];
export type HitSfx = 'A' | 'B' | 'C';
export interface PunchNote { t: number; b: number; k: 'punch'; hand: Hand; row: PunchRow; col: number; dir: Direction }
export interface SquatNote {t:number;b:number;k:'squat';len:number}
export interface WeaveNote {t:number;b:number;k:'weave';dir:'LR'|'RL'}
export interface StepNote {t:number;b:number;k:'step';side:Hand}
export interface GuardNote {t:number;b:number;k:'guard';count:number;interval:number}
export type BodyNote=SquatNote|WeaveNote|StepNote|GuardNote;
export type BodyKind=BodyNote['k'];
export type Note=PunchNote|BodyNote;
export interface Chart { format: 2; songId: string; title: string; audio: string; duration: number; bpm: number; offset: number; difficulty: { id: 'easy' | 'normal' | 'hard'; avgHPM: number; peakHPM: number; focus: string }; notes: Note[] }
export interface Song { id: string; title: string; artist: string; duration: number; bpm: number; charts: { easy: string; normal: string } }
export interface Profile { flightLead?:number; profileVersion?:number; orbHeightCm?:number; duckDepth?:DuckDepth; housing?: string; contactMargin?: ContactMargin; height: number; weight: number; offsetMs: number; maxSpeed: number; reach: number; orbSpeedMode?:OrbSpeedMode; orbSpeed?:number; orbScale?: number; hitSfx?: HitSfx; hitImpact?: HitImpact; gloveCalibrationVersion?:number; gloveLegacyAxes?:boolean; glovePosition?:GlovePosition; gloveRightPosition?:GlovePosition; gloveAngles?: GloveAngles; gloveRightAngles?: GloveAngles; separateHands?: boolean; gloveSize?:number; gloveShape?:import('../render/models').GloveShape; gloveLeft?: GloveForward; gloveRight?: GloveForward; gloveTiltBase?: readonly [GloveForward,GloveForward]; jump?: boolean }
export interface Profile { powerSpeed?:number }
