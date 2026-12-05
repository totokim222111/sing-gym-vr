import type { RigCoachId } from '../rig/selection';
import type { GameMode } from '../../game/types';
import chatjip from './script/chatjip.json';
import gemhwang from './script/gemhwang.json';
import claude from './script/claude.json';
import grok from './script/grok.json';
import deepseek from './script/deepseek.json';

export type VoiceLanguage = 'ko' | 'en';
export const voiceLanguages = ['ko', 'en'] as const;
export type VoiceEmotion = 'neutral' | 'happy' | 'excited' | 'calm' | 'serious' | 'teasing' | 'gentle' | 'urgent' | 'proud' | 'sleepy';
export type VoiceLine = {
  id: string; situation: string; ko: string; en: string; emotion: VoiceEmotion;
  intensity: number; pace: string; maxSec: number; priority: number;
  /** Only spoken in this game mode. Absent: both modes. */
  mode?: GameMode;
};
/** A line with no mode belongs to both modes; a tagged line only to its own. */
export const lineFits = (line: VoiceLine, mode: GameMode) => !line.mode || line.mode === mode;
export const voiceScripts = {chatjip, gemhwang, claude, grok, deepseek} as unknown as Record<RigCoachId, {name: string; lines: VoiceLine[]}>;

export class VoiceVariants {
  private previous = new Map<string, string>();
  constructor(private random = Math.random) {}

  pick(coach: RigCoachId, situation: string, eligible?: (line: VoiceLine) => boolean, mode: GameMode = 'boxing') {
    const key = coach + '/' + situation;
    const lines = voiceScripts[coach].lines.filter(line => line.situation === situation && lineFits(line, mode));
    const previous = lines.length > 1 ? this.previous.get(key) : undefined;
    const choices = lines.filter(line => line.id !== previous && (!eligible || eligible(line)));
    return choices[Math.floor(this.random() * choices.length)];
  }

  remember(coach: RigCoachId, line: VoiceLine) {
    this.previous.set(coach + '/' + line.situation, line.id);
  }
}
