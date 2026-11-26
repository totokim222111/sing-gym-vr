import { chromium } from '@playwright/test';
import { mkdir, stat } from 'node:fs/promises';
import sharp from 'sharp';

const base = process.env.LOBBY_URL ?? 'http://127.0.0.1:5233';
const maxBytes = 60_000;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 512 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/ambient-capture.html', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="UTF-8"><script type="module">
      import * as T from '/node_modules/.vite/deps/three.js';
      import {environments,loadEnvironment} from '/src/environments/registry.ts';
      const renderer = new T.WebGLRenderer({preserveDrawingBuffer:true});
      renderer.setSize(1024,512);
      const target = new T.WebGLCubeRenderTarget(512,{type:T.HalfFloatType});
      const eye = new T.CubeCamera(.04,2000,target);
      eye.position.set(0,1.6,0);
      const output = new T.Scene();
      const material = new T.ShaderMaterial({
        uniforms:{cube:{value:target.texture}},
        vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:\`
          varying vec2 coord;
          uniform samplerCube cube;
          void main(){
            float yaw=(coord.x-.5)*6.283185307, pitch=(coord.y-.5)*3.141592654;
            vec3 ray=vec3(sin(yaw)*cos(pitch),sin(pitch),-cos(yaw)*cos(pitch));
            gl_FragColor=vec4(textureCube(cube,ray).rgb,1.);
            #include <colorspace_fragment>
          }\`,
      });
      const screen=new T.Mesh(new T.PlaneGeometry(2,2),material);
      screen.frustumCulled=false;
      output.add(screen);
      window.ambient={
        ids:environments.map(env=>env.id),
        async capture(id){
          const scene=new T.Scene();
          scene.userData.mood='day';
          const environment=loadEnvironment(id,{scene});
          try{
            await environment.ready;
            eye.updateMatrixWorld();
            environment.update(12,0,eye);
            eye.update(renderer,scene);
            renderer.render(output,new T.Camera());
            return renderer.domElement.toDataURL('image/png').split(',')[1];
          }finally{environment.dispose();}
        },
      };
    </script>`,
  }));
  await page.goto(base + '/ambient-capture.html',{waitUntil:'commit'});
  await page.waitForFunction(() => window.ambient);
  const ids = await page.evaluate(() => window.ambient.ids);
  if (ids.length !== 14) throw Error('Expected 14 venues, got ' + ids.length);
  for (const id of ids) {
    const pixels = Buffer.from(await page.evaluate(id => window.ambient.capture(id), id), 'base64');
    const folder = `public/environments/${id}`;
    const file = folder + '/ambient.webp';
    await mkdir(folder, { recursive: true });
    const softened = await sharp(pixels).extend({ left: 24, right: 24, top: 0, bottom: 0, extendWith: 'repeat' })
      .blur(1.2).toBuffer();
    for (let quality = 84; quality >= 20; quality -= 8) {
      await sharp(softened).extract({ left: 24, top: 0, width: 1024, height: 512 }).webp({ quality }).toFile(file);
      if ((await stat(file)).size <= maxBytes) break;
    }
    const { size } = await stat(file);
    if (size > maxBytes) throw Error(`${id} exceeds 60 KB`);
    console.log(id, size);
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await browser.close();
}
