import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LEAD_IN_SECONDS } from '../../src/game/chart';
import { trimChartLeadIn } from '../../src/chartgen/leadIn';
import type { Chart } from '../../src/game/types';
import { readChart, noteStats } from '../nas/song-format';
import { difficulties, type ManifestRow, type SongMeta } from '../../src/songs/format';
import { oneLine } from './manifest';

function writeJson(path: string, before: string, value: unknown, indent?: number) {
  const after = JSON.stringify(value, null, indent) + '\n';
  if (before === after) return false;
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, after, { flag: 'wx' });
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(tmp, path);
        break;
      } catch (error) {
        if (attempt >= 5 || !['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? ''))
          throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1));
      }
    }
  } finally {
    rmSync(tmp, { force: true });
  }
  return true;
}

function trimFolder(folder: string) {
  const metaPath = join(folder, 'song.json');
  const metaText = readFileSync(metaPath, 'utf8');
  const meta = JSON.parse(metaText) as SongMeta & { stats?: ManifestRow['stats'] };
  if (!meta || typeof meta.audio !== 'string') throw Error('song.json의 오디오 파일명을 확인해 주세요.');
  const stats: ManifestRow['stats'] = {};
  const charts = difficulties.flatMap((level) => {
    const path = join(folder, `chart.${level}.json`);
    if (!existsSync(path)) return [];
    const before = readFileSync(path, 'utf8');
    const original = JSON.parse(before) as Chart;
    readChart(original);
    if (original.difficulty.id !== level || original.audio !== meta.audio)
      throw Error(`${path}의 난이도와 오디오 파일명을 확인해 주세요.`);
    const chart = trimChartLeadIn(original);
    stats[level] = noteStats(chart);
    return [{ path, before, chart, removed: original.notes.length - chart.notes.length }];
  });
  if (!charts.length) throw Error('난이도별 채보 파일을 찾을 수 없습니다.');
  for (const { path, before, chart, removed } of charts) {
    if (removed) writeJson(path, before, chart, before.trimEnd().includes('\n') ? 2 : undefined);
    console.log(`${path} · ${LEAD_IN_SECONDS}초 이전 ${removed}개 삭제 · ${chart.notes.length}개 남음`);
  }
  const updated = writeJson(metaPath, metaText, { ...meta, stats }, 2);
  console.log(`${metaPath} · ${updated ? '통계 갱신' : '통계 변경 없음'}`);
}

const folders = process.argv.slice(2);
if (!folders.length) {
  console.error('사용법 npx tsx tools/songs/trim-leadin.ts <곡 폴더> [곡 폴더 ...]');
  process.exitCode = 1;
}
for (const folder of folders) {
  try {
    trimFolder(resolve(folder));
  } catch (error) {
    console.error(`${folder} · ${oneLine(error)}`);
    process.exitCode = 1;
  }
}
