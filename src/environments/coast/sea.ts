import * as T from 'three';
import { finish, fogGLSL, fogUniforms, vertexWorld, water } from '../kit';
import type { EnvironmentPart, Motion } from '../kit';
import type { EnvironmentSettings } from '../types';
import {moonlitWater} from '../lake/moonlight';
import {coastMoon} from './breakwater';

const moorings=[[16.7,-21.4],[-17.2,-27.8],[-21.8,-9.9]] as const;

/** Reuse kit water's lifecycle and geometry, with a coast-specific opaque surface. */
export function sunsetSea(settings:EnvironmentSettings,clock:Motion):EnvironmentPart {
  const part=water({y:-1.66,size:2200,sunDirection:settings.lights.direction,deep:'#3e5787',reflectedSky:'#858ac2',waveHeight:.06,flow:.28},settings,clock);
  const group=part.object as T.Group,surface=group.children[0] as T.Mesh;
  // The highlight is integrated into the opaque sea, avoiding a full ocean alpha pass.
  const redundant=group.children[1] as T.Mesh;group.remove(redundant);redundant.geometry.dispose();(redundant.material as T.Material).dispose();
  part.additiveMeshes=[];
  const material=surface.material as T.ShaderMaterial;
  const detail={value:1};material.uniforms.detail=detail;
  part.quality=q=>{detail.value=q==='low'?0:1;};
  material.fragmentShader=`${fogGLSL}uniform float time,pulse,detail;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){vec2 q=vWorld.xz;float d=length(q);float far=smoothstep(45.,950.,d);
vec3 c=mix(vec3(.055,.185,.213),vec3(.35,.40,.42),pow(far,.78));
float horizon=smoothstep(190.,940.,d);c=mix(c,haze,horizon*.96);
float swell=sin(q.y*.14-time*.29+sin(q.x*.025)*1.4+n(q*.014)*2.8);
float aa=1.-smoothstep(.16,1.4,fwidth(q.y)*.14);
float crest=smoothstep(.76,.97,swell)*smoothstep(.20,.62,n(q*.050))*aa;
vec3 crestColor=mix(vec3(.32,.47,.47),vec3(.62,.53,.39),far);
c=mix(c,crestColor,crest*.45);
float small=sin(q.y*.39-time*.24+sin(q.x*.09)*2.);c+=vec3(.005,.009,.016)*small*aa;
vec2 heading=normalize(vec2(${settings.lights.direction[0]},${settings.lights.direction[2]}));
float along=dot(q,heading),across=dot(q,vec2(heading.y,-heading.x));
float pathWidth=3.+max(0.,along)*.082;
float path=exp(-pow(abs(across)/pathWidth,1.6))*smoothstep(8.,44.,along);
float broken=smoothstep(.19,.70,n(vec2(q.x*.15,q.y*.31+time*.20)));
float ribbons=smoothstep(.0,.9,sin(q.y*.37-time*.45+sin(q.x*.25)*1.4));
c=mix(c,vec3(.98,.43,.15),path*(.19+broken*ribbons*.68));
float glints=smoothstep(.79,.94,n(vec2(q.x*.65,q.y*1.1+time*.24)))*path;
c+=vec3(.32,.15,.045)*glints*pulse;
// Shore wash follows each cape's curved foot. Ragged noise breaks the contours.
float angle=atan(q.x,-q.y);float leftMask=smoothstep(-2.01,-1.90,angle)*(1.-smoothstep(-.29,-.20,angle));float rightMask=smoothstep(.23,.30,angle)*(1.-smoothstep(1.83,1.95,angle));
float shoreRadius=leftMask>.1?129.:65.,shore=shoreRadius-d;
if(detail>.5&&max(leftMask,rightMask)>.001&&shore>-2.&&shore<17.){
float surge=4.1+sin(time*.48+angle*2.)*2.1;
float ragged=n(q*.25+vec2(time*.08,0.));
float wash=1.-smoothstep(.6,2.0,abs(shore-surge-ragged*2.8));
float backwash=(1.-smoothstep(.4,1.25,abs(shore-surge-4.2-ragged*2.)))*.75;
vec2 eddy=vec2(angle*shoreRadius*.10,shore*.13);vec2 cell=floor(eddy),p=fract(eddy)-.5;
p+=vec2(hash(cell)-.5,hash(cell+9.)-.5)*.24;p.y*=.75+hash(cell+3.)*.7;
float spiral=sin(length(p)*(22.+hash(cell)*15.)-atan(p.y,p.x)*(1.4+hash(cell+7.))-time*.48+hash(cell)*6.);
float curl=smoothstep(.68,.95,spiral)*(1.-smoothstep(.24,.50,length(p)))*smoothstep(.18,.55,hash(cell+4.));
float shoreMask=smoothstep(-1.5,1.,shore)*(1.-smoothstep(8.,16.,shore));
float foam=max(wash,backwash)*(.65+.35*ragged);foam=max(foam,curl*shoreMask*.92);
float coastMask=max(leftMask,rightMask)*shoreMask;
c=mix(c,vec3(.90,.96,.94),foam*coastMask*.95);
}
// Incident swell curls outward after striking the vertical and armoured faces.
if(q.y>-49.&&q.y<22.&&abs(q.x)<12.){
  float quay=q.y>=-7.?5.85:(q.y< -34.?5.42:4.58);
  float apron=quay+(q.x<0.?1.35+.62*n(vec2(q.y*.43,1.)):0.);
  float washDistance=abs(q.x)-apron;
  float rag=n(vec2(q.x*.89,q.y*.71+time*.18));
  float wavefront=.75+.43*sin(q.y*.48-time*1.25)+.45*rag;
  float lip=1.-smoothstep(.13,.45,abs(washDistance-wavefront));
  float backwash=1.-smoothstep(.05,.22,abs(washDistance-wavefront-1.14));
  float foam=(lip*.75+backwash*.34)*smoothstep(.28,.61,rag)*smoothstep(-.15,.23,washDistance);
  float seam=1.-smoothstep(.19,.48,abs(washDistance-.24-.13*rag));
  c=mix(c,vec3(.72,.78,.78),max(foam,seam*(.43+.38*rag)));
}
${moorings.map(([x,z])=>`{
  vec2 wake=(q-vec2(${x},${z}))*vec2(1.,.75);
  float ring=length(wake)-.68-.11*sin(time*1.55+wake.x*6.);
  float wash=(1.-smoothstep(.09,.23,abs(ring)))*smoothstep(.20,.64,n(q*2.8+time*.18));
  c=mix(c,vec3(.65,.73,.75),wash*.69);
}`).join('\n')}
if(landscapeAmount<.5){
  float lane=(1.-smoothstep(radians(8.),radians(22.),abs(angle)))*smoothstep(75.,780.,d);
  c=mix(c,vec3(.14,.133,.235),lane*.83);
}
if(landscapeAmount>.5)c*=vec3(.37,.53,.72);
gl_FragColor=vec4(mix(c,heightFog(c,vWorld),.36),1.);${finish}}`;
  moonlitWater(material,coastMoon,3.45,0);
  surface.name='opaque-sunset-sea-waves-foam-glitter';surface.material=material;
  return part;
}

export function mooringBuoys():EnvironmentPart {
  const points=[[0,-.34],[.15,-.34],[.25,-.08],[.25,.09],[.15,.20],[.122,.20],
    [.105,.55],[.104,.551],[.086,.85],[.085,.851],[.072,1.21],[0,1.21]]
    .map(([r,y])=>new T.Vector2(r,y));
  const geometry=new T.LatheGeometry(points,12);
  const p=geometry.attributes.position,colors:number[]=[];
  const navy=new T.Color('#192f4f'),white=new T.Color('#f2edf2');
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),paint=y>.55&&y<.8505?white:navy;
    colors.push(paint.r,paint.g,paint.b);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.18});
  const buoys=new T.InstancedMesh(geometry,mat,moorings.length),pose=new T.Object3D();
  for(const [i,[x,z]] of moorings.entries()){
    pose.position.set(x,-1.64,z);pose.rotation.z=.11-i*.16;pose.scale.setScalar(1.16+i*.11);
    pose.updateMatrix();buoys.setMatrixAt(i,pose.matrix);
  }
  buoys.name='harbour-spar-buoys';
  return {object:buoys};
}

export function sailboat(clock:Motion):EnvironmentPart {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    -2,0,0,2.2,0,0,1.4,-.6,0,-2,0,0,1.4,-.6,0,-1.1,-.6,0,
    0,.2,0,0,6,0,-2.2,.2,0,.18,.2,.01,2,.2,.01,.18,4.7,.01,
  ],3));
  const material=new T.MeshBasicMaterial({color:'#535274',side:T.DoubleSide,fog:false});
  const object=new T.Mesh(geometry,material);object.name='distant-sailboat';object.position.set(95,-1.62,-365);
  return {object,update(t){object.position.x=95+Math.sin(t*.002)*42;object.rotation.z=Math.sin(t*.34)*.035;}};
}
