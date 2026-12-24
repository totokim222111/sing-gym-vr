import * as T from 'three';
import {finish,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {lightUniforms,polarLightGLSL,SHIP,snowGLSL,type Show,type Surfaces} from './light';

const c=Math.cos(SHIP.yaw),s=Math.sin(SHIP.yaw),f=(n:number)=>n.toFixed(4);
/** Station, camp and ship. The surface kind sits in the pigment's alpha (KIND in art/env/aurora/kit.mjs). */
export function stationMaterial(maps:Surfaces,clock:Motion,show:Show){
  return new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,forceSinglePass:true,uniforms:{...lightUniforms(clock,show),snowMap:{value:maps.snow.texture},wall:{value:maps.glacier.texture},mirror:{value:maps.mirror.texture}},
    vertexShader:`attribute vec4 _bake;attribute vec2 _chart;varying vec3 vWorld,vNormal,base;varying vec4 baked;varying vec2 chart;flat varying float kind;
      uniform float time,pulse;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);vNormal=normal;kind=floor(color.a*15.+.5);base=color.rgb*color.rgb;baked=_bake;chart=_chart*65.534;
        if(kind==7.){ // Pennants lie along the wind and ripple towards the tip.
          float t=6.2831853*pulse/8.,seed=dot(floor(w.xz*.5),vec2(1.7,2.9));
          float r=sin(chart.x*5.5-t*3.+seed)*.6+sin(chart.x*2.3-t+seed*2.)*.4;
          w.xyz+=normal*r*.085*chart.x;w.y-=.05*chart.x*chart.x*(1.+.5*sin(t+seed));vNormal=normalize(normal+vec3(.35*r*chart.x,0.,.2*r));
        }
        if(kind==8.){ // The ship's scanner: one turn in sixteen beats.
          vec2 axis=vec2(${f(SHIP.x-.3*s)},${f(SHIP.z-.3*c)}),d=w.xz-axis;float a=6.2831853*pulse/16.,co=cos(a),si=sin(a);
          w.xz=axis+vec2(d.x*co+d.y*si,d.y*co-d.x*si);vNormal.xz=vec2(normal.x*co+normal.z*si,normal.z*co-normal.x*si);
        }
        vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec4 baked;varying vec2 chart;flat varying float kind;uniform sampler2D wall;${polarLightGLSL}${snowGLSL}${windowFilterGLSL}
      void main(){
        vec3 to=cameraPosition-vWorld;float range=length(to);vec3 v=to/range,n=normalize(vNormal);
        if(dot(n,v)<-.12)n=-n;
        float ao=baked.x,seen=baked.y,lamp=baked.z*baked.z*4.,own=baked.w;
        vec3 pigment=base,glow=vec3(0.),tint=curtainLight(vWorld.xz);float gloss=.30,c0;
        vec2 a=abs(n.xz);vec2 face=a.x>a.y?vWorld.zy:vWorld.xy;
        float wear=texture2D(wall,face*.31).r;
        if(kind==6.){gl_FragColor=vec4(air(snowShade(vWorld,n,v,vec3(seen,ao,baked.z),range),vWorld),1.);}
        else{
          if(kind==0.){ // Paint: chalked by wind, rime on the edges that face it.
            pigment*=.70+.50*wear;
            float rime=smoothstep(.62,.88,wear+.35*max(0.,dot(n,vec3(-.91,.0,-.41))))*smoothstep(.2,.7,ao);
            pigment=mix(pigment,vec3(.42,.52,.60),rime*.55);
          }else if(kind==1.){
            float grain=texture2D(wall,vec2(face.x*.11,face.y*1.7)).r;pigment*=.55+.75*grain;gloss=.06;
          }else if(kind==2.){pigment*=.75+.45*wear;gloss=.42;
          }else if(kind==3.){ // Windows: a lit ceiling, darker furniture below, and frost creeping in.
            float h=chart.y,x=chart.x;
            float room=.72+.38*smoothstep(.15,.9,h)-.40*boxLine(x*.9+floor(vWorld.y),fwidth(x)*.9+.05,.3,.16)*(1.-smoothstep(.30,.46,h));
            vec3 lampTone=mix(vec3(.95,.36,.09),vec3(1.,.60,.24),smoothstep(.1,.9,h));
            glow=lampTone*own*room*(.80+.20*max(0.,dot(n,v)))*(.985+.015*sin(time*1.3+vWorld.x));
            glow=mix(glow,glow*.45+vec3(.05,.07,.09)*own,smoothstep(.60,.86,wear)*.6);
            pigment=vec3(.014,.020,.030);gloss=.95;
          }else if(kind==4.){glow=base*own*(1.05+.35*max(0.,dot(n,v)));pigment=vec3(.02);
          }else if(kind==5.){ // Canvas, lit from inside where somebody is awake.
            float weave=.86+.28*wear;pigment*=weave*.9;gloss=.04;
            glow=vec3(1.,.50,.16)*own*.30*weave*(.35+.65*exp(-max(0.,vWorld.y-.7)*.9));
          }else if(kind==7.){pigment*=1.25;gloss=.05;}
          else if(kind==9.){gloss=.12;pigment*=.8+.5*wear;}
          else if(kind==10.){pigment=vec3(.36,.47,.56);gloss=.5;}
          float key=max(0.,(dot(n,KEY)+.15)/1.15);
          vec3 c=pigment*(fillLight(.62+.38*n.y)*2.0*(.12+.88*ao)+tint*key*seen*1.05+LAMP*lamp*.95);
          float facing=max(0.,dot(n,v)),fresnel=.03+.55*pow(1.-facing,4.);
          c+=mirrorAt(reflect(-v,n),3.4)*fresnel*gloss*(.2+.8*ao);
          c+=tint*pow(max(0.,dot(n,normalize(v+KEY))),mix(10.,70.,gloss))*gloss*seen*.42;
          gl_FragColor=vec4(air(c,vWorld)+glow*mix(1.,.72,smoothstep(30.,110.,range)),1.);
        }
        ${finish}}`});
}
