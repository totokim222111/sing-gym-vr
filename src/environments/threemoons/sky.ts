import * as T from 'three';
import {finish,imageAsset,vertexWorld,type EnvironmentPart} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,zenithProjection} from '../kit/zenith';
import {duskGLSL,moons,plan,vec} from './light';

const f=(n:number)=>n.toFixed(5);
/** Cells of moons.webp: the great moon fills the left square, the small ones stack on the right. */
const CELLS=[[.25,.5,.5,1],[.75,.75,.5,.5],[.75,.25,.5,.5]] as const;
/** Painted basin and canyon, then first stars by direction, and three moons in their own tangent planes. */
export function duskSky():EnvironmentPart{
  const plate=imageAsset(backgroundPath('environments/threemoons/panorama.webp')),disks=imageAsset('environments/threemoons/moons.webp');
  plate.texture.wrapS=T.RepeatWrapping;disks.texture.anisotropy=4;
  const disk=moons.map((m,i)=>{
    const at=new T.Vector3(...m),east=new T.Vector3(0,1,0).cross(at).normalize().negate(),north=at.clone().cross(east).normalize().negate();
    const r=Math.sin(plan.moons[i].size*Math.PI/360),[u,v,w,h]=CELLS[i];
    return `if(dot(ray,${vec(m)})>${f(Math.cos(plan.moons[i].size*Math.PI/360*1.03))}){
        vec2 q=vec2(dot(ray,${vec(east.toArray())}),dot(ray,${vec(north.toArray())}))/${f(r)};
        float d=length(q),aa=max(.004,fwidth(d)*.8);vec4 face=texture2D(disks,vec2(${f(u)},${f(v)})+q*vec2(${f(w*.48)},${f(h*.48)}));
        // Nothing in the sky is darker than the air in front of it, and low down the air wins.
        float clear=${i?'.92':'mix(.30,.95,smoothstep(.115,.300,ray.y))'};
        c=mix(c,c*.97+face.rgb*face.rgb*${i===2?'1.75':i?'1.9':'1.5'},(1.-smoothstep(1.-aa,1.+aa*.2,d))*clear);
      }`;
  }).join('\n      ');
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    uniforms:{plate:{value:plate.texture},disks:{value:disks.texture}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate,disks;
      ${backgroundGLSL('threemoons/panorama')}${zenithProjection('threemoons')}${duskGLSL}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 land(vec3 ray){
        float v=(degrees(asin(clamp(ray.y,-1.,1.)))+14.)/60.;
        return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.003,.997)),0.).rgb;
      }
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float s=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.028,.075,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.5)*step(1.-density,s)*(.12+hash(cell+31.7));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','land(ray)','upperSky(ray)')};
        if(ray.y>.42)c+=vec3(.62,.70,.80)*star(2.*ray.xz/(1.+ray.y)*31.,.13)*smoothstep(.42,.86,ray.y-.18*dot(ray,AFTERGLOW));
      ${disk}
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  // Drawn after the rock, so covered sky costs nothing.
  object.name='three-moons-dusk-sky';object.renderOrder=5;
  return {object,ready:Promise.all([plate.ready,disks.ready]).then(()=>{})};
}
