import {viewBatch} from '../kit/viewBatches';
import * as T from 'three';
import {canopyGLSL,finish,seeded} from '../kit';
import {woodlandMoonGLSL} from './moon';
import type {canopyLight} from '../kit';

/** Folded leaflets on arching fronds. Repeat whole clumps away from the quiet trail. */
export function understory(ground:(x:number,z:number)=>number,light:ReturnType<typeof canopyLight>){
  const random=seeded(631),positions:number[]=[],colors:number[]=[];
  const palette=['#6e7353','#847844','#8e814e','#787b4c','#9e844e'].map(c=>new T.Color(c));
  for(let stem=0;stem<5;stem++){
    const angle=stem*2.39996+random()*.44,reach=.47+random()*.33,height=.39+random()*.37;
    const cx=Math.cos(angle),cz=Math.sin(angle);
    for(let i=1;i<=6;i++){
      const t=i/7,r=reach*t,y=height*Math.sin(t*2.28),spread=.028+.118*Math.sin(t*Math.PI);
      const x=cx*r,z=cz*r;
      for(const sign of [-1,1]){
        const tip=[x+cx*.109-cz*sign*spread,y+.008,z+cz*.109+cx*sign*spread];
        const ridge=[x+cx*.045-cz*sign*spread*.54,y+.042,z+cz*.045+cx*sign*spread*.54];
        positions.push(x,y,z,...tip,...ridge,x+cx*.074,y+.002,z+cz*.074,...ridge,...tip);
        const tint=palette[(stem+i)%palette.length];
        for(const gain of [.56,.85,1.19,.43,1.19,.85])colors.push(tint.r*gain,tint.g*gain,tint.b*gain);
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},vertexColors:true,side:T.DoubleSide,uniforms:light.uniforms,
    vertexShader:`varying vec3 world,pigment;
      void main(){vec4 w=instanceMatrix*vec4(position,1.);world=w.xyz;pigment=color;gl_Position=projectionMatrix*modelViewMatrix*w;}`,
    fragmentShader:`${canopyGLSL}${woodlandMoonGLSL}varying vec3 world,pigment;
      void main(){
        vec3 c=pigment*canopyLightAt(world);
        if(landscapeAmount>.5){
          float value=dot(pigment,vec3(.2126,.7152,.0722));
          c=pigment*.25+canopyMoonlight(world,value);
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const count=78,mesh=new T.InstancedMesh(geo,material,count),pose=new T.Object3D();
  const distant=new T.BufferGeometry();
  const corners=Array.from({length:positions.length/18},(_,i)=>[i*6,i*6+1,i*6+3]).flat();
  for(const [key,values] of [['position',positions],['color',colors]] as const)
    distant.setAttribute(key,new T.Float32BufferAttribute(corners.flatMap(k=>values.slice(k*3,k*3+3)),3));
  distant.computeVertexNormals();
  const far=new T.InstancedMesh(distant,material,count);
  mesh.count=far.count=0;
  for(let i=0;i<count;i++){
    const z=8-random()*85,side=i%2?1:-1;
    const x=side*(3.95+random()*10);pose.position.set(x,ground(x,z),z);
    pose.rotation.y=random()*Math.PI*2;pose.scale.setScalar(.67+random()*.84);
    const group=x*x+z*z>15*15?far:mesh;
    pose.updateMatrix();group.setMatrixAt(group.count++,pose.matrix);
  }
  mesh.name='trail-side-ferns';far.name=mesh.name+'-far';viewBatch(mesh);viewBatch(far);
  const object=new T.Group();object.add(mesh,far);return {object};
}
