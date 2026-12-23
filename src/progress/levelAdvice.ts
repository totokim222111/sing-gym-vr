import type { Difficulty } from '../records/difficulty';
import { difficulties } from '../records/difficulty';
import type { RunRecord } from '../records/run';

/** The level that suits the run just finished: one harder, one easier or the same. */
export interface LevelAdvice { difficulty: Difficulty; step: -1 | 0 | 1; rank: NonNullable<RunRecord['rank']> }
export type AdvisedRun = Pick<RunRecord, 'difficulty' | 'rank' | 'accuracy' | 'counts' | 'partial'>;

/** Hard has about twice the strikes of normal, so moving up from normal needs a cleaner run than moving up from easy. */
const cleanRun: Partial<Record<Difficulty, number>> = { easy: 90, normal: 94 };
const missLimit = .3;

/** `available` lists the levels of the songs on offer. Nothing is advised after a run that was cut short. */
export function adviseLevel(run: AdvisedRun | undefined, available: (difficulty: Difficulty) => boolean): LevelAdvice | undefined {
  if (!run?.rank || run.partial) return undefined;
  const at = difficulties.indexOf(run.difficulty);
  const { PERFECT, GREAT, GOOD, WEAK, MISS } = run.counts;
  const missed = MISS / Math.max(1, PERFECT + GREAT + GOOD + WEAK + MISS);
  const clean = cleanRun[run.difficulty];
  const step = run.rank === 'S' && clean !== undefined && run.accuracy >= clean ? 1
    : run.rank === 'D' || run.rank === 'C' && missed > missLimit ? -1 : 0;
  const target = difficulties[at + step];
  return target && available(target) ? { difficulty: target, step, rank: run.rank }
    : { difficulty: run.difficulty, step: 0, rank: run.rank };
}
