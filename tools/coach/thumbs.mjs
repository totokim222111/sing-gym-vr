import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import sharp from 'sharp';

const origin = 'http://127.0.0.1:5231';
const source = `
  import { OrthographicCamera, Scene, WebGLRenderer } from 'three';
  import { Portrait } from '/src/coach/rig/portrait';
  import { coachNames, coachProfile } from '/src/coach/rig/selection';
  import { neutralPose } from '@rig2d/core';

  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearAlpha(0);
  renderer.setSize(320, 320, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-.5, .5, .5, -.5, .1, 10);
  camera.position.z = 2;

  window.coachIds = Object.keys(coachNames);
  window.drawCoach = async id => {
    const portrait = new Portrait(id);
    try {
      await portrait.ready;
      if (portrait.status !== 'ready') throw portrait.error;
      portrait.setFraming(1.24, -.125, .5);
      portrait.apply({ ...neutralPose(), ...coachProfile(id).parameters });
      scene.add(portrait.mesh);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png').split(',')[1];
    } finally {
      portrait.dispose();
    }
  };
`;
const harness = {
  name: 'coach-thumbnail-renderer',
  resolveId(id) { if (id === 'virtual:coach-thumbnails') return '\0'+id; },
  load(id) { if (id === '\0virtual:coach-thumbnails') return source; },
};
const server = await createServer({
  cacheDir: '.local/vite-coach-thumbs',
  plugins: [harness],
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: '127.0.0.1', port: 5231, strictPort: true, watch: null },
});
try {
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] });
  try {
    const page = await browser.newPage();
    await page.route(origin+'/__coach-thumbnails', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><link rel="icon" href="data:,"><script type="module" src="/@id/__x00__virtual:coach-thumbnails"></script>',
    }));
    page.on('pageerror', error => console.error(error));
    page.on('response', response => { if (!response.ok()) console.error(response.status(), response.url()); });
    await page.goto(origin+'/__coach-thumbnails');
    await page.waitForFunction(() => window.drawCoach, undefined, { timeout: 20000 });
    for (const id of await page.evaluate(() => window.coachIds)) {
      const png = await page.evaluate(id => window.drawCoach(id), id);
      await sharp(Buffer.from(png, 'base64')).webp({ lossless: true }).toFile('public/assets/coach/'+id+'/thumb.webp');
      console.log(id+' · 320 × 320');
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
