import type { Difficulty } from '../../songs/library';
import { LEAD_IN_SECONDS } from '../../game/chart';
import { punchGap, straightRecovery, powerRecovery } from '../playability';
import { bodyLead, bodyRecovery } from '../body';
import type { Analysis } from '../analysis';
import { round } from '../analysis';
import { planSong } from '../generate';
import { planPacing, type Span } from '../pacing';
import { stemProfiles } from '../songPlan';
import { levels, phraseHandLimit, resolveRateLimits, resolveTuning, ruleDefaults, type Settings } from '../settings';
import { STEM_ORDER } from '../stemTypes';

export interface ArrangementInput {
  analysis: Analysis;
  settings: Settings;
  difficulties?: readonly Difficulty[];
  wish?: string;
  range?: Span;
}
export const normalizeWish = (wish?: string) => wish?.trim().slice(0, 1000) ?? '';
export const stemNames = { drums: '드럼', bass: '베이스', vocals: '보컬', other: '멜로디' };
export const difficultyNames = { easy: '쉬움', normal: '보통', hard: '어려움' };
const knownSections: Record<string, string> = {
  intro: '전주', verse: '1절', verse2: '2절', chorus: '후렴', interlude: '간주', bridge: '브리지', outro: '아웃트로',
};
export function songSections(analysis: Analysis, settings: Settings, range?: Span) {
  const measured = planPacing(analysis, settings, resolveTuning(settings, 'normal')).sections;
  const starts = [0, ...new Set([...analysis.sections, ...measured].map(({ t }) => t)
    .filter((t) => t > 0 && t < analysis.duration))].sort((a, b) => a - b);
  // Stored section boundaries take precedence when analysis already found musical parts.
  const stored = analysis.sections.filter(({ type }) => type in knownSections);
  const boundaries = stored.some(({ type }) => type !== 'intro' && type !== 'outro') ? analysis.sections.map(({ t }) => t) : measured.map(({ t }) => t);
  const selected = starts.filter((t) => t === 0 || boundaries.includes(t));
  const troughs = analysis.sections.filter(({ energy, type }, i, all) =>
    i > 0 && i + 1 < all.length && !(type in knownSections) && energy < 0.25 &&
    all[i - 1].energy >= Math.max(0.45, energy * 2.3));
  return selected.flatMap((t, i) => {
    const end = selected[i + 1] ?? analysis.duration;
    const start = Math.max(t, range?.start ?? 0), stop = Math.min(end, range?.end ?? analysis.duration);
    if (start >= stop) return [];
    const type = [...stored, ...measured].find((s) => Math.abs(s.t - t) < 0.01 && s.type in knownSections)?.type;
    const trough = troughs.some((s) => s.t >= t - 0.01 && s.t < end && (!range || s.t >= start));
    return [{ start, end: stop, name: type ? knownSections[type] : trough ? '간주' : (i + 1) + '구간' }];
  });
}

const compact = (n: number) => round(n, 2);
function summarize<T extends string>(items: [T, number][]) {
  const weights = new Map<T, number>();
  for (const [item, weight] of items) weights.set(item, (weights.get(item) ?? 0) + weight);
  return [...weights].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key]) => key).join('/');
}

export function buildArrangementRequest(input: ArrangementInput) {
  const { analysis, settings, range } = input;
  if (!analysis.stems) throw Error('악기별 분석이 필요해요.');
  const difficulties = input.difficulties ?? levels;
  const plan = planSong(analysis, settings, [], difficulties);
  const sections = songSections(analysis, settings, range).map(({ name, start, end }) => {
    const profiles = stemProfiles(analysis.stems!, start, end, plan.period);
    const stems = STEM_ORDER.map((stem) => {
      const p = profiles[stem];
      return [p.onsetRate, p.heldShare, p.level].map(compact);
    });
    const automatic = difficulties.map((d) => {
      const { beats, bodies } = plan.arrangement[d];
      const overlapping = beats.flatMap((b) => {
        const seconds = Math.min(end, b.end) - Math.max(start, b.start);
        return seconds > 0 ? [{ ...b, seconds }] : [];
      });
      const width = overlapping.reduce((n, b) => n + b.seconds, 0);
      const moves = bodies.filter(({ note }) => note.t >= start && note.t < end);
      return [
        summarize(overlapping.map((b) => [b.lead, b.seconds])),
        summarize(overlapping.map((b) => [b.support, b.seconds])),
        summarize(overlapping.map((b) => [b.style, b.seconds])),
        compact(overlapping.reduce((n, b) => n + b.density * b.seconds, 0) / (width || 1)),
        summarize(moves.map(({ note }) => [note.k, 1])),
        compact((moves.length * 60) / (end - start)),
      ];
    });
    return [round(start, 3), round(end, 3), name, stems, automatic];
  });
  const payload = JSON.stringify({
    seconds: round(analysis.duration, 3), range: range ? [round(range.start, 3), round(range.end, 3)] : 'all',
    difficulties, settings,
    ladder: difficulties.map((d) => [d, (settings.hpm?.[d] ?? ruleDefaults.hpm[d]) / 60,
      d === 'hard' ? null : resolveRateLimits(settings, d), phraseHandLimit(settings, d)]),
    effectiveEnd: analysis.loudness?.effectiveEnd,
    engine: {
      firstNoteSeconds: LEAD_IN_SECONDS, maxTargetHitsPerSecond: 8, minPunchGap: punchGap,
      sameHandStraight: straightRecovery, sameHandPower: powerRecovery, bodyLead, bodyRecovery,
      squatSeconds: [0.5, 4], squatRecoverySeconds: 3, maxSquatSecondsPer30: 10.5,
      hardWorkSeconds: [5, 7], hardRecoverySeconds: [1, 2],
    },
    wish: normalizeWish(input.wish), sections,
  });
  const instructions = [
    'You are the music director for a VR rhythm workout. Return one strict JSON object, no markdown, no tools.',
    'Read the song sheet below. Section rows are [startSeconds,endSeconds,name,stems,automatic].',
    'Stems are in order ' + STEM_ORDER.join(', ') + ' (드럼, 베이스, 멜로디, 보컬); each is [eventsPerSecond,sustainShare,level].',
    'Automatic rows follow difficulties order: [lead,support,style,targetHitsPerSecond,bodyKinds,bodyPerMinute].',
    'Ladder rows are [difficulty (쉬움/보통/어려움),targetHitsPerSecond,rateLimits,sameHandMax].',
    'Easy and normal rateLimits override requested density. Hard keeps measured runs whole. Every difficulty ends by effectiveEnd when supplied.',
    'Priority: engine and physical safety, then owner wish, then automatic plan. The generator places all notes.',
    'With a wish, target the named times, sections and difficulties. Keep automatic defaults for unmentioned areas.',
    'With no wish, vary leads and styles between musical sections, and explain why in Korean comments.',
    'Use section names when known. Use stem and level changes to identify musical equivalents in numbered regions only if the evidence supports it.',
    'Return exactly {"directives":[],"wish":{"understood":"","applied":[{"at":"","how":""}],"skipped":[{"what":"","why":""}]},"comments":[{"at":"","text":""}]}.',
    'Keep each directive brief and use only the fields required. A directive has range (required: "all" or [startSeconds,endSeconds]); other fields are optional:',
    'difficulties (array: easy, normal, hard), lead (drums, bass, vocals, other, auto), support (same plus none),',
    'style (auto, stream, accent, squat-run, weave-rest, rest), density (target hits/s up to 8 or {"multiplier":number}),',
    'moves (weights keyed by straight,hook,upper,down), body ({"kinds":weights keyed by squat,weave,step,guard,"perMinute":number}, each field optional),',
    'runs (all, thin, ends), gridFill (boolean). Use style squat-run for 스쿼트 중 연타. For more squats, specify weights and a higher perMinute.',
    'Later directives override earlier ones on overlap. Include only the requested difficulties and ranges. "all" is scoped to the supplied range/difficulties.',
    'For increased density, use a multiplier or explicit density and gridFill if necessary. Preserve available requested lead attacks. Use support none if explicitly excluding the other instrument.',
    'Write wish.understood, wish.applied, wish.skipped and comments in polite conversational Korean (해요체), without internal IDs or implementation terms. Use MM:SS for all displayed times. The at field is "전체" or the target start as MM:SS. Report requests you can infer as applied intent; the generator reports actual blocked counts separately.',
    'If there is no wish, use an empty understood string and empty applied/skipped arrays. Group contiguous targets with the same directive.',
  ].join('\n');
  return { instructions, payload };
}
