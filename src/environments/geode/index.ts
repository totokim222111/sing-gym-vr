import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import { assemble, finish, motion, routeProps, seeded, type EnvironmentPart, type Motion, type Placement } from '../kit';
import type { EnvironmentContext,EnvironmentSettings } from '../types';
import { causeway,dust,grotto,lakeY,galleryShader } from './grotto';

export const meta={id:'geode',fixedMood:'day' as const,title:'수정 대공동',description:'검은 지하 호수를 가로지르는 돌길에서 천장 틈의 햇살과 공중에 뜬 수정을 만납니다.',thumb:'environments/geode/thumb.webp'};
const direction=[.83,.51,-.28] as const;
const settings:EnvironmentSettings={lights:{direction,ambient:'#9e97bb',tint:'#f6e4cd'},
  lighting:{direction,key:'#ffe6bd',sky:'#b2a6ce',ground:'#645975',rim:'#f7dbac',fog:'#575064',
    deck:{material:'hull',pigment:'#5c5463',ring:'#9e8b85'}},
  fog:{color:'#575064',near:24,far:127},probe:skyProbe('geode'),
  floor:(x,z)=>Math.abs(x)<4.5&&z>=-90&&z<=38?-.25:undefined};

function veins(){
  const places:Placement[]=[],random=seeded(334),minerals=['amethyst','smoke','citrine'];
  for(const side of [-1,1])for(let i=0;i<23;i++){
    const z=31-i*5.45+random()*2.5,x=side*(4.18+random()*.43);
    places.push({model:'slab',x,y:-.27,z,yaw:random()*2.8,scale:.45+random()*.48,contact:[1.0,.54]});
    const chip=side*(4.89+.36*random());
    places.push({model:'slab',x:chip,y:-.91-.42*random(),z:z+.84,yaw:random()*6,scale:.31+.37*random()});
    if(i%3!==1)places.push({model:minerals[(i+(side+1))%3],x:x+side*.26,y:-.23,z:z+.69,
      yaw:random()*5.4,scale:.11+.29*random(),contact:[.90,.69]});
  }
  for(const [model,x,z,scale,yaw] of [
    ['amethyst',-16,-14,2.8,.65],['smoke',-31,-33,4.7,-.55],['amethyst',-26,7,3.8,.93],
    ['citrine',18,-12,2.1,-.82],['smoke',27,-18,3.3,1.34],['amethyst',16,-38,1.86,2.61],
    ['citrine',21,22,2.65,.24],['amethyst',-9,31,2.1,-2.14],['smoke',6,49,3.7,.11],
    ['amethyst',-19,-66,2.32,-.27],['smoke',28,-58,2.56,.74],
  ] as const)places.push({model,x,z,scale,yaw,y:lakeY});
  return places;
}

const suspended:Placement[]=[
  {model:'float',x:-10,y:5.1,z:-16,scale:1.45,yaw:.72},
  {model:'float',x:14,y:5.6,z:-21,scale:1.80,yaw:-.24},
  {model:'float',x:9,y:7.8,z:15,scale:1.20,yaw:1.84},
];

function floatCrystals(part:EnvironmentPart){
  const mesh=part.object.getObjectByName('float') as T.InstancedMesh;
  const pose=new T.Object3D();
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
  part.update=(time)=>{
    for(let i=0;i<suspended.length;i++){
      const p=suspended[i],phase=i*2.4;
      pose.position.set(p.x,p.y+.14*Math.sin(time*.17+phase),p.z);
      pose.rotation.set(.28+.08*Math.cos(time*.11+phase),p.yaw!+time*(i%2?.046:-.032),.27,'YXZ');
      pose.scale.setScalar(p.scale!);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
}

// Single-pass optical approximation. Each facet samples the far gallery along its refracted
// direction, then receives its own tinted absorption, milky inclusion and specular edge.
function optics(part:EnvironmentPart,wall:T.Texture,clock:Motion,cap?:T.Texture){
  const material=(part.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>).material;
  material.uniforms.gallery={value:wall};
  if(cap)material.uniforms.ceiling={value:cap};
  material.fragmentShader='uniform sampler2D gallery;'+galleryShader(cap)+material.fragmentShader;
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor=vec4(aerial',`
    if(rough<.32){
      float fres=pow(1.-abs(dot(v,n)),3.);
      vec3 transmitted=refract(-v,n,.67);
      vec3 behind=galleryColor(gallery,transmitted,plateUV(transmitted),1.4);
      vec3 bounced=reflect(-v,n);
      vec3 reflection=galleryColor(gallery,bounced,plateUV(bounced),1.);
      vec2 section=vec2(local.x+.43*local.z,local.y+.22*local.z);
      vec2 cut=abs(fract(section*.67+v.xy*.13)*2.-1.);
      vec3 inclusion=texture2D(gallery,vec2(.08,.74)+cut*vec2(.16,.21)).rgb;
      float cloud=smoothstep(.047,.32,dot(inclusion,vec3(.21,.72,.07)));
      float zone=local.y*12.+sin(local.x*3.3+local.z*2.)+cloud*.86;
      float veil=pow(.5+.5*sin(zone),10.);
      vec3 internalRay=refract(-v,n,.66);
      float fracture=abs(fract(section.y*1.7-section.x*.63+internalRay.x*.37+
        .059*sin(section.x*17.+internalRay.z*5.))-.5);
      float planes=1.-smoothstep(.006,.030+fwidth(fracture),fracture);
      float fault=planes*smoothstep(.22,.55,cloud+.16*sin(section.x*9.));
      float root=smoothstep(-.13,.74,local.y);
      lit=mix(base*(.12+.56*max(0.,dot(n,lookKeyDirection))),behind*(.40+base*1.95),.41);
      lit+=reflection*(.13+.83*fres)+(base+.027)*(veil*.14+.31*cloud)*root;
      lit+=vec3(.44,.37,.57)*fault*(.30+.70*fres)*root;
      lit+=vec3(.62,.52,.39)*pow(max(0.,dot(reflect(-lookKeyDirection,n),v)),61.);
      lit*=.49+.51*root;
      lit+=step(rough,.181)*mix(vec3(.09,.048,.15),vec3(.26,.19,.34),fres)*
        (.35+.65*max(0.,dot(n,lookKeyDirection)));
      lit+=vec3(.075,.035,.115)*exp(-abs(vWorld.y-(${lakeY}))*8.)*.65;
    }
    gl_FragColor=vec4(aerial`);
  const reflected=new T.Group();reflected.position.y=2*lakeY;reflected.scale.y=-1;
  const mirror=new T.ShaderMaterial({vertexColors:true,uniforms:{time:clock.time},
    vertexShader:`varying vec3 pigment;varying float depth;uniform float time;
      void main(){vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);depth=${lakeY}-p.y;
        p.x+=.043*sin(p.z*.76+depth*2.3+time*.31)*clamp(depth,0.,1.);
        pigment=color*(.49+.33*abs(normal.y));gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`varying vec3 pigment;varying float depth;void main(){if(depth<.02)discard;
      gl_FragColor=vec4(mix(pigment,vec3(.044,.034,.054),.38),.49*exp(-.11*depth));${finish}}`,
    transparent:true,depthWrite:false});
  for(const source of part.object.children){
    if(!(source instanceof T.InstancedMesh)||source.name==='baked-contact-footprints'||source.name.startsWith('slab'))continue;
    const twin=new T.InstancedMesh(source.geometry,mirror,source.count);
    twin.instanceMatrix=source.instanceMatrix;twin.name='lake-image-'+source.name;twin.frustumCulled=false;
    twin.renderOrder=-24;reflected.add(twin);
  }
  // Both eyes may render during a venue switch, before GLTFLoader supplies positions.
  reflected.visible=false;
  return {object:reflected,ready:part.ready?.then(()=>{reflected.visible=true;})};
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),vault=grotto(clock),minerals=veins();
  const pools=minerals.filter(p=>p.y===lakeY&&p.z<0&&p.z> -44);
  const props=routeProps(meta.id,settings,[...minerals,...suspended]);
  floatCrystals(props);
  return assemble(meta,context,settings,clock,[vault.part,causeway(vault.texture,pools,vault.cap),props,optics(props,vault.texture,clock,vault.cap),dust(clock)]);
}
