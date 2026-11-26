import * as THREE from 'three';
import type { CoachAction, CoachActor, CoachExpression } from '../types';
import { addOutline, skinRamp, toonMat } from '../../render/toon';
import { buildShell, revolve, smoothProfile, spline1, type ShellSpec } from './shell';
import { FACES, FACE_SIZE, drawFace } from './face';

/**
 * 지피짱 치비 3D 모델(코드로 빚은 절차적 모델).
 * 치비 시트 정면도의 비율을 그대로 옮겼다. 키 1.0 기준으로 만들고 root 스케일로 실제 키를 맞춘다.
 * 정면은 +Z, 캐릭터의 왼쪽이 +X.
 */

const DEG = Math.PI / 180;
const { lerp, clamp, smoothstep } = THREE.MathUtils;

const C = {
  silver: new THREE.Color('#f5f5f9'),
  silverTip: new THREE.Color('#e1e4f0'),
  innerFront: new THREE.Color('#cdd0e3'),
  blue: new THREE.Color('#2f6df0'),
  blueTip: new THREE.Color('#5aa8ff'),
  blueDeep: new THREE.Color('#2350c6'),
  white: new THREE.Color('#f8f8fb'),
  dark: new THREE.Color('#2a272f'),
};
const TIGHTS = '#3a3239';
const TRIM = '#2f6fe6';
const SKIN = '#ffe9dd';

// ───────────────────────── 머리카락 ─────────────────────────

/** 머리카락 덩어리(타원체)의 중심과 반지름 */
const HC = new THREE.Vector3(0, 0.57, -0.015);
const HRX = 0.43;
const HRY = 0.43;
const HRZ_FRONT = 0.3;
const HRZ_BACK = 0.44;

function hairPoint(phi: number, theta: number, scale: number, out: THREE.Vector3): THREE.Vector3 {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const rz = lerp(HRZ_BACK, HRZ_FRONT, smoothstep(cp, -0.35, 0.35));
  // 앞머리는 이마를 따라 붙도록 아래쪽에서 안으로 당긴다
  const front = smoothstep(cp, 0.64, 0.87) * smoothstep(theta, 1.4, 1.75);
  // 얼굴 옆 가닥은 볼을 감싸도록 아래쪽에서 안으로 모은다
  const absPhi = Math.atan2(Math.abs(sp), cp);
  const hug =
    smoothstep(absPhi, 38 * DEG, 50 * DEG) * (1 - smoothstep(absPhi, 68 * DEG, 86 * DEG)) * smoothstep(theta, 1.3, 1.75);
  out.set(HRX * s * sp * (1 - 0.15 * hug), HRY * c, rz * s * cp * (1 - 0.15 * front));
  return out.multiplyScalar(scale).add(HC);
}

function thetaForY(y: number, scale: number): number {
  return Math.acos(clamp((y - HC.y) / (HRY * scale), -1, 1));
}

interface Col {
  phi: number;
  /** 이 열에서 머리카락 끝의 높이 */
  hem: number;
  /** 가닥 안에서의 위치(-1 골, 0 끝, 1 골) */
  t: number;
}
/** [가닥 끝 각도, 끝 높이, 다음 골 각도, 골 높이] 각도는 정면 기준 도 단위 */
type Lock = [number, number, number, number];

function lockColumns(startDeg: number, startY: number, locks: Lock[], closeEnd: boolean): Col[] {
  const cols: Col[] = [];
  let a0 = startDeg;
  let y0 = startY;
  for (const [tip, tipY, a1, y1] of locks) {
    cols.push(
      { phi: a0 * DEG, hem: y0, t: -1 },
      { phi: ((a0 + tip) / 2) * DEG, hem: lerp(y0, tipY, 0.58), t: -0.5 },
      { phi: tip * DEG, hem: tipY, t: 0 },
      { phi: ((tip + a1) / 2) * DEG, hem: lerp(y1, tipY, 0.58), t: 0.5 },
    );
    a0 = a1;
    y0 = y1;
  }
  if (closeEnd) cols.push({ phi: a0 * DEG, hem: y0, t: 1 });
  return cols;
}

/** 은발 단발: 앞머리 다섯 가닥, 얼굴 옆 긴 가닥, 뒤통수를 두르는 안말린 끝 */
const OUTER_LOCKS: Lock[] = [
  [-36, 0.585, -24, 0.64],
  [-14, 0.575, -6, 0.64],
  [1, 0.548, 8, 0.642],
  [17, 0.578, 26, 0.645],
  [36, 0.59, 44, 0.63],
  [50, 0.41, 59, 0.46],
  [67, 0.385, 75, 0.44],
  [86, 0.378, 96, 0.435],
  [107, 0.372, 117, 0.432],
  [128, 0.378, 138, 0.435],
  [149, 0.37, 159, 0.432],
  [170, 0.376, 180, 0.435],
  [191, 0.37, 201, 0.432],
  [212, 0.378, 222, 0.435],
  [233, 0.372, 243, 0.432],
  [254, 0.378, 264, 0.435],
  [275, 0.38, 285, 0.44],
  [293, 0.385, 301, 0.46],
  [310, 0.41, 316, 0.63],
];

/** 안쪽 파란 머리: 은발 아래로 끝만 내려와 보인다 */
const UNDER_LOCKS: Lock[] = [
  [68, 0.345, 78, 0.385],
  [88.5, 0.338, 99, 0.383],
  [109, 0.342, 119, 0.385],
  [129.5, 0.335, 140, 0.383],
  [150, 0.34, 160, 0.385],
  [170, 0.335, 180, 0.383],
  [190, 0.34, 200, 0.385],
  [210.5, 0.335, 221, 0.383],
  [231, 0.342, 241, 0.385],
  [251.5, 0.338, 262, 0.383],
  [272, 0.342, 282, 0.385],
  [292, 0.345, 302, 0.385],
];

function hairOuterGeometry(): THREE.BufferGeometry {
  const cols = lockColumns(-44, 0.63, OUTER_LOCKS, false);
  const spec: ShellSpec = {
    nv: 14,
    closedU: true,
    poleTop: true,
    outer(i, v, out) {
      const c = cols[i];
      hairPoint(c.phi, thetaForY(c.hem, 1) * v, 1 + 0.022 * (1 - c.t * c.t) * v * v, out);
    },
    inner(_i, v, p, out) {
      out.copy(p).sub(HC).multiplyScalar(lerp(0.92, 0.975, v * v)).add(HC);
    },
    color(i, v, inner, out) {
      if (!inner) {
        out.copy(C.silver).lerp(C.silverTip, smoothstep(v, 0.45, 1));
        return;
      }
      // 안면: 뒤와 옆은 파랑, 앞머리 안쪽은 그늘진 은색
      out.copy(C.blue).lerp(C.innerFront, smoothstep(Math.cos(cols[i].phi), 0.3, 0.7));
    },
  };
  return buildShell(spec, cols.length);
}

function hairUnderGeometry(): THREE.BufferGeometry {
  const SCALE = 0.9;
  const cols = lockColumns(58, 0.385, UNDER_LOCKS, true);
  const spec: ShellSpec = {
    nv: 8,
    closedU: false,
    outer(i, v, out) {
      const c = cols[i];
      hairPoint(c.phi, lerp(1.2, thetaForY(c.hem, SCALE), v), SCALE * (1 + 0.02 * (1 - c.t * c.t) * v * v), out);
    },
    inner(_i, v, p, out) {
      out.copy(p).sub(HC).multiplyScalar(lerp(0.9, 0.97, v * v)).add(HC);
    },
    color(_i, v, inner, out) {
      if (inner) out.copy(C.blueDeep);
      else out.copy(C.blue).lerp(C.blueTip, smoothstep(v, 0.5, 1));
    },
  };
  return buildShell(spec, cols.length);
}

function hairpin(): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.044, 0.03);
  shape.lineTo(0.044, 0.03);
  shape.lineTo(0, -0.046);
  shape.closePath();
  const plate = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.006,
      bevelSegments: 2,
    }),
    toonMat(C.dark),
  );
  g.add(plate);
  // 표식은 실제 상표 대신 단순한 고리로 둔다
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0038, 6, 20), toonMat(0xffffff));
  ring.position.set(0, 0.006, 0.0125);
  g.add(ring);

  const p = hairPoint(33 * DEG, 58 * DEG, 1.012, new THREE.Vector3());
  const n = new THREE.Vector3((p.x - HC.x) / (HRX * HRX), (p.y - HC.y) / (HRY * HRY), (p.z - HC.z) / (HRZ_FRONT * HRZ_FRONT));
  g.position.copy(p);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.normalize());
  g.rotateZ(0.42);
  return g;
}

// ───────────────────────── 얼굴 ─────────────────────────

const SK = { y: 0.6, rx: 0.275, ry: 0.215, rz: 0.225 };
/** 아래 얼굴의 각짐 정도. 2면 공, 클수록 턱과 볼이 넓고 평평한 찐빵 얼굴 */
const JAW = 2.7;

function skullGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 40, 28);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const back = z < -0.3;
    if (y < 0) {
      // 아래 반쪽을 초타원으로 부풀려 볼이 가장 넓은 얼굴형을 만든다
      const a = Math.min(-y, 1);
      const before = Math.sqrt(Math.max(1 - a * a, 0));
      const k = before > 1e-5 ? Math.pow(1 - Math.pow(a, JAW), 1 / JAW) / before : 0;
      x *= k;
      z *= k;
      pos.setX(i, x);
      pos.setZ(i, z);
    }
    // 앞면은 얼굴 그림을 정면에서 그대로 투영, 뒤통수는 살색만 있는 자리로 보낸다
    if (back) uv.setXY(i, 0.5, 0.97);
    else uv.setXY(i, 0.5 + x * 0.5, 0.5 + y * 0.5);
  }
  g.computeVertexNormals();
  g.scale(SK.rx, SK.ry, SK.rz);
  g.translate(0, SK.y, 0);
  return g;
}

// ───────────────────────── 몸 ─────────────────────────

function jacket(): { geo: THREE.BufferGeometry; edge: (side: 0 | 1, v: number, out: THREE.Vector3) => void } {
  const NU = 37;
  const radius = spline1([
    [0, 0.06],
    [0.12, 0.104],
    [0.3, 0.138],
    [0.6, 0.149],
    [0.88, 0.153],
    [1, 0.141],
  ]);
  const at = (u: number, v: number, out: THREE.Vector3) => {
    const gap = lerp(17, 31, v) * DEG; // 앞섶이 아래로 갈수록 벌어진다
    const phi = gap + u * (Math.PI * 2 - gap * 2);
    const r = radius(v);
    out.set(Math.sin(phi) * r, lerp(0.412, 0.188, v), Math.cos(phi) * r * 0.86);
  };
  const spec: ShellSpec = {
    nv: 24,
    closedU: false,
    outer(i, v, out) {
      at(i / (NU - 1), v, out);
    },
    inner(_i, v, p, out) {
      const r = radius(v);
      const k = (r - 0.022) / r;
      out.set(p.x * k, p.y, p.z * k);
    },
    color(_i, v, _inner, out) {
      out.copy(v > 0.9 ? C.dark : C.white); // 밑단 검은 띠
    },
  };
  return { geo: buildShell(spec, NU), edge: (side, v, out) => at(side, v, out) };
}

function armGroup(): THREE.Group {
  const g = new THREE.Group();
  const sleeve = revolve(
    smoothProfile(
      [
        [0.001, 0.036],
        [0.036, 0.028],
        [0.056, 0],
        [0.063, -0.05],
        [0.069, -0.105],
        [0.064, -0.146],
        [0.044, -0.163],
        [0.001, -0.166],
      ],
      22,
    ),
    18,
  );
  part(g, sleeve, toonMat(C.white));
  const cuff = revolve(
    [
      [0.001, -0.14],
      [0.05, -0.143],
      [0.059, -0.152],
      [0.059, -0.18],
      [0.048, -0.191],
      [0.001, -0.193],
    ],
    18,
  );
  part(g, cuff, toonMat(C.dark));
  const hand = new THREE.SphereGeometry(0.04, 16, 12);
  hand.scale(1, 1.05, 1);
  hand.translate(0, -0.218, 0);
  part(g, hand, toonMat(SKIN, { ramp: skinRamp() }));
  return g;
}

function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, outline = 0.006): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (outline > 0) addOutline(m, outline);
  parent.add(m);
  return m;
}

// ───────────────────────── 동작 ─────────────────────────

type PoseKey = 'by' | 'sq' | 'lean' | 'twist' | 'fz' | 'hp' | 'hy' | 'hr' | 'lx' | 'ly' | 'lz' | 'ls' | 'rx' | 'ry' | 'rz' | 'rs';
type Pose = Record<PoseKey, number>;

/** 팔 방향은 "바깥쪽 x, 위쪽 y, 앞쪽 z" 벡터로 적는다(좌우 공통) */
const REST: Pose = {
  by: 0,
  sq: 0,
  lean: 0,
  twist: 0,
  fz: 0,
  hp: 0,
  hy: 0,
  hr: 0,
  lx: 0.52,
  ly: -0.85,
  lz: 0.06,
  ls: 0,
  rx: 0.52,
  ry: -0.85,
  rz: 0.06,
  rs: 0,
};
const POSE_KEYS = Object.keys(REST) as PoseKey[];

const DURATION: Record<CoachAction, number> = {
  idle: 0,
  greet: 1.9,
  cheer: 1.9,
  warn: 1.6,
  praise: 1.7,
  demoJab: 2.2,
  demoGuard: 1.9,
  finish: 2.2,
};

function setArm(o: Pose, side: 'l' | 'r', x: number, y: number, z: number, stretch = 0): void {
  o[`${side}x`] = x;
  o[`${side}y`] = y;
  o[`${side}z`] = z;
  o[`${side}s`] = stretch;
}

function targetPose(a: CoachAction, t: number, e: number, o: Pose): void {
  Object.assign(o, REST);
  // 늘 깔리는 숨쉬기와 작은 흔들림
  o.sq = 0.012 * Math.sin(e * 5);
  o.hr = 0.03 * Math.sin(e * 1.3);
  o.lx += 0.03 * Math.sin(e * 2.1);
  o.rx += 0.03 * Math.sin(e * 2.1 + 1.2);

  switch (a) {
    case 'greet':
      setArm(o, 'r', 0.72 + 0.22 * Math.sin(t * 13), 0.55, 0.38, 0.1);
      o.hr = 0.1;
      o.hy = -0.1;
      break;
    case 'cheer': {
      const hop = Math.abs(Math.sin(t * Math.PI * 2.1));
      const pump = 0.12 * Math.sin(t * 13);
      o.by = 0.075 * hop;
      o.sq = 0.07 * (hop - 0.35);
      setArm(o, 'l', 0.85, 0.42 + pump, 0.3, 0.18);
      setArm(o, 'r', 0.85, 0.42 - pump, 0.3, 0.18);
      o.hp = -0.1;
      break;
    }
    case 'warn':
      setArm(o, 'l', 0.08, 0.1, 1, 0.2);
      o.lean = 0.14;
      o.fz = 0.03;
      o.twist = t < 0.7 ? 0.08 * Math.sin(t * 24) : 0;
      o.hp = 0.03;
      break;
    case 'praise': {
      const clap = Math.abs(Math.sin(t * 12));
      setArm(o, 'l', 0.04 + 0.3 * clap, -0.12, 0.95, 0.08);
      setArm(o, 'r', 0.04 + 0.3 * clap, -0.12, 0.95, 0.08);
      o.hp = 0.07 * Math.sin(t * 6);
      break;
    }
    case 'demoJab': {
      const ph = (t % 1.1) / 1.1;
      const hit = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0;
      setArm(o, 'l', lerp(0.12, 0, hit), lerp(0.36, 0.05, hit), 0.95, 0.6 * hit);
      setArm(o, 'r', 0.12, 0.36, 0.93, 0);
      o.twist = -0.5 * hit;
      o.lean = 0.08 + 0.08 * hit;
      o.fz = 0.05 * hit;
      o.sq = -0.03;
      o.hp = 0.06;
      break;
    }
    case 'demoGuard':
      setArm(o, 'l', -0.18, 0.42, 0.9, 0.1);
      setArm(o, 'r', -0.18, 0.42, 0.9, 0.1);
      o.lean = 0.1;
      o.sq = -0.05;
      o.hp = 0.1;
      break;
    case 'finish':
      setArm(o, 'r', -0.2 + 0.1 * Math.sin(t * 5), 0.62, 0.76, 0.2);
      o.hr = -0.07;
      o.hp = 0.04;
      break;
    case 'idle':
      break;
  }
}

// ───────────────────────── 조립 ─────────────────────────

export function createGptChibi(opts: { height?: number } = {}): CoachActor {
  const root = new THREE.Group();
  root.name = 'coach-gpt-chibi';
  root.scale.setScalar(opts.height ?? 1.1);

  const body = new THREE.Group();
  root.add(body);

  // 다리와 부츠
  for (const sx of [-1, 1]) {
    const leg = revolve(
      [
        [0.001, 0.2],
        [0.05, 0.198],
        [0.052, 0.15],
        [0.05, 0.09],
        [0.001, 0.088],
      ],
      16,
    );
    leg.translate(sx * 0.064, 0, 0);
    part(body, leg, toonMat(TIGHTS));

    const bx = sx * 0.08;
    const sole = new THREE.SphereGeometry(1, 20, 12);
    sole.scale(0.071, 0.025, 0.093);
    sole.translate(bx, 0.025, 0.02);
    part(body, sole, toonMat(C.dark));
    const boot = new THREE.SphereGeometry(1, 22, 16);
    boot.scale(0.067, 0.058, 0.088);
    boot.translate(bx, 0.068, 0.02);
    part(body, boot, toonMat(C.white));
    const band = revolve(
      [
        [0.001, 0.128],
        [0.05, 0.127],
        [0.059, 0.118],
        [0.059, 0.098],
        [0.001, 0.092],
      ],
      16,
    );
    band.translate(sx * 0.07, 0, 0.004);
    part(body, band, toonMat(C.dark));
    const accent = new THREE.SphereGeometry(1, 14, 10);
    accent.scale(0.036, 0.02, 0.03);
    accent.translate(bx, 0.094, 0.082);
    part(body, accent, toonMat(TRIM), 0.004);
  }

  // 몸통(허리가 회전 중심)
  const HIP = 0.17;
  const torsoG = new THREE.Group();
  torsoG.position.set(0, HIP, 0);
  body.add(torsoG);

  const torso = revolve(
    smoothProfile(
      [
        [0.001, 0.414],
        [0.03, 0.41],
        [0.078, 0.385],
        [0.097, 0.34],
        [0.096, 0.28],
        [0.104, 0.22],
        [0.106, 0.18],
        [0.085, 0.146],
        [0.001, 0.136],
      ],
      26,
    ),
    24,
    1,
    0.85,
  );
  torso.translate(0, -HIP, 0);
  part(torsoG, torso, toonMat(C.dark));

  const jk = jacket();
  jk.geo.translate(0, -HIP, 0);
  part(torsoG, jk.geo, toonMat(0xffffff, { vertexColors: true }));

  // 앞섶의 파란 지퍼 선
  const tmp = new THREE.Vector3();
  for (const side of [0, 1] as const) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      jk.edge(side, lerp(0.02, 0.9, k / 12), tmp);
      pts.push(new THREE.Vector3(tmp.x * 1.01, tmp.y - HIP, tmp.z * 1.01));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0068, 6, false);
    part(torsoG, tube, toonMat(TRIM), 0);
  }

  const hood = new THREE.SphereGeometry(1, 20, 14);
  hood.scale(0.125, 0.06, 0.076);
  hood.translate(0, 0.385 - HIP, -0.118);
  part(torsoG, hood, toonMat(C.white));

  // 팔(어깨가 회전 중심, 아래로 뻗은 모양으로 만든다)
  const armL = armGroup();
  armL.position.set(0.125, 0.355 - HIP, 0);
  const armR = armGroup();
  armR.position.set(-0.125, 0.355 - HIP, 0);
  torsoG.add(armL, armR);

  // 머리(목이 회전 중심)
  const NECK = 0.4;
  const headG = new THREE.Group();
  headG.position.set(0, NECK - HIP, 0);
  torsoG.add(headG);

  const canvas = document.createElement('canvas');
  canvas.width = FACE_SIZE;
  canvas.height = FACE_SIZE;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const faceTex = new THREE.CanvasTexture(canvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;

  const skull = skullGeometry();
  skull.translate(0, -NECK, 0);
  part(headG, skull, toonMat(0xffffff, { map: faceTex, ramp: skinRamp() }));

  const under = hairUnderGeometry();
  under.translate(0, -NECK, 0);
  part(headG, under, toonMat(0xffffff, { vertexColors: true }));

  const hair = hairOuterGeometry();
  hair.translate(0, -NECK, 0);
  part(headG, hair, toonMat(0xffffff, { vertexColors: true }), 0.007);

  const pin = hairpin();
  pin.position.y -= NECK;
  headG.add(pin);

  // ── 상태 ──
  let expression: CoachExpression = 'deadpan';
  let action: CoachAction = 'idle';
  let actionTime = 0;
  let talking = false;
  let talkPhase = -1;
  let blinking = false;
  let nextBlink = 1.5;
  let faceDirty = true;

  const pose: Pose = { ...REST };
  const goal: Pose = { ...REST };
  const DOWN = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();

  const redrawFace = () => {
    const talk = talking ? (talkPhase % 2 === 0 ? 'open' : 'closed') : null;
    drawFace(ctx, FACES[expression], { blink: blinking, talk });
    faceTex.needsUpdate = true;
    faceDirty = false;
  };
  redrawFace();

  return {
    root,
    setExpression(e) {
      if (e === expression) return;
      expression = e;
      faceDirty = true;
    },
    play(a) {
      action = a;
      actionTime = 0;
    },
    setTalking(on) {
      if (on === talking) return;
      talking = on;
      talkPhase = -1;
      faceDirty = true;
    },
    update(dt, elapsed) {
      // 동작
      if (action !== 'idle') {
        actionTime += dt;
        if (actionTime > DURATION[action]) action = 'idle';
      }
      targetPose(action, actionTime, elapsed, goal);
      if (talking) goal.hp += 0.03 * Math.sin(elapsed * 18);
      const k = 1 - Math.exp(-dt * 16);
      for (const key of POSE_KEYS) pose[key] += (goal[key] - pose[key]) * k;

      body.position.set(0, pose.by, pose.fz);
      body.scale.set(1 - pose.sq * 0.5, 1 + pose.sq, 1 - pose.sq * 0.5);
      torsoG.rotation.set(pose.lean, pose.twist, 0);
      // 몸이 기울고 돌아도 얼굴은 플레이어 쪽을 지키도록 일부 되돌린다
      headG.rotation.set(pose.hp - pose.lean * 0.6, pose.hy - pose.twist * 0.7, pose.hr);
      armL.quaternion.setFromUnitVectors(DOWN, dir.set(pose.lx, pose.ly, pose.lz).normalize());
      armL.scale.set(1, 1 + pose.ls, 1);
      armR.quaternion.setFromUnitVectors(DOWN, dir.set(-pose.rx, pose.ry, pose.rz).normalize());
      armR.scale.set(1, 1 + pose.rs, 1);

      // 눈 깜빡임
      if (!blinking && elapsed > nextBlink) {
        blinking = true;
        nextBlink = elapsed + 0.11;
        faceDirty = true;
      } else if (blinking && elapsed > nextBlink) {
        blinking = false;
        nextBlink = elapsed + 2.2 + Math.random() * 3;
        faceDirty = true;
      }
      // 말하는 입
      if (talking) {
        const ph = Math.floor(elapsed * 9);
        if (ph !== talkPhase) {
          talkPhase = ph;
          faceDirty = true;
        }
      }
      if (faceDirty) redrawFace();
    },
    dispose() {
      const seen = new Set<THREE.BufferGeometry>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (!seen.has(m.geometry)) {
          seen.add(m.geometry);
          m.geometry.dispose();
        }
        if (o.name !== 'outline') (m.material as THREE.Material).dispose();
      });
      faceTex.dispose();
      root.removeFromParent();
    },
  };
}
