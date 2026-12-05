import { audioName, songId } from '../../songs/format';
import { MapError, openMapArchive, type ArchiveTexts, type MapArchive } from '../beatsaver/zip';
import { modeNames, maxOsuBytes, osuTiming, parseOsu, type OsuBeatmap, type OsuMode } from './parse';

export const oszTexts: ArchiveTexts = {
  empty: '빈 파일이에요. osu! 비트맵(.osz)을 선택해 주세요.',
  tooBig: '.osz 파일이 너무 커요. 256 MiB 이하만 열 수 있어요.',
  notZip: '.osz 파일이 아니에요. osu! 비트맵(.osz)을 선택해 주세요.',
  unreadable: '.osz 파일을 읽지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.',
  entryTooBig: '.osz 안의 파일이 너무 커요.',
};
/** Most `.osu` difficulties read from one set. */
export const maxOsuFiles = 64;

export interface OsuDifficultyFile {
  /** Entry name inside the archive (a lookup key only, never a path). */
  file: string;
  map?: OsuBeatmap;
  /** Why the file could not be read. */
  error?: string;
}
export interface OpenedOsu {
  difficulties: OsuDifficultyFile[];
  /** The audio the chosen difficulties name. */
  audio: Uint8Array;
  audioName: string;
  /** File extension of the audio, lower case (mp3, ogg, wav …). */
  audioExtension: string;
  /**
   * How the archive entry was found: by the name `AudioFilename` gives, by that name after re-reading a
   * non-UTF-8 entry name (UTF-8 or Shift-JIS bytes stored without the zip's UTF-8 flag), or by fallback
   * to the archive's only (or largest) audio entry when no name matched.
   */
  audioMatch: 'name' | 'decoded' | 'fallback';
  /** The archive entry the audio was read from (a lookup key only). */
  audioEntry: string;
  song: {
    id: string;
    /** BeatmapSetID as text, or '' when the set has none. */
    setId: string;
    /** Short content hash of the `.osu` texts (names the song when the set id is missing). */
    hash: string;
    title: string;
    artist: string;
    mapper: string;
    bpm: number;
    offset: number;
    folded: boolean;
    /** PreviewTime in seconds, when the set gives one. */
    preview?: number;
  };
}

/** Is this archive an osu! set (it holds `.osu` files) rather than a BeatSaver map (Info.dat)? Decided by content, not file name. */
export function archiveKind(bytes: Uint8Array): 'osu' | 'beatsaver' {
  const archive = openMapArchive(bytes, oszTexts);
  if (archive.names.some((n) => /(^|[\\/])info\.dat$/i.test(n))) return 'beatsaver';
  if (archive.names.some((n) => /\.osu$/i.test(n))) return 'osu';
  throw new MapError('BeatSaver 맵(Info.dat)도 osu! 비트맵(.osu)도 들어 있지 않아요.');
}

async function shortHash(texts: Uint8Array[]) {
  const total = texts.reduce((n, t) => n + t.length, 0);
  const all = new Uint8Array(total);
  let at = 0;
  for (const t of texts) {
    all.set(t, at);
    at += t.length;
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 10);
}

const key = (name: string) => name.trim().toLowerCase();
/** Difficulties the importer can use for at least one mode. */
const usableMode = (mode: OsuMode) => mode === 0 || mode === 1;

/**
 * Open an untrusted `.osz` in memory: only the `.osu` texts and the one audio file they name are
 * inflated (size caps from `zip.ts`); backgrounds, video, storyboards and hitsounds are never read.
 */
export async function openOsz(bytes: Uint8Array): Promise<OpenedOsu> {
  const archive: MapArchive = openMapArchive(bytes, oszTexts);
  const files = archive.names.filter((n) => /\.osu$/i.test(n)).sort((a, b) => a.localeCompare(b));
  if (!files.length) throw new MapError('.osz 안에 osu! 채보(.osu)가 없어요.');
  if (files.length > maxOsuFiles) throw new MapError(`.osz 안의 채보가 너무 많아요. ${maxOsuFiles}개까지 읽어요.`);
  const texts: Uint8Array[] = [];
  const difficulties: OsuDifficultyFile[] = files.map((file) => {
    try {
      const data = archive.read(file, maxOsuBytes)!;
      texts.push(data);
      return { file, map: parseOsu(data) };
    } catch (e) {
      return { file, error: e instanceof MapError ? e.message : '채보를 읽지 못함' };
    }
  });
  const hash = await shortHash(texts);
  const described = describeSet(difficulties, hash);
  const found = findAudio(archive, described.audioName);
  if (!found) throw new MapError(`.osz 안에 음원 파일이 없어요 · ${described.audioName.slice(0, 80)}`);
  const audio = archive.read(found.entry);
  if (!audio?.length) throw new MapError(`.osz 안의 음원 파일이 비어 있어요 · ${found.entry.slice(0, 80)}`);
  return { difficulties, audio, ...described, audioMatch: found.match, audioEntry: found.entry,
    audioExtension: found.match === 'fallback' ? found.entry.split('.').pop()!.toLowerCase() : described.audioExtension };
}

const audioEntry = /\.(mp3|ogg|wav)$/i;
const fold = (name: string) => name.replace(/\\/g, '/').replace(/^\.\//, '').trim().toLowerCase();
/**
 * Names an entry may have meant: as stored, and — when the zip stored it without the UTF-8 flag (read
 * as Latin-1, one character per byte) — its raw bytes read as UTF-8 or as Shift-JIS.
 */
export function entryNames(name: string): string[] {
  const out = [name];
  if ([...name].every((c) => c.charCodeAt(0) < 256) && /[\u0080-\u00ff]/.test(name)) {
    const bytes = Uint8Array.from([...name].map((c) => c.charCodeAt(0)));
    for (const encoding of ['utf-8', 'shift_jis']) {
      try {
        out.push(new TextDecoder(encoding, { fatal: true }).decode(bytes));
      } catch { /* not this encoding */ }
    }
  }
  return out;
}
/** The audio entry `AudioFilename` names; failing that, the archive's only (or largest) mp3 / ogg / wav entry. */
export function findAudio(archive: Pick<MapArchive, 'names' | 'size'>, wanted: string) {
  const target = fold(wanted);
  const files = archive.names.filter((n) => !n.endsWith('/'));
  const direct = files.find((n) => fold(n) === target);
  if (direct) return { entry: direct, match: 'name' as const };
  const decoded = files.find((n) => entryNames(n).slice(1).some((alt) => fold(alt) === target));
  if (decoded) return { entry: decoded, match: 'decoded' as const };
  const audio = files.filter((n) => audioEntry.test(n));
  if (!audio.length) return undefined;
  const largest = audio.reduce((a, b) => ((archive.size(b) ?? 0) > (archive.size(a) ?? 0) ? b : a));
  return { entry: largest, match: 'fallback' as const };
}

/**
 * The song a set of parsed difficulties describes: the audio most usable difficulties name
 * (standard ones first; the others are left out later), id `osu-<BeatmapSetID>` (or `osu-x<hash>`),
 * Unicode title and artist when present, timing from the busiest difficulty on that audio.
 */
export function describeSet(difficulties: readonly OsuDifficultyFile[], hash: string): Omit<OpenedOsu, 'difficulties' | 'audio' | 'audioMatch' | 'audioEntry'> {
  const maps = difficulties.flatMap((d) => (d.map ? [d.map] : []));
  if (!maps.length) throw new MapError('.osz 안의 채보를 읽지 못했어요. ' + difficulties.map((d) => d.error).filter(Boolean).slice(0, 2).join(' · '));
  const usable = maps.filter((m) => usableMode(m.mode));
  const pool = usable.length ? usable : maps;
  const votes = new Map<string, { name: string; standard: number; all: number }>();
  for (const m of pool) {
    const v = votes.get(key(m.audioFilename)) ?? { name: m.audioFilename.trim(), standard: 0, all: 0 };
    v.all++;
    if (m.mode === 0) v.standard++;
    votes.set(key(m.audioFilename), v);
  }
  const chosen = [...votes.values()].sort((a, b) => b.standard - a.standard || b.all - a.all || a.name.localeCompare(b.name))[0];
  if (!chosen.name) throw new MapError('osu! 채보에 음원 파일 이름(AudioFilename)이 없어요.');
  if (!audioName.test(chosen.name)) throw new MapError(`음원 파일 형식을 읽을 수 없어요 · ${chosen.name.slice(0, 80)}`);
  const onAudio = pool.filter((m) => key(m.audioFilename) === key(chosen.name));
  const first = onAudio[0];
  const setIds = maps.map((m) => m.setId).filter((v) => Number.isInteger(v) && v > 0 && v < 1e10);
  const setId = setIds.length ? String(setIds[0]) : '';
  const id = 'osu-' + (setId || 'x' + hash);
  if (id !== songId(id)) throw new MapError('비트맵 번호를 읽을 수 없어요.');
  const timingSource = onAudio.slice().sort((a, b) => Number(b.mode === 0) - Number(a.mode === 0) || b.objects.length - a.objects.length)[0];
  const timing = osuTiming(timingSource);
  const pick = (unicode: string, plain: string) => unicode.trim() || plain.trim();
  const preview = onAudio.find((m) => m.previewTime >= 0)?.previewTime;
  return {
    audioName: chosen.name,
    audioExtension: chosen.name.split('.').pop()!.toLowerCase(),
    song: {
      id, setId, hash,
      title: (pick(first.titleUnicode, first.title) || '제목 없음').slice(0, 100),
      artist: pick(first.artistUnicode, first.artist).slice(0, 100),
      mapper: first.creator.trim().slice(0, 200),
      bpm: timing.bpm, offset: timing.offset, folded: timing.folded,
      ...(preview !== undefined && { preview: Math.round(preview) / 1000 }),
    },
  };
}

export { modeNames };
