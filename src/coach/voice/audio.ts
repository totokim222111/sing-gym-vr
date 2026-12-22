import { voiceScripts, type VoiceLanguage, type VoiceLine } from './script';
import type { RigCoachId } from '../rig/selection';

type Recording = {path: string; duration?: number; onset?: number; bytes?: number};
type VoiceIndex = Record<VoiceLanguage, Record<string, Recording | string>>;
const earlyBudget = 800_000;
const idle = () => new Promise<void>(resolve => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), {timeout: 200});
  else setTimeout(resolve, 25);
});
import { voiceDuckGain } from './settings';
export { voiceDuckGain } from './settings';
const cacheLimit = 32 * 1024 * 1024;
const pcmBytes = (buffer: AudioBuffer) => buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;

export class VoiceFiles {
  private index?: Promise<VoiceIndex>;
  private entries: VoiceIndex = {ko: {}, en: {}};
  private pending = new Map<string, Promise<AudioBuffer | undefined>>();
  private decoded = new Map<string, {buffer: AudioBuffer; priority: number}>();
  private controller = new AbortController();
  private bytes = 0;
  private scope = '';
  constructor(private base: URL, private request = globalThis.fetch.bind(globalThis)) {}

  reset(coach: RigCoachId, language: VoiceLanguage, force = false) {
    const scope = coach + '/' + language;
    if (!force && scope === this.scope) return;
    this.scope = scope;
    this.controller.abort();
    this.controller = new AbortController();
    this.decoded.clear();
    this.pending.clear();
    this.bytes = 0;
    if (force) {this.index = undefined;this.entries = {ko: {}, en: {}};}
  }

  stats() {
    return {files: this.decoded.size, bytes: this.bytes, pending: this.pending.size};
  }

  cached(line: VoiceLine) { return this.decoded.get(line.id)?.buffer; }

  recording(language: VoiceLanguage, line: VoiceLine): Recording | undefined {
    const value = this.entries[language]?.[line.id];
    return typeof value === 'string' ? {path: value} : value;
  }

  private manifest(): Promise<VoiceIndex> {
    if (this.index) return this.index;
    const request = this.request(new URL('index.json', this.base), {cache: 'no-cache', signal: AbortSignal.timeout(5000)})
      .then(async response => response.ok ? await response.json() as VoiceIndex : undefined)
      .then(index => index ?? {ko: {}, en: {}}).catch(() => ({ko: {}, en: {}}))
      .then(index => {if (this.index === request) this.entries = index; return index;});
    return this.index = request;
  }

  get(ctx: AudioContext, language: VoiceLanguage, line: VoiceLine, priority: RequestPriority = 'auto') {
    const cached = this.decoded.get(line.id);
    if (cached) {
      this.decoded.delete(line.id);
      this.decoded.set(line.id, cached);
      return Promise.resolve(cached.buffer);
    }
    const existing = this.pending.get(line.id);
    if (existing) return existing;
    const {signal} = this.controller;
    const job = (async () => {
      await this.manifest();
      const recording = this.recording(language, line);
      if (!recording || signal.aborted) return;
      const response = await this.request(new URL(recording.path, this.base), {
        priority, signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      });
      if (!response.ok) return;
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (signal.aborted) return;
      const size = pcmBytes(buffer);
      if (size > cacheLimit) return;
      while (this.bytes + size > cacheLimit) {
        const entries = [...this.decoded];
        const victim = entries.find(([, entry]) => entry.priority !== 1) ??
          entries.find(([id]) => !id.includes('-count_')) ?? entries[0];
        if (!victim) break;
        this.decoded.delete(victim[0]);
        this.bytes -= pcmBytes(victim[1].buffer);
      }
      this.decoded.set(line.id, {buffer, priority: line.priority});
      this.bytes += size;
      return buffer;
    })().catch(() => undefined).finally(() => {
      if (!signal.aborted) this.pending.delete(line.id);
    });
    this.pending.set(line.id, job);
    return job;
  }

  async preload(ctx: AudioContext, coach: RigCoachId, language: VoiceLanguage, situations: readonly string[], signal?: AbortSignal, priority: RequestPriority = 'high', maxDuration = Infinity,
    accept: (line: VoiceLine) => boolean = () => true) {
    const scope = this.controller.signal;
    await this.manifest();
    const lines: VoiceLine[] = [];
    let bytes = 0;
    for (const situation of new Set(situations)) {
      for (const line of voiceScripts[coach].lines.filter(line => line.situation === situation && accept(line))) {
        const recording = this.recording(language, line);
        if (!recording || this.cached(line) || (recording.duration ?? line.maxSec) > maxDuration) continue;
        const size = recording.bytes ?? line.maxSec * 96000;
        if (bytes + size > earlyBudget) continue;
        bytes += size;
        lines.push(line);
      }
    }
    let next = 0;
    await Promise.all(Array.from({length: Math.min(3, lines.length)}, async () => {
      while (!scope.aborted && !signal?.aborted && next < lines.length) {
        await this.get(ctx, language, lines[next++], priority);
      }
    }));
  }

  async warm(ctx: AudioContext, coach: RigCoachId, language: VoiceLanguage, situations: readonly string[], signal: AbortSignal,
    accept: (line: VoiceLine) => boolean = () => true) {
    const scope = this.controller.signal;
    await this.manifest();
    // Give each situation one cached variant before filling in alternatives.
    const groups = [...new Set(situations)].map(situation =>
      voiceScripts[coach].lines.filter(line => line.situation === situation && accept(line) && this.recording(language, line)));
    const passes = Math.max(0, ...groups.map(group => group.length));
    for (let pass = 0; pass < passes; pass++) for (const group of groups) {
      const line = group[pass];
      if (!line || this.cached(line)) continue;
      if (signal.aborted || scope.aborted || this.bytes >= cacheLimit - 1_000_000) return;
      await idle();
      if (signal.aborted || scope.aborted) return;
      await this.get(ctx, language, line, 'low');
    }
  }
}

/** Schedule the attack and release on the same clock as the source. */
export function duckMusic(gain: AudioParam, now: number, spans: readonly {start: number; end: number}[], depth = voiceDuckGain()) {
  gain.cancelAndHoldAtTime(now);
  if (!spans.length) {
    gain.linearRampToValueAtTime(1, now + .12);
    return;
  }
  const merged: {start: number; end: number}[] = [];
  for (const span of spans) {
    const prior = merged.at(-1);
    if (prior && span.start < prior.end + .15) prior.end = Math.max(prior.end, span.end);
    else merged.push({...span});
  }
  if (merged[0].start > now + .06) gain.linearRampToValueAtTime(1, now + .04);
  for (const {start, end} of merged) {
    const begins = Math.max(now, start);
    if (start > now + .03) gain.setValueAtTime(1, start - .03);
    gain.linearRampToValueAtTime(depth, Math.max(begins, now + .012));
    gain.setValueAtTime(depth, Math.max(end, now + .012));
    gain.linearRampToValueAtTime(1, Math.max(end, now + .012) + .12);
  }
}

/** About four pitch periods of a voice. A shorter window follows each glottal
 * pulse and makes the mouth tremble. */
export const voiceWindow = 1024;
/** 0-1 for the lips. The shipped lines peak near an RMS of 0.28. */
export function voiceLevel(samples: Float32Array) {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.6);
}

export class VoicePlayback {
  private source: AudioBufferSourceNode;
  private analyser: AnalyserNode;
  private gain: GainNode;
  private samples = new Float32Array(voiceWindow);
  private ended = false;
  readonly end: number;
  constructor(private ctx: AudioContext, buffer: AudioBuffer, volume: number, readonly start: number, duration: number) {
    this.end = start + duration;
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = this.samples.length;
    this.gain = ctx.createGain();
    this.gain.gain.value = volume;
    this.source.connect(this.analyser).connect(this.gain).connect(ctx.destination);
    this.source.onended = () => this.disconnect();
    if (duration < buffer.duration - .005) {
      this.gain.gain.setValueAtTime(volume, this.end - .005);
      this.gain.gain.linearRampToValueAtTime(0, this.end);
    }
    this.source.start(start, 0, duration);
  }

  private disconnect() {
    this.ended = true;
    this.source.disconnect();
    this.analyser.disconnect();
    this.gain.disconnect();
  }

  stop() {
    if (this.ended) return;
    this.source.stop();
    this.disconnect();
  }

  level() {
    if (this.ended || this.ctx.currentTime < this.start || this.ctx.currentTime >= this.end) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    return voiceLevel(this.samples);
  }
}
