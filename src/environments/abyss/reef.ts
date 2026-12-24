import * as T from 'three';
import {finish,type EnvironmentPart,type Motion} from '../kit';
import {inView,type SetFile} from './blocks';
import {causticGLSL,seaUniforms,waterGLSL,type Grain} from './light';

/** Rock, corals, kelp and the wreck. The haze of the water is worked out per vertex, the light per pixel. */
export function reef(clock:Motion,grain:Grain,set:SetFile):EnvironmentPart{
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:seaUniforms(clock,grain),
    vertexShader:`attribute vec4 color;attribute vec2 uv1;
      varying vec3 vWorld,vNormal,base,keep,fill;varying vec2 chart;varying float sun,range;flat varying float kind;
      ${waterGLSL}
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;kind=uv.x;sun=uv.y/255.;base=color.rgb*color.rgb;chart=uv1*.01;vNormal=normal;
        float give=color.a*color.a; // One slow swell goes through everything that bends.
        if(give>.001){float t=time*.62-dot(p.xz,vec2(.13,.09));vec2 s=vec2(sin(t),sin(t*.83+1.1))+.32*vec2(sin(t*2.1+p.y*.8),cos(t*1.9+p.y*.7));p.xz+=s*vec2(.85,.55)*give*(.55+give*1.1);p.y-=give*give*.18*(1.+s.x);}
        vWorld=p;vec3 d=p-cameraPosition;range=length(d);d/=range;float l=max(0.,range-9.);
        keep=through(l);fill=water(d)*(.86+.40*shafts(d)*smoothstep(-.05,.45,dot(d,SUN)))*veil(l);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base,keep,fill;varying vec2 chart;varying float sun,range;flat varying float kind;
      ${waterGLSL}${causticGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),a=abs(n),pigment=base;
        float near=1.-smoothstep(16.,46.,range),thin=0.,gloss=.10;
        vec2 face=a.y>.55?vWorld.xz:(a.x>a.z?vWorld.zy:vWorld.xy);
        if(kind<16.5){ // Rock and sand.
          vec3 r=texture2D(surface,face*.23).rgb;float d=texture2D(surface,face*1.07+.3).r;
          // Patches of growth cover the rock wherever it is rough; sand lies in the hollows.
          vec3 m=texture2D(surface,face*.041+.17,1.5).rgb;float relief=r.r*.6+d*.4,grown=smoothstep(.47,.60,m.r*.55+r.r*.45);
          vec3 crust=mix(vec3(.205,.150,.060),mix(vec3(.105,.115,.042),vec3(.300,.255,.165),smoothstep(.45,.62,d)),smoothstep(.60,.72,m.g));
          // Low heads packed side by side: the polyp cells of the picture, seen a hand wide.
          float head=1.-texture2D(surface,face*.105+.4*m.r).g,lump=smoothstep(.10,.52,head)*grown*(1.-smoothstep(26.,60.,range));
          pigment=mix(pigment,crust*(.80+.75*fract(m.g*23.)),grown*.80)*(.22+1.50*relief)*mix(1.,mix(.30,1.55,smoothstep(.10,.52,head)),grown*(1.-smoothstep(26.,60.,range)));
          n=normalize(n+(vec3(r.r,d,r.g)-vec3(.5,.5,.66))*(1.9+lump)*near);
        }else if(kind<17.5){ // Hard coral covered with polyps.
          vec3 r=texture2D(surface,(a.y>.55?vWorld.xz:face)*1.9).rgb;pigment*=.50+.78*r.g;n=normalize(n+vec3(r.r-.5,0.,r.g-.66)*.8*near);thin=.18;
        }else if(kind<18.5){pigment*=.86+.28*texture2D(surface,face*1.3).r;thin=.55;gloss=.22;}
        else if(kind<19.5){ // Ship's timber: grain along the plank, growth in the seams.
          float g=texture2D(surface,chart*vec2(.10,1.3)).r,m=texture2D(surface,vWorld.xz*.21+vWorld.y*.13).r;pigment*=.42+1.05*g;pigment=mix(pigment,vec3(.105,.115,.040),smoothstep(.52,.72,m)*.55);
        }else if(kind<20.5){float r=texture2D(surface,face*.9).r;pigment*=.5+r;pigment=mix(pigment,vec3(.25,.13,.055),smoothstep(.55,.75,r)*.6);gloss=.2;}
        else if(kind<21.5){float r=texture2D(surface,chart*1.7).g;pigment*=.45+.85*r;thin=.25;}
        else if(kind<22.5){ // Winding furrows.
          float w=sin((texture2D(surface,chart*.24).r-.5)*52.+chart.x*9.);float ridge=mix(.5,smoothstep(-.5,.5,w),near);pigment*=.36+.92*ridge;}
        else{thin=.75;gloss=.25;pigment*=.85+.3*texture2D(surface,face*.7).r;}
        if(!gl_FrontFacing&&kind>17.5)n=-n;
        float waves=sun>.004?caustic(vWorld,0.):0.,up=.5+.5*n.y,nl=dot(n,SUN);
        vec3 light=mix(vec3(.022,.050,.066),vec3(.140,.350,.415),up)*(.75+.25*sun)+vec3(.95,1.22,1.05)*sun*waves*mix(max(0.,nl),.45+.55*abs(nl),thin);
        vec3 c=pigment*light;
        c+=vec3(.5,.75,.7)*sun*waves*pow(max(0.,dot(n,normalize(v+SUN))),18.)*gloss;
        c+=vec3(.010,.030,.036)*pow(1.-max(0.,dot(n,v)),3.)*up;
        gl_FragColor=vec4(c*keep+fill,1.);${finish}
      }`});
  const object=new T.Group();object.name='reef';
  for(const name of ['reefAhead','reefLeft','reefSide','reefRear','reefBehind','shelf','shelfSide','deep','wreck'])object.add(set.block(name,material));
  return {object,update:inView(object)};
}
