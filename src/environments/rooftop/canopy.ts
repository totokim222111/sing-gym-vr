import * as T from 'three';
import {finish,fogGLSL,fogUniforms,vertexWorld,type Motion} from '../kit';
import type {LightCard} from '../kit/fixtureLight';
import type {EnvironmentSettings} from '../types';

// Open at the crown. The runner sees a strip of sky and the lit city beyond.
// The two feet of each bay live between the beacons and the service equipment.
const first=-7.4,spacing=7.2;
const foot=5.14;
const profile=[
  [foot,-.17,.32],[foot,.36,.32],[foot,.52,.214],
  [5.50,2.97,.203],[5.55,3.70,.196],[5.47,4.21,.189],
  [5.24,4.71,.185],[4.83,5.14,.18],[3.60,6.11,.16],
  [3.26,6.31,.15],[2.87,6.41,.147],[2.17,6.51,.108],
];
const section=[[-.78,1],[.78,1],[1,.78],[1,-.78],[.78,-1],[-.78,-1],[-1,-.78],[-1,.78]];
const ice=[.069,.652,1] as const,amber=[1,.405,.062] as const;

export function canopy(settings:EnvironmentSettings,clock:Motion,cards:LightCard[]){
  const points:number[]=[],coord:number[]=[],shade:number[]=[],indices:number[]=[];
  for(const side of [-1,1])for(let i=-2;i<=6;i++){
    if(i===-1)continue;
    const z=first-spacing*i,base=points.length/3;
    let distance=0;
    for(let j=0;j<profile.length;j++){
      const [x,y,w]=profile[j],p=profile[Math.max(j-1,0)],next=profile[Math.min(j+1,profile.length-1)];
      const dx=next[0]-p[0],dy=next[1]-p[1],length=Math.hypot(dx,dy);
      distance+=Math.hypot(x-p[0],y-p[1]);
      for(let k=0;k<section.length;k++){
        const [u,v]=section[k];
        points.push(side*(x+u*w*dy/length),y-u*w*dx/length,z+v*(w*.43+.137));
        coord.push(u,v);shade.push(distance);
        if(!j)continue;
        const a=base+(j-1)*8+k,b=base+(j-1)*8+(k+1)%8;
        indices.push(a,b,b+8,a,b+8,a+8);
      }
      if(!j||j===2)continue;
      const ax=x-p[0],ay=y-p[1],r=.75/Math.hypot(ax,ay);
      // Keep the halo on the front face. Side views still see the actual inset.
      const high=j>=9;
      const gain=(i>1?.31:.58)*(high?1:.83);
      const color=high?amber:ice;
      cards.push({
        center:[side*(x+p[0])*.5,(y+p[1])*.5,z+(z<0?1:-1)*(.193+Math.max(p[2],w)*.43)],
        across:[side*ax*.62,ay*.62,0],up:[-side*ay*r,ax*r,0],
        color:[color[0]*gain,color[1]*gain,color[2]*gain],
      });
    }
    const tip=base+8*(profile.length-1);
    for(let k=1;k<7;k++)indices.push(tip,tip+k+1,tip+k);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coord,2));
  geometry.setAttribute('station',new T.Float32BufferAttribute(shade,1));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.ShaderMaterial({
    uniforms:{...fogUniforms(settings),pulse:clock.beat,time:clock.time},
    side:T.DoubleSide,
    vertexShader:'attribute float station;varying vec3 frame;'+
      vertexWorld.replace('vec4 world=','frame=vec3(uv,station);vec4 world='),
    fragmentShader:fogGLSL+`
    varying vec3 frame; uniform float pulse,time;
    void main(){
      vec3 view=normalize(cameraPosition-vWorld);
      float f=abs(dot(view,normalize(vNormal)));
      float x=abs(frame.x),z=abs(frame.y);
      float bevel=smoothstep(.79,.95,min(x,z));
      vec3 color=vec3(.026,.050,.073)+vec3(.095,.147,.17)*bevel+.044*(1.-f)*(1.-f);
      float s=frame.z;
      float gold=smoothstep(6.95,7.02,s);
      float line=min(x+.78*(1.-z),z+.78*(1.-x));
      float aa=clamp(fwidth(line)*.5,.045,.39);
      float tube=1.-smoothstep(.276-aa,.276+aa,line);
      float rim=1.-smoothstep(.493-aa,.493+aa,line);
      float gap=1.-smoothstep(.041,.098,abs(fract((s-.8)*.47+.5)-.5));
      float base=1.-smoothstep(.49,.60,s);
      float endCap=smoothstep(8.33,8.43,s);
      vec3 tint=mix(vec3(.034,.526,1.),vec3(1.,.362,.049),gold);
      float pulseAlong=.80+.20*cos(.72*vWorld.z+s*1.37-time*1.08);
      float visibility=.87-.76*smoothstep(12.,45.,length(vWorld));
      color+=vec3(.076,.106,.145)*rim;
      color+=tint*tube*visibility*(1.-.84*gap)*(1.-base)*pulseAlong*pulse;
      color+=vec3(.94,.38,.045)*visibility*(base*step(.27,s)*tube+endCap);
      gl_FragColor=vec4(aerial(color),1.);
      ${finish}
    }`,
  });
  const object=new T.Mesh(geometry,material);object.name='rain-arcades';
  return {object};
}

// Reflect a row of uprights at its actual plane, with a rough lobe in dry
// patches. This adds no render target or loop over the lights.
export const canopyReflections=`
  vec3 arcReflection(vec2 p,vec3 r,float wet,float distort){
    float span=(5.34-abs(p.x))/max(abs(r.x),.005);
    vec2 hit=vec2(p.y,-.17)+r.zy*span;
    float bay=clamp(floor((${first.toFixed(1)}-hit.x)/${spacing}+.5),-2.,6.);
    float line=hit.x-(${first.toFixed(1)}-bay*${spacing});
    float width=mix(1.04,.46,wet)+.079*hit.y;
    line+=(.082+.095*hit.y)*distort;
    float body=1.-smoothstep(3.3,5.3,hit.y);
    float inside=step(0.,span)*smoothstep(.25,.64,hit.y)*step(.3,abs(bay+1.));
    float spread=exp(-1.41*line*line/(width*width));
    float glow=exp(-.33*line*line);
    float strength=(spread*.46*wet+glow*.108)*inside*body;
    strength*=1.-smoothstep(17.,51.,abs(hit.x));
    vec2 anchor=vec2(abs(p.x)-5.14,mod(p.y+3.8,7.2)-3.6);
    float warm=exp(-1.33*dot(anchor,anchor))*smoothstep(1.,3.,abs(p.y));
    return vec3(.018,.359,.722)*strength+vec3(.198,.072,.018)*warm;
  }
`;
