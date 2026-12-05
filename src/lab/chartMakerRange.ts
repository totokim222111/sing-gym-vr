import type { GeneratedChart, Settings } from '../chartgen/generate';
import { round, type Analysis } from '../chartgen/analysis';
import { focusNames, regenerateRange, type Focus, type RangeOptions } from '../chartgen/range';
import { trimChartLeadIn } from '../chartgen/leadIn';
import { notesFromTaps, snapTaps } from '../chartgen/taps';
import { bodyLead, bodyRecovery, endOf } from '../chartgen/body';
import { presets } from '../chartgen/settings';
import type { Span } from '../chartgen/pacing';
import { LEAD_IN_SECONDS } from '../game/chart';
import { chartStats } from '../records/chartStats';
import { Timeline, stamp } from './chartMakerTimeline';
import type { Difficulty } from '../songs/library';
import { fillRange, icon } from './chartMakerControls';
import { mountTapTake, type Take } from './chartMakerTaps';
import { aiError, arrange, ArrangementError, hasStemAnalysis, renderAiJob, renderWish, type mountAi } from './chartMakerAi';
import { stemNames, type WishInterpretation } from '../chartgen/ai';
import { alternativesFor, regenerateRange as regeneratePlanRange, type Directive } from '../chartgen/generate';
import { rangeNoteKey } from '../chartgen/planRange';
import { stemProfiles } from '../chartgen/songPlan';
import { STEM_ORDER } from '../chartgen/stemTypes';
import type { Note } from '../game/types';

export type Charts = Record<Difficulty, GeneratedChart>;
interface Edit {
  range: Span;
  focus: Focus[];
  levels: Difficulty[];
  options: RangeOptions;
  seed: number;
  take?: Pick<Take, 'taps' | 'syncMs' | 'snap'>;
  ai?: Partial<Record<Difficulty, AiSlice>>;
  composition?: { directives: Directive[]; settings: Settings; mode: 'ai' | 'alternative' };
}
interface AiSlice {
  bpm: number;
  offset: number;
  context: Note[];
  notes: Note[];
  motifs?: GeneratedChart['motifs'];
}
export interface RangeDocument {
  base: Charts;
  edits: Edit[];
}
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const inp = (id: string) => el<HTMLInputElement>(id);
const btn = (id: string) => el<HTMLButtonElement>(id);
const names = { easy: '쉬움', normal: '보통', hard: '어려움' };
const within = (range: Span, t: number) => t >= range.start && t < range.end;
const touches = (range: Span, motif: NonNullable<GeneratedChart['motifs']>[number]) =>
  motif.hits.some((t) => within(range, t)) || (motif.body !== undefined && within(range, motif.body));
function seamNotes(chart: GeneratedChart, range: Span) {
  // The squat tuning allows up to 20 seconds of recovery. Also retain the
  // bordering lateral moves, whose alternation can span a longer silence.
  const left = range.start - 20, right = range.end + 20;
  const before = chart.notes.filter((note) => note.t < left).reverse();
  const after = chart.notes.filter((note) => note.t >= right);
  const moves = (notes: Note[]) =>
    (['weave', 'step'] as const).map((kind) => notes.find((n) => n.k === kind)).filter((n) => n !== undefined);
  return [...moves(before),
    ...chart.notes.filter((note) => note.t < right && (note.k === 'punch' ? note.t : endOf(note)) >= left),
    ...moves(after)];
}
function replayAi(chart: GeneratedChart, range: Span, patch: AiSlice) {
  if (chart.bpm !== patch.bpm || chart.offset !== patch.offset ||
    JSON.stringify(seamNotes(chart, range)) !== JSON.stringify(patch.context))
    throw Error('AI 구간과 겹치는 채보가 달라졌어요. 해당 AI 편집을 되돌린 뒤 다시 시도해 주세요.');
  const notes = [
    ...chart.notes.filter((n) => n.t < range.start),
    ...patch.notes,
    ...chart.notes.filter((n) => n.t >= range.end),
  ];
  const motifs = [...(chart.motifs ?? []).filter((motif) => !touches(range, motif)), ...(patch.motifs ?? [])]
    .sort((a, b) => a.start - b.start);
  const result = { ...chart, notes, motifs };
  const stats = chartStats(result);
  return { ...result, difficulty: { ...result.difficulty, avgHPM: round(stats.avgHPM, 2), peakHPM: stats.peakHPM } };
}

function replayAuto(chart: GeneratedChart, op: Edit, guide: GeneratedChart, analysis?: Analysis) {
  const features = analysis?.source === 'stems' ? analysis : { ...chart, loudness: analysis?.loudness };
  const generate = (source: GeneratedChart) => regenerateRange(source, features, op.range, op.focus, op.options, op.seed);
  try {
    const result = generate(chart);
    return { chart: result, guide: guide === chart ? result : guide };
  } catch (error) {
    if (guide === chart || op.options.applyToRepeats) throw error;
    // The automatic generator validates the full chart. A deliberate fast take
    // elsewhere may violate its spacing rules. Generate from the automatic chart,
    // then check both seams against the actual notes before keeping the new slice.
    const generated = generate(guide);
    chart = trimChartLeadIn(chart);
    const start = Math.max(LEAD_IN_SECONDS, op.range.start), { end } = op.range;
    const before = chart.notes.filter((note) => note.t < start);
    const after = chart.notes.filter((note) => note.t >= end);
    const left = before.at(-1);
    const right = after[0];
    const gap = presets[chart.difficulty.id].gap;
    const clearance = before.reduce((t, note) => note.k === 'punch' ? t : Math.max(t, endOf(note) + bodyRecovery), -Infinity);
    const inside = generated.notes.filter((note) => {
      if (note.t < start || note.t >= end) return false;
      const finish = note.k === 'punch' ? note.t : endOf(note);
      const head = note.k === 'punch' ? note.t : note.t - bodyLead;
      const tail = note.k === 'punch' ? finish : finish + bodyRecovery;
      return note.t - (left?.t ?? -Infinity) >= gap - 1e-6 &&
        (right?.t ?? Infinity) - note.t >= gap - 1e-6 && head > clearance &&
        (note.k === 'punch' || head > (left?.t ?? -Infinity)) &&
        tail < (right && right.k !== 'punch' ? right.t - bodyLead : right?.t ?? Infinity);
    });
    if (!inside.length) throw error;
    const notes = [...before, ...inside, ...after];
    const punchTimes = new Set(notes.filter((note) => note.k === 'punch').map((note) => note.t));
    const bodyTimes = new Set(notes.filter((note) => note.k !== 'punch').map((note) => note.t));
    const motifs = generated.motifs?.filter((motif) => motif.hits.every((t) => punchTimes.has(t)))
      .map((motif) => motif.body !== undefined && !bodyTimes.has(motif.body) ? { ...motif, body: undefined } : motif);
    const result = { ...generated, notes, motifs };
    const stats = chartStats(result);
    return {
      chart: { ...result, difficulty: { ...result.difficulty, avgHPM: round(stats.avgHPM, 2), peakHPM: stats.peakHPM } },
      guide: generated,
    };
  }
}

function clock(t: number) {
  const hundredths = Math.round(t * 100);
  const fraction = hundredths % 100;
  return stamp(Math.floor(hundredths / 100)) + (fraction ? '.' + String(fraction).padStart(2, '0') : '');
}
export function mountRange(
  timeline: Timeline,
  audio: HTMLAudioElement,
  state: () => {
    charts: Charts;
    level: Difficulty;
    levels: Difficulty[];
    settings: () => Settings;
    ready: boolean;
    analysis?: Analysis;
    file?: File;
  },
  apply: (charts: Charts) => void,
  draw: () => void,
  context: () => AudioContext,
  ai: ReturnType<typeof mountAi> | undefined,
  aiChanged: () => void,
  seek: (time: number) => void,
) {
  let base: Charts | undefined,
    edits: Edit[] = [],
    undo: Edit[][] = [],
    redo: Edit[][] = [],
    looping = false;
  const status = el('range-status');
  let fade: ReturnType<typeof setTimeout> | undefined;
  function report(text: string, error = false, persistent = false) {
    clearTimeout(fade);
    status.classList.remove('faded');
    status.classList.toggle('error', error);
    status.textContent = text;
    if (text && !error && !persistent) fade = setTimeout(() => status.classList.add('faded'), 2500);
  }
  const focused = () =>
    Array.from(
      document.querySelectorAll<HTMLInputElement>('#focus-choices input:checked'),
      (n) => n.value as Focus,
    );
  const punches: Focus[] = ['jab', 'straight', 'hook', 'upper'];
  for (const id of Object.keys(focusNames) as Focus[]) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    const punch = punches.includes(id);
    label.className = 'choice-chip focus-chip';
    box.type = 'checkbox';
    box.value = id;
    if (id === 'step' || id === 'guard') label.classList.add('auto-focus');
    box.checked = id === 'jab' || id === 'straight';
    label.innerHTML = icon(id);
    label.prepend(box);
    label.append(focusNames[id]);
    el(punch ? 'focus-punch' : 'focus-body').append(label);
  }
  function list() {
    btn('undo-range').disabled = !undo.length;
    btn('redo-range').disabled = !redo.length;
    const history = el('range-history');
    history.replaceChildren();
    for (const [i, op] of edits.entries()) {
      const row = document.createElement('li');
      const summary = document.createElement('div');
      const time = document.createElement('b');
      const strip = document.createElement('div');
      const marker = document.createElement('span');
      const text = document.createElement('small');
      const remove = document.createElement('button');
      const duration = base![op.levels[0]].duration;
      time.textContent = clock(op.range.start) + ' – ' + clock(op.range.end);
      strip.className = 'history-strip';
      strip.setAttribute('aria-hidden', 'true');
      marker.style.left = (100 * op.range.start) / duration + '%';
      marker.style.width = (100 * (op.range.end - op.range.start)) / duration + '%';
      strip.append(marker);
      text.textContent = [op.composition?.mode === 'alternative' ? '대안 채보' : op.ai || op.composition ? 'AI로 다시 만들기' : op.take ? '두드려 만들기' : '', op.focus.map((k) => focusNames[k]).join(' · '),
        op.levels.map((d) => names[d]).join(' · ')].filter(Boolean).join(' / ');
      summary.append(time, strip, text);
      remove.className = 'quiet';
      remove.textContent = '되돌리기';
      remove.onclick = () => {
        tapTake.reset();
        commit(edits.filter((_, index) => index !== i));
      };
      row.append(summary, remove);
      history.append(row);
    }
  }
  function applyTake(chart: GeneratedChart, op: Edit, level: Difficulty) {
    const { take, range, focus, seed } = op;
    const { analysis } = state();
    if (!analysis || !take) return chart;
    const result = notesFromTaps({ analysis, chart, range, taps: take.taps, seed, focus,
      difficulty: level, snap: take.snap, offset: take.syncMs / 1000, leadHand: op.options.southpaw ? 'R' : 'L' });
    if (result === chart) return chart;
    const inside = (time: number) => time >= range.start && time < range.end;
    return {
      ...result,
      motifs: result.motifs?.filter((motif) => !motif.hits.some(inside)).map((motif) =>
        motif.body !== undefined && inside(motif.body) ? { ...motif, body: undefined } : motif),
      omissions: chart.omissions?.filter((entry) => !inside(chart.offset + entry.b * 60 / chart.bpm)),
    };
  }
  function rebuild(next: Edit[], source = base) {
    const { ready, analysis } = state();
    if (!source || !ready) throw Error('채보를 준비하고 있어요.');
    const charts = { ...source };
    const guides = { ...source };
    for (const op of next) {
      if (op.composition && analysis) {
        const { directives, settings } = op.composition;
        const { bpm, offset } = charts[op.levels[0]];
        Object.assign(charts, regeneratePlanRange(charts, analysis, [op.range.start, op.range.end],
          directives, { ...settings, bpm, offset }, op.levels));
        continue;
      }
      for (const d of op.levels) {
        const patch = op.ai?.[d];
        if (patch) charts[d] = replayAi(charts[d], op.range, patch);
        else if (op.take) charts[d] = applyTake(charts[d], op, d);
        else {
          const result = replayAuto(charts[d], op, guides[d], analysis);
          charts[d] = result.chart;
          guides[d] = result.guide;
        }
      }
    }
    edits = next;
    for (const d of new Set(next.flatMap(op => op.levels))) charts[d] = trimChartLeadIn(charts[d]);
    apply(charts);
    list();
    report(next.length ? '구간 편집을 반영했어요.' : '원래 채보로 돌아왔어요.');
  }
  function commit(next: Edit[]) {
    const previous = edits;
    try {
      rebuild(next);
      clearAlternative();
      refreshAlternatives();
      undo.push(previous);
      redo = [];
      list();
      return true;
    } catch (e) {
      report((e as Error).message, true);
      return false;
    }
  }
  function travel(from: Edit[][], to: Edit[][]) {
    if (!from.length) return;
    tapTake.reset();
    const previous = edits;
    try {
      rebuild(from.at(-1)!);
      clearAlternative();
      refreshAlternatives();
      from.pop();
      to.push(previous);
      list();
    } catch (e) {
      report((e as Error).message, true);
    }
  }
  btn('undo-range').onclick = () => travel(undo, redo);
  btn('redo-range').onclick = () => travel(redo, undo);
  function select(start: number, end: number, snapTo = 0, write = true) {
    if (!base) return;
    const c = base[state().level],
      bar = 240 / c.bpm;
    if (c.duration <= LEAD_IN_SECONDS) {
      timeline.selection = undefined;
      clearAlternative();
      refreshAlternatives();
      showWish();
      el('range-span').textContent = '';
      tapTake.updateControls();
      refreshAi();
      draw();
      return;
    }
    if (snapTo) {
      const snap = (t: number) => c.offset + Math.round((t - c.offset) / snapTo) * snapTo;
      start = snap(start);
      end = Math.max(start + snapTo, snap(end));
    }
    start = Math.max(LEAD_IN_SECONDS, Math.min(c.duration - 0.01, start));
    end = Math.min(c.duration, Math.max(start + 0.01, end));
    if (timeline.selection?.start !== start || timeline.selection.end !== end) {
      showWish();
      clearAlternative();
    }
    timeline.selection = { start, end };
    refreshAlternatives();
    if (write) {
      inp('range-start').value = clock(start);
      inp('range-length').value = String(
        Number(((end - start) / (inp('range-unit').value === 'bars' ? bar : 1)).toFixed(3)),
      );
    }
    el('range-span').textContent = clock(start) + ' – ' + clock(end);
    tapTake.updateControls();
    refreshAi();
    draw();
  }
  function fromFields(event: Event) {
    if (!base) return;
    const bar = 240 / base[state().level].bpm;
    if (event.target === inp('range-unit') && timeline.selection) {
      select(timeline.selection.start, timeline.selection.end);
      return;
    }
    const text = inp('range-start').value,
      match = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(text);
    const length = inp('range-length').valueAsNumber;
    if (!match || !(length > 0) || (match[1] && Number(match[2]) >= 60)) {
      timeline.selection = undefined;
      clearAlternative();
      refreshAlternatives();
      showWish();
      el('range-span').textContent = '';
      tapTake.updateControls();
      refreshAi();
      report('시작과 길이를 확인해 주세요.', true);
      draw();
      return;
    }
    const start = Number(match[1] ?? 0) * 60 + Number(match[2]);
    select(
      start,
      start + length * (inp('range-unit').value === 'bars' ? bar : 1),
      inp('bar-snap').checked ? bar : 0,
      event.type !== 'input' || event.target === inp('bar-snap'),
    );
    if (timeline.selection) timeline.center(timeline.selection.start);
    draw();
    report('');
  }
  for (const id of ['range-start', 'range-length', 'range-unit', 'bar-snap'])
    inp(id).oninput = fromFields;
  for (const id of ['range-start', 'range-length']) inp(id).onchange = fromFields;
  for (const step of document.querySelectorAll<HTMLButtonElement>('[data-range-step]')) {
    step.onclick = () => {
      const range = timeline.selection;
      if (!base || !range) return;
      const bar = 240 / base[state().level].bpm;
      const by = Number(step.dataset.rangeDelta) * (inp('bar-snap').checked ? bar : 0.1);
      const length = range.end - range.start;
      const moveStart = step.dataset.rangeStep === 'start';
      const start = moveStart ? Math.max(LEAD_IN_SECONDS, range.start + by) : range.start;
      select(start, start + Math.max(0.01, length + (moveStart ? 0 : by)));
      if (timeline.selection) timeline.center(timeline.selection.start);
      draw();
      report('');
    };
  }
  const canvas = el('timeline');
  let origin: { time: number; x: number; pointer: number } | undefined;
  let dragged = false;
  canvas.onpointerdown = (e) => {
    dragged = false;
    if (!base || !state().ready || tapTake.active() || aiPending() ||
      canvas.closest<HTMLElement>('#workspace')?.querySelector<HTMLElement>('.range-panel')?.inert ||
      e.button !== 0 || !e.isPrimary) return;
    origin = { time: timeline.timeAt(e), x: e.clientX, pointer: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  };
  function selectDrag(e: PointerEvent) {
    if (!origin || origin.pointer !== e.pointerId || !base) return;
    const now = timeline.timeAt(e);
    if (Math.abs(e.clientX - origin.x) < 4 && !dragged) return;
    dragged = true;
    select(Math.min(origin.time, now), Math.max(origin.time, now), e.altKey ? 0 : 60 / base[state().level].bpm);
  }
  canvas.onpointermove = selectDrag;
  canvas.onpointerup = (event) => {
    selectDrag(event);
    if (origin?.pointer === event.pointerId) origin = undefined;
  };
  canvas.onlostpointercapture = (event) => {
    if (origin?.pointer === event.pointerId) origin = undefined;
  };
  canvas.addEventListener(
    'click',
    (e) => {
      if (dragged) {
        e.stopImmediatePropagation();
        dragged = false;
      }
    },
    true,
  );
  function loop(on: boolean) {
    looping = on;
    btn('range-loop').setAttribute('aria-pressed', String(on));
  }
  btn('range-loop').onclick = async () => {
    const r = timeline.selection;
    if (!r) return;
    loop(!looping);
    if (!looping) {
      audio.pause();
      return;
    }
    audio.currentTime = r.start;
    try {
      await audio.play();
    } catch {
      loop(false);
      report('음원을 재생할 수 없어요.', true);
    }
  };
  function tick() {
    const r = timeline.selection;
    if (looping && r && audio.currentTime >= r.end - 0.015) audio.currentTime = r.start;
  }
  audio.addEventListener('ended', () => {
    if (looping && timeline.selection) {
      audio.currentTime = timeline.selection.start;
      void audio.play().catch(() => loop(false));
    }
  });
  const density = inp('range-density');
  function updateDensity() {
    const n = density.valueAsNumber;
    const value = n ? (n > 0 ? '+' : '−') + Math.abs(n) + '%' : '기본';
    el('range-density-value').textContent = value;
    density.setAttribute('aria-valuetext', value);
    fillRange(density);
  }
  density.oninput = updateDensity;
  updateDensity();
  const scope = () => inp('range-levels').value === 'all' ? [...state().levels] : [state().level];
  const southpaw = () => inp('stance').value === 'southpaw';
  btn('make-range').onclick = () => {
    const r = timeline.selection,
      s = state();
    if (!r || !s.ready) return;
    const { preset, tuning, hpm, maxRun } = s.settings();
    commit([
      ...edits,
      {
        range: { ...r },
        focus: focused(),
        levels: scope(),
        options: {
          southpaw: southpaw(),
          density: inp('range-density').valueAsNumber,
          settings: { preset, tuning, hpm, maxRun },
        },
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
      },
    ]);
  };
  type Alternative = ReturnType<typeof alternativesFor>[number];
  let alternativeTimer: ReturnType<typeof setTimeout> | undefined;
  let alternativeDraft: { op: Edit; charts: Partial<Charts>; choice: HTMLButtonElement; badge: HTMLElement } | undefined;
  const alternativePending = () => !!alternativeDraft;
  function clearAlternative() {
    if (!alternativeDraft) return;
    alternativeDraft.choice.setAttribute('aria-pressed', 'false');
    alternativeDraft.badge.hidden = true;
    alternativeDraft = undefined;
    el('alternative-review').hidden = true;
    aiChanged();
    draw();
  }
  function alternativeSummary(notes: Note[], seconds: number) {
    const count = notes.filter((n) => n.k === 'punch').length;
    const kinds = { squat: '스쿼트', weave: '위빙', step: '스텝', guard: '가드' };
    return [
      count ? `초당 ${(count / seconds).toFixed(1)}타` : '',
      ...Object.entries(kinds).flatMap(([kind, name]) => {
        const count = notes.filter((n) => n.k === kind).length;
        return count ? [name + ' ' + count + '번'] : [];
      }),
    ].filter(Boolean).join(' · ') || '노트 없음';
  }
  function alternativeHeading(a: Alternative) {
    const leads = a.equivalent.flatMap(({ lead }) => lead && lead !== 'auto' ? [stemNames[lead]] : []);
    const styles = a.equivalent.flatMap(({ style }) => style === 'squat-run' ? ['스쿼트 중 연타'] :
      style === 'weave-rest' ? ['위빙으로 쉬기'] : []);
    return [leads.length ? leads.join('·') + ' 따라' : '', ...styles].filter(Boolean).join(' / ');
  }
  function refreshAlternatives() {
    clearTimeout(alternativeTimer);
    const s = state();
    btn('range-current-level').textContent = names[s.level] + '만';
    if (inp('range-mode').value !== 'alternative') return;
    clearAlternative();
    const list = el('alternative-choices'), stems = el('alternative-stems'), status = el('alternative-notice');
    list.replaceChildren();
    stems.replaceChildren();
    const r = timeline.selection, chart = s.charts?.[s.level];
    const features = s.analysis?.stems;
    const message = (text: string) => { status.textContent = text; status.hidden = !text; };
    el('alternative-hint').textContent = r ? '따라갈 악기나 구성을 골라 미리 들어 보세요.'
      : '구간을 끌어 잡고, 따라갈 악기나 구성을 골라 바꿔요.';
    if (!s.ready || !r || !chart) { message(''); return; }
    if (!features) { message('악기별 분석으로 다시 만들어 주세요.'); return; }
    const width = r.end - r.start;
    const profiles = stemProfiles(features, r.start, r.end, 60 / chart.bpm);
    const scale = Math.max(8, ...STEM_ORDER.map((stem) => profiles[stem].onsetRate));
    for (const stem of ['drums', 'bass', 'vocals', 'other'] as const) {
      const li = document.createElement('li'), name = document.createElement('span');
      const track = document.createElement('span'), bar = document.createElement('span');
      const rate = document.createElement('span'), sustain = document.createElement('span');
      const p = profiles[stem];
      name.textContent = stemNames[stem];
      track.className = 'stem-track';
      track.setAttribute('aria-hidden', 'true');
      bar.style.width = (100 * p.onsetRate / scale) + '%';
      track.append(bar);
      rate.textContent = `초당 소리 ${p.onsetRate.toFixed(1)}번`;
      if (p.heldShare > 0) sustain.textContent = '긴 음 있음';
      li.append(name, track, rate, sustain);
      stems.append(li);
    }
    const current = document.createElement('li');
    current.className = 'alternative-current';
    current.textContent = '지금 · ' + alternativeSummary(chart.notes.filter((n) => within(r, n.t)), width);
    list.append(current);
    message('대안 채보를 만드는 중이에요…');
    alternativeTimer = setTimeout(() => {
      try {
        const settings = s.settings();
        const range = [r.start, r.end] as const;
        const alternatives = alternativesFor(s.analysis!, range, s.level, settings, chart);
        const currentKey = rangeNoteKey(chart.notes, range);
        let selectable = false;
        for (const a of alternatives) {
          const summary = alternativeHeading(a) + ' · ' +
            alternativeSummary(a.chart.notes.filter((n) => within(r, n.t)), width);
          if (rangeNoteKey(a.chart.notes, range) === currentKey) {
            current.textContent = summary + ' · 지금과 같음';
            continue;
          }
          selectable = true;
          const row = document.createElement('li'), option = document.createElement('button');
          const badge = document.createElement('span');
          option.type = 'button';
          badge.className = 'alternative-preview-state';
          badge.textContent = ' · 미리 보는 중';
          badge.hidden = true;
          option.append(summary, badge);
          option.setAttribute('aria-pressed', 'false');
          option.onclick = () => {
            clearAlternative();
            try {
              const levels = scope();
              const directives = [{ ...a.directive, difficulties: levels }];
              const charts = levels.length === 1 ? { [s.level]: a.chart } :
                regeneratePlanRange(s.charts, s.analysis!, range, directives, settings, levels);
              const op: Edit = { range: { ...r }, levels, focus: [], options: {}, seed: 0,
                composition: { directives, settings, mode: 'alternative' } };
              alternativeDraft = { op, charts, choice: option, badge };
              option.setAttribute('aria-pressed', 'true');
              badge.hidden = false;
              el('alternative-review').hidden = false;
              aiChanged();
              seek(r.start);
              draw();
            } catch (error) {
              report((error as Error).message, true);
            }
          };
          row.append(option);
          list.append(row);
        }
        message(selectable ? '' : '이 구간은 바꿀 만한 대안이 없어요. 구간을 넓히거나 AI에게 맡겨 보세요.');
      } catch {
        message('이 구간의 대안 채보를 만들지 못했어요.');
      }
    }, 120);
  }
  btn('alternative-apply').onclick = () => {
    if (alternativeDraft) commit([...edits, alternativeDraft.op]);
  };
  btn('alternative-discard').onclick = clearAlternative;
  let draftCharts: Partial<Charts> = {};
  let draftEdits: Edit[] | undefined;
  let aiRun: symbol | undefined;
  let aiDraft: { op: Edit; charts: Partial<Charts> } | undefined;
  const wishField = el<HTMLTextAreaElement>('ai-range-wish');
  function showWish(wish?: WishInterpretation, ruleLimits?: readonly string[]) {
    renderWish(el('ai-range-interpretation'), wish, seek, ruleLimits);
  }
  const aiPending = () => !!(aiRun || aiDraft);
  function refreshAi() {
    const stateNow = state();
    const enabled = !!ai && ai.ready() && hasStemAnalysis(stateNow.analysis);
    const active = aiPending();
    el('ai-range-choice').hidden = !ai;
    btn('ai-range-make').disabled = !enabled || !stateNow.ready || !timeline.selection || active;
    el('ai-range-hint').hidden = enabled;
    el('ai-range-review').hidden = !aiDraft;
    el('ai-range-job').hidden = !aiRun;
    el('ai-range-make').hidden = active;
    wishField.inert = active;
    el('range-selection').inert = active || tapTake.active();
    el('range-levels').parentElement!.parentElement!.inert = active;
    inp('range-mode').parentElement!.inert = active;
    el('range-history').inert = active;
    el('undo-range').parentElement!.inert = active;
    document.querySelector<HTMLElement>('.global-tuning')!.inert = active;
  }
  function clearAi() {
    if (!aiPending()) return;
    if (aiRun) void ai?.cancel();
    aiRun = undefined;
    aiDraft = undefined;
    refreshAi();
    aiChanged();
    draw();
  }
  const tapTake = mountTapTake({
    read: () => {
      const s = state();
      return { ...s, range: timeline.selection, chart: s.charts?.[s.level] };
    },
    context,
    pause: () => { loop(false); audio.pause(); },
    showView: (vr) => {
      const button = btn(vr ? 'show-vr' : 'show-timeline');
      if (!el('preview-modes').hidden && button.getAttribute('aria-pressed') === 'false') button.click();
    },
    position: (time) => { audio.currentTime = time; draw(); },
    draw: () => { timeline.tapMarks = tapTake.marks(); draw(); },
    changed: updateTake,
    preview: () => draftCharts[state().level],
    apply: () => {
      const op = draftEdits?.at(-1);
      return !!op && Object.keys(draftCharts).length > 0 && commit([...edits, op]);
    },
    report,
  });
  function updateTake() {
    const take = tapTake.draft();
    const s = state();
    timeline.tapMarks = tapTake.marks();
    el('range-selection').inert = tapTake.active() || aiPending();
    draftCharts = {};
    draftEdits = undefined;
    let message = '', warning = '';
    if (take && s.ready) {
      const { taps, syncMs, snap, range, seed } = take;
      const focus = focused().filter((kind) => kind !== 'step' && kind !== 'guard');
      const op = { range, seed, focus, levels: scope(), options: { southpaw: southpaw() }, take: { taps, syncMs, snap } };
      draftEdits = [...edits, op];
      for (const d of op.levels) {
        const chart = applyTake(s.charts[d], op, d);
        if (chart !== s.charts[d]) draftCharts[d] = chart;
      }
      const early = s.analysis && (snap ? snapTaps(s.analysis, taps, range) : taps)
        .some((tap) => tap.t + syncMs / 1000 < LEAD_IN_SECONDS);
      const skipped = op.levels.filter((d) => !draftCharts[d]).map((d) => names[d]);
      message = `${taps.length}번 두드렸어요 · 아직 적용 전이에요.`;
      if (take.earlyTaps) warning = `처음 ${LEAD_IN_SECONDS}초에 누른 입력은 제외했어요.`;
      else if (early) warning = `처음 ${LEAD_IN_SECONDS}초에 들어간 노트는 제외했어요.`;
      if (skipped.length) warning += ` ${skipped.join(' · ')} 구간에 놓을 수 있는 노트가 없어요.`;
    }
    el('tap-review-notice').textContent = message;
    el('tap-review-notice').hidden = !message;
    el('tap-review-warning').textContent = warning.trim();
    el('tap-review-warning').hidden = !warning;
    btn('tap-apply').disabled = !Object.keys(draftCharts).length;
    aiChanged();
    draw();
  }
  inp('range-mode').onchange = () => {
    const mode = inp('range-mode').value;
    const tapMode = mode === 'tap', aiMode = mode === 'ai', alternativeMode = mode === 'alternative';
    tapTake.reset();
    clearAlternative();
    el('range-default-hint').hidden = alternativeMode;
    el('alternative-range-controls').hidden = !alternativeMode;
    el('range-mode').closest<HTMLElement>('.range-panel')!.classList.toggle('alternative-mode', alternativeMode);
    refreshAlternatives();
    report('');
    el('range-mode').closest<HTMLElement>('.range-panel')!.classList.toggle('tap-mode', tapMode);
    el('range-mode').closest<HTMLElement>('.range-panel')!.classList.toggle('ai-mode', aiMode);
    el('tap-range-controls').hidden = !tapMode;
    el('ai-range-controls').hidden = !aiMode;
    el('auto-range-controls').hidden = el('range-density-control').hidden = mode !== 'auto';
    refreshAi();
  };
  wishField.oninput = () => {
    const chart = state().charts?.[state().level];
    if (chart) ai?.preferences.setWish('range', chart.songId, wishField.value);
    showWish();
    refreshAi();
  };
  btn('ai-range-make').onclick = async () => {
    const s = state(), r = timeline.selection;
    const wish = wishField.value.trim();
    if (!ai?.ready() || !s.ready || !r || !hasStemAnalysis(s.analysis) || aiPending()) return;
    const token = Symbol();
    const range = { ...r }, requested = scope();
    aiRun = token;
    showWish();
    report('');
    refreshAi();
    aiChanged();
    try {
      const settings = s.settings();
      const result = await arrange(ai, { analysis: s.analysis!, settings, range, wish },
        requested, (progress) => { if (aiRun === token) renderAiJob('ai-range', progress); }, undefined, s.charts);
      if (aiRun !== token) return;
      showWish(result.report.wish, result.report.ruleLimits);
      if (result.report.fallback) report(result.report.fallback, true);
      const op: Edit = { range, levels: requested, focus: [], seed: 0, options: {},
        composition: { directives: result.report.directives, settings, mode: 'ai' } };
      aiDraft = { op, charts: result.charts };
    } catch (error) {
      if (aiRun === token && error instanceof ArrangementError) showWish(error.wish);
      if (aiRun === token) report((error instanceof ArrangementError ? error.message :
        aiError(error, 'AI 구간 편집 중 연결이 끊겼어요.')) + ' 기존 구간을 유지했어요. 다시 시도할 수 있어요.', true);
    } finally {
      if (aiRun === token) {
        aiRun = undefined;
        refreshAi();
        aiChanged();
        draw();
      }
    }
  };
  btn('ai-range-cancel').onclick = () => {
    btn('ai-range-cancel').disabled = true;
    void ai?.cancel();
  };
  btn('ai-range-apply').onclick = () => {
    if (aiDraft && commit([...edits, aiDraft.op])) clearAi();
  };
  btn('ai-range-discard').onclick = () => {
    showWish();
    clearAi();
    report('AI 미리보기를 버렸어요.');
  };
  ai?.changed.addEventListener('change', refreshAi);
  for (const id of ['stance', 'range-levels', 'focus-choices']) el(id).onchange = () => {
    if (tapTake.draft()) { tapTake.interrupt(); updateTake(); tapTake.updateControls(); }
    if (id === 'range-levels' && alternativePending()) clearAlternative();
  };
  return {
    tick,
    report,
    tapTake,
    aiPending,
    clearAi,
    refreshAi,
    alternativePending,
    clearAlternative,
    stopLoop: () => loop(false),
    refreshTake() { clearAlternative(); refreshAlternatives(); updateTake(); tapTake.updateControls(); },
    preview: (level: Difficulty) => aiDraft?.charts[level] ?? alternativeDraft?.charts[level] ?? draftCharts[level],
    rebase(charts: Charts) {
      clearAlternative();
      if (edits.length) rebuild(edits, charts);
      base = charts;
      refreshAlternatives();
    },
    document: () => (base && edits.length ? { base, edits } : undefined),
    appliedEdits: () => aiDraft ? [...edits, aiDraft.op] : alternativeDraft ? [...edits, alternativeDraft.op] : draftEdits ?? edits,
    reset(charts?: Charts, saved?: RangeDocument) {
      tapTake.discardAudio();
      clearAlternative();
      clearAi();
      showWish();
      wishField.value = charts ? ai?.preferences.wish('range', charts[state().level].songId) ?? '' : '';
      base = saved?.base ?? charts;
      edits = saved?.edits ?? [];
      undo = [];
      redo = [];
      loop(false);
      list();
      report('');
      if (base) {
        const c = base[state().level];
        select(LEAD_IN_SECONDS, LEAD_IN_SECONDS + 960 / c.bpm, inp('bar-snap').checked ? 240 / c.bpm : 0);
      } else {
        timeline.selection = undefined;
        el('range-span').textContent = '';
        refreshAlternatives();
      }
    },
  };
}

