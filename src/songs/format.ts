import type { Difficulty, SongEntry } from './library';
import type { MenuChart } from '../records/chartStats';
import { chartStats } from '../records/chartStats';
import { estimateKcal } from '../records/estimate';

export const difficulties: Difficulty[] = ['easy', 'normal', 'hard'];
export interface SongMeta {
  title: string;
  artist: string;
  bpm: number;
  duration: number;
  offset: number;
  audio: string;
  environment?: string;
  cover?: string;
}
export interface ManifestRow extends SongMeta {
  id: string;
  charts: Partial<Record<Difficulty, string>>;
  analysis?: string;
  stats: NonNullable<SongEntry['stats']>;
}
export const audioName = /^[^/\\:\x00-\x1f]+\.(mp3|ogg|m4a|wav|flac)$/i;
export function songId(title: string) {
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/, '');
}
export function validId(id: string) {
  return !!id && id === songId(id) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id);
}
export function noteStats(chart: MenuChart) {
  const stats = chartStats(chart);
  return {
    notes: chart.notes.length,
    hpm: Number(stats.avgHPM.toFixed(2)),
    bodyMoves: Object.values(stats.body).reduce((a, b) => a + b, 0),
    peakHPM: stats.peakHPM,
    kcalPerKg: estimateKcal(chart, 1),
  };
}
export interface SongPackage {
  id: string;
  meta: SongMeta;
  audio: Blob;
  charts: Partial<Record<Difficulty, MenuChart>>;
  analysis?: object;
}
export function packageFiles(pkg: SongPackage): Record<string, Blob> {
  const json = (value: unknown) => new Blob([JSON.stringify(value)], { type: 'application/json' });
  const files: Record<string, Blob> = { [pkg.meta.audio]: pkg.audio, 'song.json': json(pkg.meta) };
  for (const d of difficulties) if (pkg.charts[d]) files['chart.' + d + '.json'] = json(pkg.charts[d]);
  if (pkg.analysis) files['analysis.json'] = json(pkg.analysis);
  return files;
}
