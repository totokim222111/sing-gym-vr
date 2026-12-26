// One HTML file with everything inside: node art/hiit-coach/preview/build.mjs <out.html> <id>=<workout.glb>,<casual.glb> …
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
const coaches = [{ id: 'chatjip', name: '지피짱' }, { id: 'claude', name: '클로드짱' }, { id: 'gemhwang', name: '젬짱' }, { id: 'deepseek', name: '딥시크짱' }, { id: 'grok', name: '그록짱' }];
const [out, ...people] = process.argv.slice(2), here = new URL('.', import.meta.url), b64 = async f => (await readFile(f)).toString('base64');
const code = (await build({ entryPoints: [new URL('main.ts', here).pathname.replace(/^\/(\w:)/, '$1')], write: false, bundle: true, minify: true, format: 'esm', target: 'es2022', define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '""' }, logLevel: 'error' })).outputFiles[0].text;
const list = [];
for (const a of people) { const [id, files] = a.split('='), [gym, casual] = files.split(','); list.push({ id, name: coaches.find(c => c.id === id).name, gym: await b64(gym), casual: await b64(casual ?? gym) }); }
const data = { list, fonts: { HiitTitle: await b64('public/fonts/jua.woff2'), HiitDigits: await b64('public/fonts/oxanium.woff2') } };
const page = (await readFile(new URL('page.html', here), 'utf8')).replace('/*DATA*/', () => 'window.coachData=' + JSON.stringify(data)).replace('/*CODE*/', () => code.replace(/<\/script/g, '<\\/script'));
await writeFile(out, page); console.log(out, (page.length / 1e6).toFixed(1) + ' MB');
