import { localLibrary, libraryEvent } from './local';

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
  source: 'bundled' | 'local';
}

interface ManifestRow
  extends Pick<SongEntry, 'id' | 'title' | 'artist' | 'bpm' | 'duration' | 'stats' | 'environment'> {
  charts: Partial<Record<Difficulty, string>>;
  audio?: string;
  analysis?: string;
  cover?: string;
}

async function bundledLibrary(): Promise<SongEntry[]> {
  const base = new URL(import.meta.env.BASE_URL + 'songs/', document.baseURI);
  const response = await fetch(new URL('index.json', base), { cache: 'no-cache' });
  if (!response.ok) throw new Error('곡 목록을 불러올 수 없습니다 (' + response.status + ')');
  const rows: ManifestRow[] = await response.json();
  return rows.map(({ charts, audio, analysis, cover, ...meta }) => {
    const chartUrl: SongEntry['chartUrl'] = { easy: undefined, normal: undefined, hard: undefined };
    const difficulties = (Object.keys(chartUrl) as Difficulty[]).filter((d) => charts[d]);
    for (const d of difficulties) chartUrl[d] = new URL(charts[d]!, base).href;
    return {
      ...meta,
      audioUrl: new URL(audio ?? meta.id + '/audio.mp3', base).href,
      analysis: analysis && new URL(analysis, base).href,
      coverUrl: cover && new URL(cover, base).href,
      difficulties,
      chartUrl,
      source: 'bundled',
    };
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
  ];
}
