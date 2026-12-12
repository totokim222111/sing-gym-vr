import { RigAnimator as Animator, type AnimationProfile, type Pose } from '@rig2d/core';
import { Portrait as ThreePortrait } from '@rig2d/three';
import { selectedCoach, coachProfile, type RigCoachId } from './selection';
import { callBrightness } from './gameBrightness';

export class RigAnimator extends Animator {
  private direction = 0;
  private down = false;
  constructor(coach: AnimationProfile | RigCoachId = selectedCoach()) {
    super(typeof coach === 'string' ? coachProfile(coach) : coach);
  }
  override play(id: string, time: number, priority = 0, direction = 0, down = false) {
    if (
      id === 'count' &&
      this.motion === 'greet' &&
      time >= this.clipAt &&
      time < this.clipAt + this.library.greet.duration
    ) {
      this.overlayClip('count', time);
      return;
    }
    super.play(id, time, priority);
    if (this.motion === id && this.clipAt === time) {
      this.direction = direction;
      this.down = down;
    }
  }
  protected override sampleMotion(time: number, pose: Pose) {
    super.sampleMotion(time, pose);
    if (this.motion === 'warn') {
      pose.gazeX = this.direction * 0.92;
      pose.yaw = this.direction * 11;
      pose.gazeY = this.down ? -0.9 : 0;
    }
  }
}

export class Portrait extends ThreePortrait {
  private callHalfWidth = 0;
  private handReveal = 0;
  constructor(coach: RigCoachId = selectedCoach(), detail: 'full' | 'compact' = 'full') {
    super(new URL(`assets/coach/${coach}/rig-v2/rig.json`, document.baseURI), detail);
    this.mesh.name = 'coach:portrait';
  }
  frameCall(width: number, height: number) {
    this.callHalfWidth = width / (2 * height);
    this.updateCallFraming();
    this.mesh.renderOrder = 2;
    this.mesh.material.depthTest = false;
    this.mesh.onBeforeRender = (_renderer, scene) => this.setBrightness(callBrightness(scene.userData.mood));
  }
  override apply(pose: Pose) {
    const lift = this.definition?.armFrames ? Math.min(1, Math.max(pose.wave, pose.specialHand) / .75) : 0;
    this.handReveal = lift * lift * (3 - 2 * lift);
    if (this.callHalfWidth) this.updateCallFraming();
    super.apply(pose);
  }
  private updateCallFraming() {
    // Leave the neckline visible below the chin, then widen for the glove.
    this.setFraming(1.18 - .18 * this.handReveal, -.07 + .06 * this.handReveal, this.callHalfWidth, true);
  }
}
