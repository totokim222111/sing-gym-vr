import * as T from 'three';
import {fogGLSL,finish,routeProps,type Motion,type Placement} from '../kit';
import type {imageAsset} from '../kit';
import {lookNormalGLSL} from '../../render/sceneLook';
import {windowFilterGLSL} from '../kit/windowFilter';
import {courtLightGLSL,settings} from './light';

/** Every building and lantern shares one program. The surface kind and its baked warm light
 * travel with the vertices; patterns are drawn in surface metres and filtered per axis. */
export function palaceProps(places:Placement[],granite:ReturnType<typeof imageAsset>,clock:Motion){
  const part=routeProps('palace',settings,places,27,granite);
  const batch=part.object.children.find(o=>o instanceof T.InstancedMesh&&o.name!=='baked-contact-footprints') as T.InstancedMesh;
  const material=batch.material as T.ShaderMaterial;
  Object.assign(material.uniforms,{time:clock.time,beat:clock.beat});
  material.vertexShader=`${lookNormalGLSL}
    attribute vec2 uv1;
    varying vec3 vWorld,vNormal,vAlong,base,local,localNormal;varying vec2 chart;varying float light,seed;flat varying float kind;
    void main(){
      vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);mat3 turn=mat3(modelMatrix*instanceMatrix);
      vWorld=w.xyz;vNormal=lookNormal(turn,normal);local=position;localNormal=normal;
      // Tile rows and rafters are laid out along the eave.
      vAlong=normalize(turn*(abs(normal.x)>abs(normal.z)?vec3(0.,0.,1.):vec3(1.,0.,0.)));
      base=color;kind=uv.x;light=uv.y;chart=uv1;
      seed=fract(sin(dot(instanceMatrix[3].xz,vec2(13.127,31.671)))*4517.37);
      gl_Position=projectionMatrix*viewMatrix*w;
    }`;
  material.fragmentShader=`${fogGLSL}${windowFilterGLSL}${courtLightGLSL}
    varying vec3 vAlong,base,local,localNormal;varying vec2 chart;varying float light,seed;flat varying float kind;
    uniform sampler2D surfaceAtlas;
    const vec3 EMBER=vec3(1.,.50,.17);
    float grain(vec2 p){return texture2D(surfaceAtlas,p).g;}
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),pigment=base,emission=vec3(0.);
      float gloss=.08,warm=light;
      vec3 a=abs(localNormal);
      vec2 face=a.y>.6?local.xz:(a.x>a.z?local.zy:local.xy);
      if(kind<.5){ // Dressed granite: crystals close by, chisel mottling and rain stains further off.
        float g=grain(face*.55+seed),stain=grain(face*.043+seed*.7);
        pigment*=(.42+1.16*g)*(.68+.64*stain);
        n=normalize(n+vec3(.22,.10,.22)*(g-.5));gloss=.16;
      }else if(kind<1.5){
        float g=grain(vec2(face.x*1.3+seed,face.y*.06+local.x*.1));
        pigment*=.62+.76*g;gloss=.26;
      }else if(kind<2.5){
        float row=chart.x/.35,wide=fwidth(row),near=1.-smoothstep(.20,.72,wide);
        float f=fract(row)-.5,cover=1.-smoothstep(.25-wide*.6,.25+wide*.6+.001,abs(f));
        if(chart.y<0.){ // Eave ends: round 수막새 on the cover tiles, crescent 암막새 between.
          vec2 p=vec2(f*.35,(chart.y+.38)*.26);
          float r=length(p),aa=max(.002,fwidth(r));
          float disc=1.-smoothstep(.088-aa,.088+aa,r),ring=(1.-smoothstep(.010-aa,.010+aa,abs(r-.066)))+(1.-smoothstep(.020-aa,.020+aa,r));
          float lip=1.-smoothstep(-.02,.02,chart.y+.30-.55*f*f);
          pigment*=mix(.62,mix(.34+.62*lip,1.42+.65*ring,disc),near);
        }else{
          float tilt=mix(-(f-sign(f)*.5)/.25*.62,f/.25,cover);
          n=normalize(n+vAlong*tilt*1.18*near);
          float step1=chart.y/.31+.5*cover,run=fwidth(step1),lap=fract(step1),fine=near*(1.-smoothstep(.22,.7,run));
          float piece=cellHash(vec2(floor(row)+seed*61.,floor(step1)+31.*cover));
          pigment*=mix(.78,mix(.40,1.10,cover),near)*(1.+(.62*piece-.31)*fine);
          pigment*=1.-.50*fine*(1.-smoothstep(.0,.13,lap));
          pigment*=.70+.60*grain(chart*.041+seed);
        }
        gloss=.40;
      }else if(kind<3.5){ // Painted beam: leaf-tip bands at the ends, pine-soot green between.
        float x=chart.x/2.1,aa=fwidth(x)*2.1,near=1.-smoothstep(.05,.24,aa);
        float s=abs(fract(x)-.5)*2.1;
        vec3 end=s>.93?vec3(.30,.055,.035):s>.83?vec3(.46,.40,.31):s>.70?vec3(.035,.070,.21):s>.63?vec3(.46,.40,.31):s>.52?vec3(.36,.17,.030):base/.9;
        pigment=mix(mix(base,vec3(.15,.12,.085),.40),end*length(base)*1.9,near);
        pigment*=1.-.45*smoothstep(.10,.16,abs(chart.y))*near;gloss=.14;
      }else if(kind<4.5){
        float strength=abs(light);vec2 leaf=vec2(fract(chart.x),chart.y),wide=max(fwidth(chart),vec2(.0004));
        float id=floor(chart.x);
        vec3 frame=vec3(.050,.040,.030);float cover;
        if(light>=0.){ // 빗살 lattice over a solid foot panel, with a transom above. Clerestories start at row 4.
          vec2 q=vec2(chart.x*6.5+chart.y*6.5,chart.x*6.5-chart.y*6.5),fw=fwidth(q);
          float lines=1.-(1.-boxLine(q.x,fw.x,.5,.105))*(1.-boxLine(q.y,fw.y,.5,.105));
          cover=max(lines,boxLine(chart.x,wide.x,.0,.045));
          float rail=max(boxLine(chart.y/3.,wide.y/3.,.78,.020),boxLine(chart.y/3.,wide.y/3.,.215,.016));
          cover=max(cover,max(rail*step(chart.y,3.1),1.-smoothstep(.60,.60+wide.y,chart.y)));
        }else if(light<-.45){
          cover=1.; // Plank gate leaves with iron straps.
          float plank=boxLine(chart.x*5.,wide.x*5.,.0,.05);
          frame=vec3(.105,.026,.018)*(1.-.6*plank)*(.6+.8*grain(vec2(chart.x*.9,chart.y*.05)));
          frame=mix(frame,vec3(.030,.028,.026),boxLine(chart.y/2.*4.,wide.y*2.,.5,.05));
          strength=0.;
        }else{ // 살창 of the corridor. A few rooms are awake; the rest hold a trace of light.
          float awake=cellHash(vec2(floor(seed*97.),5.));
          strength*=mix(.10,1.05,smoothstep(.70,.95,awake));
          cover=max(boxLine(chart.x*9.,wide.x*9.,.5,.24),max(boxLine(chart.x,wide.x,.0,.05),boxLine(chart.y/2.*4.,wide.y*2.,.0,.035)));
        }
        float drift=.80+.34*cellHash(vec2(id+floor(vWorld.x*.13)*7.,3.))+.06*sin(time*1.1+id*2.);
        float height=chart.y>3.5?chart.y-4.:chart.y/(light>=0.?3.:2.);
        vec3 lamp=mix(vec3(.72,.27,.050),vec3(1.,.56,.170),exp(-7.*(height-.46)*(height-.46)));
        emission=lamp*(.44+.56*exp(-5.*(height-.5)*(height-.5)))*drift*strength*(1.+1.1*(beat-1.));
        pigment=frame;emission*=1.-cover;warm=.05*strength;
      }else if(kind<5.5){
        pigment*=(.80+.40*grain(face*.21+seed))*(.70+.60*grain(face*.032+seed*.3));
      }else if(kind<6.5){ // Round rafters over a dark soffit, green tips with a painted ring.
        float row=chart.x/.36,wide=fwidth(row),near=1.-smoothstep(.22,.75,wide),f=fract(row)-.5;
        float round1=1.-smoothstep(.30-wide*.6,.30+wide*.6+.001,abs(f));
        vec3 rod=mix(vec3(.050,.082,.064),vec3(.115,.034,.022),smoothstep(.16,.22,chart.y));
        rod=mix(rod,vec3(.26,.21,.14),(1.-smoothstep(.02,.05,abs(chart.y-.15)))*near);
        pigment=mix(rod*.66,mix(rod*.22,rod*(1.25-1.7*f*f*4.),round1),near)*length(base)*2.6;
        n=normalize(n+vAlong*f*2.2*round1*near);warm=light*(.30+1.15*chart.y*chart.y);
      }else if(kind<7.5){ // Silk over a flame.
        float facing=max(0.,dot(n,v)),pulse=flame(seed);
        float core=exp(-pow((chart.y-.30)/.17,2.));
        emission=base*light*(.42+.80*facing)*(.80+.95*core)*pulse;
        if(base.r>base.b)emission+=vec3(.62,.25,.05)*light*core*facing*facing*.20*pulse;
        if(base.g>.2)emission=base*light*(.52+.55*facing)*pulse; // Paper screens in the stone lanterns.
        // Far silk closes in on the lane, so it dims before it could pass for a target.
        emission*=1.-.55*smoothstep(20.,46.,length(cameraPosition-vWorld));
        pigment=base*.32;gloss=.34;warm=0.;
      }else{gloss=.62;pigment*=.7+.6*grain(face*.9);}
      vec3 lit=moonlight(pigment,n,v,gloss);
      if(kind>4.5&&kind<5.5)lit+=pigment*vec3(.120,.150,.205); // Lime catches the whole sky.
      lit+=pigment*EMBER*warm*(kind>.5&&kind<1.5?.95:1.30);
      if(abs(vWorld.x)<9.&&vWorld.y<3.4)lit+=pigment*lanternPool(vWorld,n)*1.7;
      // Lamplight carries through the night air better than lit surfaces do.
      gl_FragColor=vec4(aerial(lit)+emission*mix(1.,.62,smoothstep(40.,150.,length(cameraPosition-vWorld))),1.);${finish}
    }`;
  return {...part,ready:Promise.all([part.ready,granite.ready]).then(()=>{})};
}
