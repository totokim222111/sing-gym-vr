import { localLibrary, libraryEvent } from './local';
import { displayTitle, readSongSource, type SongSource } from './format';

import {modes} from '../game/modes';
import type { GameMode } from '../game/types';
export type Difficulty = 'easy' | 'normal' | 'hard';
export interface SongEntry {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  duration: number;
  audioUrl: string;
  analysis?: string;
  coverUrl?: string;
  environment?: string;
  difficulties: Difficulty[];
  chartUrl: Record<Difficulty, string | undefined>;
  stats?: Partial<Record<Difficulty, { notes: number; hpm: number; bodyMoves?: number; peakHPM?: number; kcalPerKg?: number }>>;
  mode?: GameMode;
  sword?: Pick<SongEntry,'difficulties'|'chartUrl'|'stats'>;
  source: 'bundled' | 'local';
  /** Storage location and the difficulty an imported map was made from are independent. */
  imported?: SongSource;
}

interface ManifestRow
  extends Pick<SongEntry, 'id' | 'title' | 'artist' | 'bpm' | 'duration' | 'stats' | 'environment'> {
  charts: Partial<Record<Difficulty, string>>;
  sword?: Pick<ManifestRow,'charts'|'stats'>;
  audio?: string;
  analysis?: string;
  cover?: string;
  source?: SongSource;
}

function importedMap(value:unknown) {
  if(value===undefined)return;
  // Metadata in older libraries was optional. A bad tag should not hide a valid chart.
  try{return readSongSource(value);}catch{return;}
}

async function bundledLibrary(): Promise<SongEntry[]> {
  const base = new URL(import.meta.env.BASE_URL + 'songs/', document.baseURI);
  const response = await fetch(new URL('index.json', base), { cache: 'no-cache' });
  if (!response.ok) throw new Error('곡 목록을 불러올 수 없습니다 (' + response.status + ')');
  const rows: ManifestRow[] = await response.json();
  function paths(charts:ManifestRow['charts']) {
    const chartUrl: SongEntry['chartUrl'] = { easy: undefined, normal: undefined, hard: undefined };
    const difficulties = (Object.keys(chartUrl) as Difficulty[]).filter((d) => charts[d]);
    for (const d of difficulties) chartUrl[d] = new URL(charts[d]!, base).href;
    return {chartUrl,difficulties};
  }
  return rows.map(({charts,sword,audio,analysis,cover,source,...meta})=>({
      ...meta,
      audioUrl: new URL(audio ?? meta.id + '/audio.mp3', base).href,
      analysis: analysis && new URL(analysis, base).href,
      coverUrl: cover && new URL(cover, base).href,
      ...paths(charts),
      ...(sword && {sword:{...paths(sword.charts),stats:sword.stats}}),
      source:'bundled',
      imported:importedMap(source),
  }));
}
export function modeLibrary(library: readonly SongEntry[], mode: GameMode): SongEntry[] {
  return library.flatMap(song => {
    const entry = modes[mode].catalog(song);
    return entry?.difficulties.length ? [{...song,...entry,mode}] : [];
  });
}
const noCharts = (): Pick<SongEntry,'difficulties'|'chartUrl'|'stats'> =>
  ({ difficulties: [], chartUrl: { easy: undefined, normal: undefined, hard: undefined }, stats: {} });
/**
 * Every song for the song list of one mode: a song with no level in this mode is still listed,
 * with no difficulties (shown greyed out and never started). Playable songs are `modeLibrary`.
 */
export function modeListing(library: readonly SongEntry[], mode: GameMode): SongEntry[] {
  return library.map(song => {
    const entry = modes[mode].catalog(song);
    return {...song,...(entry?.difficulties.length ? entry : noCharts()),mode};
  });
}
/** Re-read on this window event when rendering a persistent selection screen. */
export { libraryEvent };
if (import.meta.hot)
  import.meta.hot.on('songs:changed', () => window.dispatchEvent(new Event(libraryEvent)));

export async function loadLibrary(): Promise<SongEntry[]> {
  const [bundled, local] = await Promise.allSettled([bundledLibrary(), localLibrary()]);
  if (bundled.status === 'rejected' && (local.status === 'rejected' || !local.value.length))
    throw bundled.reason;
  return [
    ...(bundled.status === 'fulfilled' ? bundled.value : []),
    ...(local.status === 'fulfilled' ? local.value : []),
  ].map(song => ({ ...song, title: displayTitle(song.title) }));
}
