import * as T from 'three';
import {finish,fogGLSL,fogUniforms,vertexWorld} from '../kit';
import {fixtureLight} from '../kit/fixtureLight';
import type {LightCard} from '../kit/fixtureLight';
import type {Motion} from '../kit';
import type {EnvironmentSettings} from '../types';
import {nightPalette} from '../../render/mood';

// Follow the inner edge of the haunch and continue under the crossbeam.
const contour=[
  [-7.48,2.88],[-7.48,3.20],[-6.46,4.15],[-5.43,4.36],[-5.39,4.465],
  [5.39,4.465],[5.43,4.36],[6.46,4.15],[7.48,3.20],[7.48,2.88],
];

export function gateLighting(gates:number[],settings:EnvironmentSettings,clock:Motion){
  const positions:number[]=[],levels:number[]=[],coords:number[]=[],cards:LightCard[]=[];
  const corners=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
  const coolWhite=[.225,.72,.83] as const;
  for(const z of gates){
    const gain=1-.67*T.MathUtils.smoothstep(-z,17,49);
    for(let i=1;i<contour.length;i++){
      const [ax,ay]=contour[i-1],[bx,by]=contour[i];
      const width=i===5?.040:.060;
      const length=Math.hypot(bx-ax,by-ay);
      const nx=-(by-ay)/length,ny=(bx-ax)/length;
      // A narrow frosted insert wraps from the underside onto both edges.
      for(const [offsetA,za,offsetB,zb] of [[0,-.086,0,.086],[0,.086,width,.139],[width,-.139,0,-.086]]){
        for(const [u,v] of corners){
          const rim=T.MathUtils.lerp(offsetA,offsetB,v);
          positions.push(T.MathUtils.lerp(ax,bx,u)+nx*rim,T.MathUtils.lerp(ay,by,u)+ny*rim,z+T.MathUtils.lerp(za,zb,v));
          levels.push(gain);coords.push(u,v);
        }
      }
      if(i===1||i===9)continue;
      for(const face of [-1,1])cards.push({
        center:[(ax+bx)*.5,(ay+by)*.5,z+.152*face],
        across:[(bx-ax)*.5,(by-ay)*.5,0],up:[nx*.15,ny*.15,0],
        color:[coolWhite[0]*gain*.09,coolWhite[1]*gain*.09,coolWhite[2]*gain*.09],
      });
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  geometry.setAttribute('level',new T.Float32BufferAttribute(levels,1));
  // vertexWorld also reads the normal; the light insert uses only its world position.
  geometry.computeVertexNormals();
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:{...fogUniforms(settings),diffuser:{value:new T.Vector3(...coolWhite)}},
    vertexShader:'attribute float level; varying vec2 coord; varying float gain;'+
      vertexWorld.replace('vec4 world=', 'coord=uv; gain=level; vec4 world='),
    fragmentShader:fogGLSL+`
      uniform vec3 diffuser;varying vec2 coord;varying float gain;
      void main(){
        float frosted=.65+.35*pow(max(0.,sin(coord.y*3.14159)),.55);
        vec3 light=diffuser*frosted*gain;
        if(landscapeAmount>.5){
          float inner=1.-smoothstep(4.8,7.3,abs(vWorld.x));
          float fade=1.-.89*smoothstep(24.,42.,-vWorld.z);
          light=vec3(.089,.67,.81)*frosted*gain*mix(.76,.41,inner)*fade;
        }
        gl_FragColor=vec4(aerial(light),1.);
        ${finish}
      }`,
  });
  const object=new T.Mesh(geometry,material);
  object.name='recessed-gate-diffusers';
  const halos=fixtureLight(cards,settings,clock);
  return [{object,mood(night:boolean){
    material.uniforms.haze.value.set(night?nightPalette('neogym').fog:settings.fog.color);
    halos.object.visible=!night;
  }},halos];
}
