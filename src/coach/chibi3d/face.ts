import type { CoachExpression } from '../types';

/**
 * 치비 얼굴을 캔버스에 그린다. 3D 머리의 앞면에 그대로 투영되는 텍스처다.
 * 좌표는 512×512 기준. 눈·입·볼터치 위치는 치비 시트 정면도의 비율에서 따 왔다.
 */

export const FACE_SIZE = 512;

type EyeMode = 'open' | 'wide' | 'happy' | 'shut';
type MouthKind = 'flat' | 'smile' | 'smirk' | 'open' | 'o' | 'shout' | 'wavy' | 'talk';

export interface FaceSpec {
  eye: EyeMode;
  /** 윗눈꺼풀이 내려온 정도 0(다 뜸)~1 */
  lid: number;
  /** 눈꺼풀 기울기. +면 안쪽이 내려간 화난 눈, -면 바깥이 처진 눈 */
  slant: number;
  mouth: MouthKind;
  blush: number;
  tears?: boolean;
  sweat?: boolean;
}

export const FACES: Record<CoachExpression, FaceSpec> = {
  deadpan: { eye: 'open', lid: 0.36, slant: 0, mouth: 'flat', blush: 0.75 },
  delight: { eye: 'happy', lid: 0, slant: 0, mouth: 'open', blush: 1 },
  smug: { eye: 'open', lid: 0.46, slant: 0.12, mouth: 'smirk', blush: 0.85 },
  pout: { eye: 'open', lid: 0.28, slant: 0.22, mouth: 'wavy', blush: 1 },
  angry: { eye: 'open', lid: 0.22, slant: 0.42, mouth: 'shout', blush: 0.9 },
  shock: { eye: 'wide', lid: 0, slant: 0, mouth: 'o', blush: 0.6 },
  tears: { eye: 'open', lid: 0.12, slant: -0.3, mouth: 'wavy', blush: 1, tears: true },
  sleepy: { eye: 'shut', lid: 1, slant: 0, mouth: 'talk', blush: 0.7 },
  suspicious: { eye: 'open', lid: 0.52, slant: 0.1, mouth: 'flat', blush: 0.6 },
  idea: { eye: 'wide', lid: 0, slant: 0, mouth: 'open', blush: 0.85 },
  embarrassed: { eye: 'open', lid: 0.3, slant: -0.28, mouth: 'wavy', blush: 1.5 },
  apology: { eye: 'open', lid: 0.42, slant: -0.12, mouth: 'flat', blush: 0.6, sweat: true },
};

const SKIN = '#ffe9dd';
const LASH = '#2a2030';
const EYE_X = 140; // 중심에서 눈까지
const EYE_Y = 339;
const MOUTH_Y = 430;
const BLUSH_Y = 404;
const TAU = Math.PI * 2;

export interface FaceState {
  blink: boolean;
  /** 말하는 중일 때 입 모양: null이면 표정의 입 그대로 */
  talk: 'open' | 'closed' | null;
}

export function drawFace(c: CanvasRenderingContext2D, f: FaceSpec, s: FaceState): void {
  const S = FACE_SIZE;
  c.save();
  c.clearRect(0, 0, S, S);
  // 피부: 턱 쪽으로 아주 옅게 붉어진다
  const skin = c.createLinearGradient(0, S * 0.45, 0, S);
  skin.addColorStop(0, SKIN);
  skin.addColorStop(1, '#ffdccd');
  c.fillStyle = skin;
  c.fillRect(0, 0, S, S);

  blush(c, S / 2 - 182, BLUSH_Y, f.blush);
  blush(c, S / 2 + 182, BLUSH_Y, f.blush);

  drawEye(c, S / 2 - EYE_X, EYE_Y, -1, f, s.blink);
  drawEye(c, S / 2 + EYE_X, EYE_Y, 1, f, s.blink);

  let mouth: MouthKind = f.mouth;
  if (s.talk === 'open') mouth = f.mouth === 'open' || f.mouth === 'shout' ? f.mouth : 'talk';
  else if (s.talk === 'closed') mouth = f.mouth === 'open' || f.mouth === 'shout' || f.mouth === 'o' ? 'smile' : f.mouth;
  drawMouth(c, mouth, S / 2, MOUTH_Y);

  if (f.tears) {
    tear(c, S / 2 - EYE_X, EYE_Y + 58);
    tear(c, S / 2 + EYE_X, EYE_Y + 58);
  }
  if (f.sweat) drop(c, S / 2 + 205, 300);
  c.restore();
}

function blush(c: CanvasRenderingContext2D, x: number, y: number, amount: number): void {
  const a = Math.min(amount, 1.6);
  c.save();
  c.translate(x, y);
  c.scale(1, 0.56);
  const g = c.createRadialGradient(0, 0, 4, 0, 0, 48);
  g.addColorStop(0, `rgba(255,146,162,${Math.min(0.85 * a, 1)})`);
  g.addColorStop(0.62, `rgba(255,150,165,${Math.min(0.72 * a, 1)})`);
  g.addColorStop(1, 'rgba(255,150,165,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, 48, 0, TAU);
  c.fill();
  c.restore();
}

function drawEye(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  side: -1 | 1,
  f: FaceSpec,
  blink: boolean,
): void {
  const openish = f.eye === 'open' || f.eye === 'wide';
  const mode: EyeMode = blink && openish ? 'shut' : f.eye;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = LASH;

  if (mode === 'happy') {
    // ∩ 모양으로 감은 웃는 눈
    c.lineWidth = 13;
    c.beginPath();
    c.arc(cx, cy + 30, 46, Math.PI * 1.13, Math.PI * 1.87);
    c.stroke();
    return;
  }
  if (mode === 'shut') {
    // ∪ 모양으로 감은 눈
    c.lineWidth = 12;
    c.beginPath();
    c.arc(cx, cy - 34, 50, Math.PI * 0.2, Math.PI * 0.8);
    c.stroke();
    return;
  }

  const wide = mode === 'wide';
  const w = wide ? 114 : 108;
  const h = wide ? 140 : 132;
  const top = cy - h / 2;
  const lidY = top + f.lid * h;
  // 눈꺼풀 선의 기울기(안쪽이 내려가면 화난 눈)
  const slope = -side * Math.tan(f.slant);
  const lidAt = (dx: number) => lidY + slope * dx;

  c.save();
  // 눈꺼풀 아래만 보이게 자른다
  c.beginPath();
  c.moveTo(cx - w, lidAt(-w));
  c.lineTo(cx + w, lidAt(w));
  c.lineTo(cx + w, cy + h);
  c.lineTo(cx - w, cy + h);
  c.closePath();
  c.clip();

  c.beginPath();
  c.ellipse(cx, cy, w / 2, h / 2, 0, 0, TAU);
  const g = c.createLinearGradient(0, top, 0, top + h);
  g.addColorStop(0, '#101f55');
  g.addColorStop(0.42, '#2360dc');
  g.addColorStop(1, '#63bdff');
  c.fillStyle = g;
  c.fill();

  // 동공
  c.fillStyle = '#0b1640';
  c.beginPath();
  c.ellipse(cx, cy - h * 0.02, w * (wide ? 0.15 : 0.19), h * (wide ? 0.16 : 0.2), 0, 0, TAU);
  c.fill();
  // 아래쪽 반사광
  c.fillStyle = 'rgba(176,238,255,0.62)';
  c.beginPath();
  c.ellipse(cx, cy + h * 0.31, w * 0.27, h * 0.1, 0, 0, TAU);
  c.fill();
  // 하이라이트: 눈꺼풀이 내려와도 보이는 자리에 둔다
  const hy = Math.max(cy - h * 0.2, lidY + h * 0.15);
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(cx - w * 0.2, hy, w * (wide ? 0.17 : 0.15), 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(cx + w * 0.21, cy + h * 0.2, w * 0.07, 0, TAU);
  c.fill();
  // 눈 둘레
  c.lineWidth = 4;
  c.strokeStyle = '#18224f';
  c.beginPath();
  c.ellipse(cx, cy, w / 2 - 1, h / 2 - 1, 0, 0, TAU);
  c.stroke();
  c.restore();

  // 윗눈꺼풀(속눈썹 선)
  c.strokeStyle = LASH;
  if (f.lid > 0.1) {
    const k = Math.sqrt(Math.max(0, 1 - ((lidY - cy) / (h / 2)) ** 2));
    const hw = (w / 2) * k + 5;
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(cx - hw, lidAt(-hw));
    c.lineTo(cx + hw, lidAt(hw));
    c.stroke();
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(cx + side * hw, lidAt(side * hw));
    c.lineTo(cx + side * (hw + 13), lidAt(side * hw) - 8);
    c.stroke();
  } else {
    c.lineWidth = 12;
    c.beginPath();
    c.ellipse(cx, cy, w / 2 + 1, h / 2 + 1, 0, Math.PI * 1.07, Math.PI * 1.93);
    c.stroke();
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(cx + side * (w / 2 - 2), cy - h * 0.2);
    c.lineTo(cx + side * (w / 2 + 12), cy - h * 0.3);
    c.stroke();
  }
}

function drawMouth(c: CanvasRenderingContext2D, kind: MouthKind, x: number, y: number): void {
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#7a3b45';
  c.lineWidth = 5;
  const inside = '#a53650';
  c.beginPath();
  switch (kind) {
    case 'flat':
      c.moveTo(x - 9, y);
      c.lineTo(x + 9, y);
      c.stroke();
      break;
    case 'smile':
      c.arc(x, y - 12, 17, Math.PI * 0.22, Math.PI * 0.78);
      c.stroke();
      break;
    case 'smirk':
      c.moveTo(x - 15, y + 1);
      c.quadraticCurveTo(x + 2, y + 10, x + 18, y - 9);
      c.stroke();
      break;
    case 'wavy':
      c.moveTo(x - 17, y);
      c.quadraticCurveTo(x - 8, y - 9, x, y);
      c.quadraticCurveTo(x + 8, y + 9, x + 17, y);
      c.stroke();
      break;
    case 'o':
      c.ellipse(x, y + 2, 9, 12, 0, 0, TAU);
      c.fillStyle = inside;
      c.fill();
      c.lineWidth = 4;
      c.stroke();
      break;
    case 'talk':
      c.ellipse(x, y + 2, 11, 8, 0, 0, TAU);
      c.fillStyle = inside;
      c.fill();
      c.lineWidth = 4;
      c.stroke();
      break;
    case 'open': {
      c.moveTo(x - 23, y - 11);
      c.lineTo(x + 23, y - 11);
      c.quadraticCurveTo(x + 21, y + 25, x, y + 25);
      c.quadraticCurveTo(x - 21, y + 25, x - 23, y - 11);
      c.closePath();
      c.fillStyle = inside;
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#ff8c9b';
      c.beginPath();
      c.ellipse(x, y + 24, 15, 10, 0, 0, TAU);
      c.fill();
      c.restore();
      c.beginPath();
      c.moveTo(x - 23, y - 11);
      c.lineTo(x + 23, y - 11);
      c.quadraticCurveTo(x + 21, y + 25, x, y + 25);
      c.quadraticCurveTo(x - 21, y + 25, x - 23, y - 11);
      c.closePath();
      c.lineWidth = 4;
      c.stroke();
      break;
    }
    case 'shout': {
      const path = () => {
        c.beginPath();
        c.moveTo(x - 21, y - 9);
        c.lineTo(x + 21, y - 9);
        c.lineTo(x + 15, y + 21);
        c.lineTo(x - 15, y + 21);
        c.closePath();
      };
      path();
      c.fillStyle = inside;
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#ffffff';
      c.fillRect(x - 22, y - 10, 44, 8);
      c.restore();
      path();
      c.lineWidth = 4;
      c.stroke();
      break;
    }
  }
}

function tear(c: CanvasRenderingContext2D, x: number, y: number): void {
  c.fillStyle = '#86d6ff';
  c.strokeStyle = '#3f8fd6';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x - 15, y);
  c.lineTo(x + 15, y);
  c.quadraticCurveTo(x + 20, y + 62, x, y + 66);
  c.quadraticCurveTo(x - 20, y + 62, x - 15, y);
  c.closePath();
  c.fill();
  c.stroke();
}

function drop(c: CanvasRenderingContext2D, x: number, y: number): void {
  c.fillStyle = '#86d6ff';
  c.strokeStyle = '#3f8fd6';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x, y - 20);
  c.quadraticCurveTo(x + 15, y + 4, x, y + 14);
  c.quadraticCurveTo(x - 15, y + 4, x, y - 20);
  c.closePath();
  c.fill();
  c.stroke();
}
