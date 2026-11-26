import type { Difficulty } from '../../songs/library';
import { generate, regenerateRange, type Directive, type GeneratedCharts } from '../generate';
import { levels } from '../settings';
import { difficultyNames, normalizeWish, type ArrangementInput } from './request';
import { parseDirectiveAnswer, wishTime, type DirectiveAnswer, type WishInterpretation } from './schema';

export interface ArrangementReport extends DirectiveAnswer {
  method: 'directives';
  punches: Partial<Record<Difficulty, number>>;
  ruleLimits?: string[];
  fallback?: string;
}
export interface LegacyArrangementReport {
  method?: undefined;
  difficulties: Partial<Record<Difficulty, {
    kept: number; changed: number; added: number; removed: number;
  }>>;
  comments: { section: string; comment: string; start?: number }[];
  wish?: WishInterpretation;
}
export type SavedArrangementReport = ArrangementReport | LegacyArrangementReport;
export const isDirectiveReport = (report: SavedArrangementReport): report is ArrangementReport => report.method === 'directives';
export interface ArrangementResult { charts: GeneratedCharts; report: ArrangementReport }

const limitCopy: Record<string, readonly [oldLabel: string, reason: string, outcome?: string]> = {
  'measured onset in mandatory breather': ['필수 휴식', '숨 돌릴 구간을 넣으려고'],
  'measured onset in requested rest': ['요청한 휴식', '요청한 휴식 구간을 비워 두려고'],
  'measured onset spacing': ['측정 타점 간격', '노트가 겹치지 않게'],
  'measured onset in body transition': ['몸 동작 전환', '몸 동작 앞뒤 여유를 두려고'],
  'punch-free recovery interval': ['필수 휴식', '숨 돌릴 구간을 넣으려고'],
  'selected lead has no measured attack': ['선택한 악기의 타점 부족', '따라가는 악기 소리가 없는 곳에서'],
  'insufficient source attacks or grid subdivisions': ['악기 타점 또는 그리드 부족', '음악에 맞춰 칠 자리가 부족해서'],
  'squat entry, exit or low-punch recovery': ['스쿼트 진입·복귀 또는 낮은 펀치 회복', '몸 동작 앞뒤 여유를 두려고'],
  'punch spacing or hand recovery': ['타격 간격 또는 손 회복', '손이 쉴 틈을 지키려고'],
  'power stroke recovery or squat direction': ['강한 타격의 회복 또는 스쿼트 자세', '몸 자세를 잡고 손이 쉴 틈을 두려고', '펀치 {count}개를 스트레이트로 바꿨어요.'],
  'squat entry, standing recovery or available hold': ['스쿼트 진입·복귀 또는 지속음 길이', '스쿼트 앞뒤에 여유를 두려고', '스쿼트 연타를 {count}번 줄였어요.'],
  'body recovery, range length or rolling squat load': ['몸 동작 회복·구간 길이·하체 부하', '다리에 무리가 가지 않게', '몸 동작을 {count}번 줄였어요.'],
  'range boundary, standing recovery or hand spacing': ['구간 경계·자세 복귀·손 간격', '구간 앞뒤 동작이 겹치지 않게'],
  'maximum target density': ['초당 8타 상한', '한 초에 8타를 넘기지 않으려고'],
  'idle coverage and requested body mix': ['공백 한도로 바뀐 몸 동작', '동작 없는 구간이 너무 길어지지 않게', '몸 동작 {count}번을 조정했어요.'],
};
function limitSentence(limit: string, count: number) {
  const [, reason, outcome = '노트 {count}개를 뺐어요.'] = limitCopy[limit] ?? ['', '무리 없이 움직일 수 있게'];
  return reason + ' ' + outcome.replace('{count}', String(count));
}

export function reportWish(report?: SavedArrangementReport) {
  const wish = report?.wish;
  if (!report || !isDirectiveReport(report)) return { wish, ruleLimits: [] };
  if (report.ruleLimits) return { wish, ruleLimits: report.ruleLimits };

  // Earlier directive reports appended the generator's counts to wish.skipped.
  const ruleLimits: string[] = [];
  const skipped = report.wish.skipped.filter(({ what, why }) => {
    if (report.fallback && what === '요청 반영' && why === 'AI 응답 형식 오류') return false;
    const span = /^(쉬움|보통|어려움) · (\d+:\d{2}–\d+:\d{2})$/.exec(what);
    const count = /^(.*) · (\d+)개$/.exec(why);
    const limit = count && Object.keys(limitCopy).find((key) => limitCopy[key][0] === count[1]);
    if (!span || !count || !limit) return true;
    ruleLimits.push(span[1] + ' ' + span[2] + ': ' + limitSentence(limit, Number(count[2])));
    return false;
  });
  return { wish: { ...report.wish, skipped }, ruleLimits };
}
export function clockTime(t: number) {
  return [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':');
}
export const aiFallback = 'AI 응답 형식을 확인할 수 없어 규칙 채보를 만들었어요.';

export function applyArrangement(input: ArrangementInput, value: unknown, current?: GeneratedCharts): ArrangementResult {
  const parsed = parseDirectiveAnswer(value, input);
  const answer = parsed ?? {
    directives: [],
    wish: { understood: normalizeWish(input.wish), applied: [], skipped: [] },
    comments: [],
  };
  const { range, analysis, settings } = input;
  const difficulties = input.difficulties ?? levels;
  const fallback = parsed ? undefined : range ? 'AI 응답 형식을 확인할 수 없어 선택 구간을 규칙으로 생성했어요.' : aiFallback;
  const slice = range && [range.start, range.end] as const;
  const rules = current ?? (range ? generate(analysis, settings) : undefined);
  const charts = slice
    ? regenerateRange(rules!, analysis, slice, answer.directives, settings, difficulties)
    : generate(analysis, settings, answer.directives);
  const limitCounts = new Map<string, { count: number; start: number; end: number; difficulty: Difficulty }>();
  const ruleLimits: string[] = [];
  const report: ArrangementReport = { ...answer, method: 'directives', punches: {}, ruleLimits, fallback };
  for (const d of difficulties) {
    report.punches[d] = charts[d].notes.filter((n) => n.k === 'punch' &&
      (!range || n.t >= range.start && n.t < range.end)).length;
    for (const item of charts[d].arrangement?.limits ?? []) {
      if (range && (item.range[0] >= range.end || item.range[1] <= range.start)) continue;
      if (!answer.directives.some((x) => (!x.difficulties || x.difficulties.includes(d)) &&
        (x.range === 'all' || x.range[0] < item.range[1] && x.range[1] > item.range[0]))) continue;
      const key = d + '/' + item.limit;
      const prior = limitCounts.get(key);
      limitCounts.set(key, { difficulty: d, count: (prior?.count ?? 0) + item.count,
        start: Math.min(prior?.start ?? Infinity, item.range[0]), end: Math.max(prior?.end ?? 0, item.range[1]) });
    }
  }
  for (const [key, { difficulty, count, start, end }] of limitCounts) {
    const limit = key.slice(difficulty.length + 1);
    const from = clockTime(start), to = clockTime(end);
    ruleLimits.push(difficultyNames[difficulty] + ' ' + (from === to ? from : from + '–' + to) + ': ' +
      limitSentence(limit, count));
  }
  return { charts, report };
}

export function reportComments(report: SavedArrangementReport) {
  return isDirectiveReport(report)
    ? report.comments.map(({ at, text }) => ({ start: wishTime(at) ?? 0, comment: text }))
    : report.comments;
}
