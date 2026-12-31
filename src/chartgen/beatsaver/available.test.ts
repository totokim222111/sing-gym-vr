import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { readChart } from '../../game/chart';
import { readSongSource } from '../../songs/format';
import { beatGrid, type Analysis } from '../analysis';
import { generate } from '../generate';
import { generateSwordSet } from '../swordChart';
import {
  approximate, assignLevels, convertMap, convertedLevels, cutAngle, extendedPosition, importSettings, judgeLevel, maxFarShare,
  minApproxNotes, momentaryEdges, momentaryRate, openMap, parseDifficulty, snapAngle,
} from '.';

/** Hand-written maps only: no third-party map content. */
const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0]);
const json = (v: unknown) => strToU8(JSON.stringify(v));
type Diff = { characteristic?: string; name: string; file: string; requirements?: string[] };
function info(difficulties: Diff[]) {
  const sets = new Map<string, Diff[]>();
  for (const d of difficulties) sets.set(d.characteristic ?? 'Standard', [...(sets.get(d.characteristic ?? 'Standard') ?? []), d]);
  return {
    _version: '2.0.0', _songName: '합성 곡', _songSubName: '', _songAuthorName: '테스트 작곡가', _levelAuthorName: '테스트 맵퍼',
    _beatsPerMinute: 120, _songTimeOffset: 0, _songFilename: 'song.egg',
    _difficultyBeatmapSets: [...sets].map(([name, list]) => ({
      _beatmapCharacteristicName: name,
      _difficultyBeatmaps: list.map((d) => ({ _difficulty: d.name, _difficultyRank: 1, _beatmapFilename: d.file,
        ...(d.requirements && { _customData: { _requirements: d.requirements } }) })),
    })),
  };
}
/** Alternating hands, down and up per hand, left hand on lanes 0–1 and right hand on lanes 2–3 (v2 notes). */
function stream(step: number, from: number, to: number) {
  const notes: Record<string, unknown>[] = [];
  for (let beat = from, i = 0; beat < to; beat += step, i++) {
    const color = i % 2, swing = Math.floor(i / 2) % 2;
    notes.push({ _time: beat, _lineIndex: color ? 2 + (i % 4 === 1 ? 1 : 0) : i % 4 === 0 ? 0 : 1, _lineLayer: swing ? 2 : 0,
      _type: color, _cutDirection: swing ? 0 : 1 });
  }
  return notes;
}
const v2 = (notes: unknown[]) => json({ _version: '2.2.0', _notes: notes, _obstacles: [], _events: [] });

function fixture(): Analysis {
  const duration = 120, end = 114;
  const energy = Array.from({ length: duration * 10 }, (_, i) => (i < 30 || i >= end * 10 ? 0.02 : 0.8));
  return {
    duration, bpm: 120, offset: 0, rawTrackerBPM: 120, hopSeconds: 0.1, energy, sections: [],
    beats: beatGrid(duration, 120, 0), trackedBeats: [], waveform: [], onsetBands: { low: [], mid: [], high: [] },
    loudness: { db: energy.map((v) => 20 * Math.log10(v)), step: 0.1, reference: 20 * Math.log10(0.8), effectiveEnd: end },
    stems: {
      levels: { drums: energy, other: [], vocals: [], bass: [] },
      events: { vocals: [], other: [], bass: [], drums: beatGrid(end, 120, 0).map((t) => ({ t, strength: 1, voice: 'snare' })) },
      bars: [], holds: [],
    },
  };
}
let shared: { a: Analysis; auto: Parameters<typeof convertMap>[0]['auto'] } | undefined;
async function convert(files: Record<string, Uint8Array>, difficulties: Diff[], fillEmpty = false, order: 'density' | 'rank' = 'density') {
  const map = await openMap(zipSync({ 'Info.dat': json(info(difficulties)), 'song.egg': ogg, ...files }), { key: 'abc12' });
  const s = importSettings(map);
  if (!shared) {
    const a = fixture(), boxing = generate(a, s);
    shared = { a, auto: { boxing, sword: generateSwordSet(a, s, boxing) } };
  }
  return convertMap({ files: map.files, identity: map.identity, analysis: shared.a, settings: s, auto: shared.auto, fillEmpty, order });
}
const rows = (c: Awaited<ReturnType<typeof convert>>) =>
  Object.fromEntries(c.reports.map((r) => [r.mode + '/' + r.level, r.from ? [r.from, r.treatment] : r.treatment]));

describe('확장 모드 맵 근사', () => {
  it('가짜·상호작용 없는 노트를 빼고 센다 (v2 _fake·_interactable, v3 uninteractable과 따로 둔 가짜 노트 배열)', () => {
    const two = parseDifficulty({ _version: '2.2.0', _notes: [
      { _time: 10, _lineIndex: 1, _lineLayer: 0, _type: 0, _cutDirection: 1 },
      { _time: 11, _lineIndex: 2, _lineLayer: 0, _type: 1, _cutDirection: 1, _customData: { _fake: true } },
      { _time: 12, _lineIndex: 2, _lineLayer: 0, _type: 1, _cutDirection: 1, _customData: { _interactable: false } },
    ], _obstacles: [{ _time: 4, _lineIndex: 0, _type: 0, _duration: 2, _width: 1, _customData: { _fake: true } },
      { _time: 8, _lineIndex: 1, _type: 0, _duration: 2, _width: 1 }], _events: [] });
    const a = approximate(two);
    expect([a.report.dropped, a.report.kept, a.data.notes.map((n) => n.beat)]).toEqual([2, 1, [10]]);
    // The fake wall goes too; the plain one stays.
    expect([a.report.wallsDropped, a.data.walls.map((w) => w.beat)]).toEqual([1, [8]]);
    const three = parseDifficulty({ version: '3.2.0', colorNotes: [
      { b: 10, x: 1, y: 0, c: 0, d: 1 }, { b: 11, x: 2, y: 0, c: 1, d: 1, customData: { uninteractable: true } },
    ], customData: { fakeColorNotes: [{ b: 12, x: 1, y: 1, c: 0, d: 0 }, { b: 13, x: 1, y: 1, c: 0, d: 0 }],
      fakeBurstSliders: [{ b: 14, x: 0, y: 0, c: 0, d: 1, tb: 14.5, tx: 0, ty: 1, sc: 3, s: 1 }] } });
    const b = approximate(three);
    expect([b.report.sourceNotes, b.report.dropped, b.report.kept]).toEqual([5, 4, 1]);
  });
  it('Mapping Extensions 정밀 위치와 추가 레인, Noodle 좌표를 가장 가까운 칸으로, 각도는 여덟 방향으로', () => {
    expect([1000, 1500, 2000, 4000, -1000, -2000, 5, -1].map(extendedPosition)).toEqual([0, 0.5, 1, 3, 0, -1, 5, -1]);
    // 1090 is a left cut, 1030 is 30° clockwise from down (nearest down-left), 2000+ are dots.
    expect([1090, 1030, 1180, 1270, 2045].map((dir) => cutAngle({ dir }))).toEqual([-90, -30, -180, -270, undefined]);
    expect([0, 22, 23, -30, -90, 180, -180, 270, 135, 100].map(snapAngle)).toEqual([1, 1, 7, 6, 2, 0, 0, 2, 5, 3]);
    const d = parseDifficulty({ _version: '2.2.0', _notes: [
      { _time: 10, _lineIndex: 1500, _lineLayer: 1000, _type: 0, _cutDirection: 1090 }, // lane 0.5 → 1 (half a lane), left cut
      { _time: 11, _lineIndex: 4000, _lineLayer: 3000, _type: 1, _cutDirection: 1030 }, // lane 3, top row, down-left
      { _time: 12, _lineIndex: 5, _lineLayer: 0, _type: 1, _cutDirection: 2045 }, // extra lane 5 → 3 (two lanes), dot
      { _time: 13, _lineIndex: -2000, _lineLayer: 4000, _type: 0, _cutDirection: 0 }, // lane −1 → 0, layer 3 → 2 (one each)
      { _time: 14, _lineIndex: 0, _lineLayer: 0, _type: 0, _cutDirection: 1, _customData: { _position: [1.4, 1.6], _cutDirection: 100 } },
      { _time: 15, _lineIndex: 3, _lineLayer: 2, _type: 1, _cutDirection: 0, _customData: { _position: [-2, 0] } },
    ], _obstacles: [], _events: [] });
    expect(d.notes).toHaveLength(2);
    expect(d.offGrid).toBe(4);
    const { data, report } = approximate(d);
    expect(data.notes.map((n) => [n.beat, n.x, n.y, n.color, n.dir])).toEqual([
      [10, 1, 0, 0, 2], [11, 3, 2, 1, 6], [12, 3, 0, 1, 8], [13, 0, 2, 0, 0], [14, 3, 2, 0, 3], [15, 0, 0, 1, 0],
    ]);
    expect(report.distances).toEqual({ none: 2, half: 2, one: 1, two: 1, more: 0 });
    expect([report.far, report.snapped, report.angles]).toEqual([1, 5, 2]);
  });
  it('같은 손이 같은 칸·같은 시각에 겹치면 하나만 남긴다', () => {
    const d = parseDifficulty({ _version: '2.2.0', _notes: [
      { _time: 10, _lineIndex: 1000, _lineLayer: 1000, _type: 0, _cutDirection: 1 },
      { _time: 10, _lineIndex: 1100, _lineLayer: 1000, _type: 0, _cutDirection: 1 },
      { _time: 10, _lineIndex: 1100, _lineLayer: 1000, _type: 1, _cutDirection: 1 },
    ], _obstacles: [], _events: [] });
    const { data, report } = approximate(d);
    expect([report.duplicates, data.notes.length]).toEqual([1, 2]);
  });
  it('남은 노트가 20개 미만이거나 25 %보다 많은 노트가 한 칸보다 멀리 옮겨지면 거절한다', () => {
    const notes = (n: number, lane: (i: number) => number) => Array.from({ length: n }, (_, i) =>
      ({ _time: 10 + i, _lineIndex: lane(i), _lineLayer: 1000, _type: i % 2, _cutDirection: 1 }));
    expect(approximate(parseDifficulty({ _notes: notes(minApproxNotes - 1, () => 1000) })).report.reject).toMatch(/20개 미만/);
    expect(approximate(parseDifficulty({ _notes: notes(minApproxNotes, () => 1000) })).report.reject).toBeUndefined();
    // 40 notes: 10 far (exactly 25 %) passes, 11 far is rejected.
    const passed = approximate(parseDifficulty({ _notes: notes(40, (i) => (i < 10 ? 7000 : 2000)) })).report;
    expect([passed.far, passed.farShare, passed.reject]).toEqual([10, maxFarShare, undefined]);
    const rejected = approximate(parseDifficulty({ _notes: notes(40, (i) => (i < 11 ? 7000 : 2000)) })).report;
    expect(rejected.farShare).toBeGreaterThan(maxFarShare);
    expect(rejected.reject).toMatch(/27\.5%가 한 칸보다 멀리/);
  });
  it('모든 Standard 난이도가 Noodle을 요구해도 근사로 가져오고, 근사 표시와 남긴 비율을 남긴다', async () => {
    const noodle = stream(1, 2, 226).map((n, i) => (i % 5 ? n : { ...n, _customData: { _position: [Number(n._lineIndex) - 2 + 0.3, n._lineLayer] } }));
    const fakes = Array.from({ length: 30 }, (_, i) => ({ _time: 20 + i, _lineIndex: 1, _lineLayer: 1, _type: 0, _cutDirection: 8,
      _customData: { _fake: true, _interactable: false } }));
    const c = await convert({ 'N.dat': v2([...noodle, ...fakes]) }, [{ name: 'Normal', file: 'N.dat', requirements: ['Noodle Extensions', 'Chroma'] }]);
    expect(c.skipped).toEqual([]);
    expect(rows(c)).toEqual({ 'sword/easy': 'missing', 'sword/normal': ['Normal', 'approx'], 'sword/hard': 'missing',
      'boxing/easy': ['Normal', 'approx'], 'boxing/normal': ['Normal', 'approx'], 'boxing/hard': 'missing' });
    const r = c.reports.find((x) => x.mode === 'sword' && x.level === 'normal')!;
    expect(r.approx).toMatchObject({ dropped: 30, snapped: 45, far: 0, duplicates: 0 });
    expect(c.source.levels.sword.normal).toEqual({ from: 'Normal', kept: Number((216 / 224).toFixed(4)), kind: 'approx', approx: { dropped: 30, snapped: 45 } });
    expect(readSongSource(c.source)).toEqual(c.source);
    expect(readChart(c.sword.normal!)).toBeTruthy();
  });
});

describe('다른 모드와 난이도 판정', () => {
  it('Lawless만 있는 맵도 가져오고, 90도·360도·조명 모드는 이유와 함께 뺀다', async () => {
    const c = await convert({ 'L.dat': v2(stream(1, 2, 226)), 'R.dat': v2(stream(1, 2, 226)), 'S.dat': v2([]) }, [
      { characteristic: 'Lawless', name: 'Hard', file: 'L.dat' }, { characteristic: '360Degree', name: 'Hard', file: 'R.dat' },
      { characteristic: 'Lightshow', name: 'Easy', file: 'S.dat' }]);
    expect(rows(c)).toMatchObject({ 'sword/normal': ['Lawless Hard', 'as-is'], 'boxing/normal': ['Lawless Hard', 'as-is'] });
    expect(c.skipped.map((s) => s.characteristic + ': ' + s.reason)).toEqual(['360Degree: 360도 회전 모드는 가져오지 않음', 'Lightshow: 조명 전용 모드라 노트가 없음']);
  });
  it('같은 구간에서는 Lawless가 더 어려워도 Standard를 쓴다', async () => {
    const c = await convert({ 'S.dat': v2(stream(1, 2, 226)), 'L.dat': v2(stream(0.8, 2, 226)) }, [
      { name: 'Normal', file: 'S.dat' }, { characteristic: 'Lawless', name: 'Expert', file: 'L.dat' }]);
    const lawless = c.judged.sword.find((x) => x.name === 'Lawless Expert')!;
    expect(lawless.level).toBe('normal');
    expect(lawless.average).toBeGreaterThan(c.judged.sword.find((x) => x.name === 'Normal')!.average);
    expect(rows(c)['sword/normal']).toEqual(['Normal', 'as-is']);
    expect(lawless.used).toBeUndefined();
  });
  it('쓸 수 있는 난이도가 하나면 소드는 한 난이도, 복싱은 그 리듬으로 편곡되는 난이도마다', async () => {
    const c = await convert({ 'H.dat': v2(stream(0.5, 2, 226)) }, [{ name: 'Hard', file: 'H.dat' }]);
    expect(convertedLevels(c)).toEqual({ boxing: ['easy', 'normal', 'hard'], sword: ['hard'] });
    expect(c.source.levels.sword).toEqual({ hard: expect.objectContaining({ from: 'Hard' }) });
    expect(c.reports.filter((r) => r.treatment === 'missing').map((r) => r.mode + '/' + r.level)).toEqual(['sword/easy', 'sword/normal']);
    expect(c.judged.boxing.map((x) => [x.name, x.usedAt])).toEqual([['Hard', ['easy', 'normal', 'hard']]]);
  });
  it('빽빽한 원본 하나뿐이어도 복싱 쉬움을 편곡한다 (쉬움 규칙이 밀도를 정한다)', async () => {
    const c = await convert({ 'X.dat': v2(stream(0.25, 2, 226)) }, [{ name: 'ExpertPlus', file: 'X.dat' }]);
    expect(convertedLevels(c)).toEqual({ boxing: ['easy', 'normal', 'hard'], sword: ['hard'] });
    const easy = c.reports.find((r) => r.mode === 'boxing' && r.level === 'easy')!;
    // Sword has no easy (the source is 7.2 notes per second); boxing's easy rules arrange its rhythm into an easy chart.
    expect(easy.from).toBe('Expert+');
    expect(judgeLevel('boxing', easy.average!, easy.momentary!)).toBe('easy');
    expect(easy.finalDensity).toBeLessThanOrEqual(1.31);
    expect(c.source.levels.boxing.easy).toMatchObject({ from: 'Expert+' });
  });
  it('체크하면 빈 난이도를 예전처럼 자동 채보로 채운다', async () => {
    // One calm difficulty (1 note per second): sword and boxing easy only; the rest are empty.
    const off = await convert({ 'E.dat': v2(stream(2, 2, 226)) }, [{ name: 'Easy', file: 'E.dat' }]);
    expect(convertedLevels(off)).toEqual({ boxing: ['easy'], sword: ['easy'] });
    const c = await convert({ 'E.dat': v2(stream(2, 2, 226)) }, [{ name: 'Easy', file: 'E.dat' }], true);
    expect(convertedLevels(c)).toEqual({ boxing: ['easy', 'normal', 'hard'], sword: ['easy', 'normal', 'hard'] });
    expect(c.sword.normal).toBe(shared!.auto.sword.normal);
    expect(c.boxing.hard).toBe(shared!.auto.boxing.hard);
    expect(c.source.levels.sword.hard).toEqual({ from: '자동 채보', kept: 0, kind: 'auto' });
    expect(rows(c)).toMatchObject({ 'sword/normal': 'auto', 'boxing/normal': 'auto', 'sword/easy': ['Easy', 'as-is'], 'boxing/easy': ['Easy', 'as-is'] });
  });
  it('평균과 순간 밀도 중 높은 쪽 난이도, 같은 난이도면 더 어려운 원본, 안 쓴 원본은 표시', () => {
    // Calm on average (easy) with a 5-second burst above the hard momentary edge → hard.
    expect(judgeLevel('sword', 1.0, 4.4)).toBe('hard');
    expect(judgeLevel('sword', 2.5, 1.0)).toBe('hard');
    expect(judgeLevel('boxing', 1.0, momentaryEdges.boxing.normal)).toBe('normal');
    expect(judgeLevel('boxing', 1.0, momentaryEdges.boxing.normal - 0.01)).toBe('easy');
    expect(momentaryRate([0, 1, 2, 3, 4, 4.99, 5, 30])).toBe(6 / 5);
    const { picks, judged } = assignLevels('sword', [
      { name: 'Easy', standard: true, average: 0.9, momentary: 1.5 },
      { name: 'Normal', standard: true, average: 1.6, momentary: 2.6 },
      { name: 'Hard', standard: true, average: 1.9, momentary: 3.0 },
      { name: 'Expert', standard: true, average: 1.9, momentary: 3.9 },
    ]);
    // Normal, Hard and Expert all land on normal; Hard and Expert tie on average, Expert's burst is denser.
    expect(Object.fromEntries(Object.entries(picks).map(([d, s]) => [d, s!.name]))).toEqual({ easy: 'Easy', normal: 'Expert' });
    expect(judged.map((s) => [s.name, s.level, s.used])).toEqual([
      ['Easy', 'easy', 'easy'], ['Normal', 'normal', undefined], ['Hard', 'normal', undefined], ['Expert', 'normal', 'normal'],
    ]);
  });
});

describe('원본 순서 배정', () => {
  it('평균 300타/분을 초과한 원본은 배정 전에 건너뛴다',async()=>{
    const names=['Easy','Hard','ExpertPlus','Expert','Normal'];
    const files=Object.fromEntries(names.map(name=>[name+'.dat',v2(stream(name==='ExpertPlus'?.25:.60,2,225))]));
    const c=await convert(files,names.map(name=>({name,file:name+'.dat'})),false,'rank');
    for(const mode of ['sword','boxing'] as const){
      expect((['hard','normal','easy'] as const).map(d=>c.source.levels[mode][d]?.from))
        .toEqual(['Expert','Hard','Normal']);
    }
  });
  it('모든 원본이 제한을 넘으면 자동 채보로 대체하지 않는다',async()=>{
    await expect(convert({'x.dat':v2(stream(.23,2,225))},[{name:'ExpertPlus',file:'x.dat'}],true,'rank'))
      .rejects.toThrow('300타/분');
  });
  it('원본 5개가 모두 고밀도여도 서로 다른 상위 3개를 두 모드에 배정한다', async () => {
    const names = ['Normal', 'Expert', 'Hard', 'Easy', 'ExpertPlus'];
    const files = Object.fromEntries(names.map((name, i) => [name + '.dat', v2(stream(0.45 + .02 * i, 2, 225))]));
    const c = await convert(files, names.map((name) => ({ name, file: name + '.dat' })), false, 'rank');
    for (const mode of ['sword', 'boxing'] as const) {
      expect(['hard', 'normal', 'easy'].map((d) => c.source.levels[mode][d as 'hard' | 'normal' | 'easy']?.from))
        .toEqual(['Expert+', 'Expert', 'Hard']);
      expect(c.judged[mode].filter((j) => j.used)).toHaveLength(3);
    }
    expect(c.sword.hard!.notes.filter((n) => n.k === 'slash').map((n) => n.t)).toEqual(
      stream(.45 + .02 * 4, 2, 225).map((n) => Number(n._time) / 2).filter((t) => t >= 5).map((t) => Number(t.toFixed(6))));
  });

  it('원본이 둘이면 어려움·보통을 쓰고 동급의 다른 모드를 쉬움에 복제하지 않는다', async () => {
    const files = { 'a.dat': v2(stream(.4, 2, 224)), 'b.dat': v2(stream(.5, 2, 224)), 'c.dat': v2(stream(.3, 2, 224)) };
    const c = await convert(files, [{ name: 'Hard', file: 'b.dat' }, { name: 'Expert', file: 'a.dat' },
      { name: 'Expert', characteristic: 'OneSaber', file: 'c.dat' }], false, 'rank');
    expect(convertedLevels(c)).toEqual({ boxing: ['normal', 'hard'], sword: ['normal', 'hard'] });
    expect(c.source.levels.sword.hard!.from).toBe('Expert');
    expect(c.source.levels.sword.normal!.from).toBe('Hard');
    expect(c.source.levels.boxing.normal!.from).toBe('Hard');
  });

  it('한 원본의 빈 단계는 손 교대와 간격을 지키며 실제 원본 박자만 써서 줄인다', async () => {
    const c = await convert({ 'x.dat': v2(stream(.5, 0, 225)) }, [{ name: 'ExpertPlus', file: 'x.dat' }], true, 'rank');
    const hits = (d: 'easy' | 'normal' | 'hard') => c.sword[d]!.notes.filter((n) => n.k === 'slash');
    const times = new Set(hits('hard').map((n) => n.t));
    expect(hits('normal').length).toBeLessThan(times.size);
    expect(hits('easy').length).toBeLessThan(hits('normal').length);
    for (const d of ['easy', 'normal'] as const) {
      expect(c.source.levels.sword[d]).toMatchObject({ from: 'Expert+', kind: 'thinned' });
      expect(hits(d).length).toBeGreaterThan(60);
      expect(hits(d).every((n) => times.has(n.t))).toBe(true);
      expect(hits(d).slice(1).every((n, i) => n.t - hits(d)[i].t >= (d === 'easy' ? .33 : .2) - 1e-6)).toBe(true);
      expect(readChart(c.sword[d])).toBeDefined();
    }
  });
});
