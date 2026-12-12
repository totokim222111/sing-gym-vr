import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { coachLines } from '../../game/coachLines';
import type { HitEvent } from '../../game/events';
import { RigAnimator } from './animator';
import { clips, sampleClip, speechSample, speechTrack } from './clips';
import type { Motion } from './clips';
import { keys, parameters, neutralPose } from './pose';
import { cueMotion, RigReactions } from './reactions';

import { posedArm, validateDefinition } from '@rig2d/core';
import { portraitGeometry } from '@rig2d/three';
import { coachNames, coachProfile, selectedCoach } from './selection';
import type { RigCoachId } from './selection';
const coaches = Object.keys(coachNames) as RigCoachId[];
it.each(coaches)('%s preserves the atlas samples and all facial keys in the compact HUD', id=>{
  const url=new URL(`../../../public/assets/coach/${id}/rig/rig.json`,import.meta.url);
  const def:unknown=JSON.parse(readFileSync(url,'utf8'));
  validateDefinition(def);
  const full=portraitGeometry(def),compact=portraitGeometry(def,'compact');
  const tuple=(g:typeof full,i:number)=>['position','uv','tile','part'].map(name=>{
    const a=g.attributes[name];return Array.from(a.array.slice(i*a.itemSize,(i+1)*a.itemSize)).join('/');
  }).join(' ');
  const vertices=new Set(Array.from({length:full.attributes.position.count},(_,i)=>tuple(full,i)));
  const display=new Set(Array.from({length:compact.attributes.position.count},(_,i)=>tuple(compact,i)));
  for(const v of display)expect(vertices.has(v)).toBe(true);
  let base=0;
  for(const layer of def.layers){
    const [x,y]=layer.grid;
    const count=(x+1)*(y+1);
    const corners=[0,x,y*(x+1),count-1];
    const indices=['eyeL','eyeR','brows','mouth'].includes(layer.name)
      ?Array.from({length:count},(_,i)=>i):corners;
    for(const i of indices)expect(display.has(tuple(full,base+i))).toBe(true);
    base+=count;
  }
  expect(compact.index!.count).toBeLessThan(full.index!.count*.55);
  expect(compact.index!.count/3).toBeLessThan(1800);
  expect(Math.max(...compact.index!.array)).toBeLessThan(compact.attributes.position.count);
  compact.dispose();full.dispose();
});
it.each(coaches)('%s packs the approved artwork and complete depth lattices into one atlas', async (id) => {
  const built = new URL(`../../../public/assets/coach/${id}/rig/`, import.meta.url);
  const source = new URL(`../../../art/coach-rig/approved/${id}/`, import.meta.url);
  const d: unknown = JSON.parse(readFileSync(new URL('rig.json', built), 'utf8'));
  const approved: unknown = JSON.parse(readFileSync(new URL('rig.json', source), 'utf8'));
  validateDefinition(d);
  validateDefinition(approved);
  expect(d.animation).toEqual(coachProfile(id));
  expect(d.size).toEqual([2048, 2048]);
  const names: string[] = d.layers.map((layer: { name: string }) => layer.name);
  expect(names.indexOf('neck')).toBeLessThan(names.indexOf('face'));
  expect(names.indexOf('brows')).toBeLessThan(names.indexOf('fringe'));
  const torso = d.layers[names.indexOf('body')].rect;
  expect(torso[1] + torso[3]).toBeGreaterThanOrEqual(d.canvas[1] * 1.2);
  const frames = id === 'chatjip' ? 4 : id === 'grok' ? 6 : 5;
  expect(d.layers[names.indexOf('hand')].frames).toBe(frames);
  expect(d.armFrames).toHaveLength(frames);
  const animator = new RigAnimator(coachProfile(id));
  animator.idle = false;
  const sample = (motion: string, age: number) => {
    animator.reset();
    animator.play(motion, 0);
    return posedArm(d, animator.update(age))!;
  };
  const inward = sample('greet', .55), outward = sample('greet', .8);
  expect(inward.elbow).toEqual(outward.elbow);
  expect(inward.angle * outward.angle).toBeLessThan(0);
  expect(sample('cheer', .38)).toMatchObject({ index: 3, lift: 1 });
  expect(sample('warn', .35).index).toBe(1);
  expect(sample('praise', .76).index).toBe(2);
  if (id === 'grok') {
    expect(sample('signatureB', .41).index).toBe(4);
    expect(sample('signatureB', .58).index).toBe(5);
  }
  expect(d.bustFade).toBeUndefined();
  expect(d.continuous).toBe(approved.continuous);
  expect(names).toEqual([
    'rear',
    'neck',
    'body',
    'face',
    'blush',
    'eyeL',
    'eyeR',
    'brows',
    'mouth',
    'fringe',
    'locks',
    'hand',
    'spark',
  ]);
  expect(d.canvas).toEqual([1086, 1448]);
  const decode = (directory: URL) =>
    sharp(readFileSync(new URL('portrait.webp', directory))).ensureAlpha().raw().toBuffer();
  const [referencePixels, builtPixels] = await Promise.all([decode(source), decode(built)]);
  let triangles = 0;
  for (const [index, l] of d.layers.entries()) {
    const [x, y, w, h] = l.tile,
      [nx, ny] = l.grid;
    expect(x + w + (l.frames - 1) * l.stride).toBeLessThanOrEqual(d.size[0]);
    expect(y + h).toBeLessThanOrEqual(d.size[1]);
    expect(l.depth).toHaveLength((nx + 1) * (ny + 1));
    triangles += 2 * nx * ny;
    if (l.name === 'hand') {
      for (let frame = 0; frame < l.frames; frame++) {
        let covered = 0;
        let opaque = 0;
        for (let row = 0; row < h; row++) {
          const start = ((y + row) * d.size[0] + x + frame * l.stride) * 4;
          for (let i = start + 3; i < start + w * 4; i += 4) {
            if (builtPixels[i] >= 32) covered++;
            if (builtPixels[i] === 255) opaque++;
          }
        }
        expect(opaque / covered).toBeGreaterThan(0.8);
      }
      continue;
    }
    const original = approved.layers[index];
    const [sx, sy] = original.tile;
    expect({ ...l, tile: [sx, sy, w, h] }).toEqual(original);
    const stripWidth = l.stride * l.frames * 4;
    let unchanged = true;
    for (let row = -2; row < h + 2 && unchanged; row++) {
      const src = ((sy + row) * d.size[0] + sx - 2) * 4;
      const dst = ((y + row) * d.size[0] + x - 2) * 4;
      unchanged = referencePixels.subarray(src, src + stripWidth).equals(
        builtPixels.subarray(dst, dst + stripWidth),
      );
    }
    expect(unchanged, l.name).toBe(true);
  }
  expect(triangles).toBeLessThanOrEqual(4000);
});

it('keeps the eye-side V, beckon then nod, and doze then wake in signature B', () => {
  function beat(id: RigCoachId, age: number) {
    const actor = new RigAnimator(coachProfile(id));
    actor.idle = false;
    actor.play('signatureB', 0);
    return actor.update(age);
  }
  expect(beat('gemhwang', 0.69)).toMatchObject({ specialHand: 1, roll: -7 });
  expect(beat('grok', 0.41)).toMatchObject({ specialHand: 1, wrist: 0.52 });
  expect(beat('grok', 0.58)).toMatchObject({ specialHand: 1, wrist: -0.75 });
  expect(beat('grok', 1.49)).toMatchObject({ specialHand: 0, pitch: -15 });
  expect(beat('claude', 1.01)).toMatchObject({ eye: 0, pitch: -15, roll: 10, mouth: 0 });
  expect(beat('claude', 1.26)).toMatchObject({ eye: 1.4, pitch: 14, mouth: 2 });
});

it.each(coaches)('%s runs base motions, character clips and audio with subtitle fallback', (id) => {
  expect(selectedCoach(id)).toBe(id);
  const a = new RigAnimator(coachProfile(id));
  expect(Object.keys(a.library)).toHaveLength(11);
  for (const [motion, clip] of Object.entries(a.library)) {
    a.reset();
    a.play(motion, 0);
    for (let t = 0; t < clip.duration + 0.1; t += 1 / 30)
      expect(Object.values(a.update(t)).every(Number.isFinite)).toBe(true);
    expect(a.motion).toBeNull();
  }
  const reactions = new RigReactions(a);
  reactions.cue('combo25', 0);
  expect(a.motion).toBe('signatureA');
  reactions.cue('combo50', 2);
  expect(a.motion).toBe('signatureB');
  a.reset();
  a.speak('아', 0);
  for (const [volume, frame] of [
    [0, 0],
    [0.25, 1],
    [0.6, 2],
    [1, 3],
  ]) {
    a.setMouthOpen(volume);
    expect(a.update(0.075).mouth).toBe(frame);
  }
  a.setMouthOpen(null);
  expect(a.update(0.075).mouth).toBe(3);
  a.enqueue('greet');
  a.enqueue('count', 2);
  a.update(1);
  expect(a.motion).toBe('count');
  a.update(2);
  expect(a.motion).toBe('greet');
});
it('separates warning, recoil, praise and focused countdown at their accent beats', () => {
  function accent(motion: Motion, time: number) {
    const actor = new RigAnimator();
    actor.idle = false;
    actor.play(motion, 0, 0, -1);
    return actor.update(time);
  }
  const warning = accent('warn', 0.35);
  expect(warning).toMatchObject({ gesture: 1, brow: 2, wave: 1, yaw: -11 });
  expect(warning.forward).toBeGreaterThan(0.6);
  const recoil = accent('shock', 0.13);
  expect(recoil).toMatchObject({ forward: -1, wave: 0, mouth: 2, eye: 1.4 });
  const praise = accent('praise', 0.45);
  expect(praise).toMatchObject({ gesture: 2, wave: 1, pitch: -15 });
  expect(praise.sparkle).toBeGreaterThan(0.7);
  expect(accent('praise', 0.7).sparkle).toBe(0);
  expect(accent('praise', 0.97).sparkle).toBe(1);
  expect(accent('count', 0.32)).toMatchObject({ wave: 0, eye: 1.16, pitch: -13 });
});

it.each(Object.keys(clips) as Motion[])('%s follows its tracks and releases to neutral', (m) => {
  const actor = new RigAnimator();
  actor.idle = false;
  actor.play(m, 0);
  let animated = false;
  for (let t = 0; t < clips[m].duration + 0.9; t += 1 / 72) {
    const p = actor.update(t);
    for (const k of keys) {
      expect(Number.isFinite(p[k]) && p[k] >= parameters[k][1] && p[k] <= parameters[k][2]).toBe(true);
      if (Math.abs(p[k] - parameters[k][3]) > 0.12) animated = true;
    }
  }
  expect(animated).toBe(true);
  expect(actor.motion).toBe(null);
  for (const k of keys) expect(actor.pose[k]).toBeCloseTo(parameters[k][3], 1);
});
it('preserves exact keyed values and clamps studio input at physical limits', () => {
  const p = neutralPose();
  sampleClip('pout', 0.35, p);
  expect(p.yaw).toBe(-14);
  const actor = new RigAnimator();
  Object.assign(actor.controls, { yaw: 150, pitch: -50, mouth: 80 });
  actor.update(0);
  expect(actor.pose).toMatchObject({ yaw: 15, pitch: -15, mouth: 5 });
});
it('blinks at irregular intervals including occasional double blinks and resets on seek', () => {
  const a = new RigAnimator();
  const times: number[] = [];
  let shut = false;
  for (let frame = 0; frame < 72 * 120; frame++) {
    const t = frame / 72,
      next = a.update(t).eye < 0.18;
    if (next && !shut) times.push(t);
    shut = next;
  }
  expect(times.length).toBeGreaterThan(15);
  const gaps = times.slice(1).map((x, i) => x - times[i]);
  expect(gaps.some((n) => n < 0.6)).toBe(true);
  expect(gaps.every((n) => n < 0.6 || (n >= 2 && n < 6.35))).toBe(true);
  expect(a.update(1).eye).toBe(1);
});
it('assigns Hangul vowels, closes on pauses, and releases the voice after the last syllable', () => {
  const seq = speechTrack('아 오!');
  expect(seq).toHaveLength(4);
  expect(speechSample(seq, seq[0].end / 2).mouth).toBe(3);
  expect(speechSample(seq, (seq[1].end + seq[2].end) / 2).mouth).toBe(2);
  expect(speechSample(seq, seq[0].end + 0.01).level).toBe(0);
  expect(speechSample(seq, seq.at(-1)!.end)).toEqual({ mouth: 0, level: 0 });
  const a = new RigAnimator();
  a.play('cheer', 0);
  a.speak('아', 0);
  a.update(0.08);
  expect(a.motion).toBe('cheer');
  expect(a.level).toBeGreaterThan(0.9);
  a.reset();
  expect(a.update(0).mouth).toBe(0);
  expect(a.level).toBe(0);
});
it('lays the first countdown nod over the greeting wave emitted in the same game frame', () => {
  const a = new RigAnimator();
  a.idle = false;
  a.play('greet', 0, 1);
  a.play('count', 0.01, 2);
  const p = a.update(0.33);
  expect(a.motion).toBe('greet');
  expect(p.wave).toBe(1);
  expect(p.pitch).toBe(-13);
});
it('maps every existing cue, gives warnings priority, and retains the supplied dodge direction', () => {
  const a = new RigAnimator(),
    r = new RigReactions(a);
  expect(Object.keys(cueMotion).sort()).toEqual(Object.keys(coachLines).sort());
  r.warning({ kind: 'step', side: 'L', time: 0 });
  r.cue('warn.step', 0);
  r.play('cheer', 0.2);
  expect(a.update(0.25).gazeX).toBeLessThan(0);
  expect(a.motion).toBe('warn');
  r.warning({ kind: 'weave', side: 'R', time: 1 });
  expect(a.update(1.5).gazeX).toBeGreaterThan(0);
  r.warning({ kind: 'step', time: 2 });
  expect(a.update(2.6).gazeX).toBe(0);
  r.warning({ kind: 'squat', time: 3 });
  expect(a.update(3.4).gazeY).toBeLessThan(0);
  r.play('finish', 3.5);
  expect(a.motion).toBe('finish');
});
it('promotes eight perfects and three consecutive misses without counting the separate miss notification', () => {
  const a = new RigAnimator(),
    r = new RigReactions(a);
  function hit(grade: HitEvent['grade'], streak: number, time: number) {
    r.hit({ grade, streak, time } as HitEvent);
  }
  hit('PERFECT', 7, 0.5);
  expect(a.motion).toBe(null);
  hit('PERFECT', 8, 1);
  expect(a.motion).toBe('praise');
  hit('MISS', 0, 2);
  hit('GREAT', 0, 3);
  hit('MISS', 0, 4);
  hit('MISS', 0, 5);
  expect(a.motion).toBe('praise');
  hit('MISS', 0, 6);
  r.play('shock', 6);
  expect(a.motion).toBe('pout');
  r.reset();
  hit('MISS', 0, 7);
  expect(a.motion).toBe(null);
});
