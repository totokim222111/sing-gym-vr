import {environmentTextureLimit} from './textureBudget';
import {readFile, stat} from 'node:fs/promises';
import sharp from 'sharp';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {afterEach, expect, it, vi} from 'vitest';
import {ambientBackdropAsset} from '../flow/backdrop';
import {environments} from './catalog';
import {environments as registeredEnvironments, loadEnvironment} from './registry';
import {sceneryAssets} from './prefetchAssets';
import bands from './zenithBands.json';
import layouts from './backgroundLayouts.json';

// Inspect the materials the registry actually builds. The browser pole test also
// perturbs the live shader charts, including for procedural stars without maps.
function checkSkyCharts(id:string,root:T.Object3D){
  root.traverse(object=>{
    if(!(object instanceof T.Mesh)||!(object.geometry instanceof T.SphereGeometry)||
      object.geometry.parameters.radius<100)return;
    for(const mat of Array.isArray(object.material)?object.material:[object.material]){
      if(!(mat instanceof T.ShaderMaterial)){
        expect(mat.map,id+' spherical sky must use a direction shader').toBeFalsy();
        continue;
      }
      const source=mat.fragmentShader;
      expect(source,id+' spherical sky reads interpolated mesh UVs')
        .not.toMatch(/texture(?:2D|Grad)?\s*\(\s*\w+\s*,\s*vUv\b/);
      const longitude=/atan\(\s*(\w+)\.x\s*,\s*-\s*\1\.z\s*\)/;
      if(longitude.test(source)&&/texture(?:2D|Grad)?\(/.test(source)){
        // Finite, fully faded panorama strips may short-circuit directly to zenith.
        expect(source,id+' unbounded longitude sampling').toMatch(/capEnd|(?:q\.y|v)>=1\.0[37]\?zenith:/);
      }
    }
  });
}

it('keeps every zenith transition at least twelve degrees wide and clear of the pole',()=>{
  for(const [id,[start,end]] of Object.entries(bands)){
    expect(start,id).toBeGreaterThanOrEqual(30);
    expect(end-start,id).toBeGreaterThanOrEqual(12);
    expect(end,id).toBeLessThan(90);
  }
});

it.each(Object.entries(layouts as Record<string,number[]>))('%s keeps its authored detail above the horizon',async (key,[rows,,horizon,span,width=5504,peak=20])=>{
  const authored=await sharp(`public/environments/${key}.webp`).metadata();
  const baked=await sharp(`public/environments/${key}-hires.webp`).metadata();
  expect([baked.width,baked.height]).toEqual([width,rows]);
  // Same warp as kit/background.ts, evaluated where the horizon boost has ended.
  const inner=(rows<=480?4:5)/span,ramp=(rows<=480?4:8)/span,area=2*(inner+ramp/2);
  expect(Math.min(horizon,1-horizon)*span).toBeGreaterThan(0);
  const density=Math.min(peak*span/rows,.7/area),upper=(1-density*area)/(1-area);
  // Fewer rows than the chart holds turn stars, spires and cloud edges into vertical streaks.
  expect(rows*upper/span).toBeGreaterThan(.8*authored.height!/span);
});

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('lists every registered venue in the catalog and prefetch manifest',()=>{
  const catalogIds=environments.map(({id})=>id).sort();
  expect(registeredEnvironments.map(({id})=>id).sort()).toEqual(catalogIds);
  expect(Object.keys(sceneryAssets).sort()).toEqual(catalogIds);
});

it.each(environments)('$id prefetch exactly covers runtime assets and lobby thumbnails',async ({id,thumb,fixedMood})=>{
  const requested = new Set<string>();
  vi.stubGlobal('document',{
    baseURI:'http://localhost/play.html',
    createElement:()=>({getContext:()=>({drawImage(){}})}),
  });
  const record = (url:string) => {
    const {pathname,search} = new URL(url,document.baseURI);
    requested.add(pathname.slice(1)+search);
    return pathname.slice(1);
  };
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((url,onLoad)=>{
    const path=record(url);
    const texture=new T.Texture<HTMLImageElement>();
    void sharp('public/'+path).metadata().then(({width,height})=>{
      texture.image={width,height} as HTMLImageElement;
      onLoad?.(texture);
    });

    return texture;
  });
  vi.spyOn(T.ImageLoader.prototype,'loadAsync').mockImplementation(async url=>{
    record(url);
    return {} as HTMLImageElement;
  });
  vi.stubGlobal('fetch',async (url:URL)=>{
    return new Response(Uint8Array.from(await readFile('public/'+record(url.href))));
  });
  vi.spyOn(GLTFLoader.prototype,'loadAsync').mockImplementation(async function(this:GLTFLoader,url){
    const bytes=await readFile('public/'+record(url));
    return this.parseAsync(Uint8Array.from(bytes).buffer,'');
  });

  for(const mood of fixedMood?[fixedMood]:['day','night']){
    const scene = new T.Scene(), camera = new T.PerspectiveCamera();
    scene.userData.mood=mood;
    const env = loadEnvironment(id,{scene,quality:'high'});
    try{
      env.update(0,0,camera);
      await env.ready;
      checkSkyCharts(id,env.root);
      env.update(1,0,camera);
      expect(env.stats.textureBytes,id+' RGBA8 including mipmaps').toBeLessThanOrEqual(environmentTextureLimit(id));
    }finally{env.dispose();}
  }
  if(!thumb)throw Error(id+' is missing a catalog thumbnail');
  requested.add(thumb);
  if(!fixedMood)requested.add('environments/'+id+'/thumb-night.webp');
  const ambient=ambientBackdropAsset(id);
  if(ambient)requested.add(ambient);

  const files=sceneryAssets[id];
  expect([...files].sort()).toEqual([...requested].sort());
  for(const path of files)expect((await stat('public/'+path.split('?')[0])).isFile(),path).toBe(true);
});
