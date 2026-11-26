import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const fixtureDir = '.local/voice-test';
export const fixtures = {
  'chatjip-count_3-1': [.42, .16, 440],
  'chatjip-count_2-1': [.29, .09, 660],
  'chatjip-count_go-1': [.39, .18, 510],
  'chatjip-combo_10-1': [1.38, .18, 330],
  'chatjip-combo_10-2': [1.38, .17, 390],
  'chatjip-warn_squat-1': [.63, .2, 740],
  'chatjip-warn_squat-2': [.67, .2, 790],
  'chatjip-warn_guard-1': [2.2, .68, 960],
  'chatjip-praise_guard-1': [.95, .008, 280],
};

function wav(seconds, amplitude, frequency) {
  const rate = 48000, samples = Math.round(rate * seconds), bytes = samples * 2;
  const wave = Buffer.alloc(44 + bytes);
  wave.write('RIFF', 0); wave.writeUInt32LE(36 + bytes, 4); wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(rate, 24); wave.writeUInt32LE(rate * 2, 28); wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34); wave.write('data', 36); wave.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    const envelope = t < .06 || t > seconds - .08 ? 0.02 : .57 + .43 * Math.sin(t * 22)**2;
    wave.writeInt16LE(Math.round(32767 * amplitude * envelope * Math.sin(2 * Math.PI * frequency * t)), 44 + i * 2);
  }
  return wave;
}

export async function makeFixtures() {
  await mkdir(fixtureDir, {recursive: true});
  await Promise.all(Object.entries(fixtures).map(([id, values]) => writeFile(join(fixtureDir, id + '.wav'), wav(...values))));
}

await makeFixtures();
