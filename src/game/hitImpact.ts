export const HIT_IMPACT_LEVELS=['soft','normal','strong'] as const;
export type HitImpact=typeof HIT_IMPACT_LEVELS[number];
export const HIT_IMPACT_LABELS={soft:'약',normal:'보통',strong:'강'} satisfies Record<HitImpact,string>;

export function readHitImpact(value:unknown):HitImpact{
  return value==='soft'||value==='strong'?value:'normal';
}
