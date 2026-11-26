import * as T from 'three';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import { color, finish, fogGLSL, fogUniforms, heightFogGLSL, seeded } from '../kit';
import type { EnvironmentPart, Motion } from '../kit';
import type { EnvironmentSettings } from '../types';
import { bakeHeightAO, paintedLightingGLSL, lightingUniforms, lookNormalGLSL } from '../../render/sceneLook';
import { paintedTexture } from './painting';

const shoreRocks=[[-4.9,-3.4,.82],[6.7,-5.3,1.05],[-7.6,4,.63]] as const;

export function groundHeight(x:number,z:number):number {
  const away=Math.min(1,Math.max(0,(Math.hypot(x,z)-5)/30));
  const rear=T.MathUtils.smoothstep(z,-1,38);
  const frontSlope=1.8*(1-T.MathUtils.smoothstep(z,-10,-2));
  return -.25-frontSlope+away*(1.8+Math.sin(x*.065+z*.018)*1.25+Math.sin(z*.055)*1.1)*rear+Math.max(0,z-24)*.018;
}
function edge(x:number){return -10.3+Math.sin(x*.18)*.45+x*x*.023;}
export function coastFloor(x:number,z:number){return z>edge(x)+.65?groundHeight(x,z):undefined;}

export function meadow(settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const root=new T.Group();root.name='near-grassy-clifftop';
  const geometry=new T.PlaneGeometry(190,1,72,40),p=geometry.attributes.position,uv=geometry.attributes.uv;
  for(let i=0;i<p.count;i++){const x=p.getX(i),z=edge(x)+uv.getY(i)*170;p.setXYZ(i,x,groundHeight(x,z),z);}
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const paint=paintedTexture('meadow-paint.webp',true);
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{...lightingUniforms(settings.lighting),...fogUniforms(settings),map:{value:paint.map},time:clock.time,
      rocks:{value:shoreRocks.map(([x,z,s])=>new T.Vector3(x,z,s))}},
    vertexShader:`varying vec3 vWorld,vNormal;void main(){vec4 p=modelMatrix*vec4(position,1.);vWorld=p.xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`${fogGLSL}${paintedLightingGLSL}uniform sampler2D map;uniform float time;uniform vec3 rocks[3];
      void main(){vec2 q=vWorld.xz*.14;vec3 c=texture2D(map,q).rgb;
      float broad=sin(vWorld.x*.16+sin(vWorld.z*.14+time*.034))*sin(vWorld.z*.17+vWorld.x*.08)*.5+.5;
      vec3 n=normalize(vNormal);n*=n.y<0.?-1.:1.;
      c*=vec3(1.01,.87,.91);
      c=mix(c,c*vec3(1.13,1.,.80),smoothstep(.34,.8,broad)*.28);
      c=mix(c,paintedDiffuse(c,n,.84+broad*.16),.62);
      float contact=0.;
      for(int i=0;i<3;i++){
        float d=length((vWorld.xz-rocks[i].xy)/rocks[i].z);
        contact=max(contact,1.-smoothstep(.42,1.82,d));
      }
      c*=1.-contact*.39;
      gl_FragColor=vec4(aerial(c),1.);${finish}}`,
  });
  root.add(new T.Mesh(geometry,mat));
  // A short, curved lip is genuinely near-field; distant cliff shapes are paintings.
  const lip=new T.BufferGeometry(),verts:number[]=[],idx:number[]=[];
  for(let i=0;i<=100;i++){const x=-95+i*1.9,z=edge(x);verts.push(x,groundHeight(x,z),z,x,-30,z+1.8);if(i<100){const k=i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2);}}
  lip.setAttribute('position',new T.Float32BufferAttribute(verts,3));lip.setIndex(idx);lip.computeVertexNormals();
  const lipMat=new T.ShaderMaterial({side:T.DoubleSide,vertexShader:`varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 w;void main(){float strata=sin(w.y*.8+sin(w.x*.18)*3.);vec3 c=mix(vec3(.17,.17,.27),vec3(.29,.23,.33),smoothstep(-.6,.8,strata));c=mix(c,vec3(.43,.27,.3),smoothstep(-19.,0.,w.y)*.3);gl_FragColor=vec4(c,1.);${finish}}`});
  root.add(new T.Mesh(lip,lipMat));
  return {object:root,ready:paint.ready};
}

export function grasses(settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const random=seeded(713),count=10000,geometry=new T.BufferGeometry(),verts:number[]=[];
  for(const [x,y] of [[-.009,0],[.009,0],[.004,.095],[.009,0],[.028,.18],[.004,.095]])verts.push(x,y,0);
  geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...lightingUniforms(settings.lighting),...fogUniforms(settings),time:clock.time},vertexShader:`uniform float time;varying float h,tint;varying vec3 world;
void main(){vec3 p=position;vec3 base=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float wind=.45+sin(time*.75+base.x*.16+base.z*.21)*.35+sin(time*1.1+base.z*.8)*.1;
p.x+=p.y*p.y*wind*2.7;p.z+=p.y*p.y*wind*1.3;vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);h=position.y/.18;tint=fract(sin(base.x*7.+base.z*5.)*124.3);world=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`${paintedLightingGLSL}${heightFogGLSL}varying float h,tint;varying vec3 world;
      void main(){vec3 base=mix(vec3(.064,.15,.035),vec3(.138,.257,.069),tint);
      vec3 tip=mix(vec3(.26,.39,.11),vec3(.47,.53,.15),tint);
      vec3 c=paintedDiffuse(mix(base,tip,pow(h,.65)),vec3(0.,.83,.56),.77+.23*h);
      c+=lookRim*smoothstep(.66,1.,h)*.085;
      gl_FragColor=vec4(heightFog(c,world),1.);${finish}}`});
  const object=new T.InstancedMesh(geometry,material,count),m=new T.Object3D();
  let cx=0,cz=0;
  for(let i=0;i<count;i++){
    if(i%3===0){const near=i<count*.88;cx=(random()-.5)*(near?35:110);cz=-11+random()*(near?39:103);}
    let x=cx+(random()-.5)*.14,z=cz+(random()-.5)*.14;
    if(z<edge(x)+.2)z=edge(x)+random()*3;
    if(Math.hypot(x,z)<2.9){x+=x>0?3:-3;}
    if(z<0&&Math.abs(x)<1.1)x+=x>0?1.5:-1.5;
    m.position.set(x,groundHeight(x,z),z);m.rotation.y=random()*6.28;
    const low=Math.hypot(x,z)<3.3?.28:1,s=.7+random()*.65;m.scale.set(s,s*(.7+random()*.6)*low,s);m.updateMatrix();object.setMatrixAt(i,m.matrix);
  }
  object.frustumCulled=false;object.name='clustered-wind-grass-blades';
  return {object,quality(q){object.count=q==='high'?count:q==='mid'?6200:2700;}};
}

export function flowers(clock:Motion):EnvironmentPart {
  const rand=seeded(632),geo=new T.BufferGeometry(),positions:number[]=[],petals:number[]=[],uvs:number[]=[];
  for(let i=0;i<5;i++)for(const a of [-1,i,i+1]){
    const angle=a*Math.PI*2/5,r=a<0?0:.045;
    positions.push(Math.cos(angle)*r,.34+Math.sin(angle)*r*.2,Math.sin(angle)*r);petals.push(1);uvs.push(.5+Math.cos(angle)*r/.09,.5+Math.sin(angle)*r/.09);
  }
  for(const [x,y] of [[-.009,0],[.009,0],[.003,.34],[.009,0],[.018,.34],[.003,.34]]){positions.push(x,y,0);petals.push(0);uvs.push(.5,.5);}
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('petal',new T.Float32BufferAttribute(petals,1));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:clock.time},vertexShader:`uniform float time;attribute float petal;varying vec2 vUv;varying float choice,flower;void main(){vUv=uv;flower=petal;vec4 w=instanceMatrix*vec4(position,1.);vec3 base=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;choice=fract(sin(base.x*3.+base.z*3.)*43.);w.x+=sin(time*.8+w.z*.5)*position.y*.16;gl_Position=projectionMatrix*modelViewMatrix*w;}`,fragmentShader:`varying vec2 vUv;varying float choice,flower;void main(){vec3 c=choice<.32?vec3(.91,.67,.40):choice<.65?vec3(.75,.52,.68):vec3(.91,.87,.72);c=mix(vec3(.72,.42,.12),c,smoothstep(.10,.2,length(vUv-.5)));c=mix(vec3(.10,.24,.07),c,flower);gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.InstancedMesh(geo,mat,430),m=new T.Object3D();
  const patches=[[-5.1,-5.2],[4.3,-6.3],[-6.4,4.2],[6.8,7],[-11,-2],[12,13],[-13,19],[0,20]];
  for(let i=0;i<430;i++){
    const patch=patches[i%patches.length],radius=Math.sqrt(rand())*2.2,angle=rand()*6.28;
    let x=patch[0]+Math.cos(angle)*radius,z=patch[1]+Math.sin(angle)*radius;if(Math.hypot(x,z)<3){x+=x>0?3.5:-3.5;}
    z=Math.max(z,edge(x)+.3);m.position.set(x,groundHeight(x,z),z);m.rotation.y=rand()*6.28;m.scale.setScalar(.55+rand()*.55);m.updateMatrix();object.setMatrixAt(i,m.matrix);
  }object.frustumCulled=false;object.name='windy-wildflowers';return {object};
}

function propMaterial(settings:EnvironmentSettings,albedo:string,moss=false){
  return new T.ShaderMaterial({
    defines:moss?{STONE_MOSS:1}:{},
    uniforms:{...lightingUniforms(settings.lighting),...fogUniforms(settings),albedo:color(albedo)},
    vertexShader:`attribute float lookAO;varying vec3 n,w,local;varying float ao;
      ${lookNormalGLSL}void main(){mat4 transform=modelMatrix*instanceMatrix;vec4 world=transform*vec4(position,1.);
      w=world.xyz;local=position;n=lookNormal(mat3(transform),normal);ao=lookAO;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`${paintedLightingGLSL}${heightFogGLSL}uniform vec3 albedo;varying vec3 n,w,local;varying float ao;
      void main(){
        vec3 norm=normalize(n),pigment=albedo;
        #ifdef STONE_MOSS
        float strata=local.y+local.x*.18+sin(local.z*5.+local.x*1.9)*.079;
        float band=smoothstep(-.21,-.09,strata)*(1.-smoothstep(.02,.09,strata));
        float seam=1.-smoothstep(.013,.046,abs(strata+.19));
        pigment=mix(vec3(.165,.117,.181),pigment,smoothstep(-.48,.47,strata));
        pigment=mix(pigment,vec3(.42,.244,.198),band*.63);
        pigment*=1.-seam*.20;
        float blotch=sin(local.x*8.+sin(local.z*9.7))*sin(local.z*10.4+local.y*4.);
        float moss=smoothstep(.48,.81,norm.y+blotch*.19)*smoothstep(.02,.55,local.y);
        vec3 leaf=mix(vec3(.085,.174,.021),vec3(.35,.43,.073),smoothstep(-.25,.6,blotch));
        pigment=mix(pigment,leaf,moss*.93);
        #endif
        vec3 eye=normalize(cameraPosition-w);
        vec3 c=paintedLight(pigment,norm,eye,ao,.035);
        c+=lookRim*paintedRim(norm,eye)*smoothstep(-.45,.6,dot(norm,lookKeyDirection))*.09;
        gl_FragColor=vec4(heightFog(c,w),1.);${finish}
      }`,
  });
}

function stone(segments:number,rings:number,scale:readonly [number,number,number],offset:readonly [number,number,number],angle:number){
  const raw=new T.SphereGeometry(1,segments,rings);
  const p=raw.getAttribute('position');
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const irregular=1+Math.sin(x*4.2+y*2.8+z*3.1)*.081+Math.sin(x*6.7-z*3.9)*.033;
    const top=y>.12?.12+(y-.12)*.70:y;
    p.setXYZ(i,(x*irregular+.19*top)*scale[0],top*scale[1],z*irregular*scale[2]);
  }
  raw.deleteAttribute('uv');raw.deleteAttribute('normal');
  const geometry=mergeVertices(raw);
  raw.dispose();
  geometry.rotateY(angle).translate(...offset);
  geometry.computeVertexNormals();
  bakeHeightAO(geometry,.46);
  return geometry;
}

export function props(settings:EnvironmentSettings):EnvironmentPart {
  const root=new T.Group(),m=new T.Object3D();
  const pieces=[
    stone(22,12,[1.03,1.07,.78],[0,.11,0],.17),
    stone(14,8,[.57,.56,.64],[.72,-.29,.33],.55),
    stone(12,7,[.46,.39,.47],[-.70,-.27,.26],-.56),
  ];
  const rockGeo=mergeGeometries(pieces);
  for(const piece of pieces)piece.dispose();
  const rocks=new T.InstancedMesh(rockGeo,propMaterial(settings,'#aa8074',true),shoreRocks.length);
  shoreRocks.forEach(([x,z,s],i)=>{
    m.position.set(x,groundHeight(x,z)+s*.39,z);m.scale.set(s*1.08,s*.97,s*.98);m.rotation.set(.06,x,.11);m.updateMatrix();rocks.setMatrixAt(i,m.matrix);
  });
  rocks.name='sunlit-coastal-rocks';root.add(rocks);
  const wood=propMaterial(settings,'#ae8070'),postGeo=new T.CylinderGeometry(.075,.095,.86,6),posts=new T.InstancedMesh(postGeo,wood,8);
  bakeHeightAO(postGeo,.60);m.scale.setScalar(1);m.rotation.set(0,0,0);
  for(let i=0;i<8;i++){const x=(i<4?-1:1)*(3.8+(i%4)*2.5),z=edge(x)+1.3;m.position.set(x,groundHeight(x,z)+.40,z);m.rotation.z=Math.sin(i*8)*.08;m.updateMatrix();posts.setMatrixAt(i,m.matrix);}posts.name='low-cliff-boundary-posts';root.add(posts);
  const railGeo=new T.BoxGeometry(1,.07,.065),rails=new T.InstancedMesh(railGeo,wood,6);
  bakeHeightAO(railGeo,.83);
  for(let i=0;i<6;i++){const x=(i<3?-1:1)*(5.05+(i%3)*2.5),z=edge(x)+1.3;m.position.set(x,groundHeight(x,z)+.56,z);m.rotation.set(0,0,0);m.scale.set(2.5,1,1);m.updateMatrix();rails.setMatrixAt(i,m.matrix);}root.add(rails);
  return {object:root};
}
