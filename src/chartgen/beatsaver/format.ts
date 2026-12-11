import { MapError, readJson, type MapArchive } from './zip';

/**
 * Beat Saber map files, read into one shape for schema v2, v3 and v4.
 * Field names follow https://bsmg.wiki/mapping/map-format (Info, Audio, Beatmap).
 */
export interface InfoDifficulty {
  characteristic: string;
  /** Easy, Normal, Hard, Expert or ExpertPlus. */
  difficulty: string;
  rank: number;
  filename: string;
  lightshowFilename?: string;
  requirements: string[];
  mappers: string[];
}
export interface MapInfo {
  format: 2 | 4;
  songName: string;
  songSubName: string;
  songAuthorName: string;
  levelAuthorName: string;
  bpm: number;
  /** v2 `_songTimeOffset` in seconds (deprecated, absent in v4). */
  songTimeOffset: number;
  songFilename: string;
  audioDataFilename?: string;
  difficulties: InfoDifficulty[];
}
export interface SourceNote {
  beat: number;
  /** Lane 0–3, left to right. */
  x: number;
  /** Layer 0–2, bottom to top. */
  y: number;
  /** 0 left saber, 1 right saber. */
  color: 0 | 1;
  /** 0 up, 1 down, 2 left, 3 right, 4 up-left, 5 up-right, 6 down-left, 7 down-right, 8 any. */
  dir: number;
  from: 'note' | 'arc' | 'chain';
}
export interface SourceWall {
  beat: number;
  /** In beats. */
  duration: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
/**
 * A colour note as written, with the extension data the approximate import of
 * Noodle Extensions and Mapping Extensions difficulties needs (see `approx.ts`).
 * Lane, layer and direction keep their raw values (Mapping Extensions precision included).
 */
export interface RawNote {
  beat: number;
  x: number;
  y: number;
  color: number;
  dir: number;
  from: SourceNote['from'];
  /** Noodle: v2 `_fake` or `_interactable: false`, v3 `uninteractable`. */
  fake?: boolean;
  /** Noodle custom coordinates [x, y]: x = lane − 2, y = layer. */
  position?: readonly [number, number];
  /** Noodle v2 `_cutDirection` custom data: degrees, 0 a down cut, positive toward a right cut. */
  angle?: number;
  /** v3 and v4 angle offset `a` in degrees (same sense as `angle`). */
  offset?: number;
}
export interface BpmEvent {
  beat: number;
  bpm: number;
}
export interface AudioRegion {
  startSample: number;
  endSample: number;
  startBeat: number;
  endBeat: number;
}
export interface AudioData {
  frequency: number;
  regions: AudioRegion[];
}
export interface SourceDifficulty {
  format: 2 | 3 | 4;
  notes: SourceNote[];
  bombs: number;
  walls: SourceWall[];
  bpmEvents: BpmEvent[];
  /** Notes placed off the 4 × 3 grid or with an unknown direction (extension maps). */
  offGrid: number;
  /** Chain links after each chain head (slice count − 1); only the head is a note. */
  chainLinks?: number;
  /**
   * v2 `_customData._BPMChanges`: editor grid only. Note beats in such maps are already
   * song-BPM beats (checked against the audio onsets of map 2e3a2), so they do not move notes.
   */
  editorBpmChanges?: BpmEvent[];
  /** Every colour note as written (extension data kept), for the approximate import. */
  raw?: RawNote[];
  /** Noodle fake notes kept in their own arrays (v3 `customData.fakeColorNotes`, `fakeBurstSliders`). */
  fakeNotes?: number;
  /** Indices into `walls` of walls an extension changes: fake, uninteractable, custom position or size, precision lanes. */
  customWalls?: number[];
}

type Json = Record<string, unknown>;
const object = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(object) : []);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 80)) : []);
const ranks: Record<string, number> = { Easy: 1, Normal: 3, Hard: 5, Expert: 7, ExpertPlus: 9 };

export function parseInfo(value: unknown): MapInfo {
  const info = object(value);
  const v4 = typeof info.version === 'string' && /^4\./.test(info.version);
  if (v4) {
    const song = object(info.song),
      audio = object(info.audio);
    const difficulties = list(info.difficultyBeatmaps).map((d) => {
      const authors = object(d.beatmapAuthors);
      const custom = object(d.customData);
      return {
        characteristic: text(d.characteristic, 40),
        difficulty: text(d.difficulty, 40),
        rank: ranks[text(d.difficulty, 40)] ?? 0,
        filename: text(d.beatmapDataFilename),
        lightshowFilename: text(d.lightshowDataFilename) || undefined,
        requirements: strings(custom.requirements ?? custom._requirements),
        mappers: strings(authors.mappers),
      };
    });
    return {
      format: 4,
      songName: text(song.title),
      songSubName: text(song.subTitle),
      songAuthorName: text(song.author),
      levelAuthorName: [...new Set(difficulties.flatMap((d) => d.mappers))].join(', ').slice(0, 200),
      bpm: num(audio.bpm),
      songTimeOffset: 0,
      songFilename: text(audio.songFilename),
      audioDataFilename: text(audio.audioDataFilename) || undefined,
      difficulties,
    };
  }
  if (typeof info._version !== 'string' && info._songName === undefined)
    throw new MapError('Info.dat 형식을 알 수 없어요.');
  return {
    format: 2,
    songName: text(info._songName),
    songSubName: text(info._songSubName),
    songAuthorName: text(info._songAuthorName),
    levelAuthorName: text(info._levelAuthorName),
    bpm: num(info._beatsPerMinute),
    songTimeOffset: num(info._songTimeOffset),
    songFilename: text(info._songFilename),
    difficulties: list(info._difficultyBeatmapSets).flatMap((set) =>
      list(set._difficultyBeatmaps).map((d) => ({
        characteristic: text(set._beatmapCharacteristicName, 40),
        difficulty: text(d._difficulty, 40),
        rank: num(d._difficultyRank, ranks[text(d._difficulty, 40)] ?? 0),
        filename: text(d._beatmapFilename),
        requirements: strings(object(d._customData)._requirements),
        mappers: [],
      })),
    ),
  };
}

export function parseAudioData(value: unknown): AudioData | undefined {
  const data = object(value);
  const v4 = Array.isArray(data.bpmData);
  const frequency = num(v4 ? data.songFrequency : data._songFrequency);
  const regions = (v4 ? list(data.bpmData) : list(data._regions))
    .map((r) => ({
      startSample: num(v4 ? r.si : r._startSampleIndex, NaN),
      endSample: num(v4 ? r.ei : r._endSampleIndex, NaN),
      startBeat: num(v4 ? r.sb : r._startBeat, NaN),
      endBeat: num(v4 ? r.eb : r._endBeat, NaN),
    }))
    .filter((r) => Object.values(r).every(Number.isFinite) && r.endSample > r.startSample && r.endBeat > r.startBeat)
    .sort((a, b) => a.startBeat - b.startBeat);
  return frequency > 0 && regions.length ? { frequency, regions } : undefined;
}

/** v2 writes every field; v3 and v4 editors leave out zero values, which the game reads as 0. */
function note(beat: unknown, x: unknown, y: unknown, color: unknown, dir: unknown, from: SourceNote['from'], missing = NaN) {
  return { beat: num(beat, missing), x: num(x, missing), y: num(y, missing), color: num(color, missing), dir: num(dir, missing), from };
}
const pair = (v: unknown): readonly [number, number] | undefined =>
  Array.isArray(v) && v.length >= 2 && v.slice(0, 2).every((n) => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1]] : undefined;
const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** The extension data of one object's custom data (v2 names start with `_`). */
function extension(custom: Json, v2: boolean) {
  const k = (name: string) => custom[v2 ? '_' + name : name];
  return {
    fake: v2 ? custom._fake === true || custom._interactable === false : custom.uninteractable === true,
    position: pair(v2 ? custom._position : custom.coordinates),
    angle: v2 ? finite(custom._cutDirection) : undefined,
    resized: pair(k('scale')) !== undefined || Array.isArray(k('size')),
  };
}

export function parseDifficulty(value: unknown): SourceDifficulty {
  const map = object(value);
  const raw: (ReturnType<typeof note> & Omit<RawNote, keyof SourceNote>)[] = [];
  const walls: (SourceWall & { custom?: boolean })[] = [];
  const bpmEvents: BpmEvent[] = [];
  let bombs = 0,
    chainLinks = 0,
    fakeNotes = 0,
    editorBpmChanges: BpmEvent[] = [],
    format: SourceDifficulty['format'];
  // Extension data of one object: Noodle fields and Mapping Extensions precision values.
  const add = (n: ReturnType<typeof note>, custom: unknown, v2: boolean, offset?: unknown) => {
    const e = extension(object(custom), v2);
    raw.push({ ...n, ...(e.fake && { fake: true }), ...(e.position && { position: e.position }),
      ...(e.angle !== undefined && { angle: e.angle }), ...(finite(offset) && { offset: finite(offset) }) });
  };
  const precise = (v: number) => Math.abs(v) >= 1000;
  const wall = (w: SourceWall, custom: unknown, v2: boolean) => {
    const e = extension(object(custom), v2);
    walls.push({ ...w, ...((e.fake || e.position || e.resized || precise(w.x) || precise(w.w) || precise(w.y) || precise(w.h)) && { custom: true }) });
  };
  if (Array.isArray(map.colorNotesData) || (typeof map.version === 'string' && /^4\./.test(map.version))) {
    format = 4;
    const data = list(map.colorNotesData);
    for (const n of list(map.colorNotes)) {
      const d = data[num(n.i)];
      if (d) add(note(n.b, d.x, d.y, d.c, d.d, 'note', 0), d.customData, false, d.a);
    }
    for (const a of list(map.arcs)) {
      const head = data[num(a.hi)],
        tail = data[num(a.ti)];
      if (head) add(note(a.hb, head.x, head.y, head.c, head.d, 'arc', 0), head.customData, false, head.a);
      if (tail) add(note(a.tb, tail.x, tail.y, tail.c, tail.d, 'arc', 0), tail.customData, false, tail.a);
    }
    const chainsData = list(map.chainsData);
    for (const c of list(map.chains)) {
      const head = data[num(c.i)];
      if (head) add(note(c.hb, head.x, head.y, head.c, head.d, 'chain', 0), head.customData, false, head.a);
      chainLinks += Math.max(0, num(chainsData[num(c.ci)]?.c) - 1);
    }
    bombs = list(map.bombNotes).length;
    const obstacles = list(map.obstaclesData);
    for (const o of list(map.obstacles)) {
      const d = obstacles[num(o.i)];
      if (d) wall({ beat: num(o.b, NaN), duration: num(d.d), x: num(d.x), y: num(d.y), w: num(d.w), h: num(d.h) }, d.customData, false);
    }
    const custom = object(map.customData);
    fakeNotes = list(custom.fakeColorNotes).length + list(custom.fakeBurstSliders).length + list(custom.fakeChains).length;
  } else if (typeof map.version === 'string' || Array.isArray(map.colorNotes)) {
    format = 3;
    for (const n of list(map.colorNotes)) add(note(n.b, n.x, n.y, n.c, n.d, 'note', 0), n.customData, false, n.a);
    for (const s of list(map.sliders)) {
      const custom = object(s.customData);
      add(note(s.b, s.x, s.y, s.c, s.d, 'arc', 0), custom, false);
      add(note(s.tb, s.tx, s.ty, s.c, s.tc, 'arc', 0), { ...custom, coordinates: custom.tailCoordinates }, false);
    }
    for (const s of list(map.burstSliders)) {
      add(note(s.b, s.x, s.y, s.c, s.d, 'chain', 0), s.customData, false);
      chainLinks += Math.max(0, num(s.sc) - 1);
    }
    bombs = list(map.bombNotes).length;
    for (const o of list(map.obstacles))
      wall({ beat: num(o.b, NaN), duration: num(o.d), x: num(o.x), y: num(o.y), w: num(o.w), h: num(o.h) }, o.customData, false);
    for (const e of list(map.bpmEvents)) bpmEvents.push({ beat: num(e.b, NaN), bpm: num(e.m, NaN) });
    const custom = object(map.customData);
    fakeNotes = list(custom.fakeColorNotes).length + list(custom.fakeBurstSliders).length;
  } else if (Array.isArray(map._notes)) {
    format = 2;
    for (const n of list(map._notes)) {
      if (n._type === 3) bombs++;
      else add(note(n._time, n._lineIndex, n._lineLayer, n._type, n._cutDirection, 'note'), n._customData, true);
    }
    for (const o of list(map._obstacles)) {
      const type = num(o._type);
      const layered = typeof o._lineLayer === 'number' && typeof o._height === 'number';
      const [y, h] = layered ? [num(o._lineLayer), num(o._height)] : type === 1 ? [2, 3] : type === 0 ? [0, 5] : [NaN, NaN];
      wall({ beat: num(o._time, NaN), duration: num(o._duration), x: num(o._lineIndex), y, w: num(o._width), h }, o._customData, true);
    }
    for (const e of list(map._events))
      if (e._type === 100) bpmEvents.push({ beat: num(e._time, NaN), bpm: num(e._floatValue, NaN) });
    const custom = object(map._customData);
    editorBpmChanges = list(custom._BPMChanges ?? custom._bpmChanges).map((e) => ({ beat: num(e._time, NaN), bpm: num(e._BPM ?? e._bpm, NaN) }))
      .filter((e) => Number.isFinite(e.beat) && e.beat >= 0 && e.bpm > 0);
  } else throw new MapError('난이도 파일 형식을 알 수 없어요.');
  let offGrid = 0;
  const notes: SourceNote[] = [];
  const kept: RawNote[] = [];
  for (const n of raw) {
    if (!Number.isFinite(n.beat) || n.beat < 0 || (n.color !== 0 && n.color !== 1)) continue;
    kept.push(n as RawNote);
    if (![0, 1, 2, 3].includes(n.x) || ![0, 1, 2].includes(n.y) || !Number.isInteger(n.dir) || n.dir < 0 || n.dir > 8) {
      offGrid++;
      continue;
    }
    notes.push({ beat: n.beat, x: n.x, y: n.y, color: n.color as 0 | 1, dir: n.dir, from: n.from });
  }
  const shaped = walls.filter((w) => [w.beat, w.duration, w.x, w.y, w.w, w.h].every(Number.isFinite));
  const customWalls = shaped.flatMap((w, i) => (w.custom ? [i] : []));
  return {
    format,
    notes,
    bombs,
    walls: shaped.map(({ custom: _, ...w }) => w),
    bpmEvents: bpmEvents.filter((e) => Number.isFinite(e.beat) && e.beat >= 0 && e.bpm > 0),
    offGrid,
    ...(chainLinks && { chainLinks }),
    ...(editorBpmChanges.length && { editorBpmChanges }),
    raw: kept,
    ...(fakeNotes && { fakeNotes }),
    ...(customWalls.length && { customWalls }),
  };
}

export interface MapFiles {
  info: MapInfo;
  audio: Uint8Array;
  audioData?: AudioData;
  difficulties: { meta: InfoDifficulty; data?: SourceDifficulty; skipped?: string }[];
}

/** Read a map archive by the names its Info.dat gives. */
export function readMapFiles(archive: MapArchive): MapFiles {
  const info = parseInfo(readJson(archive, 'Info.dat', 'Info.dat'));
  if (!(info.bpm > 0 && info.bpm <= 1000)) throw new MapError('맵의 BPM을 읽지 못했어요.');
  if (!info.songFilename) throw new MapError('맵에 음원 이름이 없어요.');
  const audio = archive.read(info.songFilename);
  if (!audio) throw new MapError('맵에 음원 파일이 없어요.');
  if (String.fromCharCode(...audio.subarray(0, 4)) !== 'OggS')
    throw new MapError('맵 음원이 Ogg Vorbis 형식이 아니에요.');
  let audioData: AudioData | undefined;
  if (info.audioDataFilename) {
    try {
      audioData = parseAudioData(readJson(archive, info.audioDataFilename, '오디오 정보'));
    } catch (e) {
      if (!(e instanceof MapError)) throw e;
    }
  }
  const difficulties = info.difficulties.map((meta) => {
    try {
      return { meta, data: parseDifficulty(readJson(archive, meta.filename, '난이도')) };
    } catch (e) {
      if (!(e instanceof MapError)) throw e;
      return { meta, skipped: e.message };
    }
  });
  return { info, audio, audioData, difficulties };
}

/** v4 includes AudioData and each paired lightshow, even when several difficulties share it. */
export async function mapHash(archive: MapArchive, info: MapInfo) {
  const files = ['Info.dat', info.format === 4 && info.audioDataFilename,
    ...info.difficulties.flatMap((d) => [d.filename, d.lightshowFilename])].filter((name): name is string => !!name);
  const total = files.reduce((n, name) => n + (archive.size(name) ?? 0), 0);
  if (total > 128 * 1024 * 1024) throw new MapError('맵의 채보와 조명 데이터가 너무 커요.');
  const all = new Uint8Array(total);
  let at = 0;
  for (const name of files) {
    const p = archive.read(name);
    if (!p) continue;
    all.set(p, at);
    at += p.length;
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all.subarray(0, at)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}
