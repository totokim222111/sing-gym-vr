import type { ResultRank } from '../game/results';
export const finishSituation = (rank: ResultRank) => rank === 'C' || rank === 'D' ? 'finish_cd' : 'finish_' + rank.toLowerCase();
