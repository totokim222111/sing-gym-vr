import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { boardRadius, glassDepth, glassRayDistance } from './glass';

it('keeps the ray and the visible pane aligned for targets near either curved edge', () => {
  for (const x of [-.72, 0, .72]) {
    const eye = new Vector3(-.31, .14, 2.15);
    const target = new Vector3(x, -.36, glassDepth(x));
    const ray = target.clone().sub(eye);
    const distance = ray.length();
    expect(glassRayDistance(eye, ray.normalize(), boardRadius)).toBeCloseTo(distance, 6);
  }
  expect(glassRayDistance(new Vector3(0, 0, 2), new Vector3(0, 0, -1), 0)).toBe(2);
  expect(glassRayDistance(new Vector3(), new Vector3(0, 0, 1), boardRadius)).toBe(Infinity);
});
