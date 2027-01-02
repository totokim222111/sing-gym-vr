import { fixtureCharts } from '../chartgen/testCharts';
import { expect, it } from 'vitest';
import { bodyEnd, bodyUnits } from '../game/bodyJudge';
import { grade, multiplier } from '../game/judge';
import { RunStats } from '../game/results';
import type { Chart, Note, Profile } from '../game/types';
import { chartStats, guardTime } from '../records/chartStats';
import type { RunRecord } from '../records/run';
import { createProgress, getMilestoneValues, milestoneIds as allMilestoneIds, milestones as allMilestones, recordRun, swordMilestoneIds } from './index';
import type { MilestoneId } from './index';
import { run } from './testFixtures';

// This boxing simulation calibrates the ten general ladders. The sword ladders reuse their thresholds and only count sword runs.
const milestoneIds = allMilestoneIds.filter(id => !id.startsWith('hiit') && !(swordMilestoneIds as readonly MilestoneId[]).includes(id));
const milestones = allMilestones.filter(stage => milestoneIds.includes(stage.id));

const typicalProfile: Profile = { height: 170, reach: .68, weight: 65, maxSpeed: 4.5, offsetMs: 0 };
// Model the middle of the POWER range across successful punches. Body scores use full value.
const averagePowerMultiplier = .75;
const normalCharts = fixtureCharts().map(({ charts }) => charts.normal);
// With the lower normal-difficulty rate, one million successful hits takes longer.
const hitDeadline = 13_000;

function modelRun(chart: Chart, fullCombo: boolean): RunRecord {
  const result = run('template', { songId: chart.songId, title: chart.title, duration: chart.duration });
  const effort = new RunStats();
  result.score = result.maxCombo = result.punches = 0;
  result.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, WEAK: 0, MISS: 0 };
  const judgments = chart.notes.flatMap<{ note: Note; time: number }>(note => note.k === 'guard'
    ? Array.from({ length: note.count }, (_, i) => ({ note, time: guardTime(note, i) }))
    : [{ note, time: note.k === 'punch' ? note.t : bodyEnd(note) }]).sort((a, b) => a.time - b.time);
  let punches = 0, motions = 0, perfectPunches = 0, successful = 0, combo = 0, raw = 0;
  for (const { note, time } of judgments) {
    const kind = note.k;
    // Non-full combos miss every 16th punch and every 8th body judgment.
    const regularlyMissed = kind === 'punch' ? ++punches % 16 === 0 : ++motions % 8 === 0;
    const miss = !fullCombo && regularlyMissed;
    const score = miss ? 0 : ++successful % 2 === 1 ? 95 : 80;
    if (kind === 'punch') {
      // One typical swing per target, including attempted misses, for the in-game MET model.
      effort.swing(time, typicalProfile.maxSpeed);
    } else {
      const hold = note.k === 'squat' ? note.len : 0;
      effort.body(kind, time, bodyUnits(kind, hold), miss ? -1 : score, hold);
      const body = result.body[kind];
      body.attempts++;
      if (!miss) body.success++;
      body.rate = body.success / body.attempts;
    }
    if (miss) {
      result.counts.MISS++;
      combo = 0;
    } else {
      const judgment = grade(score);
      result.counts[judgment]++;
      if (kind === 'punch' && judgment === 'PERFECT') perfectPunches++;
      result.score += score * multiplier(++combo) * (kind === 'punch' ? averagePowerMultiplier : 1);
      result.maxCombo = Math.max(result.maxCombo, combo);
      raw += score;
    }
  }
  result.punches = punches;
  result.perfectPunches = perfectPunches;
  result.accuracy = raw / judgments.length;
  result.calories = effort.result(chart, typicalProfile, chart.duration).calories;
  return result;
}

it('simulates 10,000 minutes and measures the final unlocks on synthetic normal charts', () => {
  const charts = normalCharts;
  expect(charts.length).toBeGreaterThan(0);
  const { length } = charts;
  // Rotate full combos across every chart while maintaining a 25% full-combo rate.
  const model = Array.from({ length: length * 4 }, (_, i) =>
    modelRun(charts[i % length], (Math.floor(i / length) + i % length) % 4 === 0));
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const averageScore = average(model.map(result => result.score));
  const lastStages = milestones.filter((stage, i) => stage.id !== milestones[i + 1]?.id);
  expect(lastStages).toHaveLength(10);
  expect(lastStages.find(stage => stage.id === 'minutes')?.threshold).toBe(10_000);
  expect(lastStages.find(stage => stage.id === 'hits')?.threshold).toBe(1_000_000);

  const progress = createProgress();
  const finalUnlocks = new Map<MilestoneId, { minutes: number; day: number }>();
  let checkpoint: ReturnType<typeof getMilestoneValues> | undefined;
  for (let i = 0; progress.lifetime.seconds < hitDeadline * 60 && finalUnlocks.size < lastStages.length; i++) {
    const day = Math.floor(i / 5) + 1;
    const date = new Date(2026, 0, day, 12, 3 * (i % 5 + 1));
    const update = recordRun(progress, { ...model[i % model.length], id: `sim-${i}`, createdAt: date.toISOString() });
    const minutes = progress.lifetime.seconds / 60;
    for (const stage of update.unlocked) {
      if (lastStages.includes(stage)) finalUnlocks.set(stage.id, { minutes, day });
    }
    if (!checkpoint && minutes >= 10_000) checkpoint = getMilestoneValues(progress);
  }
  expect(checkpoint?.minutes).toBeGreaterThanOrEqual(10_000);
  console.info('Milestone calibration', {
    charts: length, averageHpm: average(charts.map(chart => chartStats(chart).avgHPM)), averageScore, checkpoint,
    finalUnlocks: Object.fromEntries(lastStages.map(({ id, threshold }) => [id, { threshold, ...finalUnlocks.get(id) }])),
  });
  for (const id of milestoneIds) {
    const minutes = finalUnlocks.get(id)?.minutes;
    expect(minutes, id).toBeDefined();
    if (id !== 'days' && id !== 'streak') {
      expect(minutes, id).toBeGreaterThanOrEqual(8000);
      expect(minutes, id).toBeLessThanOrEqual(id === 'hits' ? hitDeadline : 12_000);
    }
  }
}, 15_000);
