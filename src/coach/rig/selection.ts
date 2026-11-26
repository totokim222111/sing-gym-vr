import profiles from './profiles.json';
import cheer from './cheer.json';
import { validateProfile, type AnimationProfile } from '@rig2d/core';

export const coachNames = {
  chatjip: '지피짱',
  gemhwang: '젬짱',
  grok: '그록짱',
  deepseek: '딥시크짱',
  claude: '클로드짱',
} as const;
export type RigCoachId = keyof typeof coachNames;
export function selectedCoach(id = new URLSearchParams(globalThis.location?.search).get('coach')): RigCoachId {
  return id && Object.hasOwn(coachNames, id) ? (id as RigCoachId) : 'chatjip';
}
export function coachProfile(id: RigCoachId): AnimationProfile {
  const profile: unknown = { ...profiles[id], clips: { cheer, ...profiles[id].clips } };
  validateProfile(profile);
  return profile;
}
