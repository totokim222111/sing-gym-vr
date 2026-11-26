import {spawn, spawnSync} from 'node:child_process';
import {copyFile, mkdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname, extname, join} from 'node:path';
import {opusInfo, recordingInfo, scanRecordings} from './index.mjs';

const recipe = 'opus64-mono-trim30-150-rms19-peak1-v1';
const db = value => 20 * Math.log10(value);
const ceiling = 10 ** (-1 / 20);

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-nostdin', '-v', 'error', ...args], {windowsHide: true});
    const chunks = [], errors = [];
    child.stdout.on('data', data => chunks.push(data));
    child.stderr.on('data', data => errors.push(data));
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) :
      reject(Error(Buffer.concat(errors).toString().trim() || 'FFmpeg exited with ' + code)));
  });
}

function level(pcm, first = 0, last = pcm.length) {
  let sum = 0, peak = 0;
  for (let i = first; i < last; i++) {
    const amplitude = Math.abs(pcm[i]);
    peak = Math.max(peak, amplitude);
    sum += amplitude * amplitude;
  }
  return {rms: db(Math.sqrt(sum / (last - first))), peak};
}

async function convert(input, output) {
  const decode = async file => {
    const bytes = await ffmpeg(['-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1']);
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  };
  const pcm = await decode(input);
  const threshold = 10 ** (-50 / 20);
  const first = pcm.findIndex(value => Math.abs(value) >= threshold);
  const last = pcm.findLastIndex(value => Math.abs(value) >= threshold) + 1;
  if (first < 0) throw Error('No speech above −50 dBFS in ' + input);
  const start = Math.max(0, first - 1440), end = Math.min(pcm.length, last + 7200);
  const original = level(pcm, start, end);
  let gain = Math.max(-6, Math.min(6, -19 - original.rms, -1 - db(original.peak)));
  const fade = Math.min(240, Math.floor((end - start) / 2));
  let processed;
  for (let attempt = 0; attempt < 5; attempt++) {
    const filter = [
      `atrim=start_sample=${start}:end_sample=${end}`, 'asetpts=PTS-STARTPTS',
      `volume=${gain}dB`, `afade=ns=${fade}`, `afade=t=out:ss=${end - start - fade}:ns=${fade}`,
    ].join(',');
    await ffmpeg(['-y', '-i', input, '-af', 'aresample=48000,aformat=channel_layouts=mono,' + filter,
      '-c:a', 'libopus', '-b:a', '64k', '-vbr', 'constrained', '-f', 'ogg', output]);
    processed = level(await decode(output));
    if (processed.peak <= ceiling) break;
    gain = Math.max(-6, gain - db(processed.peak / ceiling) - .2);
  }
  if (processed.peak > ceiling) throw Error('Cannot meet −1 dBFS within ±6 dB: ' + input);
  return {
    ...opusInfo(await readFile(output)), onset: (first - start) / 48000,
    gain, headCut: start / 48000, tailCut: (pcm.length - end) / 48000,
    inputBytes: (await stat(input)).size, bytes: (await stat(output)).size,
    rms: processed.rms, peak: db(processed.peak),
  };
}

export async function buildVoice(dir, scripts, output, cache, warn) {
  const version = spawnSync('ffmpeg', ['-version'], {encoding: 'utf8', windowsHide: true});
  const available = version.status === 0;
  if (!available) warn('FFmpeg를 찾을 수 없어 코치 음성 WAV를 그대로 포함합니다.');
  const {index, files} = scanRecordings(dir, scripts);
  const recordings = files.filter(file => file.line && !file.duplicate);
  const report = [];
  let next = 0, converted = 0;
  await Promise.all(Array.from({length: Math.min(5, recordings.length)}, async () => {
    while (next < recordings.length) {
      const file = recordings[next++];
      const entry = index[file.language][file.line.id];
      if (extname(file.path).toLowerCase() !== '.wav' || !available) {
        Object.assign(entry, recordingInfo(file.absolute));
        const dest = join(output, file.path);
        await mkdir(dirname(dest), {recursive: true});
        await copyFile(file.absolute, dest);
        continue;
      }
      const info = await stat(file.absolute);
      const key = createHash('sha256').update(JSON.stringify([recipe, version.stdout.split('\n')[0],
        file.path, info.size, info.mtimeMs])).digest('hex');
      const cached = join(cache, key + '.ogg'), metadata = join(cache, key + '.json');
      let stats;
      try {
        stats = JSON.parse(await readFile(metadata, 'utf8'));
        await stat(cached);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await mkdir(cache, {recursive: true});
        const temp = cached + '.' + process.pid + '.tmp';
        const tempMetadata = metadata + '.' + process.pid + '.tmp';
        try {
          stats = await convert(file.absolute, temp);
          await writeFile(tempMetadata, JSON.stringify(stats));
          await rename(temp, cached);
          await rename(tempMetadata, metadata);
        } finally {
          await Promise.all([rm(temp, {force: true}), rm(tempMetadata, {force: true})]);
        }
        converted++;
      }
      const path = file.path.replace(/\.wav$/i, '.ogg');
      const dest = join(output, path);
      await mkdir(dirname(dest), {recursive: true});
      await copyFile(cached, dest);
      index[file.language][file.line.id] = {path: path.split('/').map(encodeURIComponent).join('/'),
        duration: stats.duration, onset: stats.onset, bytes: stats.bytes};
      report.push({id: file.line.id, language: file.language, ...stats});
    }
  }));
  await mkdir(output, {recursive: true});
  await writeFile(join(output, 'index.json'), JSON.stringify(index) + '\n');
  if (available && report.length) {
    await writeFile(join(cache, 'report.json'), JSON.stringify(report.sort((a,b) => a.id.localeCompare(b.id)), null, 2) + '\n');
    console.log(`Coach voices: ${converted} Opus encodes, ${report.length - converted} cache hits`);
  }
}
