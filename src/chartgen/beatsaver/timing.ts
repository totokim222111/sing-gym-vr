import type { AudioData, BpmEvent } from './format';

/**
 * Map beats to audio seconds. BPM changes come from the difficulty (v2 `_events`
 * type 100 or `_BPMChanges`, v3 `bpmEvents`) or from v4 `Audio.dat` regions.
 * A positive v2 `_songTimeOffset` delays the audio against the map, so it is
 * subtracted from map time.
 */
export function beatClock(bpm: number, songTimeOffset: number, events: readonly BpmEvent[], audio?: AudioData) {
  if (audio && !events.length) {
    const { frequency, regions } = audio;
    return (beat: number) => {
      let r = regions[0];
      if (beat < r.startBeat) return r.startSample / frequency - ((r.startBeat - beat) * 60) / bpm - songTimeOffset;
      for (const next of regions) if (next.startBeat <= beat) r = next;
      const rate = (r.endSample - r.startSample) / (r.endBeat - r.startBeat);
      return (r.startSample + (beat - r.startBeat) * rate) / frequency - songTimeOffset;
    };
  }
  const changes: { beat: number; bpm: number; time: number }[] = [{ beat: 0, bpm, time: 0 }];
  for (const e of [...events].sort((a, b) => a.beat - b.beat)) {
    const last = changes.at(-1)!;
    const time = last.time + ((e.beat - last.beat) * 60) / last.bpm;
    if (e.beat === last.beat) changes[changes.length - 1] = { ...last, bpm: e.bpm };
    else changes.push({ beat: e.beat, bpm: e.bpm, time });
  }
  return (beat: number) => {
    let c = changes[0];
    for (const next of changes) if (next.beat <= beat) c = next;
    return c.time + ((beat - c.beat) * 60) / c.bpm - songTimeOffset;
  };
}

/** Musical weight of a beat position: 0 on the beat, larger for finer subdivisions. */
export function subdivision(beat: number) {
  for (const [rank, n] of [1, 2, 3, 4, 6, 8, 12, 16, 24, 32].entries()) {
    const scaled = beat * n;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-3 * n) return rank;
  }
  return 10;
}
