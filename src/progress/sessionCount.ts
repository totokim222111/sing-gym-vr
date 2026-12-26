import type { SessionSummary } from './progress';

/** What the player did this time: songs, and workouts with a partner. */
export function sessionCount({ results, trainings }: Pick<SessionSummary, 'results' | 'trainings'>): string {
  const parts = results.length || !trainings.length ? [results.length + '곡'] : [];
  if (trainings.length) parts.push(trainings[0].title + ' ' + trainings.length + '판');
  return parts.join(' · ');
}
