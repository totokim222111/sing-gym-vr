import * as T from 'three';
import { boardRadius, glassBob, glassFragment, GlassPanorama } from './glass';

type BoardGlass = { radius: number; time: number; opacity: number; bob: number; readonly opening: 1 };
const boards = new WeakMap<T.Object3D, BoardGlass>();
export const boardGlass = (group: T.Object3D | null) => group ? boards.get(group) : undefined;

export function registerGlassBoard(group: T.Object3D, width: number) {
  if (!boards.has(group)) boards.set(group, { radius: width >= 500 ? boardRadius : 0, time: 0, opacity: 1, bob: 0, opening: 1 });
}

export function updateGlassBoards(root: T.Object3D, time: number) {
  for (const child of root.children) {
    const state = boards.get(child);
    if (!state) continue;
    state.time = time;
    state.bob = glassBob(time);
  }
}

export function menuGlass(mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, punchLabel = false) {
  const panorama = new GlassPanorama();
  const uniforms = {
    ...panorama.uniforms,
    uArBounds: { value: new T.Vector4() }, // center x/y, half width/height in metres
    uArMode: { value: punchLabel ? 3 : 0 }, // rectangle, portrait, or atlas labels
    uArOpacity: { value: punchLabel ? .85 : .945 }, uArTime: { value: 0 },
    uArBoard: { value: new T.Vector3(0, 1, 0) }, // radius, opacity, bob
    uArOffset: { value: mesh.position }, uArScale: { value: mesh.scale },
    uArArtScale: { value: new T.Vector2(1, 1) },
    uArStarted: { value: -100 },
  };
  mesh.material.customProgramCacheKey = () => punchLabel ? 'ar-punch' : 'ar-menu';
  mesh.material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      uniform vec3 uArBoard,uArOffset,uArScale;
      varying vec3 vArWorld;
      varying vec2 vArLocal,vArUv;
      ${punchLabel ? 'attribute vec2 glassUv;' : ''}
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vArLocal=position.xy;
      vArUv=${punchLabel ? 'glassUv' : 'uv'};
      if(uArBoard.x>.0){
        float x=transformed.x*uArScale.x+uArOffset.x;
        transformed.z+=uArBoard.x-sqrt(max(0.,uArBoard.x*uArBoard.x-x*x));
      }
      transformed.y+=uArBoard.z/max(.00001,uArScale.y);
      vArWorld=(modelMatrix*vec4(transformed,1.)).xyz;
    `);
    shader.fragmentShader = `
      varying vec3 vArWorld;
      varying vec2 vArLocal,vArUv;
      uniform vec4 uArBounds;
      uniform float uArMode,uArOpacity,uArTime,uArStarted;
      uniform vec3 uArBoard,uArScale;
      uniform vec2 uArArtScale;
      ${glassFragment}
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec2 uvAr=vMapUv;
        float reveal=uArBoard.y;
        if(uArStarted>=0.){
          reveal*=smoothstep(0.,.15,uArTime-uArStarted);
          uvAr=(uvAr-.5)/(.92+.08*reveal)+.5;
        }
        if(uArMode==2.)uvAr=(vMapUv-.5)*uArArtScale+.5;
        vec4 sampled=texture2D(map,uvAr);
        if(any(lessThan(uvAr,vec2(0.)))||any(greaterThan(uvAr,vec2(1.))))sampled.a=0.;
        if(uArMode>0.){
          vec2 q=(vArLocal-uArBounds.xy)*uArScale.xy;
          vec2 size=uArBounds.zw*uArScale.xy;
          if(uArStarted>=0.)q/=.92+.08*reveal;
          if(uArMode==3.){
            size=vec2(.115,.039);
            q=(vArUv-.5)*vec2(.252,.092);
          }
          float radius=uArMode==3.?size.y:min(.014,size.y*.4);
          float sd=uArMode==2.?length(q)-min(size.x,size.y):arRoundBox(q,size,radius);
          vec4 glass=vec4(0.);
          if(sd<.048){
            if(uArMode==3.)glass=arGlass(q,size,sd,vArWorld,uArTime,1.,uArOpacity,0.,arEdge);
            else {
              // A stationary, low-contrast edge keeps Korean detail and thin strokes clean in stereo.
              float aa=max(fwidth(sd)*.66,.00035);
              float mask=1.-smoothstep(-aa,aa,sd);
              float edge=1.-smoothstep(0.,aa*1.8,abs(sd+.001));
              float top=clamp(.5+.5*q.y/max(.002,size.y),0.,1.);
              vec3 base=mix(vec3(.0028,.010,.022),vec3(.006,.029,.052),top);
              glass=vec4(mix(base,vec3(.20,.49,.59),edge*.39),mask*uArOpacity);
            }
          }
          sampled=arOver(sampled,glass);
        }
        diffuseColor*=vec4(sampled.rgb,sampled.a*reveal);
      #endif
    `);
  };
  mesh.onBeforeRender = (_renderer, scene) => {
    const state = boardGlass(mesh.parent);
    const time = state?.time ?? performance.now() / 1000;
    uniforms.uArTime.value = time;
    uniforms.uArBoard.value.set(state?.radius ?? 0, state?.opacity ?? 1, state?.bob ?? 0);
    if (uniforms.uArMode.value) panorama.update(scene);
  };
  mesh.material.addEventListener('dispose', () => panorama.dispose());
  return uniforms;
}
