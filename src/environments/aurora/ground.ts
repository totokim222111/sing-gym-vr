import * as T from 'three';
import {finish,type Motion} from '../kit';
import {lightUniforms,polarLightGLSL,riverGLSL,snowGLSL,type Show,type Surfaces} from './light';

/** Snowfield and frozen river in one surface: the edge between them is drawn, not modelled. */
export function groundMaterial(maps:Surfaces,clock:Motion,show:Show){
  return new T.ShaderMaterial({uniforms:{...lightUniforms(clock,show),riverMap:{value:maps.river.texture},snowMap:{value:maps.snow.texture},
    groundMap:{value:maps.ground.texture},mirror:{value:maps.mirror.texture}},
    vertexShader:`attribute vec4 _bake;varying vec3 vWorld,vNormal,baked;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;baked=vec3(_bake.y,_bake.x,_bake.z);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld,vNormal,baked;uniform sampler2D riverMap;${polarLightGLSL}${riverGLSL}${snowGLSL}
      void main(){
        vec3 to=cameraPosition-vWorld;float range=length(to);vec3 v=to/range,n=normalize(vNormal);
        vec2 p=vWorld.xz;vec3 light=bakedGround(p,baked);
        float pixel=length(fwidth(p));
        float broad=texture2D(snowMap,p*.031+.2).r,mid=texture2D(snowMap,mat2(.83,.55,-.55,.83)*p*.14).r;
        // Where snow lies: the banks, and wind-packed tongues that end in a crisp little step.
        float bank=river(p)+(mid-.5)*1.0+(broad-.5)*.9;
        float tongue=noise(vec2(p.x*.91+p.y*.41,(p.y*.91-p.x*.41)*2.3)*.115+4.)*.72+mix(.14,mid*.28,1.-.85*smoothstep(14.,45.,range));
        tongue=(tongue-.68-.14*exp(-p.x*p.x*.10)*step(p.y,4.)+.10*smoothstep(30.,60.,p.y))*5.;
        float cover=max(bank,tongue),soft=max(.05,pixel*1.4);
        float snow=smoothstep(-soft,soft,cover);
        vec3 c=vec3(0.);
        if(snow<.995){
          vec2 q=p/3.6,r=mat2(.80,.60,-.60,.80)*p;
          vec3 slope=texture2D(snowMap,r*.11).rgb;
          vec3 m=normalize(vec3((slope.g-.5)*.10,1.,(slope.b-.5)*.10)*vec3(1.-smoothstep(12.,50.,range),1.,1.-smoothstep(12.,50.,range)));
          float facing=max(.02,dot(m,v));
          // The view bends into the ice; a second picture lies a hand's depth further down.
          vec2 into=-v.xz/max(.35,v.y+.45)*.42;
          vec3 top=texture2D(riverMap,q).rgb,under=texture2D(riverMap,(r+into)/6.3+.37,1.2).rgb,far=texture2D(riverMap,mat2(.6,.8,-.8,.6)*p/21.,.4).rgb;
          float near=1.-smoothstep(8.,34.,range);
          vec3 lit=fillLight(1.)*light.y*1.6+curtainLight(p)*.62*(.35+.65*light.x);
          vec3 body=max(vec3(0.),top-.030)*1.25*mix(.35,1.,near)+max(vec3(0.),under-.02)*vec3(.45,.75,.90)*.50+max(vec3(0.),far-.030)*vec3(.7,.9,1.)*(1.25-.7*near);
          body=mix(vec3(dot(body,vec3(.25,.5,.25))),body,.62);c=body*lit*1.0+vec3(.0008,.0030,.0062);
          c+=(body*.9+.010)*LAMP*light.z*light.z*4.2;
          // Polished and scoured parts. Whatever stands over the river is drawn out towards the eye.
          float scoured=smoothstep(.42,.66,slope.r)*.55+.45*smoothstep(.45,.75,broad);
          vec3 R=reflect(-v,m);float fresnel=.035+.90*pow(1.-facing,4.6);
          float crack=smoothstep(.05,.30,top.g);
          // Curtain light lies on the ice in long soft streaks. The middle of the lane stays dark.
          vec3 seen=mirrorAt(R,1.4)*.40+mirrorAt(normalize(R+vec3(0.,.12,0.)),2.6)*.26+mirrorAt(normalize(R+vec3(0.,.28+.16*slope.r,0.)),3.2)*.72+mirrorAt(normalize(R+vec3(0.,.46+.16*slope.b,0.)),3.8)*.60;
          seen*=1.-.62*exp(-p.x*p.x*.22);
          c=mix(c,seen*vec3(.72,.90,1.12)*(1.05+.22*curtainLight(p).g),fresnel*mix(1.,.55,scoured)*(1.-.45*crack));
          c+=curtainLight(p)*pow(max(0.,dot(m,normalize(v+KEY))),mix(240.,60.,scoured))*.35*light.x;
          // The ice cracks and lifts along the shore: a dark lead with a frosted lip.
          float lead=abs(bank+.42+.12*(slope.r-.5));
          c*=1.-.72*(1.-smoothstep(.02,.055+pixel,lead));
          c+=lit*vec3(.36,.46,.54)*smoothstep(.16,.02,abs(bank+.27))*(1.-smoothstep(.01,.10,pixel))*.8;
          // Contact shade beside the packed snow.
          c*=1.-.40*smoothstep(-.35,0.,cover);
        }
        if(snow>.005){
          vec3 edge=normalize(n+vec3(0.,0.,0.));
          vec3 s=snowShade(vWorld,edge,v,light,range);
          // Thin snow on ice stays bluer, and its rim catches light.
          float thin=1.-smoothstep(.0,.55,cover);
          s*=mix(vec3(1.),vec3(.62,.76,.90),thin*step(bank,.1));
          s*=1.+.30*exp(-pow((cover-.10)/.06,2.))*(1.-smoothstep(.02,.12,pixel));
          c=mix(c,s,snow);
        }
        gl_FragColor=vec4(air(c*calm(vWorld),vWorld),1.);${finish}}`});
}
