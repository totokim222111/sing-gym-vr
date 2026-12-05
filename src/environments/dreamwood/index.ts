import * as T from 'three';
import {assemble,finish,fogGLSL,fogUniforms,motion,pairedRow,seeded} from '../kit';
import {revisedGround,revisedRoute,revisedSky} from '../kit/env4a-surfaces';
import {underlights} from './underlights';
import {leafTexture} from './leafTexture';
import {direction,moonGLSL,leafMaskGLSL} from './moon';
import type {Motion,Placement} from '../kit';
import type {EnvironmentContext,EnvironmentSettings} from '../types';

export const meta={id:'dreamwood',title:'몽환의 숲',description:'푸른 달빛 아래, 버섯 갓이 오래된 이끼 돌길을 밝힙니다.',thumb:'environments/dreamwood/thumb.webp'};
const settings:EnvironmentSettings={
  lighting:{direction,key:'#dce7ff',sky:'#7281ab',ground:'#333940',rim:'#aabde7',fog:'#263a54',
    deck:{material:'timber',pigment:'#414944',ring:'#728486'}},
  lights:{direction,ambient:'#46546c',tint:'#bbc7d2'},fog:{color:'#263a54',near:15,far:83},
  floor:()=>-.22,exposure:.92,laneContrast:.94,probe:'environments/dreamwood/probe.png'
};

function spores(clock:Motion){
  const rng=seeded(321),p=[];
  for(let j=0;j<158;j++)p.push((j%2?1:-1)*(3.95+rng()*8),rng()*5.8,8-rng()*49);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  const object=new T.Points(g,new T.ShaderMaterial({uniforms:{time:clock.time},transparent:true,depthWrite:false,
    vertexShader:`uniform float time;varying float alpha;void main(){
      vec3 p=position;p.x+=.22*sin(p.z+time*.19);p.y=.22+mod(position.y+time*.11,5.8);
      alpha=smoothstep(.22,.62,p.y)*(1.-smoothstep(5.2,6.,p.y));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=clamp(56./gl_Position.w,1.35,4.8);}`,
    fragmentShader:`varying float alpha;void main(){
      float seed=1.-smoothstep(.09,.49,length(gl_PointCoord-.5));
      gl_FragColor=vec4(.46,.205,.042,.85*alpha*seed);${finish}}`}));
  object.name='gold-spores';object.frustumCulled=false;return {object};
}

function canopy(trees:Placement[],{texture,ready}:ReturnType<typeof leafTexture>){
  const rng=seeded(263);
  const g=new T.PlaneGeometry(1,1,2,2).translate(0,.5,0);
  const layers=trees.map(t=>Math.hypot(t.x,t.z)>32&&(t.scale??1)<2?8:20);
  const count=layers.reduce((a,b)=>a+b,0),variation=new Float32Array(count*3);
  // Blend only the coverage transition and still depth-test the overlapping sprays.
  const mat=new T.ShaderMaterial({side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:true,
    uniforms:{leaves:{value:texture},...fogUniforms(settings)},
    vertexShader:`attribute vec3 spray;varying vec3 vWorld,vNormal;varying vec2 tex;varying float shade;
      void main(){
        tex=vec2(mix(uv.x,1.-uv.x,spray.x),uv.y);shade=spray.z;
        vec3 p=position;
        p.x+=spray.y*p.y*p.y;
        p.z=.25*sin(p.y*3.2)+.12*p.y*sin(p.x*8.+spray.y*3.);
        vec4 w=instanceMatrix*vec4(p,1.);
        vWorld=w.xyz;vNormal=normalize(instanceMatrix[2].xyz);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`${fogGLSL}${moonGLSL}varying vec2 tex;varying float shade;uniform sampler2D leaves;
      void main(){
        vec4 leaf=texture2D(leaves,tex);
        float aa=clamp(1.15*fwidth(leaf.a),.045,.25);
        if(leaf.a<.37-aa || (vWorld.y<3.5 && abs(vWorld.x)<2.6))discard;
        float trans=pow(max(0.,dot(normalize(vWorld-cameraPosition),moonKey)),3.);
        vec3 n=normalize(vNormal)*(gl_FrontFacing?1.:-1.);
        float exposure=abs(dot(moonKey,n))*(.24+.76*moonGaps(vWorld));
        float cut=smoothstep(.26,.59,leaf.g+exposure*.24);
        vec3 c=leaf.rgb*mix(vec3(.19,.24,.35),vec3(.43,.58,.91),cut)*shade;
        float rim=smoothstep(.25,.48,leaf.a)*(1.-smoothstep(.55,.90,leaf.a));
        c+=vec3(.035,.051,.093)*exposure*(.17+.45*rim+.38*trans);
        c+=leaf.g*vec3(.21,.34,.57)*trans*(.21+.79*exposure);
        gl_FragColor=vec4(aerial(c),smoothstep(.37-aa,.37+aa,leaf.a));${finish}
      }`});
  const object=new T.InstancedMesh(g,mat,count),pose=new T.Object3D();
  let index=0;
  for(const [i,tree] of trees.entries())for(let j=0;j<layers[i];j++){
    const scale=tree.scale??1;
    const limb=j%5,angle=limb*2.38+(tree.model==='elder'?21:46)*.5-(tree.yaw??0);
    const a=j<5?angle:j*2.4+rng()*.73,spread=(j<5?3.33:.65+rng()*3.3)*scale;
    pose.position.set(tree.x+Math.cos(a)*spread,tree.y+(j<5?5.95+limb*.61:5.9+(j%6)*.53)*scale,tree.z+Math.sin(a)*spread);
    pose.rotation.set(.74+rng()*1.42,a,(rng()-.5)*1.4);
    pose.scale.set((2.7+rng()*3.)*scale,(2.35+rng()*2.2)*scale,1.8*scale);
    pose.updateMatrix();
    const m=pose.matrix.elements;
    pose.position.y+=Math.max(0,3.73-(m[13]-.85*Math.abs(m[1])+Math.min(0,m[5])-.38*Math.abs(m[9])));
    pose.updateMatrix();object.setMatrixAt(index,pose.matrix);
    variation.set([rng()>.5?1:0,(rng()-.5)*.58,.74+rng()*.66],index++*3);
  }
  g.setAttribute('spray',new T.InstancedBufferAttribute(variation,3));
  object.name='overlapping-leaf-sprays';return {object,ready};
}

function shafts(){
  const object=new T.Group(),material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;void main(){
      float x=(q.x-.5)/(.19+.12*(1.-q.y));
      float a=exp(-x*x*2.)*pow(max(0.,sin(q.y*3.141593)),1.4);
      float rays=.54+.29*cos(x*10.+.2)+.14*sin(x*22.);
      gl_FragColor=vec4(.18,.30,.48,a*rays*.52);${finish}
    }`,
  });
  const axis=new T.Vector3(...direction).normalize(),across=new T.Vector3(0,0,1).cross(axis).normalize();
  const orientation=new T.Matrix4().makeBasis(across,axis,across.clone().cross(axis));
  for(const [x,z,len,w] of [[4.8,-12,16,4.1],[-9.2,-23,20,5.7],[1.4,-51,34,8.2]]){
    const ray=new T.Mesh(new T.PlaneGeometry(w,len),material);
    ray.name='moonbeam-'+x;
    ray.position.set(x,.3,z).addScaledVector(axis,len*.5);
    ray.quaternion.setFromRotationMatrix(orientation);object.add(ray);
  }
  object.name='moonlight-between-boughs';
  return {object};
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),rng=seeded(703),trees=pairedRow(5,93,9.1,(d,s,i)=>{
    const scale=.84+rng()*.32;
    return [{model:(i+(s>0?1:0))%2?'fork':'elder',x:s*((i===0?7.45:6.3)+rng()*1.25),z:-d+rng()*2.4,y:-.22,scale,yaw:(s>0?Math.PI:0)+rng()*.53,contact:[1.48,1.37]}];
  });
  for(const s of [-1,1])trees.push({model:'elder',x:s*7.1,z:6.9,y:-.22,yaw:s,scale:1.07,contact:[1.5,1.4]});
  const props:Placement[]=[];
  for(let i=0;i<26;i++){
    const x=(i%2?1:-1)*(7.5+rng()*17),z=12-rng()*57;
    props.push({model:'fern',x,y:-.22,z,scale:1.1+rng()*.7,yaw:rng()*6.28,contact:[.62,.57]});
    if(i%4===0)trees.push({model:'fork',x:x*1.18,y:-.22,z,scale:.91+rng()*.35,yaw:rng()*6.28,contact:[1.36,1.24]});
  }
  trees.push({model:'elder',x:8.4,y:-.22,z:-55,yaw:-.61,scale:2.85,contact:[1.7,1.7]},
    {model:'fork',x:-11.2,y:-.22,z:-69,yaw:2.7,scale:1.68,contact:[1.48,1.37]},
    {model:'fork',x:19.5,y:-.22,z:-41,yaw:1.6,scale:1.8,contact:[1.48,1.37]});
  const sky=revisedSky(meta.id,'#132536',clock,`
    vec2 opening=vec2((az-.155)*5.4,(elevation-.31)*6.3);
    c+=vec3(.046,.094,.152)*exp(-dot(opening,opening)*1.5);
    c*=1.-.40*exp(-az*az*23.)*exp(-elevation*elevation*112.);
  `,.26,1.63);
  const leaf=leafTexture();
  const earth=revisedGround(meta.id,clock,settings,sky,`
    float boundary=3.25+.35*sin(p.y*.62)+grain.g*.32;
    float path=1.-smoothstep(boundary,boundary+.72,abs(p.x));
    vec4 cloud=texture2D(surface,rotateTile(p*.035,.62)+.25);
    vec3 stone=vec3(.25,.31,.37)*grain.rgb*grain.rgb*(.66+fine.r*.52);
    vec3 moss=vec3(.042,.084,.070)*fine.g*(.55+grain.a*.58);
    float dapple=moonGaps(vWorld)*leafOpening(vWorld);
    c=mix(moss,stone,path)*(.64+.45*cloud.a);
    c+=min(c*vec3(1.7,1.9,2.1),vec3(.111,.149,.215))*dapple;
    vec2 pond=(p-vec2(-10.,5.))/vec2(5.2,8.2);
    float wet=(1.-smoothstep(.79,1.02,length(pond)+.17*grain.a))+
      (1.-smoothstep(.75,1.,length((p-vec2(8.,12.))/vec2(5.,4.))+.12*grain.a));
    vec3 ray=reflect(normalize(vWorld-cameraPosition),vec3(0,1,0));
    vec2 uv=vec2(.5+atan(ray.x,-ray.z)/6.283,.26+asin(ray.y)/1.63);
    uv.y+=.006*sin(p.y*4.+time*.32+grain.r*3.);
    c=mix(c,sampleBackground(skyMap,uv,0.).rgb*.55+vec3(.005,.010,.020),clamp(wet,0.,1.));`,{},moonGLSL+leafMaskGLSL);
  (earth.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material.uniforms.leafMask={value:leaf.texture};
  const furnishings=revisedRoute(meta.id,settings,[...trees,...props],19,`
    if(rough>.79 && rough<.86){
      float moss=(1.-smoothstep(.35,1.9,local.y))*smoothstep(.055,.23,detail.g)*.76;
      float relief=smoothstep(.018,.225,luminance);
      vec3 bark=mix(detail*vec3(.77,.82,.89),detail.g*vec3(.29,.48,.34),moss);
      float side=dot(n,moonKey);
      float key=smoothstep(-.27,.76,side);
      float moon=moonGaps(vWorld);
      float rim=pow(1.-max(0.,dot(n,v)),2.1)*smoothstep(-.12,.50,side);
      c=bark*(.36+.54*relief)*(vec3(.30,.35,.49)+key*vec3(.57,.76,1.20)*(1.+1.68*moon));
      c+=vec3(.085,.125,.207)*(rim*1.28+key*moon)*(.36+.64*relief);
      c*=.49+.51*smoothstep(-.02,1.4,local.y);
    }else if(rough>.90){c*=.41+1.36*luminance;}
    // Cool transmitted light at the stocked side of each elder, broken by bark folds.
    float facing=dot(n.xz,normalize(vec2(-sign(instanceOrigin.x),.23)));
    c*=.69;
    float wash=(local.y-1.36)*.87;
    c+=vec3(.038,.028,.081)*smoothstep(-.05,.83,facing)*exp(-wash*wash)*(.27+.68*luminance);
    `,moonGLSL);
  return assemble(meta,context,settings,clock,[sky,earth,furnishings,canopy(trees,leaf),shafts(),spores(clock),...underlights(trees,settings)]);
}
