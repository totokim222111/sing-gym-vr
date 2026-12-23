import * as T from 'three';
import {finish,routeProps,type imageAsset,type Motion,type Placement} from '../kit';
import {lookNormalGLSL} from '../../render/sceneLook';
import {windowFilterGLSL} from '../kit/windowFilter';
import {houseLightGLSL,lightUniforms,settings,type Show} from './light';

/** Rigging, ring, set pieces and people share one program. The surface kind and any light of
 * its own travel with the vertices (see art/env/arena/build.mjs). */
export function arenaProps(places:Placement[],surface:ReturnType<typeof imageAsset>,clock:Motion,show:Show){
  const part=routeProps('arena',settings,places,17,surface);
  const batch=part.object.children.find(o=>o instanceof T.InstancedMesh&&o.name!=='baked-contact-footprints') as T.InstancedMesh;
  const material=batch.material as T.ShaderMaterial;
  Object.assign(material.uniforms,lightUniforms(clock,show));
  material.vertexShader=`${lookNormalGLSL}
    attribute vec2 uv1;uniform float pulse;
    varying vec3 vWorld,vNormal,base,local,localNormal;varying vec2 chart;varying float light;flat varying float kind,seed;
    void main(){
      kind=floor(uv.x+.5);seed=fract(sin(dot(instanceMatrix[3].xz,vec2(13.127,31.671)))*4517.37);
      vec3 p=position;
      if(kind==6.||kind==10.||kind==15.){ // People shift their weight; raised arms keep loose time.
        float t=6.2831853*(pulse/4.+seed),high=max(0.,p.y-.55);
        p.x+=(.020*p.y+.10*high*high)*sin(t);p.y+=.012*sin(t*2.)*step(.35,seed);
      }
      vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);mat3 turn=mat3(modelMatrix*instanceMatrix);
      vWorld=w.xyz;vNormal=lookNormal(turn,normal);local=position;localNormal=normal;base=color;light=uv.y;chart=uv1;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`;
  material.fragmentShader=`${houseLightGLSL}${windowFilterGLSL}
    varying vec3 vWorld,vNormal,base,local,localNormal;varying vec2 chart;varying float light;flat varying float kind,seed;
    uniform sampler2D surfaceAtlas;
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),pigment=base,glow=vec3(0.);
      vec3 a=abs(localNormal);vec2 face=a.y>.6?local.xz:(a.x>a.z?local.zy:local.xy);
      float gloss=.30,range=length(cameraPosition-vWorld),g=texture2D(surfaceAtlas,face*.55+seed).g;
      if(kind==4.||kind==7.){
        float facing=max(0.,dot(n,v));
        if(kind==4.)glow=base*light*(.70+.30*facing)*(1.+.9*(beat-1.));
        else glow=base*light*(.10+.90*pow(facing,3.));
        // Seen from the walk, the banks over the ring are the lamps that light it.
        glow*=mix(1.,.72,smoothstep(30.,110.,range))*(1.+1.5*step(12.,vWorld.y)*step(vWorld.z,-74.));pigment=vec3(.02);
      }else if(kind==6.){
        float r=fract(seed*7.31+(base.r>.42?0.:.0));
        vec3 dye=r<.24?vec3(.100,.120,.185):r<.44?vec3(.070,.070,.080):r<.58?vec3(.205,.200,.205):r<.70?vec3(.160,.122,.096):r<.80?vec3(.330,.325,.315):r<.90?vec3(.105,.150,.150):vec3(.215,.150,.085);
        pigment=dye*base*2.0;gloss=.05;
        n=normalize(n+vec3(.0,.16,.0)*(g-.5));
      }else if(kind==10.){
        // Distant heads are one shape: hair, with the face shaded in on the front.
        float seen=light*smoothstep(.10,.45,localNormal.z)*(1.-smoothstep(.755,.79,local.y));
        pigment=mix(vec3(.030,.025,.024),vec3(.150,.105,.066),step(.70,fract(seed*3.7))*fract(seed*11.))*base*2.4;gloss=.34;
        pigment=mix(pigment,mix(vec3(.330,.205,.145),vec3(.110,.066,.046),pow(fract(seed*5.3),2.))*base*1.5,seen);
      }else if(kind==15.){pigment=mix(vec3(.330,.205,.145),vec3(.110,.066,.046),pow(fract(seed*5.3),2.))*base*1.6;gloss=.16;
      }else if(kind==11.){ // Pressed grille: a fine field of holes that settles to its average.
        vec2 c=face/.034,w=fwidth(c);float close=1.-smoothstep(.22,.65,max(w.x,w.y));
        c.x+=.5*mod(floor(c.y),2.);vec2 e=fract(c)-.5;
        pigment*=mix(.66,mix(.18,1.,smoothstep(.24,.34,length(e))),close);gloss=.45;
      }else if(kind==12.){
        float r=length(chart)*.9;pigment*=(.72+.4*g);
        glow=vec3(.46,.37,.26)*exp(-r*r*.012);gloss=.08;
      }else if(kind==13.){
        vec2 w=fwidth(face);pigment*=1.-.62*boxLine(face.x/.09,w.x/.09,.5,.30)*(1.-smoothstep(.02,.07,w.x));
      }else if(kind==14.){
        float w=fwidth(local.z);pigment*=1.-.34*boxLine(local.z/1.5,w/1.5,.5,.02);gloss=.55;
      }else if(kind==9.){glow=base*vec3(.86,.72,.55);gloss=.3; // Ropes stand in the full light of the rig.
      }else if(kind==8.){pigment*=.62+.5*g;gloss=.85;
      }else if(kind==2.){pigment*=.55+.8*g;gloss=.05;
      }else if(kind==3.){ // Vinyl apron and post pads.
        float fold=.5+.5*sin(chart.x*5.1+sin(chart.x*1.7)*2.);pigment*=.78+.34*fold;gloss=.38;
      }else{pigment*=.72+.56*g;gloss=kind==1.?.22:.42;}
      vec3 c=houseLight(pigment,n,v,gloss,vWorld);
      c+=pigment*base*light*step(kind,3.)*vec3(3.4,2.3,1.3);
      if(abs(vWorld.x)>12.)c*=1.+1.5*pools(vWorld);
      // Low bounce from the lit stage edge on whatever stands beside it.
      c+=pigment*vec3(1.,.66,.36)*.55*exp(-max(0.,abs(vWorld.x)-3.2)*.42-max(0.,vWorld.y+.2)*.75)*step(vWorld.z,-4.)*step(-76.,vWorld.z);
      // The walk-out set is washed from its own footlights.
      if(vWorld.z>13.)c+=pigment*vec3(1.,.64,.33)*(1.7*exp(-(vWorld.y+.18)*.55)+.05);
      // The rig is hung for the title bout: its light fills the ring, its posts and the apron under them.
      if(vWorld.z<-74.)c+=pigment*vec3(1.,.78,.52)*(1.5*smoothstep(-1.3,2.6,vWorld.y)*(1.-smoothstep(5.,9.,vWorld.y))*(1.-smoothstep(9.,16.,abs(vWorld.x))));
      // Work light leaves the steel readable against the roof.
      if(vWorld.y>9.)c+=pigment*(vec3(.16,.19,.25)+vec3(.24,.15,.08)*exp(-abs(vWorld.z+88.)*.045))*(.6-.4*n.y);
      gl_FragColor=vec4(air(c,vWorld)+glow,1.);${finish}
    }`;
  return part;
}
