import * as T from 'three';
import { finish, fogGLSL, fogUniforms, vertexWorld } from '../kit';
import type { EnvironmentSettings } from '../types';

/** Box hedges clipped into open scrolls. The path tangent sets the bevel on
 * both shoulders, so the garden reads as planted volume at eye height. */
export function parterres(settings:EnvironmentSettings){
  const vertices:number[]=[],indices:number[]=[];
  for(const side of [-1,1])for(let bed=0;bed<8;bed++){
    const z=19-bed*10.6;
    if((side<0&&Math.abs(z+5)<5.4)||(side>0&&Math.abs(z-16)<5.4))continue;
    for(const end of [-1,1]){
      let previous=-1;
      for(let j=0;j<=22;j++){
        const q=j/22,a=q*5.65+(bed%2)*.38,r=1.55-1.28*q;
        const x=side*(8.8+r*Math.cos(a)),along=z+end*(1.75+1.03*r*Math.sin(a));
        const dx=side*(-1.28*Math.cos(a)-5.65*r*Math.sin(a));
        const dz=end*1.03*(-1.28*Math.sin(a)+5.65*r*Math.cos(a));
        const length=Math.hypot(dx,dz),nx=dz/length,nz=-dx/length;
        const start=vertices.length/3;
        for(const [width,h] of [[-.20,0],[-.215,.37],[-.16,.48],[.16,.48],[.215,.37],[.20,0]]){
          vertices.push(x+nx*width,-.29+h+.035*Math.sin(a)*h,along+nz*width);
        }
        if(previous>=0)for(let k=0;k<5;k++){
          const b=previous+k,c=start+k;indices.push(b,c,b+1,b+1,c,c+1);
        }
        previous=start;
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},side:T.DoubleSide,
    uniforms:fogUniforms(settings),vertexShader:vertexWorld,fragmentShader:`${fogGLSL}
    void main(){
      vec3 n=normalize(vNormal);if(!gl_FrontFacing)n=-n;
      float fleck=sin(vWorld.z*38.+vWorld.x*17.)*sin(vWorld.x*29.-vWorld.y*41.);
      float light=.49+.57*max(0.,dot(n,normalize(vec3(.69,.35,-.63))));
      vec3 c=vec3(.097,.143,.069)*light*(.94+.10*fleck);
      if(landscapeAmount>.5)c*=vec3(.21,.30,.43);else c=aerial(c);
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='clipped-box-scrolls';return {object};
}
