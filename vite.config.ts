import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { fileURLToPath } from 'node:url';
import { songFolders } from './tools/songs/plugin';
import { voiceFolders } from './tools/voice/plugin';
import { hudGlyphs } from './tools/voice/glyphs';

function loadingPictures():Plugin {
  const dir=fileURLToPath(new URL('./public/assets/loading/',import.meta.url));
  function index(){
    mkdirSync(dir,{recursive:true});
    const pictures=readdirSync(dir,{withFileTypes:true}).filter(file=>file.isFile() && /\.webp$/i.test(file.name)).map(file=>file.name).sort();
    const path=join(dir,'index.json'), json=JSON.stringify(pictures,null,2)+'\n';
    let previous='';
    try{previous=readFileSync(path,'utf8');}catch{/* first build */}
    if(previous!==json)writeFileSync(path,json);
  }
  return {name:'loading-pictures',buildStart:index,configureServer(server){
    index();server.watcher.add(dir);
    server.watcher.on('all',(event,path)=>{
      if(['add','unlink'].includes(event)&&path.replaceAll('\\','/').includes('/assets/loading/')&&/\.webp$/i.test(path))index();
    });
  }};
}

export default defineConfig(({ mode }) => {
  const studioBuild = randomUUID();
  // Changed models, portraits and song companions get new URLs on the next private build.
  const coachDir=fileURLToPath(new URL('./public/models/hiit/',import.meta.url));
  const coachRevisions:Record<string,string>={};
  if(mode!=='send'&&mode!=='test'&&existsSync(coachDir)){
    for(const name of readdirSync(coachDir,{recursive:true,encoding:'utf8'})){
      if(!/\.(glb|webp)$/.test(name))continue;
      coachRevisions[name.replaceAll('\\','/')]=createHash('sha256').update(readFileSync(join(coachDir,name))).digest('hex').slice(0,16);
    }
  }
  const versionFile = JSON.stringify({ id: studioBuild });
  return {
    appType: 'mpa',
    define: {
      // The workout is bundled with the game, never the uploader.
      __COACH_REVISIONS__:JSON.stringify(coachRevisions),
      __HIIT__: JSON.stringify(mode !== 'send'),
      __GYM_AWARD_FILES__: JSON.stringify(readdirSync(new URL('./public/assets/milestones/',import.meta.url))
        .filter(name=>name.endsWith('.webp')).sort().map(name=>'assets/milestones/'+name)),
    },
    base: mode === 'nas' || mode === 'send' ? '/' : './',
    resolve: { alias: { '@rig2d': fileURLToPath(new URL('./packages/rig2d/src', import.meta.url)) } },
    plugins: mode === 'send' ? [{
      name: 'send-fonts',
      apply: 'build',
      writeBundle(options) {
        const fonts = join(options.dir!, 'fonts');
        mkdirSync(fonts, { recursive: true });
        for (const font of ['noto-sans-kr', 'oxanium'])
          copyFileSync(join('public', 'fonts', font + '.woff2'), join(fonts, font + '.woff2'));
      },
    }] : [{
      name: 'note-address',
      generateBundle(_options,bundle) {
        this.emitFile({ type: 'asset', fileName: 'hiit/index.html', source: '<!doctype html><html lang="ko"><meta charset="utf-8"><title>HIIT</title><meta http-equiv="refresh" content="0;url=/?mode=hiit"><a href="/?mode=hiit">HIIT 열기</a></html>\n' });
        if (mode === 'nas') {
          this.emitFile({ type: 'asset', fileName: 'note/build-id.json', source: versionFile });
          return;
        }
        for(const item of Object.values(bundle)) if(item.type==='chunk' &&
          Object.keys(item.modules).some(id=>/\/src\/(lab|chartgen|send)\//.test(id.replaceAll('\\','/'))))
          this.error('공개판에 스튜디오 코드가 들어갔어요. '+item.fileName);
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/note/build-id.json' && mode === 'nas') {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'no-store');
            res.end(versionFile);
            return;
          }
          if (/^\/note\/?(?:\?|$)/.test(req.url ?? '')) req.url = '/chart-maker.html';
          if (/^\/hiit\/?$/.test(req.url ?? '')) {
            res.statusCode = 302;
            res.setHeader('Location', '/?mode=hiit');
            res.end();
            return;
          }
          next();
        });
      },
      transformIndexHtml(html, ctx) {
        if (ctx.path === '/chart-maker.html' && mode === 'nas')
          return html.replace('<head>', `<head><meta name="studio-build" content="${studioBuild}">`);
        if (!ctx.server && ctx.path === '/index.html') {
          return html.replace('<head>', `<head><script>const url=new URL(location.href);if(url.searchParams.has('demo')){url.searchParams.delete('demo');history.replaceState(null,'',url)}</script>`);
        }
      }
    }, loadingPictures(), songFolders(), voiceFolders(), hudGlyphs(), ...(mode === 'https' ? [basicSsl()] : [])],
    optimizeDeps: { include: ['fft.js', 'fflate'] },
    server: { watch: { ignored: ['**/.local/**', '**/release/**'] } },
    // The server integration suites run separately with vitest --root server.
    test: { exclude: ['**/node_modules/**', '**/dist/**', '.local/**', 'release/**', 'server/**'] },
    build: {
      outDir: mode === 'send' ? '.local/send-web' : mode === 'nas' ? '.local/dist-nas' : '.local/dist-public',
      copyPublicDir: mode !== 'send',
      emptyOutDir: true,
      rollupOptions: {
        input: mode === 'send' ? fileURLToPath(new URL('./send.html', import.meta.url)) : {
          index: fileURLToPath(new URL('./index.html', import.meta.url)),
          ...(mode === 'nas' ? {chartMaker: fileURLToPath(new URL('./chart-maker.html', import.meta.url))} : {}),
        },
      },
    },
  };
});
