/** Blade styles of the dual-sword mode. `beam` is the steady blade of light, `flame` the blazing plasma blade. */
export const bladeChoices = ['beam', 'flame'] as const;
export type BladeStyle = typeof bladeChoices[number];
export const bladeLabels: Record<BladeStyle, string> = { beam: '빛줄기', flame: '불꽃 플라스마' };
export const DEFAULT_BLADE_STYLE: BladeStyle = 'beam';
export const readBladeStyle = (value: unknown): BladeStyle =>
  bladeChoices.includes(value as BladeStyle) ? value as BladeStyle : DEFAULT_BLADE_STYLE;
/** Radius of the blade's bright core (m). Judging treats the blade as a capsule of this radius. */
export const BLADE_RADIUS = .04125;
