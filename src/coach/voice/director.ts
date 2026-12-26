import { duckMusic, VoiceFiles, VoicePlayback, voiceDuckGain } from './audio';
import { countSituations } from './situations';
import { lineFits, VoiceVariants, voiceScripts, type VoiceLine } from './script';
import type { RigCoachId } from '../rig/selection';
import type { GameMode } from '../../game/types';

export const voiceInterval = 6;
export { readVoiceSettings, voiceDefaults, type VoiceSettings } from './settings';
import { voiceGain, type VoiceSettings } from './settings';

export type VoiceCaption = {
  line: VoiceLine;
  text: string;
  duration: number;
  playing: () => boolean;
  mouth: () => number | null;
  side?: 'L' | 'R';
};
type Cue = {
  show: (caption: VoiceCaption) => void;
  valid?: () => boolean;
  priority?: 'normal' | 'combo' | 'transition' | 'warning';
  /** Latest start and latest end, in AudioContext time. */
  expires?: number;
  deadline?: number;
  side?: 'L' | 'R';
  requireAudio?: boolean;
};
type Spoken = {line: VoiceLine; rank: number; at: number; ends: number; audio?: VoicePlayback; token: number; valid?: Cue['valid']};
type Beat = {situation: string; at: number; duration: number};
type ScheduledBeat = Beat & {line: VoiceLine; audio?: VoicePlayback; show: Cue['show']};
type Deferred = {situation: string; at: number; cue: Cue};
type Observation = {line: VoiceLine; at: number; planned?: number; audioStart?: number; audioEnd?: number;
  onset?: number; deadline?: number; event: 'caption' | 'audio'};
const ranks = {normal: 1, transition: 2, combo: 3, count: 4, warning: 5};

export class CoachVoice {
  private ctx?: AudioContext;
  private music?: AudioParam;
  private coach: RigCoachId;
  private settings: VoiceSettings;
  private active?: Spoken;
  private beats: ScheduledBeat[] = [];
  private deferred: Deferred[] = [];
  private lastNormal = -Infinity;
  private token = 0;
  private warming?: AbortController;
  private warmKey = '';
  constructor(private files: VoiceFiles, coach: RigCoachId, settings: VoiceSettings,
    private variants = new VoiceVariants(), private observe?: (event: Observation) => void,
    /** The game mode being played or chosen; lines tagged for the other mode are never picked. */
    private mode: () => GameMode = () => 'boxing') {
    this.coach = coach;
    this.settings = settings;
    this.files.reset(coach, settings.voiceLanguage);
  }

  attach(ctx: AudioContext, music?: AudioParam) {
    if (this.ctx !== ctx) {this.clear();this.lastNormal = -Infinity;}
    this.ctx = ctx;
    this.music = music;
  }
  get time() { return this.ctx?.currentTime ?? performance.now() / 1000; }
  private get audible() { return this.settings.voiceEnabled && this.settings.voiceVolume > 0; }
  diagnostics() {
    return {...this.files.stats(), current: this.active?.line.id, playing: !!this.active?.audio && this.active.audio.end > this.time};
  }

  configure(coach: RigCoachId, settings: VoiceSettings) {
    if (coach !== this.coach || settings.voiceLanguage !== this.settings.voiceLanguage ||
        settings.voiceEnabled !== this.settings.voiceEnabled || settings.voiceVolume !== this.settings.voiceVolume) this.clear();
    this.coach = coach;
    this.settings = settings;
    this.files.reset(coach, settings.voiceLanguage);
  }

  refreshFiles() {
    this.clear();
    this.files.reset(this.coach, this.settings.voiceLanguage, true);
  }

  preload(situations: readonly string[] = countSituations, signal?: AbortSignal, priority?: RequestPriority, maxDuration?: number) {
    return this.ctx && this.audible ? this.files.preload(this.ctx, this.coach, this.settings.voiceLanguage, situations, signal, priority, maxDuration, this.fits) : Promise.resolve();
  }

  warm(situations: readonly string[], key: string) {
    if (!this.ctx || !this.audible || this.warmKey === key) return;
    this.stopWarm();
    this.warmKey = key;
    this.warming = new AbortController();
    void this.files.warm(this.ctx, this.coach, this.settings.voiceLanguage, situations, this.warming.signal, this.fits);
  }

  stopWarm() {
    this.warming?.abort();
    this.warming = undefined;
    this.warmKey = '';
  }

  modeCaptions(language:VoiceSettings['voiceLanguage']){
    return voiceScripts[this.coach].lines.filter(line=>line.situation==='mode_sword'&&lineFits(line,'sword'))
      .map(line=>line[language]);
  }

  private fits = (line: VoiceLine) => lineFits(line, this.mode());

  length(situation: string, longest = true) {
    const lengths = voiceScripts[this.coach].lines.filter(line => line.situation === situation && this.fits(line))
      .map(line => this.recordedLength(line) ?? line.maxSec);
    return lengths.length ? (longest ? Math.max(...lengths) : Math.min(...lengths)) : 0;
  }

  private recordedLength(line: VoiceLine) {
    return this.files.cached(line)?.duration ?? this.files.recording(this.settings.voiceLanguage, line)?.duration;
  }

  private onset(line: VoiceLine) {
    return this.files.recording(this.settings.voiceLanguage, line)?.onset ?? 0;
  }

  private observeAudio(line: VoiceLine, audio: VoicePlayback, cue: Pick<Cue, 'deadline'>, planned?: number) {
    this.observe?.({line, at: this.time, event: 'audio', planned, audioStart: audio.start,
      audioEnd: audio.end, onset: this.onset(line), deadline: cue.deadline});
  }

  private duck() {
    if (!this.music) return;
    const now = this.time;
    const clips = [this.active?.audio, ...this.beats.map(beat => beat.audio)]
      .filter((clip): clip is VoicePlayback => !!clip && clip.end > now);
    duckMusic(this.music, now, clips.sort((a,b) => a.start - b.start), voiceDuckGain(this.settings.voiceDuck));
  }

  private stopActive() {
    this.active?.audio?.stop();
    this.active = undefined;
  }

  clear() {
    this.stopWarm();
    this.stopActive();
    for (const beat of this.beats) beat.audio?.stop();
    this.beats = [];
    this.deferred = [];
    this.duck();
  }

  private play(buffer: AudioBuffer | undefined, at: number, limit: number, strict: boolean) {
    if (!this.ctx || this.ctx.state !== 'running' || !buffer || !this.audible || limit <= .02) return;
    if (strict && buffer.duration > limit) return;
    return new VoicePlayback(this.ctx, buffer, voiceGain(this.settings), at, Math.min(buffer.duration, limit));
  }

  private present(line: VoiceLine, rank: number, now: number, duration: number, cue: Cue, audio?: VoicePlayback, planned?: number) {
    this.stopActive();
    this.variants.remember(this.coach, line);
    if (rank === ranks.normal || rank === ranks.combo) this.lastNormal = now;
    const active: Spoken = {line, rank, at: now, ends: now + duration, audio, token: ++this.token, valid: cue.valid};
    this.active = active;
    cue.show({line, text: line[this.settings.voiceLanguage], get duration() {return active.ends - now;}, side: cue.side,
      playing: () => this.active === active && this.time < active.ends,
      mouth: () => active.audio ? active.audio.level() : null});
    this.observe?.({line, at: now, planned, event: 'caption'});
    if (audio) this.observeAudio(line, audio, cue, planned);
    return active;
  }

  say(situation: string, cue: Cue) {
    const now = this.time;
    const rank = ranks[cue.priority ?? 'normal'];
    if (this.active?.valid?.() === false) {this.stopActive();this.duck();}
    if (now > (cue.expires ?? Infinity) || now >= (cue.deadline ?? Infinity) || cue.valid?.() === false) return false;
    if (rank === ranks.normal && now - this.lastNormal < voiceInterval) return false;
    const activeLine = this.active;
    if (activeLine && activeLine.ends > now && activeLine.rank >= rank) {
      const audioDone = activeLine.audio && now >= activeLine.audio.end;
      const warningGap = rank === ranks.warning && !activeLine.audio && now >= activeLine.at + .75;
      if (!audioDone && !warningGap) return false;
    }
    if (rank < ranks.count && this.beats.length && this.beats[0].at <= now + .06) return false;
    const nextBeat = this.beats.find(beat => beat.at + beat.duration > now);
    if (rank === ranks.warning && (nextBeat && nextBeat.at <= now ||
        activeLine?.rank === ranks.count && (activeLine.audio?.end ?? activeLine.ends) > now)) return false;
    const nextStart = nextBeat?.audio?.start ?? nextBeat?.at ?? Infinity;
    const limit = Math.min(cue.deadline ?? Infinity, nextStart) - now;
    const strict = cue.deadline !== undefined || !!nextBeat;
    const eligible = (line: VoiceLine) => {
      const length = this.recordedLength(line);
      return (!cue.requireAudio || !!this.files.cached(line)) && (!strict || (length ?? line.maxSec) <= limit);
    };
    const recorded = (line: VoiceLine) => eligible(line) &&
      (!!this.files.recording(this.settings.voiceLanguage, line) || !!this.files.cached(line));
    const mode = this.mode();
    const line = (this.audible ? this.variants.pick(this.coach, situation, recorded, mode) : undefined) ??
      this.variants.pick(this.coach, situation, eligible, mode);
    if (!line || (cue.requireAudio && (!this.audible || this.ctx?.state !== 'running'))) return false;
    const cached = this.files.cached(line);
    const playback = this.play(cached, now, limit, strict);
    if (cue.requireAudio && !playback) return false;
    const visualLimit = (cue.deadline ?? Infinity) - now;
    const subtitleTime = cue.requireAudio && playback ? playback.end - now : Math.min(visualLimit, Math.max(1.4, (playback?.end ?? now) - now + .15,
      Math.min(line.maxSec + .4, line[this.settings.voiceLanguage].length * .08 + .55)));
    const active = this.present(line, rank, now, subtitleTime, cue, playback);
    this.duck();
    if (!cached && this.ctx && this.audible) {
      const ctx = this.ctx, language = this.settings.voiceLanguage;
      void this.files.get(ctx, language, line).then(buffer => {
        const start = this.time;
        if (this.active?.token !== active.token || cue.valid?.() === false ||
            start > Math.min(now + .24, cue.expires ?? Infinity, active.ends)) return;
        active.audio = this.play(buffer, start, Math.min(cue.deadline ?? Infinity, nextStart) - start, strict);
        if (active.audio) {
          active.ends = Math.min(cue.deadline ?? Infinity, Math.max(active.ends, active.audio.end + .15));
          this.observeAudio(line, active.audio, cue);
          this.duck();
        }
      });
    }
    return true;
  }

  defer(situation: string, at: number, cue: Cue & {expires: number}) {
    this.deferred.push({situation, at, cue});
    this.deferred.sort((a,b) => a.at - b.at);
  }

  scheduleBeats(beats: readonly Beat[], show: Cue['show']) {
    for (const beat of this.beats) beat.audio?.stop();
    this.beats = [];
    const now = this.time;
    const latency = this.ctx?.outputLatency ?? 0;
    const picked = beats.flatMap(beat => {
      const line = this.variants.pick(this.coach, beat.situation, undefined, this.mode());
      if (!line || beat.at < now - .06) return [];
      const start = Math.max(now, beat.at - latency - Math.min(.03, this.onset(line)));
      return [{...beat, line, start}];
    });
    for (const [index, beat] of picked.entries()) {
      const end = Math.min(beat.at + beat.duration - latency, picked[index + 1]?.start ?? Infinity);
      const audio = this.play(this.files.cached(beat.line), beat.start, end - beat.start, false);
      this.beats.push({...beat, show, audio});
    }
    this.duck();
  }

  update() {
    const now = this.time;
    if (this.active && (this.active.ends <= now || this.active.valid?.() === false)) {
      this.stopActive();
      this.duck();
    }
    let next: ScheduledBeat | undefined;
    while (this.beats[0]?.at <= now) {
      next?.audio?.stop();
      next = this.beats.shift();
    }
    if (next && now - next.at < Math.min(.25, next.duration) && (this.active?.rank ?? 0) <= ranks.count) {
      this.present(next.line, ranks.count, now, next.at + next.duration - now, {show: next.show}, next.audio, next.at);
    } else next?.audio?.stop();
    if (next) this.duck();
    this.deferred = this.deferred.filter(item => {
      if (now > item.cue.expires! || item.cue.valid?.() === false) return false;
      return now < item.at || !this.say(item.situation, item.cue);
    });
  }
}
