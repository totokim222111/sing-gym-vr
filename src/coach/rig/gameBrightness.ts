import { readMood } from '../../render/mood';

/** Gain in display space, shared by the rig and its static fallback. */
export function callBrightness(mood: unknown) {
  return readMood(mood) === 'night' ? 0.8 : 1;
}
