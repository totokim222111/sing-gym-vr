import {readdirSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parseSync, Visitor} from 'rolldown/utils';
import type {Plugin} from 'vite';
import {readScripts} from './index.mjs';

const virtual = 'virtual:hud-glyphs';
const scripts = 'src/coach/voice/script/';
const uiFolders = ['app', 'ui', 'menu', 'flow', 'progress', 'coach/rig'];
const isUiPath = (file: string) => uiFolders.some(dir => file.startsWith('src/' + dir + '/')) &&
  /\.(?:ts|html)$/.test(file) && !/\.(?:test|d)\.ts$/.test(file);
const isSongPath = (file: string) => /^public\/songs\/[^/]+\/(?:song|chart\.[a-z]+)\.json$/.test(file);
const ascii = Array.from({length: 95}, (_, i) => String.fromCharCode(32 + i)).join('');

export function hudGlyphs(): Plugin {
  let root: string;
  return {
    name: 'hud-glyphs',
    configResolved(config) {root = config.root;},
    resolveId(id) {if (id === virtual) return '\0' + virtual;},
    load(id) {
      if (id !== '\0' + virtual) return;
      const chars = new Set(ascii + '°×−·←→↑↓');
      const collect = (value: string) => {
        for (const char of value.normalize('NFC')) {
          if (!/\s|\p{C}/u.test(char)) chars.add(char);
        }
      };
      const files = (dir: string) => readdirSync(join(root, dir), {recursive: true, withFileTypes: true})
        .filter(file => file.isFile()).map(file => relative(root, join(file.parentPath, file.name)).replaceAll('\\','/'));
      for (const file of files('src').filter(file => isUiPath(file) || file.startsWith(scripts))) {
        this.addWatchFile(join(root, file));
        if (file.startsWith(scripts)) continue;
        const source = readFileSync(join(root, file), 'utf8');
        if (file.endsWith('.html')) {
          collect(source);
          continue;
        }
        const parsed = parseSync(file, source);
        if (parsed.errors.length) this.error('HUD 글자 목록을 만들 수 없습니다. ' + file);
        new Visitor({
          Literal(node) {if (typeof node.value === 'string') collect(node.value);},
          TemplateElement(node) {collect(node.value.cooked ?? node.value.raw);},
        }).visit(parsed.program);
      }
      for (const doc of readScripts(root)) for (const line of doc.lines) {collect(line.ko);collect(line.en);}
      for (const file of files('public/songs').filter(isSongPath)) {
        this.addWatchFile(join(root, file));
        const data = JSON.parse(readFileSync(join(root, file), 'utf8'));
        for (const key of ['title', 'artist']) if (typeof data[key] === 'string') collect(data[key]);
      }
      // New sword glyphs occupy the end of the atlas so boxing keeps its original glyph UVs and mip samples.
      const swordOnly='듀베';
      const sorted=[...chars].sort();
      const seed=sorted.filter(char=>!swordOnly.includes(char)).concat(sorted.filter(char=>swordOnly.includes(char)));
      return 'export default ' + JSON.stringify(seed.join(''));
    },
    hotUpdate({file, modules}) {
      const name = relative(root, file).replaceAll('\\', '/');
      if (!isUiPath(name) && !name.startsWith(scripts) && !isSongPath(name)) return;
      const glyphs = this.environment.moduleGraph.getModuleById('\0' + virtual);
      if (glyphs) return [...new Set([...modules, glyphs])];
    },
  };
}
