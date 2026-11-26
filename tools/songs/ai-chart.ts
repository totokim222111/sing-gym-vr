import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { restoreAnalysis } from '../../src/chartgen/analysis';
import { generate, levels } from '../../src/chartgen/generate';
import { applyArrangement, buildArrangementRequest, difficultyNames, songSections, type ArrangementInput } from '../../src/chartgen/ai';
import { savedRuleSettings, type Settings } from '../../src/chartgen/settings';
import { readChart as nasReadChart } from '../../server/song-format.mjs';
import { inSquatPunchWindow } from '../../src/game/bodyJudge';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: 'string', default: 'gpt-6.2-sol' }, effort: { type: 'string', default: 'low' },
    wish: { type: 'string' }, out: { type: 'string' }, 'reuse-answer': { type: 'boolean' },
  },
});
const [folder] = positionals;
if (positionals.length !== 1 || !/^[a-z0-9][a-z0-9._-]*$/.test(values.model!) ||
    !['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'].includes(values.effort!))
  throw Error('tsx tools/songs/ai-chart.ts <saved song folder> [--wish TEXT --model NAME --effort low --out DIR]');
const id = basename(resolve(folder));
const json = (name: string) => JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'));
const meta = json('song'), raw = json('analysis');
const analysis = restoreAnalysis(raw);
const saved = raw.studio?.settings as Settings | undefined;
const settings = savedRuleSettings({ id, title: meta.title, audio: meta.audio, bpm: meta.bpm ?? analysis.bpm,
  offset: meta.offset ?? analysis.offset }, saved);
const input: ArrangementInput = { analysis, settings, wish: values.wish };
const output = values.out ?? join('.local', 'chart-ai', id, 'directives');
mkdirSync(output, { recursive: true });

type Usage = { input_tokens: number; cached_input_tokens?: number; output_tokens: number };
type Answer = { model: string; effort: string; seconds: number; requestBytes: number; usage?: Usage; answer: string };

async function modelAnswer(prompt: string): Promise<Answer> {
  const temp = mkdtempSync(join(tmpdir(), 'vr-gym-chart-'));
  const cwd = join(temp, 'empty');
  mkdirSync(cwd);
  const started = performance.now();
  try {
    const child = spawn('codex', [
      'exec', '-m', values.model!, '-c', `model_reasoning_effort=${JSON.stringify(values.effort)}`,
      '-c', 'approval_policy="never"', '-c', 'web_search="disabled"',
      '--sandbox', 'read-only', '--ignore-user-config', '--ignore-rules', '--ephemeral',
      '--disable', 'shell_tool', '--disable', 'skill_search', '--enable', 'skip_host_skill_discovery',
      '--disable', 'multi_agent', '--disable', 'image_generation', '--disable', 'view_image',
      '--skip-git-repo-check', '--json', '-',
    ], { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const closed = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    let stderr = '', answer = '', error = '', usage: Usage | undefined;
    child.stderr.setEncoding('utf8').on('data', (s: string) => { stderr = (stderr + s).slice(-6000); });
    child.stdin.on('error', () => { /* The exit event carries any CLI startup error. */ });
    const events = createInterface({ input: child.stdout });
    events.on('line', (line) => {
      try {
        const event = JSON.parse(line);
        if (event.type === 'item.completed' && event.item?.type === 'agent_message') answer = event.item.text;
        if (event.type === 'turn.completed') usage = event.usage;
        if (event.type === 'error' || event.type === 'turn.failed') error = event.error?.message ?? event.message ?? error;
      } catch { /* Ignore non-JSON diagnostic lines. */ }
    });
    child.stdin.end(prompt, 'utf8');
    const code = await closed;
    if (code !== 0 || !answer) throw Error(`Codex exited with ${code}: ${error || stderr || 'no final answer'}`);
    return { model: values.model!, effort: values.effort!, seconds: (performance.now() - started) / 1000,
      requestBytes: Buffer.byteLength(prompt), usage, answer };
  } finally {
    rmdirSync(cwd);
    rmdirSync(temp);
  }
}

async function main() {
  const responsePath = join(output, 'response.json');
  const { instructions, payload } = buildArrangementRequest(input);
  const prompt = instructions + '\n\n' + payload;
  console.log(`${id}: ${Buffer.byteLength(prompt).toLocaleString()} request bytes`);
  const response: Answer = values['reuse-answer'] ? JSON.parse(readFileSync(responsePath, 'utf8')) : await modelAnswer(prompt);
  if (!values['reuse-answer']) writeFileSync(responsePath, JSON.stringify(response, null, 2));
  const { charts, report } = applyArrangement(input, response.answer);
  for (const d of levels) {
    nasReadChart(charts[d]);
    writeFileSync(join(output, `chart.${d}.json`), JSON.stringify(charts[d]));
  }
  writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2));
  const { model, effort, seconds, usage } = response;
  const baseline = generate(analysis, settings);
  const song = songSections(analysis, settings);
  const segments = report.directives.map((d) => {
    const [start, end] = d.range === 'all' ? [0, analysis.duration] : d.range;
    const touched = song.filter((part) => part.start < end - 0.001 && part.end > start + 0.001);
    const section = touched.length > 1 ? touched[0].name + '–' + touched.at(-1)!.name : touched[0]?.name;
    return { start, end, difficulties: d.difficulties ?? levels,
      name: d.range === 'all' ? '전체' : section ?? '선택 구간' };
  });
  const format = (chart: (typeof charts)['normal'], start: number, end: number) => {
    const sources = chart.arrangement?.sources ?? [];
    const notes = chart.notes.filter((n) => n.t >= start && n.t < end);
    const selected = chart.notes.filter((n) => n.k === 'punch').flatMap((n, i) =>
      n.t >= start && n.t < end ? [sources[i]] : []);
    const stems = ['drums', 'bass', 'vocals', 'other', 'grid'] as const;
    const shares = stems.map((stem) =>
      (100 * selected.filter((s) => s === stem).length / (selected.length || 1)).toFixed(1)).join('/');
    const squatBlocks = notes.filter((n) => n.k === 'squat' &&
      notes.some((p) => p.k === 'punch' && inSquatPunchWindow(n, p.t))).length;
    const squats = notes.filter((n) => n.k === 'squat').length;
    return shares + ' · ' + (selected.length / (end - start)).toFixed(2) +
      ' · ' + squatBlocks + ' · ' + notes.filter((n) => n.k !== 'punch').length + ' (스쿼트 ' + squats + ')';
  };
  const lines = [
    '# ' + meta.title, '',
    `${model} · ${effort} · ${seconds.toFixed(1)}초 · 요청 ${response.requestBytes}B · 응답 ${Buffer.byteLength(response.answer)}B`,
    usage ? `입력 ${usage.input_tokens} · 캐시 ${usage.cached_input_tokens ?? 0} · 출력 ${usage.output_tokens} 토큰` : '토큰 집계 없음',
    '', '## 요청 해석', '', report.wish.understood, '',
    '## 적용', '', ...report.wish.applied.map(({ at, how }) => `- ${at} ${how}`), '',
    '## 못 한 것', '', ...report.wish.skipped.map(({ what, why }) => `- ${what} · ${why}`), '',
    '## AI가 정한 구성', '', ...report.directives.map((d) => '- `' + JSON.stringify(d) + '`'), '',
    '## 비교', '', '드럼/베이스/보컬/멜로디/그리드 % · 타/초 · 스쿼트 연타 블록 · 몸 동작 수', '',
    '| 구간 | 난이도 | 규칙 | AI |', '|---|---|---|---|',
    ...segments.flatMap(({ start, end, name, difficulties }) => difficulties.map((d) =>
      `| ${name} ${start.toFixed(2)}–${end.toFixed(2)} | ${difficultyNames[d]} | ${format(baseline[d], start, end)} | ${format(charts[d], start, end)} |`)),
    '',
  ];
  writeFileSync(join(output, 'report.md'), lines.join('\n'));
  console.log(`Wrote charts and report to ${output}`);
}

await main();

