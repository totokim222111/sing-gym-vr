import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {CoachVoice, voiceDefaults, type VoiceCaption} from './director';
import type {VoiceFiles} from './audio';
import {voiceScripts, VoiceVariants, type VoiceLanguage, type VoiceLine} from './script';
import type {RigCoachId} from '../rig/selection';
import manifest from '../../../public/voice/index.json';

// Boxing mode must speak exactly as it did before lines learned their mode. The fixture was written by
// this test from the scripts and director as they stood before the sword lines were added
// (VOICE_SEQUENCE_WRITE=1 rewrites it; do that only for an intended change to boxing speech).
const fixturePath = new URL('./boxingSequence.fixture.json', import.meta.url);
const coaches: RigCoachId[] = ['chatjip', 'gemhwang', 'claude', 'grok', 'deepseek'];

function seeded(seed: number) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function stubFiles() {
  const index = manifest as unknown as Record<VoiceLanguage, Record<string, {path: string; duration?: number; onset?: number}>>;
  return {
    reset() {}, stats: () => ({}), cached: () => undefined,
    recording: (language: VoiceLanguage, line: VoiceLine) => index[language]?.[line.id],
    get: () => Promise.resolve(undefined), preload: () => Promise.resolve(), warm: () => Promise.resolve(),
  } as unknown as VoiceFiles;
}

function session(coach: RigCoachId, situations: string[], audible: boolean) {
  const spoken: string[] = [];
  const show = (caption: VoiceCaption) => spoken.push(caption.line.id);
  const voice = new CoachVoice(stubFiles(), coach, {...voiceDefaults, voiceEnabled: audible},
    new VoiceVariants(seeded(20261202)), undefined, () => 'boxing');
  const ctx = {currentTime: 0, state: 'suspended', outputLatency: 0};
  voice.attach(ctx as unknown as AudioContext);
  const at = (t: number) => {ctx.currentTime = t;voice.update();};
  let t = 0;
  for (let round = 0; round < 4; round++) for (const situation of situations) {
    t += 6.5;at(t);
    if (situation.startsWith('count_')) {
      voice.scheduleBeats([{situation, at: t + .1, duration: .8}], show);
      at(t + .15);
    } else if (situation.startsWith('warn_')) {
      voice.say(situation, {show, priority: 'warning', deadline: t + 1.5});
      spoken.push('len:' + voice.length(situation, false) + '/' + voice.length(situation));
    } else if (situation.startsWith('combo_')) {
      voice.say(situation, {show, priority: 'combo'});
    } else if (round % 2) {
      voice.defer(situation, t + .2, {show, priority: 'transition', expires: t + 1});
      at(t + .3);
    } else voice.say(situation, {show});
  }
  return spoken;
}

function picks(coach: RigCoachId, situations: string[]) {
  const variants = new VoiceVariants(seeded(7)), hash = createHash('sha256');
  for (const situation of situations) for (let i = 0; i < 400; i++) {
    const line = variants.pick(coach, situation, undefined, 'boxing');
    if (line) variants.remember(coach, line);
    hash.update((line?.id ?? '-') + ';');
  }
  return hash.digest('hex');
}

it('keeps the boxing speech sequence identical for a fixed seed', () => {
  const write = !!process.env.VOICE_SEQUENCE_WRITE || !existsSync(fixturePath);
  const before = write ? undefined : JSON.parse(readFileSync(fixturePath, 'utf8')) as {
    situations: string[]; sessions: Record<string, {audible: string[]; silent: string[]; picks: string}>};
  const situations = before?.situations ??
    [...new Set(voiceScripts.chatjip.lines.map(line => line.situation))];
  const sessions = Object.fromEntries(coaches.map(coach => [coach, {
    audible: session(coach, situations, true), silent: session(coach, situations, false), picks: picks(coach, situations),
  }]));
  if (write) {
    writeFileSync(fixturePath, JSON.stringify({situations, sessions}, null, 1) + '\n');
    return;
  }
  for (const coach of coaches) {
    expect(sessions[coach].audible.length).toBeGreaterThan(150);
    expect(sessions[coach]).toEqual(before!.sessions[coach]);
  }
});
