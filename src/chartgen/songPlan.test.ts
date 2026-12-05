import { describe, expect, it } from 'vitest';
import { generate, planSong, realizePlan, regenerateRange, alternativesFor, levels } from './generate';
import { type Analysis } from './analysis';
import { inSquatPunchWindow, isSquatPunch, bodyEnd, createBodyPose } from '../game/bodyJudge';
import { readChart, readSongChart, LEAD_IN_SECONDS } from '../game/chart';
import { GameEngine } from '../game/engine';
import { GameEvents } from '../game/events';
import { DIRECTIONS, strikeFaceAxis } from '../game/judge';
import { checkGeneratedRules } from '../../tools/songs/checkRules';
import { measure } from '../../tools/songs/chart8-metrics';
import { idleLimits, minBodyRate, minLadderRatio, ruleDefaults, savedRuleSettings, type Settings } from './settings';
// @ts-expect-error The NAS consumes the bundled JavaScript validator.
import { readChart as readNasChart } from '../../server/song-format.mjs';
import type { Note, Chart } from '../game/types';

const s: Settings = { id: 'studio', title: 'Fixture', audio: 'music.mp3', bpm: 120, offset: 0 };
const pulse = (start: number, end: number, gap: number) =>
  Array.from({ length: Math.ceil((end - start) / gap) }, (_, i) => ({
    t: start + i * gap,
    strength: 0.75,
    voice: 'mid' as const,
  }));
function fixture(duration = 125): Analysis {
  const zeros = () => Array<number>(Math.ceil(duration * 10)).fill(0);
  return {
    duration,
    bpm: 120,
    offset: 0,
    hopSeconds: 0.1,
    energy: zeros(),
    waveform: [],
    rawTrackerBPM: 120,
    trackedBeats: [],
    beats: [],
    sections: [],
    onsetBands: { low: zeros(), mid: zeros(), high: zeros() },
    stems: {
      levels: { drums: zeros(), bass: zeros(), vocals: zeros(), other: zeros() },
      events: { drums: [], bass: [], vocals: [], other: [] },
      holds: [],
      bars: [],
    },
  };
}
function layered() {
  const a = fixture();
  const f = a.stems!;
  f.events.vocals = pulse(0, 125, 0.3).filter((e) => e.t < 18 || e.t >= 20.5);
  f.events.drums = pulse(0.07, 125, 0.23);
  f.events.bass = pulse(0.05, 125, 2);
  f.events.other = pulse(0.2, 125, 0.93);
  for (const k of ['vocals', 'drums', 'bass', 'other'] as const) f.levels[k].fill(k === 'vocals' ? 0.8 : 0.08);
  return a;
}

it('keeps all instrument labels for alternatives with the same notes', () => {
  const a = fixture(32);
  const { events, levels } = a.stems!;
  events.vocals = pulse(0.13, 32, 0.52);
  events.other = events.bass = events.vocals;
  levels.vocals.fill(0.7);
  levels.other.fill(0.7);
  levels.bass.fill(0.7);
  const range = [12, 20] as const;
  const current = generate(a, s);
  const group = alternativesFor(a, range, 'normal', s, current.normal).find((a) => a.lead === 'vocals');
  expect(group?.equivalent.map(({ lead }) => lead)).toEqual(['vocals', 'other', 'bass']);
  const applied = regenerateRange(current, a, range, group!.directive, s, ['normal']);
  expect(applied.normal.notes).toEqual(group!.chart.notes);
});

function verify(chart: ReturnType<typeof realizePlan>) {
  expect(readChart(chart)).toEqual(chart);
  expect(readSongChart(chart)).toEqual(chart);
  expect(readNasChart(chart)).toEqual(chart);
  checkGeneratedRules(chart);
}
function perfect(chart: Chart) {
  const engine = new GameEngine(
    chart,
    { height: 170, reach: 0.68, offsetMs: 0, weight: 65, maxSpeed: 4.5 },
    new GameEvents(),
  );
  const pose = { ...createBodyPose(), hy: engine.eye - 0.42 };
  let scored = 0;
  engine.advanceBodies(0, 0, pose);
  for (const [i, n] of chart.notes.entries()) {
    engine.advanceBodies(n.t, n.t, pose);
    if (n.k !== 'punch') continue;
    const axis = strikeFaceAxis(
      undefined,
      n.dir,
      -engine.x(i),
      engine.punchEyeAt(i) - engine.y(i),
      -engine.z(i),
      { x: 0, y: 0, z: 0 },
      -engine.beatAt(i),
    );
    const r = engine.radiusAt(i),
      v = DIRECTIONS[n.dir];
    expect(
      engine.strike(
        i,
        n.hand,
        r,
        v[0] * 15,
        v[1] * 15,
        v[2] * 15,
        n.t,
        engine.z(i),
        axis.x * r,
        axis.y * r,
        axis.z * r,
      ),
    ).toBe(100);
    scored++;
  }
  engine.advanceBodies(chart.duration + 1, chart.duration + 1, pose);
  expect(scored).toBeGreaterThan(5);
  expect([...engine.states]).toEqual(chart.notes.map(() => 1));
}

describe('instrument arrangement', () => {
  it('raises punch and body counts through the rule ladder on active music with no long holds', () => {
    const a = fixture(90);
    a.stems!.events.drums = pulse(5.01, 90, 0.33);
    a.stems!.levels.drums.fill(0.4);
    const charts = generate(a, { ...s, ...ruleDefaults });
    const metrics = levels.map((d) => measure(charts[d], a));
    for (const [i, d] of levels.entries()) {
      const m = metrics[i];
      expect(m.mpm).toBeGreaterThanOrEqual(minBodyRate[d]);
      expect(m.idle[1]).toBeLessThanOrEqual(idleLimits[d].target + 1e-6);
      expect(m.idle[2]).toBeLessThanOrEqual(idleLimits[d].max + 1e-6);
      expect(charts[d].notes[0].t).toBeGreaterThanOrEqual(LEAD_IN_SECONDS);
      if (!i) continue;
      expect(m.punches).toBeGreaterThanOrEqual(metrics[i - 1].punches * minLadderRatio);
      expect(m.mpm).toBeGreaterThanOrEqual(metrics[i - 1].mpm);
    }
    expect(metrics[2].blocks).toBeGreaterThan(0);
    expect(metrics[2].lowHits).toBeGreaterThanOrEqual(3);
    expect(metrics[2].stretch).toBeLessThanOrEqual(7);
    verify(charts.hard);
  });
  it('migrates saved rule defaults and keeps custom studio controls', () => {
    const old = { ...s, ladderVersion: 6, hpm: { easy: 125, normal: 148.5, hard: 300 }, tuning: { normal: { mpm: 14 } } };
    expect(savedRuleSettings(s).hpm).toEqual(ruleDefaults.hpm);
    expect(savedRuleSettings(s, old)).toMatchObject({
      ladderVersion: ruleDefaults.ladderVersion, hpm: { ...ruleDefaults.hpm, easy: 125 }, tuning: old.tuning,
    });
  });
  it('keeps a phrase lead, lends its silent beats to the busy backing, and restores the melody', () => {
    const a = layered(),
      plan = planSong(a, s);
    for (const d of levels) {
      const b = plan.arrangement[d].beats;
      const takeover = b.find((x) => x.start >= 18 && x.start < 20.5 && x.lead === 'drums')!;
      expect(takeover.phraseLead).toBe('vocals');
      expect(takeover.start - 18).toBeLessThanOrEqual({ hard: 0.5, normal: 1, easy: 2 }[d]);
      expect(b.find((x) => x.start >= 21)?.lead).toBe('vocals');
      expect(takeover.profiles.drums.onsetRate).toBeGreaterThan(0);
    }
  });
  it('realizes a bass sustain and a distinct six-per-second line inside the engine window', () => {
    const a = fixture(32),
      f = a.stems!;
    f.holds = [{ stem: 'bass', start: 6, end: 10 }];
    f.events.drums = pulse(6.67, 9.55, 1 / 6);
    f.events.other = [...pulse(12, 16, 1 / 6), ...pulse(22, 28, 1 / 6)];
    f.levels.drums.fill(0.2);
    f.levels.other.fill(0.15);
    const charts = generate(a, s);
    for (const d of levels) {
      const c = charts[d],
        squat = c.notes.find((n) => n.k === 'squat' && n.t >= 6 && n.t < 7)!;
      expect(squat?.k).toBe('squat');
      if (squat.k !== 'squat') throw Error('missing squat');
      const hits = c.notes.filter((n) => n.k === 'punch' && inSquatPunchWindow(squat, n.t));
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.every((n) => n.k === 'punch' && isSquatPunch(squat, n))).toBe(true);
      if (d === 'hard') {
        expect(hits.map((n) => n.t)).toEqual(
          f.events.drums.filter((e) => inSquatPunchWindow(squat, e.t)).map((e) => e.t),
        );
        perfect({ ...c, notes: [squat, ...hits] });
      }
      verify(c);
    }
    const c = generate(a, s, [
      {
        range: [22, 28],
        difficulties: ['normal'],
        lead: 'other',
        support: 'none',
        density: 6,
        body: { perMinute: 0 },
        gridFill: false,
        moves: { straight: 1 },
        style: 'stream',
      },
    ]).normal;
    const stream = c.notes.filter((n) => n.t >= 22 && n.t < 28);
    expect(stream.length).toBeGreaterThanOrEqual(10);
    expect(stream.length).toBeLessThanOrEqual(20);
    verify(c);
    perfect({ ...c, notes: stream });
  });
  it('puts body cues through complete silence and enforces rolling squat load and idle limits', () => {
    for (const a of [fixture(), layered()]) {
      const charts = generate(a, s);
      for (const d of levels) {
        const c = charts[d],
          m = measure(c, a);
        verify(c);
        expect(m.mpm).toBeGreaterThanOrEqual({ easy: 5, normal: 7, hard: 8 }[d]);
        expect(m.kinds.slice(0, 2).every((v) => v > 0)).toBe(true);
        expect(m.idle[1]).toBeLessThanOrEqual({ easy: 3, normal: 2, hard: 1 }[d] + 1e-6);
        expect(m.over).toBe(0);
        const bodies = c.notes.filter((n) => n.k !== 'punch');
        const repeats = bodies.filter((n, i) => i >= 2 && n.k === bodies[i - 1].k && n.k === bodies[i - 2].k);
        expect(repeats, d).toEqual([]);
        if (!a.stems!.events.drums.length) expect(m.punches).toBe(0);
        if (d === 'hard') {
          expect(m.stretch).toBeLessThanOrEqual(7);
          for (const rest of c.editRests!)
            expect(bodies.some((n) => n.t >= rest.start && bodyEnd(n) <= rest.end + 1e-6)).toBe(true);
        }
      }
    }
  });
  it('respects exact directive boundaries, source, density, move weights and explicit rest', () => {
    const a = layered(),
      t0 = 12.13,
      t1 = 17.27;
    const c = generate(a, s, [
      {
        range: [t0, t1],
        lead: 'drums',
        support: 'none',
        gridFill: false,
        runs: 'all',
        moves: { hook: 1 },
        body: { perMinute: 0 },
        difficulties: ['hard'],
      },
      { range: [21.1, 23.7], style: 'rest' },
    ]).hard;
    const hits = c.notes.filter((n) => n.k === 'punch');
    const slice = hits.filter((n) => n.t >= t0 && n.t < t1);
    expect(slice.length).toBeGreaterThan(5);
    expect(
      slice.every((n) => c.arrangement!.sources[hits.indexOf(n)] === 'drums' && ['L', 'R'].includes(n.dir)),
    ).toBe(true);
    expect(c.notes.filter((n) => n.t >= 21.1 && n.t < 23.7)).toHaveLength(0);
    const impossible = generate(a, s, [{ range: [12, 15], density: 20, gridFill: true }]).hard;
    expect(
      impossible.arrangement!.limits.some((l) => l.count > 0 && /spacing|subdivision|recovery/.test(l.limit)),
    ).toBe(true);
    verify(c);
    verify(impossible);
  });
  it('moves breathers and body transitions around a short measured run', () => {
    const a = fixture(36);
    const f = a.stems!;
    f.events.vocals = pulse(9.03, 14.91, 0.125);
    f.events.drums = pulse(5, 35, 0.5);
    f.levels.vocals.fill(0.8);
    const hard = generate(a, s).hard;
    const times = new Set(hard.notes.filter((n) => n.k === 'punch').map((n) => n.t));
    expect(f.events.vocals.filter((e) => !times.has(e.t))).toEqual([]);
    expect(hard.editRests?.some((r) => r.start < 14.91 && r.end > 9.03)).toBeFalsy();
    expect(hard.arrangement?.limits.filter((l) => l.limit === 'measured onset in body transition')).toEqual([]);
    verify(hard);
  });
  it('keeps a continuous measured hard stream through bar lines', () => {
    const a = fixture(32);
    a.stems!.events.vocals = pulse(6, 29, 0.125);
    a.stems!.levels.vocals.fill(0.8);
    const hard = generate(a, s).hard;
    const internal = hard.editRests!.filter((r) => r.start > 6 && r.start < 29);
    expect(internal).toHaveLength(0);
    const punches = new Set(hard.notes.filter((n) => n.k === 'punch').map((n) => n.t));
    expect(a.stems!.events.vocals.every((n) => punches.has(n.t))).toBe(true);
    verify(hard);
  });
  it('applies a run override to the selected slice of a measured phrase', () => {
    const a = fixture(22);
    a.stems!.events.vocals = pulse(6, 10, 0.125);
    expect(planSong(a, s, [], ['normal']).arrangement.normal.beats.find((b) => b.start === 7)?.active).toBe(true);
    const range = [7, 8] as const;
    const base = { range, lead: 'vocals', support: 'none', body: { perMinute: 0 }, gridFill: false } as const;
    const times = (chart: Chart) =>
      chart.notes.filter((n) => n.k === 'punch' && n.t >= 7 && n.t < 8).map((n) => n.t);
    const ends = times(generate(a, s, [{ ...base, runs: 'ends' }]).normal);
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.every((t) => t === 7 || t === 7.875)).toBe(true);
    expect(times(generate(a, { ...s, maxRun: 6 }, [{ ...base, runs: 'ends' }]).hard)).toHaveLength(8);
    const all = generate(a, s, [{ ...base, runs: 'all' }]).normal;
    expect(times(all).length).toBeGreaterThanOrEqual(ends.length);
    expect(times(all).length).toBeLessThanOrEqual(4);
    verify(all);
    const density = times(generate(a, s, [{ ...base, density: 2 }]).normal);
    expect(density.length).toBeGreaterThan(0);
    expect(density.length).toBeLessThanOrEqual(2);
    a.stems!.levels.vocals.fill(0.85);
    a.stems!.events.drums = pulse(6.03, 10, 0.125);
    const borrowed = generate(a, s, [{ ...base, lead: 'drums', runs: 'ends' }]).normal;
    expect(times(borrowed).length).toBeGreaterThan(0);
    expect(times(borrowed).every((t) => Math.abs(t - 7.03) < 1e-6 || Math.abs(t - 7.905) < 1e-6)).toBe(true);
  });
  it('previews edits without changing either outside seam or another difficulty; alternatives have unique notes', () => {
    const a = layered(),
      charts = generate(a, s),
      range = [14.13, 22.21] as const;
    const outside = (n: Note) => n.t < range[0] || n.t >= range[1];
    const edited = regenerateRange(charts, a, range, {
      lead: 'bass',
      style: 'accent',
      gridFill: false,
      support: 'none',
      difficulties: ['normal'],
    });
    expect(edited.normal.notes.filter(outside)).toEqual(charts.normal.notes.filter(outside));
    expect(edited.easy).toBe(charts.easy);
    expect(edited.hard).toBe(charts.hard);
    expect(edited.normal.notes).not.toEqual(charts.normal.notes);
    verify(edited.normal);
    const alts = alternativesFor(a, range, 'normal', s);
    expect(alts.length).toBeGreaterThanOrEqual(4);
    expect(new Set(alts.map((x) => JSON.stringify(x.notes))).size).toBe(alts.length);
    expect(alts.every((x) => x.notes.every((n) => !outside(n)) && x.lead && x.body && x.style)).toBe(true);
    expect(generate(a, s)).toEqual(charts);
    expect(charts.hard.notes[0].t).toBeGreaterThanOrEqual(LEAD_IN_SECONDS);
  });
});
