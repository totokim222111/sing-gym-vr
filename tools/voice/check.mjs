import {spawnSync} from 'node:child_process';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {languages, readScripts, scanRecordings} from './index.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const directory = resolve(root, process.argv[2] ?? join('public', 'voice'));
const labels = {ko: '한국어', en: '영어'};
const order = ['chatjip', 'gemhwang', 'claude', 'grok', 'deepseek'];
const scripts = readScripts(root).sort((a,b) => order.indexOf(a.coach) - order.indexOf(b.coach));
const {index, files} = scanRecordings(directory, scripts);
const progress = [];
const missing = [];
const unexpected = [], duplicates = [], tooLong = [], volume = [], failed = [];

for (const script of scripts) for (const language of languages) {
  const row = {코치: script.name, 언어: labels[language]};
  let recorded = 0;
  for (const priority of [1, 2, 3]) {
    const lines = script.lines.filter(line => line.priority === priority);
    const absent = lines.filter(line => !index[language][line.id]);
    const count = lines.length - absent.length;
    recorded += count;
    row[priority + '순위'] = count + '/' + lines.length;
    if (absent.length) missing.push([script.name, labels[language], String(priority), absent.length, absent.map(line => line.id)]);
  }
  row.전체 = recorded + '/' + script.lines.length + ' (' + Math.round(recorded / script.lines.length * 100) + '%)';
  progress.push(row);
}

function run(program, args) {
  const result = spawnSync(program, args, {encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024});
  if (result.error || result.status !== 0) return;
  return result.stdout + result.stderr;
}
const canInspect = !files.some(file => file.line) ||
  [run('ffprobe', ['-version']), run('ffmpeg', ['-version'])].every(Boolean);

console.log('코치 음성 녹음 진행률');
console.log('코치 | 언어 | 1순위 | 2순위 | 3순위 | 전체');
for (const row of progress) console.log(Object.values(row).join(' | '));

for (const file of files) {
  if (!file.line) { unexpected.push([file.path]); continue; }
  if (file.duplicate) duplicates.push([file.path]);
  if (!canInspect) continue;
  const probe = run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration:format=duration',
    '-of', 'json', file.absolute]);
  const data = probe && JSON.parse(probe);
  const duration = data?.streams?.length ? Number(data.streams[0].duration ?? data.format?.duration) : NaN;
  const measured = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file.absolute, '-map', '0:a:0',
    '-af', 'ebur128=peak=true,volumedetect', '-f', 'null', '-']);
  const lufs = Number(measured?.match(/\bI:\s*(-?[\d.]+) LUFS\s*\r?\n\s*Threshold:/)?.[1]);
  const peak = Number(measured?.match(/\bPeak:\s*(-?[\d.]+) dBFS/)?.[1]);
  const mean = Number(measured?.match(/mean_volume:\s*(-?[\d.]+) dB/)?.[1]);
  if (!Number.isFinite(duration) || !Number.isFinite(mean)) {failed.push([file.path]);continue;}
  if (duration > file.line.maxSec + .01) tooLong.push([file.path, duration.toFixed(2) + '초', file.line.maxSec + '초']);
  const short = duration < .4 || !Number.isFinite(lufs);
  const loudness = short ? mean : lufs;
  const tooQuiet = loudness < (short ? -25 : -22);
  const tooLoud = loudness > (short ? -10 : -12) || peak > -1;
  if (tooQuiet || tooLoud) volume.push([file.path, tooQuiet && tooLoud ? '평균이 작고 최고점이 높음' : tooQuiet ? '작음' : '큼',
    loudness.toFixed(1) + (short ? ' dBFS 평균' : ' LUFS'), Number.isFinite(peak) ? peak.toFixed(1) + ' dBTP' : '측정 불가']);
}

function table(title, headings, rows) {
  console.log('\n' + title + ' (' + rows.length + '건)');
  if (!rows.length) { console.log('  없음'); return; }
  console.log(headings.join(' | '));
  for (const row of rows) console.log(row.join(' | '));
}

table('이름이 대본에 없는 파일', ['파일'], unexpected);
table('같은 대사에 파일이 여러 개', ['게임에서 건너뛰는 파일'], duplicates);
table('길이 초과', ['파일', '실제 길이', '대본 제한'], tooLong);
table('음량 확인', ['파일', '판정', '평균', '최고점'], volume);
table('읽지 못한 음성', ['파일'], failed);
if (!canInspect) {
  console.log('\n길이와 음량을 확인하려면 FFmpeg와 FFprobe가 필요합니다. 파일 이름과 진행률은 위에서 확인할 수 있습니다.');
  process.exitCode = 1;
}
console.log('\n빠진 대사 (' + missing.reduce((count,row) => count + row[3], 0) + '줄)');
console.log('코치 | 언어 | 순위 | 빠진 줄 | 파일 이름');
for (const [coach, language, priority, count, ids] of missing) {
  for (let i = 0; i < ids.length; i += 4) {
    console.log([i ? ' ' : coach, i ? ' ' : language, i ? ' ' : priority, i ? ' ' : count, ids.slice(i, i+4).join(', ')].join(' | '));
  }
}
