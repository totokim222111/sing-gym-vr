import * as T from 'three';
import { C, Surface, place } from './graphics';
import type { MenuHand, MenuInput } from './types';
import type { Area, Board } from './boards';
import { boardGlass } from '../ui/menuGlass';
import { glassRayDistance } from '../ui/glass';

const UP = new T.Vector3(0, 1, 0);
const MAX_RAY = 3.35;
const within = (area: {x: number; y: number; w: number; h: number}, x: number, y: number) =>
  x >= area.x && y >= area.y && x <= area.x + area.w && y <= area.y + area.h;

export class MenuRay {
  readonly origin = new T.Vector3();
  readonly direction = new T.Vector3();
  showBeam = false;
  private boardOrigin = new T.Vector3();
  private boardDir = new T.Vector3();
  private boardX = 0;
  private boardY = 0;
  private readonly inverse = new T.Matrix4();
  readonly hit = { board: undefined as Board | undefined, area: undefined as Area | undefined, distance: MAX_RAY };
  readonly prevOrigin = new T.Vector3();
  readonly prevDirection = new T.Vector3();
  trigger = false;
  pointerHeld = false;
  back = false;
  stick = 0;
  stickX = 0;
  repeatAt = 0;
  present = false;
  hovered?: string;

  constructor(public readonly hand: MenuHand, private root: T.Group) {}

  read(input: MenuInput, boards: readonly Board[]) {
    this.inverse.copy(this.root.matrixWorld).invert();
    this.origin.copy(input.rayOrigin).applyMatrix4(this.inverse);
    this.direction.copy(input.rayDir).transformDirection(this.inverse);
    const hit = this.hit;
    hit.board = undefined;
    hit.area = undefined;
    hit.distance = MAX_RAY;
    for (const board of boards) {
      if(!board.root.visible||!board.surface.mesh.visible)continue;
      const distance = this.project(board);
      if (distance < 0 || distance > hit.distance) continue;
      const x = this.boardX, y = this.boardY;
      if (!within(board.silhouette, x, y)) continue;
      hit.board = board;
      hit.area = board.areas.find(area => within(area, x, y));
      hit.distance = distance;
    }
    this.showBeam = input.showBeam !== false;
    return hit.area?.id;
  }

  /** Project onto the board even after a captured drag leaves its bounds. */
  yOn(board: Board) {
    const distance = this.project(board);
    return distance >= 0 && Number.isFinite(distance) ? this.boardY : undefined;
  }

  private project(board: Board) {
    const { root, surface } = board;
    const yaw = -root.rotation.y;
    const scale=root.scale.x;
    this.boardOrigin.copy(this.origin).sub(root.position).applyAxisAngle(UP, yaw).divideScalar(scale);
    this.boardOrigin.z -= surface.mesh.position.z;
    this.boardDir.copy(this.direction).applyAxisAngle(UP, yaw);
    const glass = boardGlass(root);
    const distance = glassRayDistance(this.boardOrigin, this.boardDir, glass?.radius ?? 0);
    if (!Number.isFinite(distance)) return distance;
    const x = this.boardOrigin.x + distance * this.boardDir.x;
    const y = this.boardOrigin.y + distance * this.boardDir.y;
    this.boardX = (x - surface.mesh.position.x) * 500 + surface.w / 2;
    this.boardY = surface.h / 2 - (y - (glass?.bob ?? 0) - surface.mesh.position.y) * 500;
    return distance*scale;
  }

  hide() {
    this.present = false;
    this.hovered = undefined;
    this.trigger = this.pointerHeld = this.back = false;
    this.stick = this.stickX = 0;
    this.showBeam = false;
  }
}

const SEGMENTS = 20;
const RING = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
  const angle = i * Math.PI * 2 / SEGMENTS;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

export class RayVisuals {
  private geometry = new T.BufferGeometry();
  private positions = new T.BufferAttribute(new Float32Array(2 * (12 + SEGMENTS * 6) * 3), 3).setUsage(T.DynamicDrawUsage);
  private colors = new T.BufferAttribute(new Float32Array(2 * (12 + SEGMENTS * 6) * 4), 4).setUsage(T.DynamicDrawUsage);
  private color = new T.Color(C.edge);
  private count = 0;
  private mesh = new T.Mesh(this.geometry, new T.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false, toneMapped: false, fog: false,
    side: T.DoubleSide, forceSinglePass: true,
  }));
  private a = new T.Vector3();
  private b = new T.Vector3();
  private side = new T.Vector3();
  private point = new T.Vector3();

  constructor(root: T.Group) {
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('color', this.colors);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'menu:rays';
    this.mesh.renderOrder = 40;
    root.add(this.mesh);
  }

  update(pointers: readonly MenuRay[], primary?: MenuHand) {
    this.count = 0;
    for (const ray of pointers) {
      if (!ray.present) continue;
      const { distance, board, area } = ray.hit;
      const opacity = ray.hand === primary ? .95 : .52;
      if (ray.showBeam && distance > .015) {
        this.a.copy(ray.origin).addScaledVector(ray.direction, .009);
        this.b.copy(ray.origin).addScaledVector(ray.direction, distance);
        this.side.crossVectors(ray.direction, UP);
        if (this.side.lengthSq() < .01) this.side.set(1, 0, 0);
        this.side.normalize();
        this.beamFace(opacity * .79);
        this.side.cross(ray.direction).normalize();
        this.beamFace(opacity * .79);
      }
      if (board || ray.showBeam) {
        this.a.copy(ray.origin).addScaledVector(ray.direction, distance - .009);
        const yaw = board?.root.rotation.y ?? Math.atan2(-ray.direction.x, -ray.direction.z);
        const cos = Math.cos(yaw), sin = Math.sin(yaw);
        const outer = area ? .0052 : .0038;
        for (let i = 0; i < SEGMENTS; i++) {
          this.ringPoint(i, 0, cos, sin, opacity);
          this.ringPoint(i, outer, cos, sin, opacity);
          this.ringPoint(i + 1, outer, cos, sin, opacity);
        }
      }
    }
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, this.count);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
  }

  hide() { this.mesh.visible = false; }

  private beamFace(opacity: number) {
    this.vertex(this.point.copy(this.a).addScaledVector(this.side, -.00115), opacity);
    this.vertex(this.point.copy(this.a).addScaledVector(this.side, .00115), opacity);
    this.vertex(this.point.copy(this.b).addScaledVector(this.side, .00075), opacity * .6);
    this.vertex(this.point.copy(this.a).addScaledVector(this.side, -.00115), opacity);
    this.vertex(this.point.copy(this.b).addScaledVector(this.side, .00075), opacity * .6);
    this.vertex(this.point.copy(this.b).addScaledVector(this.side, -.00075), opacity * .6);
  }

  private ringPoint(index: number, radius: number, cos: number, sin: number, opacity: number) {
    const { x, y } = RING[index];
    this.vertex(this.point.set(this.a.x + x * radius * cos, this.a.y + y * radius, this.a.z - x * radius * sin), opacity);
  }

  private vertex(point: T.Vector3, opacity: number) {
    const i = this.count++;
    this.positions.setXYZ(i, point.x, point.y, point.z);
    this.colors.setXYZW(i, this.color.r, this.color.g, this.color.b, opacity);
  }

  dispose() { this.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Units of the frame that never stretch, how far it stands outside its area, and its bend on a curved board. */
const CORNER = 12, OUTSIDE = 3, BENDS = 6;

/** The frame around what the pointer is on. Its line stays equally thin on a small arrow and on a wide card. */
export class HoverMark {
  private surface = new Surface(64, 64, 'hover', 25);
  private fitted = '';
  constructor() {
    this.surface.paint(c => {
      c.beginPath();
      c.roundRect(3, 3, 58, 58, 4);
      c.fillStyle = '#e3fcff1a';
      c.fill();
      c.strokeStyle = '#ddfcff';
      c.lineWidth = 3.6;
      c.stroke();
    });
    const mesh = this.surface.mesh;
    mesh.geometry.dispose();
    mesh.geometry = new T.PlaneGeometry(1, 1, BENDS + 2, 3);
    this.show();
  }

  private fit(w: number, h: number) {
    if (this.fitted === w + '/' + h) return;
    this.fitted = w + '/' + h;
    const { position, uv } = this.surface.mesh.geometry.attributes, side = Math.min(CORNER, w / 2, h / 2);
    const across = [0, ...Array.from({ length: BENDS + 1 }, (_, i) => i / BENDS), 1], down = [0, 0, 1, 1];
    down.forEach((v, y) => across.forEach((u, x) => {
      const i = y * across.length + x, last = across.length - 1;
      // Outer columns and rows carry the corners; everything between them stretches.
      position.setXY(i,
        ((x === 0 ? 0 : x === last ? w : side + u * (w - 2 * side)) - w / 2) / 500,
        (h / 2 - (y === 0 ? 0 : y === 3 ? h : side + v * (h - 2 * side))) / 500);
      uv.setXY(i, x === 0 ? 0 : x === last ? 1 : (CORNER + u * (64 - 2 * CORNER)) / 64,
        1 - (y === 0 ? 0 : y === 3 ? 1 : (CORNER + v * (64 - 2 * CORNER)) / 64));
    }));
    position.needsUpdate = uv.needsUpdate = true;
    this.surface.mesh.geometry.computeBoundingSphere();
  }

  show(board?: Board, area?: Area, press = false) {
    const mesh = this.surface.mesh;
    mesh.visible = !!board && !!area;
    if (!board || !area) {
      mesh.removeFromParent();
      return;
    }
    if (mesh.parent !== board.root) board.root.add(mesh);
    this.fit(area.w + 2 * OUTSIDE, area.h + 2 * OUTSIDE);
    mesh.scale.setScalar(press ? .97 : 1);
    mesh.material.opacity = press ? 1 : .9;
    place(this.surface, board.surface, area.x + area.w / 2, area.y + area.h / 2, press ? .008 : .02);
  }

  get texture() { return this.surface.texture; }

  dispose() { this.surface.dispose(); }
}
