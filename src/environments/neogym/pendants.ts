import * as T from 'three';
import {finish,fogGLSL,fogUniforms,vertexWorld,type Motion,type EnvironmentPart} from '../kit';
import {nightPalette} from '../../render/mood';
import type {EnvironmentSettings} from '../types';

// Light the equipment from the closest pendant. The broad reflection on the
// leather and the narrow specular response on the rack use the authored roughness.
export const equipmentLighting=`
  float lampZ=1.-6.*floor((1.-vWorld.z)/6.+.5);
  vec3 delta=vec3(sign(vWorld.x)*3.92,5.16,lampZ)-vWorld;
  vec3 l=normalize(delta);
  float attenuation=29./(21.+dot(delta,delta));
  float gloss=pow(max(0.,dot(normalDetail,normalize(l+v))),mix(44.,7.,rough));
  float fresnel=pow(1.-abs(dot(v,n)),3.);
  float edge=max(0.,dot(n,vec3(-.92,.28,-.19)));
  vec3 bounce=vec3(.079,.122,.182)+vec3(.19,.35,.54)*edge;
  vec3 glow=vec3(1.,.67,.37)*attenuation;
  lit=pigment*(bounce+glow*(.145+.58*max(0.,dot(normalDetail,l))));
  lit+=glow*gloss*(.03+.36*(1.-rough));
  lit+=vec3(.032,.090,.165)*fresnel*(1.-rough*.60);
  lit*=1.-.72*smoothstep(14.,43.,abs(vWorld.z));
`;

// Each luminaire hangs between two 6 m trusses. A rolled housing, brass
// shoulder, diffuser and its suspension cables share a single indexed mesh.
export function pendants(settings:EnvironmentSettings,clock:Motion):EnvironmentPart{
  const positions:number[]=[],section:number[]=[],indices:number[]=[];
  const ring=[
    [1.05,.07,0],[1.055,-.01,.22],[1.04,-.06,.35],[1.02,-.081,.63],
    [.97,-.093,.95],[.878,-.093,.95],[.85,-.083,.55],[.82,-.057,.33],
    [.813,.056,0],[.85,.085,0],[1.01,.085,0],[1.05,.07,0],
  ];
  function join(i:number,n:number){
    indices.push(i-n-1,i-1,i,i-n-1,i,i-n);
  }
  for(const sign of [-1,1])for(const [index,z] of [13,7,1,-5,-11,-17,-23,-29,-35,-41].entries()){
    const x=3.92*sign,h=5.16;
    const steps=index<5?32:index<7?22:14;
    const gain=1-.87*T.MathUtils.smoothstep(-z,6,42);
    for(let i=0;i<=steps;i++){
      const angle=i*Math.PI*2/steps,dx=Math.sin(angle),dz=Math.cos(angle);
      for(const [k,[r,y,power]] of ring.entries()){
        const j=positions.length/3;
        positions.push(x+dx*r,h+y,z+dz*r*1.65);
        section.push(power,gain,i/steps);
        if(i&&k)join(j,ring.length);
      }
    }
    for(let i=0;i<3;i++){
      const angle=i*2*Math.PI/3;
      for(let j=0;j<=4;j++)for(const b of [0,1]){
        const nx=.94*Math.sin(angle)+.014*Math.cos(j*Math.PI*.5);
        const nz=1.55*Math.cos(angle)+.014*Math.sin(j*Math.PI*.5);
        const k=positions.length/3;
        positions.push(x+nx,b?6.40:h+.067,z+nz);
        section.push(-1,0,0);
        if(j>0&&b)join(k,2);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('section',new T.Float32BufferAttribute(section,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:{...fogUniforms(settings),pulse:clock.beat},
    vertexShader:'attribute vec3 section; varying vec3 band;'+
      vertexWorld.replace('vec4 world=', 'band=section;vec4 world='),
    fragmentShader:fogGLSL+`
      varying vec3 band;uniform float pulse;
      void main(){
        float night=landscapeAmount;
        float rim=1.-abs(dot(normalize(vNormal),normalize(cameraPosition-vWorld)));
        vec3 shell=vec3(.036,.053,.078)+vec3(.064,.073,.097)*rim*rim;
        vec3 trim=vec3(.57,.294,.093);
        vec3 pigment=mix(shell,trim,smoothstep(.248,.39,band.x));
        float tick=abs(fract(band.z*4.+.5)-.5);
        float gap=smoothstep(.010,.019,tick);
        vec3 light=mix(vec3(1.,.745,.39),vec3(.998,.598,.21),night);
        float gain=clamp((band.x-.38)*2.2,0.,1.);
        vec3 c=pigment*(1.-.71*night)+light*band.y*gain*gap*pulse;
        gl_FragColor=vec4(aerial(c),1.);
        ${finish}
      }`,
  });
  const object=new T.Mesh(geometry,material);object.name='brass-track-pendants';
  return {object,mood(night){material.uniforms.haze.value.set(night?nightPalette('neogym').fog:settings.fog.color);}};
}
