import {layoutPunches,orbRadius} from './punchLayout';
import {slashPoint,slashRadius} from './swordLayout';
import {readBladeStyle} from '../objects/swords/blades';
import type { SongEntry } from '../songs/library';
import type { Difficulty } from '../records/difficulty';
import type { GameMode, Profile } from './types';

/** Both modes lay notes out through one call; `spread` (sword only) widens or narrows the target field. */
type Layout=(...args:[...Parameters<typeof layoutPunches>,spread?:number])=>ReturnType<typeof layoutPunches>;
const layoutSlashes:Layout=(notes,eye,_reach,scale,_offsetCm,_difficulty,_depth,_squatEyes,spread=1)=>
  notes.map(n=>n.k==='slash'?slashPoint(n,eye,scale,spread):undefined);
const layoutBoxing:Layout=layoutPunches;
export const modes = {
  boxing: { title: '복싱', objects: 'orbs', layout:layoutBoxing, radius:orbRadius, judge:'strikeTracked', catalog:(song:SongEntry)=>song, prefix:'chart.' },
  sword: { title: '듀얼 소드', objects: 'swords', layout:layoutSlashes, radius:slashRadius, judge:'strikeBlade', catalog:(song:SongEntry)=>song.sword, prefix:'chart.sword.' },
} as const;

export const chartFile = (mode: GameMode, difficulty: Difficulty) => modes[mode].prefix + difficulty + '.json';
export const readMode = (value: unknown): GameMode => value === 'sword' ? 'sword' : 'boxing';
const setting = (value: unknown, fallback: number, min: number, max: number, step: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Number(Math.max(min, Math.min(max, Math.round(value / step) * step)).toFixed(2)) : fallback;
/** Degrees about the fist's lateral, forward and thumb axes, and centimetres along its outward, thumb and forward axes. */
export interface BladePose {readonly angles:readonly [number,number,number];readonly offset:readonly [number,number,number]}
export const BLADE_ANGLE_LIMIT = 90;
export const BLADE_OFFSET_LIMIT = 15;
/** Version 2 measures blade angles from the fist's thumb axis. Version 1 stored a pitch from the punch axis. */
export const SWORD_PROFILE_VERSION = 2;
export const CUT_SPEED_DEFAULT = 25, CUT_SPEED_MIN = 15, CUT_SPEED_MAX = 35, CUT_SPEED_STEP = 1;
/** Preserve the original preview stroke independently of the POWER setting. */
export const SWORD_FEEDBACK_SPEED = 6;
export function readCutSpeed(value:unknown){
  return typeof value==='number'&&value>=CUT_SPEED_MIN&&value<=CUT_SPEED_MAX
    ? Math.round(value/CUT_SPEED_STEP)*CUT_SPEED_STEP : CUT_SPEED_DEFAULT;
}
/** Target spacing as a percentage of the 0.36 m play lanes and rows. */
export const SWORD_SPREAD_MIN = 70, SWORD_SPREAD_MAX = 130, SWORD_SPREAD_STEP = 10;
export const swordSpread = (profile: Partial<Profile>) => setting(profile.swordSpread, 100, SWORD_SPREAD_MIN, SWORD_SPREAD_MAX, SWORD_SPREAD_STEP) / 100;
export const bladeAngleKeys = ['bladeAngleX', 'bladeAngleY', 'bladeAngleZ'] as const;
export const bladeOffsetKeys = ['bladeOffsetX', 'bladeOffsetY', 'bladeOffsetZ'] as const;
export function swordSettings(profile: Partial<Profile>) {
  const [bladeAngleX, bladeAngleY, bladeAngleZ] = bladeAngleKeys.map(key => setting(profile[key], 0, -BLADE_ANGLE_LIMIT, BLADE_ANGLE_LIMIT, 1));
  const [bladeOffsetX, bladeOffsetY, bladeOffsetZ] = bladeOffsetKeys.map(key => setting(profile[key], 0, -BLADE_OFFSET_LIMIT, BLADE_OFFSET_LIMIT, 1));
  return {
    swordProfileVersion: SWORD_PROFILE_VERSION,
    bladeLength: setting(profile.bladeLength, 1, .8, 1.2, .05),
    bladeAngleX, bladeAngleY, bladeAngleZ, bladeOffsetX, bladeOffsetY, bladeOffsetZ,
    cutJudge: profile.cutJudge === 'fitness' ? 'fitness' as const : 'swing' as const,
    cutSpeed: readCutSpeed(profile.cutSpeed),
    swordSpread: setting(profile.swordSpread, 100, SWORD_SPREAD_MIN, SWORD_SPREAD_MAX, SWORD_SPREAD_STEP),
    swordBlade: readBladeStyle(profile.swordBlade),
  };
}
/** The blade's six-axis pose for both hands (mirrored for the left). */
export const bladePose = (profile: Partial<Profile>): BladePose => {
  const s = swordSettings(profile);
  return { angles: [s.bladeAngleX, s.bladeAngleY, s.bladeAngleZ], offset: [s.bladeOffsetX, s.bladeOffsetY, s.bladeOffsetZ] };
};
