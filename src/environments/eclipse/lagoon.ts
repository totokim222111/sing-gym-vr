import * as T from 'three';
import {finish,vertexWorld,type Motion} from '../kit';
import {skyline,type vault} from './vault';

const floorFunctions=`
  float lineAA(float edge,float halfWidth){
    float aa=max(.0003,.65*fwidth(edge));
    return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(edge));
  }
  float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float film(vec2 p){
    vec2 q=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(q),hash(q+vec2(1.,0.)),f.x),
      mix(hash(q+vec2(0.,1.)),hash(q+1.),f.x),f.y);
  }
  vec3 reflectedLights(vec2 p,vec3 rd){
    float az=abs(rd.x);
    float fan=pow(.5+.5*cos(az*42.+rd.y*1.4),4.);
    float strip=smoothstep(.11,.32,az);
    return mix(vec3(.17,.057,.38),vec3(.26,.33,.76),.5+.5*rd.x)*
      (.12+.82*fan)*strip*exp(-.40*rd.y);
  }
`;
export function lagoon(clock:Motion,v:ReturnType<typeof vault>){
  const water=new T.Mesh(new T.PlaneGeometry(340,340).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:v.uniforms,vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;${skyline}${floorFunctions}
    void main(){
      vec2 p=vWorld.xz;
      vec3 eye=normalize(vWorld-cameraPosition);
      float coverage=1.-smoothstep(.16,1.75,length(fwidth(p)));
      float bands=film(p*vec2(1.3,5.8)+vec2(time*.15,-time*.48));
      float ripples=film(mat2(.84,.52,-.52,.84)*p*vec2(1.8,4.5)+vec2(.51*time,0.));
      vec3 n=normalize(vec3((ripples-.5)*.114*coverage,1.,(bands-.5)*.19*coverage));
      vec3 rd=reflect(eye,n);
      float spec=pow(1.-max(0.,dot(n,-eye)),3.);
      vec3 sky=harbour(nightSky(rd,2.2),rd,2.);
      sky+=reflectedLights(p,rd)*(1.14-.58*spec);
      vec3 c=mix(vec3(.003,.01,.043),sky,.38+.42*spec);
      // Project a reflected row of footings onto the water. The field is
      // continuous at the edge where the ceramic apron hides the water.
      float along=p.y+rd.z*(4.7-abs(p.x))/max(.01,abs(rd.x));
      float hit=abs(fract((along+3.)/7.+.5)-.5)*7.;
      float wake=(1.-smoothstep(.4,1.7,hit))*smoothstep(2.2,4.50,abs(p.x));
      wake*=1.-smoothstep(5.0,12.,abs(p.x));
      c*=1.-.52*wake;
      c+=vec3(.18,.105,.61)*wake*smoothstep(.36,.89,bands)*exp(-abs(abs(p.x)-5.1)*.58);
      float lace=1.-smoothstep(.02,.18,abs(abs(p.x)-3.5));
      c+=vec3(.04,.07,.16)*lace;
      gl_FragColor=vec4(c,1.);${finish}}`}));
  water.position.y=-.81;water.name='eclipse-tidal-basin';
  const deck=new T.Mesh(new T.PlaneGeometry(6.84,123).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{...v.uniforms,beat:clock.beat},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;uniform float beat;
    ${skyline}${floorFunctions}
    void main(){
      vec2 p=vWorld.xz;
      vec3 eye=normalize(vWorld-cameraPosition);
      float dl=length(cameraPosition-vWorld);
      float width=abs(p.x);
      float apron=smoothstep(2.35,2.42,width),inset=lineAA(width-2.61,.165);
      vec2 uv=p*vec2(1./1.135,1./1.88);
      uv.y+=floor(uv.x+.5)*.077;
      vec2 edge=.5-abs(fract(uv+.5)-.5);
      float jitter=hash(floor(uv+.5));
      float bevel=min(edge.x*1.135,edge.y*1.88);
      float grout=lineAA(bevel,.007);
      float lip=lineAA(bevel-.017,.004);
      float grain=film(p*vec2(1.8,14.5));
      float n=film(p*.73),wet=smoothstep(.13,.86,n+.13*grain);
      float wear=(.55+.40*grain+.15*n);
      vec3 pigment=mix(vec3(.024,.026,.056),vec3(.055,.068,.123),apron);
      pigment*=wear*(.71+jitter*.38);
      vec3 r=reflect(eye,normalize(vec3((grain-.5)*.009,1.,(n-.5)*.016)));
      vec3 glint=nightSky(r,6.+11.*wet);
      float finishRoughness=1.-smoothstep(.08,.39,abs(r.x));
      glint=mix(glint,vec3(.16,.061,.11)*(.66+.34*grain),finishRoughness*.85);
      glint+=reflectedLights(p,r)*.67;
      float varnish=.36+.37*wet-.18*apron;
      float fresnel=.11+.45*pow(1.-abs(r.y),2.0);
      vec3 c=pigment+glint*varnish*fresnel;
      c=c*(1.-.62*grout)+vec3(.049,.064,.11)*lip;
      float cut=abs(fract((p.y+.62)/2.)-.5);
      float divider=lineAA(width-2.43,.016)+.67*lineAA(width-3.26,.023);
      float vent=step(.52,width)*inset*smoothstep(.24,.45,abs(fract(p.y*4.)-.5));
      c*=1.-.74*vent;
      vec3 guide=mix(vec3(.30,.24,.95),vec3(.42,.69,1.),smoothstep(0.,.45,cut));
      float signal=1.-smoothstep(.37,.47,cut);
      float light=divider*signal*beat;
      c+=guide*(.54*light+.072*exp(-abs(width-2.43)*6.)*signal);
      float emboss=lineAA(width-1.73,.006)+lineAA(width-1.78,.003);
      c+=vec3(.09,.12,.19)*emboss;
      c=mix(c,vec3(.046,.052,.115),smoothstep(24.,89.,dl)*.8);
      gl_FragColor=vec4(c,1.);${finish}}`}));
  deck.name='eclipse-ceramic-stage';deck.position.set(0,-.154,-27);
  const object=new T.Group();object.add(water,deck);
  return {object};
}
