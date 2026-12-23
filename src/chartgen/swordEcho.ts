import type { Hand } from '../game/types';
import type { Return } from './musicEcho';
import type { Span } from './pacing';
import { mirrorMove, type Move, type SwordFlow } from './swordFlow';
import { opposite } from './swordMotion';
import { sameStrike } from './swordScore';

/** One hand takes two strikes in a row only with this much time between them. */
const twice = { easy: 0.45, normal: 0.42, hard: 0.34 } as const;

export interface Step {
  /** The moves to bring back on this strike. */
  moves: readonly Move[];
  /** The hand whose turn it is, or both. Unset: as usual. */
  lead?: Hand;
  both?: boolean;
  /** Leave this weak strike out: the hand is back on its old swing afterwards. */
  skip?: boolean;
}
/** Leaving a strike out stays a breath: at most one in this many seconds. */
const breath = 2;

/**
 * Leads the hands back into the moves of an earlier stretch when its music returns.
 *
 * A hand always swings to and fro, so old moves fit only when both hands come in on the same swing as the first
 * time. If they do not, the mirrored moves may fit. Otherwise one strike brings the hands round: the other hand
 * takes it, or both do, and from there on every move falls into place again.
 */
export class EchoGuide {
  private readonly source: { t: number; move: Move }[];
  private from = 0;
  private flip: boolean;
  private skipped = -Infinity;
  constructor(private readonly flow: SwordFlow, phrase: Span, back: Return) {
    this.source = flow
      .moves(phrase.start - back.lag - sameStrike, phrase.end - back.lag - sameStrike)
      .map(({ t, move }) => ({ t: t + back.lag, move }));
    this.flip = back.flip;
  }

  /** The hands that would come in on the wrong swing, and the moves of this strike, one way round. */
  private view(t: number, flip: boolean) {
    const now: Move[] = [],
      next: Partial<Record<Hand, { t: number; down: boolean }>> = {};
    let later: number | undefined;
    for (let i = this.from; i < this.source.length && !(next.L && next.R && later); i++) {
      const { t: time, move } = this.source[i],
        turned = flip ? mirrorMove(move) : move;
      if (time <= t + sameStrike) now.push(turned);
      else later ??= time;
      next[turned.hand] ??= { t: time, down: turned.down };
    }
    const off = (['L', 'R'] as const).filter((h) => next[h] && !this.flow.inTurn(h, Math.max(t, next[h].t), next[h].down));
    return { now, off, next };
  }

  /** `accent`: a strike on the beat, with room for both hands. `weak`: one the music can do without. */
  step(t: number, accent: boolean, weak: boolean): Step {
    while (this.from < this.source.length && this.source[this.from].t < t - sameStrike) this.from++;
    let view = this.view(t, this.flip);
    if (view.off.length) {
      const other = this.view(t, !this.flip);
      if (!other.off.length) {
        this.flip = !this.flip;
        view = other;
      }
    }
    const { now, off } = view;
    if (!now.length) return { moves: [] };
    if (!off.length) return { moves: now, lead: now.length === 1 ? now[0].hand : undefined, both: now.length > 1 };
    const inTurn = now.filter((m) => !off.includes(m.hand));
    // A hand that is off gains a strike on an accent, or gives one up where both would strike.
    if (now.length > 1) return { moves: inTurn, lead: inTurn[0]?.hand, both: false };
    const [{ hand }] = now;
    if (off.length === 1) {
      if (!inTurn.length && weak && t - this.skipped >= breath) {
        this.skipped = t;
        return { moves: [], skip: true };
      }
      return inTurn.length && accent ? { moves: inTurn, both: true } : { moves: inTurn, lead: hand };
    }
    // With both off, one strike by the other hand sets both right.
    const spare = opposite(hand),
      again = this.source.slice(this.from).find((s) => s.t > t + sameStrike && (this.flip ? opposite(s.move.hand) : s.move.hand) === spare),
      gap = twice[this.flow.d];
    if (this.flow.idle(spare, t) >= gap && (again?.t ?? Infinity) - t >= gap) return { moves: [], lead: spare };
    return accent ? { moves: [], both: true } : { moves: [], lead: hand };
  }
}
