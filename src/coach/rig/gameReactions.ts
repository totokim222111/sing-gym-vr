import type { CoachCue } from '../../game/coachLines';
import type { GameEventMap } from '../../game/events';
import type { Motion } from './clips';
import type { RigAnimator } from './animator';

export const cueMotion: Record<CoachCue, Motion> = {
  welcome: 'greet',
  lobby: 'talk',
  select: 'talk',
  webResult: 'praise',
  loadFail: 'warn',
  rankS: 'cheer',
  rankB: 'praise',
  'fit.height': 'praise',
  start: 'greet',
  combo10: 'cheer',
  combo25: 'cheer',
  combo50: 'cheer',
  misses: 'pout',
  perfects: 'praise',
  half: 'talk',
  ending: 'cheer',
  finish: 'finish',
  'warn.squat': 'warn',
  'warn.weave': 'warn',
  'warn.step': 'warn',
  'warn.guard': 'warn',
  'praise.guard': 'praise',
};
const priority: Record<Motion, number> = {
  talk: 0,
  greet: 1,
  count: 2,
  praise: 2,
  cheer: 3,
  shock: 4,
  pout: 5,
  warn: 6,
  finish: 7,
};
export type Warning = GameEventMap['bodyWarning'] & { side?: 'L' | 'R' };

export class RigReactions {
  private misses = 0;
  constructor(readonly actor: RigAnimator) {}
  reset() {
    this.misses = 0;
    this.actor.reset();
  }
  play(m: Motion, time: number) {
    this.actor.play(m, time, priority[m]);
  }
  cue(cue: CoachCue, time: number) {
    // A same-tick cue can accompany bodyWarning; leave direction with the richer event.
    if (cue.startsWith('warn.')) {
      if (this.actor.motion !== 'warn') this.warning({ kind: cue.slice(5) as Warning['kind'], time });
    } else {
      const signature = cue === 'combo25' ? 'signatureA' : cue === 'combo50' ? 'signatureB' : null;
      if (signature && Object.hasOwn(this.actor.library, signature))
        this.actor.play(signature, time, priority.cheer + 0.5);
      else this.play(cueMotion[cue], time);
    }
  }
  hit(h: GameEventMap['hit']) {
    this.misses = h.grade === 'MISS' ? this.misses + 1 : 0;
    if (this.misses === 3) this.play('pout', h.time);
    if (h.grade === 'PERFECT' && h.streak >= 8 && h.streak % 8 === 0) this.play('praise', h.time);
  }
  warning(w: Warning) {
    this.actor.play(
      'warn',
      w.time,
      priority.warn,
      w.side === 'L' ? -1 : w.side === 'R' ? 1 : 0,
      w.kind === 'squat',
    );
  }
}
