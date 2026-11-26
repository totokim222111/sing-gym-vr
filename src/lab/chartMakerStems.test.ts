import { describe, expect, it } from 'vitest';
import { readStemWav } from './chartMakerStems';

function fixture() {
  const buffer = Buffer.alloc(70);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(4, 22);
  buffer.writeUInt32LE(22050, 24);
  buffer.writeUInt32LE(22050 * 8, 28);
  buffer.writeUInt16LE(8, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('JUNK', 36);
  buffer.writeUInt32LE(1, 40);
  buffer.write('data', 46);
  buffer.writeUInt32LE(16, 50);
  [0, 8192, -16384, 32767, -32768, 0, 16384, -8192].forEach((sample, i) => buffer.writeInt16LE(sample, 54 + i * 2));
  return Uint8Array.from(buffer);
}

describe('helper WAV', () => {
  it('skips a padded metadata chunk and deinterleaves signed samples in helper order', () => {
    expect(readStemWav(fixture().buffer)).toEqual({
      sampleRate: 22050,
      drums: new Float32Array([0, -1]),
      bass: new Float32Array([0.25, 0]),
      other: new Float32Array([-0.5, 0.5]),
      vocals: new Float32Array([32767 / 32768, -0.25]),
    });
  });

  it('rejects truncated bodies, partial frames and unsupported audio formats', () => {
    const truncated = fixture().slice(0, -1);
    const partial = fixture();
    new DataView(partial.buffer).setUint32(50, 15, true);
    const stereo = fixture();
    new DataView(stereo.buffer).setUint16(22, 2, true);
    for (const contents of [truncated, partial, stereo])
      expect(() => readStemWav(contents.buffer)).toThrow('분리 음원을 읽지 못했어요.');
  });
});
