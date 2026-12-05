import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, parse } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readChart } from '../../src/game/chart';
import {
  audioName,
  difficulties,
  noteStats,
  validId,
  type ManifestRow,
  type SongMeta,
} from '../../src/songs/format';
import type { PlayChart as MenuChart } from '../../src/game/types';
import type { Difficulty } from '../../src/songs/library';

import {chartFile} from '../../src/game/modes';
function json(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
function fail(reason: string): never {
  throw Error(reason);
}
export const oneLine = (error: unknown) =>
  String(error instanceof Error ? error.message : error)
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 220);

function checkedChart(chart: MenuChart, id: string, d: Difficulty, audio: string) {
  if (chart?.songId !== id || chart?.difficulty?.id !== d || chart.audio !== audio)
    fail('songId, difficulty.id 또는 audio가 폴더와 다릅니다.');
  if (
    !Number.isFinite(chart.bpm) ||
    !Number.isFinite(chart.duration) ||
    !Number.isFinite(chart.offset) ||
    !chart.notes?.length
  )
    fail('BPM·길이·오프셋 또는 노트가 없습니다.');
  // Shared format-2 geometry validator. Older readers gate the same note schema on easy/normal.
  readChart({ ...chart, difficulty: { ...chart.difficulty, id: d === 'hard' ? 'normal' : d } });
  for (const n of chart.notes) if (n.t > chart.duration) fail('곡 길이를 넘는 노트가 있습니다.');
}

export function inspectFolder(
  dir: string,
  id: string,
  warn: (s: string) => void = console.warn,
): ManifestRow {
  if (!validId(id)) fail('폴더 id는 정규화된 문자·숫자·하이픈이어야 합니다.');
  const files = readdirSync(dir, { withFileTypes: true });
  if (files.some((f) => f.isSymbolicLink())) fail('심볼릭 링크를 사용할 수 없습니다.');
  const names = files.filter((f) => f.isFile()).map((f) => f.name);
  const hasMeta = names.includes('song.json');
  const meta: Partial<SongMeta> = hasMeta ? json(join(dir, 'song.json')) : {};
  if (!meta || typeof meta !== 'object' || Array.isArray(meta))
    fail('song.json은 곡 정보 객체여야 합니다.');
  const audio = meta.audio ?? names.filter((n) => audioName.test(n)).sort()[0];
  if (!audio || !audioName.test(audio) || !names.includes(audio) || !lstatSync(join(dir, audio)).size)
    fail('사용할 오디오 파일이 없습니다.');
  if (!hasMeta) warn('song.json 없음 · ' + parse(audio).name + '을 제목으로 사용합니다.');
  const charts: ManifestRow['charts'] = {},
    stats: ManifestRow['stats'] = {};
  let reference: MenuChart | undefined;
  const sword: NonNullable<ManifestRow['sword']> = {charts:{},stats:{}};
  for (const mode of ['boxing','sword'] as const) for (const d of difficulties) {
    const name = chartFile(mode,d);
    if (!names.includes(name)) continue;
    try {
      const c: MenuChart = json(join(dir, name));
      if((c.mode??'boxing')!==mode)fail('채보 모드가 파일 이름과 다릅니다.');
      checkedChart(c, id, d, audio);
      if (
        reference &&
        (reference.bpm !== c.bpm || reference.duration !== c.duration || reference.offset !== c.offset)
      )
        fail('난이도별 BPM·길이·오프셋이 다릅니다.');
      reference = c;
      (mode==='sword'?sword.charts:charts)[d] = id + '/' + name;
      (mode==='sword'?sword.stats:stats)[d] = noteStats(c);
    } catch (e) {
      fail(name + ' · ' + oneLine(e));
    }
  }
  if (!reference) fail('채보 파일이 없어 목록에서 제외합니다.');
  const { bpm, duration, offset } = reference;
  if (
    hasMeta &&
    (typeof meta.title !== 'string' ||
      !meta.title.trim() ||
      typeof meta.artist !== 'string' ||
      meta.bpm !== bpm ||
      meta.duration !== duration ||
      meta.offset !== offset)
  )
    fail('song.json 제목·아티스트 또는 채보와 BPM·길이·오프셋을 확인하세요.');
  if (meta.environment !== undefined && typeof meta.environment !== 'string')
    fail('환경 id가 잘못되었습니다.');
  const cover = meta.cover ?? (names.includes('cover.webp') ? 'cover.webp' : undefined);
  if (
    cover &&
    (typeof cover !== 'string' || !names.includes(cover) || !/^.+\.(webp|png|jpe?g)$/i.test(cover))
  )
    fail('표지 파일을 찾을 수 없습니다.');
  const relative = (file: string) => id + '/' + encodeURIComponent(file);
  return {
    id,
    title: meta.title ?? parse(audio).name,
    artist: meta.artist ?? '',
    bpm,
    duration,
    offset,
    audio: relative(audio),
    charts,
    stats,
    ...(Object.keys(sword.charts).length ? {sword} : {}),
    environment: meta.environment,
    cover: cover && relative(cover),
    analysis: names.includes('analysis.json') ? id + '/analysis.json' : undefined,
  };
}
export function rebuild(root: string, warn: (s: string) => void = console.warn) {
  mkdirSync(root, { recursive: true });
  const rows: ManifestRow[] = [];
  const entries = readdirSync(root, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const warnings: string[] = [];
    try {
      if (entry.isSymbolicLink()) fail('심볼릭 링크 폴더는 제외합니다.');
      rows.push(inspectFolder(join(root, entry.name), entry.name, (s) => warnings.push(s)));
    } catch (e) {
      warnings.push(oneLine(e));
    }
    if (warnings.length) warn('[songs] ' + entry.name + ' · ' + warnings.join(' / '));
  }
  const dest = join(root, 'index.json'),
    contents = JSON.stringify(rows, null, 2) + '\n';
  if (!existsSync(dest) || readFileSync(dest, 'utf8') !== contents) {
    const tmp = dest + '.' + randomUUID() + '.json';
    try {
      writeFileSync(tmp, contents, { flag: 'wx' });
      for (let attempt = 0; ; attempt++) {
        try {
          renameSync(tmp, dest);
          break;
        } catch (e) {
          if (
            attempt >= 5 ||
            !['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')
          )
            throw e;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1));
        }
      }
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  return rows;
}
