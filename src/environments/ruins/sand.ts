import * as T from 'three';
import {finish,type imageAsset,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {BASE,desertLightGLSL,MAP,STATIONS,timeUniforms} from './light';

const f=(n:number)=>n.toFixed(4);
/** Dunes and the processional road in one surface. light.webp holds traced sun and moon shadows,
 * open sky and how deep the sand lies, so slabs go under it exactly where the relief does. */
export function sandAndRoad(map:ReturnType<typeof imageAsset>,sand:ReturnType<typeof imageAsset>,stone:ReturnType<typeof imageAsset>,clock:Motion){
  return new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...timeUniforms(clock),map:{value:map.texture},sand:{value:sand.texture},stone:{value:stone.texture}},
    vertexShader:`attribute vec4 _light;varying vec3 vWorld,vNormal;varying vec4 baked;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;baked=_light;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec4 baked;uniform sampler2D map,sand,stone;${desertLightGLSL}${windowFilterGLSL}
      const vec2 WIND=vec2(.9205,-.3907),ACROSS=vec2(.3907,.9205);
      // Nearest pair of bowls; their pools never overlap.
      vec3 bowls(vec3 p,vec3 n){
        vec3 s=${STATIONS.slice(0,-1).reduceRight((rest,[z,x,size],i)=>`p.z>${f((z+STATIONS[i+1][0])/2)}?vec3(${f(x)},${f(z)},${f(size)}):${rest}`,`vec3(${STATIONS.at(-1)!.map((_,i,a)=>f([a[1],a[0],a[2]][i])).join(',')})`)};
        vec3 to=vec3(p.x<0.?-s.x:s.x,${f(BASE)}+1.42*s.z,s.y)-p;float q=dot(to,to)/(s.z*s.z);
        float foot=smoothstep(.10,.55,length(to.xz)/s.z);
        return FIRE*max(0.,dot(n,to)/sqrt(dot(to,to))+.12)*foot*2.2/(.6+q)*pow(max(0.,1.-q/34.),2.)*flame(s.y);
      }
      void main(){
        vec2 p=vWorld.xz,wide=fwidth(p);vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
        float range=length(cameraPosition-vWorld);
        vec2 m=(p-vec2(${f(MAP.x)},${f(MAP.z)}))/vec2(${f(MAP.width)},${f(MAP.depth)}),e=smoothstep(vec2(0.),vec2(.05,.035),m)*smoothstep(vec2(0.),vec2(.05,.035),1.-m);
        vec4 b=mix(baked.xzwy,texture2D(map,vec2(m.x,1.-m.y))*vec4(1.,1.,1.,1.25)-vec4(0.,0.,0.,.25),e.x*e.y);
        vec4 broad=texture2D(stone,p*.041+vec2(.31,.17));
        // Wind ripples, and a slower set a few metres long that keeps the tile from showing.
        vec2 q=vec2(dot(p,WIND),dot(p,ACROSS));
        vec3 r=texture2D(sand,q*.3125).rgb,big=texture2D(sand,mat2(.96,-.28,.28,.96)*q*.0573+.37).rgb;
        float deep=smoothstep(.50,.66,b.b),swell=smoothstep(.25,.75,big.b);
        vec2 g=(r.rg-.5)*(1.15*swell+.35)*deep+(big.rg-.5)*.55*deep;
        vec3 grad=vec3(WIND.x*g.x+ACROSS.x*g.y,0.,WIND.y*g.x+ACROSS.y*g.y);
        vec3 pigment=vec3(.500,.318,.186)*(.80+.24*r.b)*(.72+.52*broad.r)*mix(vec3(1.05),vec3(1.05,.86,.70),broad.a);
        float a=abs(p.x);
        if(a<4.9&&p.y<31.&&b.b<.70){
          // Road: long border stones hold wide courses, all worn, chipped and a little out of level.
          vec4 s=texture2D(stone,p.yx*.40+.11);
          float bend=p.y+.035*sin(p.x*1.3+p.y*.2),border=step(3.02,a)*step(a,3.50);
          float row=bend/1.46,line=floor(row),width=1.28+.62*hash(vec2(line,27.)),col=p.x/width+hash(vec2(line,19.));
          if(border>.5){row=p.y/2.7+.37*step(0.,p.x);line=floor(row)+80.;col=(a-3.02)/.48;}
          vec2 cell=vec2(floor(col)+(border>.5?step(0.,p.x)*7.:0.),line);
          float tone=hash(cell+3.),chip=.030*s.a*s.a+.020*(s.r-.3);
          vec2 fp=vec2(border>.5?wide.x/.48:wide.x/width,border>.5?wide.y/2.7:wide.y/1.46);
          vec2 size=border>.5?vec2(.48,2.7):vec2(width,1.46);
          vec2 jr=(.010+chip)/size;
          float jx=boxLine(col,fp.x,.0,jr.x),jy=boxLine(row,fp.y,.0,jr.y),joint=max(max(jx,jy),boxLine(a*.25,wide.x*.25,.755,.0045));
          vec2 inside=(fract(vec2(col,row))-.5)*2.;
          vec2 arris=sign(inside)*smoothstep(1.-.10/size,vec2(1.),abs(inside))*(1.-smoothstep(5.,18.,range));
          vec2 tilt=(vec2(hash(cell+11.),hash(cell+23.))-.5)*.085;
          // Some slabs broke once and stayed where they were.
          float turn=hash(cell+5.)*6.28,crack=dot(inside,vec2(cos(turn),sin(turn)))+.24*(s.r-.5)+.2*hash(cell);
          float split=step(.72,hash(cell+41.))*(1.-smoothstep(.0,.016+wide.y*1.4,abs(crack)))*(1.-smoothstep(9.,26.,range));
          vec3 slab=mix(vec3(.300,.206,.132),vec3(.405,.292,.196),tone)*(.42+1.10*s.r)*(.70+.56*broad.r);
          slab*=mix(vec3(1.06),vec3(1.04,.80,.60),s.a*.55);
          if(border>.5)slab*=vec3(.74,.70,.70);
          slab*=1.-.70*max(joint,split*.8);
          vec3 sg=vec3((s.b-.5)*.40+arris.x*.50+tilt.x,0.,(s.g-.5)*.40+arris.y*.50+tilt.y);
          // Sand settles in the joints first, then climbs over the worn crowns.
          float depth=(b.b-.5)*.625,level=-.020+.034*s.r-.040*joint-.02*split-.012*max(abs(arris.x),abs(arris.y));
          float over=smoothstep(-.006,.014,depth-level);
          pigment=mix(slab,pigment,over);grad=mix(sg,grad,over);
        }
        n=normalize(n-grad+n*dot(grad,n));
        vec3 fire=bowls(vWorld,n);
        // The sun rakes the ground, so its pools are opened a little for the eye.
        vec3 c=desertLight(pigment,n,v,b.ra*vec2(1.45,1.),b.g,fire);
        // Loose sand runs downwind in thin veils.
        float run=texture2D(sand,vec2(q.x*.027-time*.020,q.y*.101+.04*sin(q.x*.33+time*.1))).b;
        float veil=smoothstep(.50,.84,run)*smoothstep(7.,15.,range)*(1.-smoothstep(40.,85.,range))*(.30+.70*smoothstep(1.6,4.6,a));
        c=mix(c,mix(vec3(.62,.36,.21)*(.35+.9*b.r),vec3(.10,.135,.205)*(.4+.9*b.a),landscapeAmount),veil*.24);
        gl_FragColor=vec4(air(c,vWorld),1.);${finish}
      }`});
}
