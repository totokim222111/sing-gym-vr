import type { Difficulty } from '../records';
import { difficulties } from '../records/difficulty';
import type { Selection, SongEntry } from './types';

/**
 * A song may lack levels in the current mode (an imported map gives only the levels it has), or
 * have none at all. Missing levels are shown greyed out and can never be selected or started.
 */
type Charted = Pick<SongEntry, 'charts'>;

export const hasLevel = (song: Charted | undefined, difficulty: Difficulty) => !!song?.charts[difficulty];
export const hasLevels = (song: Charted | undefined) => difficulties.some((d) => hasLevel(song, d));

/** The level of `song` nearest to `preferred`; ties go to the easier one. Undefined when the song has none. */
export function nearestLevel(song: Charted | undefined, preferred: Difficulty): Difficulty | undefined {
  const at = difficulties.indexOf(preferred);
  return difficulties.filter((d) => hasLevel(song, d))
    .sort((a, b) => Math.abs(difficulties.indexOf(a) - at) - Math.abs(difficulties.indexOf(b) - at) ||
      difficulties.indexOf(a) - difficulties.indexOf(b))[0];
}

/**
 * The selection for a requested song and preferred level: the song itself when it has a level in
 * this mode, otherwise the first song that does; the preferred level, otherwise the nearest one.
 */
export function resolveSelection(songs: readonly SongEntry[], initial?: Partial<Selection>): Selection {
  const requested = songs.find((item) => item.id === initial?.songId);
  const song = (hasLevels(requested) ? requested : undefined) ?? songs.find(hasLevels) ?? requested ?? songs[0];
  const preferred = initial?.difficulty ?? 'normal';
  return { songId: song?.id ?? '', difficulty: nearestLevel(song, preferred) ?? preferred };
}

/** A selection can start only when its song has that level in this mode. */
export const canStart = (songs: readonly SongEntry[], selection: Selection) =>
  hasLevel(songs.find((song) => song.id === selection.songId), selection.difficulty);

/**
 * The player's chosen level, kept apart from the level shown for the selected song: moving to a
 * song that lacks it shows the nearest level without overwriting the choice.
 */
export class LevelPreference {
  constructor(public preferred: Difficulty = 'normal') {}
  /** Select a song at the preferred level or the nearest one it has. */
  select(songs: readonly SongEntry[], songId: string): Selection {
    return resolveSelection(songs, { songId, difficulty: this.preferred });
  }
  /** The player picks a level: only one the song has, and it becomes the preference. */
  choose(songs: readonly SongEntry[], selection: Selection, difficulty: Difficulty): Selection | undefined {
    if (!hasLevel(songs.find((song) => song.id === selection.songId), difficulty)) return undefined;
    this.preferred = difficulty;
    return { ...selection, difficulty };
  }
}

/**
 * The lobby's random song: the host's pick (which avoids recent songs) when it is a visible song
 * with a level, else a random visible song that has one. Never a song without a level in this mode.
 */
export function randomLobbySong<T extends { song: SongEntry }>(visible: readonly T[], currentId: string, candidateId: string | undefined,
  random = Math.random): SongEntry | undefined {
  const alternatives = visible.filter(({ song }) => song.id !== currentId && hasLevels(song));
  if (!alternatives.length) return undefined;
  return (alternatives.find((entry) => entry.song.id === candidateId) ?? alternatives[Math.floor(random() * alternatives.length)]).song;
}
