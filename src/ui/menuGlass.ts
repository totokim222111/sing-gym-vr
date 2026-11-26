import * as T from 'three';
import { boardRadius, glassBob, glassFragment, glassIntro, GlassPanorama } from './glass';

type BoardGlass = { radius: number; time: number; opening: number; bob: number };
const boards = new WeakMap<T.Object3D, BoardGlass>();
export const boardGlass = (group: T.Object3D | null) => group ? boards.get(group) : undefined;

export function registerGlassBoard(group: T.Object3D, width: number) {
  if (!boards.has(group)) boards.set(group, { radius: width >= 500 ? boardRadius : 0, time: 0, opening: 1, bob: 0 });
}

export function updateGlassBoards(root: T.Object3D, time: number, age: number) {
  for (const child of root.children) {
    const state = boards.get(child);
    if (!state) continue;
    state.time = time;
    state.opening = .025 + .975 * T.MathUtils.smoothstep(age, 0, glassIntro);
    state.bob = glassBob(time);
  }
}

export function menuGlass(mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, punchLabel = false) {
  const panorama = new GlassPanorama();
  const uniforms = {
    ...panorama.uniforms,
    uArBounds: { value: new T.Vector4() }, // center x/y, half width/height in metres
    uArMode: { value: punchLabel ? 3 : 0 }, // rectangle, portrait, or atlas labels
    uArOpacity: { value: punchLabel ? .72 : .55 }, uArTime: { value: 0 },
    uArBoard: { value: new T.Vector3(0, 1, 0) }, // radius, opening, bob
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
      float y=transformed.y*uArScale.y+uArOffset.y;
      transformed.y+=(y*(uArBoard.y-1.)+uArBoard.z)/max(.00001,uArScale.y);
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
        float opening=uArBoard.y;
        if(uArStarted>=0.)opening=.025+.975*smoothstep(0.,.18,uArTime-uArStarted);
        if(uArMode==2.)uvAr=(vMapUv-.5)*uArArtScale+.5;
        if(uArStarted>=0.)uvAr.y=(uvAr.y-.5)/opening+.5;
        vec4 sampled=texture2D(map,uvAr);
        if(any(lessThan(uvAr,vec2(0.)))||any(greaterThan(uvAr,vec2(1.))))sampled.a=0.;
        if(uArMode>0.){
          vec2 q=(vArLocal-uArBounds.xy)*uArScale.xy;
          vec2 size=uArBounds.zw*uArScale.xy;
          if(uArStarted>=0.)q.y/=opening;
          if(uArMode==3.){
            size=vec2(.115,.039);
            q=(vArUv-.5)*vec2(.252,.092);
          }
          float radius=uArMode==3.?size.y:min(.023,size.y*.6);
          float sd=uArMode==2.?length(q)-min(size.x,size.y):arRoundBox(q,size,radius);
          vec4 glass=vec4(0.);
          if(sd<.048)glass=arGlass(q,size,sd,vArWorld,uArTime,opening,uArOpacity,uArMode==2.?0.:1.,arEdge);
          sampled=arOver(sampled,glass);
        }
        diffuseColor*=sampled;
      #endif
    `);
  };
  mesh.onBeforeRender = (_renderer, scene) => {
    const state = boardGlass(mesh.parent);
    const time = state?.time ?? performance.now() / 1000;
    uniforms.uArTime.value = time;
    uniforms.uArBoard.value.set(state?.radius ?? 0, state?.opening ?? 1, state?.bob ?? 0);
    if (uniforms.uArMode.value) panorama.update(scene);
  };
  mesh.material.addEventListener('dispose', () => panorama.dispose());
  return uniforms;
}
