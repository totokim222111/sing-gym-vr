import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { readChart } from '../../game/chart';
import { cutAxes, slashPoint } from '../../game/swordLayout';
import type { SlashNote } from '../../game/types';
import { bodyAllows, type SwordBody } from '../swordMotion';
import { readSongSource } from '../../songs/format';
import { checkGeneratedRules } from '../../../tools/songs/checkRules';
import { beatGrid, type Analysis } from '../analysis';
import { generate } from '../generate';
import { levels, ruleDefaults } from '../settings';
import { generateSwordSet } from '../swordChart';
import {
  beatClock, classifyWall, collapseClusters, convertMap, densityBands, hardCeiling, importSettings, keyFromFileName,
  literalNotes, literalSlash, mapBoxing, MapError, openMap, openMapArchive, parseAudioData, parseDifficulty, parseInfo, parseMapKey,
  readMapFiles, assignLevels, judgeLevel, levelByAverage, pickArranged, thinToCount, thinWindow, timeNotes,
} from '.';
import { hardThinFloor, thinTolerance } from './levels';
import { maxDisplacedShare } from './rules';
import { mapWalls, type TimedNote } from './map';
import { maxEntryBytes } from './zip';

const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0]);
const json = (v: unknown) => strToU8(JSON.stringify(v));
const v2Info = (difficulties: { name: string; file: string; requirements?: string[] }[], extra: object = {}) => ({
  _version: '2.0.0', _songName: '합성 곡', _songSubName: '연습', _songAuthorName: '테스트 작곡가', _levelAuthorName: '테스트 맵퍼',
  _beatsPerMinute: 120, _songTimeOffset: 0, _songFilename: 'song.egg', ...extra,
  _difficultyBeatmapSets: [{
    _beatmapCharacteristicName: 'Standard',
    _difficultyBeatmaps: difficulties.map((d) => ({ _difficulty: d.name, _difficultyRank: 1, _beatmapFilename: d.file,
      ...(d.requirements && { _customData: { _requirements: d.requirements } }) })),
  }],
});
const timed = (t: number, color: 0 | 1, x: number, y: number, dir: number, beat = t * 2): TimedNote =>
  ({ t, beat, x, y, color, dir, from: 'note', hand: color ? 'R' : 'L' });

describe('맵 파일 읽기', () => {
  it('v2 노트·폭탄·벽·BPM 변경 (편집기용 _BPMChanges는 시간에 쓰지 않음)', () => {
    const d = parseDifficulty({
      _version: '2.6.0',
      _notes: [
        { _time: 4, _lineIndex: 0, _lineLayer: 0, _type: 0, _cutDirection: 1 },
        { _time: 4, _lineIndex: 3, _lineLayer: 2, _type: 1, _cutDirection: 0 },
        { _time: 5, _lineIndex: 1, _lineLayer: 1, _type: 3, _cutDirection: 0 },
        { _time: 6, _lineIndex: 1500, _lineLayer: 0, _type: 0, _cutDirection: 1 },
      ],
      _obstacles: [
        { _time: 8, _lineIndex: 0, _type: 1, _duration: 2, _width: 4 },
        { _time: 9, _lineIndex: 1, _type: 0, _duration: 1, _width: 1 },
      ],
      _events: [{ _time: 16, _type: 100, _value: 0, _floatValue: 60 }, { _time: 2, _type: 1, _value: 3 }],
      _customData: { _BPMChanges: [{ _time: 32, _BPM: 90 }] },
    });
    expect(d.format).toBe(2);
    expect(d.notes.map((n) => [n.beat, n.x, n.y, n.color, n.dir])).toEqual([[4, 0, 0, 0, 1], [4, 3, 2, 1, 0]]);
    expect(d.bombs).toBe(1);
    expect(d.offGrid).toBe(1);
    expect(d.walls).toEqual([
      { beat: 8, duration: 2, x: 0, y: 2, w: 4, h: 3 },
      { beat: 9, duration: 1, x: 1, y: 0, w: 1, h: 5 },
    ]);
    // Official BPM events move notes; the editor's _BPMChanges grid does not.
    expect(d.bpmEvents).toEqual([{ beat: 16, bpm: 60 }]);
    expect(d.editorBpmChanges).toEqual([{ beat: 32, bpm: 90 }]);
  });
  it('v3 색 노트·폭탄·벽·아크·체인·BPM 이벤트', () => {
    const d = parseDifficulty({
      version: '3.3.0',
      colorNotes: [{ b: 2, x: 1, y: 0, c: 0, d: 1, a: 15 }],
      bombNotes: [{ b: 3, x: 1, y: 1 }, { b: 3.5, x: 2, y: 1 }],
      obstacles: [{ b: 4, d: 0.5, x: 2, y: 2, w: 2, h: 3 }],
      sliders: [{ c: 1, b: 6, x: 2, y: 1, d: 0, mu: 1, tb: 7, tx: 3, ty: 2, tc: 1, tmu: 1, m: 0 }],
      burstSliders: [{ c: 0, b: 8, x: 0, y: 0, d: 6, tb: 8.5, tx: 1, ty: 0, sc: 5, s: 1 }],
      bpmEvents: [{ b: 10, m: 150 }],
    });
    expect(d.format).toBe(3);
    expect(d.notes.map((n) => [n.beat, n.x, n.y, n.color, n.dir, n.from])).toEqual([
      [2, 1, 0, 0, 1, 'note'], [6, 2, 1, 1, 0, 'arc'], [7, 3, 2, 1, 1, 'arc'], [8, 0, 0, 0, 6, 'chain'],
    ]);
    expect(d.bombs).toBe(2);
    // The chain's head is a note; its other four slices are links.
    expect(d.chainLinks).toBe(4);
    expect(d.walls).toEqual([{ beat: 4, duration: 0.5, x: 2, y: 2, w: 2, h: 3 }]);
    expect(d.bpmEvents).toEqual([{ beat: 10, bpm: 150 }]);
  });
  it('v4 공유 데이터 배열·Info·Audio', () => {
    const d = parseDifficulty({
      version: '4.0.0',
      colorNotes: [{ b: 2, r: 0, i: 0 }, { b: 3, r: 0, i: 1 }],
      colorNotesData: [{ x: 0, y: 2, c: 0, d: 4, a: 0 }, { x: 3, y: 0, c: 1, d: 7, a: 0 }],
      bombNotes: [{ b: 4, r: 0, i: 0 }],
      bombNotesData: [{ x: 1, y: 0 }],
      obstacles: [{ b: 5, r: 0, i: 0 }],
      obstaclesData: [{ d: 1, x: 0, y: 0, w: 1, h: 5 }],
      arcs: [{ hb: 6, tb: 7, hr: 0, tr: 0, hi: 0, ti: 1, ai: 0 }],
      arcsData: [{ m: 1, tm: 1, a: 0 }],
      chains: [{ hb: 8, tb: 8.25, hr: 0, tr: 0, i: 1, ci: 0 }],
      chainsData: [{ tx: 2, ty: 0, c: 3, s: 1 }],
    });
    expect(d.format).toBe(4);
    expect(d.notes.map((n) => [n.beat, n.x, n.y, n.color, n.dir, n.from])).toEqual([
      [2, 0, 2, 0, 4, 'note'], [3, 3, 0, 1, 7, 'note'], [6, 0, 2, 0, 4, 'arc'], [7, 3, 0, 1, 7, 'arc'], [8, 3, 0, 1, 7, 'chain'],
    ]);
    expect(d.bombs).toBe(1);
    expect(d.chainLinks).toBe(2);
    expect(d.walls).toEqual([{ beat: 5, duration: 1, x: 0, y: 0, w: 1, h: 5 }]);
    const info = parseInfo({
      version: '4.0.0', song: { title: '노래', subTitle: '부제', author: '가수' },
      audio: { songFilename: 'song.ogg', songDuration: 100, audioDataFilename: 'BPMInfo.dat', bpm: 128, lufs: 0 },
      difficultyBeatmaps: [{ characteristic: 'Standard', difficulty: 'ExpertPlus', beatmapAuthors: { mappers: ['가', '나'], lighters: [] },
        beatmapDataFilename: 'ExpertPlus.dat', lightshowDataFilename: 'L.dat', customData: { requirements: ['Noodle Extensions'] } }],
    });
    expect(info).toMatchObject({ format: 4, songName: '노래', songSubName: '부제', songAuthorName: '가수', levelAuthorName: '가, 나',
      bpm: 128, songTimeOffset: 0, songFilename: 'song.ogg', audioDataFilename: 'BPMInfo.dat' });
    expect(info.difficulties[0]).toMatchObject({ characteristic: 'Standard', difficulty: 'ExpertPlus', rank: 9,
      filename: 'ExpertPlus.dat', requirements: ['Noodle Extensions'] });
    expect(parseAudioData({ version: '4.0.0', songFrequency: 44100, bpmData: [{ si: 0, ei: 88200, sb: 0, eb: 4 }] }))
      .toEqual({ frequency: 44100, regions: [{ startSample: 0, endSample: 88200, startBeat: 0, endBeat: 4 }] });
  });
  it('BPM 변경과 곡 오프셋을 초로 바꾼다', () => {
    const clock = beatClock(120, 0, [{ beat: 4, bpm: 60 }, { beat: 8, bpm: 240 }]);
    expect(clock(2)).toBeCloseTo(1, 9);
    expect(clock(6)).toBeCloseTo(2 + 2, 9);
    expect(clock(10)).toBeCloseTo(2 + 4 + 0.5, 9);
    expect(beatClock(120, 0.5, [])(4)).toBeCloseTo(1.5, 9);
    const audio = beatClock(120, 0, [], { frequency: 1000, regions: [{ startSample: 500, endSample: 2500, startBeat: 0, endBeat: 2 }, { startSample: 2500, endSample: 3500, startBeat: 2, endBeat: 4 }] });
    expect(audio(1)).toBeCloseTo(1.5, 9);
    expect(audio(3)).toBeCloseTo(3, 9);
    expect(audio(5)).toBeCloseTo(4, 9);
  });
});

describe('노트 대응', () => {
  it('소드: 아홉 방향·네 레인·세 높이·두 색을 그대로, 점 노트는 any', () => {
    const notes = Array.from({ length: 9 }, (_, dir) => timed(10 + dir, (dir % 2) as 0 | 1, dir % 4, dir % 3, dir));
    const cuts = notes.map((n) => literalSlash(n, 0, 0.5));
    expect(cuts.map((c) => c.dir)).toEqual(['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR', 'any']);
    expect(cuts.map((c) => c.col)).toEqual([-2, -1, 1, 2, -2, -1, 1, 2, -2]);
    expect(cuts.map((c) => c.row)).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2]);
    expect(cuts.map((c) => c.hand)).toEqual(['L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L']);
    expect(cuts.map((c) => [c.t, c.b])).toEqual(notes.map((n) => [n.t, n.t * 2]));
    expect(cuts.every((c) => c.k === 'slash' && !('arc' in c))).toBe(true);
    // Dots stay free cuts whatever the hand did before.
    expect([timed(6, 0, 0, 1, 1), timed(7, 0, 0, 1, 8), timed(8, 0, 0, 1, 8)].map((n) => literalSlash(n, 0, 0.5).dir)).toEqual(['D', 'any', 'any']);
  });
  it('소드: 스택·슬라이더·윈도우·체인 머리는 모두 남고, 폭탄·체인 링크·5초 전 노트만 빠진다', () => {
    const d = parseDifficulty({
      version: '3.3.0',
      colorNotes: [
        { b: 4, x: 1, y: 1, c: 0, d: 1 }, // 2.0 s: before the lead-in
        { b: 9.9, x: 3, y: 1, c: 1, d: 8 }, // 4.95 s: before the lead-in
        { b: 20, x: 1, y: 2, c: 0, d: 1 }, { b: 20, x: 1, y: 0, c: 0, d: 1 }, // a stack: same hand, same time
        { b: 24, x: 3, y: 2, c: 1, d: 7 }, { b: 24.06, x: 2, y: 1, c: 1, d: 7 }, { b: 24.12, x: 2, y: 0, c: 1, d: 7 }, // a slider, 30 ms apart
        { b: 28, x: 0, y: 2, c: 0, d: 8 }, { b: 28.04, x: 1, y: 2, c: 0, d: 8 }, // a window of dots, 20 ms apart
        { b: 32, x: 2, y: 1, c: 1, d: 1 }, // the chain head's colour note
        { b: 36, x: 0, y: 1, c: 0, d: 2 }, { b: 36, x: 3, y: 1, c: 1, d: 3 },
      ],
      bombNotes: [{ b: 30, x: 1, y: 1 }, { b: 30, x: 2, y: 1 }],
      burstSliders: [{ c: 1, b: 32, x: 2, y: 1, d: 1, tb: 32.5, tx: 2, ty: 0, sc: 4, s: 1 }],
      sliders: [{ c: 1, b: 24, x: 3, y: 2, d: 7, mu: 1, tb: 25, tx: 3, ty: 0, tc: 1, tmu: 1, m: 0 }],
      obstacles: [],
    });
    const l = literalNotes(d, (b) => b / 2, 100, 0, 0.5);
    expect(l.sourceNotes).toBe(12);
    expect([l.leadIn, l.outside, d.bombs, d.chainLinks]).toEqual([2, 0, 2, 3]);
    expect(l.headsOnNotes).toBe(1);
    expect([l.arcEnds, l.looseArcEnds]).toEqual([2, 1]);
    expect(l.notes.map((n) => [n.t, n.hand, n.col, n.row, n.dir])).toEqual([
      [10, 'L', -1, 2, 'D'], [10, 'L', -1, 0, 'D'],
      [12, 'R', 2, 2, 'DR'], [12.03, 'R', 1, 1, 'DR'], [12.06, 'R', 1, 0, 'DR'],
      [14, 'L', -2, 2, 'any'], [14.02, 'L', -1, 2, 'any'],
      [16, 'R', 1, 1, 'D'],
      [18, 'L', -2, 1, 'L'], [18, 'R', 2, 1, 'R'],
    ]);
    expect(l.notes.some((n) => 'arc' in n)).toBe(false);
    // Every kept note is its source colour note mapped one to one.
    for (const [i, n] of l.notes.entries()) {
      const src = l.source[i];
      expect(n.hand).toBe(src.color ? 'R' : 'L');
      expect(n.col).toBe([-2, -1, 1, 2][src.x]);
      expect(n.row).toBe(src.y);
      expect(n.dir).toBe(['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR', 'any'][src.dir]);
    }
  });
  it('복싱: 같은 손 70 ms 묶음은 첫 노트만, 스택은 휘두르는 순서대로', () => {
    const { notes } = timeNotes({ format: 3, bombs: 0, walls: [], bpmEvents: [], offGrid: 0, notes: [
      { beat: 20, x: 1, y: 0, color: 0, dir: 1, from: 'note' },
      { beat: 20, x: 1, y: 2, color: 0, dir: 1, from: 'note' },
      { beat: 20.1, x: 2, y: 0, color: 1, dir: 1, from: 'note' },
      { beat: 20.12, x: 1, y: 1, color: 0, dir: 1, from: 'note' },
      { beat: 20.24, x: 1, y: 1, color: 0, dir: 1, from: 'note' },
      { beat: 20.4, x: 1, y: 1, color: 0, dir: 1, from: 'note' },
    ] }, (b) => b / 2, 100);
    const { kept, dropped } = collapseClusters(notes);
    // 10.00 L top (first in a down swing), 10.00 L bottom (same swing), 10.05 R, 10.06 L, 10.12 L (chain), 10.20 L (80 ms after 10.12).
    expect(kept.map((n) => [n.t, n.hand, n.y])).toEqual([[10, 'L', 2], [10.05, 'R', 0], [10.2, 'L', 1]]);
    expect(dropped).toBe(3);
    expect(mapBoxing(kept).map((p) => [p.t, p.hand])).toEqual([[10, 'L'], [10.2, 'L']]);
  });
  it('폭탄은 버린다', () => {
    const d = parseDifficulty({ version: '3.0.0', colorNotes: [], bombNotes: [{ b: 1, x: 0, y: 0 }], obstacles: [] });
    expect(d.notes).toEqual([]);
    expect(d.bombs).toBe(1);
  });
  it('벽: 숙이기·스텝·위빙·무시', () => {
    const wall = (x: number, w: number, y: number, h: number, duration = 1) => ({ beat: 20, duration, x, y, w, h });
    expect(classifyWall(wall(0, 4, 2, 3))).toBe('squat');
    expect(classifyWall(wall(1, 1, 0, 5))).toBe('step');
    expect(classifyWall(wall(2, 2, 0, 5))).toBe('step');
    expect(classifyWall(wall(1, 1, 1, 4))).toBe('weave');
    expect(classifyWall(wall(0, 1, 0, 5))).toBe('outer');
    expect(classifyWall(wall(3, 1, 0, 5))).toBe('outer');
    expect(classifyWall(wall(1, 1, 0, 5, 0.2))).toBe('short');
    expect(classifyWall(wall(1, 2, 0, 2))).toBe('low');
    expect(classifyWall(wall(1, 2, 0, 5))).toBe('blocked');
    const { bodies, counts } = mapWalls([wall(0, 4, 2, 3, 20), wall(1, 1, 0, 5), wall(2, 1, 0, 5), wall(1, 1, 1, 4), wall(2, 1, 1, 4), wall(0, 1, 0, 5)],
      (b) => b / 2, 0, 0.5, 100);
    expect(bodies).toEqual([
      { t: 10, b: 20, k: 'squat', len: 4 },
      { t: 10, b: 20, k: 'step', side: 'R' },
      { t: 10, b: 20, k: 'step', side: 'L' },
      { t: 10, b: 20, k: 'weave', dir: 'LR' },
      { t: 10, b: 20, k: 'weave', dir: 'RL' },
    ]);
    expect(counts).toEqual({ squat: 1, step: 2, weave: 2, outer: 1 });
  });
  it('왼쪽 레인과 왼쪽 베기는 플레이어의 왼쪽이다 (거울상 아님)', () => {
    const note = literalSlash(timed(10, 0, 0, 1, 2), 0, 0.5);
    expect([note.col, note.dir]).toEqual([-2, 'L']);
    expect(slashPoint(note, 1.6, 1).x).toBeLessThan(0);
    expect(cutAxes[note.dir][0]).toBeLessThan(0);
    const r: SlashNote = literalSlash(timed(10, 1, 3, 1, 3), 0, 0.5);
    expect(slashPoint(r, 1.6, 1).x).toBeGreaterThan(0);
    expect(cutAxes[r.dir][0]).toBeGreaterThan(0);
  });
});

describe('밀도로 난이도 고르기', () => {
  it('소드: 평균 밀도 경계, 한 구간에 여럿이면 더 어려운 원본, 맞는 원본이 없는 난이도는 없음', () => {
    expect([1.354, 1.355, 2.445, 2.446].map((v) => levelByAverage('sword', v))).toEqual(['easy', 'normal', 'normal', 'hard']);
    // Normal (1.4) and Hard (2.05) both land on normal (momentary below the normal/hard edge): the harder Hard wins.
    const { picks, judged } = assignLevels('sword', [{ name: 'Easy', standard: true, average: 0.8, momentary: 1.2 },
      { name: 'Normal', standard: true, average: 1.4, momentary: 2.6 }, { name: 'Hard', standard: true, average: 2.05, momentary: 3.4 }]);
    expect(Object.fromEntries(Object.entries(picks).map(([d, x]) => [d, x!.name]))).toEqual({ easy: 'Easy', normal: 'Hard' });
    expect(judged.find((x) => x.name === 'Normal')!.used).toBeUndefined();
  });
  it('소드: 어려움에는 상한이 없다 (예전 5타/초 상한 위 원본도 그대로 어려움)', () => {
    expect(densityBands.sword.hard.hi).toBe(Infinity);
    expect(judgeLevel('sword', 9.5, 19)).toBe('hard');
    const { picks } = assignLevels('sword', [{ name: 'Expert', standard: true, average: 6.1, momentary: 12 }, { name: 'Expert+', standard: true, average: 8, momentary: 15 }]);
    expect([picks.easy, picks.normal, picks.hard?.name]).toEqual([undefined, undefined, 'Expert+']);
  });
  // Boxing: rates here are those of each source's chart arranged with the level's own rules.
  it('복싱: 그 난이도로 편곡한 채보가 그 난이도로 판정되면 후보, 후보 중 더 어려운 것', () => {
    const { pick, judged } = pickArranged('boxing', 'normal', [{ name: 'Hard', standard: true, average: 1.5, momentary: 2.4 },
      { name: 'Expert', standard: true, average: 1.95, momentary: 3.2 }, { name: 'Burst', standard: true, average: 2.0, momentary: 4.0 },
      { name: 'Lawless', standard: false, average: 2.2, momentary: 3.0 }]);
    // Burst's arrangement has a hard burst (momentary above 3.905), so it is judged hard and is no candidate for normal.
    expect(judged.map((x) => x.level)).toEqual(['normal', 'normal', 'hard', 'normal']);
    expect(pick?.name).toBe('Expert');
    expect(pickArranged('boxing', 'easy', [{ name: 'Expert', standard: true, average: 1.1, momentary: 2.4 }]).pick).toBeUndefined();
  });
  it('복싱: 구간 위 채보는 쉬움·보통 목표 ±10 %, 어려움 0.9·상한–상한으로 줄인다', () => {
    expect(thinWindow('boxing', 'easy')[0]).toBeCloseTo(1.08 * (1 - thinTolerance), 9);
    expect(thinWindow('boxing', 'easy')[1]).toBeCloseTo(1.08 * (1 + thinTolerance), 9);
    expect(thinWindow('boxing', 'hard')).toEqual([hardThinFloor * hardCeiling.boxing, hardCeiling.boxing]);
  });
  it('솎을 때 가는 박부터, 정박은 마지막, 시간은 그대로', () => {
    const beats = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5];
    const items = beats.map((beat) => ({ beat, t: beat / 2 }));
    expect(thinToCount(items, 9).map((i) => i.beat)).toEqual([0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5]);
    expect(thinToCount(items, 5).map((i) => i.beat)).toEqual([0, 1, 2, 3, 4]);
    expect(thinToCount(items, 2).map((i) => i.beat)).toEqual([0, 4]);
    expect(thinToCount(items, 5).every((i) => i.t === i.beat / 2)).toBe(true);
  });
});

describe('zip과 맵 주소', () => {
  it('Info.dat가 가리키는 이름으로만 읽고, zip이 아니거나 큰 항목은 거절한다', async () => {
    const bytes = zipSync({ 'Info.dat': json(v2Info([{ name: 'Easy', file: 'EasyStandard.dat' }])), 'song.egg': ogg,
      'EasyStandard.dat': json({ _version: '2.0.0', _notes: [], _obstacles: [], _events: [] }), '../../evil.dat': strToU8('x') });
    const archive = openMapArchive(bytes);
    expect(archive.names).toContain('../../evil.dat');
    const files = readMapFiles(archive);
    expect(files.difficulties.map((d) => d.meta.filename)).toEqual(['EasyStandard.dat']);
    expect(files.audio).toEqual(ogg);
    expect(() => openMapArchive(strToU8('not a zip'))).toThrow(MapError);
    const big = zipSync({ 'Info.dat': new Uint8Array(maxEntryBytes + 1) }, { level: 1 });
    expect(() => openMapArchive(big).read('Info.dat')).toThrow(MapError);
  });
  it('맵 번호 형식', () => {
    for (const v of ['1a0b6', '!bsr 1A0B6', 'https://beatsaver.com/maps/1a0b6', 'beatsaver.com/maps/1a0b6', 'beatsaver://1a0b6'])
      expect(parseMapKey(v)).toBe('1a0b6');
    expect(parseMapKey('https://example.com/maps/1a0b6')).toBeUndefined();
    expect(parseMapKey('zz')).toBeUndefined();
    expect(keyFromFileName('1a0b6 (Song - Mapper).zip')).toBe('1a0b6');
  });
  it('쓸 수 있는 난이도가 없으면 난이도마다 이유를 적어 거절한다', async () => {
    const noStandard = zipSync({ 'Info.dat': json({ ...v2Info([]), _difficultyBeatmapSets: [{ _beatmapCharacteristicName: 'OneSaber',
      _difficultyBeatmaps: [{ _difficulty: 'Easy', _beatmapFilename: 'E.dat' }] }] }), 'song.egg': ogg, 'E.dat': json({ _notes: [] }) });
    const opened = await openMap(noStandard, { key: 'abc' });
    expect(() => convertMap({ files: opened.files, identity: opened.identity, analysis: {} as Analysis, settings: importSettings(opened),
      auto: { boxing: { normal: { duration: 100 } }, sword: {} } as never })).toThrow('가져올 수 있는 난이도가 없어요. OneSaber Easy: 노트 없음');
  });
});

// A two-minute synthetic song (same shape as the sword generator's property fixture).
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
// Alternating hands, down and up per hand, left hand on lanes 0–1 and right hand on lanes 2–3.
function stream(step: number, from: number, to: number) {
  const notes = [];
  for (let beat = from, i = 0; beat < to; beat += step, i++) {
    const color = i % 2, swing = Math.floor(i / 2) % 2;
    notes.push({ _time: beat, _lineIndex: color ? 2 + (i % 4 === 1 ? 1 : 0) : i % 4 === 0 ? 0 : 1, _lineLayer: swing ? 2 : 0,
      _type: color, _cutDirection: swing ? 0 : 1 });
  }
  return notes;
}

/** The colour notes a stream gives at or after the lead-in, as our sword notes (hand, lane, row, direction). */
const literalStream = (notes: ReturnType<typeof stream>) => notes.map((n) => ({ t: n._time / 2, hand: n._type ? 'R' : 'L',
  col: [-2, -1, 1, 2][n._lineIndex], row: n._lineLayer, dir: ['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR', 'any'][n._cutDirection] }))
  .filter((n) => n.t >= 5);
const slashesOf = (c: { notes: readonly { k: string }[] }) => c.notes.filter((n): n is SlashNote => n.k === 'slash')
  .map((n) => ({ t: n.t, hand: n.hand, col: n.col, row: n.row, dir: n.dir }));
const sortNotes = <T extends { t: number; hand: string; row: number; col: number }>(list: T[]) =>
  list.slice().sort((x, y) => x.t - y.t || x.hand.localeCompare(y.hand) || x.row - y.row || x.col - y.col);
let generated: { a: Analysis; auto: Parameters<typeof convertMap>[0]['auto'] } | undefined;

describe('맵 하나를 우리 곡으로', () => {
  it('세 난이도를 밀도로 고르고, 소드는 원본 노트를 그대로, 복싱은 우리 채보 규칙을 지킨다', async () => {
    const zip = zipSync({
      'Info.dat': json(v2Info([{ name: 'Easy', file: 'Easy.dat' }, { name: 'Normal', file: 'Normal.dat' },
        { name: 'Expert', file: 'Expert.dat' }, { name: 'ExpertPlus', file: 'ExpertPlus.dat', requirements: ['Noodle Extensions'] }])),
      'song.egg': ogg,
      'Easy.dat': json({ _version: '2.0.0', _notes: stream(2, 2, 226), _obstacles: [
        { _time: 60, _lineIndex: 0, _type: 1, _duration: 4, _width: 4 }, { _time: 90, _lineIndex: 1, _type: 0, _duration: 2, _width: 1 },
      ], _events: [] }),
      'Normal.dat': json({ version: '3.0.0', colorNotes: stream(1, 2, 226).map((n) => ({ b: n._time, x: n._lineIndex, y: n._lineLayer,
        c: n._type, d: n._cutDirection, a: 0 })), bombNotes: [{ b: 30, x: 0, y: 0 }], obstacles: [] }),
      'Expert.dat': json({ _version: '2.0.0', _notes: stream(0.5, 2, 226), _obstacles: [], _events: [] }),
      'ExpertPlus.dat': json({ _version: '2.0.0', _notes: stream(0.25, 2, 226), _obstacles: [], _events: [] }),
    });
    const map = await openMap(zip, { key: '1a2b3' });
    expect(map.song).toMatchObject({ id: 'bs-1a2b3', title: '합성 곡 연습', artist: '테스트 작곡가', mapper: '테스트 맵퍼', bpm: 120, offset: 0 });
    const s = importSettings(map);
    const a = fixture(), boxing = generate(a, s);
    const sword = generateSwordSet(a, s, boxing);
    generated = { a, auto: { boxing, sword } };
    const c = convertMap({ files: map.files, identity: map.identity, analysis: a, settings: s, auto: { boxing, sword }, order: 'density' });
    // The Noodle-only Expert+ is no longer skipped: it is approximated (nothing to snap here) and, being harder, wins hard.
    expect(c.skipped).toEqual([]);
    const pick = Object.fromEntries(c.reports.map((r) => [r.mode + '/' + r.level, [r.from, r.treatment]]));
    expect(pick).toEqual({
      // Sword: Easy 0.90/1.0, Normal 1.80/2.0, Expert 3.60/4.0 and Expert+ 7.20/8.0 notes per second (average/momentary):
      // Expert and Expert+ both land on hard and the harder Expert+ wins. Boxing judges the mapped punches the same way.
      'sword/easy': ['Easy', 'as-is'], 'sword/normal': ['Normal', 'as-is'], 'sword/hard': ['Expert+', 'approx'],
      // Boxing arranges every source with each level's rules: Normal's easy arrangement and Expert+'s thinned normal and
      // hard arrangements are the hardest that land on their level.
      'boxing/easy': ['Normal', 'as-is'], 'boxing/normal': ['Expert+', 'approx'], 'boxing/hard': ['Expert+', 'approx'],
    });
    const expert = c.judged.sword.find((x) => x.name === 'Expert')!;
    expect([expert.level, expert.used]).toEqual(['hard', undefined]);
    // Boxing hard: Expert+'s legal chart (5.84 hits per second) is above the ceiling, so it is thinned (rule 2).
    for (const r of c.reports) expect(r.rule).toBe(r.mode === 'boxing' && r.level === 'hard' ? 2 : 1);
    expect(c.reports.find((r) => r.mode === 'boxing' && r.level === 'hard')).toMatchObject({ thinned: true });
    const sourceTimes = new Set(stream(0.25, 2, 226).map((n) => n._time / 2));
    const steps = { easy: 2, normal: 1, hard: 0.25 } as const;
    for (const d of levels) {
      const sw = c.sword[d]!, bx = c.boxing[d]!;
      expect(readChart(sw)).toBeTruthy();
      expect(readChart(bx)).toBeTruthy();
      expect(sw.notes[0].t).toBeGreaterThanOrEqual(5);
      expect(bx.notes[0].t).toBeGreaterThanOrEqual(5);
      expect(() => checkGeneratedRules(bx)).not.toThrow();
      for (const n of bx.notes) if (n.k === 'punch') expect(sourceTimes.has(n.t)).toBe(true);
      // Sword: every source note from 5 s on, exactly as placed, and nothing else.
      expect(sortNotes(slashesOf(sw))).toEqual(sortNotes(literalStream(stream(steps[d], 2, 226))));
      const bodies = sw.notes.filter((n): n is SwordBody => n.k !== 'slash');
      expect(sw.notes.filter((n): n is SlashNote => n.k === 'slash').every((n) => bodyAllows(n, bodies))).toBe(true);
    }
    for (const r of c.reports.filter((r) => r.mode === 'sword')) {
      // Lead-in: the map starts at one second; those notes are the only ones missing.
      expect(r.drops['lead-in']).toBeGreaterThan(0);
      expect(r.finalHits + r.sword!.leadIn).toBe(r.sourceNotes);
      expect(r.displaced).toBe(0);
    }
    expect(c.source.levels.sword).toEqual({ easy: { from: 'Easy', kept: Number((108 / 112).toFixed(4)), kind: 'as-is' },
      normal: { from: 'Normal', kept: Number((216 / 224).toFixed(4)), kind: 'as-is' },
      hard: { from: 'Expert+', kept: Number((864 / 896).toFixed(4)), kind: 'approx', approx: { dropped: 0, snapped: 0 } } });
    // Boxing body moves: the generator's per-level minimum, or a shortfall only where 10 % of the hits would go.
    const boxingReports = c.reports.filter((r) => r.mode === 'boxing');
    expect(boxingReports.every((r) => r.bodies >= r.bodyQuota)).toBe(true);
    for (const r of boxingReports) {
      expect(r.displaced).toBeLessThanOrEqual(maxDisplacedShare * (r.finalHits + r.displaced) + 1e-9);
      if (r.bodies < r.bodyQuota) expect(r.displaced).toBeGreaterThan(0);
    }
    expect(readSongSource(c.source)).toEqual(c.source);
    expect(c.source).toMatchObject({ kind: 'beatsaver', id: '1a2b3', url: 'https://beatsaver.com/maps/1a2b3', mapper: '테스트 맵퍼' });
    expect(ruleDefaults.sword.hard.gap).toBe(0.125);
  });
  it('소드: 노트와 겹치는 벽은 버리고 노트는 남기며, 폭탄·체인 링크·5초 전 노트만 빠진다', async () => {
    // One sparse difficulty (0.2 notes per second → easy only; normal and hard are missing).
    const colorNotes = [{ b: 4, x: 1, y: 1, c: 0, d: 1 }];
    for (let b = 20, i = 0; b <= 200; b += 8, i++) colorNotes.push({ b, x: i % 2 ? 3 : 0, y: 1, c: (i % 2) as 0 | 1, d: i % 4 < 2 ? 1 : 0 });
    colorNotes.push({ b: 40.5, x: 1, y: 2, c: 0, d: 1 }); // a top-row cut inside the first crouch wall
    const zip = zipSync({
      'Info.dat': json(v2Info([{ name: 'Easy', file: 'Easy.dat' }])),
      'song.egg': ogg,
      'Easy.dat': json({ version: '3.0.0', colorNotes, bombNotes: [{ b: 30, x: 1, y: 0 }, { b: 31, x: 2, y: 0 }],
        burstSliders: [{ c: 1, b: 66, x: 2, y: 2, d: 0, tb: 66.5, tx: 2, ty: 0, sc: 3, s: 1 }],
        obstacles: [{ b: 40, d: 2, x: 0, y: 2, w: 4, h: 3 }, { b: 101, d: 2, x: 0, y: 2, w: 4, h: 3 }] }),
    });
    const map = await openMap(zip, { key: '4c5d6' });
    const s = importSettings(map);
    const a = generated?.a ?? fixture();
    const auto = generated?.auto ?? (() => { const boxing = generate(a, s); return { boxing, sword: generateSwordSet(a, s, boxing) }; })();
    const c = convertMap({ files: map.files, identity: map.identity, analysis: a, settings: s, auto, order: 'density' });
    const r = c.reports.find((x) => x.mode === 'sword' && x.level === 'easy')!;
    expect([r.from, r.treatment]).toEqual(['Easy', 'as-is']);
    expect(c.reports.filter((x) => x.mode === 'sword' && x.level !== 'easy').map((x) => x.treatment)).toEqual(['missing', 'missing']);
    expect(c.source.levels.sword.normal).toBeUndefined();
    expect([c.sword.normal, c.sword.hard]).toEqual([undefined, undefined]);
    const chart = c.sword.easy!;
    const expected = [...colorNotes.filter((n) => n.b / 2 >= 5), { b: 66, x: 2, y: 2, c: 1, d: 0 }].map((n) => ({ t: n.b / 2, hand: n.c ? 'R' : 'L',
      col: [-2, -1, 1, 2][n.x], row: n.y, dir: ['U', 'D', 'L', 'R', 'UL', 'UR', 'DL', 'DR', 'any'][n.d] }));
    expect(sortNotes(slashesOf(chart))).toEqual(sortNotes(expected));
    // 25 colour notes plus one chain head; only the note at 2 s is missing (bombs and the chain's 2 links are not notes).
    expect([r.sourceNotes, r.finalHits, r.sword!.leadIn, map.files.difficulties[0].data!.bombs, map.files.difficulties[0].data!.chainLinks]).toEqual([26, 25, 1, 2, 2]);
    expect(r.sword!.bodies).toMatchObject({ walls: 2, wallsOnNotes: 1, wallsKept: 1 });
    expect(chart.notes.some((n) => n.k === 'slash' && n.t === 20.25 && n.row === 2)).toBe(true);
    expect(chart.notes.filter((n) => n.k === 'squat' && n.t >= 20 && n.t <= 21)).toEqual([]);
    expect(chart.notes.filter((n) => n.k === 'squat' && n.t === 50.5)).toHaveLength(1);
    // Added moves never touch a note; a shortfall against the per-minute minimum is allowed.
    const bodies = chart.notes.filter((n): n is SwordBody => n.k !== 'slash');
    expect(chart.notes.filter((n): n is SlashNote => n.k === 'slash').every((n) => bodyAllows(n, bodies))).toBe(true);
    expect(r.displaced).toBe(0);
    expect(r.bodies).toBe(bodies.length);
    expect(readChart(chart)).toBeTruthy();
  });
});

it('v4 해시에 오디오 정보와 각 난이도의 공유 조명을 순서대로 포함한다', async () => {
  const info = json({ version: '4.0.0', song: { title: 'Test' },
    audio: { bpm: 120, songFilename: 'song.ogg', audioDataFilename: 'Audio.dat' },
    difficultyBeatmaps: ['Hard', 'Expert'].map((difficulty) => ({
      characteristic: 'Standard', difficulty, beatmapDataFilename: difficulty + '.dat', lightshowDataFilename: 'Light.dat',
    })) });
  const audio = json({ version: '4.0.0' }), h = json({ version: '4.0.0', colorNotes: [] }), x = json({ version: '4.0.1' });
  const light = json({ version: '4.0.0', basicEvents: [] });
  const map = await openMap(zipSync({ 'Info.dat': info, 'song.ogg': ogg, 'Audio.dat': audio, 'Hard.dat': h,
    'Expert.dat': x, 'Light.dat': light }), { key: 'abba' });
  const digest = await crypto.subtle.digest('SHA-1', new Uint8Array([...info, ...audio, ...h, ...light, ...x, ...light]));
  expect(map.identity.hash).toEqual(Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join(''));
});
