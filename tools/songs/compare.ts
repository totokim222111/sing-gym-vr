import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { analyze } from '../../src/chartgen/analysis';
import { generate, levels } from '../../src/chartgen/generate';
import { decode } from './decode';
import { checkGeneratedRules } from './checkRules';

const baseline = JSON.parse(readFileSync(process.argv[2] ?? 'tools/songs/report.json', 'utf8'));
for (const ref of baseline.songs) {
  const folder = join('public/songs', ref.id);
  const start = performance.now(),
    a = analyze(decode(join(folder, 'audio.mp3')));
  const s = { id: ref.id, audio: 'audio.mp3', title: ref.id, bpm: a.bpm, offset: a.offset };
  const charts = levels.map((d) => generate(a, s, d));
  const elapsedSeconds = (performance.now() - start) / 1000;
  for (const c of charts) {
    checkGeneratedRules(c);
    assert.deepEqual(generate(a, s, c.difficulty.id), c);
  }
  assert(Math.abs(ref.bpm - a.bpm) <= 0.5);
  for (const c of charts.slice(0, 2))
    assert(Math.abs(c.notes.length / ref.charts[c.difficulty.id].notes - 1) <= 0.1);
  console.log(
    JSON.stringify({
      id: ref.id,
      pythonBPM: ref.bpm,
      tsBPM: a.bpm,
      pythonNotes: [ref.charts.easy.notes, ref.charts.normal.notes],
      tsNotes: charts.map((c) => c.notes.length),
      hpm: charts.map((c) => c.difficulty.avgHPM),
      ruleViolations: 0,
      deterministic: true,
      elapsedSeconds,
    }),
  );
}
