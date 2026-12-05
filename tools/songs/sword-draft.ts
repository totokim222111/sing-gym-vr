import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { readChart } from '../../src/game/chart';
import { chartFile } from '../../src/game/modes';
import type { Chart, SlashNote, SwordChart } from '../../src/game/types';
import { difficulties } from '../../src/records/difficulty';
import { chartStats } from '../../src/records/chartStats';
import { rebuild } from './manifest';

import { loadSwordSong } from './regen-sword';

/** Compatibility for SWORD-A callers with a boxing chart and no saved analysis. */
export function draftSword(chart: Chart): SwordChart {
  const count = { L: 0, R: 0 };
  const notes: SwordChart['notes'] = [];
  for (const n of chart.notes) {
    if (n.k === 'guard') continue;
    if (n.k !== 'punch') {
      notes.push({ ...n });
      continue;
    }
    const ordinal = count[n.hand]++,
      down = ordinal % 2 === 0;
    const lane = ([1, 2, 1, 0] as const)[ordinal % 4];
    const col = (n.hand === 'L' ? -lane : lane) as SlashNote['col'];
    notes.push({ t: n.t, b: n.b, k: 'slash', hand: n.hand, col, row: down ? 2 : 0, dir: down ? 'D' : 'U' });
  }
  const sword: SwordChart = { ...chart, mode: 'sword', draft: true, notes };
  const { avgHPM, peakHPM } = chartStats(sword);
  sword.difficulty = { ...chart.difficulty, avgHPM: Number(avgHPM.toFixed(2)), peakHPM, focus: '교차 베기' };
  return sword;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const arg = process.argv[2];
  if (!arg) throw Error('곡 폴더 또는 --all을 지정하세요.');
  const root = arg === '--all' ? resolve('public/songs') : dirname(resolve(arg));
  const folders =
    arg === '--all'
      ? readdirSync(root, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => join(root, e.name))
      : [resolve(arg)];
  for (const dir of folders) {
    const pending = difficulties.filter((d) => {
      const dst = join(dir, chartFile('sword', d));
      return (
        existsSync(join(dir, chartFile('boxing', d))) &&
        (!existsSync(dst) || JSON.parse(readFileSync(dst, 'utf8')).draft === true)
      );
    });
    if (!pending.length) continue;
    if (!existsSync(join(dir, 'analysis.json'))) {
      console.error(basename(dir) + ' · 다시 만들려면 저장한 곡 분석이 필요합니다.');
      process.exitCode = 1;
      continue;
    }
    const { set } = loadSwordSong(dir);
    for (const d of pending) {
      const dst = join(dir, chartFile('sword', d)),
        sword = set[d];
      if (!sword.notes.length) continue;
      readChart(sword);
      const tmp = dst + '.' + randomUUID() + '.tmp';
      writeFileSync(tmp, JSON.stringify(sword) + '\n');
      renameSync(tmp, dst);
      console.log(basename(dir), d, sword.notes.length);
    }
  }
  rebuild(root);
}
