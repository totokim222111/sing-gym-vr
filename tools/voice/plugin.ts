import {cpSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import type {Plugin} from 'vite';
import {isRecording, readScripts, writeVoiceIndex} from './index.mjs';
import {buildVoice} from './convert.mjs';

export function voiceFolders(): Plugin {
  let root: string, dir: string, publicDir: string, outDir: string;
  const refresh = () => writeVoiceIndex(dir, readScripts(root));
  return {
    name: 'coach-voice-files',
    config(_config, {command}) {
      if (command === 'build') return {build: {copyPublicDir: false}};
    },
    configResolved(config) {
      root = config.root;
      publicDir = config.publicDir;
      dir = join(publicDir, 'voice');
      outDir = resolve(root, config.build.outDir);
    },
    async writeBundle() {
      cpSync(publicDir, outDir, {recursive: true, filter: path => path !== dir});
      await buildVoice(dir, readScripts(root), join(outDir, 'voice'), join(root, '.local/voice-cache'), message => this.warn(message));
    },
    configureServer(server) {
      refresh();
      server.watcher.add(dir);
      const changed = (file: string) => {
        const name = relative(root, resolve(file)).replaceAll('\\', '/');
        if (!/^src\/coach\/voice\/script\/[^/]+\.json$/.test(name) &&
            !(/^public\/voice\/(ko|en)\//.test(name) && isRecording(name))) return;
        refresh();
        server.ws.send({type: 'custom', event: 'voice:changed'});
      };
      server.watcher.on('add', changed).on('unlink', changed).on('change', changed);
    },
  };
}
