import * as T from 'three';
import {finish,imageAsset,vertexWorld,type Motion} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,zenithProjection} from '../kit/zenith';
import {moon} from './light';

/** Painted cloud towers and far islands. Night re-inks the same painting: blue falls away, white turns silver. */
export function paintedSky(clock:Motion){
  const plate=imageAsset(backgroundPath('environments/isles/panorama.webp'));plate.texture.wrapS=T.RepeatWrapping;
  const east=new T.Vector3(0,1,0).cross(moon).normalize().negate(),north=east.clone().cross(moon).normalize();
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    uniforms:{plate:{value:plate.texture},time:clock.time,moon:{value:moon},east:{value:east},north:{value:north}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate;uniform vec3 moon,east,north;uniform float time;
      ${backgroundGLSL('isles/panorama')}${zenithProjection('isles')}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      vec3 painting(vec3 ray){
        float v=(degrees(asin(clamp(ray.y,-1.,1.)))+14.)/60.;
        return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.004,.996)),0.).rgb;
      }
      vec3 vault(vec3 ray){return mix(vec3(.030,.205,.580),vec3(.012,.098,.375),smoothstep(.55,1.,ray.y));}
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float seed=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.026,.068,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.5)*step(1.-density,seed)*(.10+hash(cell+31.7));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','painting(ray)','vault(ray)')};
        // Below the painting lies open blue depth.
        c=mix(c,vec3(.085,.300,.660),1.-smoothstep(-.225,-.10,ray.y));
        if(landscapeAmount>.5){
          // Red separates white cloud from blue air without an edge of its own.
          float l=dot(c,vec3(.2126,.7152,.0722)),toward=dot(ray,moon),cloud=smoothstep(.09,.50,c.r);
          vec3 deep=mix(vec3(.018,.036,.086),vec3(.0045,.0110,.0340),smoothstep(-.02,.62,ray.y));
          vec3 silver=vec3(.300,.385,.545)*pow(smoothstep(.10,1.02,c.r*.7+l*.3),1.45)*(.50+.85*smoothstep(.1,.97,toward));
          // Leaves and grass hold little blue. They stay dark and keep a trace of their own colour.
          float green=smoothstep(.18,.48,(c.g-c.b)/max(c.g,.04));
          vec3 n=mix(deep*(1.-.45*cloud)+silver,deep*.6+c*vec3(.045,.085,.105),green);cloud=max(cloud,green);
          if(ray.y>.12&&toward<.985){
            vec2 field=2.*ray.xz/(1.+ray.y);
            n+=vec3(.62,.72,.90)*(star(field*33.,.16)+.40*star(field*61.+9.,.18))*smoothstep(.12,.42,ray.y)*(1.-cloud);
          }
          n+=vec3(.030,.045,.075)*exp((toward-1.)*26.)+vec3(.075,.092,.120)*exp((toward-1.)*300.);
          if(toward>.994){
            vec2 q=vec2(dot(ray,east),dot(ray,north))/.066;float r=length(q),aa=max(.010,length(fwidth(q))*.6);
            float sea=noise(q*1.9+4.7)*.62+noise(q*4.3+1.3)*.38,ray2=noise(q*11.)*.10;
            vec3 face=mix(vec3(.88,.93,.98),vec3(.52,.61,.74),smoothstep(.42,.66,sea))*(1.-.24*r*r)+ray2-.05;
            n=mix(n,face,1.-smoothstep(1.-aa,1.+aa,r));
          }
          c=n;
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,32,16),material);
  // Opaque geometry writes depth first. Shade only the unobstructed sky,
  // still ahead of transparent cloud banks, water and the lamp halos.
  object.name='painted-sky';object.renderOrder=100;
  return {object,ready:plate.ready};
}
