import * as T from 'three';
import { color, finish } from '../kit';
import type { EnvironmentPart, Motion } from '../kit';
import { bakeHeightAO, paintedLightingGLSL, lightingUniforms, lookNormalGLSL } from '../../render/sceneLook';
import type { LightingPalette } from '../../render/sceneLook';

/** Sparse close 3D cues, outside the portal lane. */
export function lilyPads(clock:Motion,lighting:LightingPalette):EnvironmentPart {
  const shape=new T.Shape();shape.moveTo(0,0);
  for(let i=0;i<=28;i++){const a=.18+i/28*(Math.PI*2-.36);shape.lineTo(Math.cos(a)*.34,Math.sin(a)*.29);}
  shape.lineTo(0,0);
  const geometry=new T.ShapeGeometry(shape);geometry.rotateX(-Math.PI/2);
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...lightingUniforms(lighting),time:clock.time,tint:color('#68b56e')},
    vertexShader:`uniform float time;varying vec2 vUv;void main(){vUv=uv;vec4 p=instanceMatrix*vec4(position,1.);p.y+=sin(time*.7+p.x)*.013;gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`${paintedLightingGLSL}uniform vec3 tint;varying vec2 vUv;
    void main(){float line=step(.985,cos(atan(vUv.x,vUv.y)*9.));vec3 c=paintedDiffuse(tint,vec3(0,1,0),.87+.13*line);gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,12),m=new T.Object3D();
  for(let i=0;i<12;i++){const side=i<6?-1:1;m.position.set(side*(3.9+(i%3)*.48),-.46,-1.5-(i%6)*.62);m.rotation.y=i*2.4;m.scale.setScalar(.7+(i%3)*.16);m.updateMatrix();object.setMatrixAt(i,m.matrix);}
  object.frustumCulled=false;object.name='near-deck-lily-pads';return {object};
}

export function reeds(clock:Motion,lighting:LightingPalette):EnvironmentPart {
  const stem=new T.CylinderGeometry(.008,.012,.65,5),head=new T.CylinderGeometry(.026,.024,.13,6);
  stem.translate(0,.325,0);head.translate(0,.69,0);
  const positions:number[]=[],normals:number[]=[],colors:number[]=[];
  for(const [source,tint] of [[stem,new T.Color('#6d9967')],[head,new T.Color('#9b7953')]] as const){
    const g=source.toNonIndexed(),p=g.getAttribute('position'),n=g.getAttribute('normal');
    for(let i=0;i<p.count;i++){positions.push(p.getX(i),p.getY(i),p.getZ(i));normals.push(n.getX(i),n.getY(i),n.getZ(i));colors.push(tint.r,tint.g,tint.b);}
    source.dispose();g.dispose();
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  bakeHeightAO(geometry,.63);
  const material=new T.ShaderMaterial({vertexColors:true,uniforms:{...lightingUniforms(lighting),time:clock.time},
    vertexShader:`uniform float time;attribute float lookAO;varying float ao;varying vec3 vTint,vN,world;${lookNormalGLSL}
      void main(){vec4 p=instanceMatrix*vec4(position,1.);float h=p.y+.5;p.x+=sin(time*.7+p.z)*h*h*.055;
      vTint=color;ao=lookAO;world=(modelMatrix*p).xyz;vN=lookNormal(mat3(modelMatrix)*mat3(instanceMatrix),normal);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`${paintedLightingGLSL}varying float ao;varying vec3 vTint,vN,world;
    void main(){vec3 c=paintedLight(vTint,normalize(vN),normalize(cameraPosition-world),ao,.055);gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,12),m=new T.Object3D();
  for(let i=0;i<12;i++){m.position.set((i<6?-1:1)*(4.35+(i%3)*.12),-.5,1.4+(i%6)*.14);m.rotation.z=(i%3-1)*.08;m.scale.setScalar(.72+(i%4)*.08);m.updateMatrix();object.setMatrixAt(i,m.matrix);}
  object.frustumCulled=false;object.name='slender-near-deck-reeds';return {object};
}
