import * as T from 'three';
import {routeProps,type imageAsset,type Placement} from '../kit';
import type {EnvironmentSettings} from '../types';

/** The pier's furniture: every piece turns its grain its own way and the lamps keep their own pigment. */
export function pierProps(settings:EnvironmentSettings,places:Placement[],detailDistance:number,surface:ReturnType<typeof imageAsset>){
  const part=routeProps('lake',settings,places,detailDistance,surface);
  const mesh=part.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  const mat=mesh.material;
  mat.vertexShader=mat.vertexShader.replace('varying vec2 response;','varying vec2 response;flat varying vec2 anchor;')
    .replace('base=color;','base=color;anchor=instanceMatrix[3].xz;');
  mat.fragmentShader=mat.fragmentShader.replace('varying vec2 response;','varying vec2 response;flat varying vec2 anchor;')
    .replace('vec2 tiled=fract(coords*.91)*.49+tile*.5+.005;',`
      float turn=fract(sin(dot(anchor,vec2(127.1,311.7)))*43758.5453)*6.2831853;
      float wood=step(.75,rough)*(1.-step(.87,rough));
      turn=mix(turn,sin(turn)*.29,wood);
      coords=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*coords;
      vec2 tiled=fract(coords*.91+vec2(turn*.63,turn*.91))*.49+tile*.5+.005;`)
    .replace('gl_FragColor=vec4(aerial(mix(lit,base*1.25,response.y)),1.);',`
      vec3 lamp=mix(base,vec3(.30,.176,.063),.64);
      lamp*=min(1.,.205/max(.001,dot(lamp,vec3(.2126,.7152,.0722))));
      gl_FragColor=vec4(aerial(mix(lit,lamp,response.y)),1.);`);
  return part;
}
