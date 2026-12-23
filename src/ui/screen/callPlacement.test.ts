import * as T from 'three';
import { expect, it } from 'vitest';
import { callBrightness } from '../../coach/rig/callBrightness';
import { stageRing } from '../../flow/tuning';
import { glassDepth } from '../glass';
import { playCallHeight, scoreColumn, setCallFrame } from './callPlacement';
import { frame, type Frame } from './graphics';

it('keeps the lobby call independent of the board scale, opening animation and bobbing', () => {
  const board = frame(-2.4, 1.8, -5, Math.atan2(2.4, 5)), call = frame();
  board.radius = 10;
  setCallFrame(call, board, 1.6);
  const baseline = { ...call };
  for (const open of [.025, .5, 1]) {
    Object.assign(board, { open, scale: 1.05, y: 1.803 });
    setCallFrame(call, board, 1.6);
    expect(call).toEqual(baseline);
    expect(call.open).toBe(1);
  }
});

it('aligns the score, calories and call with up to three caption lines outside the lane in both eyes', () => {
  const board = frame(-2.4, 1.8, -5, Math.atan2(2.4, 5));
  board.radius = 10;
  const {x,width,caloriesY,callTop}=scoreColumn;
  for (const [fov, aspect, eyeX] of [[72, 16/9, 0], [85, .77, -.032], [85, .77, .032]]) {
    const camera = new T.PerspectiveCamera(fov, aspect, .03, 1000);
    camera.position.set(eyeX, 1.6, 0);
    camera.updateMatrixWorld();
    function bounds(f: Frame, x: number, y: number, w: number, h: number) {
      const box = new T.Box2();
      for (const dx of [-1,1]) for (const dy of [-1,1]) {
        const u=x+dx*w/2, z=glassDepth(u,f.radius), cos=Math.cos(f.ry),sin=Math.sin(f.ry);
        const corner=new T.Vector3(f.x+f.scale*(u*cos+z*sin),
          f.y+f.scale*(y+dy*h/2), f.z+f.scale*(-u*sin+z*cos)).project(camera);
        box.expandByPoint(new T.Vector2(corner.x,corner.y));
      }
      return box;
    }
    const scoreBoard = { ...board, scale: 1.05, y: 1.6+scoreColumn.eyeOffset-.003 };
    const score=bounds(scoreBoard,x,.25,width,.68);
    const calories=bounds(scoreBoard,x,caloriesY,width,.20);
    const laneEdge=-1.55;
    const ringEdge=stageRing.z-Math.sqrt(stageRing.radius**2-laneEdge**2);
    const ring=new T.Vector3(laneEdge,.017,ringEdge).project(camera);
    for (const lines of [0,1,2,3]) {
      const height=playCallHeight(lines);
      const region=bounds(scoreBoard,x,callTop-height/2,width,height);
      expect(region.min.x).toBeCloseTo(score.min.x);
      expect(region.max.x).toBeCloseTo(score.max.x);
      expect(region.min.x).toBeGreaterThan(-1);
      // The desktop's wider field of view maps the same lane angle closer to screen center.
      expect(region.max.x).toBeLessThan(aspect>1?-.21:-.27);
      expect(region.min.y).toBeGreaterThan(ring.y);
      expect(region.max.y).toBeLessThan(calories.min.y);
    }
  }
});

it('applies the night gain only to night art and respects the shared mood default', () => {
  expect(callBrightness('day')).toBe(1);
  expect(callBrightness('night')).toBe(.8);
  expect(callBrightness(undefined)).toBe(.8);
});
