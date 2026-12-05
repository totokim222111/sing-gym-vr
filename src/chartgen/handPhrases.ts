import type { Direction, Hand, PunchNote } from '../game/types';
import { sameRiff, type WorkPhrase } from './musicPhrases';
import { otherHand } from './motifs';
import { handRecovery, powerRecovery, timeEpsilon } from './playability';

export interface PhraseHit {
  note: PunchNote;
  strength: number;
  intensity: number;
  run?: object;
  cadence?: object;
  fixedShape?: boolean;
  squat?: boolean;
  recovery?: boolean;
}

export function mirrorPunch(n: PunchNote): PunchNote {
  const dir = n.dir.replace(/[LR]$/, (side) => otherHand(side as Hand)) as Direction;
  return { ...n, hand: otherHand(n.hand), col: -n.col as PunchNote['col'], dir };
}

export function spacedHardRow(note: PunchNote, previous: readonly PunchNote[]) {
  const cost = (row: PunchNote['row']) => Number(row !== note.row) * 0.25 +
    previous.reduce((score, prior) => score + (row === prior.row
      ? Math.max(0, 0.85 - (note.t - prior.t)) * (note.hand === prior.hand ? 2 : 1) : 0), 0);
  return (['low', 'mid', 'high'] as const).reduce((best, next) => cost(next) < cost(best) ? next : best, note.row);
}

function shape(note: PunchNote, kind: 'F' | 'hook' | 'U', hard: boolean): PunchNote {
  const dir = kind === 'hook' ? otherHand(note.hand) : kind;
  if (kind === 'U' && note.row === 'low') return note;
  return { ...note, dir, row: hard ? note.row : kind === 'U' ? 'high' : note.row === 'low' ? 'low' : 'mid',
    col: hard || note.col === 0 && note.row === 'low' ? note.col : note.hand === 'L' ? -1 : 1 };
}

type Shape = Parameters<typeof shape>[1];
type Pattern = readonly { repeat?: boolean; shape: Shape }[];
const run: Pattern = [{ shape: 'F' }];
const oneTwo: Pattern = [{ shape: 'F' }, { shape: 'F' }];
const combos: Pattern[] = [
  [{ shape: 'F' }, { repeat: true, shape: 'F' }, { shape: 'F' }],
  [{ shape: 'F' }, { shape: 'F' }, { shape: 'hook' }],
  [{ shape: 'hook' }, { repeat: true, shape: 'hook' }, { shape: 'F' }],
  [{ shape: 'hook' }, { repeat: true, shape: 'U' }],
];

export function phrasePunches(hits: PhraseHit[], phrases: WorkPhrase[], gap: number,
  maxSame: number, random: () => number) {
  const notes: PunchNote[] = [];
  const shapes: Shape[] = [];
  type Visit = { phrase: WorkPhrase; count: number; lead: Hand };
  const visits: Visit[] = [];
  let lastHand: Hand | undefined;
  let streak = 0;
  let phraseIndex = 0, first = 0, stop = 0;
  let lead: Hand = 'L';
  let pattern = run, phase = 0;
  const comboOffset = Math.floor(random() * combos.length);
  for (const [i, hit] of hits.entries()) {
    const { note } = hit;
    if (hit.recovery) {
      notes.push(note);
      shapes.push('F');
      streak = note.hand === lastHand ? streak + 1 : 1;
      lastHand = note.hand;
      stop = i + 1;
      continue;
    }
    let remember: Visit | undefined;
    if (i === stop) {
      while (phraseIndex < phrases.length && note.t >= phrases[phraseIndex].end - timeEpsilon) phraseIndex++;
      const phrase = phrases[phraseIndex];
      first = i;
      stop = i + 1;
      while (stop < hits.length && (!phrase || hits[stop].note.t < phrase.end - timeEpsilon)) stop++;
      const visit = phrase && visits.find((v) => sameRiff(v.phrase, phrase));
      const occurrence = visit?.count ?? 0;
      lead = visit ? otherHand(visit.lead) : lastHand ? otherHand(lastHand) : hit.note.hand;
      if (phrase?.full) {
        remember = visit ?? { phrase, count: 0, lead };
        if (!visit) visits.push(remember);
      }
      const requested = combos[(comboOffset + phraseIndex + occurrence) % combos.length];
      const oneHand: Pattern = Array.from({ length: maxSame }, (_, j) =>
        ({ repeat: j > 0, shape: j === maxSame - 1 && occurrence % 2 === 0 ? 'hook' : 'F' }));
      pattern = phrase?.strong ? phrase.regular && occurrence % 3 !== 2 ? run : requested :
        phrase?.calm ? occurrence % 3 === 1 ? oneTwo : oneHand :
        phrase && occurrence % 3 !== 2 ? requested : oneTwo;
      phase = 0;
      if (pattern.some((step) => step.repeat)) {
        // Put the repeat on the recoverable space in the riff. A tight
        // phrase can still use the alternating jab, cross and hook combo.
        const scores = pattern.map((_, offset) => {
          let score = 0;
          for (let j = first + 1; j < stop; j++)
            if (pattern[(j - first + offset) % pattern.length].repeat &&
                hits[j].note.t - hits[j - 1].note.t >= gap - timeEpsilon &&
                (!hits[j].cadence || hits[j].cadence !== hits[j - 1].cadence)) score++;
          return score;
        });
        phase = scores.indexOf(Math.max(...scores));
        if (pattern === requested && (!scores[phase] || maxSame === 1)) {
          pattern = combos[1];
          phase = 0;
        }
      }
    }
    const step = pattern[(i - first + phase) % pattern.length];
    const repeat = lastHand !== undefined && (i === first ? lead === lastHand : step.repeat === true) &&
      streak < maxSame && note.t - notes[i - 1].t >= gap - timeEpsilon &&
      (!hit.cadence || hit.cadence !== hits[i - 1].cadence);
    const hand = lastHand === undefined ? lead : repeat ? lastHand : otherHand(lastHand);
    if (remember) {
      remember.count++;
      remember.lead = hand;
    }
    streak = repeat ? streak + 1 : 1;
    lastHand = hand;
    notes.push(hand === note.hand ? note : mirrorPunch(note));
    shapes.push(step.shape);
  }
  const next = { L: Infinity, R: Infinity };
  for (let i = notes.length - 1; i >= 0; i--) {
    const note = notes[i], hit = hits[i], kind = shapes[i];
    if (!hit.fixedShape && !hit.recovery) notes[i] = shape(note, hit.squat && kind === 'U' || next[note.hand] - note.t <
      powerRecovery - timeEpsilon ? 'F' : kind, false);
    next[note.hand] = note.t;
  }
  return notes;
}

export function hardHandPhrases(hits: PhraseHit[], random: () => number, maxSame: number, preferExisting: boolean) {
  const hardHands = hardPhases(hits, maxSame, preferExisting);
  const notes = hits.map(({ note }, i) => hardHands && hardHands[i] !== note.hand ? mirrorPunch(note) : note);

  const nextUse: number[] = [];
  const last: Record<Hand, number> = { L: Infinity, R: Infinity };
  for (let i = notes.length - 1; i >= 0; i--) {
    const { t, hand } = notes[i];
    nextUse[i] = last[hand] - t;
    last[hand] = t;
  }
  function paint(i: number, kind: Parameters<typeof shape>[1]) {
    if (hits[i].fixedShape || hits[i].run || kind !== 'F' && nextUse[i] < powerRecovery - timeEpsilon) return;
    notes[i] = shape(notes[i], kind, true);
  }
  let phrase = Math.floor(random() * 6);
  for (let i = 0; i < notes.length;) {
    let end = i + 1;
    // A long pause starts a new phrase, even when it resumes with the same hand.
    while (end < notes.length && notes[end].hand === notes[i].hand && notes[end].t - notes[end - 1].t <= 2.5 &&
      notes[end].t - notes[end - 1].t >= 0.33 - timeEpsilon)
      end++;
    if (end - i >= 2) {
      const calm = hits[i].intensity < 0.5;
      const mode = phrase++ % (calm ? 3 : 4);
      for (let j = i; j < end; j++)
        paint(j, mode === 0 || end - i >= 4 || mode === 1 && !calm ? 'hook' :
          mode === 3 ? j % 2 === i % 2 ? 'hook' : 'U' : 'F');
      if (!calm && end < notes.length && notes[end].t - notes[end - 1].t < 1 && (mode === 1 || mode === 2)) {
        paint(end, 'F');
        i = end + 1;
        continue;
      }
    } else if (end < notes.length && hits[i].intensity < 0.5 && !hits[i].run && !hits[end].run &&
      notes[end].t - notes[i].t >= 0.55 && notes[end].t - notes[i].t < 1.6 &&
      (notes[end + 1]?.hand !== notes[end].hand || notes[end + 1].t - notes[end].t > 2.5) && random() < 0.35) {
      paint(i, 'F');
      paint(end, 'F');
      end++;
    }
    i = end;
  }
  for (const [i, n] of notes.entries()) {
    if (preferExisting) break;
    if (hits[i].squat) continue;
    if (hits[i].fixedShape || n.dir === 'U' || n.dir === 'D') continue;
    const row = spacedHardRow(n, notes.slice(Math.max(0, i - 3), i));
    if (row !== n.row) notes[i] = { ...n, row };
  }
  return notes;
}

/** Select a phase for fast runs and a hand for the recovered transitions
 * between them. A state only needs the last hand and its consecutive count. */
function hardPhases(hits: PhraseHit[], maxSame: number, preserveShapes: boolean) {
  if (!hits.length) return [];
  interface Phase { hand: Hand; streak: number; score: number; previous?: Phase }
  let paths: Phase[] = [{ hand: hits[0].note.hand, streak: 1, score: 0 }];
  for (let i = 1; i < hits.length; i++) {
    const { note, run, intensity } = hits[i], previous = hits[i - 1];
    const gap = note.t - previous.note.t;
    const measured = !!run && run === previous.run;
    const phraseGap = preserveShapes ? 0.50 : 0.33;
    const canRepeat = !measured && (gap >= phraseGap - timeEpsilon || note.hand === previous.note.hand);
    const next = new Map<string, Phase>();
    for (const path of paths) for (const hand of ['L', 'R'] as const) {
      const repeat = path.hand === hand;
      const streak = repeat ? path.streak + 1 : 1;
      if (repeat && (!canRepeat || streak > maxSame)) continue;
      const prior = hits[repeat ? i - 1 : i - 1 - path.streak]?.note;
      if (prior && note.t - prior.t < handRecovery(prior) - timeEpsilon) continue;
      const overlap = prior && note.row === prior.row && Math.abs(note.col) === Math.abs(prior.col)
        ? 12 * Math.max(0, 0.55 - (note.t - prior.t)) : 0;
      const score = path.score + (repeat && gap >= phraseGap - timeEpsilon ? 2 - intensity : 0) -
        (preserveShapes ? 0 : overlap) - (note.hand === hand ? 0 : preserveShapes ? 0.18 : 0.001);
      const key = hand + streak;
      const best = next.get(key);
      if (!best || best.score < score) next.set(key, { hand, streak, score, previous: path });
    }
    if (!next.size) return;
    paths = [...next.values()];
  }
  let path: Phase | undefined = paths.reduce((a, b) => a.score >= b.score ? a : b);
  const hands: Hand[] = [];
  while (path) { hands.push(path.hand); path = path.previous; }
  return hands.reverse();
}
