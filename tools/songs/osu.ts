/**
 * Import osu! beatmap sets (.osz) as songs for a private server, arranged into boxing and dual sword by our rules.
 *
 *   npm run songs:osu -- convert <file.osz> --out <songs dir> [--no-fill] [--density]
 *   npm run songs:osu -- report [<folder of set folders with .osu files>]   (.local/review/osu/import-report.md)
 *
 * By default, assign ranked sources to hard, normal and easy, deriving lower levels when missing.
 * The report reads chart text only (no audio): each set runs on a synthetic steady-loudness analysis at its own BPM,
 * the same shape as the BeatSaver test fixture. Archives are read in memory; nothing is written under an archive name.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { analyze, beatGrid, sampleRate, type Analysis } from '../../src/chartgen/analysis';
import { generate, levels } from '../../src/chartgen/generate';
import { trimChartLeadIn } from '../../src/chartgen/leadIn';
import type { Settings } from '../../src/chartgen/settings';
import { generateSwordSet } from '../../src/chartgen/swordChart';
import { judgeLevel, momentaryEdges, averageEdges, momentaryRate, ruleLabels, swordRuleViolations, MapError, type RuleName } from '../../src/chartgen/beatsaver';
import {
  arrangeSword, convertOsu, describeSet, osuHardCeiling, osuHits, osuImportSettings, osuNotice, openOsz, parseOsu,
  type OpenedOsu, type OsuConversion, type OsuDifficultyFile,
} from '../../src/chartgen/osu';
import { LEAD_IN_SECONDS, readChart } from '../../src/game/chart';
import { saveStudioAnalysis } from '../../src/lab/chartMakerSong';
import { packageFiles, type SongPackage } from '../../src/songs/format';
import type { Difficulty } from '../../src/songs/library';
import { checkGeneratedRules } from './checkRules';
import { rebuild } from './manifest';
import { saveFolder } from './save';

function decodeAudio(bytes: Uint8Array) {
  const run = spawnSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-vn', '-t', '901', '-ar', String(sampleRate), '-ac', '1', '-f', 'f32le', 'pipe:1'],
    { input: bytes, maxBuffer: 120 * 1024 * 1024 });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') throw Error('FFmpeg를 설치하고 PATH에 추가해 주세요.');
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error(run.stderr.toString() || 'ffmpeg 디코딩 실패');
  return new Float32Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.length / 4);
}

async function convert(input: string, out: string, fillEmpty: boolean, order: 'rank' | 'density') {
  if (!/\.osz$/i.test(input) || !existsSync(input)) throw new MapError('.osz 파일 경로를 입력해 주세요 · ' + input);
  if (statSync(input).size > 60 * 1024 * 1024) throw new MapError('.osz 파일이 너무 커요.');
  const set = await openOsz(new Uint8Array(readFileSync(input)));
  const analysis = analyze(decodeAudio(set.audio));
  const settings = osuImportSettings(set);
  const boxing = generate(analysis, settings);
  const sword = generateSwordSet(analysis, settings, boxing);
  const c = convertOsu({ set, analysis, settings, auto: { boxing, sword }, fillEmpty, order });
  const { meta } = c;
  const pkg: SongPackage = {
    id: meta.id,
    meta: { title: meta.title, artist: meta.artist, bpm: meta.bpm, offset: meta.offset, duration: analysis.duration, audio: settings.audio,
      source: c.source, ...(meta.preview !== undefined && { preview: meta.preview }) },
    audio: new Blob([set.audio as BlobPart]),
    charts: Object.fromEntries(levels.flatMap((d) => (c.boxing[d] ? [[d, trimChartLeadIn(c.boxing[d])]] : []))),
    sword: { charts: c.sword },
    analysis: saveStudioAnalysis(analysis, settings, c.boxing.normal ?? Object.values(c.boxing)[0] ?? boxing.normal),
  };
  const root = resolve(out);
  mkdirSync(root, { recursive: true });
  await saveFolder(root, meta.id, packageFiles(pkg), true);
  if (root === resolve('public/songs')) rebuild(root);
  console.log(`${join(root, meta.id)} · ${meta.title} · ${meta.bpm} BPM`);
  if (set.audioMatch !== 'name') console.log(set.audioMatch === 'fallback'
    ? `음원: AudioFilename(${set.audioName})과 맞는 이름이 없어 .osz 안의 음원 파일(${set.audioEntry})을 대신 썼어요.`
    : `음원: 이름 인코딩을 다시 읽어 ${set.audioEntry}을 찾았어요.`);
  for (const r of c.reports)
    console.log(r.treatment === 'missing' ? `${r.mode} ${r.level} · 없음 (${r.reason})` :
      `${r.mode} ${r.level} ← ${r.from ?? '자동 채보'} · ${r.treatment} · ${r.finalHits}타 · 초당 ${r.finalDensity.toFixed(2)}`);
  console.log(osuNotice);
}

// ---- report ---------------------------------------------------------------------------------

/** A synthetic analysis like the BeatSaver test fixture: steady loudness over the chart, drums on the beat grid. */
export function syntheticAnalysis(duration: number, bpm: number, offset: number): Analysis {
  const end = duration - 0.5;
  const energy = Array.from({ length: Math.ceil(duration * 10) }, (_, i) => (i < 30 || i >= end * 10 ? 0.02 : 0.8));
  return {
    duration, bpm, offset, rawTrackerBPM: bpm, hopSeconds: 0.1, energy, sections: [],
    beats: beatGrid(duration, bpm, offset), trackedBeats: [], waveform: [], onsetBands: { low: [], mid: [], high: [] },
    loudness: { db: energy.map((v) => 20 * Math.log10(v)), step: 0.1, reference: 20 * Math.log10(0.8), effectiveEnd: end },
    stems: {
      levels: { drums: energy, other: [], vocals: [], bass: [] },
      events: { vocals: [], other: [], bass: [], drums: beatGrid(end, bpm, offset).map((t) => ({ t, strength: 1, voice: 'snare' })) },
      bars: [], holds: [],
    },
  } as Analysis;
}

const names: Record<Difficulty, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };
const treatmentNames: Record<string, string> = { 'as-is': '그대로', thinned: '줄임', auto: '자동 채보', missing: '없음(회색)' };
const pct = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1) + '%' : '–');
const f2 = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(2));

interface Refused {
  folder: string;
  title: string;
  reason: string;
}
interface SetRun {
  folder: string;
  set: OpenedOsu;
  c: OsuConversion;
  settings: Settings;
  analysis: Analysis;
  /** Per standard difficulty: chooseCut alone vs the full arrangement, at the level its unarranged hits judge at. */
  pacer: { label: string; level: Difficulty; offered: number; cutOnly: number; cut: number; pacer: number; cap: number }[];
  checks: { label: string; ok: boolean; problems: string[] }[];
}

function runSet(folder: string): SetRun {
  const files = readdirSync(folder).filter((f) => /\.osu$/i.test(f)).sort();
  const difficulties: OsuDifficultyFile[] = files.map((file) => {
    try {
      return { file, map: parseOsu(readFileSync(join(folder, file))) };
    } catch (e) {
      return { file, error: (e as Error).message };
    }
  });
  const described = describeSet(difficulties, 'report');
  const set: OpenedOsu = { difficulties, audio: new Uint8Array(), ...described, audioMatch: 'name', audioEntry: described.audioName };
  const maps = difficulties.flatMap((d) => (d.map ? [d.map] : []));
  const end = Math.max(...maps.flatMap((m) => m.objects.map((o) => o.endTime))) / 1000;
  const analysis = syntheticAnalysis(Math.ceil(end + 2), set.song.bpm, set.song.offset);
  const settings = osuImportSettings(set);
  const boxing = generate(analysis, settings);
  const sword = generateSwordSet(analysis, settings, boxing);
  const c = convertOsu({ set, analysis, settings, auto: { boxing, sword }, order: 'density' });
  // Every arranged chart: our own rule checks.
  const checks: SetRun['checks'] = [];
  for (const d of levels) {
    const sw = c.sword[d];
    if (sw) {
      const problems = swordRuleViolations(sw, settings, () => false);
      try { readChart(sw); } catch (e) { problems.push('readChart: ' + (e as Error).message); }
      if (sw.notes.some((n) => n.t < LEAD_IN_SECONDS)) problems.push('첫 5초 안의 노트');
      checks.push({ label: `소드 ${names[d]}`, ok: !problems.length, problems });
    }
    const bx = c.boxing[d];
    if (bx) {
      const problems: string[] = [];
      try { readChart(bx); } catch (e) { problems.push('readChart: ' + (e as Error).message); }
      try { checkGeneratedRules(bx); } catch (e) { problems.push('복싱 규칙: ' + (e as Error).message); }
      if (bx.notes.some((n) => n.t < LEAD_IN_SECONDS)) problems.push('첫 5초 안의 노트');
      checks.push({ label: `복싱 ${names[d]}`, ok: !problems.length, problems });
    }
  }
  // §6: what swordPacer (and the 15-s cap) drop on top of chooseCut.
  const pacer: SetRun['pacer'] = [];
  const duration = boxing.normal.duration;
  for (const u of maps.filter((m) => m.mode === 0)) {
    const label = u.difficultyName;
    const hits = osuHits(u, duration).filter((h) => h.t >= LEAD_IN_SECONDS);
    const level = judgeLevel('sword', hits.length / duration, momentaryRate(hits.map((h) => h.t)));
    const ctx = { a: analysis, end: Math.min(analysis.loudness!.effectiveEnd, duration) };
    const alone = arrangeSword(hits, level, settings, ctx, { spacing: false });
    const full = arrangeSword(hits, level, settings, ctx);
    pacer.push({ label, level, offered: hits.length, cutOnly: alone.drops.cut + alone.drops.loudness, cut: full.drops.cut + full.drops.loudness,
      pacer: full.drops.pacer, cap: full.drops.cap });
  }
  return { folder, set, c, settings, analysis, pacer, checks };
}

/** Level rows of an earlier report: set id → "mode level" → source, treatment, average, momentary. */
function readReportRows(file: string) {
  const rows = new Map<string, Map<string, { from: string; treatment: string; average: string; momentary: string }>>();
  let set = '';
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const head = line.match(/^### (osu-\S+) /);
    if (head) { set = head[1]; rows.set(set, new Map()); continue; }
    const cells = line.split('|').map((c) => c.trim());
    if (!set || !['소드', '복싱'].includes(cells[1] ?? '')) continue;
    const [level, from] = cells[2].split(' ← ');
    rows.get(set)!.set(`${cells[1]} ${level}`, { from, treatment: cells[7], average: cells[5], momentary: cells[6] });
  }
  return rows;
}

async function report(dir: string, compare?: string) {
  const root = resolve(dir);
  const folders = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() &&
    readdirSync(join(root, e.name)).some((f) => /\.osu$/i.test(f))).map((e) => join(root, e.name)).sort();
  if (!folders.length) throw Error('.osu 파일이 든 세트 폴더가 없어요 · ' + root);
  const runs: SetRun[] = [];
  const refused: Refused[] = [];
  for (const folder of folders) {
    console.log('세트', folder.split(/[\\/]/).pop(), '…');
    try {
      runs.push(runSet(folder));
    } catch (e) {
      if (!(e instanceof MapError)) throw e;
      const first = readdirSync(folder).find((f) => /\.osu$/i.test(f));
      const map = first ? parseOsu(readFileSync(join(folder, first))) : undefined;
      refused.push({ folder, title: map ? `${map.titleUnicode || map.title} — ${map.artistUnicode || map.artist}` : '', reason: e.message });
    }
  }
  const out = resolve('.local/review/osu');
  mkdirSync(out, { recursive: true });
  const lines: string[] = [];
  const all = runs.flatMap((r) => r.c.reports.map((x) => ({ run: r, r: x })));
  const failed = runs.flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => ({ run: r, c })));
  const difficulties = runs.reduce((n, r) => n + r.set.difficulties.length, 0) +
    refused.reduce((n, r) => n + readdirSync(r.folder).filter((f) => /\.osu$/i.test(f)).length, 0);
  // Per-mode totals.
  const totals = (mode: 'sword' | 'boxing') => {
    const rows = all.filter((x) => x.r.mode === mode);
    const count = (t: string, d?: Difficulty) => rows.filter((x) => x.r.treatment === t && (!d || x.r.level === d)).length;
    const filled = rows.filter((x) => x.r.treatment !== 'missing');
    const hitsIn = filled.reduce((n, x) => n + x.r.hitsIn, 0), kept = filled.reduce((n, x) => n + x.r.finalHits, 0);
    return { rows, count, filled, hitsIn, kept };
  };
  const sw = totals('sword'), bx = totals('boxing');
  const pacerRows = runs.flatMap((r) => r.pacer);
  const offered = pacerRows.reduce((n, p) => n + p.offered, 0);
  const cutOnly = pacerRows.reduce((n, p) => n + p.cutOnly, 0);
  const cutFull = pacerRows.reduce((n, p) => n + p.cut, 0);
  const pacerLoss = pacerRows.reduce((n, p) => n + p.pacer, 0);
  const capLoss = pacerRows.reduce((n, p) => n + p.cap, 0);
  const usedSword = sw.filled.filter((x) => x.r.arrangement);
  const usedOffered = usedSword.reduce((n, x) => n + x.r.arrangement!.offered, 0);
  const usedDrops = (k: 'cut' | 'pacer' | 'cap' | 'leadIn' | 'loudness') => usedSword.reduce((n, x) => n + x.r.arrangement!.drops[k], 0);
  lines.push('# osu! 가져오기 검수', '', osuNotice, '',
    `표본: \`.local/osu-study/samples/\`의 세트 ${runs.length + refused.length}개(가져옴 ${runs.length}, 거절 ${refused.length}), 난이도 ${difficulties}개(채보 텍스트만). 세트마다 그 BPM의 합성 분석(일정 음량, 박마다 드럼 — BeatSaver 테스트 고정값과 같은 모양) 위에서 실제 가져오기 함수 \`convertOsu\`를 그대로 돌렸다(빈 난이도 채우기 꺼짐).`,
    '',
    `**규칙 검사**: 만든 채보 ${runs.reduce((n, r) => n + r.checks.length, 0)}개 중 실패 ${failed.length}개. 소드는 \`swordRuleViolations\`(R1 되받아치기·R2 팔 꼬임(교차 허용 없음)·R3 과녁 겹침·도달 거리·손 반대쪽 한도·같은 손·양손 간격·15초 상한·연타 뒤 숨 고르기·몸 동작·통계)와 \`readChart\`, 복싱은 \`checkGeneratedRules\`와 \`readChart\`, 둘 다 첫 5초에 노트 없음.`,
    ...failed.map(({ run, c }) => `- 실패: ${run.set.song.id} ${c.label}: ${c.problems.slice(0, 5).join(' · ')}`),
    '',
    `난이도 판정은 BeatSaver 가져오기와 같다: 어레인지한 뒤의 평균(초당)과 순간(가장 빽빽한 5초) 밀도를 각각 우리 난이도로 바꿔 높은 쪽, 같은 난이도에 여럿이면 더 어려운 쪽. 평균 경계 소드 ${averageEdges.sword.normal}/${averageEdges.sword.hard}, 복싱 ${averageEdges.boxing.normal}/${averageEdges.boxing.hard} · 순간 경계 소드 ${momentaryEdges.sword.normal}/${momentaryEdges.sword.hard}, 복싱 ${momentaryEdges.boxing.normal}/${momentaryEdges.boxing.hard}. 어려움 상한(osu! 전용): 소드 순간 ${osuHardCeiling.sword.momentary}/s(우리 소드 어려움 140곡의 최고 순간 밀도), 복싱 평균 ${osuHardCeiling.boxing.average}/s·순간 ${osuHardCeiling.boxing.momentary}/s. 상한 안의 원본이 먼저이고, 없을 때만 가장 덜 넘는 원본을 약한 박부터 줄인다(표시 "줄임").`,
    '',
    '## 합계', '',
    '| 모드 | 채운 칸 (쉬움/보통/어려움) | 회색 칸 | 줄인 칸 | 원본 타격 → 남은 타격 (kept) |', '|---|---|---|---|---|',
    ...(['sword', 'boxing'] as const).map((mode) => {
      const t = mode === 'sword' ? sw : bx;
      const per = levels.map((d) => t.rows.filter((x) => x.r.level === d && x.r.treatment !== 'missing').length).join('/');
      return `| ${mode === 'sword' ? '소드' : '복싱'} | ${t.filled.length} (${per}) | ${t.count('missing')} (${levels.map((d) => t.count('missing', d)).join('/')}) | ${t.count('thinned')} (${levels.map((d) => t.count('thinned', d)).join('/')}) | ${t.hitsIn} → ${t.kept} (${pct(t.kept, t.hitsIn)}) |`;
    }),
    '',
    `kept = 채운 칸마다 (최종 타격 수 ÷ 고른 osu! 난이도의 circle+슬라이더 머리 수)의 합. 복싱 타격에는 가드 연타가 들어가지 않는다(펀치만).`,
    '',
    '### 소드: chooseCut 위에 swordPacer가 버리는 양 (§6)', '',
    `standard 난이도 ${pacerRows.length}개를 각자 원본(5초 이후 머리)이 판정되는 난이도 규칙으로 어레인지했다(연구 시험의 "규칙 (b)" 방식과 같은 자리). 내놓은 머리 ${offered}개.`,
    '',
    '| 조건 | chooseCut이 버림 | swordPacer가 버림 | 15초 상한이 버림 | 모두 합쳐 버림 |', '|---|---:|---:|---:|---:|',
    `| chooseCut만 (간격 규칙 없이) | ${pct(cutOnly, offered)} | – | – | ${pct(cutOnly, offered)} |`,
    `| 실제 어레인지 (상한 → pacer → chooseCut 순) | ${pct(cutFull, offered)} | ${pct(pacerLoss, offered)} | ${pct(capLoss, offered)} | ${pct(cutFull + pacerLoss + capLoss, offered)} |`,
    '',
    `연구 시험(T1·H2·D2, pacer 없음)은 chooseCut이 12.5 %를 버렸다. 이번 chooseCut만 조건은 ${pct(cutOnly, offered)}다. 차이의 이유: 이번 손 교대는 실제로 놓인 노트 기준이고(연구는 후보 기준으로 교대해 버린 노트 다음에도 손을 바꿨다), 팔 교차를 허용하지 않는다. 간격 규칙을 넣으면 pacer가 먼저 ${pct(pacerLoss, offered)}, 15초 상한이 ${pct(capLoss, offered)}를 버리고 그 뒤 chooseCut이 ${pct(cutFull, offered)}를 더 버린다.`,
    '',
    `실제로 쓴 소드 채보 ${usedSword.length}개(내놓은 타격 ${usedOffered}): 첫 5초 ${pct(usedDrops('leadIn'), usedOffered)} · 음악 끝·조용함 ${pct(usedDrops('loudness'), usedOffered)} · 15초 상한 ${pct(usedDrops('cap'), usedOffered)} · pacer ${pct(usedDrops('pacer'), usedOffered)} · chooseCut ${pct(usedDrops('cut'), usedOffered)}.`,
    '', '## 세트별', '');
  for (const run of runs) {
    const { c, set } = run;
    lines.push(`### ${c.meta.id} · ${c.meta.title} — ${c.meta.artist} (맵: ${c.meta.mapper || '정보 없음'})`, '',
      `BPM ${c.meta.bpm}${c.meta.folded ? ' (40–300으로 접음)' : ''} · 첫 박 ${c.meta.offset}초 · 미리듣기 ${set.song.preview ?? '–'}초 · 난이도 ${set.difficulties.length}개 · 복싱 원본 ${c.boxingFrom === 'standard' ? 'standard' : c.boxingFrom === 'taiko' ? 'taiko(standard 없음)' : '없음'}`, '');
    const state = (mode: 'sword' | 'boxing') => levels.map((d) => {
      const r = c.reports.find((x) => x.mode === mode && x.level === d)!;
      return `${names[d]} ${r.treatment === 'missing' ? '회색' : r.treatment === 'thinned' ? '줄임' : '채움'}`;
    }).join(' · ');
    lines.push(`- 소드: ${state('sword')}`, `- 복싱: ${state('boxing')}`, '');
    lines.push('| 모드 | 우리 난이도 ← osu! 난이도 | 원본 타격 | 남은 타격 (kept) | 평균/s | 순간/s | 처리 | 소드 규칙 위반 | readChart | 비고 |', '|---|---|---:|---:|---:|---:|---|---:|---|---|');
    for (const r of c.reports) {
      const check = run.checks.find((x) => x.label === `${r.mode === 'sword' ? '소드' : '복싱'} ${names[r.level]}`);
      const drops = r.arrangement ? `버림: 상한 ${r.arrangement.drops.cap}·pacer ${r.arrangement.drops.pacer}·chooseCut ${r.arrangement.drops.cut}·5초 ${r.arrangement.drops.leadIn} · 옮김 ${r.arrangement.moved}` :
        Object.entries(r.drops).filter(([, n]) => n).map(([k, n]) => `${ruleLabels[k as RuleName] ?? k} ${n}`).join(', ');
      const note = r.treatment === 'missing' ? r.reason ?? '' : [drops, r.inRange === false ? '상한 밖' : '', r.momentaryThinning ? `가장 빽빽한 5초 줄임 ${r.momentaryThinning.removed}개(${r.momentaryThinning.trials}회)` : '', r.thinnedHits !== undefined && r.treatment === 'thinned' ? `남긴 후보 ${r.thinnedHits}` : ''].filter(Boolean).join(' · ');
      lines.push(`| ${r.mode === 'sword' ? '소드' : '복싱'} | ${names[r.level]} ← ${r.from ?? (r.treatment === 'missing' ? '–' : '자동 채보')} | ${r.treatment === 'missing' ? '–' : r.hitsIn} | ${r.treatment === 'missing' ? '–' : `${r.finalHits} (${pct(r.finalHits, r.hitsIn)})`} | ${f2(r.average)} | ${f2(r.momentary)} | ${treatmentNames[r.treatment] ?? r.treatment} | ${r.arrangement ? r.arrangement.violations.length : '–'} | ${check ? (check.problems.some((p) => p.startsWith('readChart')) ? '실패' : '통과') : '–'} | ${note} |`);
    }
    // Sources no level uses.
    const unused: string[] = [];
    for (const mode of ['sword', 'boxing'] as const)
      for (const j of c.judged[mode])
        if (!j.used) {
          const reason = j.level === 'hard' && (j as { inRange?: boolean }).inRange === false ? '어려움 상한 밖(상한 안 원본이 있거나 줄일 원본이 따로 뽑힘)'
            : `${names[j.level]}에 더 어려운 원본이 있음`;
          unused.push(`${mode === 'sword' ? '소드' : '복싱'} ${j.name}: 평균 ${f2(j.average)}·순간 ${f2(j.momentary)} → ${names[j.level]}, 안 씀 (${reason})`);
        }
    for (const s of c.skipped) unused.push(`빠짐 ${s.name} (${s.characteristic}): ${s.reason}`);
    if (unused.length) lines.push('', ...unused.map((u) => '- ' + u));
    lines.push('');
  }
  if (refused.length) {
    lines.push('## 거절한 세트', '');
    for (const r of refused) lines.push(`- ${r.folder.split(/[\\/]/).pop()} · ${r.title}: ${r.reason}`);
    lines.push('');
  }
  if (compare) {
    // Every level that changed against an earlier report (source, handling or rates).
    const before = readReportRows(compare);
    const changed: string[] = [];
    for (const run of runs) {
      const old = before.get(run.c.meta.id);
      for (const r of run.c.reports) {
        const key = `${r.mode === 'sword' ? '소드' : '복싱'} ${names[r.level]}`;
        const now = { from: r.from ?? (r.treatment === 'missing' ? '–' : '자동 채보'), treatment: treatmentNames[r.treatment] ?? r.treatment,
          average: f2(r.average), momentary: f2(r.momentary) };
        const was = old?.get(key);
        const text = (x: typeof now) => `${x.from} · ${x.treatment} · 평균 ${x.average}·순간 ${x.momentary}`;
        if (!was || text(was) !== text(now)) changed.push(`| ${run.c.meta.id} | ${key} | ${was ? text(was) : '(없던 칸)'} | ${text(now)} |`);
      }
    }
    lines.push(`## 지난 보고서와 달라진 칸 (기준: ${compare.replace(/\\/g, '/')})`, '',
      changed.length ? ['| 세트 | 칸 | 전 | 후 |', '|---|---|---|---|', ...changed].join('\n') : '달라진 칸 없음', '');
  }
  writeFileSync(join(out, 'import-report.md'), lines.join('\n') + '\n');
  console.log(join(out, 'import-report.md'));
  console.log(`실패 ${failed.length} · 소드 채움 ${sw.filled.length}, 회색 ${sw.count('missing')}, 줄임 ${sw.count('thinned')} · 복싱 채움 ${bx.filled.length}, 회색 ${bx.count('missing')}, 줄임 ${bx.count('thinned')}`);
  if (failed.length) process.exitCode = 1;
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, fill: { type: 'boolean' }, 'no-fill': { type: 'boolean' }, density: { type: 'boolean' }, compare: { type: 'string' }, help: { type: 'boolean' } } });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    console.log(`사용법:
  npm run songs:osu -- convert <비트맵.osz> --out <곡 폴더 루트> [--no-fill: 빈 단계 유지] [--density: 기존 운동 강도 기준으로 배정]
  npm run songs:osu -- report [<세트 폴더들이 있는 폴더>] [--compare <이전 보고서.md>]   (기본 .local/osu-study/samples, 결과 .local/review/osu/import-report.md)
${osuNotice}`);
    return;
  }
  if (command === 'convert') {
    if (rest.length !== 1 || !values.out) throw Error('convert에는 .osz 하나와 --out이 필요해요.');
    if (values.fill && values['no-fill']) throw Error('--fill과 --no-fill 중 하나만 선택하세요.');
    await convert(rest[0], values.out, !values['no-fill'], values.density ? 'density' : 'rank');
  } else if (command === 'report') await report(rest[0] ?? '.local/osu-study/samples', values.compare);
  else throw Error('알 수 없는 명령이에요 · ' + command);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
