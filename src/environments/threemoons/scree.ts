import * as T from 'three';
import {viewBatch} from '../kit/viewBatches';
import {contactShadows,finish,fogGLSL,fogUniforms,seeded} from '../kit';
import type {EnvironmentSettings} from '../types';

// Material-scale gravel gives way to discrete weathered basalt chips near the player.
export function scree(settings:EnvironmentSettings){
  const random=seeded(397),group=new T.Group(),pose=new T.Object3D();
  const contacts:{x:number;y:number;z:number;yaw:number;contact:readonly [number,number]}[]=[];
  const patches=Array.from({length:36},(_,i)=>({
    x:(i%2?-1:1)*(3.9+random()*12),z:14-random()*47,spread:.55+random()*1.45,
  }));
  const material=new T.ShaderMaterial({uniforms:fogUniforms(settings),
    vertexShader:`varying vec3 vWorld,vNormal,pigment;varying float height;
      void main(){vec4 w=instanceMatrix*vec4(position,1.);vWorld=w.xyz;
        vNormal=normalize(mat3(instanceMatrix)*normal);
        pigment=instanceColor;height=position.y;
        gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`${fogGLSL}varying vec3 pigment;varying float height;
      void main(){
        float key=max(0.,dot(normalize(vNormal),normalize(vec3(-.89,.35,.27))));
        float buried=smoothstep(-.10,.54,height);
        vec3 c=pigment*mix(vec3(.37,.41,.53),vec3(1.24,1.02,.77),key)*(.55+.45*buried);
        gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const granite=['#686160','#615651','#847367','#5c5961','#716968'].map(c=>new T.Color(c));
  for(let form=0;form<3;form++){
    const sides=7+form,pos=[],index=[];
    const profile=Array.from({length:sides},()=>.79+random()*.30);
    for(const [tier,[r,h]] of [[.86,-.22],[1,.19],[.69,.67],[.28,.84]].entries()){
      for(let j=0;j<sides;j++){
        const a=j/sides*Math.PI*2,radius=profile[j]*r,k=tier*sides+j,next=tier*sides+(j+1)%sides;
        pos.push(Math.cos(a)*radius+h*.16,h+.105*Math.sin(a+form),Math.sin(a)*radius*.77);
        if(tier<3)index.push(k,k+sides,next,next,k+sides,next+sides);
        else if(j>0&&j<sides-1)index.push(tier*sides,k+1,k);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setIndex(index);g.computeVertexNormals();
    const mesh=new T.InstancedMesh(g,material,70);
    for(let i=0;i<mesh.count;i++){
      const patch=patches[(i*11+form*7)%patches.length],a=random()*6.28,spread=random()**.72*patch.spread;
      const x=Math.sign(patch.x)*Math.max(2.85,Math.abs(patch.x)+Math.cos(a)*spread),z=patch.z+Math.sin(a)*spread;
      const size=.026+.125*random()**2.4;
      pose.position.set(x,-.217,z);pose.rotation.set(.14*(random()-.5),6.28*random(),.16*(random()-.5));
      pose.scale.set(size*(1.+random()*.46),size*(.38+random()*.41),size);
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,granite[Math.floor(random()*granite.length)]);
      if(size>.065)contacts.push({x,y:-.22,z,yaw:pose.rotation.y,contact:[pose.scale.x*1.25,size*1.10]});
    }
    mesh.name='wind-scattered-basalt-'+form;group.add(mesh);
    viewBatch(mesh);
  }
  group.add(contactShadows(contacts));return {object:group};
}

