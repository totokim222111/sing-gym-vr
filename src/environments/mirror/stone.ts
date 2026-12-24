import * as T from 'three';
import {finish,type imageAsset,type Motion} from '../kit';
import {lakeGLSL,lakeLightGLSL,timeUniforms} from './light';
import {imageDepthGLSL,lakeUniforms,type LakeTextures} from './water';

/** Circle each bird walks on: centre x, z and turning side. In step with the birds of art/env/mirror/scene.mjs. */
const walk=([x,z,yaw,side]:readonly number[])=>{const a=T.MathUtils.degToRad(yaw),r=5*side;return `vec3(${(x+Math.cos(a)*r).toFixed(3)},${(z-Math.sin(a)*r).toFixed(3)},${side.toFixed(1)})`;};
const BIRDS=[[25.5,-3.5,-62,1],[28.5,.8,-140,-1],[23.6,3.6,20,1]] as const;

/** Gates, boats, shore and birds share this program. Pigment, shadows, sky and lamp light come baked
 * with the vertices (art/env/mirror/build.mjs); beds, pits and carving come from two tiling pictures. */
export function limestone(stone:ReturnType<typeof imageAsset>,relief:ReturnType<typeof imageAsset>,clock:Motion){
  return new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...timeUniforms(clock),stone:{value:stone.texture},relief:{value:relief.texture}},
    vertexShader:`attribute vec4 color,_light;uniform float time;
      varying vec3 vWorld,vNormal,base,lit;varying float open;varying vec2 chart;flat varying float kind;
      void main(){
        kind=floor(_light.w*15.9375+.5);chart=uv/512.-32.;
        vec4 w=modelMatrix*vec4(position,1.);vec3 n=normal;
        if(kind==9.){ // A bird stands for a long while, then takes a few steps on a wide circle.
          float id=floor(chart.y+.5),part=floor(chart.x+.5);
          vec3 c=id<1.5?${walk(BIRDS[0])}:id<2.5?${walk(BIRDS[1])}:${walk(BIRDS[2])};
          float cycle=time/(19.+id*4.)+id*.37,go=smoothstep(.0,.26,fract(cycle)),moving=smoothstep(.0,.04,fract(cycle))*(1.-smoothstep(.20,.26,fract(cycle)));
          float turn=-c.z*(floor(cycle)+go)*.30,s=sin(turn),k=cos(turn);
          vec2 q=w.xz-c.xy;
          if(part==1.||part==2.){float swing=sin(time*3.6+part*3.14159)*moving*max(0.,.70-w.y);vec2 ahead=c.z*vec2(q.y,-q.x)/max(.1,length(q));q+=ahead*swing*.34;w.y+=max(0.,cos(time*3.6+part*3.14159))*moving*.05*max(0.,.7-w.y);}
          if(part==3.){float dip=sin(time*(.45+.11*id)+id)*.5+.5;w.y-=.07*dip*smoothstep(.95,1.6,w.y);}
          w.xz=c.xy+vec2(k*q.x-s*q.y,s*q.x+k*q.y);n.xz=vec2(k*n.x-s*n.z,s*n.x+k*n.z);
        }else if(kind==11.)w.x+=chart.x*(.035*sin(time*1.2+w.x*.7+w.z)+.012*sin(time*2.9+w.x*3.));
        vWorld=w.xyz;vNormal=n;base=color.rgb*color.rgb;open=color.a;lit=vec3(_light.xy,_light.z*_light.z);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base,lit;varying float open;varying vec2 chart;flat varying float kind;
      uniform sampler2D stone,relief;${lakeLightGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),p=vWorld,pigment=base;float fire=lit.z*flame(floor(p.z*.1)),gloss=0.;
        vec2 dx=dFdx(chart),dy=dFdy(chart);
        if(kind==6.){ // Lamp glass: a small flame behind it, never brighter than a target.
          float core=exp(-dot(chart*vec2(1.5,1.1)+vec2(0.,.25),chart*vec2(1.5,1.1)+vec2(0.,.25)));
          vec3 g=mix(vec3(.62,.27,.080),vec3(1.05,.70,.34),core)*flame(floor(p.x))*mix(.86,1.,landscapeAmount);
          gl_FragColor=vec4(air(g,p),1.);${finish}
          return;
        }
        bool rock=kind==0.||kind==2.||kind==8.;
        // Beds run level through every block. Two upright projections, blended by the face; tops read the plan.
        vec2 seed=kind==0.||kind==8.?vec2(chart.x*7.3,chart.x*3.1):vec2(0.);
        vec2 w=n.xz*n.xz;w*=w;w/=max(.0001,w.x+w.y);
        float top=smoothstep(.55,.85,abs(n.y));
        vec4 side=texture2D(stone,(w.x>.5?p.zy:p.xy)*.4545+seed),plan=top>.01?texture2D(stone,p.xz*.4545+seed):side;
        vec4 broad=texture2D(stone,vec2(p.y*.050,(p.x+p.z)*.105)+seed*.21); // Turned a quarter: rain streaks.
        vec4 s=mix(side,plan,top);
        vec3 grad=mix(w.x>.5?vec3(0.,s.b-.5,s.g-.5):vec3(s.g-.5,s.b-.5,0.),vec3(s.g-.5,0.,s.b-.5),top)*2.;
        float foot=p.y-WATER;
        if(rock){
          pigment*=(.66+.68*s.r)*(.74+.52*mix(broad.r,.5,top));
          pigment*=mix(vec3(1.08,1.07,1.05),vec3(1.02,.80,.62),smoothstep(.42,.95,s.a*.35+broad.a*.65));
          if(kind==2.){ // Carved band: worn relief, dirt in its depths.
            vec3 r=textureGrad(relief,chart*vec2(.25,1.),dx*vec2(.25,1.),dy*vec2(.25,1.)).rgb;
            vec3 along=normalize(vec3(n.z,0.,-n.x)+vec3(.0001,0.,0.));
            grad=grad*.35+(along*(r.g-.5)+vec3(0.,r.b-.5,0.))*2.4;pigment*=.46+.86*r.r;
          }
          if(kind==8.)grad*=1.7;
          // Dust and salt settle on ledges; the lake leaves a wet dark band and a white crust above it.
          pigment=mix(pigment,vec3(.66,.62,.56)*(.72+.5*s.r),.42*smoothstep(.5,.9,n.y)*smoothstep(.35,.8,open));
          float wave=foot+.16*(broad.a-.5)+.10*(s.a-.5)+.05*(s.r-.5);
          float wet=(1.-smoothstep(.16,.52,wave)),crust=smoothstep(.62,.80,s.r*.55+s.a*.35+.34*(1.-smoothstep(.02,.34,abs(wave-.22))))*(1.-smoothstep(.34,.62,foot));
          pigment*=mix(vec3(1.),vec3(.50,.51,.53),wet);gloss=wet*.6;
          pigment=mix(pigment,vec3(.80,.78,.75)*(.75+.45*s.r),crust);
          n=normalize(n-(grad-n*dot(grad,n))*.55*(1.-.4*top));
        }else if(kind==1.){pigment*=.80+.36*s.r;n=normalize(n-(grad-n*dot(grad,n))*.38);gloss=.12;
        }else if(kind==3.){pigment*=.62+.80*texture2D(stone,vec2((p.x+p.z)*.31+p.y*.9,p.y*.31+(p.x-p.z)*1.1)).r;
        }else if(kind==4.){pigment*=.55+.9*s.r;gloss=.5;
        }else if(kind==10.){
          float dune=smoothstep(.05,.55,foot+.25*(broad.a-.5));
          pigment*=(.72+.56*s.r)*(.78+.44*broad.r);pigment=mix(pigment*vec3(.72,.73,.76),pigment,dune);gloss=.5*(1.-dune);
          n=normalize(n-(grad-n*dot(grad,n))*.45);
        }
        vec3 c;
        if(kind==11.)c=lakeLight(pigment,normalize(vec3(-.35,.75,.2)),v,vec2(0.),max(open,.5),fire)+pigment*mix(vec3(1.5,.82,.36)*lit.x,vec3(.10,.14,.21)*lit.y,landscapeAmount);
        else c=lakeLight(pigment,n,v,lit.xy,open,fire);
        if(kind==9.)c+=pigment*mix(vec3(.10,.10,.12),vec3(.02,.03,.05),landscapeAmount);
        if(gloss>0.)c+=gloss*open*pow(1.-max(0.,dot(n,v)),3.)*hazeAt(reflect(-v,n))*.8;
        // The last gate is lit from the break in the clouds.
        float far=smoothstep(150.,185.,-p.z)*smoothstep(60.,84.,p.y);
        c+=far*open*(.35+.65*open)*(.55+.45*s.r)*mix(vec3(.38,.265,.145),vec3(.215,.150,.085),landscapeAmount);
        gl_FragColor=vec4(air(c,p),1.);${finish}
      }`});
}

/** The set as the water shows it: plain pigment and light, then the whole lake over it. */
export function waterImage(textures:LakeTextures,clock:Motion){
  return new T.ShaderMaterial({side:T.BackSide,defines:{AUTHORED_NIGHT:1,OWN_LANE:1},uniforms:lakeUniforms(textures,clock),
    vertexShader:`attribute vec4 color,_light;varying vec3 vWorld,vNormal,base,lit;varying float open;flat varying float kind;varying vec3 below;
      uniform float time;const float WATER=${(-.30).toFixed(2)};${imageDepthGLSL}
      void main(){
        kind=floor(_light.w*15.9375+.5);vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;
        base=color.rgb*color.rgb;open=color.a;lit=vec3(_light.xy,_light.z*_light.z);
        float rise=max(0.,w.y-WATER);
        below=vec3(w.x+.012*min(rise,3.)*sin(w.z*.5+rise*2.6+time*.6),WATER-rise*1.015,w.z);
        gl_Position=onWater(below,0.);
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base,lit;varying float open;flat varying float kind;varying vec3 below;
      ${lakeLightGLSL}${lakeGLSL}
      void main(){
        vec3 ray=normalize(below-cameraPosition),p=vWorld,n=normalize(vNormal),c;
        if(kind==6.)c=vec3(.95,.52,.20)*flame(floor(p.x));
        else{
          vec4 s=texture2D(stone,(abs(n.x)>.7?p.zy:p.xy)*vec2(.30,.22));
          float wet=1.-smoothstep(.10,.50,p.y-WATER);
          c=lakeLight(base*(.62+.76*s.r)*(1.-.45*wet),n,-ray,lit.xy,open,lit.z);
          float far=smoothstep(150.,185.,-p.z)*smoothstep(60.,84.,p.y);
          c+=far*mix(vec3(.26,.18,.10),vec3(.120,.095,.065),landscapeAmount);
          c=air(c,p);
        }
        c*=mix(vec3(.84,.79,.75),vec3(.82,.83,.88),landscapeAmount);
        float t=(cameraPosition.y-WATER)/max(.0002,-ray.y);
        gl_FragColor=vec4(lake(cameraPosition.xz+ray.xz*t,ray,vec4(c,1.)),1.);${finish}
      }`});
}
