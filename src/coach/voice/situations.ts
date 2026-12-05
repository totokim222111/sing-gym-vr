import type { HitEvent } from '../../game/events';
import type { BodyNote, GameMode, Hand, PlayChart as Chart, PlayNote } from '../../game/types';
import { workoutDay, type Progress } from '../../progress';

export const countSituations = ['count_ready', 'count_3', 'count_2', 'count_1', 'count_go'];

/** `mode_sword` is said once when the player switches the lobby mode to dual sword (not on load, not sword→sword). */
export function modeSwitchCue(previous: GameMode, next: GameMode) {
  return previous !== 'sword' && next === 'sword' ? 'mode_sword' : undefined;
}

/** A clang counts as a wrong-direction cut when the right hand's blade bounced off a sword target. */
export function directionClang(mode: GameMode, note: PlayNote | undefined, hand: Hand) {
  return mode === 'sword' && note?.k === 'slash' && note.hand === hand;
}

/** Three wrong-direction cuts within 10 s raise `sword_direction`; after it is spoken it rests for 24 s,
 *  the same cooldown as `perfect_streak` and `praise_power`. Times are song seconds. */
export const directionStreakWindow = 10, directionStreakCooldown = 24;
export class DirectionStreak {
  private times: number[] = [];
  private spokenAt = -Infinity;
  /** Record one wrong-direction clang; true when the cue should be tried now. */
  clang(time: number) {
    this.times = this.times.filter(at => time - at <= directionStreakWindow);
    this.times.push(time);
    return this.times.length >= 3 && time - this.spokenAt >= directionStreakCooldown;
  }
  spoken(time: number) { this.spokenAt = time; this.times = []; }
  reset() { this.times = []; this.spokenAt = -Infinity; }
}

export function greeting(progress: Progress, date = new Date()) {
  if (!progress.recent.length && !progress.updatedAt && !progress.lifetime.seconds) return 'greet_first';
  const today = workoutDay(date);
  const latest = Math.max(...progress.recent.slice(0, 1).map(run => workoutDay(new Date(run.createdAt))),
    ...Object.keys(progress.workoutSecondsByDay).map(Number));
  if (today - latest >= 7 && Number.isFinite(latest)) return 'greet_longtime';
  const days = progress.workoutSecondsByDay;
  const last = days[today] ? today : today - 1;
  if (days[last] && days[last - 1] && days[last - 2]) return 'greet_streak';
  return 'greet_return';
}

export function greetingTime(date = new Date()) {
  const hour = date.getHours();
  return hour < 5 || hour >= 22 ? 'greet_night' : hour < 11 ? 'greet_morning' : hour < 18 ? 'greet_day' : 'greet_evening';
}

export function bodySituation(note: BodyNote) {
  const side = note.k === 'step' ? note.side : note.k === 'weave' ? (note.dir === 'LR' ? 'R' : 'L') : undefined;
  return {situation: 'warn_' + note.k + (side === 'L' ? '_left' : side === 'R' ? '_right' : ''), side};
}

type ChartCue = {situation: string; at: number; arrival?: number; side?: 'L' | 'R'; section?: Section};
type Section = {start: number; end: number; judged: number; succeeded: number; expected: number};

/** Derive dense passages from the selected difficulty, including guard repetitions. */
function denseSections(chart: Chart): Section[] {
  const seconds = Math.ceil(chart.duration);
  const prefix = new Float64Array(seconds + 1);
  for (const note of chart.notes) {
    for (let i = 0; i < (note.k === 'guard' ? note.count : 1); i++) {
      const t = note.t + (note.k === 'guard' ? i * note.interval : 0);
      if (t >= 0 && t < seconds) prefix[Math.floor(t) + 1]++;
    }
  }
  for (let i = 1; i <= seconds; i++) prefix[i] += prefix[i - 1];
  const span = 6, threshold = Math.max(10, prefix[seconds] / chart.duration * span * 1.19);
  const passages: Section[] = [];
  for (let start = 4; start + span <= seconds - 2; start++) {
    const units = prefix[start + span] - prefix[start];
    const previous = prefix[start] - prefix[Math.max(0, start - 4)];
    if (units < threshold || units / span < previous / 4 * 1.12) continue;
    passages.push({start, end: start + span, judged: 0, succeeded: 0, expected: units});
    start += 17;
  }
  return passages;
}

export const warningClearance = .5;
const warningSchedulingMargin = .1;
export class WorkoutVoiceCues {
  private cues: ChartCue[] = [];
  private sections: Section[];
  private cursor = 0;
  constructor(private chart: Chart) {
    this.sections = denseSections(chart);
    for (const note of chart.notes) if (note.k !== 'punch'&&note.k!=='slash') {
      this.cues.push({...bodySituation(note), at: note.t, arrival: note.t});
    }
    for (const section of this.sections) {
      this.cues.push(
        {situation: 'warn_fast', at: section.start, arrival: section.start},
        {situation: 'chorus', at: section.start},
        {situation: 'praise_section', at: section.end + .4, section},
      );
    }
    this.cues.push(
      {situation: 'halfway', at: chart.duration * .5},
      {situation: 'last_spurt', at: Math.max(chart.duration * .7, chart.duration - 10)},
    );
    this.cues.sort((a,b) => a.at - b.at);
  }

  planWarnings(length: (situation: string) => number) {
    for (const cue of this.cues) if (cue.arrival !== undefined)
      cue.at = cue.arrival - warningClearance - warningSchedulingMargin - length(cue.situation);
    this.cues.sort((a,b) => a.at - b.at);
  }

  upcoming(from: number, until: number) {
    return this.cues.filter(cue => (cue.arrival ?? cue.at) >= from && (cue.arrival ?? cue.at) <= until)
      .map(cue => cue.situation);
  }

  hit(event: HitEvent) {
    const note = this.chart.notes[event.index];
    if (!note) return;
    // Judge section membership by the chart timestamp, plus guard pulse position within its sequence.
    const t = note.k === 'guard' ? this.guardTime(event.index, note) : note.t;
    const section = this.sections.find(s => t >= s.start && t < s.end);
    if (section) {
      section.judged++;
      if (event.grade !== 'MISS') section.succeeded++;
    }
  }

  private guardHits = new Map<number, number>();
  private guardTime(index: number, note: Extract<BodyNote, {k:'guard'}>) {
    const hit = this.guardHits.get(index) ?? 0;
    this.guardHits.set(index, hit + 1);
    return note.t + hit * note.interval;
  }

  advance(time: number, emit: (cue: ChartCue) => void) {
    while (this.cursor < this.cues.length && this.cues[this.cursor].at <= time) {
      const cue = this.cues[this.cursor++];
      if (time > (cue.arrival === undefined ? cue.at + .4 : cue.arrival - warningClearance)) continue;
      const section = cue.section;
      if (section && section.succeeded / Math.max(section.expected, section.judged) < .9) continue;
      emit(cue);
    }
  }
}
