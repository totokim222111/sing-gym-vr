/**
 * A tireless player for sword charts: each hand follows its own targets with one continuous swing after another —
 * grip near the shoulder, blade through the target along its arrow, on to the start of the next swing — with the
 * timing, aim and angle errors of a person. The real engine judges it. Use it to compare charts, not to grade players.
 *
 *   npx tsx tools/sword-playtest.ts <chart.json …> [--timing 25] [--aim 4] [--angle 12]
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Vector3 } from 'three';
import { createBodyPose } from '../src/game/bodyJudge';
import { TrackedBlade } from '../src/game/bladeSweep';
import { readChart } from '../src/game/chart';
import { GameEngine } from '../src/game/engine';
import { GameEvents } from '../src/game/events';
import { cutAxes } from '../src/game/swordLayout';
import type { Hand, Profile, SlashNote, SwordChart } from '../src/game/types';

export interface Errors { timing: number; aim: number; angle: number }
interface Swing { t: number; grip: Vector3; axis: Vector3; side: Vector3; before: number; after: number }
const back = 1.3, through = 1.15;

function gaussian(seed: number) {
  let s = seed;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) + 1) / 4294967297;
  return () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
}

export function playtest(chart: SwordChart, errors: Errors, seed = 7) {
  const profile: Profile = { mode: 'sword', height: 170, weight: 65, maxSpeed: 5, reach: .7, offsetMs: 0, bladeLength: 1 };
  const engine = new GameEngine(chart, profile, new GameEvents());
  const noise = gaussian(seed), eye = engine.eye;
  const swings: Record<Hand, Swing[]> = { L: [], R: [] };
  chart.notes.forEach((n, i) => {
    if (n.k !== 'slash') return;
    const list = swings[n.hand], prior = list.at(-1);
    // Targets of one tower are cut by one swing through the later one's height.
    if (prior && n.t - prior.t < .07) return;
    const sign = n.hand === 'L' ? -1 : 1;
    const target = new Vector3(engine.x(i) + noise() * errors.aim, engine.y(i) + noise() * errors.aim, engine.beatAt(i));
    const grip = new Vector3(sign * .2 + .45 * (target.x - sign * .2), eye - .48 + .5 * (target.y - eye + .48), -.38);
    const axis = target.clone().sub(grip).normalize();
    const [dx, dy] = cutAxes[(n as SlashNote).dir === 'any' ? (prior && prior.side.y < 0 ? 'U' : 'D') : (n as SlashNote).dir];
    const turn = noise() * errors.angle, c = Math.cos(turn), s = Math.sin(turn);
    const side = new Vector3(dx * c - dy * s, dx * s + dy * c, 0);
    side.addScaledVector(axis, -side.dot(axis)).normalize();
    list.push({ t: n.t + noise() * errors.timing, grip, axis, side, before: .17, after: .15 });
  });
  for (const hand of ['L', 'R'] as const) swings[hand].forEach((s, i, list) => {
    const gap = (list[i + 1]?.t ?? Infinity) - s.t;
    if (gap < .36) { s.after = gap * .45; list[i + 1].before = gap * .48; }
  });
  const blades: Record<Hand, TrackedBlade> = { L: new TrackedBlade(), R: new TrackedBlade() };
  const cursor: Record<Hand, number> = { L: 0, R: 0 };
  const grip = new Vector3(), axis = new Vector3(), other = new Vector3(), base = new Vector3(), tip = new Vector3();
  const at = (s: Swing, angle: number, out: Vector3) => out.copy(s.axis).multiplyScalar(Math.cos(angle)).addScaledVector(s.side, Math.sin(angle));
  const pose = (hand: Hand, time: number) => {
    const list = swings[hand];
    while (cursor[hand] < list.length && time > list[cursor[hand]].t + list[cursor[hand]].after) cursor[hand]++;
    const next = list[cursor[hand]], last = list[cursor[hand] - 1];
    if (next && time >= next.t - next.before) {
      const d = time - next.t;
      grip.copy(next.grip);
      at(next, d < 0 ? back * d / next.before : through * d / next.after, axis);
    } else {
      const from = last ? last.t + last.after : -1, to = next ? next.t - next.before : from + 1;
      const u = Math.min(1, Math.max(0, (time - from) / Math.max(1e-3, to - from))), e = u * u * (3 - 2 * u);
      if (last) at(last, through, axis); else axis.set(0, .5, -1).normalize();
      if (next) at(next, -back, other); else other.copy(axis);
      grip.copy(last?.grip ?? next!.grip).lerp((next ?? last)!.grip, e);
      axis.lerp(other, e).normalize();
    }
    base.copy(grip).addScaledVector(axis, .12);
    tip.copy(grip).addScaledVector(axis, 1);
  };
  const count = { notes: 0, hit: 0, miss: 0, wrongHand: 0, wrongWay: 0, points: 0 };
  engine.events.on('hit', (e) => {
    if (e.noteKind !== 'slash') return;
    count.notes++;
    if (e.grade !== 'MISS') count.hit++;
    else if (e.badCut === 'hand') count.wrongHand++;
    else if (e.badCut === 'direction') count.wrongWay++;
    else count.miss++;
  });
  engine.events.on('swingScore', (e) => { count.points += e.cutPoints ?? 0; });
  const body = createBodyPose(), { notes } = chart;
  for (let frame = 0; frame < (chart.duration + 1) * 72; frame++) {
    const time = frame / 72;
    engine.advance(time, time, false, (i, s, x, y, z, miss) => engine.break(i, s, x, y, z, time, miss), true);
    for (const hand of ['L', 'R'] as const) {
      if (!swings[hand].length) continue;
      pose(hand, time);
      blades[hand].sample(base, tip, time + 1, time, 0);
    }
    engine.updateSwings(time + 1, time);
    engine.advanceBodies(time, time, body, true);
    for (let i = engine.first; i < notes.length; i++) {
      const note = notes[i];
      if (time < note.t - .4) break;
      if (engine.states[i] || note.k !== 'slash') continue;
      for (const hand of note.hand === 'L' ? ['L', 'R'] as const : ['R', 'L'] as const) {
        if (swings[hand].length) engine.strikeBlade(i, hand, blades[hand], time);
        if (engine.states[i]) break;
      }
    }
    engine.resolveMisses((i, s, x, y, z, miss) => engine.break(i, s, x, y, z, time, miss), [blades.L, blades.R]);
  }
  engine.finishSwings();
  return count;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { timing: { type: 'string', default: '25' }, aim: { type: 'string', default: '4' }, angle: { type: 'string', default: '12' } } });
  const errors = { timing: Number(values.timing) / 1000, aim: Number(values.aim) / 100, angle: Number(values.angle) * Math.PI / 180 };
  const sum = { notes: 0, hit: 0, miss: 0, wrongHand: 0, wrongWay: 0, points: 0 };
  for (const file of positionals) {
    const c = playtest(readChart(JSON.parse(readFileSync(file, 'utf8'))) as SwordChart, errors);
    for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += c[key];
  }
  const share = (v: number) => (100 * v / sum.notes).toFixed(2) + ' %';
  console.log(`채보 ${positionals.length} · 노트 ${sum.notes} · 성공 ${share(sum.hit)} · 놓침 ${share(sum.miss)} · 반대 손 ${share(sum.wrongHand)} · 틀린 방향 ${share(sum.wrongWay)} · 평균 ${(sum.points / Math.max(1, sum.hit)).toFixed(1)}/115`);
}
