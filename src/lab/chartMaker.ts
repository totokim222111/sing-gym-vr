import '../chartgen/studio.css';
import './chartMakerNas.css';
import type { Analysis } from '../chartgen/analysis';
import { generate, levels, type Settings, type GeneratedChart } from '../chartgen/generate';
import { trimChartLeadIn } from '../chartgen/leadIn';
import { maxHpm, resolveTuning, ruleDefaults, savedRuleSettings, type MaxRun } from '../chartgen/settings';
import { clockTime, isDirectiveReport, reportComments, reportWish } from '../chartgen/ai';
import { planIntervals } from '../chartgen/intervals';
import { readStemPhrases } from '../chartgen/stemPhrases';
import type { IntensityPoint, Span } from '../chartgen/pacing';
import type { Difficulty } from '../songs/library';
import { audioName, validId, songId, noteStats, type SongMeta, type SongPackage } from '../songs/format';
import type { SwordChart } from '../game/types';
import { withoutSwordArcs } from '../game/chart';
import { Timeline, stamp } from './chartMakerTimeline';
import { ask, mountLibrary } from './chartMakerLibrary';
import { mountNas, type OpenSong, type SavedArrangement } from './chartMakerNas';
import { aiError, arrange, ArrangementError, hasStemAnalysis, mountAi, renderAiJob, renderWish, directiveLabel } from './chartMakerAi';
import type { WishInterpretation } from '../chartgen/ai';
import { mountRange } from './chartMakerRange';
import { mountTuning } from './chartMakerTuning';
import { fillRange, icon, mountStudioControls, setChoice } from './chartMakerControls';
import { mountChartMakerPreview } from './chartMakerPreview';
import { helperOff, mountStemControls, separateStems, StemHelperError, type AnalysisMode, type ProgressStage } from './chartMakerStems';
import { STEM_ORDER, type StemPcm } from '../chartgen/stemTypes';
import { decodeStudioAudio, detectedBpm, detectedOffsetMs, newSongTitle, saveStudioAnalysis } from './chartMakerSong';
import { chartDensitySummary } from './chartMakerDensity';
import {
  convertedLevels, downloadMapZip, momentaryRate, fetchApiMap, keyFromFileName, MapError, maxArchiveBytes, openMap, parseMapKey,
  type ApiMap, type Conversion, type LevelTreatment, type OpenedMap,
} from '../chartgen/beatsaver';
import { archiveKind, openOsz, type OpenedOsu, type OsuConversion } from '../chartgen/osu';
import { MAX_MAP_BATCH, parseMapBatchInput, summarizeMapBatch } from './chartMakerMapBatch';

mountStudioControls();
const stemControls = mountStemControls();

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => get<HTMLInputElement>(id),
  button = (id: string) => get<HTMLButtonElement>(id);
const maxRunKey = 'vrgym.note.max-run.v3';
function readMaxRun(value: string | null): MaxRun {
  if (value === 'all') return value;
  if (value === '6' || value === '8' || value === '12') return Number(value) as 6 | 8 | 12;
  return ruleDefaults.maxRun;
}
let preferredMaxRun: MaxRun = ruleDefaults.maxRun;
try { preferredMaxRun = readMaxRun(localStorage.getItem(maxRunKey)); } catch { /* Keep the default. */ }
setChoice(input('max-run'), String(preferredMaxRun));
const show = (id: string, value: boolean) => {
  get(id).hidden = !value;
};
function notice(id: string, text: string, error = false) {
  get(id).textContent = text;
  get(id).classList.toggle('error', error);
}
const audio = new Audio(),
  wave = get<HTMLCanvasElement>('wave'),
  scroll = get('scroll');
const timeline = new Timeline(scroll, get('rail'), get<HTMLCanvasElement>('timeline'), wave,
  get<HTMLCanvasElement>('intensity-curve'));
const labels = { easy: '쉬움', normal: '보통', hard: '어려움' };
let level: Difficulty = 'normal',
  session = 0,
  revision = 0,
  ready = false,
  seed = 0;
let analysis: Analysis | undefined,
  file: File | undefined,
  charts: Record<Difficulty, GeneratedChart> | undefined;
let previews: Record<Difficulty, { curve: IntensityPoint[]; targets: { hpm: number; mpm: number }; midRest?: Span }> | undefined;
let worker: Worker | undefined,
  separation: AbortController | undefined,
  context: AudioContext | undefined,
  timer: ReturnType<typeof setTimeout>,
  raf = 0;
let audioUrl = '',
  lastBeat = -Infinity,
  lastTickTime = -1,
  taps: number[] = [];
let swords: SongPackage['sword'];
/** An imported map in the workspace: a BeatSaver map or an osu! set, with what both share (song fields, label). */
type Imported = ({ kind: 'beatsaver'; map: OpenedMap; conversion?: Conversion } | { kind: 'osu'; set: OpenedOsu; conversion?: OsuConversion }) &
  { song: { id: string; title: string; artist: string; bpm: number; offset: number; preview?: number }; label: string };
let imported: Imported | undefined;
let displayedChart: GeneratedChart | SwordChart | undefined;
const modeSelect=document.createElement('select');
modeSelect.id='chart-mode';
modeSelect.setAttribute('aria-label','채보 모드');
modeSelect.add(new Option('복싱','boxing'));
modeSelect.add(new Option('듀얼 소드','sword'));
get('preview').querySelector('.meter')!.prepend(modeSelect);
const swordView=()=>modeSelect.value==='sword' ? swords?.charts[level] : undefined;
const swordCurves=new WeakMap<SwordChart,IntensityPoint[]>();
function swordCurve(c:SwordChart){
  const cached=swordCurves.get(c);
  if(cached)return cached;
  const curve:IntensityPoint[]=[];
  let i=0;
  for(let start=0;start<c.duration;start+=480/c.bpm){
    const end=Math.min(c.duration,start+480/c.bpm);
    let hits=0;
    while(i<c.notes.length && c.notes[i].t<end)if(c.notes[i++].k==='slash')hits++;
    curve.push({start,end,rate:hits*60/(end-start),rest:false});
  }
  swordCurves.set(c,curve);
  return curve;
}
modeSelect.onchange=()=>{
  rangeEditor.tapTake.interrupt();
  get('timeline').setAttribute('aria-label',swordView()?'시간에 따른 높이별 베기 방향과 몸 동작':'시간에 따른 높이별 펀치와 몸 동작');
  get('punch-key').closest('section')!.hidden=!!swordView();
  show('preview-modes',nasMode);
  document.querySelector<HTMLElement>('.range-panel')!.hidden=!!swordView();
  preview();
};
const nasMode = import.meta.env.MODE === 'nas';
const ai = nasMode ? mountAi() : undefined;
let savedArrangement: SavedArrangement | undefined;
let arrangementFailure = '';
let sourceBpm = NaN;
function setBpm(value: number) {
  sourceBpm = value;
  input('bpm').value = nasMode ? String(Math.round(value)) : value.toFixed(2);
}
const vrPreview = nasMode ? mountChartMakerPreview(audio, render, () => {
  timeline.restoreView();
  render();
}) : undefined;
let opened: OpenSong | undefined, nas: ReturnType<typeof mountNas> | undefined;
let completion: {ok:(message?: string)=>void; fail:(reason:Error)=>void} | undefined;
const library = nasMode ? {setReady(v:boolean) {
  for(const id of ['publish-edit','draft-edit','nas-zip']) button(id).disabled=!v;
},clear(){notice('status','');}} : mountLibrary(currentPackage, openLocal, savingProgress);
const tuning = mountTuning(get('tuning'), input('preset'), () => { bodyTarget(); change(); });
const switchFile = document.querySelector<HTMLElement>('.file-switch')!;
const rangeEditor = mountRange(timeline,audio,()=>({charts:charts!,level,levels:opened?.levels??[...levels],settings,ready,analysis,file}),
  next=>{charts=next;updateCurves();nas?.edited();preview();},render, () => context ??= new AudioContext(),
  ai, refreshAiResult, seek);
const compare = input('ai-chart-view');
const densityNotice = document.createElement('p');
densityNotice.hidden = true;
get('ai-result-notice').after(densityNotice);
const legacyWork = new WeakMap<GeneratedChart, Span[]>();
const comparingRules = () => !!savedArrangement && compare.value === 'rules';
function viewedChart() {
  if (comparingRules()) return savedArrangement!.rules[level];
  return rangeEditor.preview(level) ?? charts?.[level];
}
function refreshAiResult() {
  refreshStudioVersionWarning();
  const report = savedArrangement?.report;
  show('ai-result', !!report || !!arrangementFailure);
  let summary = '';
  if (report && isDirectiveReport(report)) {
    const punches = report.punches[level];
    summary = report.fallback ?? [labels[level], punches === undefined ? '' : `펀치 ${punches}타`,
      `구성 ${report.directives.length}개`].filter(Boolean).join(' · ');
  } else if (report) {
    const counts = report.difficulties[level];
    summary = ['이전 방식', labels[level], counts &&
      `유지 ${counts.kept} · 변경 ${counts.changed} · 추가 ${counts.added} · 삭제 ${counts.removed}`].filter(Boolean).join(' · ');
  }
  notice('ai-result-notice', [summary, arrangementFailure].filter(Boolean).join(' · '),
    !!arrangementFailure || !!(report && isDirectiveReport(report) && report.fallback));
  const rules = savedArrangement?.rules;
  const applied = comparingRules() ? rules : charts;
  densityNotice.hidden = !rules || !applied;
  if (rules && applied) {
    const hard = rules.hard;
    let work = hard.editWork ?? legacyWork.get(hard);
    if (!work && analysis?.stems) {
      const stems = readStemPhrases(analysis.stems, hard.duration, hard.bpm, hard.offset, hard.editGrid?.meter);
      work = planIntervals(analysis, stems.rhythm, { ...settings(), bpm: hard.bpm, offset: hard.offset }, hard.sections, stems).work;
      legacyWork.set(hard, work);
    }
    const density = chartDensitySummary(applied, work);
    if (densityNotice.textContent !== density) densityNotice.textContent = density;
  }
  show('ai-retry', !!arrangementFailure);
  show('ai-compare', !!report);
  show('ai-revert', !!report);
  show('ai-comments-toggle', !!report?.comments.length);
  get('ai-compare').inert = rangeEditor.aiPending() || rangeEditor.tapTake.active() || rangeEditor.alternativePending();
  button('ai-revert').disabled = rangeEditor.aiPending() || rangeEditor.tapTake.active() || rangeEditor.alternativePending() || !ready;
  document.querySelector<HTMLElement>('.range-panel')!.inert = comparingRules();
}
function showComments(open: boolean) {
  show('ai-comments-panel', open);
  button('ai-comments-toggle').setAttribute('aria-expanded', String(open));
  get('ai-comments-label').textContent = open ? 'AI 설명 접기' : 'AI 설명 보기';
}
button('ai-comments-toggle').onclick = () => showComments(!!get('ai-comments-panel').hidden);
function setArrangement(value?: SavedArrangement, failure = '', wish?: WishInterpretation) {
  savedArrangement = value;
  arrangementFailure = failure;
  setChoice(compare, 'ai');
  showComments(false);
  const report = value?.report;
  const directiveStart = (range: 'all' | readonly [number, number]) => range === 'all' ? -1 : range[0];
  const choices = report && isDirectiveReport(report)
    ? [...report.directives].sort((a, b) => directiveStart(a.range) - directiveStart(b.range)) : [];
  show('ai-directives', choices.length > 0);
  get('ai-directive-list').replaceChildren(...choices.map((directive) => {
    const row = document.createElement('li'), choice = document.createElement('button');
    choice.type = 'button';
    choice.textContent = directiveLabel(directive);
    choice.onclick = () => seek(directive.range === 'all' ? 0 : directive.range[0]);
    row.append(choice);
    return row;
  }));
  const links = (report ? reportComments(report) : []).map(({ start = 0, comment }) => {
    const li = document.createElement('li'), b = document.createElement('button');
    const time = document.createElement('time');
    b.className = 'quiet';
    time.textContent = clockTime(start);
    b.append(time, document.createTextNode(comment));
    b.onclick = () => seek(start);
    li.append(b);
    return li;
  });
  get('ai-comments').replaceChildren(...(links ?? []));
  const text = reportWish(report);
  renderWish(get('ai-result-wish'), wish ?? text.wish, seek, text.ruleLimits);
  refreshAiResult();
}
compare.onchange = () => {
  rangeEditor.tapTake.reset();
  audio.pause();
  if (comparingRules()) rangeEditor.stopLoop();
  lastBeat = -Infinity;
  refreshAiResult();
  render();
};
button('ai-revert').onclick = async () => {
  const current = savedArrangement;
  if (!current || !ready || rangeEditor.aiPending()) return;
  const description = rangeEditor.document()
    ? 'AI 채보와 구간 편집 기록을 지우고 규칙 채보로 돌아가요.'
    : 'AI 채보를 지우고 규칙 채보로 돌아가요.';
  if (!(await ask('규칙 채보로 되돌릴까요?', description, '되돌리기')) || current !== savedArrangement) return;
  charts = current.rules;
  rangeEditor.reset(charts);
  setArrangement();
  updateCurves();
  preview();
  nas?.edited();
  notice('edit-status', '규칙 채보로 되돌렸어요. 저장하면 곡 목록에도 반영돼요.');
};
function setReady(v: boolean) {
  ready = v;
  library.setReady(v);
  button('play').disabled = !v;
  rangeEditor.tapTake.updateControls();
  rangeEditor.refreshAi();
  refreshAiResult();
}
for (const d of levels) {
  const row = document.createElement('label'),
    name = document.createElement('span'),
    el = document.createElement('input'),
    out = document.createElement('output');
  row.className = 'slider-row';
  row.dataset.level = d;
  name.textContent = labels[d];
  el.type = 'range';
  el.min = '40';
  el.max = String(maxHpm);
  el.step = '0.5';
  el.value = String(ruleDefaults.hpm[d]);
  el.id = 'hpm-' + d;
  el.setAttribute('aria-label', labels[d] + ' 분당 타격');
  out.setAttribute('for', el.id);
  out.value = el.value;
  el.oninput = () => {
    out.value = el.value;
    fillRange(el);
    change();
  };
  fillRange(el);
  row.append(name, el, out);
  get('sliders').append(row);
}
input('body').oninput = () => {
  bodyTarget();
  change();
};
function bodyTarget() {
  const body = input('body');
  const target = resolveTuning(tuning.settings(), level).mpm * body.valueAsNumber / 100;
  get('body-value').textContent = body.value + '%';
  fillRange(body);
  get('body-level').textContent = labels[level] + ' · 분당 ' + Number(target.toFixed(1)) + '회';
  body.setAttribute('aria-valuetext', '분당 ' + Number(target.toFixed(1)) + '회');
}
button('reroll').onclick = () => { seed++; change(true); };
let preferredScene = 'lake';
try {
  const saved = JSON.parse(localStorage.getItem('vrgym.profile') ?? '{}')?.environment;
  if (['classic', 'lake', 'coast', 'isles'].includes(saved)) preferredScene = saved;
} catch {
  /* Use the default lake scene. */
}
for (const [value, name] of [
  ['', '기본'],
  ['lake', '호수'],
  ['coast', '해안'],
  ['isles', '하늘섬'],
  ['classic', '맑은 하늘'],
]) {
  const label = document.createElement('label'),
    el = document.createElement('input'),
    thumb = document.createElement('i');
  el.type = 'radio';
  el.name = 'scene';
  el.value = value;
  el.checked = value === '';
  thumb.className = value || preferredScene;
  thumb.setAttribute('aria-hidden', 'true');
  label.append(el, thumb, document.createTextNode(name));
  get('environment').append(label);
}
function selectLevel(d: Difficulty) {
  level = d;
  tuning.select(d);
  get('tuning-level').textContent = labels[d];
  bodyTarget();
  for (const l of levels) {
    const tab = button('tab-' + l);
    tab.setAttribute('aria-selected', String(l === d));
    tab.tabIndex = l === d ? 0 : -1;
    input('hpm-' + l)
      .closest('label')!
      .classList.toggle('current', l === d);
  }
  get('preview').setAttribute('aria-labelledby', 'tab-' + d);
  rangeEditor.tapTake.interrupt();
  rangeEditor.refreshTake();
  refreshAiResult();
  preview();
}
for (const [i, d] of levels.entries()) {
  const tab = button('tab-' + d);
  tab.onclick = () => selectLevel(d);
  tab.onkeydown = (e) => {
    const next =
      e.key === 'ArrowLeft'
        ? (i + 2) % 3
        : e.key === 'ArrowRight'
          ? (i + 1) % 3
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 2
              : -1;
    if (next < 0) return;
    e.preventDefault();
    selectLevel(levels[next]);
    button('tab-' + levels[next]).focus();
  };
}
selectLevel(level);
function settings(): Settings {
  const title = input('title').value.trim(),
    id = opened?.id ?? imported?.song.id ?? songId(title),
    enteredBpm = input('bpm').valueAsNumber,
    ms = input('offset').valueAsNumber;
  if (!title || !validId(id)) throw Error('곡 제목에 글자나 숫자를 넣어 주세요.');
  if (!Number.isFinite(enteredBpm) || enteredBpm < 40 || enteredBpm > 300) throw Error('빠르기는 40~300 BPM으로 입력해 주세요.');
  if (!Number.isInteger(ms) || Math.abs(ms) > 5000)
    throw Error('첫 박 위치는 −5000에서 5000 사이의 밀리초로 입력하세요.');
  return {
    ...ruleDefaults,
    id,
    title,
    // An imported map keeps its exact BPM and first beat unless the fields are edited.
    bpm: imported && Number(imported.song.bpm.toFixed(nasMode ? 0 : 2)) === enteredBpm ? imported.song.bpm
      : nasMode || (opened?.stored && Number(opened.stored.meta.bpm.toFixed(2)) === enteredBpm)
      ? sourceBpm : Number(enteredBpm.toFixed(2)),
    offset: imported && Math.round(imported.song.offset*1000)===ms ? imported.song.offset
      : opened?.stored && Math.round(opened.stored.meta.offset*1000)===ms ? opened.stored.meta.offset : ms / 1000,
    audio: opened?.stored?.meta.audio ?? 'audio.' + file!.name.split('.').pop()!.toLowerCase(),
    seed,
    ...tuning.settings(),
    bodyFrequency: input('body').valueAsNumber / 100,
    maxRun: readMaxRun(input('max-run').value),
    hpm: Object.fromEntries(levels.map((d) => [d, input('hpm-' + d).valueAsNumber])),
  };
}
function currentPackage(): SongPackage {
  const s = settings();
  const existing=opened?.stored;
  // An imported map saves only the levels it gave (the workspace keeps our auto charts for the others).
  const present=imported?.conversion && convertedLevels(imported.conversion);
  const boxingLevels=present ? present.boxing : existing?.sword && Object.keys(existing.sword.charts).length
    ? levels.filter(d=>existing.charts[d]) : opened?.levels??levels;
  // A saved song keeps the sword levels it has (an imported one may lack some).
  const swordLevels=present ? present.sword : existing?.sword && Object.keys(existing.sword.charts).length
    ? levels.filter(d=>existing.sword!.charts[d]) : levels;
  return {
    id: s.id,
    meta: {
      audio: s.audio,
      title: s.title,
      artist: input('artist').value.trim(),
      bpm: s.bpm,
      offset: s.offset,
      duration: charts![level].duration,
      environment:
        document.querySelector<HTMLInputElement>('input[name=scene]:checked')?.value || undefined,
      source: imported?.conversion?.source ?? existing?.meta.source,
      preview: imported ? imported.song.preview : existing?.meta.preview,
    },
    audio: file!,
    charts: Object.fromEntries(boxingLevels.map(d=>[d,{...trimChartLeadIn(charts![d]),title:s.title}])),
    sword: swords && {charts:Object.fromEntries(Object.entries(swords.charts).filter(([d])=>swordLevels.includes(d as Difficulty)).map(([d,c])=>[d,{...withoutSwordArcs(c),title:s.title}]))},
    analysis: saveStudioAnalysis(analysis!, s, charts![level], { range: rangeEditor.document(), ai: savedArrangement }),
  };
}
function change(immediate = false) {
  if (!analysis) return;
  rangeEditor.tapTake.reset();
  rangeEditor.clearAi();
  clearTimeout(timer);
  nas?.edited();
  const current = ++revision;
  setReady(false);
  library.clear();
  lastBeat = -Infinity;
  try {
    const s = settings();
    get('track').textContent = s.title;
    notice('edit-status', '');
    const storedCharts = !charts && !opened?.remake ? opened?.stored?.charts : undefined;
    const importOptions = imported ? {
      order: get<HTMLSelectElement>('import-order').value, fillEmpty: input('beatsaver-fill').checked,
    } : undefined;
    const send = () => worker?.postMessage({ settings: s, revision: current, storedCharts, importOptions });
    if (immediate) send();
    else timer = setTimeout(send, 45);
  } catch (e) {
    audio.pause();
    notice('edit-status', (e as Error).message, true);
  }
}
input('artist').oninput=()=>nas?.edited();
input('max-run').onchange = () => {
  preferredMaxRun = readMaxRun(input('max-run').value);
  try { localStorage.setItem(maxRunKey, String(preferredMaxRun)); } catch { /* Keep the session's choice. */ }
  change();
};
get('environment').onchange=()=>nas?.edited();
input('bpm').oninput = () => {
  if (nasMode) sourceBpm = Number(input('bpm').valueAsNumber.toFixed(2));
  change();
};
input('offset').oninput = () => change();
input('title').oninput=()=>{
  if(!nasMode){change();return;}
  get('track').textContent=input('title').value;
  if(charts) for(const d of levels) charts[d]={...charts[d],title:input('title').value};
  nas?.edited();
};
input('bpm').onblur = () => {
  const el = input('bpm');
  if (el.value && el.valueAsNumber >= 40 && el.valueAsNumber <= 300) el.value = el.valueAsNumber.toFixed(nasMode ? 0 : 2);
};
if (nasMode) input('bpm').step = '1';
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-step]')) {
  const el = input(btn.dataset.step!);
  const delta = Number(btn.dataset.delta);
  const wholeBpm = nasMode && el.id === 'bpm';
  if (wholeBpm) btn.setAttribute('aria-label', `빠르기(BPM) 1 ${delta < 0 ? '줄이기' : '늘리기'}`);
  btn.onclick = () => {
    const current = wholeBpm ? Math.round(el.valueAsNumber) : el.valueAsNumber;
    const next = Math.max(Number(el.min), Math.min(Number(el.max), current + (wholeBpm ? Math.sign(delta) : delta)));
    if (!Number.isFinite(next) || (wholeBpm && next === current)) return;
    if (wholeBpm) setBpm(next);
    else el.value = next.toFixed(el.id === 'bpm' ? 2 : 0);
    change(true);
  };
}
function autoValues() {
  if (!analysis) return;
  setBpm(detectedBpm(analysis));
  input('offset').value = String(detectedOffsetMs(analysis));
}
button('reset').onclick = () => {
  autoValues();
  taps = [];
  get('tap-result').textContent = '자동으로 찾은 박자와 첫 박 위치로 되돌렸어요.';
  change(true);
};
button('help').onclick = () => {
  const open = !!get('help-text').hidden;
  show('help-text', open);
  button('help').setAttribute('aria-expanded', String(open));
};
button('tap').onclick = () => {
  const t = performance.now();
  if (!taps.length || t - taps[taps.length - 1] > 1800) taps = [];
  taps.push(t);
  taps = taps.slice(-8);
  if (taps.length === 1) {
    get('tap-result').textContent = '다음 박에 한 번 더 누르세요.';
    return;
  }
  const bpm = (60000 * (taps.length - 1)) / (t - taps[0]);
  if (bpm < 40 || bpm > 300) {
    taps = [t];
    get('tap-result').textContent = '분당 40~300박 범위에서 다시 두드려 주세요.';
    return;
  }
  setBpm(Number(bpm.toFixed(2)));
  get('tap-result').textContent = taps.length + '회 두드림 · 분당 ' + input('bpm').value + '박으로 맞췄어요.';
  change(true);
};
function render() {
  if (!analysis || !charts || get('workspace').hidden) return;
  const takeTime = rangeEditor.tapTake.time();
  const time = takeTime ?? audio.currentTime;
  const chart = viewedChart()!;
  const sword=swordView(), visible=sword??chart;
  if (visible !== displayedChart) {
    const stats = noteStats(visible);
    get('count').textContent = String(stats.notes);
    get('actual').textContent = stats.hpm.toFixed(1);
    get('moves').textContent = (stats.bodyMoves * 60 / chart.duration).toFixed(1);
    displayedChart = visible;
  }
  const playing = takeTime !== undefined || !audio.paused;
  const play = button('play');
  if (play.dataset.playing !== String(playing)) {
    play.dataset.playing = String(playing);
    play.innerHTML = icon(playing ? 'pause' : 'play') + (playing ? '일시정지' : '재생');
  }
  timeline.draw(analysis, chart, time, playing, sword ? {curve:swordCurve(sword)} : comparingRules() ? undefined : previews?.[level], sword);
  vrPreview?.draw(sword ?? chart, time, sword || comparingRules() ? [] : rangeEditor.appliedEdits(), playing);
  get('view-time').textContent =
    stamp(timeline.start) + ' – ' + stamp(Math.min(analysis.duration, timeline.start + timeline.length));
  button('bar-prev').disabled = scroll.scrollLeft < 1;
  button('bar-next').disabled = scroll.scrollLeft + scroll.clientWidth >= scroll.scrollWidth - 1;
  const clock = get('clock'), reading = stamp(time) + ' / ' + stamp(analysis.duration);
  if (clock.textContent !== reading) clock.textContent = reading;
  wave.setAttribute('aria-valuenow', time.toFixed(2));
  wave.setAttribute('aria-valuetext', stamp(time));
}
function updateCurves() {
  if(!charts || !previews) return;
  for(const d of levels) {
    const c=charts[d], p=previews[d], times:number[]=[];
    for(const n of c.notes) {
      if(n.k==='punch') times.push(n.t);
      if(n.k==='guard') for(let i=0;i<n.count;i++) times.push(n.t+n.interval*i);
    }
    times.sort((a,b)=>a-b);
    let i=0;
    p.curve=p.curve.map(span=>{
      while(i<times.length && times[i]<span.start)i++;
      const first=i;
      while(i<times.length && times[i]<span.end)i++;
      return {...span,rate:(i-first)*60/(span.end-span.start),rest:span.rest && i===first};
    });
    if(p.midRest && c.notes.some(n=>n.t>=p.midRest!.start && n.t<p.midRest!.end)) p.midRest=undefined;
  }
}
function preview() {
  if (!charts) return;
  const s = noteStats(charts[level]);
  const mpm = s.bodyMoves * 60 / charts[level].duration;
  const display = previews?.[level];
  show('recovery-key', !!display?.midRest);
  if (swordView()) notice('edit-status','');
  else if (display && ready) {
    const { hpm: hitTarget, mpm: moveTarget } = display.targets;
    const limited = Math.abs(s.hpm - hitTarget) > Math.max(0.55, hitTarget * 0.05) ||
      Math.abs(mpm - moveTarget) > Math.max(0.55, moveTarget * 0.05);
    notice('edit-status', level === 'hard' ? '어려움 밀집도는 펀치 작업 구간에 적용돼요.' :
      limited ? '박자와 쉬는 시간을 지키느라 실제 횟수가 목표와 달라요.' : '');
  }
  render();
}
function tick() {
  if (!charts || !context || !input('tick').checked || audio.paused) return;
  const c = viewedChart()!,
    period = 60 / c.bpm,
    t = audio.currentTime,
    beat = Math.ceil((t - c.offset) / period);
  if (lastTickTime > t || t - lastTickTime > 0.3) lastBeat = -Infinity;
  lastTickTime = t;
  const delay = (c.offset + beat * period - t) / audio.playbackRate;
  if (beat < 0 || beat <= lastBeat || delay > 0.085) return;
  lastBeat = beat;
  const when = context.currentTime + Math.max(0, delay),
    osc = context.createOscillator(),
    gain = context.createGain();
  osc.frequency.value = beat % 4 ? 850 : 1250;
  gain.gain.setValueAtTime(0.1, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.035);
  osc.connect(gain).connect(context.destination);
  osc.start(when);
  osc.stop(when + 0.04);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}
function frame() {
  rangeEditor.tick();
  render();
  tick();
  if (!audio.paused) raf = requestAnimationFrame(frame);
}
audio.onplay = () => {
  cancelAnimationFrame(raf);
  frame();
};
audio.onpause = () => {
  cancelAnimationFrame(raf);
  render();
};
audio.onseeked = () => {
  lastBeat = -Infinity;
  render();
};
button('play').onclick = async () => {
  if (!ready) return;
  if (rangeEditor.tapTake.interrupt()) return;
  try {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    context ??= new AudioContext();
    await context.resume();
    if (ready && !rangeEditor.tapTake.transportActive()) await audio.play();
  } catch {
    notice('edit-status', '재생할 수 없어요. 음원을 다시 선택해 주세요.', true);
  }
};
function seek(t: number, center = true) {
  if (!analysis || rangeEditor.tapTake.capturing()) return;
  rangeEditor.tapTake.interrupt();
  t = Math.max(0, Math.min(analysis.duration, t));
  audio.currentTime = t;
  if (center) timeline.center(t);
  render();
}
const waveTime = (e: PointerEvent) =>
  ((e.clientX - wave.getBoundingClientRect().left) / wave.clientWidth) * (analysis?.duration ?? 0);
let gesture: { x: number; start: number; time: number; inside: boolean; dragged: boolean } | undefined;
wave.onpointerdown = (e) => {
  if (!analysis || !e.isPrimary || rangeEditor.tapTake.capturing()) return;
  const time = waveTime(e);
  gesture = {
    x: e.clientX,
    start: timeline.start,
    time,
    inside:
      time >= timeline.start &&
      time <= timeline.start + timeline.length &&
      timeline.length < analysis.duration,
    dragged: false,
  };
  wave.setPointerCapture(e.pointerId);
};
wave.onpointermove = (e) => {
  if (!gesture || !wave.hasPointerCapture(e.pointerId)) return;
  if (Math.abs(e.clientX - gesture.x) < 3 && !gesture.dragged) return;
  gesture.dragged = true;
  if (gesture.inside) {
    audio.pause();
    timeline.moveTo(gesture.start + waveTime(e) - gesture.time);
    render();
  } else seek(waveTime(e));
};
wave.onpointerup = (e) => {
  if (gesture && !gesture.dragged) seek(waveTime(e));
  gesture = undefined;
};
wave.onlostpointercapture = () => {
  gesture = undefined;
};
wave.onkeydown = (e) => {
  if (!analysis) return;
  const step = e.shiftKey ? 10 : 1;
  const t =
    e.key === 'ArrowLeft'
      ? audio.currentTime - step
      : e.key === 'ArrowRight'
        ? audio.currentTime + step
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? analysis.duration
            : NaN;
  if (Number.isFinite(t)) {
    e.preventDefault();
    seek(t);
  }
};
get('timeline').onclick = (e) => {
  const chart = viewedChart();
  const note = nasMode && chart ? timeline.noteAt(e, chart) : undefined;
  if (note === undefined) seek(timeline.timeAt(e), false);
  else seek(note - 2);
};
scroll.onscroll = () => {
  if (audio.paused) render();
};
scroll.onpointerdown = () => audio.pause();
for (const [id, sign] of [
  ['bar-prev', -1],
  ['bar-next', 1],
] as const)
  button(id).onclick = () => {
    if (charts) {
      audio.pause();
      timeline.pan((sign * 240) / charts[level].bpm);
      render();
    }
  };
scroll.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || scroll.scrollWidth <= scroll.clientWidth) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scroll.clientWidth : 1;
    const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
    const next = Math.max(0, Math.min(scroll.scrollWidth - scroll.clientWidth, scroll.scrollLeft + delta));
    if (Math.abs(next - scroll.scrollLeft) < 0.5) return;
    e.preventDefault();
    audio.pause();
    scroll.scrollLeft = next;
    render();
  },
  { passive: false },
);
const phone = matchMedia('(max-width: 600px)');
let customRange = false;
function chooseRange(value: string) {
  timeline.zoom(value === 'all' ? null : Number(value), audio.currentTime);
  for (const el of document.querySelectorAll<HTMLButtonElement>('.zoom button'))
    el.setAttribute('aria-pressed', String(el.dataset.bars === value));
  render();
}
function defaultRange() {
  chooseRange(phone.matches ? '4' : '8');
}
for (const el of document.querySelectorAll<HTMLButtonElement>('.zoom button'))
  el.onclick = () => {
    customRange = true;
    chooseRange(el.dataset.bars!);
  };
phone.addEventListener('change', () => {
  if (!customRange) defaultRange();
});
const observer = new ResizeObserver(render);
observer.observe(scroll);
function clean() {
  completion?.fail(Error('작업을 취소했어요.'));completion=undefined;opened=undefined;
  separation?.abort();
  separation = undefined;
  rangeEditor.reset();
  setArrangement();
  show('ai-whole-job', false);
  session++;
  clearTimeout(timer);
  worker?.terminate();
  worker = undefined;
  cancelAnimationFrame(raf);
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = '';
  file = undefined;
  analysis = undefined;
  charts = undefined;
  swords=undefined;
  imported=undefined;
  pendingImport=undefined;
  show('beatsaver-summary', false);
  modeSelect.value='boxing';
  get('punch-key').closest('section')!.hidden=false;
  get('timeline').setAttribute('aria-label','시간에 따른 높이별 펀치와 몸 동작');
  document.querySelector<HTMLElement>('.range-panel')!.hidden=false;
  show('preview-modes',nasMode);
  previews = undefined;
  displayedChart = undefined;
  vrPreview?.reset();
  setReady(false);
}
function picker(message = '', error = false) {
  const fromNas = !!completion && nasMode;
  completion?.fail(Error(message));completion=undefined;
  clean();
  if (fromNas) return;
  switchFile.hidden = true;
  show('workspace', false);
  show('progress-panel', false);
  show('drop', true);
  notice('file-status', message, error);
}
button('cancel').onclick = () => picker('분석을 취소했어요. 다른 음원을 선택할 수 있어요.');
const stages = ['read', 'separate', 'analyze', 'generate', 'arrange', 'validate', 'save', 'done'] as const;
function arrangementStages(enabled: boolean) {
  show('ai-stage', enabled);
  show('ai-validate-stage', enabled);
}
async function runWhole(draft: Record<Difficulty, GeneratedChart>, difficulties: Difficulty[],
  current: Record<Difficulty, GeneratedChart>, existing?: SavedArrangement) {
  const job = session;
  const cancelWasVisible = !get('cancel').hidden;
  show('cancel', false);
  progress('arrange', 96);
  get('ai-whole-cancel-hint').textContent = existing
    ? '취소하면 기존 AI 채보와 규칙 채보가 남아요.' : '취소하면 규칙 채보가 남아요.';
  try {
    if (!ai || !hasStemAnalysis(analysis)) throw new ArrangementError('악기별 분석으로 다시 만들어 주세요.');
    showStemStep('stems');
    const estimate = ai.wholeSongEstimate();
    get('ai-whole-estimate').textContent = estimate ? '· ' + estimate : '';
    const result = await arrange(ai, { analysis: analysis!, settings: settings(), ...opened?.arrange },
      difficulties, (state) => { if (job === session) renderAiJob('ai-whole', state); }, async () => {
        if (job !== session) return;
        show('ai-whole-job', false);
        progress('validate', 97);
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
    const next = { ...current };
    for (const d of difficulties) next[d] = result.charts[d];
    return { charts: next, arrangement: { rules: draft, report: result.report }, failure: '' };
  } catch (error) {
    return { charts: current, failure: error instanceof ArrangementError ? error.message :
      aiError(error, 'AI 채보를 만드는 중 연결이 끊겼어요.'), wish: error instanceof ArrangementError ? error.wish : undefined };
  } finally {
    if (job === session) {
      show('ai-whole-job', false);
      show('cancel', cancelWasVisible);
    }
  }
}
button('ai-whole-cancel').onclick = () => {
  button('ai-whole-cancel').disabled = true;
  void ai?.cancel();
};
async function retryArrangement() {
  if (!charts || !opened) return false;
  const draft = analysis ? generate(analysis, settings()) : charts;
  arrangementStages(true);
  const result = await runWhole(draft, opened.levels, charts, savedArrangement);
  if (!result.arrangement) {
    setArrangement(savedArrangement, result.failure + (savedArrangement ? ' 기존 AI 채보를 유지했어요.' : ' 규칙 채보를 유지했어요.'), result.wish);
    return false;
  }
  charts = result.charts;
  rangeEditor.reset(charts);
  setArrangement(result.arrangement);
  updateCurves();
  preview();
  return true;
}
function progress(stage: ProgressStage, percent: number, detail = '') {
  const label = detail || ['곡 읽기', '악기 분리', '분석', '규칙 채보', 'AI 채보', '검증', '저장', '완료'][stages.indexOf(stage)];
  if (get('progress-label').textContent !== label) get('progress-label').textContent = label;
  const n = Math.round(percent);
  const meter = get<HTMLProgressElement>('progress-panel').querySelector('progress')!;
  if (stage === 'arrange') meter.removeAttribute('value');
  else meter.value = n;
  show('percent', stage !== 'separate' && stage !== 'arrange');
  get('percent').textContent = n + '%';
  document.querySelectorAll('.stages li').forEach((el, i) => {
    el.classList.toggle('done', i < stages.indexOf(stage));
    if (stages[i] === stage) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
}
function showStemStep(mode: AnalysisMode) {
  show('stem-stage', mode === 'stems');
  get('stem-step-label').textContent = '악기 분리';
}
function savingProgress(saving: boolean) {
  if (saving) {
    showStemStep(analysis?.source === 'stems' ? 'stems' : 'mix');
    show('cancel', false);
    show('progress-panel', true);
    progress('save', 98);
  } else {
    progress('done', 100);
    show('progress-panel', false);
    show('cancel', true);
  }
}
let localOpen = 0;
async function openLocal(next: File, options?: OpenSong, mode = options?.remake ? 'stems' : stemControls.mode()) {
  const job = session, request = ++localOpen;
  stemControls.clear();
  try {
    if (mode === 'stems' && !(await stemControls.check())) throw new StemHelperError(helperOff);
    if (job !== session || request !== localOpen) return;
    await startFile(next, options, mode);
  } catch (error) {
    if (error instanceof StemHelperError) {
      const message = error.message !== helperOff && await stemControls.check() ? error.message : undefined;
      if (request === localOpen && (job === session || job + 1 === session)) {
        if (job !== session) picker();
        else notice('file-status', '');
        show('drop', false);
        const title = options?.stored?.meta.title ?? next.name.replace(/\.[^.]+$/, '');
        stemControls.recover(title, (nextMode) => openLocal(next, options, nextMode), message);
      }
    } else if (request === localOpen && job === session) {
      if (!file) show('drop', true);
      notice('file-status', (error as Error).message, true);
    }
  }
}
function startFile(file: File, options: OpenSong | undefined, mode: AnalysisMode) {
  return new Promise<string | undefined>((ok, fail) => {
    void openFile(file, options, mode, { ok, fail }).catch(fail);
  });
}
async function openFile(next: File, options: OpenSong | undefined, mode: AnalysisMode, done: NonNullable<typeof completion>) {
  let error = '';
  if (!audioName.test(next.name))
    error = '이 파일 형식은 지원하지 않아요. MP3, OGG, M4A, WAV 음원을 선택하세요.';
  else if (!next.size) error = '빈 파일이에요. 소리가 담긴 음원을 선택하세요.';
  else if (next.size > (nasMode?60_000_000:25_000_000)) error = '파일이 너무 커요. '+(nasMode?'60':'25')+' MB 이하의 음원을 선택하세요.';
  if (error) throw Error(error);
  const nextImport = pendingImport;
  pendingImport = undefined;
  clean();
  completion=done;opened=options;
  imported=nextImport;
  const stored=options?.stored, saved=stored?.analysis?.studio?.settings;
  const restoredSettings = saved && savedRuleSettings(saved, saved);
  setChoice(input('max-run'), String(readMaxRun(String(restoredSettings?.maxRun ?? preferredMaxRun))));
  for (const d of levels) button('tab-' + d).hidden = !!options && !options.levels.includes(d);
  if(options){
    setChoice(input('preset'), saved?.preset ?? options.preset ?? ruleDefaults.preset);
    tuning.restore(saved);
    input('body').value = String((saved?.bodyFrequency ?? ruleDefaults.bodyFrequency) * 100);
    for(const d of levels) {
      input('hpm-'+d).value = String(restoredSettings?.hpm?.[d] ?? ruleDefaults.hpm[d]);
      input('hpm-'+d).parentElement!.querySelector('output')!.textContent=input('hpm-'+d).value;
      fillRange(input('hpm-'+d));
    }
    selectLevel(options.levels.includes('normal')?'normal':options.levels[0]);
    for(const radio of document.querySelectorAll<HTMLInputElement>('input[name=scene]'))radio.checked=radio.value===(stored?.meta.environment??'');
  }
  const job = session;
  file = next;
  seed = saved?.seed ?? ruleDefaults.seed;
  taps = [];
  switchFile.hidden = true;
  show('workspace', false);
  show('drop', false);
  show('progress-panel', true);
  if(!nasMode) notice('file-status', '');
  notice('edit-status', '');
  library.clear();
  get('tap-result').textContent = '음악을 들으며 박자에 맞춰 두 번 이상 누르세요.';
  get('progress-file').textContent = stored?.meta.title ?? imported?.song.title ?? next.name;
  const restored = !options?.remake && stored?.analysis?.waveform && stored.analysis.energy ? stored.analysis : undefined;
  const useStems = !restored && mode === 'stems';
  arrangementStages(!!options?.arrange);
  const analyzeStart = useStems ? 60 : 10;
  showStemStep(useStems ? 'stems' : 'mix');
  progress('read', 2);
  try {
    const channels: Float32Array<ArrayBuffer>[] = [];
    let duration = 0;
    if (!restored?.loudness?.db.length) {
      const bytes = await next.arrayBuffer();
      if (job !== session) return;
      const buffer = await decodeStudioAudio(bytes);
      if (job !== session) return;
      duration = buffer.duration;
      if (buffer.duration < 2 || buffer.duration > 900) {
        picker(buffer.duration > 900
          ? '곡이 너무 길어요. 15분 이하로 줄인 음원을 선택하세요.'
          : '곡이 너무 짧아요. 2초 이상인 음원을 선택하세요.', true);
        return;
      }
      for (let i = 0; i < buffer.numberOfChannels; i++) channels.push(buffer.getChannelData(i).slice());
    }
    let stems: StemPcm | undefined;
    if (useStems) {
      separation = new AbortController();
      const separateStart = 8;
      const estimatedSeconds = duration * (stemControls.device() === 'cpu' ? 0.6 : 0.2);
      stems = await separateStems(next, separation.signal, (busy, elapsed, working) => {
        get('stem-step-label').textContent = `악기 분리 · ${stamp(elapsed)} 지남`;
        const estimated = separateStart + (analyzeStart - separateStart) * working / estimatedSeconds;
        progress('separate', Math.min(analyzeStart - 1, estimated), busy ? '다른 곡을 분리하는 중' : '');
      });
      if (job !== session) return;
      separation = undefined;
    }
    audioUrl = URL.createObjectURL(next);
    audio.src = audioUrl;
    input('title').value = stored?.meta.title ?? imported?.song.title ?? newSongTitle(next.name);
    input('artist').value = stored?.meta.artist ?? imported?.song.artist ?? '';
    get('filename').textContent = imported ? imported.label : next.name;
    progress('analyze', analyzeStart);
    worker = new Worker(new URL('../chartgen/worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = (e) => {
      e.preventDefault();
      if (job === session) picker('음원을 분석하지 못했어요. 음원 파일을 다시 선택해 주세요.', true);
    };
    worker.onmessage = async ({ data }) => {
      if (job !== session) return;
      if (data.error) {
        if (data.revision !== revision) return;
        if (data.mapError) {
          if (!charts) { picker(data.error, true); mapStatus(data.error, true); }
          else notice('edit-status', data.error, true);
          return;
        }
        if (!charts)
          picker(
            data.error === '분석할 소리가 없습니다.'
              ? '소리가 들리지 않아 박자를 찾지 못했어요. 다른 음원을 선택하세요.'
              : '박자를 찾지 못했어요. 다른 음원을 선택해 주세요.',
            true,
          );
        else if (data.revision === revision)
          notice('edit-status', '채보를 만들 수 없어요. 첫 박 위치와 빠르기(BPM)를 확인해 주세요.', true);
        return;
      }
      if (data.progress !== undefined) {
        progress('analyze', analyzeStart + (94 - analyzeStart) * data.progress);
        return;
      }
      if (data.analysis) {
        analysis = data.analysis;
        autoValues();
        if (imported) {
          setBpm(imported.song.bpm);
          input('offset').value = String(Math.round(imported.song.offset * 1000));
        }
        if (stored) {setBpm(stored.meta.bpm);input('offset').value=String(Math.round(stored.meta.offset*1000));}
        wave.setAttribute('aria-valuemax', String(analysis!.duration));
        wave.setAttribute('aria-label', analysis?.loudness
          ? '파형에서 재생 위치 선택, 음량 곡선과 음악 종료 표시' : '파형에서 재생 위치 선택');
        progress('generate', 96);
        change(true);
      } else if (data.revision === revision && data.charts) {
        if (imported) {
          const conversion = data.conversion;
          if (!conversion) { picker('맵을 다시 열어 주세요.', true); return; }
          imported.conversion = conversion;
          // Missing levels remain editable placeholders only. The save path filters by provenance.
          data.charts = { ...data.charts, ...conversion.boxing };
          data.sword = { charts: { ...data.sword.charts, ...conversion.sword } };
          showImportSummary(conversion, imported.kind);
        }
        const first = !charts;
        const draft = first && stored && !options?.remake ? {...data.charts,...stored.charts} : data.charts;
        let arrangement = first && !options?.remake ? stored?.analysis?.studio?.ai : undefined;
        let rangeDoc = stored?.analysis?.studio?.range;
        let failure = '';
        let wish: WishInterpretation | undefined;
        let arranged = draft;
        if (first && options?.arrange) {
          const result = await runWhole(data.charts, options.levels, draft, arrangement);
          if (job !== session || data.revision !== revision) return;
          if (result.arrangement) {
            arrangement = result.arrangement;
            arranged = result.charts;
            rangeDoc = undefined;
          } else {
            failure = result.failure;
            wish = result.wish;
          }
        }
        const replaced = !first && !!savedArrangement;
        const previousCharts = charts, previousPreviews = previews, previousSwords = swords;
        swords=first && !options?.remake ? {charts:{...data.sword.charts,...stored?.sword?.charts}} : data.sword;
        charts = arranged;
        if (first && stored && !imported) showStoredSummary(stored.meta, charts!, swords);
        if(first && stored?.sword && !Object.keys(stored.charts).length){
          modeSelect.value='sword';
          modeSelect.dispatchEvent(new Event('change'));
        }
        previews = data.previews;
        setReady(true);
        const batch = nasMode && !!options && (!stored || !!options.remake);
        progress(batch ? 'save' : 'generate', batch ? 98 : 100);
        show('progress-panel', batch);
        show('workspace', !batch);
        switchFile.hidden = nasMode;
        if(first && stored) get('track').textContent=stored.meta.title;
        if(first) rangeEditor.reset(charts, rangeDoc);
        if (!first || (options?.remake && rangeDoc)) {
          try {rangeEditor.rebase(charts!);}
          catch(e) {
            charts = previousCharts;
            swords = previousSwords;
            previews = previousPreviews;
            setReady(false);
            if (first) {
              picker((e as Error).message, true);
              return;
            }
            rangeEditor.report((e as Error).message + ' 곡 전체 설정을 되돌리면 기록을 다시 적용해요.', true);
            return;
          }
        }
        setArrangement(arrangement, failure ? failure + (arrangement ? ' 기존 AI 채보를 유지했어요.' : ' 규칙 채보를 유지했어요.') : '', wish);
        if (first && imported?.conversion) {
          // Only the levels the map gave in either mode can be edited and saved.
          const present = convertedLevels(imported.conversion);
          const given = levels.filter((d) => present.boxing.includes(d) || present.sword.includes(d));
          for (const d of levels) button('tab-' + d).hidden = !given.includes(d);
          if (!given.includes(level)) selectLevel(given.includes('normal') ? 'normal' : given.at(-1)!);
        }
        if(stored || imported) updateCurves();
        if (first) {
          customRange = false;
          defaultRange();
          const firstPunch =
            charts![level].notes.find((n) => n.k === 'punch' && n.dir !== 'F') ?? charts![level].notes[0];
          seek(Math.max(0, (firstPunch?.t ?? 0) - 0.5));
        }
        preview();
        if (replaced) notice('edit-status', '곡 전체 설정을 바꿔 규칙 채보를 다시 만들었어요.');
        completion?.ok(failure || undefined);completion=undefined;
      }
    };
    const transfers: Transferable[] = channels.map((c) => c.buffer);
    if (stems) for (const name of STEM_ORDER) transfers.push(stems[name].buffer as ArrayBuffer);
    // Decoded PCM is already transferred. The map worker needs timing and notation, not another audio copy.
    const empty = new Uint8Array();
    const mapInput = !imported ? undefined : imported.kind === 'osu'
      ? { kind: imported.kind, set: { ...imported.set, audio: empty } }
      : { kind: imported.kind, files: { ...imported.map.files, audio: empty }, identity: imported.map.identity };
    worker.postMessage({ restored, channels, ...(stems && { stems }), imported: mapInput, revision }, transfers);
    stems = undefined;
  } catch (error) {
    if (job !== session) return;
    if (error instanceof StemHelperError) {
      completion = undefined;
      separation = undefined;
      done.fail(error);
    } else picker('음원을 읽지 못했어요. 파일이 재생되는지 확인하거나 다른 형식으로 저장해 주세요.', true);
  }
}
// ---- BeatSaver maps ----------------------------------------------------------------------
let pendingImport: Imported | undefined;
let importJob = 0;
const mapStatus = (text: string, error = false) => notice('beatsaver-status', text, error);
const treatmentLabels: Record<LevelTreatment | 'unused', string> = {
  'as-is': '그대로', thinned: '줄임', approx: '근사', auto: '자동 채보', missing: '없음', unused: '안 씀',
};
type SummaryRow = {
  mode: 'boxing' | 'sword';
  /** Unset for a source no level uses. */
  level?: Difficulty;
  from?: string;
  hits?: number;
  average?: number;
  momentary?: number;
  treatment: LevelTreatment | 'unused';
  /** Boxing chart from an approximated source that was also thinned. */
  thinned?: boolean;
  approx?: { dropped: number; snapped: number };
  /** osu!: share of the source difficulty's hits the arranged chart kept. */
  kept?: number;
};
/** The summary is laid out per import kind: BeatSaver shows approximations, osu! the kept share of its arranged charts. */
type SummaryKind = 'beatsaver' | 'osu';
function showImportSummary(c: Conversion | OsuConversion, kind: SummaryKind) {
  const m = c.meta;
  const rows: SummaryRow[] = (c.reports as Conversion['reports']).map((r) => ({ mode: r.mode, level: r.level, from: r.from,
    hits: r.treatment === 'missing' ? undefined : r.finalHits, average: r.average, momentary: r.momentary, treatment: r.treatment,
    thinned: r.thinned, approx: r.approx && { dropped: r.approx.dropped, snapped: r.approx.snapped },
    kept: kind === 'osu' && r.treatment !== 'missing' && r.treatment !== 'auto' ? r.kept : undefined }));
  // Sources judged at a level a harder source took.
  for (const mode of ['boxing', 'sword'] as const)
    for (const j of c.judged[mode]) if (!j.used) rows.push({ mode, from: j.name, average: j.average, momentary: j.momentary, treatment: 'unused' });
  const fallback = 'audioMatch' in m && m.audioMatch === 'fallback' ? ' · 음원 이름이 맞지 않아 .osz 안의 음원 파일로 대신 골랐어요' : '';
  renderSummary(`${m.title} — ${m.artist || '아티스트 정보 없음'} · ${kind === 'osu' ? '비트맵' : '맵'} 제작자 ${m.mapper || '정보 없음'}${fallback}`, m.automapper, rows, kind);
}
/** A saved imported song: the table comes from its recorded provenance and the saved charts. */
function showStoredSummary(meta: SongMeta, boxing: Partial<Record<Difficulty, GeneratedChart>>, sword: SongPackage['sword']) {
  const source = meta.source;
  if (source?.kind !== 'beatsaver' && source?.kind !== 'osu') return;
  const rows: SummaryRow[] = [];
  for (const mode of ['boxing', 'sword'] as const)
    for (const d of levels) {
      const chart = mode === 'sword' ? sword?.charts[d] : boxing[d], origin = source.levels[mode][d];
      if (!chart || !origin) {
        rows.push({ mode, level: d, treatment: 'missing' });
        continue;
      }
      const stats = noteStats(chart);
      rows.push({ mode, level: d, from: origin.kind === 'auto' ? undefined : origin.from, hits: stats.notes - stats.bodyMoves,
        average: stats.hpm / 60, momentary: momentaryRate(chart.notes.filter((n) => n.k === 'punch' || n.k === 'slash').map((n) => n.t)),
        treatment: origin.kind, approx: origin.approx, kept: source.kind === 'osu' && origin.kind !== 'auto' ? origin.kept : undefined });
    }
  renderSummary(`${meta.title} — ${meta.artist || '아티스트 정보 없음'} · ${source.kind === 'osu' ? '비트맵' : '맵'} 제작자 ${source.mapper || '정보 없음'}`,
    false, rows, source.kind);
}
function renderSummary(heading: string, automapper: boolean, reports: SummaryRow[], kind: SummaryKind) {
  get('beatsaver-summary-title').textContent = kind === 'osu' ? 'osu! 비트맵' : 'BeatSaver 맵';
  get('beatsaver-extra-head').textContent = kind === 'osu' ? '원본 대비 남은 타격' : '근사: 뺀 노트 · 옮긴 노트';
  get('beatsaver-song').textContent = heading;
  show('beatsaver-ai', automapper);
  const order = ['hard', 'normal', 'easy', undefined];
  const rows = (['sword', 'boxing'] as const).flatMap((mode) => reports.filter((r) => r.mode === mode)
    .sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level))).map((r) => {
    const row = document.createElement('tr');
    const target = r.level ? labels[r.level] : '–';
    const origin = r.treatment === 'missing' ? '맞는 원본 없음' : r.treatment === 'auto' ? '자동 채보' : r.from ?? '–';
    for (const text of [
      r.mode === 'sword' ? '듀얼 소드' : '복싱',
      `${target} ← ${origin}`,
      r.hits === undefined ? '–' : String(r.hits),
      r.average === undefined ? '–' : r.average.toFixed(2),
      r.momentary === undefined ? '–' : r.momentary.toFixed(2),
      r.treatment === 'as-is' && (kind === 'osu' || r.mode === 'boxing') ? '박자 편곡'
        : treatmentLabels[r.treatment] + (r.thinned ? ' · 줄임' : ''),
      kind === 'osu' ? (r.kept === undefined ? '–' : Math.round(r.kept * 100) + '%') : r.approx ? `${r.approx.dropped} · ${r.approx.snapped}` : '–',
    ]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    }
    row.dataset.treatment = r.treatment;
    return row;
  });
  get('beatsaver-rows').replaceChildren(...rows);
  show('beatsaver-summary', true);
}
async function importBeatSaver(source: { key: string } | { file: File }) {
  const job = ++importJob;
  const controls = [button('beatsaver-fetch'), button('beatsaver-batch-open'), input('beatsaver-key'), input('beatsaver-zip'),
    get<HTMLSelectElement>('import-order'), input('beatsaver-fill')];
  for (const el of controls) el.disabled = true;
  try {
    let bytes: Uint8Array, api: ApiMap | undefined, key: string | undefined;
    if ('key' in source) {
      mapStatus('BeatSaver에서 맵 정보를 받는 중…');
      api = await fetchApiMap(source.key);
      if (job !== importJob) return;
      mapStatus('맵 zip을 받는 중…');
      bytes = await downloadMapZip(api);
      key = api.id;
    } else {
      if (source.file.size > maxArchiveBytes) throw new MapError('파일이 너무 커요. 256 MiB 이하만 열 수 있어요.');
      mapStatus('파일을 여는 중…');
      bytes = new Uint8Array(await source.file.arrayBuffer());
      key = keyFromFileName(source.file.name);
      // A map zip and an osu! set (.osz) are told apart by what they hold, not by the file name.
      if (archiveKind(bytes) === 'osu') {
        const set = await openOsz(bytes);
        if (job !== importJob) return;
        mapStatus('');
        pendingImport = { kind: 'osu', set, song: set.song, label: 'osu! ' + (set.song.setId || set.song.hash) };
        const ext = set.audioExtension;
        const audioFile = new File([set.audio as BlobPart], 'audio.' + ext, { type: ext === 'mp3' ? 'audio/mpeg' : 'audio/' + ext });
        if (nas) await nas.importMap(audioFile, set.song.id, 'osu! 비트맵');
        else await openLocal(audioFile, undefined, 'mix');
        return;
      }
    }
    if (job !== importJob) return;
    const map = await openMap(bytes, { api, key });
    if (job !== importJob) return;
    mapStatus('');
    pendingImport = { kind: 'beatsaver', map, song: map.song, label: 'BeatSaver ' + (map.song.key || map.song.hash.slice(0, 10)) };
    const audioFile = new File([map.files.audio as BlobPart], 'audio.ogg', { type: 'audio/ogg' });
    // The private server saves through its inbox like any other new song.
    if (nas) await nas.importMap(audioFile, map.song.id, 'BeatSaver 맵');
    else await openLocal(audioFile, undefined, 'mix');
  } catch (e) {
    if (job !== importJob) return;
    pendingImport = undefined;
    // Map and server errors carry a message for the player; anything else gets a general one.
    mapStatus(e instanceof MapError || (nas && e instanceof Error && e.message) ? (e as Error).message
      : '맵을 가져오지 못했어요. 맵 번호를 확인하고 다시 시도해 주세요.', true);
  } finally {
    for (const el of controls) el.disabled = false;
  }
}
get<HTMLSelectElement>('import-order').onchange = () => {
  get('import-order-hint').textContent = get<HTMLSelectElement>('import-order').value === 'rank'
    ? '평균 분당 300타 이하인 원본을 어려움 → 보통 → 쉬움 순으로 채워요. osu!는 노트 밀도로 순위를 정해요.'
    : '평균과 가장 바쁜 5초의 타격 수로 단계를 나눠요. 같은 단계에서는 더 어려운 채보를 써요.';
};
get<HTMLFormElement>('beatsaver-form').onsubmit = (e) => {
  e.preventDefault();
  const key = parseMapKey(input('beatsaver-key').value);
  if (!key) {
    mapStatus('맵 번호나 주소를 확인해 주세요. 예: 1a0b6 또는 https://beatsaver.com/maps/1a0b6', true);
    return;
  }
  void importBeatSaver({ key });
};
const mapBatchDialog = get<HTMLDialogElement>('beatsaver-batch');
const mapBatchInput = get<HTMLTextAreaElement>('beatsaver-batch-input');
const mapBatchCount = get<HTMLOutputElement>('beatsaver-batch-count');
const mapBatchStatus = get('beatsaver-batch-status');
const mapBatchSkip = input('beatsaver-batch-skip');
const mapBatchStart = button('beatsaver-batch-start');
let mapBatchExisting: ReadonlySet<string> = new Set();

function refreshMapBatchPreview() {
  const parsed = parseMapBatchInput(mapBatchInput.value, MAX_MAP_BATCH);
  const summary = summarizeMapBatch(parsed, mapBatchExisting, mapBatchSkip.checked, MAX_MAP_BATCH);
  mapBatchCount.textContent = `${parsed.keys.length} / ${MAX_MAP_BATCH}`;
  mapBatchCount.classList.toggle('error', parsed.overLimit);
  mapBatchStatus.textContent = summary.message;
  mapBatchStatus.classList.toggle('error', summary.error);
  mapBatchStart.disabled = !summary.canStart;
  mapBatchStart.textContent = summary.canStart ? `${summary.fetchCount}곡 가져오기` : '일괄 가져오기';
  return { parsed, summary };
}

function openMapBatchDialog(prefill?: string) {
  if (!nas || mapBatchDialog.open) return;
  mapBatchExisting = nas.existingMapKeys();
  if (prefill !== undefined) mapBatchInput.value = prefill;
  refreshMapBatchPreview();
  mapBatchDialog.showModal();
  mapBatchInput.focus();
}

button('beatsaver-batch-open').onclick = () => openMapBatchDialog();
button('beatsaver-batch-cancel').onclick = () => mapBatchDialog.close('cancel');
mapBatchInput.oninput = () => refreshMapBatchPreview();
mapBatchInput.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !mapBatchStart.disabled) {
    e.preventDefault();
    get<HTMLFormElement>('beatsaver-batch-form').requestSubmit();
  }
};
mapBatchSkip.onchange = () => refreshMapBatchPreview();

input('beatsaver-key').addEventListener('paste', (e) => {
  if (!nas) return;
  const text = e.clipboardData?.getData('text') ?? '';
  if (!/\r?\n/.test(text.trim())) return;
  e.preventDefault();
  openMapBatchDialog(text);
});

get<HTMLFormElement>('beatsaver-batch-form').onsubmit = (e) => {
  e.preventDefault();
  if (!nas) return;
  const { parsed, summary } = refreshMapBatchPreview();
  if (!summary.canStart) return;
  const keys = [...parsed.keys];
  const skipExisting = mapBatchSkip.checked;
  mapBatchInput.value = '';
  mapBatchDialog.close('start');
  mapStatus('');
  void (async () => {
    try {
      await nas.importMapBatch(keys, { skipExisting }, async (key, signal, onStage) => {
        onStage('BeatSaver에서 맵 정보를 받는 중…', 5);
        const api = await fetchApiMap(key, fetch, signal);
        const title = [api.songName.trim() || api.name.trim(), api.songSubName.trim()].filter(Boolean).join(' ') || key;
        onStage('맵 zip을 받는 중…', 15, title);
        const bytes = await downloadMapZip(api, fetch, signal);
        onStage('맵 파일을 여는 중…', 25, title);
        const map = await openMap(bytes, { api, key: api.id });
        const audioFile = new File([map.files.audio as BlobPart], 'audio.ogg', { type: 'audio/ogg' });
        return {
          id: map.song.id,
          title: map.song.title,
          audio: audioFile,
          activate: () => {
            pendingImport = {
              kind: 'beatsaver',
              map,
              song: map.song,
              label: 'BeatSaver ' + (map.song.key || map.song.hash.slice(0, 10)),
            };
          },
        };
      });
      mapStatus('');
    } catch (error) {
      mapStatus(error instanceof Error && error.message ? error.message : '일괄 가져오기를 시작하지 못했어요.', true);
    }
  })();
};
input('beatsaver-zip').onchange = () => {
  const next = input('beatsaver-zip').files?.[0];
  input('beatsaver-zip').value = '';
  if (next) void importBeatSaver({ file: next });
};
const mapZip = (f: File | undefined): f is File => !!f && /\.(zip|osz)$/i.test(f.name);
for (const el of document.querySelectorAll<HTMLInputElement>('.pick'))
  el.onchange = () => {
    const next = el.files?.[0];
    el.value = '';
    if (next) void openLocal(next);
  };
let dragDepth = 0;
function dragging(on: boolean) {
  get('drop').classList.toggle('drag', on);
  get('drop-title').textContent = on ? '여기에 놓으세요' : '음원을 끌어다 놓으세요';
}
if(!nasMode) for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'])
  window.addEventListener(type, (e) => {
    const ev = e as DragEvent;
    if (!ev.dataTransfer?.types.includes('Files')) return;
    ev.preventDefault();
    if (type === 'dragenter') dragDepth++;
    if (type === 'dragleave') dragDepth = Math.max(0, dragDepth - 1);
    if (type === 'drop') {
      dragDepth = 0;
      const dropped = ev.dataTransfer.files[0];
      if (mapZip(dropped)) void importBeatSaver({ file: dropped });
      else if (dropped) void openLocal(dropped);
    }
    dragging(type === 'dragover' || dragDepth > 0);
  });
if(ai) nas=mountNas({open:startFile, cancel:clean, pack:currentPackage, ready:()=>ready,
  progress, showStemStep, stemControls, ai, retryArrangement, dirtyChanged: refreshStudioVersionWarning});
// On the NAS the inbox list can run to hundreds of rows, so the import panel sits above it, right under the heading.
if (nas) get('inbox-pane').querySelector('.pane-head')!.after(get('beatsaver'));
window.addEventListener('pagehide', (e) => {
  if (e.persisted) {
    rangeEditor.tapTake.interrupt();
    audio.pause();
    return;
  }
  clean();
  observer.disconnect();
  if (context) void context.close();
});

const buildId = document.querySelector<HTMLMetaElement>('meta[name="studio-build"]')?.content;
const pendingAi = () => !!ai?.busy() || rangeEditor.aiPending();
const unsavedEdits = () => !!nas?.dirty() || rangeEditor.alternativePending() || rangeEditor.tapTake.active();
function refreshStudioVersionWarning() {
  if (!get('studio-version').hidden) show('studio-version-warning', unsavedEdits() || pendingAi());
}
if (buildId) {
  let checking = false;
  async function checkStudioVersion() {
    if (checking || !get('studio-version').hidden) return;
    checking = true;
    try {
      const response = await fetch('/note/build-id.json', { cache: 'no-store' });
      if (!response.ok) return;
      const { id } = await response.json();
      if (typeof id === 'string' && id && id !== buildId) {
        show('studio-version', true);
        refreshStudioVersionWarning();
      }
    } catch { /* Retry on the next focus or interval. */ }
    finally { checking = false; }
  }
  button('studio-refresh').onclick = async () => {
    const description = [unsavedEdits() && '저장하지 않은 편집은 사라져요.',
      pendingAi() && '진행 중인 AI 작업이나 미리보기가 사라져요.'].filter(Boolean).join(' ');
    if (description && !await ask('새로고침할까요?', description, '새로고침')) return;
    if (ai?.busy()) await ai.cancel();
    nas?.reload();
  };
  ai?.changed.addEventListener('change', refreshStudioVersionWarning);
  window.addEventListener('focus', () => void checkStudioVersion());
  window.setInterval(() => void checkStudioVersion(), 60_000);
  void checkStudioVersion();
}
