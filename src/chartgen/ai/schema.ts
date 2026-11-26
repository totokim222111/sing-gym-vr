import type { Difficulty } from '../../songs/library';
import { levels, punchKinds, bodyKinds } from '../settings';
import type { Directive } from '../generate';
import { STEM_ORDER } from '../stemTypes';
import type { ArrangementInput } from './request';

export interface WishInterpretation {
  understood: string;
  applied: { at: string; how: string }[];
  skipped: { what: string; why: string }[];
}
export interface DirectiveAnswer {
  directives: Directive[];
  wish: WishInterpretation;
  comments: { at: string; text: string }[];
}

export function wishTime(at: string) {
  const match = /^(\d{1,4}):([0-5]\d)(\.\d{1,3})?$/.exec(at);
  return match ? 60 * Number(match[1]) + Number(match[2] + (match[3] ?? '')) : undefined;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const shape = (v: unknown, keys: string[], required = keys): v is Record<string, unknown> =>
  record(v) && Object.keys(v).every((key) => keys.includes(key)) && required.every((key) => Object.hasOwn(v, key));
const oneOf = <T>(v: unknown, choices: readonly T[]): v is T => choices.some((choice) => choice === v);
const number = (v: unknown, min = 0, max = 1000): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const text = (v: unknown, allowEmpty = false): v is string =>
  typeof v === 'string' && v.length <= 500 && (allowEmpty && !v.trim() || /\p{Script=Hangul}/u.test(v));
const weights = (v: unknown, keys: readonly string[]) => record(v) && Object.keys(v).length > 0 &&
  Object.entries(v).every(([k, n]) => keys.includes(k) && number(n)) && Object.values(v).some((n) => Number(n) > 0);
const styles = ['auto', 'stream', 'accent', 'squat-run', 'weave-rest', 'rest'] as const;
const stems = [...STEM_ORDER, 'auto'] as const;

function directiveShape(v: unknown, end: number): v is Directive {
  if (!shape(v, ['range', 'difficulties', 'lead', 'support', 'style', 'density', 'moves', 'body', 'runs', 'gridFill'], ['range']) ||
      Object.keys(v).every((k) => k === 'range' || k === 'difficulties')) return false;
  const { range, difficulties, lead, support, style, density, moves, body, runs, gridFill } = v;
  return (range === 'all' || Array.isArray(range) && range.length === 2 &&
      number(range[0], 0, end) && number(range[1], range[0], end + 0.001) && range[1] > range[0]) &&
    (difficulties === undefined || Array.isArray(difficulties) && difficulties.length > 0 &&
      difficulties.length <= levels.length && difficulties.every((d) => oneOf(d, levels))) &&
    (lead === undefined || oneOf(lead, stems)) &&
    (support === undefined || oneOf(support, [...stems, 'none'])) &&
    (style === undefined || oneOf(style, styles)) &&
    (density === undefined || number(density) || shape(density, ['multiplier']) && number(density.multiplier)) &&
    (moves === undefined || weights(moves, punchKinds)) &&
    (body === undefined || shape(body, ['kinds', 'perMinute'], []) && Object.keys(body).length > 0 &&
      (body.kinds === undefined || weights(body.kinds, bodyKinds)) &&
      (body.perMinute === undefined || number(body.perMinute, 0, 120))) &&
    (runs === undefined || oneOf(runs, ['all', 'thin', 'ends'])) &&
    (gridFill === undefined || typeof gridFill === 'boolean');
}

export function parseDirectiveAnswer(value: unknown, input: ArrangementInput): DirectiveAnswer | undefined {
  if (typeof value === 'string') {
    if (value.length > 100_000) return;
    try { value = JSON.parse(value); } catch { return; }
  }
  if (!shape(value, ['directives', 'wish', 'comments'])) return;
  const { directives, wish, comments } = value;
  const end = input.analysis.duration;
  const start = input.range?.start ?? 0, stop = input.range?.end ?? end;
  const allowed = new Set<Difficulty>(input.difficulties ?? levels);
  const at = (v: unknown) => {
    if (v === '전체') return true;
    const t = typeof v === 'string' ? wishTime(v) : undefined;
    return t !== undefined && t >= Math.floor(start) && t < stop;
  };
  if (!Array.isArray(directives) || directives.length > 160 || !directives.every((d) => directiveShape(d, end)) ||
      !shape(wish, ['understood', 'applied', 'skipped']) || !text(wish.understood, !input.wish?.trim()) ||
      !Array.isArray(wish.applied) || wish.applied.length > 160 ||
      !wish.applied.every((v) => shape(v, ['at', 'how']) && at(v.at) && text(v.how)) ||
      !Array.isArray(wish.skipped) || wish.skipped.length > 160 ||
      !wish.skipped.every((v) => shape(v, ['what', 'why']) && text(v.what) && text(v.why)) ||
      !Array.isArray(comments) || comments.length > 160 ||
      !comments.every((v) => shape(v, ['at', 'text']) && at(v.at) && text(v.text))) return;
  const clipped = (directives as Directive[]).flatMap((directive) => {
    const [from, to] = directive.range === 'all' ? [start, stop] : directive.range;
    const a = Math.max(start, from), b = Math.min(stop, to);
    const difficulties = [...new Set(directive.difficulties ?? allowed)].filter((d) => allowed.has(d));
    return a < b && difficulties.length ? [{ ...directive, difficulties,
      range: !input.range && directive.range === 'all' ? 'all' : [a, b] } satisfies Directive] : [];
  });
  if (clipped.length !== directives.length) return;
  return { directives: clipped, wish: wish as unknown as WishInterpretation, comments } as DirectiveAnswer;
}
