const ladders = {
  minutes: ['운동 시간', '분', [3, 10, 30, 60, 100, 150, 250, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6500, 8000, 10000]],
  hits: ['타깃 파괴', '개', [100, 500, 1500, 3000, 6000, 10000, 15000, 25000, 40000, 60000, 80000, 100000, 150000, 200000, 300000, 400000, 500000, 650000, 800000, 1000000]],
  kcal: ['태운 칼로리', 'kcal', [25, 75, 225, 450, 750, 1100, 1900, 3000, 4500, 6000, 7500, 11250, 15000, 18750, 22500, 30000, 37500, 48750, 60000, 75000]],
  perfects: ['퍼펙트 타격', '회', [150, 500, 1500, 3000, 5000, 7500, 12500, 20000, 30000, 40000, 50000, 75000, 100000, 125000, 150000, 200000, 250000, 325000, 400000, 500000]],
  moves: ['회피·가드 성공', '회', [35, 120, 360, 720, 1200, 1800, 3000, 4800, 7200, 9600, 12000, 18000, 24000, 30000, 36000, 48000, 60000, 78000, 96000, 120000]],
  songs: ['곡 완주', '곡', [1, 3, 10, 25, 50, 75, 100, 150, 250, 350, 500, 700, 900, 1200, 1500, 2000, 2500, 3000, 3500, 4000]],
  fullCombos: ['풀콤보 완주', '곡', [1, 2, 3, 5, 10, 15, 25, 40, 60, 80, 100, 150, 200, 300, 400, 500, 600, 750, 900, 1000]],
  // The bundled normal charts average ~29,402 points with a typical punch POWER multiplier of 0.75.
  score: ['누적 점수', '점', [40000, 135000, 405000, 810000, 1350000, 2025000, 3375000, 5400000, 8100000, 10800000, 13500000, 20250000, 27000000, 33750000, 40500000, 54000000, 67500000, 87750000, 108000000, 135000000]],
  days: ['운동한 날', '일', [1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 330, 365]],
  streak: ['연속 운동', '일', [2, 3, 4, 5, 6, 7, 10, 14, 18, 21, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100]],
} as const;

const grades = ['브론즈', '실버', '골드', '플래티넘', '다이아'] as const;
const divisions = ['I', 'II', 'III', 'IV'] as const;
const characters = ['chatjip', 'gemhwang', 'grok', 'deepseek', 'claude'] as const;
const format = new Intl.NumberFormat('ko-KR');

export type MilestoneId = keyof typeof ladders;
export type MilestoneValues = Readonly<Record<MilestoneId, number>>;
export type UnlockedLevels = Partial<Record<MilestoneId, number>>;
export interface MilestoneStage {
  readonly id: MilestoneId;
  readonly level: number;
  readonly grade: number;
  readonly threshold: number;
  readonly name: string;
  readonly unit: string;
  readonly title: string;
  readonly description: string;
  readonly imagePath: string;
  readonly character: typeof characters[number];
}

export const milestoneIds = Object.keys(ladders) as readonly MilestoneId[];
export const milestones: readonly MilestoneStage[] = milestoneIds.flatMap((id, kindIndex) => {
  const [name, unit, thresholds] = ladders[id];
  return thresholds.map((threshold, index) => {
    const gradeIndex = Math.floor(index / divisions.length);
    const prefix = id === 'streak' ? '최장 연속' : '누적';
    return {
      id, name, unit, threshold, level: index + 1, grade: gradeIndex + 1,
      title: `${name} · ${grades[gradeIndex]} ${divisions[index % divisions.length]}`,
      description: `${prefix} ${format.format(threshold)}${unit === 'kcal' ? ' ' : ''}${unit}`,
      imagePath: `assets/milestones/${id}-${gradeIndex + 1}.webp`,
      character: characters[(kindIndex + gradeIndex) % characters.length],
    };
  });
});

/** Returns all newly reached stages, in definition order. */
export function evaluate(values: MilestoneValues, unlocked: Readonly<UnlockedLevels> = {}): MilestoneStage[] {
  return milestones.filter(stage => stage.level > (unlocked[stage.id] ?? 0) && values[stage.id] >= stage.threshold);
}
