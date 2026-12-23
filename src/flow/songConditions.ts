import {housings,housingId} from '../objects/orbs/housingRegistry';
import type { RigCoachId } from '../coach/rig/selection';
import type { Mood } from '../render/mood';
import type { EnvironmentMeta } from '../environments/types';
import type {GameMode} from '../game/types';
import {readShellStyle,shellStyles} from '../objects/swords/shells';

export type MoodChoice = Mood | 'random';
export type CoachChoice = RigCoachId | 'random';
/** What a song is played with. */
export interface SongChoices { housing:string; venue: string; mood: MoodChoice; coach: CoachChoice; mode?:GameMode }
/** The cards under the lobby. `gear` is the fist in boxing and the blade in dual sword. */
export interface LobbyChoices extends SongChoices { gear:string }
export type LobbyChoiceKind = keyof Omit<LobbyChoices,'mode'>;
export interface SongConditions { housing:string; venue: string; mood: Mood; coach: RigCoachId }

export const moodChoices = ['random', 'day', 'night'] as const;
export const readMoodChoice = (value: unknown): MoodChoice =>
  value === 'random' || value === 'night' ? value : 'day';

function pick<T>(options: readonly T[], previous: T | undefined, random: () => number): T {
  const candidates = options.length > 1 ? options.filter(value => value !== previous) : options;
  return candidates[Math.floor(random() * candidates.length)];
}

export function resolveSongConditions(
  preferences: SongChoices,
  venues: readonly EnvironmentMeta[],
  coaches: readonly RigCoachId[],
  previous?: SongConditions,
  retry = false,
  random = Math.random,
): SongConditions {
  if (retry && previous) return previous;
  const ids = venues.map(item => item.id);
  const venueId = preferences.venue === 'random' ? pick(ids, previous?.venue, random) : preferences.venue;
  const venue = venues.find(item => item.id === venueId) ?? venues[0];
  const mood = venue.fixedMood ?? (preferences.mood === 'random'
    ? pick(['day', 'night'] as const, previous?.mood, random)
    : preferences.mood);
  const coach = preferences.coach === 'random' ? pick(coaches, previous?.coach, random) : preferences.coach;
  const sword=preferences.mode==='sword';
  const housing=preferences.housing==='random'
    ? pick(sword?shellStyles:housings.map(item=>item.id),previous?.housing,random)
    : sword?readShellStyle(preferences.housing):housingId(preferences.housing);
  return {venue:venue.id,mood,coach,housing};
}
