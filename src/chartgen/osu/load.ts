import { ruleDefaults, type Settings } from '../settings';
import type { OpenedOsu } from './osz';
export { openOsz as openOsuSet } from './osz';

/** The settings our generators get for an imported osu! set. */
export function osuImportSettings(set: OpenedOsu, audio = 'audio.' + set.audioExtension): Settings {
  const { id, title, bpm, offset } = set.song;
  return { ...ruleDefaults, id, title, audio, bpm, offset };
}
