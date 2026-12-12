import type { Difficulty, SongEntry } from '../songs/library';
import { presentFavorites, type FavoritesState } from '../songs/favorites';
import type { Progress } from './progress';

export type LastSong = string | Pick<SongEntry, 'id' | 'bpm'> | null | undefined;
export interface NextSongOptions { difficulty: Difficulty; allowed?: ReadonlySet<string> }
function playableSongs(library:readonly SongEntry[],{difficulty,allowed}:NextSongOptions) {
  return library.filter(song => (!allowed || allowed.has(song.id)) && song.difficulties.includes(difficulty));
}
export type RecommendationReason = '처음 하는 곡' | '오랜만인 곡' | '비슷한 빠르기';
export interface Recommendation { song: SongEntry; reason: RecommendationReason }

const lastId = (last: LastSong) => typeof last === 'string' ? last : last?.id;

export function recommendNext(
  library: readonly SongEntry[], progress: Progress, last: LastSong, options: NextSongOptions,
): Recommendation | undefined {
  const id = lastId(last);
  const playable = playableSongs(library,options);
  const alternatives = playable.filter(song => song.id !== id);
  const candidates = alternatives.length ? alternatives : playable;
  const bpm = (typeof last === 'object' && last ? last.bpm : library.find(song => song.id === id)?.bpm) ?? NaN;
  const played = new Map<string, number>();
  for (const record of progress.records) {
    if (!record.plays || (record.mode??'boxing')!==(library[0]?.mode??'boxing')) continue;
    const time = record.lastPlayedAt === null ? -Infinity : Date.parse(record.lastPlayedAt);
    played.set(record.songId, Math.max(played.get(record.songId) ?? -Infinity, time));
  }
  const ranked = candidates.map(song => ({
    song,
    played: played.has(song.id),
    time: played.get(song.id) ?? -Infinity,
    bpmDistance: (Number.isFinite(bpm) && Number.isFinite(song.bpm)) ? Math.abs(song.bpm - bpm) : Infinity,
  })).sort((a, b) => Number(a.played) - Number(b.played) || a.time - b.time || a.bpmDistance - b.bpmDistance);

  const [first, second] = ranked;
  if (!first) return undefined;
  if (!first.played) return { song: first.song, reason: '처음 하는 곡' };
  const tempoBrokeTie = second && first.time === second.time && first.bpmDistance < second.bpmDistance;
  return { song: first.song, reason: tempoBrokeTie ? '비슷한 빠르기' : '오랜만인 곡' };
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
