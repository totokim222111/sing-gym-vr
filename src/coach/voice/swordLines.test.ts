import {readFileSync} from 'node:fs';
import {describe, expect, it, vi} from 'vitest';
import {CoachVoice, voiceDefaults, type VoiceCaption} from './director';
import {VoiceFiles} from './audio';
import {lineFits, voiceScripts, VoiceVariants, type VoiceLine} from './script';
import {DirectionStreak, directionClang, directionStreakCooldown, directionStreakWindow, modeSwitchCue} from './situations';
import type {RigCoachId} from '../rig/selection';
import type {GameMode, PlayNote} from '../../game/types';

const coaches = Object.keys(voiceScripts) as RigCoachId[];
const situations = [...new Set(voiceScripts.chatjip.lines.map(line => line.situation))];
/** Guard notes do not exist in sword charts, so their warning and praise are never raised there. */
const swordUnreachable = new Set(['warn_guard', 'praise_guard']);
const boxingOnly = new Set(['sword_direction', 'mode_sword']);
const eligible = (coach: RigCoachId, situation: string, mode: GameMode) =>
  voiceScripts[coach].lines.filter(line => line.situation === situation && lineFits(line, mode));

function seeded(seed: number) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

describe('lines know their mode', () => {
  it('never picks a line of the other mode over 2,000 picks per coach and situation', () => {
    const wrong = new Set<string>();
    let picked = 0;
    for (const mode of ['boxing', 'sword'] as const) for (const coach of coaches) {
      const variants = new VoiceVariants(seeded(coach.length * 31 + mode.length));
      for (const situation of situations) for (let i = 0; i < 2000; i++) {
        const line = variants.pick(coach, situation, undefined, mode);
        if (!line) continue;
        picked++;
        variants.remember(coach, line);
        if (line.mode !== undefined && line.mode !== mode) wrong.add(mode + ' ' + line.id);
      }
    }
    expect(picked).toBeGreaterThan(1_100_000);
    expect([...wrong]).toEqual([]);
  }, 60_000);

  it('keeps the director in the current mode for spoken lines, beats and lengths', () => {
    let mode: GameMode = 'sword';
    const files = new VoiceFiles(new URL('http://localhost/voice/'), vi.fn(async () => new Response('{}')));
    const voice = new CoachVoice(files, 'grok', {...voiceDefaults, voiceEnabled: false},
      new VoiceVariants(seeded(5)), undefined, () => mode);
    const ctx = {currentTime: 0, state: 'suspended', outputLatency: 0};
    voice.attach(ctx as unknown as AudioContext);
    const spoken: VoiceLine[] = [];
    const show = (caption: VoiceCaption) => spoken.push(caption.line);
    for (const next of ['sword', 'boxing', 'sword'] as const) {
      mode = next;
      for (let round = 0; round < 40; round++) for (const situation of situations) {
        ctx.currentTime += 7;voice.update();
        voice.say(situation, {show, priority: 'transition'});
      }
      expect(spoken.length).toBeGreaterThan(1000);
      expect(spoken.filter(line => !lineFits(line, mode)).map(line => line.id)).toEqual([]);
      spoken.length = 0;
    }
    mode = 'sword';
    voice.scheduleBeats([{situation: 'count_go', at: ctx.currentTime + .1, duration: .8}], show);
    ctx.currentTime += .15;voice.update();
    expect(spoken.at(-1)?.situation).toBe('count_go');
    // grok's praise_power lines are all boxing-tagged; sword length comes from sword lines only.
    const swordPower = eligible('grok', 'praise_power', 'sword');
    expect(voice.length('praise_power')).toBe(Math.max(...swordPower.map(line => line.maxSec)));
  });

  it('leaves every situation reachable in sword mode with enough lines', () => {
    for (const coach of coaches) for (const situation of situations) {
      const boxing = eligible(coach, situation, 'boxing'), sword = eligible(coach, situation, 'sword');
      const tagged = boxing.filter(line => line.mode === 'boxing').length;
      if (boxingOnly.has(situation)) {
        expect(boxing, `${coach} ${situation} in boxing`).toEqual([]);
        expect(sword.length, `${coach} ${situation}`).toBeGreaterThanOrEqual(1);
        continue;
      }
      if (swordUnreachable.has(situation)) continue;
      // Never fewer choices than boxing has; a situation that lost lines to the boxing tag keeps at least two.
      expect(sword.length, `${coach} ${situation}`).toBeGreaterThanOrEqual(boxing.length);
      if (tagged) expect(sword.length, `${coach} ${situation}`).toBeGreaterThanOrEqual(2);
      expect(sword.filter(line => line.mode === 'sword').length, `${coach} ${situation}`).toBeGreaterThanOrEqual(tagged);
    }
  });

  it('gives every coach the same sword line counts and keeps the boxing tags off new lines', () => {
    const counts = coaches.map(coach => {
      const per: Record<string, number> = {};
      for (const line of voiceScripts[coach].lines) if (line.mode === 'sword') per[line.situation] = (per[line.situation] ?? 0) + 1;
      return per;
    });
    for (const per of counts) expect(per).toEqual(counts[0]);
    expect(counts[0]).toMatchObject({loading_tip: 6, warn_fast: 2, praise_power: 4, praise_section: 1, perfect_streak: 1,
      miss_streak: 3, sword_direction: 2, mode_sword: 1});
  });
});

describe('sword_direction', () => {
  const slash = (hand: 'L' | 'R'): PlayNote => ({t: 1, b: 2, k: 'slash', hand, dir: 'D', row: 1, col: 0});
  it('counts only the right hand bouncing off a sword target in sword mode', () => {
    expect(directionClang('sword', slash('L'), 'L')).toBe(true);
    expect(directionClang('sword', slash('L'), 'R')).toBe(false);
    expect(directionClang('boxing', slash('L'), 'L')).toBe(false);
    expect(directionClang('sword', {t: 1, b: 2, k: 'squat', len: 0}, 'L')).toBe(false);
    expect(directionClang('sword', undefined, 'L')).toBe(false);
  });

  it('fires on three wrong-direction cuts within ten seconds, then rests', () => {
    expect([directionStreakWindow, directionStreakCooldown]).toEqual([10, 24]);
    const streak = new DirectionStreak();
    expect([0, 6, 10.5, 17].map(t => streak.clang(t))).toEqual([false, false, false, false]);
    streak.reset();
    expect([0, 4, 9].map(t => streak.clang(t))).toEqual([false, false, true]);
    streak.spoken(9);
    expect([12, 14, 16, 20, 30].map(t => streak.clang(t))).toEqual([false, false, false, false, false]);
    expect([33, 34].map(t => streak.clang(t))).toEqual([false, true]);
    // A cue the director could not speak (six-second gap) is retried on the next clang.
    expect(streak.clang(35)).toBe(true);
    streak.spoken(35);
    streak.reset();
    expect([36, 37, 38].map(t => streak.clang(t))).toEqual([false, false, true]);
  });

  it('is spoken only in sword mode', () => {
    for (const mode of ['boxing', 'sword'] as const) {
      const shown: VoiceCaption[] = [];
      const voice = new CoachVoice(new VoiceFiles(new URL('http://localhost/voice/'), vi.fn(async () => new Response('{}'))),
        'claude', voiceDefaults, new VoiceVariants(() => 0), undefined, () => mode);
      voice.attach({currentTime: 10, state: 'suspended'} as unknown as AudioContext);
      expect(voice.say('sword_direction', {show: caption => shown.push(caption)})).toBe(mode === 'sword');
      voice.clear();
      expect(voice.say('mode_sword', {show: caption => shown.push(caption), priority: 'transition'})).toBe(mode === 'sword');
      if (mode === 'sword') expect(shown.map(caption => caption.line.situation)).toEqual(['sword_direction', 'mode_sword']);
    }
  });
});

describe('mode_sword', () => {
  it('is raised only by a switch to dual sword', () => {
    expect(modeSwitchCue('boxing', 'sword')).toBe('mode_sword');
    expect(modeSwitchCue('sword', 'sword')).toBeUndefined();
    expect(modeSwitchCue('sword', 'boxing')).toBeUndefined();
    expect(modeSwitchCue('boxing', 'boxing')).toBeUndefined();
  });

  it('is wired only to the lobby menu mode switch in play', () => {
    const source = readFileSync(new URL('../../app/play.ts', import.meta.url), 'utf8');
    expect(source).toMatch(/selectMode:selectMenuMode/);
    // The load path and the desktop objects menu call selectMode directly and say nothing.
    expect(source.match(/modeSwitchCue\(/g)).toHaveLength(1);
  });
});
