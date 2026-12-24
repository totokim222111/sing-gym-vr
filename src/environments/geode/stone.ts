import * as T from 'three';
import {finish,type Motion} from '../kit';
import {groundGLSL,hallGLSL,lightUniforms,type Show,type Surfaces} from './light';

/** Host rock, cut agate, open druse, flags, timber, iron and rope. The band coordinate says how deep
 * a cut goes into the rind: above 0 rock, then agate, below -1.3 the hollow with its points. */
export function stoneMaterial(maps:Surfaces,clock:Motion,show:Show){
  return new T.ShaderMaterial({uniforms:{...lightUniforms(maps,clock,show),druseMap:{value:maps.druse.texture},groundMap:{value:maps.ground.texture}},
    vertexShader:`attribute vec4 _light,color;attribute vec2 _band;varying vec3 vWorld,vNormal,base;varying vec4 light;varying float band;flat varying float kind,seed;
      void main(){
        float code=floor(color.a*255.+.5);seed=floor(code/8.);kind=code-8.*seed;seed/=32.;
        vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;base=color.rgb*color.rgb;light=_light;band=_band.x*12.-8.;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec4 light;varying float band;flat varying float kind,seed;uniform sampler2D druseMap;${hallGLSL}${groundGLSL}
      // Three upright and lying charts, weighted by facing. Returns tone, writes the slope in world space.
      float grain(sampler2D map,vec3 p,vec3 w,float s,vec3 dx,vec3 dy,out vec3 slope){
        float tone=0.;slope=vec3(0.);
        if(w.y>.02){vec3 t=textureGrad(map,p.xz*s,dx.xz*s,dy.xz*s).rgb;tone+=w.y*t.r;slope+=w.y*vec3(t.g-.5,0.,t.b-.5);}
        if(w.x>.02){vec3 t=textureGrad(map,p.zy*s,dx.zy*s,dy.zy*s).rgb;tone+=w.x*t.r;slope+=w.x*vec3(0.,t.b-.5,t.g-.5);}
        if(w.z>.02){vec3 t=textureGrad(map,p.xy*s+.37,dx.xy*s,dy.xy*s).rgb;tone+=w.z*t.r;slope+=w.z*vec3(t.g-.5,t.b-.5,0.);}
        return tone;
      }
      float strand(float x,float w){float i=floor(x),f=fract(x);return mix(.5,mix(hash(vec2(i,1.7)),hash(vec2(i+1.,1.7)),smoothstep(.15,.85,f)),1.-smoothstep(.25,.9,w));}
      float line(float x,float w){return (.5+.5*cos(x*TURN))*(1.-smoothstep(.18,.62,w));}
      void main(){
        vec3 n=normalize(vNormal),to=cameraPosition-vWorld;float range=length(to);vec3 v=to/range,dx=dFdx(vWorld),dy=dFdy(vWorld);
        vec3 w=pow(abs(n),vec3(5.));w=max(vec3(0.),w/(w.x+w.y+w.z)-.02);w/=w.x+w.y+w.z;
        float wetness=0.;vec4 l=light;vec3 pigment=base,glow=vec3(0.);float gloss=.05,tight=24.,sheen=.04;
        // Broken faces: normals are stored smooth, the flat of each triangle comes back here.
        if(kind<.5||kind>5.5){vec3 g=normalize(cross(dx,dy));n=normalize(mix(n,g*(dot(g,n)<0.?-1.:1.),.42));}
        if(kind<1.5){
          bool low=vWorld.y<2.6;vec4 g=low?bakedGround(vWorld.xz,l):l;
          if(n.y>.45&&vWorld.y<1.4){float k=smoothstep(.45,.8,n.y)*(1.-smoothstep(.6,1.4,vWorld.y));l=mix(l,vec4(g.x,min(g.y,l.y+.15),g.z,g.w),k);}
          // Corners buried in a neighbour are baked black; the open face between them is not.
          l.y=max(l.y,.42);if(low&&n.y<.75)l.w=max(l.w,g.w*(.45+.25*n.y)*smoothstep(2.6,1.2,vWorld.y));
          vec3 s1,s2;float a=grain(stoneMap,vWorld+seed*5.,w,.46,dx,dy,s1),b=grain(stoneMap,vWorld.zyx,w.zyx,.085,dx.zyx,dy.zyx,s2);s2=s2.zyx;
          vec3 bump=s1*1.8*(1.-smoothstep(9.,38.,range))+s2*.9;
          float d=band+(b-.5)*.10+(a-.5)*.035;
          pigment*=(.40+1.20*a)*(.58+.84*b);
          // Mineral stain runs through the host rock.
          pigment=mix(pigment,vec3(.135,.092,.066)*(.6+.8*a),smoothstep(.56,.74,b)*.42);
          float rind=smoothstep(.03+fwidth(d),-.03,d);
          if(rind>.001){
            float q=-d*2.1+(kind>.5?seed*3.:0.),px=fwidth(q);
            float broad=strand(q*2.1+b,px*2.1),mid=strand(q*6.3+9.,px*6.3),fine=strand(q*19.+4.,px*19.);
            vec3 agate=mix(vec3(.105,.088,.120),vec3(.300,.255,.240),smoothstep(.2,.8,broad));
            agate=mix(agate,vec3(.52,.475,.440),smoothstep(.62,.92,mid)*.75);agate=mix(agate,vec3(.135,.112,.165),smoothstep(.40,.12,mid)*.55);agate*=.70+.60*fine;
            // The innermost band is clear quartz over violet.
            float inner=smoothstep(-.92,-1.30,d);agate=mix(agate,vec3(.42,.375,.44),inner*(.35+.5*fine));
            if(vWorld.x>6.&&kind<.5)agate=agate*vec3(1.18,1.05,.86)+vec3(.09,.045,.012)*mid;
            agate*=.78+.44*a;
            if(kind>.5)agate=mix(vec3(dot(agate,vec3(.33))),agate,.75)*.80*(.8+.4*b);
            pigment=mix(pigment,agate,rind);bump*=1.-.85*rind;gloss=mix(gloss,.24,rind);tight=mix(tight,42.,rind);
          }
          float open=kind>.5?0.:smoothstep(-1.24,-1.42,d);
          if(open>.001){
            float near=1.-smoothstep(5.,20.,range);vec3 e1,e2;
            float t1=grain(druseMap,vWorld,w,.62,dx,dy,e1),t2=grain(druseMap,vWorld.zxy+3.,w.zxy,.21,dx.zxy,dy.zxy,e2);e2=e2.yzx;
            float t=mix(t2,t1*.62+t2*.38,.35+.65*near);
            bool bright=vWorld.x>6.&&vWorld.z<9.;
            vec3 deep=bright?mix(vec3(.190,.108,.054),vec3(.105,.045,.160),smoothstep(.40,.70,b)*.45):mix(vec3(.092,.046,.150),vec3(.062,.038,.098),b);
            // Points stand up from dark gaps; facets that face the crack flash softly.
            vec3 body=deep*smoothstep(.16,.62,t)*2.1+deep*.16+vec3(.34,.28,.36)*pow(smoothstep(.52,.95,t),2.)*.55;
            pigment=mix(pigment,body,open);bump=mix(bump,(e1*near+e2)*3.1,open);gloss=mix(gloss,.85,open);tight=mix(tight,34.,open);
          }
          n=normalize(n+bump);
          // Tide marks: pale crusts above the water, black and wet below them.
          float tide=vWorld.y-WATER+(b-.5)*.16;
          float crust=smoothstep(.05,.09,tide)*smoothstep(.22,.13,tide)+.55*smoothstep(.27,.30,tide)*smoothstep(.37,.33,tide);
          pigment=mix(pigment,vec3(.33,.30,.27)*(.55+.8*a),crust*.55*(1.-open));
          float wet=smoothstep(.10,.0,tide);
          // Hollows in the flags hold films of seepage.
          float film=vNormal.y>.8&&vWorld.y<.6&&range<60.?smoothstep(.512,.555,texture2D(stoneMap,vWorld.xz*vec2(.050,.034)+.31,3.8).r+.012*(.5-a))*smoothstep(3.7,2.6,abs(vWorld.x)):0.;
          wet=max(wet,film);
          wetness=wet;
          if(wet>.002){
            pigment*=1.-.38*wet;gloss=mix(gloss,1.,wet);tight=mix(tight,160.,wet);
            vec3 m=normalize(mix(n,normalize(vNormal),.97*film));n=normalize(mix(n,m,wet));sheen=mix(sheen,.42,wet);
          }
          // Feet have worn and polished the middle of the lane.
          float worn=smoothstep(1.9,.3,abs(vWorld.x+.35*sin(vWorld.z*.19)))*step(.8,vNormal.y)*step(vWorld.y,.4)*(1.-wet);
          pigment=mix(pigment,pigment*1.22+.006,worn);sheen=max(sheen,.30*worn);
        }else if(kind>5.5){ // Calcite lets the light in a little way.
          vec3 s1;float a=grain(stoneMap,vWorld,w,.37,dx,dy,s1);n=normalize(n+s1*.9);
          float layer=line(dot(vWorld,vec3(.6,2.7,.4))+a*1.2,fwidth(vWorld.y)*3.);pigment*=.62+.4*a+.28*layer;
          l.x*=.45;glow=base*vec3(1.,.80,.60)*(l.x*.6+l.w*l.w*.30);gloss=.30;tight=40.;
        }else if(kind>3.5&&kind<4.5){
          glow=base*light.z*(2.4+1.6*pow(max(0.,dot(n,v)),2.));l.z=0.;pigment=vec3(.02);
        }else{
          vec3 s1;float a=grain(stoneMap,kind<2.5?vWorld*vec3(1.,.34,1.):vWorld,w,kind<2.5?1.15:.8,dx,dy,s1);
          pigment*=kind<2.5?.44+1.05*a:.62+.7*a;n=normalize(n+s1*(kind<2.5?.55:.25));
          if(kind>2.5&&kind<3.5){gloss=.7;tight=46.;sheen=.30;pigment=mix(pigment,vec3(.105,.050,.026),smoothstep(.55,.72,a)*.6);}
        }
        vec3 c=pigment*daylight(n,l,vWorld)+glow;
        vec3 h=normalize(v+SUN),k=normalize(v+CRACK);float facing=max(0.,dot(n,v));
        c+=vec3(1.,.82,.58)*l.x*pow(max(0.,dot(n,h)),tight)*gloss*2.6*step(0.,dot(n,SUN));
        c+=vec3(1.,.87,.72)*l.w*l.w*pow(max(0.,dot(n,k)),tight*.6)*gloss*1.05;
        float fresnel=sheen*(.10+.90*pow(1.-facing,4.));
        if(fresnel>.004)c+=hallAt(reflect(-v,n),sheen>.35?1.2:3.4)*fresnel*(.25+.75*l.y)*(1.9+1.3*wetness);
        gl_FragColor=vec4(air(c*calm(vWorld),vWorld),1.);${finish}}`});
}
