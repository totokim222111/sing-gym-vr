import { timing } from '../flow/tuning';
type Section = { t: number; type: string; energy: number };
export const PREVIEW_LENGTH = 24;
export const PREVIEW_DELAY = .3;
const FADE = timing.previewFade;
const VOLUME = .55;
const ramp = (value: number) => Math.max(0, Math.min(1, value));

export function previewStart(duration: number, sections: readonly Section[] = []) {
  const fallback = Math.max(0, Math.min(duration - PREVIEW_LENGTH, duration * .35));
  const valid = sections.filter(s => Number.isFinite(s.t) && s.t >= 0 && s.t + PREVIEW_LENGTH <= duration);
  const chorus = valid.filter(s => s.type.toLowerCase() === 'chorus').sort((a, b) => Math.abs(a.t - fallback) - Math.abs(b.t - fallback))[0];
  if (chorus) return chorus.t;
  const reference = valid.filter(s => s.t <= fallback).sort((a, b) => b.t - a.t)[0];
  const high = valid.filter(s => s.type === 'high' && s.t >= duration * .2 && s.t <= duration * .8 &&
    s.energy >= Math.max(.7, (reference?.energy ?? 0) + .12)).sort((a, b) => b.energy - a.energy)[0];
  return high?.t ?? fallback;
}

type Request = { songId: string; url: string; begin: number; due: number };
type Voice = {
  audio: HTMLAudioElement;
  request?: Request;
  until?: number;
  startedAt?: number;
  fadeAt?: number;
  gain: number;
  fadeFrom: number;
  blocked: boolean;
};

export class SongPreview {
  private current: Voice;
  private outgoing: Voice;
  private pending?: Request;
  volumeScale = 1;
  voiceScale = 1;

  constructor(makeAudio = () => new Audio(), private clock = () => performance.now() / 1000) {
    const makeVoice = (): Voice => {
      const audio = makeAudio();
      audio.preload = 'none';
      audio.volume = 0;
      return { audio, gain: 0, fadeFrom: 0, blocked: false };
    };
    this.current = makeVoice();
    this.outgoing = makeVoice();
  }

  get songId() {
    return this.pending?.songId ?? (this.current.fadeAt === undefined ? this.current.request?.songId : undefined);
  }
  get engaged() { return !!(this.pending || this.current.request || this.outgoing.request); }

  queue(songId: string, url: string, begin: number, requestedAt = this.clock()) {
    this.pending = { songId, url, begin, due: requestedAt + PREVIEW_DELAY };
  }

  cancelPending() { this.pending = undefined; }

  unlock() {
    if (this.current.blocked) this.play(this.current);
  }

  update(time = this.clock()) {
    if (this.pending && time >= this.pending.due) {
      const request = this.pending;
      this.pending = undefined;
      this.start(request);
    }
    const voice = this.current;
    this.updateVoice(voice, time);
    if (voice.startedAt !== undefined && this.outgoing.fadeAt === undefined) this.fade(this.outgoing, time);
    this.updateVoice(this.outgoing, time);
  }

  stop(immediate = false) {
    this.pending = undefined;
    const time = this.clock();
    if (immediate) {
      this.clear(this.current);
      this.clear(this.outgoing);
    } else {
      this.fade(this.current, time);
      this.fade(this.outgoing, time);
    }
  }

  private start(request: Request) {
    if (this.outgoing.request?.songId === request.songId && this.outgoing.fadeAt === undefined) {
      this.clear(this.current);
      const spare = this.current;
      this.current = this.outgoing;
      this.outgoing = spare;
      return;
    }
    if (this.current.gain > 0 && !this.current.audio.paused) {
      this.clear(this.outgoing);
      const spare = this.outgoing;
      this.outgoing = this.current;
      this.current = spare;
    } else this.clear(this.current);

    const voice = this.current;
    voice.request = request;
    voice.audio.src = request.url;
    this.play(voice);
  }

  private play(voice: Voice) {
    const request = voice.request;
    voice.blocked = false;
    void voice.audio.play().catch(error => {
      if (voice.request === request) voice.blocked = error.name === 'NotAllowedError';
    });
  }

  private updateVoice(voice: Voice, time: number) {
    if (!voice.request) return;
    const { audio } = voice;
    if (audio.error || audio.ended || (voice.until !== undefined && audio.currentTime >= voice.until)) {
      this.clear(voice);
      return;
    }
    if (voice.fadeAt !== undefined) {
      voice.gain = voice.fadeFrom * ramp(1 - (time - voice.fadeAt) / FADE);
      if (time >= voice.fadeAt + FADE) {
        this.clear(voice);
        return;
      }
    } else if (voice.until === undefined) {
      if (audio.readyState < 1 || !Number.isFinite(audio.duration)) return;
      const begin = Math.max(0, Math.min(voice.request.begin, audio.duration - PREVIEW_LENGTH));
      voice.until = Math.min(begin + PREVIEW_LENGTH, audio.duration);
      audio.currentTime = begin;
    }
    if (voice.fadeAt === undefined && !audio.paused && !audio.seeking && audio.readyState >= 2 && voice.until !== undefined) {
      voice.startedAt ??= time;
      voice.gain = ramp(Math.min((time - voice.startedAt) / FADE, (voice.until - audio.currentTime) / FADE));
    }
    audio.volume = ramp(VOLUME * voice.gain * this.volumeScale * this.voiceScale);
  }

  private fade(voice: Voice, time: number) {
    if (!voice.request || voice.fadeAt !== undefined) return;
    if (voice.gain === 0 || voice.audio.paused) {
      this.clear(voice);
      return;
    }
    voice.fadeFrom = voice.gain;
    voice.fadeAt = time;
  }

  private clear(voice: Voice) {
    if (!voice.request) return;
    voice.request = voice.until = voice.startedAt = voice.fadeAt = undefined;
    voice.gain = voice.fadeFrom = 0;
    voice.blocked = false;
    voice.audio.pause();
    voice.audio.volume = 0;
    voice.audio.removeAttribute('src');
    voice.audio.load();
  }
}
