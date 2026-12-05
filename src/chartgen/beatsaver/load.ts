import { ruleDefaults, type Settings } from '../settings';
import { songIdentity, songTiming, type MapIdentity } from './convert';
import { mapHash, readMapFiles, type MapFiles } from './format';
import { openMapArchive } from './zip';

export interface OpenedMap {
  files: MapFiles;
  identity: MapIdentity;
  song: ReturnType<typeof songIdentity> & ReturnType<typeof songTiming>;
}

/** Open an untrusted map zip, read it by its Info.dat and name the song `bs-<key>`. */
export async function openMap(bytes: Uint8Array, identity: MapIdentity): Promise<OpenedMap> {
  const archive = openMapArchive(bytes);
  const files = readMapFiles(archive);
  const full: MapIdentity = { ...identity, hash: identity.hash ?? identity.api?.hash ?? (await mapHash(archive, files.info)) };
  return { files, identity: full, song: { ...songIdentity(files, full), ...songTiming(files) } };
}

/** The settings our generators get for an imported song. */
export function importSettings(map: OpenedMap, audio = 'audio.ogg'): Settings {
  const { id, title, bpm, offset } = map.song;
  return { ...ruleDefaults, id, title, audio, bpm, offset };
}
