import type { RigAnimator as CoachAnimator } from '../coach/rig/animator';
import { coachNames, selectedCoach } from '../coach/rig/selection';
import { mountStudio } from '../../packages/rig2d/example/studio';

if (new URLSearchParams(location.search).has('example')) {
  void import('../../packages/rig2d/example/main');
} else {
  const coach = selectedCoach();
  const [{ RigAnimator, Portrait }, { threeView }, { default: script }] = await Promise.all([
    import('../coach/rig/gameRig'),
    import('../../packages/rig2d/example/threeView'),
    import(`../coach/voice/script/${coach}.json`) as Promise<{
      default: { lines: { situation: string; ko: string }[] };
    }>,
  ]);
  void mountStudio({
    title: '리그 스튜디오',
    selection: coach,
    choices: { ...coachNames, example: '엔진 예제' },
    name: coachNames[coach],
    sampleLine: script.lines.find((line) => line.situation === 'praise_section')?.ko,
    select(id) {
      const url = new URL(location.href);
      if (id === 'example') url.searchParams.set('example', '1');
      else url.searchParams.set('coach', id);
      location.assign(url);
    },
    makeActor: () => new RigAnimator(coach),
    play(actor, motion, time) {
      (actor as CoachAnimator).play(motion, time, 0, motion === 'warn' ? 1 : 0);
    },
    view: (canvas) => threeView(canvas, new Portrait(coach)),
  });
}
