// 코치 음성 대본(src/coach/voice/script/*.json)으로 녹음용 표와 CSV를 만들고, 대본을 검사한다.
// 실행: node tools/voice/build-sheets.mjs
// 결과: docs/voice/README.md, <coach>-script.md, lines-ko.csv, lines-en.csv
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const scriptDir = path.join(root, 'src/coach/voice/script');
const outDir = path.join(root, 'docs/voice');

const ORDER = ['chatjip', 'gemhwang', 'claude', 'grok', 'deepseek'];
const EMOTIONS = ['neutral', 'happy', 'excited', 'calm', 'serious', 'teasing', 'gentle', 'urgent', 'proud', 'sleepy'];
const PACES = ['slow', 'normal', 'fast'];
const FIELDS = ['id', 'situation', 'ko', 'en', 'emotion', 'intensity', 'pace', 'direction', 'directionEn', 'maxSec', 'priority'];
const BANNED = /(chat\s*gpt|\bgpt\b|openai|gemini|google|claude|anthropic|grok|\bxai\b|deepseek|지피티|제미나이|구글|클로드|앤트로픽|그록|딥시크|지피짱|젬짱|클로드짱|그록짱|딥시크짱)/i;

const LABEL = {
  greet_first: '처음 만남', greet_return: '다시 옴', greet_morning: '아침 인사', greet_day: '낮 인사',
  greet_evening: '저녁 인사', greet_night: '밤 인사', greet_streak: '연속 출석', greet_longtime: '오랜만에 옴',
  setup_height: '눈높이 측정 안내', setup_done: '측정 끝', lobby_idle: '곡 고르며 망설임', song_pick: '곡 고름',
  diff_easy: '난이도 쉬움', diff_normal: '난이도 보통', diff_hard: '난이도 어려움', loading_tip: '로딩 한마디',
  count_ready: '카운트 준비', count_3: '카운트 셋', count_2: '카운트 둘', count_1: '카운트 하나', count_go: '카운트 시작',
  combo_10: '10콤보', combo_25: '25콤보', combo_50: '50콤보', combo_100: '100콤보', perfect_streak: '퍼펙트 연속',
  halfway: '곡 절반', last_spurt: '막판 스퍼트', chorus: '빠른 구간 진입',
  warn_squat: '경고: 스쿼트', warn_weave_left: '경고: 위빙 왼쪽', warn_weave_right: '경고: 위빙 오른쪽',
  warn_step_left: '경고: 스텝 왼쪽', warn_step_right: '경고: 스텝 오른쪽', warn_guard: '경고: 가드 연타', warn_fast: '경고: 빠른 구간 예고',
  praise_section: '어려운 구간 통과', praise_guard: '가드 전부 막음', praise_power: '강타', miss_streak: '연속 실수 달래기',
  idle_check: '움직임 멈춤', pause: '일시정지', resume: '재개',
  finish_s: '완주 S 등급', finish_a: '완주 A 등급', finish_b: '완주 B 등급', finish_cd: '완주 C·D 등급',
  new_record: '신기록', full_combo: '풀콤보', next_song: '다음 곡 권유', next_random: '무작위 곡', session_result: '오늘 결과 보기',
  milestone: '마일스톤 달성', milestone_big: '등급 승급', water_break: '물 마시기 권유', goodbye: '종료 인사', signature: '고유 개그',
  sword_direction: '소드: 방향 틀림 반복', mode_sword: '듀얼 소드로 바꿈',
};
const MODES = { boxing: '복싱만', sword: '소드만' };

const errors = [];
const warnings = [];
const err = m => errors.push(m);
const warn = m => warnings.push(m);

// ---------- 읽기 ----------
const files = fs.existsSync(scriptDir) ? fs.readdirSync(scriptDir).filter(f => f.endsWith('.json')) : [];
if (!files.length) { console.error(`대본이 없습니다: ${scriptDir}`); process.exit(1); }
const docs = [];
for (const file of files) {
  try { docs.push({ file, ...JSON.parse(fs.readFileSync(path.join(scriptDir, file), 'utf8')) }); }
  catch (e) { err(`${file}: JSON을 읽지 못했습니다 (${e.message})`); }
}
docs.sort((a, b) => (ORDER.indexOf(a.coach) + 1 || 99) - (ORDER.indexOf(b.coach) + 1 || 99));

// ---------- 줄 단위 검사 ----------
const ids = new Map();
for (const doc of docs) {
  const where = doc.file;
  if (!doc.coach) err(`${where}: coach가 없습니다`);
  if (doc.coach && `${doc.coach}.json` !== doc.file) warn(`${where}: 파일 이름과 coach(${doc.coach})가 다릅니다`);
  if (!doc.name) err(`${where}: name이 없습니다`);
  if (!doc.voice?.ko || !doc.voice?.en) err(`${where}: voice.ko / voice.en이 없습니다`);
  if (!Array.isArray(doc.lines) || !doc.lines.length) { err(`${where}: lines가 비었습니다`); doc.lines = []; continue; }
  const numbers = new Map();
  for (const [i, line] of doc.lines.entries()) {
    const at = `${where} ${line.id ?? `#${i + 1}`}`;
    for (const f of FIELDS) if (line[f] === undefined || line[f] === null || line[f] === '') err(`${at}: ${f}가 비었습니다`);
    if (line.id) {
      if (ids.has(line.id)) err(`${at}: id가 겹칩니다 (${ids.get(line.id)}에도 있음)`);
      ids.set(line.id, where);
      const m = /^([a-z]+)-([a-z0-9_]+)-(\d+)$/.exec(line.id);
      if (!m) err(`${at}: id 형식은 <코치>-<상황>-<번호>여야 합니다`);
      else {
        if (m[1] !== doc.coach) err(`${at}: id의 코치 이름이 ${doc.coach}와 다릅니다`);
        if (m[2] !== line.situation) err(`${at}: id의 상황이 situation(${line.situation})과 다릅니다`);
        const list = numbers.get(line.situation) ?? [];
        list.push(Number(m[3]));
        numbers.set(line.situation, list);
      }
    }
    if (line.emotion && !EMOTIONS.includes(line.emotion)) err(`${at}: emotion "${line.emotion}"은 쓸 수 없습니다`);
    if (line.pace && !PACES.includes(line.pace)) err(`${at}: pace "${line.pace}"는 쓸 수 없습니다`);
    if (line.intensity !== undefined && ![1, 2, 3].includes(line.intensity)) err(`${at}: intensity는 1~3이어야 합니다`);
    if (line.priority !== undefined && ![1, 2, 3].includes(line.priority)) err(`${at}: priority는 1~3이어야 합니다`);
    if (line.mode !== undefined && !(line.mode in MODES)) err(`${at}: mode는 boxing 또는 sword여야 합니다 (없으면 두 모드)`);
    if (line.maxSec !== undefined && !(typeof line.maxSec === 'number' && line.maxSec > 0)) err(`${at}: maxSec는 양수여야 합니다`);
    if (typeof line.direction === 'string' && [...line.direction].length > 30) warn(`${at}: 한국어 연기 지시가 30자를 넘습니다`);
    for (const lang of ['ko', 'en']) {
      const text = line[lang] ?? '';
      if (/\d/.test(text)) err(`${at}: ${lang} 대사에 숫자가 있습니다. 글자로 써 주세요`);
      if (BANNED.test(text)) err(`${at}: ${lang} 대사에 실제 이름이나 캐릭터 이름이 들어 있습니다`);
    }
    const est = { ko: estimateKo(line.ko ?? '', line.pace), en: estimateEn(line.en ?? '', line.pace) };
    for (const lang of ['ko', 'en'])
      if (line.maxSec && est[lang] > line.maxSec + 0.05)
        warn(`${at}: ${lang} 길이 추정 ${est[lang].toFixed(1)}초 > ${line.maxSec}초 (들어 보고 확인)`);
  }
  for (const [situation, list] of numbers) {
    const sorted = [...list].sort((a, b) => a - b);
    if (sorted.some((n, k) => n !== k + 1)) err(`${where} ${situation}: 번호가 1부터 빠짐없이 이어지지 않습니다 (${sorted.join(', ')})`);
  }
}

// ---------- 코치 사이 비교 ----------
const perSituation = new Map(); // situation -> Map(coach -> lines)
for (const doc of docs) for (const line of doc.lines) {
  if (!perSituation.has(line.situation)) perSituation.set(line.situation, new Map());
  const byCoach = perSituation.get(line.situation);
  if (!byCoach.has(doc.coach)) byCoach.set(doc.coach, []);
  byCoach.get(doc.coach).push(line);
}
for (const [situation, byCoach] of perSituation) {
  const counts = docs.map(d => `${d.coach} ${byCoach.get(d.coach)?.length ?? 0}`);
  if (new Set(docs.map(d => byCoach.get(d.coach)?.length ?? 0)).size > 1) err(`${situation}: 코치마다 변형 수가 다릅니다 (${counts.join(', ')})`);
  // 같은 상황 안에서 첫 단어가 겹치는지
  for (const [coach, lines] of byCoach) for (const lang of ['ko', 'en']) {
    const firsts = new Map();
    for (const l of lines) {
      const w = firstWord(l[lang] ?? '');
      if (w && firsts.has(w)) warn(`${coach} ${situation}: ${lang} 첫 단어 "${w}"가 겹칩니다 (${firsts.get(w)}, ${l.id})`);
      firsts.set(w, l.id);
    }
  }
}
// 다른 코치와 같은 문장 (카운트 숫자는 같은 단어를 쓸 수밖에 없어 뺀다)
for (const lang of ['ko', 'en']) {
  const seen = new Map();
  for (const doc of docs) for (const l of doc.lines) {
    if (/^count_[0-9]$/.test(l.situation)) continue;
    const key = normalize(l[lang] ?? '');
    if (!key) continue;
    const other = seen.get(key);
    if (other && other.coach !== doc.coach) warn(`${lang} 같은 문장: ${other.id} / ${l.id} ("${l[lang]}")`);
    else seen.set(key, { id: l.id, coach: doc.coach });
  }
}

// ---------- 출력 ----------
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(new URL('README.template.md', import.meta.url), path.join(outDir, 'README.md'));
for (const doc of docs) fs.writeFileSync(path.join(outDir, `${doc.coach}-script.md`), sheet(doc)); // <coach>.md로 두면 claude.md가 Windows에서 CLAUDE.md로 읽힌다
const header = ['file', 'coach', 'situation', 'text', 'emotion', 'intensity', 'pace', 'direction', 'maxSec', 'priority', 'mode'];
for (const lang of ['ko', 'en']) {
  const rows = [header];
  for (const doc of docs) for (const l of doc.lines)
    rows.push([l.id, doc.coach, l.situation, l[lang], l.emotion, l.intensity, l.pace, lang === 'ko' ? l.direction : l.directionEn, l.maxSec, l.priority, l.mode ?? '']);
  fs.writeFileSync(path.join(outDir, `lines-${lang}.csv`), '﻿' + rows.map(r => r.map(csv).join(',')).join('\r\n') + '\r\n');
}

// ---------- 보고 ----------
console.log('코치별 줄 수');
for (const doc of docs) {
  const p = [1, 2, 3].map(n => doc.lines.filter(l => l.priority === n).length);
  console.log(`  ${doc.coach.padEnd(9)} ${doc.name}  ${String(doc.lines.length).padStart(3)}줄  (1순위 ${p[0]}, 2순위 ${p[1]}, 3순위 ${p[2]})`);
}
console.log(`  합계 ${docs.reduce((s, d) => s + d.lines.length, 0)}줄, 상황 ${perSituation.size}개`);
console.log(`만든 파일: ${path.relative(root, outDir)}/ (${docs.map(d => `${d.coach}-script.md`).join(', ')}, lines-ko.csv, lines-en.csv)`);
if (warnings.length) { console.log(`\n확인할 것 ${warnings.length}건`); for (const w of warnings) console.log('  - ' + w); }
if (errors.length) { console.log(`\n오류 ${errors.length}건`); for (const e of errors) console.log('  ! ' + e); process.exit(1); }
console.log('\n오류 없음');

// ---------- 도우미 ----------
function sheet(doc) {
  const lines = doc.lines;
  const out = [];
  out.push(`# ${doc.name} (${doc.coach}) 녹음 대본`, '');
  out.push('> 이 파일은 `node tools/voice/build-sheets.mjs`가 만든 것입니다. 대사를 고칠 때는 '
    + `\`src/coach/voice/script/${doc.coach}.json\`을 고치고 다시 실행하세요.`, '');
  out.push('## 목소리 설계', '', `- 한국어: ${doc.voice?.ko ?? ''}`, `- English: ${doc.voice?.en ?? ''}`, '');
  const p = [1, 2, 3].map(n => lines.filter(l => l.priority === n).length);
  out.push(`전체 ${lines.length}줄 — 1순위 ${p[0]}줄, 2순위 ${p[1]}줄, 3순위 ${p[2]}줄. 1순위부터 녹음하세요.`, '');
  const titles = { 1: '1순위 — 먼저 녹음 (카운트, 경고, 콤보, 완주, 기본 인사)', 2: '2순위 — 플레이 반응과 자주 나오는 안내', 3: '3순위 — 나머지' };
  for (const n of [1, 2, 3]) {
    const group = lines.filter(l => l.priority === n);
    if (!group.length) continue;
    out.push(`## ${titles[n]}`, '');
    out.push('| 파일 이름 | 상황 | 한국어 | English | 감정·세기·속도 | 연기 지시 |', '|---|---|---|---|---|---|');
    for (const l of group) out.push(`| \`${l.id}\` | ${md(LABEL[l.situation] ?? l.situation)}${l.mode ? ` (${MODES[l.mode]})` : ''} | ${md(l.ko)} | ${md(l.en)} | ${l.emotion} · ${l.intensity} · ${l.pace} · ${l.maxSec}초 이내 | ${md(l.direction)}<br>${md(l.directionEn)} |`);
    out.push('');
  }
  return out.join('\n');
}
function md(s) { return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); }
function csv(v) { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function normalize(s) { return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
function firstWord(s) { return (s.trim().split(/\s+/)[0] ?? '').toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''); }
function pauses(s) {
  const body = s.trim().replace(/\.\.\./g, '…').replace(/[.!?…\s]+$/u, '');
  return (body.match(/[.!?]/g)?.length ?? 0) * 0.25 + (body.match(/,/g)?.length ?? 0) * 0.12 + (body.match(/…/g)?.length ?? 0) * 0.3;
}
// 대략적인 말 길이(초). 실제 TTS 속도와 다를 수 있으니 참고용으로만 쓴다.
function estimateKo(s, pace) {
  const syllables = (s.match(/[가-힣]/g)?.length ?? 0) + (s.match(/[A-Za-z]+/g)?.length ?? 0);
  return syllables / ({ slow: 5, normal: 6, fast: 7 }[pace] ?? 6) + pauses(s);
}
function estimateEn(s, pace) {
  const syllables = (s.toLowerCase().match(/[a-z']+/g) ?? []).reduce((sum, w) => {
    const word = w.replace(/'/g, '');
    let n = word.match(/[aeiouy]+/g)?.length ?? 0;
    if (word.length > 2 && /e$/.test(word) && !/[^aeiouy]le$/.test(word) && n > 1) n--; // 끝의 묵음 e (단, -ble 같은 소리 나는 le는 그대로)
    if (/[^aeiouy]e(ly|ment|ful|ness|less)$/.test(word) && n > 1) n--; // lovely, movement
    if (word.length > 3 && /[^aeioutd]ed$/.test(word) && n > 1) n--; // asked, blocked: -ed는 따로 읽지 않는다
    return sum + Math.max(1, n);
  }, 0);
  return syllables / ({ slow: 3.6, normal: 4.3, fast: 5 }[pace] ?? 4.3) + pauses(s);
}
