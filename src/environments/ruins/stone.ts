import * as T from 'three';
import {finish,type imageAsset,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {desertLightGLSL,timeUniforms} from './light';

/** Every carved thing shares this program. Pigment, shadows, sky and firelight come baked with
 * the vertices (art/env/ruins/build.mjs); beds, pits and carving come from two tiling pictures. */
export function sandstone(stone:ReturnType<typeof imageAsset>,relief:ReturnType<typeof imageAsset>,clock:Motion){
  return new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...timeUniforms(clock),stone:{value:stone.texture},relief:{value:relief.texture}},
    vertexShader:`attribute vec4 color,_light;uniform float time;
      varying vec3 vWorld,vNormal,base,lit;varying float open;varying vec2 chart;flat varying float kind;
      void main(){
        kind=floor(_light.w*15.9375+.5);chart=uv/512.-32.;
        vec4 w=modelMatrix*vec4(position,1.);
        if(kind==3.){ // Tent cloth breathes; its seams on the ridge and the ground stay put.
          float loose=chart.y*(1.-chart.y)*4.;
          w.xyz+=normal*loose*(.028*sin(time*1.15+chart.x*2.3+w.z)+.014*sin(time*2.7+chart.x*5.1));
        }else if(kind==7.){w.x+=.012*sin(time*1.4+w.z*3.+w.x*2.)*smoothstep(.15,.9,fract(w.y*.5)*2.);}
        vWorld=w.xyz;vNormal=normal;base=color.rgb*color.rgb;open=color.a;lit=vec3(_light.xy,_light.z*_light.z);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base,lit;varying float open;varying vec2 chart;flat varying float kind;
      uniform sampler2D stone,relief;${desertLightGLSL}${windowFilterGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),p=vWorld,pigment=base,fire=FIRE*lit.z*flame(floor(p.z*.1));
        vec2 wide=fwidth(chart),dx=dFdx(chart),dy=dFdy(chart);
        bool rock=kind<2.5||kind>8.5;
        // Beds run level through every block. Two upright projections, blended by the face.
        vec2 seed=rock&&kind!=1.&&kind!=2.?vec2(chart.x*7.3,chart.x*3.1):vec2(0.);
        vec2 w=n.xz*n.xz;w*=w;w/=max(.0001,w.x+w.y);
        vec4 sx=texture2D(stone,vec2(p.z,p.y)*.4545+seed),sz=texture2D(stone,vec2(p.x,p.y)*.4545+seed);
        vec4 broad=texture2D(stone,vec2(p.y*.040,(p.x+p.z)*.115)+seed*.21); // Turned a quarter: rain and dust streaks.
        vec4 s=sx*w.x+sz*w.y;
        if(rock){
          float top=smoothstep(.45,.85,n.y);
          vec3 grad=vec3((sz.g-.5)*w.y,s.b-.5,(sx.g-.5)*w.x)*2.;
          float rough=1.-.72*top;
          pigment*=(.70+.60*s.r)*(.70+.60*mix(broad.r,.5,n.y*n.y));
          pigment*=mix(vec3(1.10,1.08,1.02),vec3(1.06,.74,.52),smoothstep(.36,.92,s.a*.30+broad.a*.70));
          if(kind==1.){ // Coursed facing: staggered joints, every stone its own tone.
            float row=chart.y/1.16,line=floor(row),col=chart.x/2.35+.5*mod(line,2.)+.22*hash(vec2(line,4.));
            float tone=hash(vec2(floor(col),line+31.));
            float joint=max(boxLine(row,wide.y/1.16,.0,.020),boxLine(col,wide.x/2.35,.0,.010));
            pigment*=(.80+.40*tone)*(1.-.62*joint);
          }else if(kind==2.){
            vec2 q=vec2(chart.x*.25,chart.y);
            vec3 r=textureGrad(relief,q,dx*vec2(.25,1.),dy*vec2(.25,1.)).rgb;
            vec3 along=normalize(vec3(n.z,0.,-n.x)+vec3(.0001,0.,0.));
            grad=grad*.45+(along*(r.g-.5)+vec3(0.,r.b-.5,0.))*2.6;
            pigment*=.40+1.0*r.r;
          }
          // Sand lies on every ledge.
          float dust=top*smoothstep(.25,.75,open+.35*(s.r-.5));
          pigment=mix(pigment,vec3(.455,.290,.170)*(.80+.40*s.r),dust*.82);
          grad*=rough;n=normalize(n-(grad-n*dot(grad,n))*.62);
        }else if(kind==3.){
          pigment*=(.80+.40*texture2D(stone,chart*vec2(.31,.22)).r)*(1.-.30*boxLine(chart.x/.95,wide.x/.95,.5,.012));
        }else if(kind==4.){pigment*=.55+.90*texture2D(stone,vec2(p.y*.35+p.x*1.7,p.y*.9+p.z*1.9)).r;
        }else if(kind==5.){pigment*=.72+.56*s.r;
        }else if(kind==6.){
          gl_FragColor=vec4(base*(1.15*chart.x)*flame(floor(p.x))*(1.+.35*landscapeAmount),1.);${finish}
          return;
        }
        // The gate's throat stays dark through the haze, but for the lamps at its foot.
        float deep=smoothstep(-95.,-98.5,p.z)*step(abs(p.x),4.15)*step(p.y,15.6);
        vec3 c;fire*=1.+2.2*deep*(1.-.5*landscapeAmount);
        if(kind==3.){ // Light passes through the weave.
          float through=max(max(0.,dot(n,SUN)),.55*max(0.,-dot(n,SUN)))*lit.x;
          vec3 m=n;c=desertLight(pigment,m,v,vec2(0.,max(lit.y,.3*max(0.,-dot(n,MOON)))),open,fire);
          c+=pigment*vec3(2.5,1.25,.52)*through*(1.-landscapeAmount);
        }else if(kind==7.){
          c=desertLight(pigment,normalize(vec3(-.35,.75,.2)),v,vec2(.0),max(open,.45),fire)+pigment*mix(vec3(1.3,.64,.26)*lit.x,vec3(.36,.47,.66)*lit.y,landscapeAmount);
        }else c=desertLight(pigment,n,v,lit.xy,open*(1.-.55*deep),fire);
        c+=deep*vec3(.150,.056,.015)*exp(-max(0.,p.y-.6)*.42)*flame(.3);
        if(kind==8.){float shine=pow(max(0.,dot(n,normalize(v+mix(SUN,MOON,landscapeAmount)))),18.);c+=vec3(.62,.36,.17)*shine*.5*lit.x;}
        gl_FragColor=vec4(mix(air(c,vWorld),c,deep*.8),1.);
        ${finish}
      }`});
}
