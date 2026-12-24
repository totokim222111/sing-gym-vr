import * as T from 'three';
import {finish,imageAsset,type Motion} from '../kit';
import {invertedLightGLSL} from './light';
import plan from './plan.json';

export const SPAN=120,RISE=11.12; // Metres of the tile and the height of its tallest top (prepare.py prints it).
export const DRIFT=[.42,.95] as const,OFFSET=[.10,.18] as const,BED=plan.clouds-10;

/** Rings around the bridge, listed from far to near, so the blended tops sort themselves. */
function rings(radii:number[],sides:number){
  const at:number[]=[],index:number[]=[];
  for(const [j,r] of radii.entries())for(let i=0;i<sides;i++){const a=(i+(j%2)*.5)/sides*Math.PI*2;at.push(Math.sin(a)*r,0,-Math.cos(a)*r);}
  for(let j=radii.length-2;j>=0;j--)for(let i=0;i<sides;i++){
    const n=(i+1)%sides,a=j*sides+i,b=j*sides+n,c=(j+1)*sides+i,d=(j+1)*sides+n;
    if(j%2)index.push(a,b,d,a,d,c);else index.push(a,b,c,b,d,c);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setIndex(index);return g;
}
/** Colour of a cloud top. t: height, sunlight, light from the city. */
export const cloudGLSL=`
  vec3 cloudTone(vec3 t,float shade,float fine){
    float top=smoothstep(.05,.62,t.r);
    if(night())return mix(vec3(.016,.026,.056),vec3(.330,.255,.195),pow(clamp(t.b*(.85+fine),0.,1.),1.6))*(.55+.60*top)+vec3(.020,.030,.052)*t.g;
    float lit=clamp(smoothstep(.10,.85,t.g)+fine*.30,0.,1.)*mix(.18,1.,shade);
    vec3 c=mix(vec3(.225,.330,.545),vec3(.500,.580,.720),smoothstep(0.,.60,lit+top*.30));
    return mix(c,vec3(1.02,.835,.640),smoothstep(.38,1.,lit));
  }`;

/** Two seas of cloud. The upper one parts over the lower, and both drift under the bridge at their own pace. */
export function cloudSeas(clock:Motion){
  const tile=imageAsset('environments/inverted/clouds.webp'),shade=imageAsset('environments/inverted/cloud-shadow.webp');
  tile.texture.colorSpace=shade.texture.colorSpace=T.NoColorSpace;tile.texture.wrapS=tile.texture.wrapT=T.RepeatWrapping;tile.texture.anisotropy=4;
  const object=new T.Group();object.name='cloud-seas';
  const layers=[
    {name:'low-cloud-sea',y:BED-38,scale:2.1,drift:[.20,.45],offset:[.37,.61],near:150,far:420,sides:28,radii:[16,40,66,96,132,178,250,420],depth:.36,part:0},
    {name:'high-cloud-sea',y:BED,scale:1,drift:[...DRIFT],offset:[...OFFSET],near:105,far:270,sides:60,
      radii:[10,15,20,25,30,35.5,41,47,53.5,60,67,75,84,94,106,122,145,185,270],depth:0,part:1},
  ];
  layers.forEach(({name,y,scale,drift,offset,near,far,sides,radii,depth,part},i)=>{
    const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,
      uniforms:{tile:{value:tile.texture},shade:{value:shade.texture},time:clock.time,drift:{value:new T.Vector2(...drift)},offset:{value:new T.Vector2(...offset)},
        span:{value:SPAN*scale},rise:{value:RISE*scale},edge:{value:new T.Vector2(near,far)},depth:{value:depth},part:{value:part}},
      vertexShader:`uniform sampler2D tile;uniform float time,span,rise;uniform vec2 drift,offset,edge;varying vec2 chart;varying vec3 vWorld;
        void main(){
          vWorld=(modelMatrix*vec4(position,1.)).xyz;chart=(vWorld.xz-drift*time)/span+offset;
          float far=length(position.xz);
          vWorld.y+=textureLod(tile,vec2(chart.x,1.-chart.y),1.5+far*.010).r*rise*(1.-.55*smoothstep(edge.x*.8,edge.y,far));
          gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
        }`,
      fragmentShader:`uniform sampler2D tile,shade;uniform float depth,part;uniform vec2 edge;varying vec2 chart;varying vec3 vWorld;${invertedLightGLSL}${cloudGLSL}
        void main(){
          vec3 t=texture2D(tile,vec2(chart.x,1.-chart.y)).rgb;float d=length(vWorld.xz);
          vec2 s=vec2(vWorld.x+260.,260.-vWorld.z)/520.;
          float shadow=abs(s.x-.5)<.495&&abs(s.y-.5)<.495?texture2D(shade,s).r:1.,alpha=mix(1.,smoothstep(.045,.17,t.r),part);
          float fine=(texture2D(tile,vec2(chart.y,chart.x)*3.7+.31).g-.5)*(1.-smoothstep(30.,90.,d));
          vec3 c=cloudTone(t,shadow,fine),air=airTone(normalize(vec3(vWorld.x,0.,vWorld.z)));
          c=mix(c,air,depth+(1.-depth)*.62*smoothstep(50.,250.,d));
          gl_FragColor=vec4(shoulder(c),alpha*(1.-smoothstep(edge.x,edge.y*.97,d)));${finish}}`});
    const mesh=new T.Mesh(rings(radii,sides),material);mesh.name=name;mesh.position.y=y;mesh.renderOrder=-20+i;
    mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(0,RISE*scale/2,0),far+RISE*scale);object.add(mesh);
  });
  return {object,tile:tile.texture,ready:Promise.all([tile.ready,shade.ready]).then(()=>{})};
}
