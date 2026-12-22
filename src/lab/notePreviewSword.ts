import * as T from 'three';
import { bodyEnd } from '../game/bodyJudge';
import { windowEnd } from '../game/judge';
import { SWORD_FEEDBACK_SPEED,swordSettings } from '../game/modes';
import type { PunchPoint } from '../game/punchLayout';
import { PreviewStroke } from '../game/swordPreview';
import { cutAxes, slashRadius } from '../game/swordLayout';
import { flightZ, noteApproach, noteFlightLead, type Approach } from '../game/trajectory';
import type { Hand, PlayNote, SlashNote } from '../game/types';
import { savedSwordStyles, type BeadStyle, type ShellStyle } from '../objects/swords/shells';
import { artFinish, SwordEffects, SwordNotes, SwordSabers, SwordStrokes, type SwordNote } from '../objects/swordArt';
import { glows } from '../render/glow';
import { copyLighting, type lightingUniforms } from '../render/sceneLook';

/** One slash target on screen: where the game draws it at this song time, and when it first appeared. */
export interface SlashTarget {
  index: number;
  note: SlashNote;
  x: number;
  y: number;
  z: number;
  scale: number;
  appearAt: number;
}

/**
 * The game's draw loop for one frame (play.ts, `flow.phase === 'playing'`): notes appear at
 * `t − noteFlightLead`, fly along `flightZ` toward their `slashPoint`, and leave once judged. The studio
 * does not judge: with the demo on a target leaves when its time comes (the autoplay cut); without it,
 * once it passes the late plane like a miss.
 */
export function visibleNotes(notes: readonly PlayNote[], points: readonly (PunchPoint | undefined)[], speed: number,
  lead: number, time: number, start: number, demo: boolean, headZ = 0, approach?: Approach) {
  const slashes: SlashTarget[] = [], bodies: { index: number; appearAt: number }[] = [];
  for (let i = start; i < notes.length; i++) {
    const note = notes[i], appearAt = note.t - noteFlightLead(notes, i, lead);
    if (time < appearAt) break;
    if (note.k === 'slash') {
      if (demo && note.t <= time) continue;
      const point = points[i]!, z = flightZ(point.z, note.t, time, speed, noteApproach(notes, i, lead, speed, approach));
      if (z > windowEnd(headZ) + 1e-9) continue;
      slashes.push({ index: i, note, x: point.x, y: point.y, z, scale: point.scale, appearAt });
    } else if (note.k !== 'punch' && bodyEnd(note) >= time - .15) bodies.push({ index: i, appearAt });
  }
  return { slashes, bodies };
}

const arrows: Record<SlashNote['dir'], string> = { U: '↑', D: '↓', L: '←', R: '→', UL: '↖', UR: '↗', DL: '↙', DR: '↘', any: '자유' };
/** Hand and cut direction, the two things a chart reader checks on each target. */
export function slashName(note: SlashNote) {
  return (note.hand === 'L' ? '왼손 ' : '오른손 ') + arrows[note.dir];
}

const up = new T.Vector3(0, 1, 0);
const blade = swordSettings({});

/** The game's sword art (src/objects/swords) driven by the studio clock instead of the judge. */
export class PreviewSwords {
  /** The player's saved bead and cone, as the game draws them. */
  private readonly finish = artFinish(savedSwordStyles());
  private readonly notes = new SwordNotes(this.finish, 160);
  private readonly sabers = new SwordSabers(this.finish);
  private readonly effects = new SwordEffects(this.finish);
  private readonly strokes = new SwordStrokes();
  private readonly cuts = [new PreviewStroke(), new PreviewStroke()];
  private readonly eye = new T.Vector3();
  private readonly position = new T.Vector3();
  private readonly visual: SwordNote = { position: this.position, hand: 'L', kind: 'any', angle: 0 };
  private readonly rotation = new T.Quaternion();
  private readonly normal = new T.Vector3();
  private readonly path = new T.Vector3();
  private time = 0;

  constructor(private readonly parent: T.Object3D) {
    parent.add(this.notes.root, this.sabers.root, this.effects.root, this.strokes.mesh);
    // Bead halos share the stage's glow batch, as in the game (the boxing targets begin it every frame).
    if (parent instanceof T.Group) this.notes.glow = glows(parent);
    // The studio's sky is drawn in the transparent pass without a depth test, after every opaque mesh.
    // Moving the art to that pass (same shaders, depth writes and blending) keeps it in front of the sky.
    for (const root of [this.notes.root, this.sabers.root, this.effects.root]) root.traverse((node) => {
      if (node instanceof T.Mesh) (node.material as T.Material).transparent = true;
    });
  }

  set visible(value: boolean) {
    for (const root of [this.notes.root, this.sabers.root, this.effects.root, this.strokes.mesh]) root.visible = value;
  }

  /** Shows another bead and cone. */
  setStyles(bead: BeadStyle, shell: ShellStyle) {
    this.finish.setStyle({ bead, shell });
  }

  reset() {
    this.effects.reset();
    this.sabers.hide('L');
    this.sabers.hide('R');
  }

  /** As the game's `describe` in src/objects/swords/index.ts. */
  private describe(n: SlashNote, x: number, y: number, z: number, scale: number, index = -1) {
    const [dx, dy] = cutAxes[n.dir];
    this.position.set(x, y, z);
    this.visual.seed = index >= 0 ? index * .6180339887 % 1 : undefined;
    this.visual.hand = n.hand;
    this.visual.scale = scale;
    this.visual.angle = n.dir === 'any' ? 0 : Math.atan2(-dx, dy);
    this.visual.kind = n.dir === 'any' ? 'any' : 'directional';
  }

  begin(time: number, x: number, y: number, z: number, lighting: ReturnType<typeof lightingUniforms>) {
    this.time = time;
    this.eye.set(x, y, z);
    copyLighting(this.finish.uniforms, lighting);
    this.notes.begin(time, this.eye);
    this.strokes.begin(this.eye);
  }

  /** As the game's `target.slash`. */
  slash(target: SlashTarget) {
    const { note: n, index } = target;
    this.describe(n, target.x, target.y, target.z, target.scale, index);
    this.notes.add(this.visual, this.eye.distanceTo(this.position));
  }

  /** The demo's cut at the note's time: the game's synthetic stroke, its blade and the cut effect. */
  cut(n: SlashNote, point: PunchPoint, eye: number) {
    const stroke = this.place(n, n.hand, point, eye, 0);
    this.describe(n, point.x, point.y, point.z, point.scale);
    const [dx, dy] = cutAxes[n.dir === 'any' ? 'U' : n.dir];
    this.path.set(dx, dy, 0);
    this.normal.crossVectors(stroke.axis, this.path).normalize();
    this.effects.cut(this.visual, this.normal, this.path, n.t, 1, 1, this.position);
  }

  private place(n: SlashNote, hand: Hand, point: PunchPoint, eye: number, delta: number) {
    const stroke = this.cuts[Number(hand === 'R')];
    stroke.place(n, hand, point.x, point.y, point.z, eye, blade.bladeLength, slashRadius(point.scale) + .03, SWORD_FEEDBACK_SPEED, delta);
    return stroke;
  }

  /**
   * Both blades as the game's desktop autoplay poses them (`animatePreviewBlades` in play.ts): each hand
   * follows its nearest slash within half a second, otherwise it rests.
   */
  blades(notes: readonly PlayNote[], points: readonly (PunchPoint | undefined)[], time: number, start: number, eye: number) {
    for (let h = 0; h < 2; h++) {
      const hand: Hand = h === 0 ? 'L' : 'R';
      let closest = -1, best = .5;
      for (let i = start; i < notes.length; i++) {
        const n = notes[i], dt = n.t - time;
        if (dt > .5) break;
        if (n.k === 'slash' && n.hand === hand && Math.abs(dt) < best) {
          closest = i;
          best = Math.abs(dt);
        }
      }
      const n = notes[closest], stroke = this.cuts[h];
      if (n?.k === 'slash') this.place(n, hand, points[closest]!, eye, time - n.t);
      else {
        stroke.grip.set(h ? .25 : -.25, eye - .46, -.27);
        stroke.axis.set(h ? .18 : -.18, .38, -1).normalize();
        stroke.base.copy(stroke.grip).addScaledVector(stroke.axis, .12);
        stroke.tip.copy(stroke.grip).addScaledVector(stroke.axis, blade.bladeLength);
      }
      this.rotation.setFromUnitVectors(up, stroke.axis);
      this.sabers.poseSegment(hand, stroke.base, stroke.tip, this.rotation, time, this.strokes);
    }
    this.sabers.crossing(time, this.strokes);
  }

  end(demo: boolean) {
    if (!demo) this.reset();
    this.effects.update(this.time, this.eye, this.notes, this.strokes);
    this.notes.end();
    this.strokes.end();
  }

  dispose() {
    this.notes.dispose();
    this.sabers.dispose();
    this.effects.dispose();
    this.strokes.dispose();
    this.finish.material.dispose();
  }
}
