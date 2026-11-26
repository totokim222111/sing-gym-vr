import {fogUniforms} from './core';
import {distanceView} from './neogym-scenery';
import type {EnvironmentSettings} from '../types';

/** Feather the landscape's bottom row into the matching ground atmosphere. */
export function horizonView(id:string,top:string,bottom:string,rise:number,span:number,settings:EnvironmentSettings,fade:[number,number]){
  const view=distanceView(id,top,bottom,rise,span);
  const material=view.object.material;
  Object.assign(material.uniforms,fogUniforms(settings));
  material.uniforms.horizonFade={value:fade};
  material.fragmentShader='uniform vec3 haze; uniform vec2 horizonFade;\n'+
    material.fragmentShader.replace('gl_FragColor=vec4(c,1.);',
      'c=mix(haze,c,smoothstep(horizonFade.x,horizonFade.y,r.y));gl_FragColor=vec4(c,1.);');
  return view;
}

// Use the same swatch in the far ground and the bottom of the landscape.
// The last metres of the ground converge exactly to haze, beyond kit height fog's cap.
export const fadeGroundGLSL = `
  vec3 meetHorizon(vec3 c, vec2 p, float start, float end){
    return mix(c,haze,smoothstep(start,end,length(p-cameraPosition.xz)));
  }
`;
