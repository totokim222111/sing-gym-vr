import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { LEAD_IN_SECONDS, readChart } from '../../game/chart';
import type { SlashNote } from '../../game/types';
import { importedSong, readSongSource } from '../../songs/format';
import { checkGeneratedRules } from '../../../tools/songs/checkRules';
import { beatGrid, type Analysis } from '../analysis';
import { generate } from '../generate';
import { levels } from '../settings';
import { generateSwordSet } from '../swordChart';
import { swordMotionStats, swordRuleViolations } from '../beatsaver/validate';
import { MapError } from '../beatsaver/zip';
import {
  archiveKind, convertOsu, findAudio, inHardRange, openOsz, osuHardCeiling, osuHits, osuImportSettings, parseOsu, pickHard,
  swordHardMaxAverage, swordHardMaxMomentary, type OpenedOsu,
} from '.';
import { judgeLevel, momentaryEdges, momentaryRate, thinMomentary } from '../beatsaver/levels';

// ---- hand-written fixtures (no osu! chart or audio is stored in the repository) ------------------

interface Fixture {
  mode?: 0 | 1 | 3;
  version?: number;
  name: string;
  setId?: number;
  objects: string[];
  timing?: string[];
  audio?: string;
  bom?: boolean;
  crlf?: boolean;
  extra?: string[];
}
function osuText(f: Fixture) {
  const version = f.version ?? 14;
  const lines = [
    `osu file format v${version}`, '',
    '[General]', `AudioFilename: ${f.audio ?? 'audio.wav'}`, 'AudioLeadIn: 1500', 'PreviewTime: 30250', `Mode: ${f.mode ?? 0}`, 'StackLeniency: 0.7', '',
    '[Editor]', 'DistanceSpacing: 1.2', '',
    '[Metadata]', 'Title:Synthetic Tone', 'TitleUnicode:합성 음', 'Artist:Test Artist', 'ArtistUnicode:', 'Creator:TestMapper', `Version:${f.name}`,
    'Source:', 'Tags:test', 'BeatmapID:1', ...(f.setId === undefined ? [] : [`BeatmapSetID:${f.setId}`]), '',
    '[Difficulty]', 'HPDrainRate:5', `CircleSize:${f.mode === 3 ? 4 : 4}`, 'OverallDifficulty:5', 'ApproachRate:8', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[Events]', '//Background and Video events', '0,0,"bg.jpg",0,0', 'Video,0,"video.mp4"', '//Break Periods', '2,60000,64000', ...(f.extra ?? []), '',
    '[TimingPoints]', ...(f.timing ?? ['0,500,4,2,0,60,1,0']), '',
    '[Colours]', 'Combo1 : 255,0,0', '',
    '[HitObjects]', ...f.objects, '',
  ];
  return (f.bom ? '﻿' : '') + lines.join(f.crlf === false ? '\n' : '\r\n');
}
/** Circles from `from` to `to` seconds every `step` seconds, walking across the playfield; every 8th object a short slider. */
function stream(step: number, from = 1, to = 110, sliders = true) {
  const out: string[] = [];
  for (let t = from, i = 0; t < to - 1e-9; t += step, i++) {
    const x = [64, 448, 192, 320, 32, 480, 256, 160][i % 8], y = [64, 320, 192, 96, 288, 192, 32, 352][i % 8];
    const ms = Math.round(t * 1000);
    out.push(sliders && i % 8 === 7 ? `${x},${y},${ms},${i % 4 ? 2 : 6},0,L|${x + 40}:${y},1,40` : `${x},${y},${ms},${i % 4 ? 1 : 5},${i % 16 === 0 ? 4 : 0},0:0:0:0:`);
  }
  return out;
}
const spinner = (from: number, to: number) => `256,192,${from * 1000},12,0,${to * 1000},0:0:0:0:`;
function taikoStream(step: number, from = 1, to = 110) {
  const out: string[] = [];
  for (let t = from, i = 0; t < to - 1e-9; t += step, i++) out.push(`256,192,${Math.round(t * 1000)},1,${[0, 2, 0, 8, 4, 0, 6, 12][i % 8]},0:0:0:0:`);
  return out;
}
/** A short PCM WAV tone (the importer never decodes it; the studio e2e makes its own audio). */
function tone(seconds = 0.2) {
  const rate = 8000, n = Math.round(seconds * rate), data = new Uint8Array(44 + n);
  const view = new DataView(data.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => data[at + i] = c.charCodeAt(0));
  text(0, 'RIFF'); view.setUint32(4, 36 + n, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, n, true);
  for (let i = 0; i < n; i++) data[44 + i] = 128 + Math.round(60 * Math.sin((2 * Math.PI * 440 * i) / rate));
  return data;
}
/** Pack an .osz; a corrupt video entry proves the importer never inflates anything but the charts and the audio. */
function osz(files: Record<string, string>, audio = 'audio.wav') {
  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 | 9 }]> = { [audio]: tone() };
  for (const [name, text] of Object.entries(files)) entries[name] = strToU8(text);
  entries['video.mp4'] = [new Uint8Array(4096).fill(7), { level: 9 }];
  entries['storyboard.osb'] = [strToU8('[Events]\n'.repeat(200)), { level: 9 }];
  const zip = zipSync(entries);
  // Corrupt the deflated video data (inflating it would throw).
  const marker = strToU8('video.mp4');
  for (let i = 0; i < zip.length - marker.length; i++)
    if (zip[i] === 0x50 && zip[i + 1] === 0x4b && zip[i + 2] === 3 && zip[i + 3] === 4 && marker.every((b, k) => zip[i + 30 + k] === b)) {
      const start = i + 30 + marker.length + (zip[i + 28] | (zip[i + 29] << 8));
      for (let k = 0; k < 16; k++) zip[start + k] = 0xff;
      break;
    }
  return zip;
}

// A two-minute synthetic song (the BeatSaver test fixture's shape).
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
let cache: { a: Analysis; auto: Parameters<typeof convertOsu>[0]['auto'] } | undefined;
function convert(set: OpenedOsu, fillEmpty = false, order: 'density' | 'rank' = 'density') {
  const s = osuImportSettings(set);
  if (!cache) {
    const a = fixture(), boxing = generate(a, s);
    cache = { a, auto: { boxing, sword: generateSwordSet(a, s, boxing) } };
  }
  return convertOsu({ set, analysis: cache.a, settings: s, auto: cache.auto, fillEmpty, order });
}
const slashes = (c: { notes: readonly { k: string }[] }) => c.notes.filter((n): n is SlashNote => n.k === 'slash');

describe('.osu 읽기', () => {
  it('BOM·CRLF, v14 줄 모양, 상속 포인트(SV), BPM 변경, 새 콤보, 스피너', () => {
    const map = parseOsu(osuText({
      name: 'Parse', setId: 99, bom: true,
      timing: ['0,500,4,2,0,60,1,0', '10000,-50,4,2,0,60,0,1', '20000,-100,4,2,0,60,0,0', '60000,400,4,2,0,60,1,0'],
      objects: ['100,100,8000,5,4,0:0:0:0:', '100,100,12000,2,0,L|240:100,2,140,2|0|8,0:0|0:0|0:0,0:0:0:0:', '256,192,30000,12,0,33000,0:0:0:0:',
        '400,300,61200,1,0,0:0:0:0:'],
    }));
    expect(map).toMatchObject({ version: 14, bom: true, mode: 0, audioFilename: 'audio.wav', audioLeadIn: 1500, previewTime: 30250,
      title: 'Synthetic Tone', titleUnicode: '합성 음', creator: 'TestMapper', difficultyName: 'Parse', setId: 99, sliderMultiplier: 1.4 });
    expect(map.breaks).toEqual([{ start: 60000, end: 64000 }]);
    expect(map.timing.filter((t) => t.uninherited).map((t) => t.beatLength)).toEqual([500, 400]);
    expect(map.timing[1]).toMatchObject({ uninherited: false, kiai: true });
    const [circle, slider, spin, late] = map.objects;
    expect(circle).toMatchObject({ kind: 'circle', newCombo: true, hitSound: 4, headSound: 4, localBeat: 16 });
    // SV 2 (−50): one slide of 140 px = 140 / (1.4 × 100 × 2) = 0.5 beat; two slides end back at the head, edge sounds give the head sound.
    expect(slider).toMatchObject({ kind: 'slider', newCombo: false, headSound: 2, endTime: 12500, endX: 100, endY: 100 });
    expect(spin).toMatchObject({ kind: 'spinner', endTime: 33000 });
    // After the BPM change the local beat counts from the new uninherited point.
    expect(late.localBeat).toBeCloseTo(3, 9);
    expect(late.beatLength).toBe(400);
  });
  it('v12 줄 모양: 뒤 칸이 빠진 슬라이더, 6칸 타이밍 포인트, LF 줄 끝', () => {
    const map = parseOsu(osuText({ version: 12, name: 'Old', crlf: false, timing: ['1000,600,4,1,0,100'],
      objects: ['64,64,6000,1,0', '64,64,7000,2,0,B|128:64|192:128,1,140', '64,64,9000,6,0,P|100:20|160:64,1,100'] }));
    expect(map.version).toBe(12);
    expect(map.timing[0]).toMatchObject({ uninherited: true, beatLength: 600, kiai: false });
    const [, b, p] = map.objects;
    // One slide of 140 px at SV 1: 1 beat (600 ms); the tail follows the curve to its length.
    expect(b).toMatchObject({ kind: 'slider', endTime: 7600, headSound: 0 });
    expect(Math.hypot(b.endX - 64, b.endY - 64)).toBeGreaterThan(100);
    expect(p).toMatchObject({ kind: 'slider', newCombo: true });
    expect(p.endTime).toBeCloseTo(9000 + (100 / 140) * 600, 6);
  });
  it('taiko 색: kat = whistle·clap, 큰 음표 = finish (큰 kat도 강타 후보)', () => {
    const map = parseOsu(osuText({ mode: 1, name: 'Oni', objects: taikoStream(0.5, 6, 10) }));
    expect(map.mode).toBe(1);
    // Sounds 0, 2, 0, 8, 4, 0, 6, 12 → don, kat, don, kat, big don, don, big kat, big kat.
    expect(osuHits(map, 120).map((h) => h.accent)).toEqual(['straight', 'hook', 'straight', 'hook', 'upper', 'straight', 'upper', 'upper']);
  });
  it('osu! 파일이 아니거나 빨간 타이밍 포인트가 없으면 읽을 수 있는 이유를 준다', () => {
    expect(() => parseOsu('hello')).toThrow(MapError);
    expect(() => parseOsu(osuText({ name: 'x', timing: ['0,-100,4,2,0,60,0,0'], objects: [] }))).toThrow('빨간 타이밍 포인트');
  });
});

describe('.osz 열기', () => {
  it('내용으로 구분하고, .osu와 음원만 읽는다(영상·스토리보드는 열지 않음)', async () => {
    const zip = osz({ 'Test - Tone (TestMapper) [Normal].osu': osuText({ name: 'Normal', setId: 4321, objects: stream(0.5) }) });
    expect(archiveKind(zip)).toBe('osu');
    expect(archiveKind(zipSync({ 'Info.dat': strToU8('{}') }))).toBe('beatsaver');
    const set = await openOsz(zip);
    expect(set.song).toMatchObject({ id: 'osu-4321', setId: '4321', title: '합성 음', artist: 'Test Artist', mapper: 'TestMapper', bpm: 120, offset: 0, preview: 30.25 });
    expect([set.audioName, set.audioExtension, set.audio.length]).toEqual(['audio.wav', 'wav', tone().length]);
  });
  it('세트 번호가 없으면 내용 해시로 이름 짓고, 음원 파일이 하나도 없으면 거절한다', async () => {
    const set = await openOsz(osz({ 'a.osu': osuText({ name: 'Normal', objects: stream(0.5) }) }));
    expect(set.song.id).toMatch(/^osu-x[0-9a-f]{10}$/);
    expect(set.song.setId).toBe('');
    expect([set.audioMatch, set.audioEntry]).toEqual(['name', 'audio.wav']);
    const noAudio = zipSync({ 'a.osu': strToU8(osuText({ name: 'N', objects: stream(1) })), 'bg.jpg': new Uint8Array(8) });
    await expect(openOsz(noAudio)).rejects.toThrow('음원 파일이 없어요');
    await expect(openOsz(zipSync({ 'readme.txt': strToU8('x') }))).rejects.toThrow('.osu');
    await expect(openOsz(new Uint8Array([1, 2, 3]))).rejects.toThrow('.osz 파일이 아니에요');
  });
});

describe('osu! 세트를 우리 곡으로', () => {
  it('standard·taiko가 섞인 세트는 두 모드 모두 standard를 쓰고, 소드 규칙 위반 0, 5초 전 노트 없음', async () => {
    const set = await openOsz(osz({
      'e.osu': osuText({ name: 'Easy', setId: 77, objects: stream(1, 1, 110) }),
      'n.osu': osuText({ name: 'Normal', setId: 77, objects: [...stream(0.5, 1, 50), spinner(50.5, 54), ...stream(0.5, 55, 110)] }),
      'i.osu': osuText({ name: 'Insane', setId: 77, objects: stream(0.25, 1, 110) }),
      't.osu': osuText({ mode: 1, name: 'Oni', setId: 77, objects: taikoStream(0.25) }),
    }));
    const c = convert(set);
    expect(c.boxingFrom).toBe('standard');
    expect(c.judged.boxing.map((j) => j.name).sort()).toEqual(['Easy', 'Insane', 'Normal']);
    expect(c.skipped).toEqual([expect.objectContaining({ name: 'Oni', characteristic: 'osu!taiko' })]);
    for (const d of levels) {
      for (const chart of [c.sword[d], c.boxing[d]]) {
        if (!chart) continue;
        expect(readChart(chart)).toBeTruthy();
        expect(chart.notes.every((n) => n.t >= LEAD_IN_SECONDS)).toBe(true);
      }
      const sw = c.sword[d];
      if (sw) {
        // The generator's own checker: R1, R2 (no crossing), R3, reach, hand return, gaps, caps, burst breather, statistics.
        expect(swordRuleViolations(sw, osuImportSettings(set))).toEqual([]);
        const m = swordMotionStats(sw);
        expect([m.r1, m.crossed, m.overlaps]).toEqual([0, 0, 0]);
      }
      if (c.boxing[d]) expect(() => checkGeneratedRules(c.boxing[d]!)).not.toThrow();
    }
    // The sword charts come from standard difficulties only; every level is filled by one of them.
    expect(c.reports.filter((r) => r.mode === 'sword').every((r) => r.treatment === 'missing' || ['Easy', 'Normal', 'Insane'].includes(r.from!))).toBe(true);
    expect(Object.keys(c.sword).length + Object.keys(c.boxing).length).toBeGreaterThan(3);
    // Record: kind osu, set id, mapper, url, per-level origin; it round-trips through the song format.
    expect(c.source).toMatchObject({ kind: 'osu', id: '77', mapper: 'TestMapper', url: 'https://osu.ppy.sh/beatmapsets/77' });
    for (const mode of ['boxing', 'sword'] as const)
      for (const d of levels) {
        const o = c.source.levels[mode][d];
        expect(!!o).toBe(!!c[mode][d]);
        if (o) expect(o.kept).toBeGreaterThan(0);
      }
    expect(readSongSource(c.source)).toEqual(c.source);
    expect(importedSong({ source: c.source })).toBe(true);
    expect(c.meta.preview).toBe(30.25);
    // The spinner becomes a guard sequence in the boxing chart that took Normal (when the rules kept it).
    const fromNormal = levels.filter((d) => c.source.levels.boxing[d]?.from === 'Normal');
    for (const d of fromNormal) expect(c.boxing[d]!.notes.some((n) => n.k === 'guard' && n.t >= 50.5 && n.t < 54)).toBe(true);
  });
  it('taiko만 있는 세트는 복싱만 만든다(소드는 비어 회색)', async () => {
    const set = await openOsz(osz({
      'k.osu': osuText({ mode: 1, name: 'Kantan', setId: 88, objects: taikoStream(1) }),
      'o.osu': osuText({ mode: 1, name: 'Oni', setId: 88, objects: [...taikoStream(0.5, 1, 60), spinner(60.5, 63), ...taikoStream(0.5, 64, 110)] }),
    }));
    const c = convert(set);
    expect(c.boxingFrom).toBe('taiko');
    expect(c.sword).toEqual({});
    expect(c.source.levels.sword).toEqual({});
    expect(c.reports.filter((r) => r.mode === 'sword').map((r) => r.treatment)).toEqual(['missing', 'missing', 'missing']);
    expect(Object.keys(c.boxing).length).toBeGreaterThan(0);
    for (const d of levels) if (c.boxing[d]) expect(() => checkGeneratedRules(c.boxing[d]!)).not.toThrow();
    // Kat and big notes are passed as hook and power preferences; some survive the hand-pattern pass.
    const kinds = Object.values(c.boxing).flatMap((chart) => chart!.notes.filter((n) => n.k === 'punch').map((n) => n.k === 'punch' && n.dir));
    expect(kinds.some((k) => k === 'L' || k === 'R' || k === 'U')).toBe(true);
  });
  it('mania만 있는 세트는 이유와 함께 거절한다', async () => {
    const set = await openOsz(osz({ 'm.osu': osuText({ mode: 3, name: '4K Hard', setId: 5, objects: stream(0.25, 1, 100, false) }) }));
    expect(() => convert(set)).toThrow(/osu!mania\(4키\)는 가져오지 않음/);
  });
  it('어려움 상한: 상한 안 원본이 먼저, 그중 더 어려운 쪽 · 상한 안이 없을 때만 가장 덜 넘는 원본을 줄인다', async () => {
    // Unit: in-range preferred, the harder wins; none in range → the least-over one is returned for thinning.
    const r = (name: string, average: number, momentary: number) => ({ name, standard: true, average, momentary });
    const both = pickHard('boxing', [r('dense', 4.6, 7), r('lighter', 3.0, 4.4), r('light', 2.6, 4.0)]);
    expect([both.pick?.name, both.thin]).toEqual(['lighter', undefined]);
    const none = pickHard('boxing', [r('dense', 4.6, 7), r('less', 3.6, 5.2)]);
    expect([none.pick, none.thin?.name]).toEqual([undefined, 'less']);
    expect(pickHard('sword', [r('a', 4, 8.6), r('b', 5, 8.8)]).pick?.name).toBe('a');
    expect(inHardRange('boxing', { average: 4.2, momentary: 4.65 })).toBe(true);
    expect(osuHardCeiling).toMatchObject({ sword: { momentary: 8.6 }, boxing: { average: 4.2, momentary: 4.65 } });
    // Integration: with an in-range hard source the denser one is not used for boxing hard; without it, it is thinned.
    const files = {
      'h.osu': osuText({ name: 'Hard', setId: 66, objects: stream(0.25, 1, 110) }),
      'x.osu': osuText({ name: 'Extreme', setId: 66, objects: stream(0.125, 1, 110) }),
    };
    const withHard = convert(await openOsz(osz(files)));
    const hard = withHard.reports.find((x) => x.mode === 'boxing' && x.level === 'hard')!;
    expect([hard.from, hard.treatment, hard.inRange]).toEqual(['Hard', 'as-is', true]);
    const alone = convert(await openOsz(osz({ 'x.osu': files['x.osu'] })));
    const thinned = alone.reports.find((x) => x.mode === 'boxing' && x.level === 'hard')!;
    expect([thinned.from, thinned.treatment, thinned.inRange]).toEqual(['Extreme', 'thinned', true]);
    expect(thinned.momentary!).toBeLessThanOrEqual(osuHardCeiling.boxing.momentary + 1e-9);
    expect(thinned.average!).toBeLessThanOrEqual(osuHardCeiling.boxing.average + 1e-9);
    expect(alone.source.levels.boxing.hard).toMatchObject({ from: 'Extreme', kind: 'thinned' });
    expect(() => checkGeneratedRules(alone.boxing.hard!)).not.toThrow();
    // Sword: 8 cuts per second stays inside the momentary ceiling but not the average one (4.126), so it is thinned.
    const swordHard = alone.reports.find((x) => x.mode === 'sword' && x.level === 'hard')!;
    expect([swordHard.treatment, swordHard.inRange]).toEqual(['thinned', true]);
    expect(swordRuleViolations(alone.sword.hard!, osuImportSettings(await openOsz(osz({ 'x.osu': files['x.osu'] }))))).toEqual([]);
  });
  it('소드 어려움 상한은 우리 어려움 채보의 최고 평균(4.126)과 최고 순간(8.6): 안이 먼저, 없으면 가장 덜 넘는 원본을 줄인다', async () => {
    expect([swordHardMaxAverage, swordHardMaxMomentary]).toEqual([4.126, 8.6]);
    const r = (name: string, average: number, momentary: number) => ({ name, standard: true, average, momentary });
    // A denser chart under the momentary ceiling but over the average one loses to an in-range one.
    const both = pickHard('sword', [r('dense', 4.6, 6.8), r('inside', 3.9, 6.8), r('light', 3.0, 5.0)]);
    expect([both.pick?.name, both.thin]).toEqual(['inside', undefined]);
    expect(pickHard('sword', [r('over-average', 4.6, 6.8), r('over-both', 5.0, 8.8)]).thin?.name).toBe('over-average');
    // Integration: 4 cuts per second (in range) is used as is beside an 8-per-second source.
    const files = {
      'h.osu': osuText({ name: 'Hard', setId: 67, objects: stream(0.25, 1, 110) }),
      'x.osu': osuText({ name: 'Extreme', setId: 67, objects: stream(0.125, 1, 110) }),
    };
    const set = await openOsz(osz(files));
    const c = convert(set);
    const hard = c.reports.find((x) => x.mode === 'sword' && x.level === 'hard')!;
    expect([hard.from, hard.treatment, hard.inRange]).toEqual(['Hard', 'as-is', true]);
    expect(hard.average!).toBeLessThanOrEqual(swordHardMaxAverage);
    // Alone, the 8-per-second source is thinned (weakest beats first) under both ceilings; the rules still hold.
    const alone = convert(await openOsz(osz({ 'x.osu': files['x.osu'] })));
    const thinned = alone.reports.find((x) => x.mode === 'sword' && x.level === 'hard')!;
    expect([thinned.from, thinned.treatment]).toEqual(['Extreme', 'thinned']);
    expect(thinned.average!).toBeLessThanOrEqual(swordHardMaxAverage + 1e-9);
    expect(thinned.momentary!).toBeLessThanOrEqual(swordHardMaxMomentary + 1e-9);
    expect(alone.source.levels.sword.hard).toMatchObject({ from: 'Extreme', kind: 'thinned' });
    expect(swordRuleViolations(alone.sword.hard!, osuImportSettings(set))).toEqual([]);
  });
  it('순간 밀도 때문에만 위로 판정된 난이도는 가장 빽빽한 5초를 줄여 그 난이도에 넣는다 (평균이 위면 후보 아님)', async () => {
    // Unit: a trivial build (the kept items are the chart); two bursts lift the momentary rate while the average fits easy.
    type Item = { t: number; beat: number };
    const items: Item[] = [...Array.from({ length: 40 }, (_, i) => ({ t: 5 + i * 2.5, beat: i * 5 })),
      ...Array.from({ length: 16 }, (_, i) => ({ t: 30.1 + i * 0.3, beat: 50.2 + i * 0.6 })),
      ...Array.from({ length: 16 }, (_, i) => ({ t: 70.1 + i * 0.3, beat: 130.2 + i * 0.6 }))].sort((a, b) => a.t - b.t);
    const chart = (kept: readonly Item[]) => kept;
    const measure = (kept: readonly Item[]) => ({ average: kept.length / 120, momentary: momentaryRate(kept.map((x) => x.t)),
      hits: kept.map((x) => ({ t: x.t, item: x })) });
    expect(judgeLevel('boxing', measure(items).average, measure(items).momentary)).toBe('normal');
    const fit = thinMomentary('boxing', 'easy', items, chart(items), chart, measure)!;
    const after = measure(fit.result);
    expect(judgeLevel('boxing', after.average, after.momentary)).toBe('easy');
    expect(after.momentary).toBeLessThan(momentaryEdges.boxing.normal);
    // Only notes inside the bursts went; the steady notes all stay.
    expect(fit.removed).toBeGreaterThan(0);
    expect(items.filter((x) => !fit.items.includes(x)).every((x) => (x.t > 30 && x.t < 35) || (x.t > 70 && x.t < 75))).toBe(true);
    // An average above the band is not a candidate; a chart already at its level needs nothing.
    const dense = Array.from({ length: 200 }, (_, i) => ({ t: 5 + i * 0.5, beat: i }));
    expect(thinMomentary('boxing', 'easy', dense, dense, chart, measure)).toBeUndefined();
    const calm = items.filter((x) => x.beat % 5 === 0);
    expect(thinMomentary('boxing', 'easy', calm, calm, chart, measure)).toBeUndefined();
    // Integration (boxing, through every rule pass): a sparse chart with a dense passage gets its easy level, origin "thinned".
    const set = await openOsz(osz({ 'b.osu': osuText({ name: 'Burst', setId: 68,
      objects: [...stream(2, 1, 40, false), ...stream(0.25, 40, 46, false), spinner(46, 48), ...stream(0.25, 48.5, 54, false), ...stream(2, 54, 110, false)] }) }));
    const c = convert(set);
    const easy = c.reports.find((x) => x.mode === 'boxing' && x.level === 'easy')!;
    expect(easy.treatment).toBe('thinned');
    expect(easy.momentaryThinning?.removed).toBeGreaterThan(0);
    expect(judgeLevel('boxing', easy.average!, easy.momentary!)).toBe('easy');
    expect(c.source.levels.boxing.easy).toMatchObject({ from: 'Burst', kind: 'thinned' });
    expect(() => checkGeneratedRules(c.boxing.easy!)).not.toThrow();
    for (const d of levels) if (c.sword[d]) expect(swordRuleViolations(c.sword[d]!, osuImportSettings(set))).toEqual([]);
  });
  it('음원 이름이 맞지 않으면 다시 읽은 이름, 그다음 .osz 안의 유일한(여럿이면 가장 큰) 음원으로 찾고 그렇게 찾았다고 알린다', async () => {
    // AudioFilename names a file the archive does not hold under that name: the only audio entry is used.
    const one = await openOsz(osz({ 'a.osu': osuText({ name: 'N', setId: 69, audio: '風に.mp3', objects: stream(1) }) }, 'track.wav'));
    expect([one.audioMatch, one.audioEntry, one.audioExtension, one.audio.length]).toEqual(['fallback', 'track.wav', 'wav', tone().length]);
    expect(convert(one).meta.audioMatch).toBe('fallback');
    // Several audio entries: the largest.
    const zip = zipSync({ 'a.osu': strToU8(osuText({ name: 'N', setId: 70, audio: 'x.mp3', objects: stream(1) })),
      'soft-hitclap.wav': tone(0.05), 'song.ogg': tone(1), 'bg.jpg': new Uint8Array(4) });
    expect(await openOsz(zip)).toMatchObject({ audioMatch: 'fallback', audioEntry: 'song.ogg', audioExtension: 'ogg' });
    // A Shift-JIS name stored without the zip's UTF-8 flag reads as Latin-1; its raw bytes are read again and match.
    const sjis = String.fromCharCode(0x95, 0x97, 0x82, 0xc9) + '.mp3';
    const archive = { names: [sjis, 'other.ogg'], size: (n: string) => (n === 'other.ogg' ? 99 : 10) };
    expect(findAudio(archive, '風に.mp3')).toEqual({ entry: sjis, match: 'decoded' });
    expect(findAudio(archive, 'AUDIO.MP3')).toEqual({ entry: 'other.ogg', match: 'fallback' });
    expect(findAudio({ names: ['Audio.MP3'], size: () => 1 }, 'audio.mp3')).toEqual({ entry: 'Audio.MP3', match: 'name' });
    expect(findAudio({ names: ['bg.jpg'], size: () => 1 }, 'audio.mp3')).toBeUndefined();
  });
  it('빈 난이도 채우기: 더 어려운 원본을 줄이는 쪽이 먼저, 없으면 자동 채보', async () => {
    const files = { 'x.osu': osuText({ name: 'Extreme', setId: 55, objects: stream(0.25, 1, 110) }) };
    const set = await openOsz(osz(files));
    const plain = convert(set);
    const filled = convert(set, true);
    for (const mode of ['sword', 'boxing'] as const)
      for (const d of levels) {
        const before = plain.reports.find((r) => r.mode === mode && r.level === d)!;
        const after = filled.reports.find((r) => r.mode === mode && r.level === d)!;
        if (before.treatment !== 'missing') expect(after.treatment).toBe(before.treatment);
        else {
          expect(['thinned', 'auto']).toContain(after.treatment);
          expect(filled[mode][d]).toBeTruthy();
        }
      }
    // A sparser level gets the harder source thinned (not our auto chart) when thinning lands it there.
    expect(filled.reports.some((r) => r.treatment === 'thinned' && plain.reports.find((p) => p.mode === r.mode && p.level === r.level)!.treatment === 'missing')).toBe(true);
    for (const d of levels) if (filled.sword[d] && filled.source.levels.sword[d]?.kind === 'thinned')
      expect(swordRuleViolations(filled.sword[d]!, osuImportSettings(set))).toEqual([]);
  });
  it('소드 노트는 시각을 옮기지 않고 osu! 머리 시각에만 놓인다', async () => {
    const set = await openOsz(osz({ 'n.osu': osuText({ name: 'Normal', setId: 44, objects: stream(0.5, 1, 110) }) }));
    const c = convert(set);
    const heads = new Set(stream(0.5, 1, 110).map((l) => Number(l.split(',')[2]) / 1000));
    for (const d of levels) if (c.sword[d]) expect(slashes(c.sword[d]!).every((n) => heads.has(n.t))).toBe(true);
  });
});

describe('osu! 원본 순서 배정', () => {
  it('분당 300타를 넘는 원본을 먼저 빼고 다음 난이도부터 배정한다', async () => {
    const set = await openOsz(osz(Object.fromEntries([.12, .25, .4].map((step, i) => [
      'diff' + i + '.osu', osuText({ name: 'Level ' + i, setId: 52, objects: stream(step, 1, 110) }),
    ]))));
    const c = convert(set, false, 'rank');
    for (const mode of ['sword','boxing'] as const) {
      expect(c.source.levels[mode].hard?.from).toBe('Level 1');
      expect(c.source.levels[mode].normal?.from).toBe('Level 2');
      expect(c.source.levels[mode].easy).toBeUndefined();
    }
  });
  it('원본의 편집 전 리듬 밀도로 순위를 정하고 운동 강도와 별개로 세 단계를 남긴다', async () => {
    const set = await openOsz(osz(Object.fromEntries([.30, .22, .25, .20].map((step, i) => [
      'diff' + i + '.osu', osuText({ name: 'Custom ' + i, setId: 42, objects: stream(step, 1, 110) }),
    ]))));
    const c = convert(set, false, 'rank');
    for (const mode of ['sword', 'boxing'] as const) {
      expect(c.source.levels[mode].hard?.from).toBe('Custom 3');
      expect(c.source.levels[mode].normal?.from).toBe('Custom 1');
      expect(c.source.levels[mode].easy?.from).toBe('Custom 2');
      expect(c.judged[mode].filter((j) => j.used)).toHaveLength(3);
      expect(c.reports.find((r) => r.mode === mode && r.level === 'hard')!.inRange).toBe(true);
    }
  });
  it('느린 원본 하나만 있어도 가장 높은 슬롯에 배정한다', async () => {
    const set = await openOsz(osz({ 'one.osu': osuText({ name: 'Calm', setId: 46, objects: stream(.95, 1, 110) }) }));
    const c = convert(set, false, 'rank');
    expect(Object.keys(c.sword)).toEqual(['hard']);
    expect(Object.keys(c.boxing)).toEqual(['hard']);
    expect(c.source.levels.sword.hard?.from).toBe('Calm');
  });
});
