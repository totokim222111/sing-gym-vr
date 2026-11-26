import {spawnSync} from 'node:child_process';
import {mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {extname, join} from 'node:path';

export const languages = ['ko', 'en'];
export const isRecording = name => /\.(mp3|ogg|wav|m4a)$/i.test(name);

export function readScripts(root) {
  const dir = join(root, 'src/coach/voice/script');
  return readdirSync(dir).filter(file => file.endsWith('.json')).sort()
    .map(file => JSON.parse(readFileSync(join(dir, file), 'utf8')));
}

export function wavInfo(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return {};
  let format, start, end;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const chunk = buffer.toString('ascii', offset, offset + 4);
    const bytes = buffer.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (chunk === 'fmt ' && bytes >= 16 && data + bytes <= buffer.length) {
      format = {encoding: buffer.readUInt16LE(data), rate: buffer.readUInt32LE(data + 4),
        frame: buffer.readUInt16LE(data + 12), bits: buffer.readUInt16LE(data + 14)};
    }
    if (chunk === 'data') {start = data; end = Math.min(buffer.length, data + bytes);}
    offset = data + bytes + (bytes & 1);
  }
  if (!format?.rate || !format.frame || start === undefined) return {};
  const duration = Math.floor((end - start) / format.frame) / format.rate;
  let onset = 0;
  if (format.encoding === 1 && format.bits === 16) {
    const threshold = 32768 * 10 ** (-50 / 20);
    let sample = start;
    while (sample + 2 <= end && Math.abs(buffer.readInt16LE(sample)) < threshold) sample += 2;
    if (sample < end) onset = Math.floor((sample - start) / format.frame) / format.rate;
  }
  return {duration, onset};
}

export function opusInfo(buffer) {
  let skip, granule;
  for (let offset = 0; offset + 27 <= buffer.length;) {
    if (buffer.toString('ascii', offset, offset + 4) !== 'OggS') break;
    const segments = buffer[offset + 26], data = offset + 27 + segments;
    if (buffer.toString('ascii', data, data + 8) === 'OpusHead') skip = buffer.readUInt16LE(data + 10);
    const position = buffer.readBigInt64LE(offset + 6);
    if (position >= 0n) granule = Number(position);
    let bytes = 0;
    for (let i = offset + 27; i < data; i++) bytes += buffer[i];
    offset = data + bytes;
  }
  return skip === undefined || granule === undefined ? {} : {duration: (granule - skip) / 48000};
}

function recordings(dir, parts = []) {
  let entries;
  try {entries = readdirSync(join(dir, ...parts), {withFileTypes: true});}
  catch (error) {if (error.code === 'ENOENT') return []; throw error;}
  return entries.sort((a,b) => a.name.localeCompare(b.name, 'en')).flatMap(entry => {
    const next = [...parts, entry.name];
    if (entry.isDirectory()) return recordings(dir, next);
    return entry.isFile() && isRecording(entry.name) ? [next] : [];
  });
}

export function recordingInfo(absolute) {
  const format = extname(absolute).toLowerCase();
  const details = format === '.wav' ? wavInfo(readFileSync(absolute)) :
    format === '.ogg' ? opusInfo(readFileSync(absolute)) : {};
  if (details.duration !== undefined) return details;
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries',
    'stream=duration:format=duration', '-of', 'json', absolute], {encoding: 'utf8', windowsHide: true});
  if (probe.status !== 0) return details;
  const data = JSON.parse(probe.stdout);
  const duration = Number(data.streams?.[0]?.duration ?? data.format?.duration);
  return Number.isFinite(duration) ? {duration} : details;
}

const measurements = new Map();
export function scanRecordings(dir, scripts, measure = false) {
  const lines = new Map(scripts.flatMap(doc => doc.lines.map(line => [line.id, line])));
  const index = {ko: Object.create(null), en: Object.create(null)};
  const files = [];
  for (const language of languages) {
    for (const parts of recordings(join(dir, language))) {
      const name = parts.at(-1), extension = extname(name);
      const id = name.slice(0, -extension.length);
      const line = lines.get(id);
      const duplicate = !!index[language][id];
      const relative = [language, ...parts], absolute = join(dir, ...relative);
      files.push({language, path: relative.join('/'), absolute, line, duplicate});
      if (!line || duplicate) continue;
      const info = statSync(absolute);
      let saved = measurements.get(absolute);
      if (measure && (!saved || saved.mtime !== info.mtimeMs || saved.size !== info.size)) {
        saved = {mtime: info.mtimeMs, size: info.size, details: recordingInfo(absolute)};
        measurements.set(absolute, saved);
      }
      index[language][id] = {path: relative.map(encodeURIComponent).join('/'), bytes: info.size,
        ...(measure ? saved?.details : {})};
    }
  }
  return {index, files};
}

export function writeVoiceIndex(dir, scripts) {
  const index = scanRecordings(dir, scripts, true).index;
  mkdirSync(dir, {recursive: true});
  const path = join(dir, 'index.json');
  const json = JSON.stringify(index) + '\n';
  let previous;
  try {previous = readFileSync(path, 'utf8');} catch (error) {if (error.code !== 'ENOENT') throw error;}
  if (previous !== json) writeFileSync(path, json);
}
