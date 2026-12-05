import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ruleDefaults } from '../../src/chartgen/settings';
import { audioName } from '../../src/songs/format';
import { stemsPython } from '../stems/python.mjs';
import { addSong } from './addSong';
import { maxAudio } from './save';
import { parseSwordLimits, swordOptions, swordHelp, parseRateLimits, parseRestLimits, rateHelp, rateOptions, restHelp, restOptions } from './options';

const help = 'npm run songs:import -- <음원 파일 또는 폴더> [--mix]\n' +
  'MP3, OGG, M4A, WAV, FLAC · 최대 25 MiB · FFmpeg 필요\n' +
  '분리 환경이 있으면 Demucs를 사용하고, --mix를 지정하면 원곡만 분석합니다.\n' + rateHelp + '\n' + restHelp + '\n' + swordHelp;

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean' }, mix: { type: 'boolean' }, ...rateOptions, ...restOptions, ...swordOptions,
  } });
  if (values.help) { console.log(help); return; }
  if (positionals.length !== 1) throw Error(help);
  const settings = { ...ruleDefaults, sword:parseSwordLimits(values), limits: parseRateLimits(values), rests: parseRestLimits(values) };
  const input = resolve(positionals[0]);
  const files = statSync(input).isDirectory()
    ? readdirSync(input, { withFileTypes: true }).filter((file) => file.isFile() && audioName.test(file.name))
      .map((file) => join(input, file.name)).sort()
    : [input].filter((file) => audioName.test(basename(file)));
  if (!files.length) throw Error('지원하는 음원 파일을 찾지 못했어요.\n' + help);

  const python = values.mix ? undefined : stemsPython();
  if (!python && !values.mix)
    console.log('악기 분리 환경이 없어 원곡으로 분석합니다. 악기별 분석은 npm run stems:setup으로 설치하세요.');
  const local = resolve('.local');
  for (const file of files) {
    let stems: string | undefined;
    try {
      if (statSync(file).size > maxAudio) throw Error('오디오는 25 MiB 이하입니다.');
      if (python) {
        mkdirSync(local, { recursive: true });
        stems = mkdtempSync(join(local, 'song-import-'));
        const result = spawnSync(python, ['-B', '-X', 'utf8', 'tools/stems/separate.py', file, '--out', stems],
          { stdio: 'inherit', windowsHide: true });
        if (result.error) throw result.error;
        if (result.status !== 0) throw Error('악기 분리에 실패했어요. 환경을 확인하거나 --mix로 다시 실행해 주세요.');
      }
      await addSong(file, { stems, settings, studioTiming: true });
    } catch (error) {
      console.error(`${basename(file)} · ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    } finally {
      if (stems) rmSync(stems, { recursive: true, force: true });
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
