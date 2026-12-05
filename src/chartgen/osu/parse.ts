import { MapError } from '../beatsaver/zip';

/**
 * osu! beatmap text (`.osu`, format v3–v14), read into what the arrangement needs:
 * General, Metadata, Difficulty, break events, timing points and hit objects.
 * Storyboard, video and background events, colours and editor settings are not read.
 * Field layout: https://osu.ppy.sh/wiki/en/Client/File_formats/osu_%28file_format%29
 */

/** 0 osu!standard, 1 osu!taiko, 2 osu!catch, 3 osu!mania. */
export type OsuMode = 0 | 1 | 2 | 3;
export const modeNames: Record<OsuMode, string> = { 0: 'osu!', 1: 'osu!taiko', 2: 'osu!catch', 3: 'osu!mania' };

export interface OsuTimingPoint {
  /** Milliseconds from the start of the audio. */
  time: number;
  /** Uninherited: milliseconds per beat. Inherited: negative slider-velocity percentage. */
  beatLength: number;
  meter: number;
  uninherited: boolean;
  kiai: boolean;
}

/** Hitsound bits on an object or a slider edge. */
export const hitSounds = { whistle: 2, finish: 4, clap: 8 } as const;

export interface OsuObject {
  x: number;
  y: number;
  /** Milliseconds from the start of the audio. */
  time: number;
  kind: 'circle' | 'slider' | 'spinner' | 'hold';
  newCombo: boolean;
  /** Hitsound of the object (a slider's whole-object sound). */
  hitSound: number;
  /** Hitsound on the head: a slider's first edge sound when the line has edge sounds. */
  headSound: number;
  /** Slider (from its pixel length), spinner and hold end (ms). */
  endTime: number;
  /** Where the object ends on the playfield (a slider's tail after its last slide). */
  endX: number;
  endY: number;
  /** The uninherited point in force: beat length (ms) and beats since that point (the local beat). */
  beatLength: number;
  localBeat: number;
  meter: number;
  kiai: boolean;
}

export interface OsuBeatmap {
  version: number;
  bom: boolean;
  mode: OsuMode;
  audioFilename: string;
  /** Milliseconds of silence osu! adds before the audio; not added to any time. */
  audioLeadIn: number;
  /** Milliseconds, −1 when unset. */
  previewTime: number;
  title: string;
  titleUnicode: string;
  artist: string;
  artistUnicode: string;
  creator: string;
  /** Difficulty name. */
  difficultyName: string;
  beatmapId: number;
  /** BeatmapSetID, or −1 when the file has none. */
  setId: number;
  /** osu!mania: key count. */
  circleSize: number;
  sliderMultiplier: number;
  breaks: { start: number; end: number }[];
  timing: OsuTimingPoint[];
  objects: OsuObject[];
}

/** Largest `.osu` text we parse (the biggest of the 77 studied files is under 300 KiB). */
export const maxOsuBytes = 4 * 1024 * 1024;
const maxObjects = 60_000;

const num = (s: string | undefined, fallback = 0) => {
  const v = Number(s);
  return s !== undefined && s.trim() !== '' && Number.isFinite(v) ? v : fallback;
};

/** Parse one `.osu` file. Throws a `MapError` the player can read when it is not a beatmap. */
export function parseOsu(input: string | Uint8Array): OsuBeatmap {
  let text = typeof input === 'string' ? input : new TextDecoder().decode(input);
  const bom = text.charCodeAt(0) === 0xfeff;
  if (bom) text = text.slice(1);
  const lines = text.split(/\r?\n/);
  const head = lines[0]?.trim().match(/^osu file format v(\d+)$/);
  if (!head) throw new MapError('osu! 채보 파일이 아니에요.');
  const sections: Record<string, string[]> = {};
  let current = '';
  for (const raw of lines.slice(1)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const section = line.match(/^\[(.+)\]$/);
    if (section) {
      current = section[1];
      sections[current] ??= [];
      continue;
    }
    if (current) sections[current].push(line);
  }
  const pairs = (name: string) => {
    const out: Record<string, string> = {};
    for (const l of sections[name] ?? []) {
      const i = l.indexOf(':');
      if (i > 0) out[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
    return out;
  };
  const general = pairs('General'),
    metadata = pairs('Metadata'),
    difficulty = pairs('Difficulty');
  const mode = num(general.Mode, 0);
  if (![0, 1, 2, 3].includes(mode)) throw new MapError('알 수 없는 osu! 모드예요.');

  const timing: OsuTimingPoint[] = [];
  for (const l of sections.TimingPoints ?? []) {
    const p = l.split(',');
    if (p.length < 2) continue;
    const beatLength = num(p[1], NaN);
    if (!Number.isFinite(beatLength)) continue;
    // v3–v5 lines carry only time and beat length: a positive beat length is uninherited.
    const uninherited = (p.length > 6 ? p[6].trim() === '1' : beatLength > 0) && beatLength > 0;
    timing.push({ time: num(p[0]), beatLength, meter: Math.max(1, Math.round(num(p[2], 4))) || 4, uninherited, kiai: (num(p[7], 0) & 1) === 1 });
  }
  // At one time, the uninherited point applies first.
  timing.sort((a, b) => a.time - b.time || Number(b.uninherited) - Number(a.uninherited));
  const red = timing.filter((t) => t.uninherited);
  if (!red.length) throw new MapError('osu! 채보에 박자 정보(빨간 타이밍 포인트)가 없어요.');

  const breaks: OsuBeatmap['breaks'] = [];
  for (const l of sections.Events ?? []) {
    const p = l.split(',');
    if (p[0] === '2' || p[0] === 'Break') breaks.push({ start: num(p[1]), end: num(p[2]) });
  }

  const sliderMultiplier = num(difficulty.SliderMultiplier, 1.4) || 1.4;
  /** The points in force at a time: uninherited (the first also covers earlier times), slider velocity and kiai. */
  const at = (time: number) => {
    let r = red[0],
      sv = 1,
      kiai = false;
    for (const t of timing) {
      if (t.time > time + 1e-6) break;
      kiai = t.kiai;
      if (t.uninherited) {
        r = t;
        sv = 1;
      } else sv = Math.min(10, Math.max(0.1, -100 / t.beatLength));
    }
    return { r, sv, kiai };
  };
  const map: OsuBeatmap = {
    version: Number(head[1]),
    bom,
    mode: mode as OsuMode,
    audioFilename: general.AudioFilename ?? '',
    audioLeadIn: num(general.AudioLeadIn, 0),
    previewTime: num(general.PreviewTime, -1),
    title: metadata.Title ?? '',
    titleUnicode: metadata.TitleUnicode ?? '',
    artist: metadata.Artist ?? '',
    artistUnicode: metadata.ArtistUnicode ?? '',
    creator: metadata.Creator ?? '',
    difficultyName: metadata.Version ?? '',
    beatmapId: num(metadata.BeatmapID, -1),
    setId: num(metadata.BeatmapSetID, -1),
    circleSize: num(difficulty.CircleSize, 5),
    sliderMultiplier,
    breaks,
    timing,
    objects: [],
  };
  for (const l of sections.HitObjects ?? []) {
    const p = l.split(',');
    if (p.length < 4) continue;
    const x = num(p[0]),
      y = num(p[1]),
      time = num(p[2], NaN),
      type = num(p[3]),
      hitSound = num(p[4], 0);
    if (!Number.isFinite(time)) continue;
    const kind: OsuObject['kind'] = type & 2 ? 'slider' : type & 8 ? 'spinner' : type & 128 ? 'hold' : 'circle';
    const { r, sv, kiai } = at(time);
    const o: OsuObject = {
      x, y, time, kind, newCombo: (type & 4) !== 0, hitSound, headSound: hitSound, endTime: time, endX: x, endY: y,
      beatLength: r.beatLength, localBeat: (time - r.time) / r.beatLength, meter: r.meter, kiai,
    };
    if (kind === 'slider') {
      // x,y,time,type,hitSound,curveType|points,slides,length[,edgeSounds,edgeSets,hitSample]
      const [curveType = 'L', ...points] = (p[5] ?? 'L').split('|');
      const curve = points.map((s) => s.split(':').map((v) => num(v)) as [number, number]).filter((q) => q.length === 2);
      const slides = Math.max(1, Math.round(num(p[6], 1)));
      const length = Math.max(0, num(p[7], 0));
      const edges = p[8] ? p[8].split('|').map((s) => num(s, 0)) : [];
      if (edges.length) o.headSound = edges[0];
      // One slide lasts length / (SliderMultiplier × 100 × SV) beats.
      const span = (length / (sliderMultiplier * 100 * sv)) * r.beatLength;
      o.endTime = time + span * slides;
      const tail = slides % 2 === 1 ? sliderEnd([x, y], curve, curveType, length) : [x, y];
      [o.endX, o.endY] = tail;
    } else if (kind === 'spinner') o.endTime = Math.max(time, num(p[5], time));
    else if (kind === 'hold') o.endTime = Math.max(time, num((p[5] ?? '').split(':')[0], time));
    map.objects.push(o);
    if (map.objects.length > maxObjects) throw new MapError('osu! 채보의 오브젝트가 너무 많아요.');
  }
  map.objects.sort((a, b) => a.time - b.time);
  return map;
}

/**
 * The song's timing in our terms: the BPM of the uninherited point that covers the most time
 * (folded into 40–300 by octaves) and the first beat of that point, brought within one beat of 0.
 */
export function osuTiming(map: OsuBeatmap) {
  const red = map.timing.filter((t) => t.uninherited);
  const end = Math.max(...map.objects.map((o) => o.endTime), red.at(-1)!.time);
  const cover = new Map<OsuTimingPoint, number>();
  red.forEach((r, i) => cover.set(r, Math.max(0, (i + 1 < red.length ? red[i + 1].time : end) - r.time)));
  // Ties go to the earlier point.
  const main = red.reduce((a, b) => ((cover.get(b) ?? 0) > (cover.get(a) ?? 0) + 1e-9 ? b : a));
  let bpm = 60000 / main.beatLength;
  const raw = bpm;
  while (bpm > 300) bpm /= 2;
  while (bpm < 40) bpm *= 2;
  const period = 60 / bpm;
  const offset = ((((main.time / 1000) % period) + period) % period);
  const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
  return { bpm: round6(bpm), offset: round6(offset >= period - 1e-6 ? 0 : offset), folded: Math.abs(bpm - raw) > 1e-9, changes: red.length };
}

// ---- slider tails (only the end point is used: the movement into the next object) ---------------

type P = [number, number];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function bezier(points: P[], steps = 32): P[] {
  const out: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let pts = points.slice();
    while (pts.length > 1) pts = pts.slice(1).map((q, k) => [pts[k][0] + (q[0] - pts[k][0]) * t, pts[k][1] + (q[1] - pts[k][1]) * t]);
    out.push(pts[0]);
  }
  return out;
}
function arc(a: P, b: P, c: P): P[] | undefined {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-6) return undefined;
  const sq = (p: P) => p[0] * p[0] + p[1] * p[1];
  const ux = (sq(a) * (b[1] - c[1]) + sq(b) * (c[1] - a[1]) + sq(c) * (a[1] - b[1])) / d;
  const uy = (sq(a) * (c[0] - b[0]) + sq(b) * (a[0] - c[0]) + sq(c) * (b[0] - a[0])) / d;
  const radius = Math.hypot(a[0] - ux, a[1] - uy);
  const t0 = Math.atan2(a[1] - uy, a[0] - ux);
  let t2 = Math.atan2(c[1] - uy, c[0] - ux);
  if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) while (t2 > t0) t2 -= 2 * Math.PI;
  else while (t2 < t0) t2 += 2 * Math.PI;
  return Array.from({ length: 49 }, (_, i) => {
    const t = t0 + ((t2 - t0) * i) / 48;
    return [ux + radius * Math.cos(t), uy + radius * Math.sin(t)] as P;
  });
}
function catmull(points: P[]): P[] {
  const out: P[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] ?? p2;
    for (let s = 0; s <= 16; s++) {
      const t = s / 16, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)) as P);
    }
  }
  return out;
}
/** Follow the slider curve (B Bézier, P circular arc, L linear, C Catmull) to its pixel length. */
export function sliderEnd(start: P, curve: P[], type: string, length: number): P {
  const pts: P[] = [start, ...curve];
  if (pts.length < 2) return start;
  let poly: P[] = [];
  if (type === 'P' && pts.length === 3) poly = arc(pts[0], pts[1], pts[2]) ?? pts;
  else if (type === 'C') poly = catmull(pts);
  else if (type === 'L') poly = pts;
  else {
    // Bézier: a repeated point starts a new segment.
    let segment: P[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      segment.push(pts[i]);
      const repeat = i < pts.length - 1 && pts[i][0] === pts[i + 1][0] && pts[i][1] === pts[i + 1][1];
      if (repeat || i === pts.length - 1) {
        poly.push(...(segment.length === 2 ? segment : bezier(segment)));
        segment = [pts[i]];
        if (repeat) i++;
      }
    }
  }
  let left = length;
  for (let i = 1; i < poly.length; i++) {
    const d = dist(poly[i - 1], poly[i]);
    if (d >= left) {
      const f = d ? left / d : 0;
      return [poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * f, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * f];
    }
    left -= d;
  }
  // A path shorter than the length continues straight.
  const a = poly[poly.length - 2] ?? poly[0], b = poly[poly.length - 1];
  const d = dist(a, b);
  return d ? [b[0] + ((b[0] - a[0]) / d) * left, b[1] + ((b[1] - a[1]) / d) * left] : b;
}
