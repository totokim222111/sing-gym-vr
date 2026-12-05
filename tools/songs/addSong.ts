import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { parse, resolve } from 'node:path';
import { generateSwordSet } from '../../src/chartgen/swordChart';
import { analyze } from '../../src/chartgen/analysis';
import { stemActivityBars } from '../../src/chartgen/stemAnalysis';
import { generateRuleSet, levels } from '../../src/chartgen/generate';
import type { Settings } from '../../src/chartgen/settings';
import { chartStats } from '../../src/records/chartStats';
import { detectedBpm, detectedOffsetMs, saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { packageFiles, songId, validId, type SongPackage } from '../../src/songs/format';
import { decode } from './decode';
import { loadStems } from './stemInput';
import { rebuild } from './manifest';
import { maxAudio, saveFolder } from './save';

interface Options {
  title?: string;
  artist?: string;
  bpm?: number;
  offsetMs?: number;
  stems?: string;
  settings: Partial<Settings>;
  studioTiming?: boolean;
}

export async function addSong(file: string, options: Options) {
  if (statSync(file).size > maxAudio) throw Error('오디오는 25 MiB 이하입니다.');
  const title = options.title?.trim() || parse(file).name;
  const id = songId(title), audio = 'audio' + parse(file).ext.toLowerCase();
  if (!validId(id)) throw Error('문자나 숫자를 포함한 제목을 입력하세요.');
  const a = analyze(decode(file), undefined, options.stems ? loadStems(options.stems) : undefined);
  const meta = {
    title, audio, artist: options.artist ?? '', duration: a.duration,
    bpm: options.bpm ?? (options.studioTiming ? detectedBpm(a) : a.bpm),
    offset: options.offsetMs !== undefined ? options.offsetMs / 1000
      : options.studioTiming ? detectedOffsetMs(a) / 1000 : a.offset,
  };
  const settings = { ...options.settings, id, ...meta };
  const drafts = generateRuleSet(a, settings);
  const versions = levels.map((d) => [d, drafts[d]] as const);
  const charts = Object.fromEntries(versions.map(([d, { chart }]) => [d, chart])) as Record<typeof levels[number], typeof drafts.normal.chart>;
  const analysis = saveStudioAnalysis(a, settings, charts.normal);
  if (a.stems) analysis.stems = { ...a.stems, bars: stemActivityBars(a.stems.levels, a.duration, meta.bpm, meta.offset) };
  const pkg: SongPackage = { id, meta, charts, sword: {charts: generateSwordSet(a, settings, charts)}, analysis, audio: new Blob([readFileSync(file)]) };
  const root = resolve('public/songs');
  mkdirSync(root, { recursive: true });
  await saveFolder(root, id, packageFiles(pkg));
  rebuild(root);
  console.log('public/songs/' + id + ' · ' + meta.bpm + ' BPM');
  for (const [d, { chart, targets }] of versions) {
    const stats = chartStats(chart);
    const moves = Object.values(stats.body).reduce((sum, n) => sum + n, 0) * 60 / a.duration;
    console.log(`${d} · 분당 타격 ${stats.avgHPM.toFixed(1)}/${targets.hpm} · 몸 동작 ${moves.toFixed(1)}/${targets.mpm.toFixed(1)}`);
  }
}
