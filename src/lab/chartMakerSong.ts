import { beatGrid, sampleRate, type Analysis } from '../chartgen/analysis';
import type { GeneratedChart, Settings } from '../chartgen/generate';
import { songId, validId } from '../songs/format';
import type { StudioAnalysis } from './chartMakerNas';
import { ladderVersion } from '../chartgen/settings';

const fileTitle = (name: string) => name.replace(/\.[^.]+$/, '');

export function newSongTitle(name: string) {
  const title = fileTitle(name);
  return validId(songId(title)) ? title.slice(0, 100).trim() : '새 곡';
}

export function newSongId(name: string, ids: Iterable<string>) {
  const slug = songId(fileTitle(name));
  const base = validId(slug) ? slug : 'song';
  const occupied = new Set(ids);
  let id = base;
  for (let i = 2; occupied.has(id); i++) id = base.slice(0, 64).replace(/-+$/, '') + '-' + i;
  return id;
}

export const decodeStudioAudio = (bytes: ArrayBuffer) => new OfflineAudioContext(1, 1, sampleRate).decodeAudioData(bytes);
export const detectedBpm = (analysis: Analysis) => Number(analysis.bpm.toFixed(2));
export const detectedOffsetMs = (analysis: Analysis) => Math.round(analysis.offset * 1000);

export function saveStudioAnalysis(analysis: Analysis, settings: Settings, chart: GeneratedChart,
  extras?: Omit<NonNullable<StudioAnalysis['studio']>, 'settings'>): StudioAnalysis {
  const { bpm, offset } = settings;
  return {
    ...analysis,
    bpm,
    offset,
    beats: beatGrid(analysis.duration, bpm, offset),
    sections: chart.sections,
    studio: { settings: { ...settings, ladderVersion }, ...extras },
  };
}
