import type { VoiceLanguage } from './script';

/** How far the music steps back while the coach talks. */
export type VoiceDuck = 'light' | 'normal' | 'deep';
export type VoiceSettings = {voiceEnabled: boolean; voiceVolume: number; voiceLanguage: VoiceLanguage; voiceDuck: VoiceDuck};
export const voiceDefaults: VoiceSettings = {voiceEnabled: true, voiceVolume: 80, voiceLanguage: 'ko', voiceDuck: 'normal'};
export function readVoiceSettings(value: Partial<VoiceSettings>): VoiceSettings {
  return {
    voiceEnabled: value.voiceEnabled !== false,
    voiceVolume: Number.isFinite(value.voiceVolume) ? Math.max(0, Math.min(100, value.voiceVolume!)) : voiceDefaults.voiceVolume,
    voiceLanguage: value.voiceLanguage === 'en' ? 'en' : 'ko',
    voiceDuck: value.voiceDuck === 'light' || value.voiceDuck === 'deep' ? value.voiceDuck : 'normal',
  };
}

const duckDb = {light: -4, normal: -8, deep: -12} as const;
export const voiceDuckGain = (duck: VoiceDuck = voiceDefaults.voiceDuck) => 10 ** (duckDb[duck] / 20);
/** The guide fader is linear in every mode, including the shared countdown. */
export const voiceGain = (settings: Pick<VoiceSettings,'voiceEnabled'|'voiceVolume'>) =>
  settings.voiceEnabled ? settings.voiceVolume / 100 : 0;
