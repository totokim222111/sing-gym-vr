import type { CutDirection, Hand, SlashNote } from '../game/types';
import type { Difficulty } from '../songs/library';
import type { SwordLimits, SwordPatternSet } from './settings';
import {
  armsClear, armWindow, bladeClear, bodyAllows, compass, handReaches, handRest, opposite, reachable, sameSpot,
  sameSpotWindow, stackWindow, travel, turnAngle, type Family, type SwordBody,
} from './swordMotion';

/**
 * How a player with two blades really moves: each hand swings down, then comes back up from where the
 * last swing ended. A target therefore stands where its swing passes — down cuts in the bottom row, up
 * cuts above or outside them — and both hands work side by side, not in front of the face.
 *
 * Swings are written for the right hand: column 1 is its inner lane, 2 the outer one, −1 one lane across
 * the middle. The left hand mirrors them. The three weights are easy, normal and hard (0 = not used, except
 * when a dodge forces both hands to one side).
 */
type Weights = readonly [number, number, number];
export interface Swing { dir: CutDirection; col: -1 | 1 | 2; row: 0 | 1 | 2; w: Weights }
const swing = (dir: CutDirection, col: Swing['col'], row: Swing['row'], ...w: Weights): Swing => ({ dir, col, row, w });
/** Down swings, palm leading: the start of a phrase and every strong beat. */
export const forehand: readonly Swing[] = [
  swing('D', 1, 0, 14, 12, 11), swing('D', 2, 0, 11, 9, 8), swing('D', 2, 1, 5, 2.2, 1.6),
  swing('DL', 1, 0, 0, 4, 4), swing('DL', -1, 0, 0, 3.4, 6), swing('DR', 2, 0, 0, 6, 6.5), swing('DR', 2, 1, 0, 2.2, 2.6),
  swing('D', -1, 0, 0, 1.2, 3.4), swing('L', 1, 0, 1.8, 1.2, 1), swing('L', 2, 1, 1.6, 1, .9), swing('L', -1, 0, 0, .3, .7),
  swing('L', 2, 0, .4, .3, .3), swing('any', 1, 0, .4, .5, .6), swing('any', 2, 0, .3, .3, .4),
];
/** Return swings, back of the hand leading. */
export const backhand: readonly Swing[] = [
  swing('U', 1, 0, 5, 4, 3.8), swing('U', 2, 0, 5, 3.4, 3.2), swing('U', 2, 1, 8, 6, 5), swing('U', 1, 2, 7, 7, 6.5),
  swing('U', 2, 2, 6, 4.6, 4.2), swing('UR', 2, 1, 0, 7, 8), swing('UR', 2, 2, 0, 3.4, 3.8), swing('UR', 1, 2, 0, .7, .9),
  swing('R', 2, 1, 7, 7, 7.5), swing('R', 2, 0, 1.8, 1.2, 1.2), swing('R', 1, 0, .3, .2, .2), swing('U', -1, 0, 0, .7, 1.8),
  swing('U', -1, 2, 0, .5, 1.8), swing('UL', -1, 2, 0, .6, 1.8), swing('UL', 1, 2, 0, 1.4, 2),
  swing('any', 1, 0, .4, .5, .6), swing('any', 2, 0, .3, .3, .4),
];
const key = (dir: CutDirection, col: number, row: number) => `${dir}${col},${row}`;
/** What each phrase pattern favours. A missing swing keeps its base weight. */
const themes: Partial<Record<Family, Record<string, number>>> = {
  arcs: { 'DL-1,0': 4, 'DL1,0': 3, 'DR2,0': 2.6, 'DR2,1': 2, 'UR2,1': 3, 'UR2,2': 2.6, 'UL1,2': 2.4, 'UR1,2': 2 },
  jumps: { 'U1,2': 3, 'U2,2': 3.4, 'UR2,2': 2.2, 'D2,0': 2, 'DR2,0': 1.8, 'U1,0': .3, 'U2,0': .4 },
  sweeps: { 'R2,1': 5, 'R2,0': 3, 'L1,0': 5, 'L-1,0': 3, 'L2,1': 2, 'DL1,0': 1.6, 'U1,0': .4, 'U1,2': .5 },
  crossovers: { 'D-1,0': 5, 'DL-1,0': 3.4, 'U-1,0': 3, 'U-1,2': 3, 'UL-1,2': 2, 'D2,0': 1.4 },
  rolls: { 'D1,0': 1.6, 'U1,0': 2.6, 'D2,0': 1.3, 'U2,0': 2, 'any1,0': 2, 'any2,0': 1.6, 'U1,2': .25, 'U2,2': .15,
    'UR2,2': .1, 'R2,1': .2, 'DL-1,0': .3, 'D-1,0': .3, 'L1,0': .1, 'L-1,0': 0 },
};
/** Both hands on one beat, each in its own frame. The first group starts a bar, the second comes back up. */
interface Pair { l: Omit<Swing, 'w'>; r: Omit<Swing, 'w'>; down: readonly [boolean, boolean]; w: Weights }
const both = (dir: CutDirection, col: Swing['col'], row: Swing['row'], down: boolean, ...w: Weights): Pair =>
  ({ l: { dir, col, row }, r: { dir, col, row }, down: [down, down], w });
const split = (l: [CutDirection, Swing['col'], Swing['row']], r: [CutDirection, Swing['col'], Swing['row']],
  down: readonly [boolean, boolean], ...w: Weights): Pair[] => [
  { l: { dir: l[0], col: l[1], row: l[2] }, r: { dir: r[0], col: r[1], row: r[2] }, down, w },
  { l: { dir: r[0], col: r[1], row: r[2] }, r: { dir: l[0], col: l[1], row: l[2] }, down: [down[1], down[0]], w },
];
export const pairs: readonly Pair[] = [
  both('D', 1, 0, true, 12, 11, 11), both('D', 2, 0, true, 6, 4.5, 4), both('DR', 2, 0, true, 0, 6, 6.5), both('DR', 2, 1, true, 0, 1, 1.4),
  both('D', 2, 1, true, 2, .6, .4),
  ...split(['D', 1, 0], ['D', 2, 0], [true, true], 0, 1.4, 1.8), ...split(['DL', -1, 0], ['DR', 2, 1], [true, true], 0, .4, 1.2),
  both('U', 1, 2, false, 6, 6, 5.5), both('U', 1, 0, false, 4, 4, 4), both('R', 2, 1, false, 7, 7, 7.5), both('U', 2, 1, false, 4, 2.4, 2),
  both('UR', 2, 1, false, 0, 5, 5.4), both('UR', 2, 2, false, 0, 3.6, 4), both('U', 2, 2, false, 3, 2.4, 2.2),
  ...split(['U', 1, 2], ['U', 2, 2], [false, false], 0, .8, 1),
  ...split(['D', 1, 0], ['U', 1, 2], [true, false], .8, 1.4, 1.6), ...split(['D', 1, 0], ['U', 2, 1], [true, false], .8, 1.2, 1.2),
  ...split(['D', 2, 0], ['UR', 2, 1], [true, false], 0, .6, .8),
];

const mirrored: Record<CutDirection, CutDirection> =
  { U: 'U', D: 'D', L: 'R', R: 'L', UL: 'UR', UR: 'UL', DL: 'DR', DR: 'DL', any: 'any' };
/** The same move made by the other hand. */
export const mirrorMove = (m: Move): Move => ({ hand: opposite(m.hand), col: -m.col as Move['col'], row: m.row, dir: mirrored[m.dir], down: m.down });
/** A swing as this hand's cut, and a cut in the hand's own frame. */
export const cutFor = (hand: Hand, s: Pick<Swing, 'dir' | 'col' | 'row'>) => hand === 'R'
  ? { col: s.col as SlashNote['col'], row: s.row, dir: s.dir } : { col: -s.col as SlashNote['col'], row: s.row, dir: mirrored[s.dir] };
export const ownFrame = (n: Pick<SlashNote, 'hand' | 'col' | 'row' | 'dir'>) => n.hand === 'R'
  ? { dir: n.dir, col: n.col, row: n.row } : { dir: mirrored[n.dir], col: -n.col, row: n.row };
const downSwings = new Set<CutDirection>(['D', 'DL', 'DR', 'L']);
/** Whether a cut is a down swing for its hand; undefined for free cuts. */
export const isDown = (n: Pick<SlashNote, 'hand' | 'col' | 'row' | 'dir'>) =>
  n.dir === 'any' ? undefined : downSwings.has(ownFrame(n).dir);

export interface FlowSlot {
  t: number;
  b: number;
  /** 0 low or kick, 1 middle, 2 high or hat. */
  high: number;
  energy: number;
  /** The first beat of a bar: a rested hand starts here with a down swing. */
  strong?: boolean;
  /** Single strikes left before the next strike of both hands, this one included. */
  untilPair?: number;
  family?: Family;
  mirror?: boolean;
  /** The next strike time, to leave both hands free after a double. */
  next?: number;
  /** An authored position and movement to stay close to (derived levels of imported maps). */
  hint?: { lane: number; row: number; move: CutDirection };
  /** The cuts made here the last time this music played. */
  echo?: readonly Move[];
}
/** A cut without its time, and which of the hand's two swings makes it. */
export interface Move extends Pick<SlashNote, 'hand' | 'col' | 'row' | 'dir'> { down: boolean }
interface HandState { note: SlashNote; down: boolean }
/** Returning moves win over every preference, never over a rule. */
const echoPull = 8;
/** Below this a hand has no time to turn its wrist: it returns within 45° of the way it came. */
const wristTurn = .42;
/** One hand on its own needs this long from cut to cut. */
const oneHandGap = .34;
const flowLevels = { easy: 0, normal: 1, hard: 2 } as const;

export class SwordFlow {
  readonly cuts: SlashNote[] = [];
  /** The swing behind every cut. Towers add none. */
  private readonly swings: { t: number; move: Move }[] = [];
  doubles = 0;
  stacks = 0;
  private readonly last: Partial<Record<Hand, HandState>> = {};
  private readonly history: Record<Hand, string[]> = { L: [], R: [] };
  private next: Hand;
  private lastPair = '';
  private ordinal = 0;
  private phrase?: Family;
  private readonly level: 0 | 1 | 2;
  private readonly dirs: Set<CutDirection>;
  constructor(readonly d: Difficulty, readonly limits: SwordLimits, patterns: SwordPatternSet,
    private readonly random: () => number) {
    this.level = flowLevels[d];
    this.next = random() < .5 ? 'L' : 'R';
    this.dirs = new Set<CutDirection>(patterns === 'cardinal' ? ['U', 'D', 'L', 'R', 'any'] : [...compass, 'any']);
  }

  /** The moves made from `start` up to `end`, in order. */
  moves(start: number, end: number) {
    let from = 0, to = this.swings.length;
    while (from < to) {
      const mid = (from + to) >> 1;
      if (this.swings[mid].t < start) from = mid + 1;
      else to = mid;
    }
    const found: { t: number; move: Move }[] = [];
    for (let i = from; i < this.swings.length && this.swings[i].t < end; i++) found.push(this.swings[i]);
    return found;
  }
  /** Whether this hand can make that swing next, going to and fro. */
  inTurn(hand: Hand, t: number, down: boolean) {
    return (this.expected(hand, t) ?? down) === down;
  }
  /** How long this hand has been free. */
  idle(hand: Hand, t: number) {
    return t - (this.last[hand]?.note.t ?? -Infinity);
  }
  /** The way this hand has to swing now. A rested hand is free to start either way. */
  private expected(hand: Hand, t: number) {
    const last = this.last[hand];
    return !last || t - last.note.t >= handRest - 1e-6 ? undefined : !last.down;
  }
  /** Whether both hands could strike together now, swinging the same way. */
  inStep(t: number) {
    const l = this.expected('L', t), r = this.expected('R', t);
    return l === undefined || r === undefined || l === r;
  }
  /** How a rested hand starts: so that both hands meet the next pair swinging the same way, down on the first
   * beat of a bar, and otherwise the other way round than last time. */
  private start(hand: Hand, slot: FlowSlot) {
    const other = this.last[opposite(hand)], { untilPair } = slot;
    if (untilPair !== undefined && other && slot.t - other.note.t < handRest) return untilPair % 2 ? other.down : !other.down;
    return slot.strong || !this.last[hand] ? true : !this.last[hand]!.down;
  }

  /** The cost of one cut, or Infinity when a player could not make it or see it. */
  private cost(n: SlashNote, own: Pick<Swing, 'dir' | 'col' | 'row'>, slot: FlowSlot, bodies: readonly SwordBody[], relax: boolean,
    partner?: SlashNote) {
    if (!this.dirs.has(n.dir) || !handReaches(n.hand, n.col) || !bodyAllows(n, bodies)) return Infinity;
    if (partner && !bladeClear(partner, n)) return Infinity;
    const state = this.last[n.hand], prior = state?.note;
    let cost = 0;
    if (prior) {
      const dt = n.t - prior.t;
      if (dt < this.limits.sameHandGap - 1e-6) return Infinity;
      if (!reachable(prior, n)) return Infinity;
      if (dt < handRest - 1e-6) {
        const angle = turnAngle(prior.dir, n.dir);
        if (angle !== undefined) {
          if (angle < 90 - 1e-6 || (dt < wristTurn && angle < 135 - 1e-6)) return Infinity;
          const bend = (180 - angle) / 45;
          if (slot.family === 'windmill') cost += Math.abs(bend - 1) * .9;
          else cost += bend > 1 ? 1.1 : bend * (dt < wristTurn ? .34 : .16);
        }
        cost += .4 * travel(prior, n) / (.35 + 2 * dt);
      }
    }
    for (let i = this.cuts.length - 1; i >= 0; i--) {
      const o = this.cuts[i], dt = n.t - o.t;
      if (dt >= sameSpotWindow - 1e-6) break;
      if (!armsClear(o, n)) return Infinity;
      if (o.hand !== n.hand) {
        // Two hands never work the same spot in turn: the second target would hide behind the first blade.
        if (sameSpot(o, n)) return Infinity;
        if (dt < armWindow && o.col === n.col) cost += 1.4;
        if (dt < stackWindow && !bladeClear(o, n)) return Infinity;
      } else if (sameSpot(o, n) && n.row > 0) {
        // Above the bottom row the next target flies in hidden behind this one.
        if (!relax && dt < .45) return Infinity;
        cost += 1.5;
      }
    }
    const { dir, col, row } = own, id = key(dir, col, row);
    if (slot.echo?.some((m) => m.hand === n.hand && m.col === n.col && m.row === n.row && m.dir === n.dir)) cost -= echoPull;
    if (slot.hint) {
      const { lane, row: height, move } = slot.hint;
      const x = n.hand === 'R' ? lane : -lane;
      cost += .55 * Math.abs(col - (Math.abs(x) < 1 ? 1 : x)) + .6 * Math.abs(row - height) + (move !== 'any' && move !== n.dir ? .7 : 0);
    } else {
      // Streams wander between the inner and outer lane instead of drumming on one spot.
      const wide = (Math.floor(this.ordinal / 4) + (slot.mirror ? 1 : 0)) % 3 === 2;
      if (col > 0 && (col === 2) !== wide) cost += .4;
      if (slot.high === 2) cost += row === 2 ? -.6 : row === 0 && !downSwings.has(dir) ? .25 : 0;
      else if (slot.high === 0) cost += row === 0 ? -.3 : row === 2 ? .5 : 0;
      if (slot.energy < .4) cost += row === 2 || col === 2 ? .3 : 0;
    }
    const seen = this.history[n.hand];
    let repeats = 0;
    for (let i = Math.max(0, seen.length - 8); i < seen.length; i++) if (seen[i] === id) repeats++;
    cost += repeats * (slot.family === 'rolls' ? .3 : .75);
    if (!partner) {
      const other = this.last[opposite(n.hand)]?.note;
      if (other && n.t - other.t < .5) {
        const o = ownFrame(other);
        if (o.dir === dir && o.row === row && o.col === col) cost -= .5;
      }
    }
    return cost + this.random() * .45;
  }

  private weight(s: Pick<Swing, 'dir' | 'col' | 'row'> & { w: Weights }, family: Family | undefined, relax: boolean) {
    const base = Math.max(s.w[this.level], relax ? .04 : 0);
    return base * ((family && themes[family]?.[key(s.dir, s.col, s.row)]) ?? 1);
  }

  private single(hand: Hand, slot: FlowSlot, bodies: readonly SwordBody[], relax: boolean) {
    const down = this.expected(hand, slot.t) ?? slot.echo?.find((m) => m.hand === hand)?.down ?? this.start(hand, slot);
    const squat = bodies.some((b) => b.k === 'squat');
    let best: SlashNote | undefined, lowest = Infinity;
    for (const s of down ? forehand : backhand) {
      const w = this.weight(s, slot.family, relax || squat || bodies.length > 0);
      if (w <= 0) continue;
      const n: SlashNote = { t: slot.t, b: slot.b, k: 'slash', hand, ...cutFor(hand, s) };
      const cost = this.cost(n, s, slot, bodies, relax) - Math.log(w);
      if (cost < lowest) { lowest = cost; best = n; }
    }
    return best && { note: best, down };
  }

  /** Both hands on one beat, each the way it has to swing. */
  private double(slot: FlowSlot, bodies: readonly SwordBody[], relax: boolean) {
    const { t, b } = slot;
    if (slot.next !== undefined && slot.next - t < this.limits.sameHandGap - 1e-6) return undefined;
    const want = [this.expected('L', t), this.expected('R', t)] as const;
    let best: { l: SlashNote; r: SlashNote; down: readonly [boolean, boolean]; id: string } | undefined, lowest = Infinity;
    for (const p of pairs) {
      const w = p.w[this.level];
      if (w <= 0 || (want[0] ?? p.down[0]) !== p.down[0] || (want[1] ?? p.down[1]) !== p.down[1]) continue;
      const l: SlashNote = { t, b, k: 'slash', hand: 'L', ...cutFor('L', p.l) };
      const r: SlashNote = { t, b, k: 'slash', hand: 'R', ...cutFor('R', p.r) };
      const id = key(l.dir, l.col, l.row) + '/' + key(r.dir, r.col, r.row);
      const cost = this.cost(l, p.l, slot, bodies, relax) + this.cost(r, p.r, slot, bodies, relax, l) - 1.6 * Math.log(w) +
        (id === this.lastPair ? 2.4 : 0);
      if (cost < lowest) { lowest = cost; best = { l, r, down: p.down, id }; }
    }
    return best;
  }

  private record(note: SlashNote, down: boolean) {
    this.cuts.push(note);
    this.swings.push({ t: note.t, move: { hand: note.hand, dir: note.dir, col: note.col, row: note.row, down } });
    const { dir, col, row } = ownFrame(note);
    this.history[note.hand].push(key(dir, col, row));
    this.last[note.hand] = { note, down };
  }

  /** Places one strike: a cut, both hands together, or nothing when no hand could play it. A quiet phrase
   * names the hand that `lead`s it: that hand takes every strike it has time for. */
  place(slot: FlowSlot, bodies: readonly SwordBody[], wantDouble = false, lead?: Hand): SlashNote[] {
    if (slot.family !== this.phrase) { this.phrase = slot.family; this.ordinal = 0; }
    if (wantDouble) {
      const pair = this.double(slot, bodies, false) ?? this.double(slot, bodies, true);
      if (pair) {
        this.record(pair.l, pair.down[0]);
        this.record(pair.r, pair.down[1]);
        this.lastPair = pair.id;
        this.doubles++;
        this.ordinal++;
        return [pair.l, pair.r];
      }
    }
    const free = lead && this.idle(lead, slot.t) >= oneHandGap;
    const first = free ? lead : this.next;
    const hands: Hand[] = [first, opposite(first)];
    for (const relax of [false, true]) for (const hand of hands) {
      const found = this.single(hand, slot, bodies, relax);
      if (!found) continue;
      this.record(found.note, found.down);
      this.next = opposite(hand);
      this.ordinal++;
      return [found.note];
    }
    return [];
  }

  /**
   * A tower on a big accent: the hand's cut gets a second target further along the same swing, in the outer
   * lane where it hides nothing. Returns it when it fits.
   */
  stack(note: SlashNote, slot: FlowSlot, bodies: readonly SwordBody[]) {
    const { dir, col, row } = ownFrame(note);
    if (col !== 2 || (dir !== 'D' && dir !== 'U') || (slot.next ?? Infinity) - note.t < .34) return undefined;
    const second = dir === 'D' ? (row === 0 ? 1 : 2) : row === 2 ? 1 : row + 1;
    const n: SlashNote = { ...note, row: second as SlashNote['row'] };
    if (!bodyAllows(n, bodies) || this.cuts.some((o) => o !== note && Math.abs(o.t - n.t) < sameSpotWindow && sameSpot(o, n))) return undefined;
    this.cuts.push(n);
    this.stacks++;
    return n;
  }
}
