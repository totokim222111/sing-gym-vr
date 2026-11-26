import type { Object3D } from 'three';

/** 치비 시트의 표정 12종과 같은 순서 */
export const COACH_EXPRESSIONS = [
  'deadpan',
  'delight',
  'smug',
  'pout',
  'angry',
  'shock',
  'tears',
  'sleepy',
  'suspicious',
  'idea',
  'embarrassed',
  'apology',
] as const;
export type CoachExpression = (typeof COACH_EXPRESSIONS)[number];

export const COACH_ACTIONS = ['idle', 'greet', 'cheer', 'warn', 'praise', 'demoJab', 'demoGuard', 'finish'] as const;
export type CoachAction = (typeof COACH_ACTIONS)[number];

/**
 * 코치 캐릭터 공통 인터페이스. 3D 모델이든 2D 스프라이트든 게임 쪽에서는 이것만 본다.
 */
export interface CoachActor {
  /** 발바닥이 y=0, 정면이 +Z. 크기는 미터 단위. */
  readonly root: Object3D;
  setExpression(e: CoachExpression): void;
  /** idle 이외의 동작은 한 번 재생한 뒤 idle로 돌아온다 */
  play(a: CoachAction): void;
  /** 대사가 나오는 동안 true. 입 모양이나 몸짓으로 말하는 느낌을 낸다. */
  setTalking(on: boolean): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}
