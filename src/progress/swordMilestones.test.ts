import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createProgress, createProgressStore, evaluate, getMilestoneValues, milestoneArt, milestoneIds, milestones,
  recordRun, startSession, swordArtFallback, swordMilestoneIds,
} from './index';
import type { MilestoneStage, Progress } from './index';
import { readProgressJSON } from './archive';
import { run } from './testFixtures';

// The ten ladders exactly as they were before the sword ladders were added (commit ec64bf5).
const before = {
  minutes: ['운동 시간', '분', [3, 10, 30, 60, 100, 150, 250, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6500, 8000, 10000]],
  hits: ['타깃 파괴', '개', [100, 500, 1500, 3000, 6000, 10000, 15000, 25000, 40000, 60000, 80000, 100000, 150000, 200000, 300000, 400000, 500000, 650000, 800000, 1000000]],
  kcal: ['태운 칼로리', 'kcal', [25, 75, 225, 450, 750, 1100, 1900, 3000, 4500, 6000, 7500, 11250, 15000, 18750, 22500, 30000, 37500, 48750, 60000, 75000]],
  perfects: ['퍼펙트 타격', '회', [150, 500, 1500, 3000, 5000, 7500, 12500, 20000, 30000, 40000, 50000, 75000, 100000, 125000, 150000, 200000, 250000, 325000, 400000, 500000]],
  moves: ['회피·가드 성공', '회', [35, 120, 360, 720, 1200, 1800, 3000, 4800, 7200, 9600, 12000, 18000, 24000, 30000, 36000, 48000, 60000, 78000, 96000, 120000]],
  songs: ['곡 완주', '곡', [1, 3, 10, 25, 50, 75, 100, 150, 250, 350, 500, 700, 900, 1200, 1500, 2000, 2500, 3000, 3500, 4000]],
  fullCombos: ['풀콤보 완주', '곡', [1, 2, 3, 5, 10, 15, 25, 40, 60, 80, 100, 150, 200, 300, 400, 500, 600, 750, 900, 1000]],
  score: ['누적 점수', '점', [40000, 135000, 405000, 810000, 1350000, 2025000, 3375000, 5400000, 8100000, 10800000, 13500000, 20250000, 27000000, 33750000, 40500000, 54000000, 67500000, 87750000, 108000000, 135000000]],
  days: ['운동한 날', '일', [1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 330, 365]],
  streak: ['연속 운동', '일', [2, 3, 4, 5, 6, 7, 10, 14, 18, 21, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100]],
} as const;
const grades = ['브론즈', '실버', '골드', '플래티넘', '다이아'], divisions = ['I', 'II', 'III', 'IV'];
const characters = ['chatjip', 'gemhwang', 'grok', 'deepseek', 'claude'];
const format = new Intl.NumberFormat('ko-KR');
const oldStages = Object.entries(before).flatMap(([id, [name, unit, thresholds]], kindIndex) => thresholds.map((threshold, index) => {
  const g = Math.floor(index / 4);
  return {
    id, name, unit, threshold, level: index + 1, grade: g + 1,
    title: `${name} · ${grades[g]} ${divisions[index % 4]}`,
    description: `${id === 'streak' ? '최장 연속' : '누적'} ${format.format(threshold)}${unit === 'kcal' ? ' ' : ''}${unit}`,
    imagePath: `assets/milestones/${id}-${g + 1}.webp`,
    character: characters[(kindIndex + g) % 5],
  };
}));
const ids = (stages: readonly MilestoneStage[]) => stages.map(stage => `${stage.id}/${stage.level}`);
const sword = (id: string, extra = {}) => run(id, { mode: 'sword', ...extra });
const swordValues = (p: Progress) => {
  const v = getMilestoneValues(p);
  return [v.cuts, v.perfectCuts, v.swordSongs, v.swordFullCombos];
};
const publicFile = (path: string) => existsSync(fileURLToPath(new URL('../../public/' + path, import.meta.url)));
const clean = { PERFECT: 6, GREAT: 2, GOOD: 1, WEAK: 1, MISS: 0 };

describe('dual sword milestones', () => {
  it('appends four sword ladders and leaves the ten existing ladders untouched', () => {
    expect(milestoneIds.slice(0, 10)).toEqual(Object.keys(before));
    expect(milestoneIds.slice(10, 14)).toEqual(['cuts', 'perfectCuts', 'swordSongs', 'swordFullCombos']);
    expect(milestones.slice(0, 200)).toEqual(oldStages);
    const mirror = { cuts: 'hits', perfectCuts: 'perfects', swordSongs: 'songs', swordFullCombos: 'fullCombos' } as const;
    for (const id of swordMilestoneIds) {
      const stages = milestones.filter(stage => stage.id === id);
      expect(stages.map(stage => stage.threshold)).toEqual(before[mirror[id]][2]);
      expect(stages.map(stage => stage.grade)).toEqual(oldStages.filter(stage => stage.id === mirror[id]).map(stage => stage.grade));
    }
    expect(milestones.find(stage => stage.id === 'cuts' && stage.level === 1)).toMatchObject({
      title: '소드 베기 · 브론즈 I', description: '누적 100개', imagePath: 'assets/milestones/cuts-1.webp',
      fallbackImagePath: 'assets/milestones/hits-1.webp', character: characters[10 % 5],
    });
    expect(milestones.find(stage => stage.id === 'swordFullCombos' && stage.level === 20)).toMatchObject({
      title: '소드 풀콤보 · 다이아 IV', description: '누적 1,000곡', character: characters[(13 + 4) % 5],
    });
  });

  it('unlocks the same stages as before for a boxing-only history and never moves a sword value', () => {
    const progress = createProgress(), unlocked: MilestoneStage[] = [];
    const old: Record<string, number> = {};
    const expected: string[] = [];
    for (let i = 0; i < 40; i++) {
      const at = new Date(2026, 10, 1 + i, 12).toISOString();
      const receipt = recordRun(progress, run('box-' + i, { createdAt: at, duration: 600, calories: 60, score: 9000,
        counts: i % 3 ? run('x').counts : clean, maxCombo: 10, perfectPunches: 6 }));
      unlocked.push(...receipt.unlocked);
      const v = getMilestoneValues(progress);
      for (const stage of oldStages) {
        if (stage.level > (old[stage.id] ?? 0) && v[stage.id as keyof typeof v] >= stage.threshold) {
          expected.push(`${stage.id}/${stage.level}`);
          old[stage.id] = stage.level;
        }
      }
      expect(swordValues(progress)).toEqual([0, 0, 0, 0]);
    }
    expect(unlocked.length).toBeGreaterThan(20);
    expect(ids(unlocked)).toEqual(expected);
    expect(unlocked.some(stage => swordMilestoneIds.includes(stage.id as never))).toBe(false);
  });

  it('loads a save made before sword totals with zero sword values and no spurious unlock', () => {
    const progress = createProgress();
    recordRun(progress, run('box-a'));
    recordRun(progress, run('box-b', { createdAt: new Date(2026, 10, 24, 12).toISOString() }));
    const saved = JSON.parse(JSON.stringify(progress));
    delete saved.swordLifetime;
    for (const item of saved.recent) delete item.mode;
    const restored = readProgressJSON(JSON.stringify(saved))!;
    expect(restored).toBeDefined();
    expect(restored.swordLifetime).toMatchObject({ hits: 0, perfects: 0, songs: 0, fullCombos: 0 });
    expect(swordValues(restored)).toEqual([0, 0, 0, 0]);
    expect(evaluate(getMilestoneValues(restored), restored.unlocked)).toEqual([]);
    expect(restored.unlocked).toEqual(progress.unlocked);
    expect(recordRun(restored, run('box-c', { createdAt: new Date(2026, 10, 25, 12).toISOString() })).unlocked
      .some(stage => swordMilestoneIds.includes(stage.id as never))).toBe(false);
  });

  it('back-fills sword values once from sword runs still in the saved history', () => {
    const progress = createProgress();
    recordRun(progress, sword('cut-a', { counts: clean, maxCombo: 10, perfectPunches: 5 }));
    recordRun(progress, sword('cut-b', { partial: true }));
    recordRun(progress, run('box'));
    const expected = swordValues(progress);
    expect(expected).toEqual([30, 15, 1, 1]);
    const saved = JSON.parse(JSON.stringify(progress));
    delete saved.swordLifetime;
    const restored = readProgressJSON(JSON.stringify(saved))!;
    expect(swordValues(restored)).toEqual(expected);
    expect(restored.swordLifetime).toEqual(progress.swordLifetime);
  });

  it('adds a sword run to the sword and general values and a boxing run only to the general ones', () => {
    const progress = createProgress();
    recordRun(progress, sword('cut', { counts: clean, maxCombo: 10, perfectPunches: 4 }));
    let v = getMilestoneValues(progress);
    expect([v.hits, v.perfects, v.songs, v.fullCombos]).toEqual([10, 4, 1, 1]);
    expect(swordValues(progress)).toEqual([10, 4, 1, 1]);
    recordRun(progress, run('box', { counts: clean, maxCombo: 10, perfectPunches: 3 }));
    v = getMilestoneValues(progress);
    expect([v.hits, v.perfects, v.songs, v.fullCombos]).toEqual([20, 7, 2, 2]);
    expect(swordValues(progress)).toEqual([10, 4, 1, 1]);
    expect(progress.lifetime.seconds).toBe(240);
    expect(progress.swordLifetime?.seconds).toBe(120);
  });

  it('unlocks cuts level 1 at 100 cuts and reports it once', () => {
    const progress = createProgress(), session = startSession();
    const cuts = (receipt: ReturnType<typeof recordRun>) => ids(receipt.unlocked).filter(id => id.startsWith('cuts/'));
    for (let i = 0; i < 4; i++) expect(cuts(recordRun(progress, sword('cut-' + i), session))).toEqual([]);
    expect(getMilestoneValues(progress).cuts).toBe(80);
    const fifth = recordRun(progress, sword('cut-4'), session);
    expect(getMilestoneValues(progress).cuts).toBe(100);
    expect(cuts(fifth)).toEqual(['cuts/1']);
    expect(progress.unlocked.cuts).toBe(1);
    expect(progress.unlockedAt?.['cuts/1']).toBe(run('x').createdAt);
    expect(cuts(recordRun(progress, sword('cut-5'), session))).toEqual([]);
    expect(recordRun(progress, sword('cut-4'), session).accepted).toBe(false);
    expect(ids(session.unlocked).filter(id => id.startsWith('cuts/'))).toEqual(['cuts/1']);
    expect(ids(session.unlocked)).toContain('swordSongs/1');
  });

  it('keeps sword totals and unlocks through an export and import round trip', async () => {
    const data = new Map<string, string>();
    const options = { localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } },
      indexedDB: null, requestPersistence: null };
    const store = createProgressStore(options);
    for (let i = 0; i < 5; i++) await store.addRun(sword('cut-' + i, { createdAt: new Date(2026, 10, 2 + i, 12).toISOString() }));
    await store.addRun(run('box'));
    const raw = await store.exportJSON();
    const copy = createProgressStore({ localStorage: null, indexedDB: null, requestPersistence: null });
    expect(await copy.importJSON(raw)).toBe(true);
    const restored = await copy.load(), original = await store.load();
    expect(restored.swordLifetime).toEqual(original.swordLifetime);
    expect(restored.unlocked).toMatchObject({ cuts: 1, swordSongs: 2 });
    expect(restored.unlockedAt?.['cuts/1']).toBeDefined();
    expect(swordValues(restored)).toEqual([100, 50, 5, 0]);
    // An export from before the sword totals still imports, with values rebuilt from its history.
    const legacy = JSON.parse(raw);
    delete legacy.swordLifetime;
    expect(await copy.importJSON(JSON.stringify(legacy))).toBe(true);
    expect(swordValues(await copy.load())).toEqual([100, 50, 5, 0]);
    expect(await copy.importJSON(JSON.stringify({ ...JSON.parse(raw), swordLifetime: { hits: -1 } }))).toBe(false);
  });

  it('resolves art for all 80 sword stages to an existing file, preferring the sword file once it exists', () => {
    const stages = milestones.filter(stage => swordMilestoneIds.includes(stage.id as never));
    expect(stages).toHaveLength(80);
    for (const stage of stages) {
      const path = milestoneArt(stage, publicFile);
      expect(publicFile(path), path).toBe(true);
      if (!publicFile(stage.imagePath)) {
        expect(path).toBe(`assets/milestones/${swordArtFallback[stage.id as keyof typeof swordArtFallback]}-${stage.grade}.webp`);
      }
      expect(milestoneArt(stage, file => file === stage.imagePath)).toBe(stage.imagePath);
    }
    for (const stage of milestones.slice(0, 200)) {
      expect(stage.fallbackImagePath).toBeUndefined();
      expect(milestoneArt(stage, () => false)).toBe(stage.imagePath);
      expect(publicFile(stage.imagePath)).toBe(true);
    }
  });
});
