import * as T from 'three';
import {exposurePair,finish,vertexWorld,type Motion} from '../kit';
import {zenithProjection} from '../kit/zenith';
import {invertedLightGLSL,moon} from './light';
import plan from './plan.json';

const {low,high,pull}=plan.sky;
/** Ray-traced city over a painted cloud sea. The far plate spends more columns on the front than on the rear,
 *  and the picture overhead lies flat around the vertical. Both moods share one place in memory. */
export function paintedSky(clock:Motion){
  const plate=exposurePair('environments/inverted/panorama.webp','environments/inverted/night.webp',true);
  const cap=exposurePair('environments/inverted/zenith.webp','environments/inverted/zenith-night.webp',true);
  plate.day.wrapS=T.RepeatWrapping;plate.day.anisotropy=4;cap.day.anisotropy=2;
  const east=new T.Vector3(0,1,0).cross(moon).normalize().negate(),north=east.clone().cross(moon).normalize();
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    uniforms:{plate:{value:plate.day},cap:{value:cap.day},time:clock.time,east:{value:east},north:{value:north}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate,cap;uniform vec3 east,north;
      ${invertedLightGLSL}${zenithProjection('inverted')}
      vec3 painting(vec3 ray){
        float u=atan(ray.x,-ray.z)*.15915494,v=(degrees(asin(clamp(ray.y,-1.,1.)))-(${low.toFixed(1)}))/${(high-low).toFixed(1)};
        float at=u+${(pull/(2*Math.PI)).toFixed(8)}*sin(6.2831853*u),slope=1.+${pull.toFixed(4)}*cos(6.2831853*u);
        vec2 dx=vec2(dFdx(u),dFdx(v)),dy=vec2(dFdy(u),dFdy(v));dx.x=(dx.x-round(dx.x))*slope;dy.x=(dy.x-round(dy.x))*slope;
        return textureGrad(plate,vec2(at+.5,clamp(v,.003,.997)),dx,dy).rgb;
      }
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition),c;
        if(ray.y<=capStart)c=painting(ray);
        else{
          c=texture2D(cap,capUV(ray)).rgb;
          if(ray.y<capEnd)c=mix(painting(ray),c,capWeight(ray.y));
        }
        if(night()){
          float toward=dot(ray,MOON);
          if(toward>.90){ // The moon stands in the clear band between the clouds and the hanging skyline.
            c+=vec3(.050,.066,.100)*exp((toward-1.)*90.)+vec3(.10,.12,.16)*exp((toward-1.)*900.);
            vec2 q=vec2(dot(ray,east),dot(ray,north))/.040;float r=length(q);
            if(r<1.2){
              float aa=max(.015,length(fwidth(q))*.6),sea=noise(q*1.9+4.7)*.62+noise(q*4.3+1.3)*.38;
              vec3 face=mix(vec3(.90,.94,.98),vec3(.55,.63,.75),smoothstep(.42,.66,sea))*(1.-.22*r*r);
              c=mix(c,face,1.-smoothstep(1.-aa,1.+aa,r));
            }
          }
        }
        else{ // The sun burns through the haze behind the bridge.
          float toward=dot(ray,normalize(vec3(SUN.x,.115,SUN.z)));
          float w=max(0.,sunward(ray));c*=mix(vec3(1.),vec3(1.03,.94,.98),w*w*smoothstep(.5,.0,ray.y));   // Peach rather than lemon.
          if(toward>.80)c=c+(1.-c)*(vec3(.95,.66,.34)*exp((toward-1.)*38.)*.42+vec3(1.,.90,.70)*exp((toward-1.)*420.)*.75);
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(620,32,20),material);
  object.name='hanging-city-far';object.renderOrder=20;   // Last of the solid draws: most of it stands behind something.
  return {object,cap:cap.day,ready:Promise.all([plate.ready,cap.ready]).then(()=>{}),mood(dark:boolean){plate.mood?.(dark);cap.mood?.(dark);}};
}
