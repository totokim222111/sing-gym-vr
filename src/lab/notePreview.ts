import * as T from 'three';
import { Backdrop } from '../flow/backdrop';
import { stageRing } from '../flow/tuning';
import { bodyEnd, bodyFlightY, dodgeSide, dodgeSign, DUCK_BAR_HALF_WIDTH, guardBeatTime, GUARD_STRIKE_Z, squatSpanCount, WEAVE_SLOPE } from '../game/bodyJudge';
import { prepareLayout, type PreparedLayout } from '../game/engine';
import { coreFaceDepth, DIRECTIONS, openingAxis, windowEnd } from '../game/judge';
import { DEFAULT_ORB_SCALE, orbRadius, SHELL_RADIUS } from '../game/punchLayout';
import { flightZ,readFlightLead } from '../game/trajectory';
import { slashRadius } from '../game/swordLayout';
import type { BodyNote, Chart, Hand, Note, Profile, SwordChart } from '../game/types';
import { Bodies } from '../objects/orbs/bodies';
import { createDeck } from '../objects/orbs/deck';
import { Gloves } from '../objects/orbs/gloves';
import { Targets } from '../objects/orbs/targets';
import { releaseMeshes } from '../render/dispose';
import { preloadModels } from '../render/models';
import { applyMood, daylight, setSceneLook } from '../render/sceneLook';
import type { RangeDocument } from './chartMakerRange';
import { PreviewGuides } from './notePreviewGuides';
import { firstAt, PreviewMotion, previewEye, punchStrokes } from './notePreviewMotion';
import { PreviewSwords, slashName, visibleNotes } from './notePreviewSword';

type Edits = RangeDocument['edits'];
/** A boxing chart, or a dual sword chart drawn with the game's sword art. */
export type PreviewChart = Chart | SwordChart;
const boxingLabel = '눈높이 1.6미터에서 본 펀치와 몸 동작 미리보기';
const swordLabel = '눈높이 1.6미터에서 본 베기 표적과 몸 동작 미리보기';
const reach = .44 * 1.7;
const profile: Profile = { height: 170, weight: 0, offsetMs: 0, maxSpeed: 0, reach };
const impactLife = .48;
const labelLimit = 14;
const labelHeight = 20;

type LabelAnchor = { name: string; x: number; y: number; halfWidth: number; halfHeight: number };

function leadHandAt(time: number, level: Chart['difficulty']['id'], edits: Edits): Hand {
  for (let i = edits.length - 1; i >= 0; i--) {
    const { range, levels, options } = edits[i];
    if (levels.includes(level) && range.start <= time && time < range.end) return options.southpaw ? 'R' : 'L';
  }
  return 'L';
}

function nameFor(note: Note, leadHand: Hand) {
  switch (note.k) {
    case 'squat': return '스쿼트';
    case 'guard': return '가드';
    case 'weave':
    case 'step': return (note.k === 'weave' ? '위빙 ' : '스텝 ') + (dodgeSide(note) === 'L' ? '←' : '→');
    case 'punch':
      if (note.dir === 'L' || note.dir === 'R') return '훅';
      if (note.dir.startsWith('U')) return '어퍼컷';
      if (note.dir.startsWith('D')) return '내려치기';
      return note.hand === leadHand ? '잽' : '스트레이트';
  }
}

function fadeGloves(gloves: Gloves) {
  for (const hand of gloves.roots) hand.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const material = node.material as T.Material;
    material.transparent = true;
    material.blending = T.CustomBlending;
    material.blendSrc = T.ConstantAlphaFactor;
    material.blendDst = T.OneMinusConstantAlphaFactor;
    material.blendAlpha = .73;
  });
}

class NoteLabels {
  readonly element = document.createElement('div');
  private readonly position = new T.Vector3();
  private readonly anchors: LabelAnchor[] = [];
  private readonly slots = Array.from({ length: labelLimit }, () => {
    const element = document.createElement('span');
    element.className = 'vr-note-label';
    element.hidden = true;
    this.element.append(element);
    return { element, x: 0, y: 0, width: 0 };
  });
  private count = 0;
  width = 0;
  height = 0;

  constructor() {
    this.element.className = 'vr-label-layer';
  }
  begin(visible: boolean) {
    this.element.hidden = !visible;
    this.count = 0;
    this.anchors.length = 0;
  }
  put(name: string, x: number, y: number, z: number, camera: T.PerspectiveCamera, radius = 0) {
    const point = this.position.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -point.z;
    if (depth <= camera.near + radius || depth > camera.far) return;
    const halfWidth = this.width * .5 * camera.projectionMatrix.elements[0];
    const halfHeight = this.height * .5 * camera.projectionMatrix.elements[5];
    // Bound the shell at its nearest depth so tilted and off-center pads still clear the label.
    this.anchors.push({
      name,
      x: this.width * .5 + halfWidth * point.x / depth,
      y: this.height * .5 - halfHeight * point.y / depth,
      halfWidth: halfWidth * radius * (1 + Math.abs(point.x / depth)) / (depth - radius),
      halfHeight: halfHeight * radius * (1 + Math.abs(point.y / depth)) / (depth - radius),
    });
  }
  private place(anchor: LabelAnchor) {
    if (!anchor.name || this.count >= labelLimit) return;
    const width = anchor.name.length * 12 + 10;
    const x = Math.round(anchor.x - width * .5);
    const y = Math.ceil(anchor.y + anchor.halfHeight + 5);
    if (x < 2 || x + width > this.width - 2 || y < 4 || y + labelHeight > this.height - 2) return;
    if (this.anchors.some((target) => target.halfWidth > 0 && x < target.x + target.halfWidth &&
      x + width > target.x - target.halfWidth && y < target.y + target.halfHeight && y + labelHeight > target.y - target.halfHeight)) return;
    for (let i = 0; i < this.count; i++) {
      const slot = this.slots[i];
      if (Math.abs(y - slot.y) < labelHeight + 2 && x < slot.x + slot.width + 4 && x + width + 4 > slot.x) return;
    }
    const slot = this.slots[this.count++];
    slot.x = x;
    slot.y = y;
    slot.width = width;
    slot.element.textContent = anchor.name;
    slot.element.style.width = width + 'px';
    slot.element.style.transform = `translate(${x}px, ${y}px)`;
    slot.element.hidden = false;
  }
  end() {
    for (const anchor of this.anchors) this.place(anchor);
    for (let i = this.count; i < this.slots.length; i++) this.slots[i].element.hidden = true;
  }
}

export class NotePreview {
  private readonly renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(72, 16 / 9, .03, 105);
  private readonly stage = new T.Group();
  private readonly backdrop = new Backdrop();
  private readonly look = setSceneLook(this.scene, daylight, 'mid', () => 0);
  private readonly targets = new Targets(this.stage);
  private readonly bodies = new Bodies(this.stage);
  private readonly gloves = new Gloves(this.stage);
  private readonly deck = createDeck(this.stage);
  private readonly guides = new PreviewGuides(this.scene);
  private readonly motion = new PreviewMotion();
  private readonly labels = new NoteLabels();
  private readonly impactAxis = new T.Vector3();
  private readonly observer: ResizeObserver;
  private chart?: PreviewChart;
  private swords?: PreviewSwords;
  private edits?: Edits;
  private strokes?: ReturnType<typeof punchStrokes>;
  private layout?: PreparedLayout;
  private names: string[] = [];
  private leadHands: Hand[] = [];
  private bodyTail = 0;
  private manualSpeed?: number;
  private lead = 0;
  private demo = false;
  private showLabels = false;
  private showGrid = false;
  private time = NaN;
  private disposed = false;
  private dirty = true;

  constructor(private readonly screen: HTMLElement, redraw: () => void) {
    this.scene.add(this.stage, this.backdrop.mesh);
    this.scene.background = new T.Color('#080c17');
    applyMood(this.look.look, 'lake', true);
    const { lighting } = this.look.look;
    lighting.lookKeyDirection.value.set(-.30, .66, .68).normalize();
    lighting.lookKey.value.set('#d4e6ff');
    lighting.lookSky.value.set('#8aa9cf');
    lighting.lookGround.value.set('#526685');
    lighting.nightHorizon.value.set('#65b6db');
    const backdrop = this.backdrop.uniforms;
    backdrop.opacity.value = backdrop.line.value = backdrop.fill.value = 1;
    backdrop.origin.value.set(0, previewEye - .65, 0);
    backdrop.rimOrigin.value.set(0, .014, stageRing.z);
    backdrop.sky.value.set('#78a2d7');
    backdrop.rim.value.set('#65d9d0');
    this.targets.setScale(DEFAULT_ORB_SCALE);
    this.targets.setLabels(false);
    this.stage.add(...this.gloves.roots);
    fadeGloves(this.gloves);
    const canvas = this.renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', boxingLabel);
    screen.append(canvas, this.labels.element);
    this.observer = new ResizeObserver(() => {
      if (this.resize()) redraw();
    });
    this.observer.observe(screen);
    this.resize();
    void preloadModels(false).then(() => {
      if (this.disposed) return;
      this.gloves.setArt('new');
      fadeGloves(this.gloves);
      this.dirty = true;
      redraw();
    });
  }

  private resize() {
    const width = this.screen.clientWidth, height = this.screen.clientHeight;
    if (!width || !height || (this.labels.width === width && this.labels.height === height)) return false;
    this.labels.width = width;
    this.labels.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(1, devicePixelRatio, 1280 / width));
    this.renderer.setSize(width, height, false);
    this.dirty = true;
    return true;
  }

  draw(chart: PreviewChart, time: number, speed: number | undefined, lead: number, demo: boolean, labels: boolean, grid: boolean, edits: Edits) {
    if (!this.labels.width) this.resize();
    if (!this.labels.width) return;
    const changed = chart !== this.chart || edits !== this.edits;
    const rebuilt = chart !== this.chart || speed !== this.manualSpeed || lead !== this.lead;
    const reset = rebuilt || this.demo !== demo || time < this.time || time - this.time > .22 || !Number.isFinite(this.time);
    if (!reset && !changed && time === this.time && !this.dirty && labels === this.showLabels && grid === this.showGrid) return;
    if (changed) {
      if (chart.mode === 'sword') {
        this.leadHands = [];
        this.names = chart.notes.map((note) => note.k === 'slash' ? slashName(note) : nameFor(note, 'L'));
      } else {
        this.leadHands = chart.notes.map((note) => leadHandAt(note.t, chart.difficulty.id, edits));
        this.names = chart.notes.map((note, index) => nameFor(note, this.leadHands[index]));
      }
      this.renderer.domElement.setAttribute('aria-label', chart.mode === 'sword' ? swordLabel : boxingLabel);
      this.bodyTail = 0;
      for (const note of chart.notes) {
        if (note.k !== 'punch' && note.k !== 'slash') this.bodyTail = Math.max(this.bodyTail, bodyEnd(note) - note.t);
      }
      this.edits = edits;
    }
    if (rebuilt) {
      this.layout = prepareLayout(chart, { ...profile, flightLead: lead, orbSpeedMode: speed === undefined ? 'auto' : 'manual',
        orbSpeed: speed }, previewEye);
      this.chart = chart;
      this.manualSpeed = speed;
      this.lead = lead;
    }
    if ((rebuilt || changed) && chart.mode !== 'sword') this.strokes = punchStrokes(chart, this.layout!.points, this.leadHands);
    if (reset) {
      this.targets.reset(chart.notes.length);
      this.bodies.reset(chart.notes.length);
      this.gloves.reset();
      this.swords?.reset();
    }
    if (chart.mode === 'sword') this.paintSword(chart, time, reset ? time - impactLife : this.time, demo, labels, grid);
    else this.paint(chart, time, reset ? time - impactLife : this.time, demo, labels, grid);
    this.time = time;
    this.demo = demo;
    this.showLabels = labels;
    this.showGrid = grid;
    this.dirty = false;
  }

  private paint(chart: Chart, time: number, previous: number, demo: boolean, labels: boolean, grid: boolean) {
    if (this.swords) this.swords.visible = false;
    const { points, speed, depth } = this.layout!;
    const lead = readFlightLead(this.lead);
    const { motion, camera, targets, bodies, gloves } = this;
    const { notes } = chart;
    const level = chart.difficulty.id;
    const beat = T.MathUtils.euclideanModulo((time - chart.offset) * chart.bpm / 60, 1);
    const start = firstAt(notes, time - this.bodyTail - impactLife);
    motion.begin();
    if (demo) {
      for (let i = start; i < notes.length && notes[i].t <= time + .41; i++) {
        const note = notes[i];
        if (note.k !== 'punch') motion.dodge(note, time, level);
      }
    }
    camera.position.copy(motion.head);
    camera.rotation.set(-.12, 0, motion.roll);
    camera.updateMatrixWorld();
    const { x, y, z } = motion.head;
    this.backdrop.update(motion.head, true);
    this.deck.update(time, beat);
    targets.begin(time, beat, x, y, z, 0, previewEye, 0);
    bodies.approach = undefined;
    bodies.begin(time, beat, previewEye, level, speed, z, reach, depth, lead);
    this.labels.begin(labels);
    this.guides.begin(grid);
    for (let i = start; i < notes.length && notes[i].t <= time + lead; i++) {
      const note = notes[i];
      if (note.k === 'punch') {
        const point = points[i]!;
        const radius = orbRadius(point.scale);
        if (demo && note.t <= time && note.t > previous) {
          const [vx, vy, vz] = DIRECTIONS[note.dir];
          const axis = this.impactAxis;
          openingAxis(note.dir, -point.x, (point.squatEye ?? previewEye) - point.y, -point.z, axis);
          axis.multiplyScalar(coreFaceDepth(radius));
          targets.hit(point.x + axis.x, point.y + axis.y, point.z + axis.z, vx * 4, vy * 4, vz * 4,
            note.hand, 'PERFECT', note.t);
        }
        if (demo && note.t < time) continue;
        const z = flightZ(point.z, note.t, time, speed);
        if (z > windowEnd(motion.head.z)) continue;
        const age = time + lead - note.t;
        targets.put(i, note, point.x, point.y, z, age, 0, 0, 1, false, point.scale, point.z, speed, point.squatEye);
        if (grid && note.t >= time) this.guides.path(point.x, point.y, z, z - Math.min(12, speed * age));
        if (labels) this.labels.put(this.names[i], point.x, point.y, z, camera, SHELL_RADIUS * point.scale * 1.15);
      } else if (bodyEnd(note) >= time - .15) {
        const guardStep = note.k === 'guard' && demo ? Math.min(note.count, Math.max(0, Math.floor((time - note.t) / note.interval) + 1)) : 0;
        bodies.put(i, note, time, guardStep);
        if (labels) this.labelBody(note, i, time, guardStep, level, speed, depth);
      }
    }
    this.labels.end();
    this.guides.end();
    bodies.end();
    targets.end();
    targets.update(time, camera);
    for (let hand = 0; hand < gloves.roots.length; hand++) {
      const root = gloves.roots[hand];
      root.visible = demo;
      if (!demo) continue;
      const contact = motion.hand(this.strokes![hand], hand, time);
      root.position.copy(motion.glove);
      gloves.align(hand, motion.forward);
      gloves.hit(hand === 0 ? 'L' : 'R', contact);
    }
    if (demo) gloves.update(time, camera);
    this.renderer.render(this.scene, camera);
  }

  /** The sword view: the same camera, backdrop and body cues, with the game's slash targets and blades. */
  private paintSword(chart: SwordChart, time: number, previous: number, demo: boolean, labels: boolean, grid: boolean) {
    const { points, speed, depth, approach } = this.layout!;
    const lead = readFlightLead(this.lead);
    const { motion, camera, targets, bodies, gloves } = this;
    const swords = this.swords ??= new PreviewSwords(this.stage);
    swords.visible = true;
    const { notes } = chart;
    const level = chart.difficulty.id;
    const beat = T.MathUtils.euclideanModulo((time - chart.offset) * chart.bpm / 60, 1);
    const start = firstAt(notes, time - this.bodyTail - impactLife);
    motion.begin();
    if (demo) {
      for (let i = start; i < notes.length && notes[i].t <= time + .41; i++) {
        const note = notes[i];
        if (note.k !== 'slash') motion.dodge(note, time, level);
      }
    }
    camera.position.copy(motion.head);
    camera.rotation.set(-.12, 0, motion.roll);
    camera.updateMatrixWorld();
    const { x, y, z } = motion.head;
    this.backdrop.update(motion.head, true);
    this.deck.update(time, beat);
    targets.begin(time, beat, x, y, z, 0, previewEye, 0);
    bodies.approach = approach;
    bodies.begin(time, beat, previewEye, level, speed, z, reach, depth, lead);
    swords.begin(time, x, y, z, this.look.look.lighting);
    this.labels.begin(labels);
    this.guides.begin(grid, true, previewEye);
    if (demo) {
      for (let i = firstAt(notes, previous); i < notes.length && notes[i].t <= time; i++) {
        const note = notes[i];
        if (note.k === 'slash' && note.t > previous) swords.cut(note, points[i]!, previewEye);
      }
    }
    const visible = visibleNotes(notes, points, speed, lead, time, start, demo, motion.head.z, approach);
    for (const target of visible.slashes) {
      swords.slash(target);
      if (grid && target.note.t >= time)
        this.guides.path(target.x, target.y, target.z, target.z - Math.min(12, speed * (time + lead - target.note.t)));
      if (labels) this.labels.put(this.names[target.index], target.x, target.y, target.z, camera, slashRadius(target.scale) * 1.35);
    }
    for (const { index, appearAt } of visible.bodies) {
      const note = notes[index] as BodyNote;
      bodies.put(index, note, time, 0, previewEye, depth, appearAt, time);
      if (labels) this.labelBody(note, index, time, 0, level, speed, depth);
    }
    if (demo) swords.blades(notes, points, time, firstAt(notes, time - .5), previewEye);
    swords.end(demo);
    this.labels.end();
    this.guides.end();
    bodies.end();
    targets.end();
    targets.update(time, camera);
    for (const root of gloves.roots) root.visible = false;
    this.renderer.render(this.scene, camera);
  }

  private labelBody(note: BodyNote, index: number, time: number, guardStep: number, level: Chart['difficulty']['id'],
    speed: number, depth: PreparedLayout['depth']) {
    let at = note.t, arrival = 0, x = 0, y = bodyFlightY(note, previewEye, level, depth) - .14;
    const earliest = time + .16 / speed;
    if (note.k === 'guard') {
      const beat = Math.max(guardStep, Math.ceil((time - note.t + (GUARD_STRIKE_Z + .16) / speed) / note.interval));
      if (beat >= note.count) return;
      at = guardBeatTime(note, beat);
      arrival = GUARD_STRIKE_Z;
      y -= .22;
    } else if (note.k === 'squat' && note.len > 0 && at < earliest) {
      const segment = note.len / squatSpanCount(note.len, speed);
      at += Math.ceil((earliest - at) / segment) * segment;
      if (at > bodyEnd(note) + 1e-6) return;
    } else if (note.k === 'step') {
      x = -dodgeSign(note) * .62;
      y = 0;
    } else if (note.k === 'weave') {
      y -= WEAVE_SLOPE * DUCK_BAR_HALF_WIDTH;
    }
    if (at - time > readFlightLead(this.lead)) return;
    this.labels.put(this.names[index], x, y, flightZ(arrival, at, time, speed, this.layout!.approach), this.camera);
  }

  dispose() {
    this.disposed = true;
    this.observer.disconnect();
    this.look.release();
    this.backdrop.dispose();
    this.guides.dispose();
    this.swords?.dispose();
    releaseMeshes(this.stage);
    this.stage.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.screen.replaceChildren();
  }
}
