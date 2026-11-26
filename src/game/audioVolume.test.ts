import { expect, it } from 'vitest';
import { readAudioVolumes, volumeGain } from './audioVolume';

it('migrates the two volume settings independently', () => {
  expect(readAudioVolumes({})).toEqual({musicVolume:100,hitVolume:100});
  expect(readAudioVolumes({musicVolume:0})).toEqual({musicVolume:0,hitVolume:100});
  expect(readAudioVolumes({musicVolume:54,hitVolume:110})).toEqual({musicVolume:50,hitVolume:100});
  expect(readAudioVolumes({musicVolume:NaN,hitVolume:-10})).toEqual({musicVolume:100,hitVolume:0});
});

it('squares the volume fraction and clamps at silence and unity', () => {
  expect(volumeGain(50)).toBe(.25);
  expect(volumeGain(10)).toBeCloseTo(.01);
  expect(volumeGain(0)).toBe(0);
  expect(volumeGain(-50)).toBe(0);
  expect(volumeGain(100)).toBe(1);
  expect(volumeGain(150)).toBe(1);
});
