import * as T from 'three';
import {finish,imageAsset,vertexWorld} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {zenithProjection} from '../kit/zenith';
import layout from './layout.json';
import {f,lightGLSL,planet,v3} from './light';

const RAD=Math.PI/180,DISTANCE=1/Math.sin(layout.planet.radius*RAD);
const east=new T.Vector3().crossVectors(planet,new T.Vector3(0,1,0)).normalize(),up=new T.Vector3().crossVectors(east,planet);
const at=(azimuth:number,elevation:number)=>{
  const a=azimuth*RAD,e=elevation*RAD,v=new T.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e));
  return new T.Vector3(v.dot(east),v.dot(up),v.dot(planet)).normalize();
};
// We stand a little under the ring plane, so its near side arches over the disc and down both flanks.
const LIFT=4.6*RAD,ROLL=13*RAD;
const pole=new T.Vector3(Math.sin(ROLL)*Math.cos(LIFT),Math.cos(ROLL)*Math.cos(LIFT),Math.sin(LIFT)).normalize();
const equator=new T.Vector3().crossVectors(pole,new T.Vector3(0,0,-1)).normalize(),front=new T.Vector3().crossVectors(equator,pole).normalize();
if(front.z>0)front.negate();

/** Painted ice ranges, thin air, the ringed planet, the small sun and the stars, all by direction. */
export function openSky(){
  const land=imageAsset(backgroundPath('environments/ringworld/panorama.webp')),clouds=imageAsset('environments/ringworld/planet.webp');
  land.texture.wrapS=T.RepeatWrapping;clouds.texture.anisotropy=4;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,defines:{AUTHORED_NIGHT:1},vertexShader:vertexWorld,
    uniforms:{land:{value:land.texture},clouds:{value:clouds.texture}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D land,clouds;
      ${lightGLSL}${backgroundGLSL('ringworld/panorama')}${zenithProjection('ringworld')}
      const vec3 EYE=vec3(0.,0.,-${f(DISTANCE)}),POLE=${v3(pole)};
      float wave(float r,float k,float wide){float w=min(10.,k*wide);return cos(r*k)*exp(-.17*w*w);}
      float thread(float r,float at,float w){float k=.0075+w;return exp(-(r-at)*(r-at)/(k*k))*min(1.,.0105/k);}
      // Column of ice across the rings: thin inner veil, bright broad band, gap, outer band with a narrow gap.
      float ringColumn(float r,float w){
        float span=smoothstep(1.26-w,1.33+w,r)*(1.-smoothstep(2.93-w,2.97+w,r));
        float broad=smoothstep(1.58-w,1.66+w,r)*(1.-smoothstep(2.21-w,2.23+w,r));
        float outer=smoothstep(2.37-w,2.385+w,r)*(1.-.9*(1.-smoothstep(.012,.026+w,abs(r-2.72))));
        float fine=.74+.20*wave(r+.012*sin(r*19.),47.,w)+.15*wave(r+.006*sin(r*41.),113.,w)+.10*wave(r,263.,w);
        // Thin bright ringlets, none of them evenly spaced.
        float lets=0.;lets+=.80*thread(r,1.462,w)+.55*thread(r,1.395,w)+.70*thread(r,1.735,w)+.60*thread(r,1.962,w)+.95*thread(r,2.178,w)+.75*thread(r,2.440,w)+.70*thread(r,2.905,w)+.22*thread(r,2.300,w);
        float hollow=1.-.62*(1.-smoothstep(.010,.030+w,abs(r-1.835)));
        return span*((.10+.74*broad+.42*outer)*fine*hollow+lets*.55);
      }
      float stars(vec2 grid,float grain,float density,out float tint){
        vec2 cell=floor(grid),q=fract(grid)-.5;tint=0.;if(hash12(cell)<1.-density)return 0.;
        tint=hash12(cell+19.7);q-=.5*(vec2(hash12(cell+7.1),hash12(cell+43.3))-.5);
        float size=mix(.022,.060,pow(hash12(cell+72.4),7.)),aa=clamp(grain*.62,.008,.24);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.45)*(.10+tint*tint);
      }
      vec3 drawPlanet(vec3 c,vec3 ray,bool night,out float cover){
        vec3 d=vec3(dot(ray,${v3(east)}),dot(ray,${v3(up)}),dot(ray,${v3(planet)}));cover=0.;
        // Rings reach 42 degrees from the middle of the disc.
        if(d.z<.71)return c;
        vec3 light=night?${v3(at(-38,-26))}:${v3(at(-103,14))};
        float along=-dot(d,EYE),disc=along*along-(dot(EYE,EYE)-1.),limb=max(.0004,fwidth(disc)*.6);
        cover=smoothstep(-limb,limb,disc);
        // Low parts sink into the pale air.
        float clean=night?.35+.65*smoothstep(.10,.34,ray.y):.22+.78*smoothstep(.17,.40,ray.y);
        float hit=along-sqrt(max(0.,disc));vec3 p=normalize(EYE+d*hit),back=c;
        if(cover>0.){
          float latitude=asin(clamp(dot(p,POLE),-1.,1.)),longitude=atan(dot(p,${v3(equator)}),dot(p,${v3(front)}));
          vec3 paint=texture2D(clouds,vec2(.5+longitude*.31830989,.5+latitude*.31830989)).rgb;
          float nl=dot(p,light),reach=-dot(p,POLE)/dot(light,POLE),shade=length(p+light*reach);
          float veil=ringColumn(shade,.02)*smoothstep(0.,.03,reach);
          float lit=smoothstep(-.16,.42,nl)*(.40+.60*sqrt(max(0.,nl)));
          float facing=max(0.,-dot(p,d)),edge=.60+.40*sqrt(facing);
          paint=mix(paint,paint*paint*1.25,.75);
          vec3 body=paint*lit*edge*(1.-.72*min(1.,veil));
          if(night){
            body=body*vec3(1.05,.95,.88)*1.75+vec3(.0040,.0046,.0100)+paint*.0060;
          }else{
            // By day the dark side is only the air in front of it.
            body=c*mix(vec3(.80,.86,.94),vec3(.42,.46,.52),lit)+body*vec3(.86,.79,.72);
          }
          back=mix(c,body,cover*clean);
        }
        float slope=dot(d,POLE);
        float t=-dot(EYE,POLE)/(abs(slope)<.0002?(slope<0.?-.0002:.0002):slope);
        if(t>0.){
          vec3 q=EYE+d*t;float r=length(q),w=clamp(fwidth(r)*.6,.0002,.06),column=ringColumn(r,w);
          if(column>.001){
            // The planet's own shadow lies across the far part of the rings. By day the bright air fills it in.
            float soft=night?.04:.16,shade=(1.-smoothstep(.99-soft,.99+soft,length(cross(q,light))))*(1.-smoothstep(-.03,.03,dot(q,light)));
            float opacity=1.-exp(-column*(night?1.55:1.25));
            vec3 ice=mix(vec3(.74,.69,.62),vec3(.92,.84,.70),.5+.5*wave(r,23.,w));
            ice=mix(ice,mix(vec3(.98,.80,.58),vec3(.66,.74,.86),.5+.5*wave(r+.03,8.3,w)),.45);
            ice*=night?vec3(.60,.58,.66):vec3(.80,.82,.84);
            ice=mix(ice,night?vec3(.010,.011,.020):c*.80,(night?.95:.42)*shade);
            back=mix(back,ice,opacity*clean*(1.-cover*step(hit,t)));cover=max(cover,opacity*(1.-.9*shade));
          }
        }
        return back;
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);bool night=dark();
        vec3 c=skyTone(ray);vec2 field=2.*ray.xz/(1.+max(0.,ray.y));float grain=length(fwidth(field)),cover=0.,el=degrees(asin(clamp(ray.y,-1.,1.)));
        vec4 range=vec4(0.);
        if(el<15.)range=sampleBackground(land,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp((el+2.)/17.,.004,.996)),0.);
        if(range.a<.996){
          c=drawPlanet(c,ray,night,cover);
          float tint;
          if(night){
            // A faint river of dust for depth, plain near the lane.
            float band=dot(ray,normalize(vec3(.62,.50,.60)));c+=vec3(.0042,.0048,.0095)*exp(-band*band*13.)*smoothstep(.10,.5,ray.y)*(1.-cover);
            float s=stars(field*34.,grain*34.,.20,tint);vec3 light=mix(vec3(.62,.76,1.),vec3(1.,.82,.62),tint)*s*1.3;
            light+=vec3(.70,.78,.95)*stars(field*71.+9.,grain*71.,.22,tint)*.55;
            c+=light*(1.-cover)*smoothstep(.03,.24,ray.y);
          }else{
            if(ray.y>.42)c+=vec3(.55,.66,.80)*stars(field*34.,grain*34.,.13,tint)*.75*smoothstep(.42,capEnd+.12,ray.y)*(1.-cover);
            float toward=dot(ray,SUN);
            c+=vec3(1.,.80,.52)*(.40*exp((toward-1.)*900.)+.16*exp((toward-1.)*90.));
            float edge=max(fwidth(toward),1e-6);c=mix(c,vec3(1.,.965,.88),smoothstep(.999925-edge,.999925+edge,toward));
          }
        }
        if(range.a>.002){
          vec3 rock=range.rgb;float luma=dot(rock,vec3(.25,.62,.13));
          if(night)rock=mix(vec3(.0060,.0078,.0170),vec3(.052,.054,.098),smoothstep(.10,.95,luma))+.010*rock;
          else rock=mix(rock*vec3(.74,.77,.80),vec3(luma),.10)*(.62+.30*luma);
          vec3 veil=skyTone(normalize(vec3(ray.x,.03,ray.z)))*(night?1.1:.86);
          // First light on the slopes that look towards it.
          if(!night)rock*=mix(vec3(1.),vec3(1.42,.98,.78),dawn(ray)*smoothstep(.22,.62,luma));
          rock=mix(rock,veil,mix(.55,.20,smoothstep(0.,9.,el)));
          c=mix(c,rock,range.a);
        }
        gl_FragColor=vec4(shoulder(c),1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  object.name='ring-planet-sky';object.renderOrder=2; // Last of the solid things: only the open sky is shaded.
  return {object,ready:Promise.all([land.ready,clouds.ready]).then(()=>{})};
}
