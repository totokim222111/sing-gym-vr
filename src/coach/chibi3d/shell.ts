import * as THREE from 'three';

/**
 * 두께가 있는 껍질 지오메트리.
 * 머리카락, 재킷, 치마처럼 "속이 빈 옷감" 모양을 만든다. 겉면과 안면을 테두리에서 이어
 * 닫힌 입체로 만들기 때문에 뒤집은 껍질 외곽선이 단(끝자락)에서도 끊기지 않는다.
 *
 * 방향 규칙: 열(i)은 정면(+Z)에서 +X 쪽으로 도는 각도 순서, 행(v)은 위(0)에서 아래(1).
 */
export interface ShellSpec {
  /** v 방향 칸 수 */
  nv: number;
  /** 열이 한 바퀴 돌아 처음으로 이어지는가 */
  closedU: boolean;
  /** v=0 줄이 한 점으로 모이는 경우(머리 꼭대기). 그 줄에는 테두리 면을 만들지 않는다. */
  poleTop?: boolean;
  outer(i: number, v: number, out: THREE.Vector3): void;
  inner(i: number, v: number, outer: THREE.Vector3, out: THREE.Vector3): void;
  color?(i: number, v: number, inner: boolean, out: THREE.Color): void;
}

export function buildShell(spec: ShellSpec, nu: number): THREE.BufferGeometry {
  const { nv, closedU } = spec;
  const rows = nv + 1;
  const n = nu * rows;
  const pos = new Float32Array(n * 2 * 3);
  const col = spec.color ? new Float32Array(n * 2 * 3) : null;
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const c = new THREE.Color();
  const O = (i: number, j: number) => i * rows + j;
  const I = (i: number, j: number) => n + i * rows + j;

  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < rows; j++) {
      const v = j / nv;
      spec.outer(i, v, p);
      spec.inner(i, v, p, q);
      pos.set([p.x, p.y, p.z], O(i, j) * 3);
      pos.set([q.x, q.y, q.z], I(i, j) * 3);
      if (col && spec.color) {
        spec.color(i, v, false, c);
        col.set([c.r, c.g, c.b], O(i, j) * 3);
        spec.color(i, v, true, c);
        col.set([c.r, c.g, c.b], I(i, j) * 3);
      }
    }
  }

  const idx: number[] = [];
  // a→b→c→d 가 바깥에서 볼 때 반시계 방향
  const quad = (a: number, b: number, c2: number, d: number) => {
    idx.push(a, b, c2, a, c2, d);
  };
  const cols = closedU ? nu : nu - 1;
  for (let i = 0; i < cols; i++) {
    const k = (i + 1) % nu;
    for (let j = 0; j < nv; j++) {
      quad(O(i, j), O(i, j + 1), O(k, j + 1), O(k, j));
      quad(I(i, j), I(k, j), I(k, j + 1), I(i, j + 1));
    }
    quad(O(k, nv), O(i, nv), I(i, nv), I(k, nv)); // 아랫단
    if (!spec.poleTop) quad(O(i, 0), O(k, 0), I(k, 0), I(i, 0)); // 윗단
  }
  if (!closedU) {
    const e = nu - 1;
    for (let j = 0; j < nv; j++) {
      quad(O(0, j + 1), O(0, j), I(0, j), I(0, j + 1)); // 시작 쪽 옆단
      quad(O(e, j), O(e, j + 1), I(e, j + 1), I(e, j)); // 끝 쪽 옆단
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();

  if (spec.poleTop) {
    // 꼭대기에 모인 점들의 법선을 하나로 맞춰 정수리의 명암 얼룩을 없앤다
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    const avg = new THREE.Vector3();
    const t = new THREE.Vector3();
    for (let i = 0; i < nu; i++) avg.add(t.fromBufferAttribute(nor, O(i, 0)));
    avg.normalize();
    for (let i = 0; i < nu; i++) {
      nor.setXYZ(O(i, 0), avg.x, avg.y, avg.z);
      nor.setXYZ(I(i, 0), -avg.x, -avg.y, -avg.z);
    }
    nor.needsUpdate = true;
  }
  return g;
}

/**
 * 회전체. profile은 [반지름, y]를 위에서 아래 순서로 준다.
 * 양 끝 반지름을 0에 가깝게 주면 닫힌 입체가 된다.
 */
export function revolve(profile: Array<[number, number]>, seg = 24, sx = 1, sz = 1): THREE.BufferGeometry {
  const rows = profile.length;
  const pos: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    for (let j = 0; j < rows; j++) {
      const r = Math.max(profile[j][0], 0.0004);
      pos.push(Math.sin(a) * r * sx, profile[j][1], Math.cos(a) * r * sz);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < seg; i++) {
    const k = (i + 1) % seg;
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      const b = i * rows + j + 1;
      const c = k * rows + j + 1;
      const d = k * rows + j;
      idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 꺾인 윤곽 점들을 부드러운 곡선으로 다시 뽑는다([반지름, y], 위에서 아래) */
export function smoothProfile(keys: Array<[number, number]>, n = 24): Array<[number, number]> {
  const curve = new THREE.SplineCurve(keys.map(([r, y]) => new THREE.Vector2(r, y)));
  return curve.getPoints(n).map((p) => [Math.max(p.x, 0.0004), p.y] as [number, number]);
}

/** 키 값 사이를 부드럽게 잇는 1차원 곡선 */
export function spline1(keys: Array<[number, number]>): (t: number) => number {
  return (t: number) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const [x1, y1] = keys[i];
    const [x2, y2] = keys[i + 1];
    const y0 = keys[Math.max(i - 1, 0)][1];
    const y3 = keys[Math.min(i + 2, keys.length - 1)][1];
    const u = THREE.MathUtils.clamp((t - x1) / (x2 - x1), 0, 1);
    return (
      0.5 *
      (2 * y1 + (-y0 + y2) * u + (2 * y0 - 5 * y1 + 4 * y2 - y3) * u * u + (-y0 + 3 * y1 - 3 * y2 + y3) * u * u * u)
    );
  };
}
