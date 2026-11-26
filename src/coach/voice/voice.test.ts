import {expect, it, vi} from 'vitest';
import {CoachVoice, voiceDefaults, type VoiceCaption} from './director';
import {duckMusic, VoiceFiles, voiceDuckGain} from './audio';
import {voiceScripts, VoiceVariants} from './script';
import {bodySituation, greeting, greetingTime, WorkoutVoiceCues} from './situations';
import {createProgress, workoutDay} from '../../progress';
import type {Chart} from '../../game/types';

function setup() {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ko:{},en:{}})));
  const voice = new CoachVoice(new VoiceFiles(new URL('http://localhost/voice/'),fetch),
    'chatjip',voiceDefaults,new VoiceVariants(()=>0));
  const state = {currentTime:0,state:'running'};
  voice.attach(state as AudioContext);
  const captions: VoiceCaption[]=[];
  return {voice,state,fetch,captions,show:(caption:VoiceCaption)=>captions.push(caption)};
}

it('rotates variants, switches language and keeps subtitles for files that are absent',async()=>{
  const {voice,state,captions,show,fetch}=setup();
  expect(voice.say('greet_first',{show})).toBe(true);
  expect(captions[0].text).toBe(captions[0].line.ko);
  expect(captions[0].mouth()).toBeNull();
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
  state.currentTime=6;
  voice.configure('chatjip',{...voiceDefaults,voiceLanguage:'en',voiceEnabled:false});
  expect(voice.say('greet_first',{show})).toBe(true);
  expect(captions[1].line.id).not.toBe(captions[0].line.id);
  expect(captions[1].text).toBe(captions[1].line.en);
  expect(captions[1].mouth()).toBeNull();
  expect(voice.say('quit_early',{show,priority:'warning'})).toBe(false);
  expect(captions).toHaveLength(2);
});

it('preempts regular cues for warnings, enforces six seconds and drops expired work',()=>{
  const {voice,state,captions,show}=setup();
  voice.say('perfect_streak',{show});
  state.currentTime=1;
  expect(voice.say('warn_squat',{show,priority:'warning',deadline:2.5})).toBe(true);
  expect(captions[0].playing()).toBe(false);
  expect(captions[1].playing()).toBe(true);
  expect(voice.say('pause',{show,priority:'transition'})).toBe(false);
  state.currentTime=5.999;
  voice.update();
  expect(voice.say('praise_guard',{show})).toBe(false);
  state.currentTime=6;
  expect(voice.say('praise_guard',{show,expires:5.9})).toBe(false);
  expect(voice.say('praise_guard',{show})).toBe(true);
});

it('prioritizes combo milestones over chatter and plays a deferred combo after a warning',()=>{
  const {voice,state,captions,show}=setup();
  voice.say('perfect_streak',{show});
  state.currentTime=.2;
  expect(voice.say('combo_10',{show,priority:'combo'})).toBe(true);
  expect(captions[0].playing()).toBe(false);
  state.currentTime=.6;
  expect(voice.say('warn_guard',{show,priority:'warning',deadline:1.9})).toBe(true);
  expect(captions[1].playing()).toBe(false);
  voice.defer('combo_25',1,{show,priority:'combo',expires:3.2});
  state.currentTime=1.5;voice.update();
  expect(captions.at(-1)?.line.situation).toBe('warn_guard');
  state.currentTime=1.9;voice.update();
  expect(captions.at(-1)?.line.situation).toBe('combo_25');
  state.currentTime=5;voice.update();
  expect(voice.say('praise_guard',{show})).toBe(false);
});

it('discards deferred cues when their screen closes',()=>{
  const {voice,state,captions,show}=setup();
  let valid=true;
  voice.defer('next_song',2,{show,valid:()=>valid,expires:4});
  valid=false;state.currentTime=3;voice.update();
  expect(captions).toEqual([]);
});

it('shows each beat on its scheduled time and skips a missed beat',()=>{
  const {voice,state,captions,show}=setup();
  voice.scheduleBeats([
    {situation:'count_ready',at:1,duration:1},{situation:'count_3',at:2,duration:1},
    {situation:'count_2',at:3,duration:1},{situation:'count_1',at:4,duration:1},
    {situation:'count_go',at:5,duration:.8},
  ],show);
  for(const t of [.999,1,2,3,4.5,5]){state.currentTime=t;voice.update();}
  expect(captions.map(c=>c.line.situation)).toEqual(['count_ready','count_3','count_2','count_go']);
});

it('schedules an independent voice gain envelope and returns to unity',()=>{
  const gain={cancelAndHoldAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),setValueAtTime:vi.fn()};
  duckMusic(gain as unknown as AudioParam,2,[{start:2.5,end:3}]);
  expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(voiceDuckGain(),2.5);
  expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(1,3.12);
});

it('uses the local clock and exercise history for greetings',()=>{
  const progress=createProgress(),date=new Date(2026,10,24,8),today=workoutDay(date);
  expect(greeting(progress,date)).toBe('greet_first');
  expect(greetingTime(date)).toBe('greet_morning');
  progress.updatedAt=date.getTime();
  progress.workoutSecondsByDay[today-8]=400;
  expect(greeting(progress,date)).toBe('greet_longtime');
  progress.workoutSecondsByDay[today-3]=400;
  expect(greeting(progress,date)).toBe('greet_return');
  progress.workoutSecondsByDay[today-2]=progress.workoutSecondsByDay[today-1]=400;
  expect(greeting(progress,date)).toBe('greet_streak');
});

it('uses the chart warning window and directions across all five scripts',()=>{
  const notes:Chart['notes']=[
    {k:'squat',t:4,b:8,len:0},{k:'weave',t:8,b:16,dir:'RL'},{k:'weave',t:12,b:24,dir:'LR'},
    {k:'step',t:16,b:32,side:'L'},{k:'step',t:20,b:40,side:'R'},{k:'guard',t:24,b:48,count:3,interval:.5},
  ];
  const seen:string[]=[],timeline=new WorkoutVoiceCues({duration:60,notes} as Chart);
  timeline.planWarnings(()=>1);
  timeline.advance(2.41,cue=>seen.push(cue.situation));
  timeline.advance(7.6,cue=>seen.push(cue.situation));
  for(const note of notes.slice(2))timeline.advance(note.t-1.59,cue=>seen.push(cue.situation));
  expect(seen).toEqual(['warn_squat','warn_weave_right','warn_step_left','warn_step_right','warn_guard']);
  expect(bodySituation({k:'weave',t:0,b:0,dir:'RL'}).situation).toBe('warn_weave_left');
  for(const doc of Object.values(voiceScripts))expect(new Set(doc.lines.map(line=>line.situation)).size).toBe(57);
});

function recordedVoice(length: (id: string) => number, onset = 0) {
  const files = new VoiceFiles(new URL('http://localhost/voice/'), vi.fn());
  vi.spyOn(files, 'cached').mockImplementation(line => ({duration: length(line.id)}) as AudioBuffer);
  vi.spyOn(files, 'recording').mockImplementation((_language,line) => ({path: line.id, onset}));
  const start = vi.fn(), gain = {value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn()};
  const analyser = {connect: vi.fn().mockReturnValue({connect:vi.fn()}), disconnect:vi.fn()};
  const context = {
    currentTime: 0, outputLatency: .04, state: 'running',
    createBufferSource: () => ({connect: vi.fn().mockReturnValue(analyser), start, stop: vi.fn(), disconnect:vi.fn()}),
    createAnalyser: () => analyser, createGain: () => ({gain, connect:vi.fn(), disconnect:vi.fn()}),
  };
  const voice = new CoachVoice(files, 'chatjip', voiceDefaults, new VoiceVariants(() => 0));
  voice.attach(context as unknown as AudioContext);
  return {voice, context, start};
}

it('chooses an actual recording that fits the warning deadline', () => {
  const {voice, start} = recordedVoice(id => id.endsWith('-1') ? 1.3 : .6);
  const show = vi.fn();
  expect(voice.say('warn_squat', {show, priority:'warning', deadline:.7})).toBe(true);
  expect(show.mock.calls[0][0].line.id).toBe('chatjip-warn_squat-2');
  expect(start).toHaveBeenCalledWith(0, 0, .6);
  voice.clear();
  expect(voice.say('warn_squat', {show, priority:'warning', deadline:.7})).toBe(false);
  expect(start).toHaveBeenCalledTimes(1);
});

it('reserves the next spoken beat even when a recording would run over its pre-roll', () => {
  const {voice, context, start} = recordedVoice(() => .78, .03);
  voice.scheduleBeats([
    {situation:'count_ready', at:1, duration:.75},
    {situation:'count_3', at:1.75, duration:.75},
  ],vi.fn());
  const [ready,three] = start.mock.calls;
  expect(ready[0] + ready[2]).toBeLessThanOrEqual(three[0]);
  expect(three[0] + context.outputLatency + .03).toBeCloseTo(1.75, 6);
});
