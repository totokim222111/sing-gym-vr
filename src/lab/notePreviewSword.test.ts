import { describe, expect, it } from 'vitest';
import { GameEngine, prepareLayout } from '../game/engine';
import { GameEvents } from '../game/events';
import { readChart } from '../game/chart';
import { windowEnd } from '../game/judge';
import { DEFAULT_ORB_SCALE } from '../game/punchLayout';
import { swordSpeedAt } from '../game/punchSpeed';
import { slashPoint, SWORD_PLANE } from '../game/swordLayout';
import { FLIGHT_LEAD, flightZ, noteApproach, noteFlightLead, RUSH_DISTANCE, swordApproach } from '../game/trajectory';
import type { Profile, SlashNote, SwordChart } from '../game/types';
import { previewEye } from './notePreviewMotion';
import { slashName, visibleNotes } from './notePreviewSword';

const bpm = 120;
const slash = (t: number, hand: SlashNote['hand'], col: SlashNote['col'], row: SlashNote['row'], dir: SlashNote['dir']): SlashNote =>
  ({ t, b: t * bpm / 60, k: 'slash', hand, col, row, dir });
const notes: SwordChart['notes'] = [
  slash(4, 'L', -2, 0, 'U'),
  slash(4.6, 'R', 2, 2, 'D'),
  slash(5.2, 'L', -1, 1, 'UL'),
  slash(5.8, 'R', 1, 0, 'DR'),
  slash(6.4, 'L', -2, 2, 'L'),
  slash(7, 'R', 2, 1, 'any'),
  // A double: both hands at once.
  slash(8, 'L', -1, 2, 'UL'),
  slash(8, 'R', 1, 2, 'UR'),
  { t: 9, b: 18, k: 'squat', len: .6 },
  slash(10.5, 'L', -1, 0, 'DL'),
  slash(11, 'R', 2, 0, 'R'),
];
const chart: SwordChart = { mode: 'sword', format: 2, songId: 'test', title: '시험', audio: '', duration: 14, bpm, offset: 0,
  difficulty: { id: 'hard', avgHPM: 0, peakHPM: 0, focus: '' }, notes };
// The studio preview's player: default target size, spacing, speed mode and look-ahead.
const profile: Profile = { height: 170, weight: 0, offsetMs: 0, maxSpeed: 0, reach: .44 * 1.7, flightLead: FLIGHT_LEAD, orbSpeedMode: 'auto' };
const layout = prepareLayout(chart, profile, previewEye);
const engine = new GameEngine(chart, profile, new GameEvents(), layout);
const { points, speed, approach } = layout;
const lead = FLIGHT_LEAD;
const shown = (time: number, demo = false) => visibleNotes(notes, points, speed, lead, time, 0, demo, 0, approach);
const find = (time: number, index: number, demo = false) => shown(time, demo).slashes.find((s) => s.index === index);

describe('듀얼 소드 VR 보기 표적', () => {
  it('uses the game speed for the chart', () => {
    expect(speed).toBe(swordSpeedAt(chart.difficulty.avgHPM));
    expect(approach).toEqual(swordApproach(speed, lead));
  });

  it('puts every target on its slashPoint at the cut plane at hit time', () => {
    notes.forEach((note, index) => {
      if (note.k !== 'slash') return;
      const expected = slashPoint(note, previewEye, DEFAULT_ORB_SCALE);
      const target = find(note.t, index)!;
      expect(target, `#${index}`).toBeDefined();
      expect(target.x).toBeCloseTo(expected.x, 12);
      expect(target.y).toBeCloseTo(expected.y, 12);
      expect(target.z).toBeCloseTo(SWORD_PLANE, 12);
      expect(target.scale).toBe(DEFAULT_ORB_SCALE);
      expect([target.x, target.y, target.z]).toEqual([engine.x(index), engine.y(index), engine.z(index, note.t)]);
    });
  });

  it('shows each target when the game does, at the game distance', () => {
    notes.forEach((note, index) => {
      if (note.k !== 'slash') return;
      const appearAt = note.t - noteFlightLead(notes, index, lead);
      expect(appearAt).toBe(engine.appearAt(index));
      expect(find(appearAt - 1e-6, index)).toBeUndefined();
      const target = find(appearAt, index)!;
      expect(target.appearAt).toBe(appearAt);
      expect(target.z).toBeCloseTo(flightZ(SWORD_PLANE, note.t, appearAt, speed, noteApproach(notes, index, lead, speed, approach)), 12);
      expect(target.z).toBeCloseTo(engine.z(index, appearAt), 12);
      // A target of the usual lead appears at one distance, whatever the chart's speed.
      if (noteFlightLead(notes, index, lead) === lead) expect(-target.z).toBeCloseTo(-SWORD_PLANE + RUSH_DISTANCE, 9);
    });
    // The opening notes start at zero, as in the game.
    expect(noteFlightLead(notes, 0, lead)).toBe(4);
    expect(find(0, 0)?.z).toBeCloseTo(engine.z(0, 0), 12);
    expect(-find(0, 0)!.z).toBeGreaterThanOrEqual(RUSH_DISTANCE);
  });

  it('shows the double as two targets side by side', () => {
    const pair = shown(7.9).slashes.filter((s) => s.note.t === 8);
    expect(pair.map((s) => s.note.hand)).toEqual(['L', 'R']);
    expect(pair[0].x).toBeCloseTo(-pair[1].x, 12);
    expect(pair[0].z).toBe(pair[1].z);
  });

  it('shows the body move from the game time', () => {
    const index = notes.findIndex((n) => n.k === 'squat');
    expect(shown(9 - lead - 1e-6).bodies.some((b) => b.index === index)).toBe(false);
    expect(shown(9 - lead).bodies).toContainEqual({ index, appearAt: engine.appearAt(index) });
  });

  it('removes a target at its time with the demo and past the late plane without it', () => {
    const index = 2, note = notes[index];
    expect(find(note.t, index, true)).toBeUndefined();
    expect(find(note.t - 1e-3, index, true)).toBeDefined();
    const late = note.t + (windowEnd() - SWORD_PLANE) / speed;
    expect(find(late - 1e-3, index)).toBeDefined();
    expect(find(late + 1e-3, index)).toBeUndefined();
  });

  it('names hand and cut direction', () => {
    expect(slashName(slash(1, 'L', -1, 1, 'UR'))).toBe('왼손 ↗');
    expect(slashName(slash(1, 'R', 1, 1, 'any'))).toBe('오른손 자유');
  });

  it('previews the head and omits an old continuation before layout', () => {
    const head=slash(8,'R',1,1,'D');
    const saved=readChart({...chart,notes:[head,{...head,t:8.1,row:0,arc:true}]});
    const {points,speed}=prepareLayout(saved,profile,previewEye);
    const preview=visibleNotes(saved.notes,points,speed,lead,8,0,false);
    expect(preview.slashes.map(target=>target.note)).toEqual([head]);
  });
});
