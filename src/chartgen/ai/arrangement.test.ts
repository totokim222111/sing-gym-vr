import { expect, it } from 'vitest';
import { generate, planSong, type Directive } from '../generate';
import type { Analysis } from '../analysis';
import type { Settings } from '../settings';
import { applyArrangement, buildArrangementRequest, isDirectiveReport, parseDirectiveAnswer, reportComments, reportWish,
  type ArrangementInput, type SavedArrangementReport } from './index';

const settings: Settings = { id: 'fixture', title: 'Fixture', audio: 'fixture.mp3', bpm: 120, offset: 0 };
function fixture(): ArrangementInput {
  const series = (step: number) => Array.from({ length: Math.floor(36 / step) }, (_, i) =>
    ({ t: i * step, strength: 0.8, voice: 'mid' as const }));
  const samples = (level: number) => Array<number>(360).fill(level);
  const analysis: Analysis = {
    duration: 36, bpm: 120, offset: 0, rawTrackerBPM: 120, hopSeconds: 0.1, source: 'stems',
    onsetBands: { low: samples(0), mid: samples(0), high: samples(0) }, beats: [], trackedBeats: [],
    waveform: [], energy: samples(0.5),
    sections: [{ t: 0, type: 'intro', energy: 0.1 }, { t: 13, type: 'chorus', energy: 0.7 }],
    stems: { events: { drums: series(0.25), vocals: series(0.34), bass: [], other: [] }, holds: [], bars: [],
      levels: { drums: samples(0.1), bass: [], other: [], vocals: samples(1) } },
  };
  return { settings, analysis, wish: '후렴은 드럼을 따라가요.' };
}

const answer = (directives: Directive[]) => ({ directives,
  wish: { understood: '후렴은 드럼을 따라가요.', applied: [{ at: '00:13', how: '드럼을 리드로 골라요.' }], skipped: [] },
  comments: [{ at: '00:13', text: '드럼이 박자를 이끌어요.' }] });

it('sends a section sheet with measured profiles and a difficulty ladder', () => {
  const { payload } = buildArrangementRequest(fixture());
  const sheet = JSON.parse(payload);
  expect(sheet.sections.map((s: unknown[]) => s[2])).toEqual(['전주', '후렴']);
  expect(sheet.sections[1][3]).toHaveLength(4);
  expect(sheet.sections[1][4]).toHaveLength(3);
  expect(sheet.ladder).toHaveLength(3);
  expect(payload).not.toContain('events":');
  expect(payload.length).toBeLessThan(2400);
});

it('validates strict fields and falls back to the complete rule chart for invalid input', () => {
  const input = fixture();
  const good = answer([{ range: [13, 30], lead: 'drums', moves: { straight: 1 }, gridFill: false }]);
  expect(parseDirectiveAnswer(JSON.stringify(good), input)?.directives[0].lead).toBe('drums');
  for (const bad of ['garbage', { ...good, sections: [] },
    { ...good, directives: [{ range: 'all', notes: [] }] },
    { ...good, directives: [{ range: [20, 10], lead: 'drums' }] },
    { ...good, directives: [{ range: 'all', body: { kinds: { kick: 2 } } }] }]) {
    const result = applyArrangement(input, bad);
    expect(result.charts).toEqual(generate(input.analysis, settings));
    expect(result.report.fallback).toContain('규칙 채보');
    expect(result.report.wish.skipped).toEqual([]);
  }
});

it('honours a wish that contradicts the plan and reports generated limits with counts', () => {
  const input = fixture();
  const range = [13, 30] as const;
  const regular = planSong(input.analysis, settings);
  expect(regular.arrangement.normal.beats.find((b) => b.start === 14)?.lead).toBe('vocals');
  const directive: Directive = { range, lead: 'drums', support: 'none', density: 12, gridFill: false,
    style: 'stream', difficulties: ['normal'] };
  const response = answer([directive]);
  const skipped = [{ what: '발차기를 넣어 주세요.', why: '채보에 발차기를 넣을 수 없어요.' }];
  const { charts, report } = applyArrangement(input, { ...response, wish: { ...response.wish, skipped } });
  const normal = charts.normal;
  const stems = normal.notes.filter((n) => n.k === 'punch').flatMap((n, i) =>
    n.t >= range[0] && n.t < range[1] ? [normal.arrangement!.sources[i]] : []);
  expect(stems).toContain('drums');
  expect(stems).not.toContain('vocals');
  expect(charts.hard).toEqual(generate(input.analysis, settings).hard);
  expect(normal.notes.some((n) => n.k !== 'punch')).toBe(true);
  const capped = normal.arrangement!.limits.filter((l) => l.limit === 'maximum target density')
    .reduce((n, l) => n + l.count, 0);
  expect(capped).toBeGreaterThan(0);
  expect(reportWish(report).wish?.skipped).toEqual(skipped);
  expect(report.ruleLimits).toContain(
    `보통 00:13–00:30: 한 초에 8타를 넘기지 않으려고 노트 ${capped}개를 뺐어요.`);
});

it('clips the directive and edits only the selected range and difficulties', () => {
  const input = { ...fixture(), range: { start: 13, end: 18.25 }, difficulties: ['normal'] as const };
  const baseline = generate(input.analysis, settings);
  const result = applyArrangement(input, answer([{ range: [12, 22], lead: 'drums', support: 'none', density: 5 }]), baseline);
  expect(result.report.directives[0]).toMatchObject({ range: [13, 18.25], difficulties: ['normal'] });
  expect(result.charts.easy).toBe(baseline.easy);
  expect(result.charts.hard).toBe(baseline.hard);
  const outside = (n: { t: number }) => n.t < 13 || n.t >= 18.25;
  expect(result.charts.normal.notes.filter(outside)).toEqual(baseline.normal.notes.filter(outside));
  expect(result.charts.normal.notes).not.toEqual(baseline.normal.notes);
});

it('reads serialized legacy results and their comments without changing the saved report', () => {
  const json = '{"difficulties":{"hard":{"kept":8,"changed":2,"added":1,"removed":0,"fallbackSections":[]}},"comments":[{"section":"s1","start":12,"comment":"드럼 강세를 강조해요."}],"repaired":[],"rejected":[]}';
  const legacy: SavedArrangementReport = JSON.parse(json);
  expect(isDirectiveReport(legacy)).toBe(false);
  expect(reportComments(legacy)[0]).toMatchObject({ start: 12, comment: '드럼 강세를 강조해요.' });
  expect(JSON.stringify(legacy)).toBe(json);
});

it('separates rule counts from model requests in previously saved directive reports', () => {
  const saved: SavedArrangementReport = { ...answer([]), method: 'directives', punches: {} };
  saved.wish.skipped = [
    { what: '후렴 전체에 발차기', why: '발차기를 넣을 수 없어요.' },
    { what: '어려움 · 00:42–03:10', why: '타격 간격 또는 손 회복 · 12개' },
  ];
  expect(reportWish(saved)).toEqual({
    wish: { ...saved.wish, skipped: saved.wish.skipped.slice(0, 1) },
    ruleLimits: ['어려움 00:42–03:10: 손이 쉴 틈을 지키려고 노트 12개를 뺐어요.'],
  });
  expect(saved.wish.skipped).toHaveLength(2);
});

it('accepts music-director comments when there is no wish', () => {
  const input = { ...fixture(), wish: undefined };
  const { report } = applyArrangement(input, { ...answer([{ range: [13, 20], lead: 'drums', style: 'accent' }]),
    wish: { understood: '', applied: [], skipped: [] } });
  expect(report.fallback).toBeUndefined();
  expect(reportComments(report)[0].comment).toContain('드럼');
});
