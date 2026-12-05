import { unzipSync, type UnzipFileInfo } from 'fflate';

/** Largest map archive accepted from a dropped file. Long songs and sets with video are big; only the chart and
 * audio entries are ever unpacked, and each of those is capped below. */
export const maxArchiveBytes = 256 * 1024 * 1024;
/** Largest single entry once unpacked. */
export const maxEntryBytes = 60 * 1024 * 1024;

/** A map problem the player can understand. Messages are shown as text. */
export class MapError extends Error {}

export interface MapArchive {
  /** Entry names exactly as stored. Only used as lookup keys, never as file paths. */
  names: string[];
  /** Read one entry by the name a map file gives. Case-insensitive like the game. `limit` lowers the size cap for this entry. */
  read(name: string, limit?: number): Uint8Array | undefined;
  /** Unpacked size of an entry, without inflating it. */
  size(name: string): number | undefined;
}

/** The player-facing texts of an archive kind (BeatSaver map zip by default; osu! `.osz`). */
export interface ArchiveTexts {
  empty: string;
  tooBig: string;
  notZip: string;
  unreadable: string;
  entryTooBig: string;
}
export const mapZipTexts: ArchiveTexts = {
  empty: '빈 파일이에요. BeatSaver 맵 zip을 선택해 주세요.',
  tooBig: '맵 zip이 너무 커요. 256 MiB 이하만 열 수 있어요.',
  notZip: 'zip 파일이 아니에요. BeatSaver 맵 zip을 선택해 주세요.',
  unreadable: '맵 zip을 읽지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.',
  entryTooBig: '맵 안의 파일이 너무 커요. 60 MiB를 넘는 파일은 열지 않아요.',
};

const key = (name: string) => name.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();

/**
 * Open an untrusted archive in memory. Entries are inflated lazily and only on
 * request, so a map can only ever pull in the files its own Info.dat names.
 */
export function openMapArchive(bytes: Uint8Array, texts: ArchiveTexts = mapZipTexts): MapArchive {
  if (!bytes.length) throw new MapError(texts.empty);
  if (bytes.length > maxArchiveBytes) throw new MapError(texts.tooBig);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new MapError(texts.notZip);
  const entries = new Map<string, UnzipFileInfo>();
  try {
    unzipSync(bytes, {
      filter(file) {
        if (!file.name.endsWith('/')) entries.set(key(file.name), file);
        return false;
      },
    });
  } catch {
    throw new MapError(texts.unreadable);
  }
  return {
    names: [...entries.values()].map((e) => e.name),
    size: (name) => entries.get(key(name))?.originalSize,
    read(name, limit = maxEntryBytes) {
      const entry = entries.get(key(name));
      if (!entry) return undefined;
      const cap = Math.min(limit, maxEntryBytes);
      if (entry.originalSize > cap) throw new MapError(texts.entryTooBig);
      let data: Uint8Array | undefined;
      try {
        data = unzipSync(bytes, { filter: (file) => file.name === entry.name })[entry.name];
      } catch {
        throw new MapError(texts.unreadable);
      }
      if (!data || data.length > cap) throw new MapError(texts.entryTooBig);
      return data;
    },
  };
}

export function readJson(archive: MapArchive, name: string, label: string): unknown {
  const data = archive.read(name);
  if (!data) throw new MapError(`맵에 ${label} 파일이 없어요.`);
  try {
    return JSON.parse(new TextDecoder().decode(data).replace(/^﻿/, ''));
  } catch {
    throw new MapError(`${label} 파일을 읽지 못했어요.`);
  }
}
