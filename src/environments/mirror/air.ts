import * as T from 'three';
import {finish,type imageAsset,type Motion} from '../kit';
import {lakeLightGLSL,timeUniforms,WATER} from './light';
import {imageDepthGLSL} from './water';

/** Fog banks: bearing, distance, foot above the water, width, height, picture, strength, drift. */
const BANKS=[
  [-24,104,0,64,8.5,0,.80,1],[21,98,0,52,6.5,1,.80,-1],[1,132,0,96,10,3,.62,1],[-47,92,0,58,8,2,.78,-1],
  [48,84,0,56,7.5,3,.78,1],[72,96,0,60,6,1,.6,-1],[-8,150,0,90,13,2,.55,1],
  [22,205,60,74,24,0,.86,1],[9.5,212,68,60,17,3,.80,-1],[25,172,34,60,17,2,.72,1],
] as const;
/** A few cards in one mesh, each with its image in the water. */
export function fogBanks(cloud:ReturnType<typeof imageAsset>,clock:Motion){
  const position:number[]=[],uv:number[]=[],look:number[]=[],index:number[]=[];
  for(const mirrored of [true,false])for(const [bearing,distance,foot,width,height,tile,strength,drift] of [...BANKS].sort((a,b)=>b[1]-a[1])){
    const a=T.MathUtils.degToRad(bearing),x=Math.sin(a)*distance,z=-Math.cos(a)*distance,o=position.length/3,rx=Math.cos(a),rz=Math.sin(a);
    for(const [i,j] of [[-1,0],[1,0],[1,1],[-1,1]]){
      const y=WATER+foot+j*height;position.push(x+rx*i*width/2,mirrored?2*WATER-y:y,z+rz*i*width/2);
      uv.push((tile%2+.004+(i>0?.992:0))/2,(1-(tile>>1)+.006+j*.98)/2);look.push(strength*(mirrored?.62:1),foot>0?1:0,rx*drift,rz*drift);
    }
    index.push(o,o+1,o+2,o,o+2,o+3);
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setAttribute('look',new T.Float32BufferAttribute(look,4));geometry.setIndex(index);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:{...timeUniforms(clock),cloud:{value:cloud.texture}},
    vertexShader:`attribute vec4 look;varying vec2 vUv;varying vec3 vWorld;varying float strength,lift;uniform float time;const float WATER=${WATER.toFixed(2)};${imageDepthGLSL}
      void main(){vUv=uv;strength=look.x;lift=look.y;vec3 p=position;p.xz+=look.zw*4.5*sin(time*.021+position.z*.02);vWorld=p;
        gl_Position=p.y<WATER-.001?onWater(p,0.):projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec2 vUv;varying vec3 vWorld;varying float strength,lift;uniform sampler2D cloud;${lakeLightGLSL}
      void main(){
        vec3 s=texture2D(cloud,vUv).rgb;vec3 ray=normalize(vWorld-cameraPosition);
        float toward=max(0.,dot(ray,GLOW));vec3 c;
        if(landscapeAmount>.5)c=mix(vec3(.020,.034,.074),vec3(.062,.092,.165),s.g);
        else c=mix(vec3(.235,.225,.290),mix(vec3(.60,.50,.47),vec3(.90,.52,.30),toward),s.g)+vec3(.20,.09,.02)*s.b*s.g*(.3+toward);
        gl_FragColor=vec4(mix(c,hazeAt(ray),.30),s.r*strength*mix(1.,smoothstep(.02,.42,fract(vUv.y*2.)),lift));${finish}
      }`});
  const object=new T.Mesh(geometry,material);object.name='fog-banks';object.renderOrder=4;object.frustumCulled=false;
  return {object,ready:cloud.ready.then(()=>{})};
}
