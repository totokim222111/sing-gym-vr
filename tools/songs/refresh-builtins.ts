import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { analyze } from '../../src/chartgen/analysis';
import { generateRuleSet, levels } from '../../src/chartgen/generate';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { readChart as readNasChart } from '../../server/song-format.mjs';
import { resolveTuning } from '../../src/chartgen/settings';
import { chartStats } from '../../src/records/chartStats';
import { noteStats, type SongMeta } from '../../src/songs/format';
import { checkDetailed, checkTargets } from './checkRules';
import { decode } from './decode';
import { rebuild } from './manifest';
import { loadStems } from './stemInput';

const root = resolve('public/songs');
const ids = ['bittersweet-echoes', 'bloodstained-bus-ride', 'boogie-till-dawn', 'boulevard-fever'];
const output = new Map<string, string>();
const rows = [];
for (const id of ids) {
  const folder = join(root, id);
  const meta: SongMeta = JSON.parse(readFileSync(join(folder, 'song.json'), 'utf8'));
  const stems = resolve('.local/stems', id);
  const a = analyze(decode(join(folder, meta.audio)), undefined, existsSync(stems) ? loadStems(stems) : undefined);
  assert(Math.abs(a.duration - meta.duration) < 0.05, id + ' audio duration');
  a.duration = meta.duration;
  const settings = { id, title: meta.title, audio: meta.audio, bpm: meta.bpm, offset: meta.offset };
  const summary: NonNullable<SongMeta['stats']> = {};
  const drafts = generateRuleSet(a, settings);
  if (!process.argv.includes('--probe')) assert.deepEqual(generateRuleSet(a, settings), drafts);
  for (const difficulty of levels) {
    const g = drafts[difficulty];
    const stats = chartStats(g.chart);
    summary[difficulty] = noteStats(g.chart);
    const rates = Object.values(stats.body).map((n) => n * 60 / g.chart.duration);
    const squats = g.chart.notes.filter((n) => n.k === 'squat');
    const punches = g.chart.notes.filter((n) => n.k === 'punch');
    const punchMix = ['F', 'H', 'U', 'D'].map((kind) => punches.filter((n) =>
      kind === 'H' ? n.dir === 'L' || n.dir === 'R' : n.dir === kind).length * 100 / punches.length);
    const lengths = Array.from({ length: 5 }, (_, i) => g.combos.filter((c) => c.length === i + 2)
      .reduce((sum, c) => sum + c.repeats, 0));
    rows.push({ song: id, difficulty, hits: stats.avgHPM.toFixed(2), peak: stats.peakHPM,
      body: rates.reduce((sum, n) => sum + n, 0).toFixed(2), moves: rates.map((n) => n.toFixed(2)).join('/'),
      squat: (squats.reduce((sum, n) => sum + n.len, 0) / squats.length).toFixed(2),
      combos: lengths.join('/'), punches: punchMix.map((n) => n.toFixed(1)).join('/') });
    if (!process.argv.includes('--probe')) {
      checkDetailed(g, resolveTuning(settings, difficulty));
      readNasChart(g.chart);
      if(difficulty==='normal' && a.stems) {
        const path=join(folder,'analysis.json');
        const original=JSON.parse(readFileSync(path,'utf8'));
        output.set(path,JSON.stringify({...original,...saveStudioAnalysis(a,settings,g.chart)})+'\n');
      }
      if (!a.stems) checkTargets(g.chart, g.targets);
      output.set(join(folder, `chart.${difficulty}.json`), JSON.stringify(g.chart) + '\n');
    }
  }
  if (!process.argv.includes('--probe'))
    output.set(join(folder, 'song.json'), JSON.stringify({ ...meta, stats: summary }, null, 2) + '\n');
}

console.table(rows);
for (const [path, data] of output) {
  if (readFileSync(path, 'utf8') !== data) writeFileSync(path, data);
}
if (output.size) rebuild(root);
