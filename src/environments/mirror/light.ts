import * as T from 'three';
import {backgroundGLSL} from '../kit/background';
import {skyProbe} from '../zenithAssets';
import type {Motion} from '../kit';
import type {EnvironmentSettings} from '../types';

/** Unit vector for a bearing (0 is straight ahead, right is positive) and a height, in degrees. */
export const arc=(azimuth:number,elevation:number)=>{
  const a=T.MathUtils.degToRad(azimuth),e=T.MathUtils.degToRad(elevation);
  return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)] as const;
};
/** Shaping light. The shadows in the set were traced from these, so keep them in step with
 * art/env/mirror/scene.mjs. The painted glow of the sun stands at -74 degrees. */
export const sun=arc(-70,12),starlight=arc(-38,48);
export const WATER=-.30;
/** Frame of light.webp in metres (art/env/mirror/build.mjs). */
export const MAP={x:-32,z:-66,width:64,depth:92};

const haze='#9b8f9c';
export const settings:EnvironmentSettings={
  lights:{direction:sun,ambient:'#aab3cf',tint:'#ffe2bd'},
  lighting:{direction:sun,key:'#ffd09a',sky:'#9fb0d4',ground:'#a89a98',rim:'#e6b98c',fog:haze,
    deck:{material:'stone',pigment:'#7d766d',ring:'#a08a66'}},
  fog:{color:haze,near:50,far:420},laneContrast:.85,probe:skyProbe('mirror'),
  floor:()=>WATER,
};

const f=(n:number)=>n.toFixed(5);
const v3=(v:readonly number[])=>`vec3(${v.map(f).join(',')})`;
export const timeUniforms=(clock:Motion)=>({time:clock.time,beat:clock.beat});

/** Dawn and starlight on stone and salt. `landscapeAmount` is the night switch. */
export const lakeLightGLSL=`
  uniform float time,beat;
  const float WATER=${f(WATER)};
  const vec3 SUN=${v3(sun)},STARS=${v3(starlight)},GLOW=${v3(arc(-74,3))},LAMP=vec3(1.75,.86,.33);
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // A flame's mean stays put. The beat lifts it by a few percent.
  float flame(float seed){return (.95+.040*sin(time*2.3+seed*9.)+.025*sin(time*5.7+seed*21.))*(1.+1.1*(beat-1.));}
  // Air over the lake: amber towards the sun, pale over the road, blue on the far side.
  vec3 hazeAt(vec3 ray){
    if(landscapeAmount>.5)return vec3(.0150,.0310,.0790)+vec3(.012,.008,.002)*pow(max(0.,dot(ray,normalize(vec3(-.8,.2,-.55)))),4.);
    float toward=max(0.,dot(ray,GLOW));
    return mix(vec3(.150,.168,.270),vec3(.250,.200,.190),smoothstep(-.35,.45,dot(ray,GLOW)))+vec3(.42,.085,-.06)*pow(toward,6.)+vec3(.18,.08,0.)*pow(toward,40.);
  }
  vec3 air(vec3 c,vec3 p){
    vec3 d=p-cameraPosition;float l=length(d),low=exp(-max(0.,p.y)*.11);
    return mix(c,hazeAt(d/l),(.80-.12*landscapeAmount)*(1.-exp(-l*l*(.0000085+.000030*low)-l*.0014)));
  }
  // direct: baked sight of the sun and of the brightest stars. open: baked sky. fire: baked lamps.
  vec3 lakeLight(vec3 pigment,vec3 n,vec3 v,vec2 direct,float open,float fire){
    float up=.5+.5*n.y,down=max(0.,-n.y),edge=pow(1.-max(0.,dot(n,v)),4.);
    if(landscapeAmount>.5){
      float lit=max(0.,dot(n,STARS))*direct.y;
      vec3 sky=mix(vec3(.050,.064,.100),vec3(.072,.110,.215),up);
      vec3 pale=mix(pigment,dot(pigment,vec3(.30,.52,.18))*vec3(.88,1.,1.18),.5);
      return pale*(sky*open*(.35+.65*open)+vec3(.235,.300,.470)*lit)+pigment*LAMP*fire*1.7+vec3(.016,.026,.050)*edge*open;
    }
    float lit=max(0.,dot(n,SUN))*direct.x;
    // The whole lake shines back from below.
    vec3 sky=mix(vec3(.300,.262,.270),vec3(.235,.275,.392),up);
    sky+=vec3(.52,.215,.075)*max(0.,dot(n,GLOW))+vec3(.020,.045,.115)*max(0.,-dot(n,GLOW));
    vec3 c=pigment*(sky*open*(.38+.62*open)*1.10+vec3(2.15,1.24,.60)*lit+LAMP*fire*.35);
    return c+vec3(.30,.16,.075)*edge*max(0.,dot(v,-GLOW)+.45)*(.2+.8*direct.x)*open*.45;
  }`;

/** Everything the ground does: salt that breaks the water, a wet film, worn road slabs and the mirror.
 * `image` is what the water shows here (a gate, or the sky when `shown` is 0). */
export const lakeGLSL=`
  uniform sampler2D plate,salt,stone,map;
  ${backgroundGLSL('mirror/panorama','skyPlate')}
  vec3 skyIn(vec3 ray,float bias){
    float e=degrees(asin(clamp(ray.y,0.,1.)));
    vec3 c=skyPlate(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,(min(e,48.)+2.)/52.),bias+mix(3.5,1.6,landscapeAmount)*smoothstep(26.,48.,e)).rgb;
    return mix(c,landscapeAmount>.5?vec3(.0050,.0115,.0310):vec3(.062,.120,.262),smoothstep(38.,80.,e));
  }
  float joint(float p,float w,float r){float d=abs(fract(p-.5)-.5);return 1.-smoothstep(r,r+max(w,.0001),d);}
  vec3 lake(vec2 p,vec3 ray,vec4 image){
    float range=-(cameraPosition.y-WATER)/min(ray.y,-.0004),cosine=-ray.y,near=1.-smoothstep(10.,34.,range);
    vec2 wide=fwidth(p);
    vec2 m=(p-vec2(${f(MAP.x)},${f(MAP.z)}))/vec2(${f(MAP.width)},${f(MAP.depth)}),e=smoothstep(vec2(0.),vec2(.05),m)*smoothstep(vec2(0.),vec2(.05),1.-m);
    vec4 b=mix(vec4(1.,1.,0.,1.),texture2D(map,vec2(m.x,1.-m.y))*vec4(1.,1.,1.,1.25)-vec4(0.,0.,0.,.25),e.x*e.y);
    b.b*=b.b;float feet=b.a*1.6;
    vec4 broad=texture2D(stone,p.yx*vec2(.0135,.0171)+vec2(.31,.17));
    vec3 s=texture2D(salt,p*.125).rgb;
    float patches=broad.a*.75+texture2D(stone,p*.0052+.6).a*.55-.15;
    // How high the water stands against the crust. It wins with distance.
    float level=mix(.24+.40*landscapeAmount,.94+.16*landscapeAmount,smoothstep(5.,mix(30.,17.,landscapeAmount),length(p-vec2(-2.,1.5))))+(.5-patches)*1.15-.10*smoothstep(.9,.1,feet)+.06*landscapeAmount;
    float soft=.045+.10*min(1.,max(wide.x,wide.y)*3.),height=s.b;
    vec2 grad=(s.rg-.5)*1.15;
    vec3 fine=texture2D(salt,mat2(.80,.60,-.60,.80)*p*.61+.37).rgb;
    grad+=(fine.rg-.5)*.62*near;height+=(fine.b-.33)*.10*near;
    vec3 pigment=mix(vec3(.74,.71,.685),vec3(.84,.815,.785),smoothstep(.18,.62,height));
    pigment*=.86+.22*broad.r;
    float a=abs(p.x);
    if(a<3.2&&p.y<7.2&&p.y>-88.){
      // The drowned road: two rows of worn slabs, each at its own height.
      float bend=p.y+.03*sin(p.x*1.7),row=bend/1.62,line=floor(row),wander=.16*(hash(vec2(line,4.))-.5);
      float col=(p.x-wander)/2.05+.5*step(.5,fract(line*.5)),cell=floor(col);
      vec2 id=vec2(cell,line);float tone=hash(id+3.),rest=hash(id+17.);
      float turn=.5+2.*rest;vec4 t=mix(texture2D(stone,mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*p*.37+tone),vec4(fine.b,fine.rg,.5),.5);
      float worn=.014+.030*t.a,j=max(joint(col,wide.x/2.05,worn/2.05),joint(row,wide.y/1.62,worn/1.62));
      float inside=(1.-smoothstep(2.62+.22*broad.a,2.86+.22*broad.a,a+.10*(t.r-.5)))*step(.10,rest+smoothstep(-15.,-11.,p.y));
      vec2 q=(fract(vec2(col,row))-.5)*2.,arris=sign(q)*smoothstep(vec2(.90,.87),vec2(1.),abs(q))*near;
      float top=.52+.34*rest+.10*(t.r-.5)-.62*j-.10*smoothstep(3.,2.2,a)*smoothstep(-6.,-30.,p.y);
      pigment=mix(pigment,mix(vec3(.330,.300,.262),vec3(.470,.430,.375),tone)*(.72+.52*t.r)*(1.-.55*j),inside);
      grad=mix(grad,(t.gb-.5)*.70*near+arris*.42+(vec2(hash(id+11.),hash(id+23.))-.5)*.05,inside);
      height=mix(height,top,inside);level=mix(level,.62+.22*(.5-patches)+.20*smoothstep(-10.,-60.,p.y),inside);
    }
    float dry=smoothstep(level-soft,level+soft*1.5,height),depth=clamp((level-height)*2.2,0.,1.);
    // Tiny ripples: a slow swell, and rings that leave whatever stands in the water.
    float t1=time*.55,calm=exp(-range*.035);
    vec2 w=.0065*vec2(sin(p.y*2.1+p.x*.7+t1)+.6*sin(p.x*4.3-p.y*1.9-t1*1.4),sin(p.x*1.7-p.y*1.3+t1*.9)+.6*sin(p.y*5.1+p.x*1.1+t1*1.7))*(.25+calm);
    vec2 away=vec2(dFdx(feet),dFdy(feet));
    float ring=cos(feet*27.-time*1.5)*exp(-feet*3.4)*smoothstep(1.5,1.1,feet)*near;
    w+=.020*ring*vec2(.7,.7);
    vec3 n=normalize(vec3(-w.x,1.,-w.y)),v=-ray;
    vec3 r=reflect(ray,n);r.y=abs(r.y);
    vec3 heaven=skyIn(r,.35)*mix(vec3(.90,.865,.84),vec3(1.14,1.12,1.13),landscapeAmount),mirror=mix(heaven,image.rgb,image.a);
    // After dark the bed is black and the sky wins sooner, so the Milky Way lies on the water.
    float fresnel=mix(.045+.955*pow(1.-cosine,3.1),.56+.44*pow(1.-cosine,1.6),landscapeAmount);
    vec3 bed=lakeLight(pigment*mix(vec3(.66,.63,.60),vec3(.27,.30,.34),depth),normalize(vec3(-grad.x*.4,1.,-grad.y*.4)),v,b.rg*vec2(1.6,0.)+vec2(0.,1.),b.g,b.b);
    vec3 wet=mix(bed,mirror,fresnel*(.45+.55*b.g*b.g));
    vec3 cn=normalize(vec3(-grad.x,1.,-grad.y));
    vec3 crust=lakeLight(pigment*(.88+.26*height),cn,v,vec2(b.r*1.25,1.),b.g*(.70+.45*clamp(height,0.,1.)),b.b)*(1.-.22*landscapeAmount);
    // A film of brine keeps the foot of every ridge glossy.
    crust=mix(crust,heaven,fresnel*(.55-.40*smoothstep(level,level+.30,height)));
    // Crystals: soft, few, and gone before they could shimmer.
    if(range<8.){
      vec2 g=p*46.,i=floor(g);float spark=hash(i),face=pow(max(0.,sin(spark*61.+dot(v.xz,vec2(37.,29.))*(.6+spark))),12.);
      crust+=mix(vec3(1.,.80,.56),vec3(.34,.46,.70),landscapeAmount)*step(.955,spark)*face*(1.-smoothstep(.12,.42,length(fract(g)-.5)))*(1.-smoothstep(3.5,8.,range))*.75*b.g;
    }
    return mix(wet,crust,dry);
  }`;
