import { bodyEnd,inSquatPunchWindow,SQUAT_PUNCH_MIN_HOLD,SQUAT_PUNCH_ENTRY,SQUAT_PUNCH_EXIT } from '../game/bodyJudge';
import { LEAD_IN_SECONDS } from '../game/chart';
import type { BodyKind, BodyNote,Hand,PunchNote } from '../game/types';
import { at, round, type Analysis } from './analysis';
import { overlaps, type planPacing } from './pacing';
import { bodyKinds, type Settings, type Tuning } from './settings';

export const bodyLead = 0.38;
export const bodyRecovery = 0.32;
export const endOf = (note: BodyNote) => note.k === 'weave' ? note.t + 0.25 : bodyEnd(note);

export function planSquatPunches(bodies:readonly BodyNote[],punches:readonly PunchNote[],
  grid:Pick<Settings,'bpm'|'offset'>,tuning:Tuning['squatPunches'],random:()=>number,events:readonly number[]=[],allowGrid=true){
  const {chance,count:[min,max]}=tuning;
  if(!chance)return [];
  const period=60/grid.bpm;
  const gap=min===2?.225:.30;
  const step=period/4;
  const measured=events.slice().sort((a,b)=>a-b);
  const result:PunchNote[]=[];
  let nextPunch=0,nextEvent=0;
  for(const body of bodies){
    if(body.k!=='squat'||body.len<SQUAT_PUNCH_MIN_HOLD||random()>=chance)continue;
    const start=body.t+SQUAT_PUNCH_ENTRY,end=bodyEnd(body)-SQUAT_PUNCH_EXIT;
    while(punches[nextPunch]?.t<body.t)nextPunch++;
    const beats=new Map<number,boolean>();
    for(let i=Math.ceil((start-grid.offset)/step-1e-6);allowGrid&&grid.offset+i*step<=end+1e-9;i++){
      const time=round(grid.offset+i*step);
      if(inSquatPunchWindow(body,time))beats.set(time,false);
    }
    while(measured[nextEvent]<start-1e-9)nextEvent++;
    for(let i=nextEvent;measured[i]<=end+1e-9;i++)beats.set(measured[i],true);
    const times=[...beats.keys()].sort((a,b)=>a-b);
    // Work back from the end to reserve enough room for every selected strike.
    const latest:number[]=[];
    for(let i=times.length-1;i>=0&&latest.length<max;i--){
      if(!latest.length||latest.at(-1)!-times[i]>=gap-1e-6)latest.push(times[i]);
    }
    const length=Math.min(latest.length,min+Math.floor(random()*(max-min+1)));
    if(length<min)continue;
    let hand:Hand=punches[nextPunch-1]?.hand==='L'?'R':punches[nextPunch-1]?.hand==='R'?'L':random()<.5?'L':'R';
    const chosen:number[]=[];
    for(let i=0;i<length;i++){
      const ideal=length===1?(start+end)/2:start+(end-start)*i/(length-1);
      const cost=(time:number)=>Math.abs(time-ideal)-(beats.get(time) ? .10 : 0);
      const previous=chosen.at(-1)??-Infinity;
      const candidates=times.filter(time=>time>=previous+gap-1e-6&&time<=latest[length-1-i]);
      chosen.push(candidates.reduce((best,time)=>cost(time)<cost(best)?time:best));
    }
    for(const [i,t] of chosen.entries()){
      const hook=(chosen[i+2]??Infinity)-t>=.6-1e-6&&random()>=.55;
      result.push({k:'punch',t,b:(t-grid.offset)/period,hand,row:'low',
        dir:hook?(hand==='L'?'R':'L'):'F',col:0});
      hand=hand==='L'?'R':'L';
    }
  }
  return result;
}

export function planBodies(
  a: Analysis, s: Settings, p: Tuning, count: number, pace: ReturnType<typeof planPacing>, random: () => number,
) {
  const period = 60 / s.bpm;
  const time = (beat: number) => s.offset + beat * period;
  const beat = (t: number) => (t - s.offset) / period;
  const total = p.bodyMix.reduce((sum, weight) => sum + weight, 0);
  const oneKind = p.bodyMix.filter((weight) => weight > 0).length === 1;
  const quota = p.bodyMix.map((weight) => (count * weight) / total);
  const wanted = quota.map(Math.floor);
  const order = quota.map((x, i) => ({ i, remainder: x - wanted[i] })).sort((x, y) => y.remainder - x.remainder);
  for (let i = count - wanted.reduce((sum, n) => sum + n, 0); i > 0; i--) wanted[order[i - 1].i]++;

  const result: BodyNote[] = [];
  let lastSquatEnd = -Infinity;
  let lastLateral = -Infinity;
  let weaves = 0, steps = 0, streak = 0;
  const startRight = random() < 0.5;
  const first = Math.max(LEAD_IN_SECONDS, Math.min(8 * period, a.duration * 0.18));
  const last = a.duration - Math.min(5 * period, a.duration * 0.12);
  for (let slot = 0; slot < count; slot++) {
    const width = (last - first) / Math.max(1, count);
    const anchor = first + (slot + 0.5 + (random() - 0.5) * 0.45) * width;
    const previous = result.at(-1);
    const ranked = bodyKinds.map((kind, i) => ({ kind, i,
      score: wanted[i] / Math.max(1, quota[i]) + wanted[i] * 0.025 + random() * 0.46 }));
    ranked.sort((x, y) => y.score - x.score);

    let winner: { note: BodyNote; index: number } | undefined;
    for (const { kind, i } of ranked) {
      if (wanted[i] <= 0) continue;
      const maxRun = kind === 'step' ? p.stepMax : kind === 'weave' ? p.weaveMax : Infinity;
      const maxLen = Math.min(p.squatBeats[1], Math.floor((4 + 1e-6) / period));
      const minLen = Math.min(p.squatBeats[0], maxLen);
      const length = round(Math.max(period, (minLen + Math.floor(random() * (maxLen - minLen + 1))) * period));
      const from = Math.max(0, Math.ceil(beat(Math.max(first, anchor - Math.max(width * 0.9, 3 * period)))));
      const to = Math.floor(beat(Math.min(last, anchor + Math.max(width * 0.9, 3 * period))));
      let best = -Infinity;
      for (let b = from; b <= to; b++) {
        const t = round(time(b));
        if (t < first || (previous && t - endOf(previous) < bodyLead + bodyRecovery - 1e-6)) continue;
        if (previous?.k === kind && streak >= maxRun && (!oneKind || t - previous.t < 8 * period - 1e-6)) continue;
        if (kind === 'squat' && t - lastSquatEnd < p.squatGap - 1e-6) continue;
        if ((kind === 'step' || kind === 'weave') && t - lastLateral < p.weaveMs / 1000 - 1e-6) continue;
        const note = makeBody(kind, b, t);
        if (endOf(note) + bodyRecovery >= a.duration || pace.rests.some((rest) =>
          overlaps({ start: t - bodyLead, end: endOf(note) + bodyRecovery }, rest))) continue;
        const downbeat = (b + 1) % 8 === 0 ? 1.25 : b % 8 === 0 ? 0.85 : b % 2 === 0 ? 0.2 : 0;
        const motion = (kind === 'squat' ? -1 : 1) * (pace.weight(t) - 1) * 0.45;
        const pulse = at(kind === 'guard' ? a.onsetBands.mid : a.onsetBands.low, t / a.hopSeconds);
        const score = -Math.abs(t - anchor) / Math.max(1, width) + downbeat * 0.45 + motion + pulse * 0.12;
        if (score > best) { best = score; winner = { note, index: i }; }
      }
      if (winner) break;

      function makeBody(k: BodyKind, b: number, t: number): BodyNote {
        const pos = { b, t };
        if (k === 'squat') return { ...pos, k, len: length };
        if (k === 'guard') return { ...pos, k, count: 4, interval: round(period / 2) };
        if (k === 'step') return { ...pos, k, side: (steps % 2 === 0) === startRight ? 'R' : 'L' };
        return { ...pos, k, dir: (weaves % 2 === 0) === startRight ? 'LR' : 'RL' };
      }
    }
    if (!winner) continue;
    const { note, index } = winner;
    wanted[index]--;
    streak = previous?.k === note.k && (!oneKind || note.t - previous.t < 8 * period - 1e-6) ? streak + 1 : 1;
    if (note.k === 'squat') lastSquatEnd = endOf(note);
    if (note.k === 'step' || note.k === 'weave') lastLateral = note.t;
    if (note.k === 'step') steps++;
    if (note.k === 'weave') weaves++;
    result.push(note);
  }
  return result;
}
