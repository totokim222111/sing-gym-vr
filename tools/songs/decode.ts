import { spawnSync } from 'node:child_process';
import { sampleRate } from '../../src/chartgen/analysis';

export function decode(file: string) {
  const run = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      file,
      '-vn',
      '-t',
      '901',
      '-ar',
      String(sampleRate),
      '-ac',
      '1',
      '-f',
      'f32le',
      'pipe:1',
    ],
    { maxBuffer: 90 * 1024 * 1024 },
  );
  if (run.error?.code === 'ENOENT') throw Error('FFmpeg를 설치하고 PATH에 추가해 주세요.');
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error(run.stderr.toString() || 'ffmpeg 디코딩 실패');
  return new Float32Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.length / 4);
}
