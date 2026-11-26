import { parse } from 'node:path';
import { audioName } from '../../src/songs/format';
import { help, songOptions } from './options';
import { addSong } from './addSong';

async function main() {
  const options = songOptions(), { args } = options;
  if (args.values.help) { console.log(help); return; }
  const file = args.positionals[0];
  if (args.positionals.length !== 1 || !audioName.test(parse(file).base))
    throw Error(help);
  await addSong(file, options);
}

try {
  await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
