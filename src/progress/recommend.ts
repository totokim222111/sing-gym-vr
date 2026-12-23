import type { Difficulty, SongEntry } from '../songs/library';
import { presentFavorites, type FavoritesState } from '../songs/favorites';
import type { Progress } from './progress';

export type LastSong = string | Pick<SongEntry, 'id' | 'bpm'> | null | undefined;
export interface NextSongOptions { difficulty: Difficulty; allowed?: ReadonlySet<string> }
function playableSongs(library:readonly SongEntry[],{difficulty,allowed}:NextSongOptions) {
  return library.filter(song => (!allowed || allowed.has(song.id)) && song.difficulties.includes(difficulty));
}
export type RecommendationReason = '처음 하는 곡' | '오랜만인 곡' | '비슷한 빠르기' | '즐겨찾기' | '기록 갱신 도전' | '분위기 바꾸기' | '가볍게 마무리';
export interface Recommendation { song: SongEntry; reason: RecommendationReason }

const lastId = (last: LastSong) => typeof last === 'string' ? last : last?.id;
const lastTempo = (library: readonly SongEntry[], last: LastSong) =>
  (typeof last === 'object' && last ? last.bpm : library.find(song => song.id === last)?.bpm) ?? NaN;

/** Unplayed songs first, then the longest untouched, then the nearest tempo. */
function rankSongs(library: readonly SongEntry[], candidates: readonly SongEntry[], progress: Progress, last: LastSong) {
  const bpm = lastTempo(library, last);
  const played = new Map<string, number>();
  for (const record of progress.records) {
    if (!record.plays || (record.mode??'boxing')!==(library[0]?.mode??'boxing')) continue;
    const time = record.lastPlayedAt === null ? -Infinity : Date.parse(record.lastPlayedAt);
    played.set(record.songId, Math.max(played.get(record.songId) ?? -Infinity, time));
  }
  return candidates.map(song => ({
    song,
    played: played.has(song.id),
    time: played.get(song.id) ?? -Infinity,
    bpmDistance: (Number.isFinite(bpm) && Number.isFinite(song.bpm)) ? Math.abs(song.bpm - bpm) : Infinity,
  })).sort((a, b) => Number(a.played) - Number(b.played) || a.time - b.time || a.bpmDistance - b.bpmDistance);
}

export function recommendNext(
  library: readonly SongEntry[], progress: Progress, last: LastSong, options: NextSongOptions,
): Recommendation | undefined {
  const id = lastId(last);
  const playable = playableSongs(library,options);
  const alternatives = playable.filter(song => song.id !== id);
  const [first, second] = rankSongs(library, alternatives.length ? alternatives : playable, progress, last);
  if (!first) return undefined;
  if (!first.played) return { song: first.song, reason: '처음 하는 곡' };
  const tempoBrokeTie = second && first.time === second.time && first.bpmDistance < second.bpmDistance;
  return { song: first.song, reason: tempoBrokeTie ? '비슷한 빠르기' : '오랜만인 곡' };
}

/** Tempo distance on a musical scale: half and double time feel alike. */
const tempoStep = (a: number, b: number) => {
  const octaves = Math.abs(Math.log2(a / b));
  return Math.min(octaves, Math.abs(octaves - 1));
};
export const NEXT_CHOICES = 3;
/** From this much play in one visit, one offer is a lighter song to finish with. */
export const WIND_DOWN_SECONDS = 15 * 60;
export interface NextSetOptions extends NextSongOptions {
  favorites?: ReadonlySet<string>;
  /** Songs offered before. They return only when nothing else is left. */
  skip?: ReadonlySet<string>;
  /** After a long session one offer is an easy song to wind down with. */
  windDown?: boolean;
}

/**
 * Up to three different songs to pick from after a workout, each with its own reason: what the list
 * suggests first, a familiar pace (or a favourite), and a goal to beat (or a change of mood).
 * The song just played is never among them; "play again" is its own button.
 */
export function recommendSet(
  library: readonly SongEntry[], progress: Progress, last: LastSong, options: NextSetOptions,
): Recommendation[] {
  const { difficulty, favorites, skip, windDown } = options;
  const id = lastId(last), mode = library[0]?.mode ?? 'boxing';
  const all = playableSongs(library, options).filter(song => song.id !== id);
  const size = Math.min(NEXT_CHOICES, all.length);
  const unseen = all.filter(song => !skip?.has(song.id));
  const ranked = rankSongs(library, unseen, progress, last);
  const recent = new Set(progress.recent.filter(run => (run.mode ?? 'boxing') === mode).slice(0, 5).map(run => run.songId));
  const picks: Recommendation[] = [];
  const free = () => ranked.filter(({ song }) => !picks.some(pick => pick.song.id === song.id));
  const add = (entry: { song: SongEntry } | undefined, reason: RecommendationReason) => {
    if (entry && picks.length < size) picks.push({ song: entry.song, reason });
    return !!entry;
  };
  const played = (entry: ReturnType<typeof free>[number]) => entry.played ? '오랜만인 곡' as const : '처음 하는 곡' as const;
  const first = free()[0];
  if (first) add(first, played(first));

  const favorite = free().find(({ song }) => favorites?.has(song.id) && !recent.has(song.id));
  const tempo = lastTempo(library, last);
  const known = Number.isFinite(tempo) && tempo > 0;
  const nearest = () => known ? free().filter(({ song }) => song.bpm > 0 && !recent.has(song.id) && tempoStep(song.bpm, tempo) < .06)[0] : undefined;
  if (!add(favorite, '즐겨찾기')) add(nearest(), '비슷한 빠르기');

  const effort = (song: SongEntry) => song.stats?.[difficulty]?.hpm;
  const easiest = () => free().filter(({ song }) => effort(song) !== undefined).sort((a, b) => effort(a.song)! - effort(b.song)!)[0];
  const nearlyBest = () => {
    const rest = new Map(free().map(entry => [entry.song.id, entry]));
    return progress.records.filter(record => record.difficulty === difficulty && (record.mode ?? 'boxing') === mode &&
      rest.has(record.songId) && !!record.best?.run && record.best.run.rank !== 'S')
      .sort((a, b) => b.best!.run!.accuracy - a.best!.run!.accuracy).map(record => rest.get(record.songId))[0];
  };
  const change = () => known ? free().find(({ song }) => song.bpm > 0 && !recent.has(song.id) && tempoStep(song.bpm, tempo) >= .24) : undefined;
  if (!(windDown && add(easiest(), '가볍게 마무리')) && !add(nearlyBest(), '기록 갱신 도전')) add(change(), '분위기 바꾸기');

  for (const entry of free()) add(entry, played(entry));
  // The last page of offers is topped up with songs shown earlier instead of shrinking.
  if (picks.length < size) for (const entry of rankSongs(library, all.filter(song => skip?.has(song.id)), progress, last)) add(entry, played(entry));
  return picks;
}

export function randomNext(
  library: readonly SongEntry[], progress: Progress, last: LastSong,
  options: NextSongOptions & { favorites?: FavoritesState; random?: () => number },
): SongEntry | undefined {
  const { favorites, random = Math.random } = options;
  const playable = playableSongs(library,options);
  const preferred = favorites?.only ? presentFavorites(playable, favorites.ids) : [];
  const candidates = preferred.length >= 2 ? preferred : playable;
  const id = lastId(last);
  const recent = [...new Set([id, ...progress.recent.filter(run=>(run.mode??'boxing')===(library[0]?.mode??'boxing')).map(run => run.songId)].filter(value => value !== undefined))].slice(0, 2);
  const fresh = candidates.filter(song => !recent.includes(song.id));
  const alternatives = candidates.filter(song => song.id !== recent[0]);
  const pool = fresh.length ? fresh : alternatives.length ? alternatives : candidates;
  return pool.length ? pool[Math.floor(random() * pool.length)] : undefined;
}
