import { MapError, maxArchiveBytes } from './zip';

/** Most BeatSaver zips are under 15 MiB, but maps of long songs are larger; this only stops a runaway download. */
export const maxDownloadBytes = 100 * 1024 * 1024;
export const apiBase = 'https://api.beatsaver.com';

export interface ApiDiff {
  characteristic: string;
  difficulty: string;
  notes: number;
  nps: number;
  ne: boolean;
  me: boolean;
}
export interface ApiMap {
  id: string;
  name: string;
  songName: string;
  songSubName: string;
  songAuthorName: string;
  levelAuthorName: string;
  bpm: number;
  duration: number;
  /** BeatSaver marks maps made by an automapper or declared as AI-made. */
  automapper: boolean;
  hash: string;
  downloadURL: string;
  diffs: ApiDiff[];
}

/** A map key from "1a0b6", "!bsr 1a0b6", a beatsaver.com map link or a beatsaver:// link. */
export function parseMapKey(input: string): string | undefined {
  const value = input.trim();
  const match =
    /^(?:!bsr\s+)?([0-9a-f]{1,8})$/i.exec(value) ??
    /^beatsaver:\/\/([0-9a-f]{1,8})\/?$/i.exec(value) ??
    /^https?:\/\/(?:www\.)?beatsaver\.com\/maps\/([0-9a-f]{1,8})\/?(?:[?#].*)?$/i.exec(value);
  return match?.[1].toLowerCase();
}

/** The key BeatSaver puts at the start of a downloaded zip's name, if any. */
export const keyFromFileName = (name: string) => /^([0-9a-f]{1,8})(?:\s|\(|\.zip$)/i.exec(name)?.[1].toLowerCase();

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
export function readApiMap(value: unknown): ApiMap {
  const m = value as Record<string, any>;
  const version = Array.isArray(m?.versions) ? m.versions[0] : undefined;
  const id = str(m?.id, 12).toLowerCase();
  if (!/^[0-9a-f]{1,8}$/.test(id) || !version || typeof version.downloadURL !== 'string')
    throw new MapError('BeatSaver 맵 정보를 읽지 못했어요.');
  const url = new URL(version.downloadURL);
  if (url.protocol !== 'https:' || !/(^|\.)beatsaver\.com$/.test(url.hostname))
    throw new MapError('BeatSaver가 아닌 주소에서 받는 맵은 열지 않아요.');
  const meta = m.metadata ?? {};
  return {
    id,
    name: str(m.name),
    songName: str(meta.songName),
    songSubName: str(meta.songSubName),
    songAuthorName: str(meta.songAuthorName),
    levelAuthorName: str(meta.levelAuthorName),
    bpm: Number(meta.bpm) || 0,
    duration: Number(meta.duration) || 0,
    automapper: m.automapper === true || (typeof m.declaredAi === 'string' && m.declaredAi !== 'None'),
    hash: str(version.hash, 64).toLowerCase(),
    downloadURL: url.href,
    diffs: (Array.isArray(version.diffs) ? version.diffs : []).map((d: Record<string, unknown>) => ({
      characteristic: str(d.characteristic, 40),
      difficulty: str(d.difficulty, 40),
      notes: Number(d.notes) || 0,
      nps: Number(d.nps) || 0,
      ne: d.ne === true,
      me: d.me === true,
    })),
  };
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export async function fetchApiMap(key: string, fetcher: Fetch = fetch): Promise<ApiMap> {
  let response: Response;
  try {
    response = await fetcher(`${apiBase}/maps/id/${encodeURIComponent(key)}`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new MapError('BeatSaver에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  if (response.status === 404) throw new MapError('BeatSaver에 그 번호의 맵이 없어요.');
  if (!response.ok) throw new MapError(`BeatSaver가 응답하지 않아요 (${response.status}). 잠시 후 다시 시도해 주세요.`);
  return readApiMap(await response.json());
}

export async function downloadMapZip(map: ApiMap, fetcher: Fetch = fetch): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetcher(map.downloadURL);
  } catch {
    throw new MapError('맵 zip을 받지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  if (!response.ok) throw new MapError(`맵 zip을 받지 못했어요 (${response.status}).`);
  const declared = Number(response.headers.get('content-length'));
  if (declared > maxDownloadBytes) throw new MapError('맵 zip이 100 MiB보다 커요. zip을 직접 받아 올려 주세요.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > Math.min(maxDownloadBytes, maxArchiveBytes)) throw new MapError('맵 zip이 100 MiB보다 커요. zip을 직접 받아 올려 주세요.');
  return bytes;
}
