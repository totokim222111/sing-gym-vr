import type { Difficulty, SongEntry } from './library';
import type { MenuChart } from '../records/chartStats';
import { chartStats } from '../records/chartStats';
import { estimateKcal } from '../records/estimate';
import { withoutSwordArcs } from '../game/chart';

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
  /** Where an imported song came from. Imported songs are for private servers only. */
  source?: SongSource;
  /** Seconds into the audio where a menu preview should start (an imported osu! set's PreviewTime). */
  preview?: number;
}
/**
 * Where an imported level came from: the map's chart as is, thinned, approximated from an
 * extension map (`approx`: fake notes dropped and notes snapped), or our auto chart. A level the
 * map could not give is absent.
 */
export type ChartOrigin = { from: string; kept: number; kind: 'as-is' | 'thinned' | 'auto' | 'approx'; approx?: { dropped: number; snapped: number } };
export type ImportedLevels = { boxing: Partial<Record<Difficulty, ChartOrigin>>; sword: Partial<Record<Difficulty, ChartOrigin>> };
export interface BeatSaverSource {
  kind: 'beatsaver';
  /** BeatSaver map key, or '' for a dropped zip without one. */
  id: string;
  hash: string;
  mapper: string;
  url: string;
  levels: ImportedLevels;
}
/** An osu! beatmap set (`.osz`), arranged into our charts by our rules. */
export interface OsuSource {
  kind: 'osu';
  /** BeatmapSetID, or '' when the set has none (the song id then carries a content hash). */
  id: string;
  /** The set's Creator. */
  mapper: string;
  /** https://osu.ppy.sh/beatmapsets/<id>, or '' without a set id. */
  url: string;
  levels: ImportedLevels;
}
export type SongSource = BeatSaverSource | OsuSource;
/** Song source kinds that are imported maps (never published to the public build). */
export const importedKinds = ['beatsaver', 'osu'] as const;
const origin = (value: unknown): ChartOrigin => {
  const o = value as ChartOrigin;
  if (!o || typeof o !== 'object' || typeof o.from !== 'string' || o.from.length > 40 ||
      !(o.kept >= 0 && o.kept <= 1) || !['as-is', 'thinned', 'auto', 'approx'].includes(o.kind))
    throw Error('가져온 맵의 난이도 정보를 확인해 주세요.');
  const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1e6;
  if (o.approx !== undefined && (o.kind !== 'approx' || !o.approx || typeof o.approx !== 'object' ||
      !count(o.approx.dropped) || !count(o.approx.snapped)))
    throw Error('가져온 맵의 난이도 정보를 확인해 주세요.');
  return { from: o.from, kept: o.kept, kind: o.kind, ...(o.approx && { approx: { dropped: o.approx.dropped, snapped: o.approx.snapped } }) };
};
/** Validate the optional `source` of a song record and return a clean copy. */
export function readSongSource(value: unknown): SongSource {
  const s = value as SongSource;
  const shape = !!s && typeof s === 'object' && typeof s.id === 'string' && typeof s.mapper === 'string' && s.mapper.length <= 200 &&
    typeof s.url === 'string' && !!s.levels && typeof s.levels === 'object';
  const beatsaver = shape && s.kind === 'beatsaver' && /^[0-9a-z]{0,12}$/.test(s.id) && typeof s.hash === 'string' &&
    /^[0-9a-f]{0,64}$/.test(s.hash) && (s.url === '' || /^https:\/\/beatsaver\.com\/maps\/[0-9a-z]{1,12}$/.test(s.url));
  const osu = shape && s.kind === 'osu' && /^[0-9]{0,10}$/.test(s.id) &&
    (s.url === '' ? s.id === '' : s.url === 'https://osu.ppy.sh/beatmapsets/' + s.id && s.id !== '');
  if (!beatsaver && !osu) throw Error('가져온 맵 정보를 확인해 주세요.');
  const levels: ImportedLevels = { boxing: {}, sword: {} };
  for (const mode of ['boxing', 'sword'] as const) {
    const group = s.levels[mode] ?? {};
    if (typeof group !== 'object') throw Error('가져온 맵의 난이도 정보를 확인해 주세요.');
    for (const [d, o] of Object.entries(group)) {
      if (!difficulties.includes(d as Difficulty)) throw Error('가져온 맵의 난이도 정보를 확인해 주세요.');
      levels[mode][d as Difficulty] = origin(o);
    }
  }
  return s.kind === 'osu' ? { kind: 'osu', id: s.id, mapper: s.mapper, url: s.url, levels }
    : { kind: 'beatsaver', id: s.id, hash: s.hash, mapper: s.mapper, url: s.url, levels };
}
export const importedSong = (meta: { source?: unknown } | undefined) =>
  !!meta?.source && typeof meta.source === 'object' &&
  (importedKinds as readonly unknown[]).includes((meta.source as { kind?: unknown }).kind);
/** A song preview start in seconds: a finite value from 0 to 15 minutes, or undefined. */
export const readPreview = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 900 ? Math.round(value * 1000) / 1000 : undefined;
export interface ManifestRow extends SongMeta {
  id: string;
  charts: Partial<Record<Difficulty, string>>;
  sword?: Pick<ManifestRow, 'charts' | 'stats'>;
  analysis?: string;
  stats: NonNullable<SongEntry['stats']>;
}
export const audioName = /^[^/\\:\x00-\x1f]+\.(mp3|ogg|m4a|wav|flac)$/i;
/**
 * A title as it reads on a song card. Files saved from video sites end in the video's id and a note
 * about the file, neither of which names the song. The stored title stays as it is.
 */
export function displayTitle(title: string) {
  const plain = title
    .replace(/\s*\[([\w-]{11})\]\s*$/, (tail, id: string) => /[\d_-]|[a-z][A-Z]|[A-Z]{2}[a-z]/.test(id) ? '' : tail)
    .replace(/(?:\s*[([](?:official\s+)?(?:audio|video|music video|lyrics?|lyrics? video|visuali[sz]er)[)\]])+\s*$/i, '')
    .replaceAll('＂', '"').trim();
  return plain || title;
}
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
export function noteStats(chart: import('../game/types').PlayChart) {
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
  sword?: {charts:Partial<Record<Difficulty,import('../game/types').SwordChart>>};
  analysis?: object;
}
export function packageFiles(pkg: SongPackage): Record<string, Blob> {
  const json = (value: unknown) => new Blob([JSON.stringify(value)], { type: 'application/json' });
  const files: Record<string, Blob> = { [pkg.meta.audio]: pkg.audio, 'song.json': json(pkg.meta) };
  for (const d of difficulties) if (pkg.charts[d]) files['chart.' + d + '.json'] = json(pkg.charts[d]);
  for (const d of difficulties) if (pkg.sword?.charts[d]) files['chart.sword.' + d + '.json'] = json(withoutSwordArcs(pkg.sword.charts[d]));
  if (pkg.analysis) files['analysis.json'] = json(pkg.analysis);
  return files;
}
