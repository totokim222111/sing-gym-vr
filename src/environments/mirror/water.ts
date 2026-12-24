import * as T from 'three';
import {finish,type imageAsset,type Motion} from '../kit';
import {lakeGLSL,lakeLightGLSL,timeUniforms,WATER} from './light';

type Asset=ReturnType<typeof imageAsset>;
export interface LakeTextures {plate:T.Texture;salt:Asset;stone:Asset;map:Asset}
export const lakeUniforms=(t:LakeTextures,clock:Motion)=>({...timeUniforms(clock),plate:{value:t.plate},salt:{value:t.salt.texture},stone:{value:t.stone.texture},map:{value:t.map.texture}});

/** The lake itself, out to the horizon. Drawn after the stones and their images. */
export function lakeFloor(textures:LakeTextures,clock:Motion){
  const position:number[]=[],index:number[]=[],sides=48,radii=[4.6,9,18,40,110,320,940];
  radii.forEach((r,j)=>{for(let i=0;i<=sides;i++){const a=2*Math.PI*i/sides;position.push(Math.sin(a)*r,WATER,-Math.cos(a)*r+(j<2?1.5:0));
    if(j&&i<sides){const o=(j-1)*(sides+1)+i,q=o+sides+1;index.push(o,o+1,q,o+1,q+1,q);}}});
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));geometry.setIndex(index);geometry.computeBoundingSphere();
  const material=new T.ShaderMaterial({side:T.DoubleSide,defines:{AUTHORED_NIGHT:1,OWN_LANE:1},uniforms:lakeUniforms(textures,clock),
    vertexShader:`varying vec3 vWorld;void main(){vWorld=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vWorld;${lakeLightGLSL}${lakeGLSL}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        gl_FragColor=vec4(lake(vWorld.xz,ray,vec4(0.)),1.);${finish}
      }`});
  const object=new T.Mesh(geometry,material);object.name='salt-lake';object.renderOrder=2;return {object};
}

/** Depth just in front of the water for something mirrored in it, so an image never hides a real foot
 * and nearer images still cover farther ones. `below` is the mirrored place. */
export const imageDepthGLSL=`
  vec4 onWater(vec3 below,float lead){
    vec4 c=projectionMatrix*viewMatrix*vec4(below,1.);
    float s=(cameraPosition.y-WATER)/max(.0001,cameraPosition.y-below.y);
    vec4 h=projectionMatrix*viewMatrix*vec4(mix(cameraPosition,below,s),1.);
    float plane=h.z/h.w;
    c.z=(plane-.010*(1.-c.z/c.w)-lead)*c.w;return c;
  }`;
