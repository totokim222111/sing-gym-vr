import { fitsLegLoad } from '../../src/chartgen/songBodies';
import assert from 'node:assert/strict';
import type { PunchNote } from '../../src/game/types';
import { LEAD_IN_SECONDS, readChart } from '../../src/game/chart';
import { isSquatPunch } from '../../src/game/bodyJudge';
import { directionAtHeight,squatPunchIndices } from '../../src/game/punchLayout';
import { allowedDirection } from '../../src/game/judge';
import { chartStats } from '../../src/records/chartStats';
import { endOf, presets, type GeneratedChart } from '../../src/chartgen/generate';
import { bodyLead, bodyRecovery } from '../../src/chartgen/body';
import { overlaps } from '../../src/chartgen/pacing';
import { resolveTuning, type Tuning } from '../../src/chartgen/settings';
import type { generateDetailed } from '../../src/chartgen/generate';
import { isRoll, rollHandGap, rollHits, rollRecovery } from '../../src/chartgen/motifs';
import { frontLimits } from '../../src/chartgen/combos';
import { clearsBody, handRecovery, punchGap } from '../../src/chartgen/playability';
import { maxPunchStretch, measuredStretches, punchStretches, type Breather } from '../../src/chartgen/breathers';
import { burstViolation } from '../../src/chartgen/ruleLimits';
import { phraseHandLimit, resolveRateLimits, ruleDefaults } from '../../src/chartgen/settings';

export function checkGeneratedRules(c: GeneratedChart, p = resolveTuning({}, c.difficulty.id)) {
  assert(c.notes.every((n) => n.t >= LEAD_IN_SECONDS), 'song lead-in');
  const d = c.difficulty.id,
    bodies = c.notes.filter((n) => n.k !== 'punch'),
    punches = c.notes.filter((n) => n.k === 'punch');
  const period = 60 / c.bpm;
  if (d === 'hard' || c.arrangement) {
    readChart(c);
    const settings = c.arrangement?.settings;
    const current = settings?.ladderVersion === ruleDefaults.ladderVersion;
    const caps = d !== 'hard' && current ? resolveRateLimits(settings, d) : undefined;
    const last: Partial<Record<PunchNote['hand'], PunchNote>> = {};
    let previous: PunchNote | undefined, streak = 0;
    for (const n of punches) {
      const where = c.songId + '/' + d + ' @ ' + n.t;
      const same = last[n.hand];
      assert(n.t < c.duration && Math.abs(n.t - c.offset - n.b * period) < 1e-5, where + ' beat grid');
      assert(allowedDirection(n.hand, n.dir) && directionAtHeight(n.row, n.dir) === n.dir, where + ' direction');
      if (same) assert(n.t - same.t >= (caps?.sameHandGap ?? handRecovery(same)) - 1e-6, where + ' same-hand recovery');
      if (previous) assert(n.t - previous.t >= (caps?.punchGap ?? punchGap) - 1e-6, where + ' minimum spacing');
      assert(bodies.every((b) => clearsBody(n, b)), where + ' body clearance');
      streak = previous?.hand === n.hand ? streak + 1 : 1;
      assert(streak <= (current ? phraseHandLimit(settings, d) : p.sameHandMax), where + ' hand run');
      last[n.hand] = n;
      previous = n;
    }
    for (const [i, body] of bodies.entries()) {
      assert(endOf(body) <= c.duration + 1e-6, 'body limits');
      assert(!i || endOf(bodies[i - 1]) <= body.t + 1e-6, 'body overlap');
    }
    if(c.arrangement) {
      assert.equal(c.arrangement.sources.length,punches.length,'one source per punch');
      const squats=bodies.filter(n=>n.k==='squat');
      const stem = c.arrangement.sources.some((source) => source !== 'unknown');
      if (stem || current) for(const [i,n] of squats.entries()) assert(fitsLegLoad(squats.slice(0,i),n.t,n.len),'rolling squat load');
      for(const b of bodies) assert(Math.abs(b.t-c.offset-b.b*period)<1e-5,'body beat');
    }
    if (caps) {
      assert(!burstViolation(punches, caps), 'peak burst recovery');
      for (let i = caps.notes15s; i < c.notes.length; i++)
        assert(c.notes[i].t - c.notes[i - caps.notes15s].t >= 15 - 1e-6, '15-second note limit');
    }
    checkStats(c);
    return;
  }
  const oneKind = p.bodyMix.filter((weight) => weight > 0).length === 1;
  const hands: Partial<Record<'L' | 'R', PunchNote>> = {};
  const rolls = (c.motifs ?? []).filter(isRoll);
  const byHit = rollHits(rolls);
  const insideRoll = (a: PunchNote, b: PunchNote) => byHit.has(a.t) && byHit.get(a.t) === byHit.get(b.t);
  for (const roll of rolls) {
    const hits = punches.filter((n) => byHit.get(n.t) === roll);
    assert(hits.length === roll.hits.length && hits.length >= 2, 'roll length');
    for (const [i, n] of hits.entries()) {
      assert(n.col === 0 && (roll.kind === 'jab' ? n.dir === 'F' && n.row === 'mid' :
        (n.dir === 'D' || n.dir === 'F') && n.row !== 'high'), 'roll shape');
      assert(!i || n.hand !== hits[i - 1].hand, 'roll alternates hands');
    }
    assert(c.notes.every((n) => n.t <= hits.at(-1)!.t || n.t >= hits.at(-1)!.t + rollRecovery - 1e-6 ||
      (n.k === 'punch' && n.dir === 'F')), 'big move after roll');
  }
  for (const motif of c.motifs ?? []) {
    if (isRoll(motif)) continue;
    const hits = punches.filter((n) => n.t >= motif.start && n.t < Math.max(motif.end, motif.body ?? 0));
    assert.deepEqual(hits.map((n) => n.t), motif.hits, 'one punch per accent');
    assert(hits.every((n, i) => n.dir === (i % 2 ? (n.hand === 'L' ? 'R' : 'L') : 'F')), 'accent directions');
    if (motif.body !== undefined) assert(bodies.some((n) => n.t === motif.body && (n.k === 'squat' || n.k === 'weave')), 'accent body');
  }
  let same = 0;
  let sameMove = 0;
  for (const [i, n] of punches.entries()) {
    const where: string = c.songId + '/' + d + ' @ ' + n.t;
    assert(Math.abs(n.t - (c.offset + (n.b * 60) / c.bpm)) < 0.00001, where + ' beat grid');
    assert(
      allowedDirection(n.hand, n.dir) && directionAtHeight(n.row, n.dir) === n.dir,
      where + ' direction',
    );
    assert(n.hand === 'L' ? [0, -1].includes(n.col) : [0, 1].includes(n.col), where + ' lane');
    const old = hands[n.hand];
    if (old) assert(n.t - old.t >= (insideRoll(n, old) ? rollHandGap : old.dir === 'F' ? 0.45 : presets[d].powerGap) - 1e-6, where + ' same-hand recovery');
    hands[n.hand] = n;
    const previous = punches[i - 1];
    same = previous?.hand === n.hand ? same + 1 : 1;
    sameMove = previous?.hand === n.hand && previous.dir === n.dir && !insideRoll(previous, n) ? sameMove + 1 : 1;
    if (c.motifs) assert(sameMove < 3, where + ' same-hand direction run');
    assert(same <= p.sameHandMax || (p.sameHandMax === 1 && same === 2 && previous.dir === 'F' && n.dir === 'F'), where + ' hand run');
    if (previous && !insideRoll(n, previous)) assert(n.t - previous.t >= presets[d].gap - 1e-6, where + ' minimum spacing');
    assert(
      bodies.every((b) => n.t < b.t - bodyLead || n.t > endOf(b) + bodyRecovery || isSquatPunch(b,n)),
      where + ' body clearance',
    );
    if (n.row === 'high') assert(bodies.every((b) => b.k !== 'squat' || n.t < endOf(b) || n.t > endOf(b) + period), where + ' rising clearance');
  }
  let lastSquat = -Infinity, lateral = -Infinity, weave = '', step = '', streak = 0;
  for (const [i, b] of bodies.entries()) {
    assert(b.t >= 0 && endOf(b) <= c.duration && Number.isInteger(b.b), 'body limits');
    assert(Math.abs(b.t - c.offset - b.b * period) < 1e-6, 'body grid');
    const previous = bodies[i - 1];
    if (previous) assert(b.t - endOf(previous) >= bodyLead + bodyRecovery - 1e-6, 'body recovery');
    streak = previous?.k === b.k && (!oneKind || b.t - previous.t < 8 * period - 1e-6) ? streak + 1 : 1;
    if (b.k === 'squat') {
      const minBeats = Math.min(p.squatBeats[0], Math.floor((4 + 1e-6) / period));
      assert(b.len >= minBeats * period - 1e-6 && b.len <= Math.min(4, p.squatBeats[1] * period) + 1e-6, 'squat hold');
      assert(b.t - lastSquat >= p.squatGap - 1e-6, 'squat spacing');
      lastSquat = endOf(b);
    }
    if (b.k === 'step' || b.k === 'weave') {
      assert(b.t - lateral >= p.weaveMs / 1000 - 1e-6, 'lateral transition');
      lateral = b.t;
      if (b.k === 'weave') {
        assert(streak <= p.weaveMax && b.dir !== weave, 'weave alternation');
        weave = b.dir;
      } else {
        assert(streak <= p.stepMax && b.side !== step, 'step alternation');
        step = b.side;
      }
    }
  }
  checkStats(c);
}

function checkStats(c: GeneratedChart) {
  const stats = chartStats(c);
  assert(stats.peakHPM === c.difficulty.peakHPM, 'peak HPM');
  assert(Math.abs(stats.avgHPM - c.difficulty.avgHPM) < 0.00501, 'average HPM');
}

function signature(punches: PunchNote[]) {
  return punches.map((n) => [n.hand === punches[0].hand, n.row, Math.abs(n.col),
    n.dir === 'L' || n.dir === 'R' ? 'hook' : n.dir]);
}

export function checkRepeatedCombos(c: GeneratedChart, p: Tuning, openingFragment = 0) {
  const squatHits=squatPunchIndices(c.notes);
  const notes = c.notes.filter((n,i):n is PunchNote => n.k === 'punch'&&!squatHits.has(i));
  const reachable = new Set(Array.from({ length: openingFragment + 1 }, (_, i) => i));
  for (let start = 0; start < notes.length; start++) {
    if (!reachable.has(start)) continue;
    for (let length = p.comboLength[0]; length <= p.comboLength[1]; length++) {
      const end = start + p.repeats * length;
      if (end > notes.length) continue;
      const first = JSON.stringify(signature(notes.slice(start, start + length)));
      let next = start + length;
      while (next < end && JSON.stringify(signature(notes.slice(next, next + length))) === first) next += length;
      if (next === end) reachable.add(end);
    }
  }
  assert(reachable.has(notes.length), c.songId + '/' + c.difficulty.id + ' repeated combos');
}

export function checkTargets(c: GeneratedChart, targets: { hpm: number; mpm: number }) {
  if (c.difficulty.id === 'hard') return;
  const stats = chartStats(c);
  const body = Object.values(stats.body).reduce((sum, n) => sum + n, 0) * 60 / c.duration;
  if (c.arrangement?.settings.ladderVersion === ruleDefaults.ladderVersion) {
    assert(stats.avgHPM <= targets.hpm * 1.05, 'target HPM ceiling');
  } else assert(Math.abs(stats.avgHPM - targets.hpm) <= targets.hpm * 0.05, 'target HPM');
  assert(Math.abs(body - targets.mpm) <= targets.mpm * 0.05, 'target MPM');
}

export function checkDetailed(g: ReturnType<typeof generateDetailed>, p: Tuning) {
  checkGeneratedRules(g.chart, p);
  if(g.chart.arrangement) {
    if (g.chart.arrangement.settings.ladderVersion === ruleDefaults.ladderVersion && g.chart.difficulty.id !== 'hard') return;
    const bodies=g.chart.notes.filter(n=>n.k!=='punch');
    const punches=g.chart.notes.filter(n=>n.k==='punch');
    assert(bodies.every((n,i)=>i<2||n.k!==bodies[i-1].k||n.k!==bodies[i-2].k),'vary body moves');
    for(const r of g.chart.editRests??[]) {
      assert(r.end-r.start>=0.9-1e-6 && r.end-r.start<=2+1e-6,'rest duration');
      assert(bodies.some((n) => n.t >= r.start - 1e-6 && endOf(n) <= r.end + 1e-6 ||
        n.k === 'squat' && n.t < r.end && endOf(n) > r.start), 'body in every breather');
      assert(punches.every(n=>n.t<r.start-1e-6 || n.t>=r.end-1e-6),'punch-free breather');
    }
    if (g.chart.difficulty.id === 'hard') {
      const measured = measuredStretches((g.chart.motifs ?? []).filter(isRoll));
      assert(punchStretches(punches).every(r => r.end-r.start <= 7+1e-6 ||
        measured.some((span) => span.start <= r.end && span.end >= r.start && span.end - span.start >= 5)),
      'maximum punching stretch');
    }
    return;
  }
  if (g.intervals) {
    const period = 60 / g.chart.bpm;
    assert(g.intervals.work.length === g.intervals.breathers.length, 'paired work and rest');
    for (const [i, work] of g.intervals.work.entries()) {
      const rest: Breather = g.intervals.breathers[i];
      assert(work.end === rest.start && work.end - work.start >= 5 - 1e-6 && work.end - work.start <= 6 + 1e-6, 'work duration');
      assert(Math.abs((work.end - work.start) / period - Math.round((work.end - work.start) / period)) < 1e-6, 'whole-beat work');
    }
    const rests = [...g.intervals.breathers, ...(g.intervals.extraBreathers ?? [])].sort((a, b) => a.start - b.start);
    for (const [i, rest] of rests.entries()) {
      assert(rest.end - rest.start >= 1 - 1e-6 && rest.end - rest.start <= 2 + 1e-6, 'rest duration');
      assert(Math.abs((rest.end - rest.start) / period - Math.round((rest.end - rest.start) / period)) < 1e-6, 'whole-beat rest');
      assert(g.chart.notes.every((n) => n.k !== 'punch' || n.t < rest.start - 1e-6 || n.t >= rest.end - 1e-6), 'punch-free rest');
      const body = g.chart.notes.filter((n) => n.k !== 'punch' && n.t >= rest.start - 1e-6 && n.t < rest.end - 1e-6);
      assert(body.every((n) => n.k === rest.kind && endOf(n) <= rest.end + 1e-6), 'body fits rest');
      assert(rest.kind === 'weave' ? body.length === 2 || body.length === 3 : body.length === 1, 'one body phrase per rest');
      if (i >= 2) assert(rest.kind !== rests[i - 1].kind || rest.kind !== rests[i - 2].kind, 'vary recovery moves');
    }
    const protectedRuns = measuredStretches((g.chart.motifs ?? []).filter(isRoll));
    const punches = g.chart.notes.filter((n) => n.k === 'punch');
    for (const span of punchStretches(punches)) assert(span.end - span.start <= maxPunchStretch + 1e-6 ||
      protectedRuns.some((run) => span.start >= run.start - 1e-6 && span.end <= run.end + 1e-6),
    `continuous punching at ${span.start.toFixed(2)}–${span.end.toFixed(2)} s`);
    return;
  }
  const squatHits=squatPunchIndices(g.chart.notes);
  const stemGrid = g.rhythm.bars.some((bar) => 'lead' in bar);
  const punches = g.chart.notes.filter((n,i):n is PunchNote => n.k === 'punch'&&!squatHits.has(i));
  if (g.combos.reduce((sum, r) => sum + r.length * r.repeats, 0) === punches.length) checkRepeatedCombos(g.chart, p);
  let previous: ReturnType<typeof signature> | undefined;
  for (const { start, length, repeats } of g.combos) {
    assert.equal(repeats, p.repeats);
    const first = signature(punches.slice(start, start + length));
    assert.notDeepEqual(first, previous, 'combo changes after its repeats');
    for (let r = 1; r < repeats; r++) {
      const offset = start + r * length;
      assert.deepEqual(signature(punches.slice(offset, offset + length)), first);
    }
    previous = first;
  }
  for (const [i,n] of g.chart.notes.entries()) assert(g.rests.every((rest) => n.k === 'punch'
    ? n.t < rest.start || n.t >= rest.end || squatHits.has(i)
    : stemGrid || !overlaps({ start: n.t, end: endOf(n) }, rest)), 'clear rest');
}

export function checkFrontRatio(c: GeneratedChart) {
  const rolls = rollHits(c.motifs ?? []);
  const squatHits=squatPunchIndices(c.notes);
  const ordinary = c.notes.filter((n,i): n is PunchNote => n.k === 'punch' && !rolls.has(n.t) && !squatHits.has(i));
  const front = ordinary.filter((n) => n.dir === 'F').length;
  assert(front <= ordinary.length * frontLimits[c.difficulty.id] + 1e-6, 'ordinary front ratio');
}
