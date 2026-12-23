import type { Difficulty } from '../records';
import type { ResultRank } from '../game/results';
import type { LevelAdvice } from '../progress';
import { difficulties } from '../records/difficulty';
import { Board, durationText, labels, rankColors } from './boards';
import { C, arrow, ellipsis, rule, textWidth, wrap, write, type Ink, type Rect } from './graphics';
import { choiceIcon } from './quickChoices';

export const nextSize = { w: 960, h: 620 };
export const nextBounds = { x: 12, y: 10, w: 936, h: 600 };

/** What the board shows about one level of an offered song. */
export interface NextLevel { hpm?: number; rank?: ResultRank | null; plays: number }
export interface NextCard {
  id: string; title: string; artist: string; duration: number; bpm: number;
  reason: string; favorite: boolean;
  levels: Partial<Record<Difficulty, NextLevel>>;
}
/** Plain data only: its JSON is the board's page key. */
export interface NextView {
  cards: readonly NextCard[];
  picked: number;
  difficulty: Difficulty;
  /** Levels that at least one song of the list has. */
  open: Record<Difficulty, boolean>;
  advice?: LevelAdvice;
  /** The chosen list, empty for the whole library. */
  list: string;
  /** Songs of the list, for the way back to the full list. */
  total: number;
  /** The song just played, when it can be played again at this level. */
  again?: string;
  /** The only offer is the song just played. */
  replay: boolean;
  more: boolean;
  random: boolean;
  session: { songs: number; seconds: number; kcal: number };
}

const white = '#f2fbff', soft = '#b7d4df', active = '#82E8DC', ink = '#0C2533';
const left = 30, right = 494, column = 436;
const cardTop = 106, cardHeight = 122, cardStep = 128, cardsEnd = cardTop + 2 * cardStep + cardHeight;
const put = (c: Ink, value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 650, width?: number) =>
  write(c, value, x, y, size, color, align, width, '', weight);

/** A quiet outline keeps dark cells readable as buttons on the dark board. */
function cell(c: Ink, r: Rect, fill = '#163349') {
  c.fillStyle = fill;
  c.fillRect(r.x, r.y, r.w, r.h);
  c.strokeStyle = '#7EACC74D';
  c.lineWidth = 1.5;
  c.strokeRect(r.x + .75, r.y + .75, r.w - 1.5, r.h - 1.5);
}

const meta = (card: NextCard, level?: NextLevel) => [
  card.duration > 0 ? durationText(card.duration) : '',
  card.bpm > 0 ? Math.round(card.bpm) + ' BPM' : '',
  level?.hpm === undefined ? '' : Math.round(level.hpm) + '타/분',
].filter(Boolean).join('  ·  ');

function drawCard(b: Board, c: Ink, card: NextCard, index: number, picked: boolean, difficulty: Difficulty) {
  const r = { x: left, y: cardTop + index * cardStep, w: column, h: cardHeight };
  const level = card.levels[difficulty], x = r.x + 24;
  cell(c, r, picked ? '#19485A' : '#102A3E');
  if (picked) { c.fillStyle = active; c.fillRect(r.x, r.y, 7, r.h); }
  put(c, card.reason, x, r.y + 25, 24, picked ? '#95F4E3' : '#8CCFC8', 'left', 700, 330);
  if (card.favorite) choiceIcon(c, 'star', r.x + r.w - 28, r.y + 26, 27, true);
  const rank = level?.rank, titleWidth = column - 46 - (rank ? 42 : 0);
  const size = textWidth(c, card.title, 32, 760) <= titleWidth ? 32 : 28;
  put(c, ellipsis(c, card.title, titleWidth, size, 740), x, r.y + 61, size, white, 'left', 740, titleWidth);
  if (rank) put(c, rank, r.x + r.w - 18, r.y + 62, 36, rankColors[rank], 'right', 800);
  put(c, meta(card, level), x, r.y + 98, 25, picked ? '#CDEDF0' : soft, 'left', 620, column - 46);
  b.mark('pick/' + index, r);
}

function drawTitle(c: Ink, card: NextCard) {
  const one = textWidth(c, card.title, 42, 780) <= column;
  let size = one ? 42 : 35, lines = one ? [card.title] : wrap(c, card.title, column, size, 2, 780);
  // A long title gets smaller type before it loses its end.
  if (lines[1]?.endsWith('…')) lines = wrap(c, card.title, column, size = 30, 2, 780);
  lines.forEach((line, i) => put(c, line, right, (lines.length > 1 ? 124 : 130) + i * 40, size, white, 'left', 780, column));
  const detail = lines.length === 1 && card.artist ? ellipsis(c, card.artist, column, 26, 630) : '';
  if (detail) put(c, detail, right, 171, 26, soft, 'left', 630, column);
  put(c, meta(card), right, 207, 27, active, 'left', 720, column);
}

/** Every level shows its pace and the player's best, so the choice needs no second screen. */
function drawLevels(b: Board, c: Ink, view: NextView, card?: NextCard) {
  difficulties.forEach((difficulty, i) => {
    const r = { x: right + i * 148, y: 232, w: 140, h: 112 };
    const level = card?.levels[difficulty], chosen = view.open[difficulty] && view.difficulty === difficulty;
    const advised = view.open[difficulty] && view.advice?.difficulty === difficulty && view.advice.step !== 0;
    c.save();
    if (!view.open[difficulty]) c.globalAlpha *= .46;
    if (chosen) { c.fillStyle = active; c.fillRect(r.x, r.y, r.w, r.h); } else cell(c, r);
    if (advised) { c.strokeStyle = C.yellow; c.lineWidth = 4; c.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4); }
    const middle = r.x + r.w / 2, sub = chosen ? '#144551' : soft;
    put(c, labels[difficulty], middle, r.y + 27, 31, chosen ? ink : white, 'center', 780, 126);
    const pace = level?.hpm === undefined ? '' : Math.round(level.hpm) + '타/분';
    put(c, level ? pace || '타수 미상' : view.open[difficulty] ? '다른 곡' : '없음', middle, r.y + 61, 25, sub, 'center', 680, 128);
    if (level) {
      const best = level.rank ? '최고 ' + level.rank : level.plays ? '기록 있음' : '첫 도전';
      put(c, best, middle, r.y + 91, 24, level.rank && !chosen ? rankColors[level.rank] : sub, 'center', 680, 128);
    }
    c.restore();
    if (view.open[difficulty] && !chosen) b.mark('nextDifficulty/' + difficulty, r);
  });
}

/** One friendly line about the level, from the run that just ended. */
export function adviceText({ difficulty, step, rank }: LevelAdvice) {
  if (step > 0) return `방금 ${rank}등급 · ${labels[difficulty]}도 해 볼 만해요`;
  if (step < 0) return `방금 ${rank}등급 · ${labels[difficulty]}으로 낮춰도 좋아요`;
  return `방금 ${rank}등급 · ${labels[difficulty]}이 잘 맞아요`;
}

function wideButton(b: Board, c: Ink, id: string, title: string, sub: string, r: Rect, enabled = true) {
  c.save();
  if (!enabled) c.globalAlpha *= .46;
  cell(c, r);
  put(c, title, r.x + r.w / 2, r.y + 27, 29, white, 'center', 720, r.w - 16);
  put(c, ellipsis(c, sub, r.w - 24, 24, 620), r.x + r.w / 2, r.y + 57, 24, soft, 'center', 620, r.w - 20);
  c.restore();
  if (enabled) b.mark(id, r);
}

/** After a workout: three songs with their reasons on the left, the picked one with its levels on the right. */
export function drawNext(b: Board, view: NextView) {
  const card = view.cards[view.picked];
  b.paint(c => {
    put(c, '다음 운동', left, 54, 45, C.cream, 'left', 740);
    if (view.list) put(c, view.list, left + textWidth(c, '다음 운동', 45, 740) + 20, 57, 28, active, 'left', 700, 200);
    const session = { x: right, y: 20, w: column, h: 66 }, { songs, seconds, kcal } = view.session;
    cell(c, session);
    put(c, `이번 운동  ${songs}곡 · ${durationText(seconds)} · ${Math.round(kcal)} kcal`, session.x + 20, 54, 26, white, 'left', 680, 322);
    put(c, '정리', session.x + session.w - 42, 54, 26, active, 'right', 720);
    arrow(c, session.x + session.w - 24, 54, 'right', active, 9);
    b.mark('summary', session);
    rule(c, left, 95, right + column - left);

    view.cards.forEach((item, i) => drawCard(b, c, item, i, i === view.picked, view.difficulty));
    if (view.cards.length < 3) {
      const y = cardTop + view.cards.length * cardStep;
      put(c, view.cards.length ? '이 난이도에는 곡이 더 없어요' : '이 난이도로 할 곡이 없어요', left + column / 2, (y + cardsEnd) / 2, 27, soft, 'center', 640, column - 20);
    }
    if (card) drawTitle(c, card);
    else put(c, '곡 목록에서 골라 주세요', right, 150, 34, white, 'left', 740, column);
    drawLevels(b, c, view, card);
    if (view.advice) put(c, adviceText(view.advice), right, 371, 26, view.advice.step ? C.yellow : soft, 'left', 680, column);

    const start = { x: right, y: 398, w: column, h: cardsEnd - 398 };
    const label = !card ? '곡 목록 열기' : view.replay ? '다시 하기' : '이 곡으로 시작';
    c.fillStyle = '#FFD25A'; c.fillRect(start.x, start.y, start.w, start.h);
    const middle = start.y + start.h / 2, edge = start.x + start.w / 2 - textWidth(c, label, 37, 800) / 2;
    c.beginPath(); c.moveTo(edge - 32, middle - 16); c.lineTo(edge - 32, middle + 16); c.lineTo(edge - 8, middle); c.closePath();
    c.fillStyle = ink; c.fill();
    put(c, label, start.x + start.w / 2 + 17, middle + 1, 37, ink, 'center', 800, start.w - 70);
    b.mark(!card ? 'toSelect' : view.replay ? 'retry' : 'next', start);

    rule(c, left, 500, right + column - left);
    const small = (x: number) => ({ x, y: 514, w: 212, h: 78 });
    wideButton(b, c, 'nextMore', '다른 추천', '새로 세 곡 보기', small(left), view.more);
    wideButton(b, c, 'toSelect', '곡 목록', `${view.total.toLocaleString('en-US')}곡 보기`, small(left + 224));
    wideButton(b, c, 'retry', '다시 하기', view.again ?? '이 난이도 없음', small(right), view.again !== undefined && !view.replay);
    wideButton(b, c, 'random', '무작위 곡', '골라서 바로 시작', small(right + 224), view.random);
  }, JSON.stringify(['next', view]));
}
