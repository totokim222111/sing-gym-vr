import type { RigAnimator } from '../rig/animator';
import type { VoiceCaption } from './director';
import type { VoiceEmotion } from './script';

const performanceByEmotion: Record<VoiceEmotion, [string, string]> = {
  neutral: ['talk', 'deadpan'],
  happy: ['cheer', 'delight'],
  excited: ['cheer', 'delight'],
  calm: ['talk', 'deadpan'],
  serious: ['praise', 'deadpan'],
  teasing: ['praise', 'smug'],
  gentle: ['talk', 'apology'],
  urgent: ['warn', 'shock'],
  proud: ['praise', 'smug'],
  sleepy: ['talk', 'deadpan'],
};
export const voiceExpression = (caption: VoiceCaption) => performanceByEmotion[caption.line.emotion][1];

export function animateVoice(actor: RigAnimator, caption: VoiceCaption, time: number) {
  const {situation, emotion} = caption.line;
  let [motion] = performanceByEmotion[emotion];
  if (situation.startsWith('greet_') || situation === 'goodbye') motion = 'greet';
  if (situation.startsWith('count_')) motion = 'count';
  if (situation.startsWith('warn_')) motion = 'warn';
  if (situation === 'signature') {
    const signature = caption.line.id.endsWith('-2') ? 'signatureB' : 'signatureA';
    if (Object.hasOwn(actor.library, signature)) motion = signature;
  }
  actor.play(motion, time, motion === 'warn' ? 10 : 8,
    caption.side === 'L' ? -1 : caption.side === 'R' ? 1 : 0, situation === 'warn_squat');
  const level = caption.mouth();
  // Captions outlast a recording by 0.15 s.
  actor.speak(caption.text, time, level === null ? undefined : caption.duration - .15);
  actor.setMouthOpen(level);
}
