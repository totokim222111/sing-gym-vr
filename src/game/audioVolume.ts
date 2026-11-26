export interface AudioVolumes {
  musicVolume: number;
  hitVolume: number;
}

export const defaultAudioVolumes: AudioVolumes = { musicVolume: 100, hitVolume: 100 };

function readVolume(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : 100;
}

export function readAudioVolumes(value: Partial<AudioVolumes>): AudioVolumes {
  return {
    musicVolume: readVolumeSetting(value.musicVolume),
    hitVolume: readVolumeSetting(value.hitVolume),
  };
}

export function readVolumeSetting(value: unknown): number {
  return Math.round(readVolume(value) / 10) * 10;
}

export function volumeGain(value: number): number {
  return (readVolume(value) / 100) ** 2;
}
