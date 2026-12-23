import * as T from 'three';
import {finish,imageAsset,vertexWorld,type Motion} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,zenithProjection} from '../kit/zenith';
import {moon} from './light';

/** Painted granite ridge and far roofs, then stars, thin cloud and the lunar disk by direction. */
export function moonlitSky(clock:Motion){
  const plate=imageAsset(backgroundPath('environments/palace/panorama.webp')),disk=imageAsset('environments/palace/moon.webp');
  plate.texture.wrapS=T.RepeatWrapping;
  const east=new T.Vector3(0,1,0).cross(moon).normalize().negate(),north=east.clone().cross(moon).normalize();
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    uniforms:{plate:{value:plate.texture},disk:{value:disk.texture},time:clock.time,moon:{value:moon},east:{value:east},north:{value:north}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate,disk;uniform vec3 moon,east,north;uniform float time;
      ${backgroundGLSL('palace/panorama')}${zenithProjection('palace')}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      vec3 land(vec3 ray){
        float v=(degrees(asin(clamp(ray.y,-1.,1.)))+5.)/52.;
        return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.003,.997)),0.).rgb;
      }
      // Thin cirrus on a flat layer. Its chart is only read well above the horizon.
      vec3 upper(vec3 ray){
        vec3 c=mix(vec3(.0065,.0165,.0630),vec3(.0028,.0072,.0295),smoothstep(.60,1.,ray.y));
        vec2 p=mat2(.91,-.41,.41,.91)*ray.xz/(.30+ray.y)*vec2(2.1,6.4)+vec2(time*.004,0.);
        float broad=noise(p*.42+3.1),fibre=noise(p+vec2(broad*2.,0.))*.62+noise(p*vec2(2.1,2.9)+7.)*.38;
        float veil=smoothstep(.46,.86,fibre)*smoothstep(.34,.74,broad)*smoothstep(capStart,.78,ray.y);
        return c+vec3(.020,.029,.050)*veil;
      }
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float seed=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.026,.070,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.5)*step(1.-density,seed)*(.10+hash(cell+31.7));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','land(ray)','upper(ray)')};
        float toward=dot(ray,moon);
        if(ray.y>.34&&toward<.975){
          vec2 field=2.*ray.xz/(1.+ray.y);
          c+=vec3(.55,.66,.86)*(star(field*33.,.17)+.40*star(field*61.+9.,.19))*smoothstep(.34,.62,ray.y)*(1.-smoothstep(.86,.975,toward));
        }
        c+=vec3(.030,.042,.066)*exp((toward-1.)*34.)+vec3(.075,.088,.108)*exp((toward-1.)*420.);
        if(toward>.996){
          vec2 q=vec2(dot(ray,east),dot(ray,north))/.0414;
          float d=length(q),aa=max(.012,length(fwidth(q))*.6);
          vec3 face=texture2D(disk,.5+q*.463).rgb;
          c=mix(c,(face*face*1.5+face*.52)*vec3(.90,.97,1.03),1.-smoothstep(1.-aa,1.+aa,d));
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  object.name='moonlit-palace-sky';object.renderOrder=-100;
  return {object,ready:Promise.all([plate.ready,disk.ready]).then(()=>{})};
}
