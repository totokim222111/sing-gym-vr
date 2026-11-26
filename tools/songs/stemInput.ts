import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { STEM_ORDER, type StemName, type StemPcm } from '../../src/chartgen/stemTypes';

/** Read the separator's PCM16 RIFF files without a speaker-layout conversion. */
function readWav(file: string, channels: number) {
  const data = readFileSync(file);
  let rate = 0;
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WAVE')
    for (let pos = 12; pos + 8 <= data.length; ) {
      const id = data.toString('ascii', pos, pos + 4),
        len = data.readUInt32LE(pos + 4);
      pos += 8;
      if (pos + len > data.length) break;
      if (
        id === 'fmt ' &&
        len >= 16 &&
        data.readUInt16LE(pos) === 1 &&
        data.readUInt16LE(pos + 2) === channels &&
        data.readUInt16LE(pos + 14) === 16
      )
        rate = data.readUInt32LE(pos + 4);
      if (id === 'data' && rate && len % (channels * 2) === 0) {
        const samples = Array.from({ length: channels }, () => new Float32Array(len / (channels * 2)));
        for (let i = 0; i < samples[0].length; i++)
          for (let c = 0; c < channels; c++)
            samples[c][i] = data.readInt16LE(pos + (i * channels + c) * 2) / 32768;
        return { samples, rate };
      }
      pos += len + (len % 2);
    }
  throw Error(`Expected ${channels}-channel PCM16 WAVE in ${file}`);
}

export function loadStems(path: string): StemPcm {
  const folder = statSync(path).isDirectory();
  const packed = folder ? join(path, 'stems.wav') : path;
  if (!folder || existsSync(packed)) {
    const {
      samples: [drums, bass, other, vocals],
      rate,
    } = readWav(packed, 4);
    return { sampleRate: rate, drums, bass, other, vocals };
  }
  const result = {} as Record<StemName, Float32Array>;
  let sampleRate = 0;
  for (const k of STEM_ORDER) {
    const { samples, rate } = readWav(join(path, k + '.wav'), 1);
    if (sampleRate && sampleRate !== rate) throw Error('All stems must have the same sample rate.');
    result[k] = samples[0];
    sampleRate = rate;
  }
  return { ...result, sampleRate };
}
