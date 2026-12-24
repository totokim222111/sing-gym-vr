import * as T from 'three';
import {finish,type Motion} from '../kit';
import {hallGLSL,lightUniforms,type Show,type Surfaces} from './light';

/** Quartz you can look into, drawn opaque. The view bends at the face, passes three planes of healed
 * fractures at their own depths, loses colour along the way and leaves towards the hall behind. */
export function quartzMaterial(maps:Surfaces,clock:Motion,show:Show){
  return new T.ShaderMaterial({uniforms:lightUniforms(maps,clock,show),
    vertexShader:`attribute vec4 _light,_edge,_axis,color;varying vec3 vWorld,vNormal,vAxis,base;varying vec4 light,edge;varying float rise;flat varying float size,seed;
      void main(){
        mat3 turn=mat3(modelMatrix);
        #ifdef USE_INSTANCING
          vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);turn=mat3(instanceMatrix)*mat3(modelMatrix);float grown=length(instanceMatrix[1].xyz);
        #else
          vec4 w=modelMatrix*vec4(position,1.);float grown=1.;turn=mat3(1.);
        #endif
        vWorld=w.xyz;vNormal=turn*normal;vAxis=turn*_axis.xyz;rise=_axis.w;base=color.rgb*color.rgb;light=_light;edge=_edge*8.*grown;
        size=max(.02,color.a*color.a*6.*grown);seed=fract(dot(_axis.xyz,vec3(17.3,31.7,11.9))+size*3.7);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,vAxis,base;varying vec4 light,edge;varying float rise;flat varying float size,seed;${hallGLSL}
      void main(){
        vec3 n=normalize(vNormal),axis=normalize(vAxis),to=cameraPosition-vWorld;float range=length(to);vec3 v=to/range;
        vec3 b=normalize(cross(axis,n)+vec3(1e-4,0.,0.)),a=cross(n,b);
        vec2 q=vec2(dot(vWorld,b),dot(vWorld,a));float side=1.-smoothstep(.12,.35,abs(dot(n,axis)));
        float k=1./(.35+size*1.5),e=min(min(edge.x,edge.y),min(edge.z,edge.w)),px=max(fwidth(e),1e-4);
        // Growth lines run across the prism faces; the point is smoother. Lines finer than a pixel fade out.
        float g=q.y*k*9.+.35*sin(q.x*k*3.+seed*20.)+seed*50.,gi=floor(g),gf=fract(g),gw=1.-smoothstep(.12,.45,fwidth(g));
        float stria=mix(hash(vec2(gi,3.)),hash(vec2(gi+1.,3.)),smoothstep(.0,.9,gf))-.5;
        vec3 s=texture2D(stoneMap,q*k*.55+seed*7.).rgb;
        vec3 m=normalize(n+a*(stria*.045*side*gw+(s.b-.5)*.05)+b*(s.g-.5)*.05);
        vec3 r=refract(-v,m,.655);
        // Follow the bent ray through a six-sided prism to the face it leaves by.
        float wide=max(edge.x+edge.y,.02),X=(edge.x-.5*wide)*(dFdx(edge.x)*dFdx(q.x)+dFdy(edge.x)*dFdy(q.x)<0.?-1.:1.),A=size*.88;
        vec2 D=vec2(dot(r,b),dot(r,n));float t1=9e3,t2=9e3,id=0.;vec3 far=-n;
        for(int i=1;i<6;i++){
          float ang=float(i)*1.0471976;vec2 N=vec2(sin(ang),cos(ang));float d=dot(D,N);
          if(d>.001){float t=(A-dot(vec2(X,A),N))/d;if(t<t1){t2=t1;t1=t;id=float(i);far=b*N.x+n*N.y;}else if(t<t2)t2=t;}
        }
        t1=clamp(t1,0.,size*4.);
        vec3 leave=refract(r,-far,1.527);float held=step(dot(leave,leave),.01);leave=mix(leave,reflect(r,far),held);
        float seam=1.-smoothstep(0.,.05*size+2.5*px,t2-t1);
        // Healed fractures and gas veils hang at two depths along that ray.
        vec2 step2=vec2(dot(r,b),dot(r,a));
        vec2 q1=(q+step2*t1*.28)*k,q2=(q+step2*t1*.72)*k;
        vec3 v1=texture2D(stoneMap,mat2(.80,.60,-.60,.80)*q1*.33+seed*3.1).rgb,v2=texture2D(stoneMap,mat2(.42,-.91,.91,.42)*q2*.21+seed*5.7,.8).rgb;
        float veil=smoothstep(.54,.78,v1.r)*.40+smoothstep(.50,.78,v2.r)*.50,flash=smoothstep(.66,.84,v1.g)*.6;
        // One ghost of an earlier point inside the tip.
        float ghost=smoothstep(.05,.0,abs(rise-.60-.22*seed-.10*abs(X)/A+.05*(v2.r-.5)))*(1.-smoothstep(4.,40.,range/size*.1));
        float root=1.-smoothstep(.0,.58,rise+.5*(v2.r-.5));
        float milk=clamp(root*.80+veil*.38+ghost*.10,0.,1.);
        // Colour deepens with the length of the way through.
        float depth=1.-exp(-t1*1.25/(.18+size));
        vec3 through=mix(vec3(1.),base*2.6/(.35+max(base.r,max(base.g,base.b))*1.6),depth);
        float day=light.w*light.w*1.6,ao=light.y*light.y,tone=.35+1.25*hash(vec2(id*3.1+1.,seed*40.));
        vec3 behind=hallAt(leave,1.6+2.*milk)*through*tone*(.30+.70*light.y)*mix(1.,.72,held)+airAt(leave)*through*.55;
        vec3 lit=daylight(m,light,vWorld);
        vec3 body=mix(base,vec3(dot(base,vec3(.4)))+vec3(.17,.155,.17),.26+.42*root);
        vec3 c=behind*(1.-.75*milk)*1.65+body*lit*mix(.10,.85,milk);
        // Sun inside the stone: it glows from the lit side through the thin parts.
        float toward=.5+.5*dot(-v,SUN),thin=1.-.70*smoothstep(0.,1.6*size,t1);
        c+=light.x*vec3(1.,.80,.56)*(through*.60+.08)*(.22+1.35*toward*toward)*(thin+.35*tone*(1.-milk)+.35*milk);
        c+=(vec3(1.,.90,.80)*(day*.50+light.x*.9)+localHue(vWorld)*light.z*light.z*1.8+vec3(.030,.026,.044)*ao)*through*(flash*.45+ghost*.22+seam*.30*(1.-milk));
        // Faces mirror the hall; the crack and the beam strike sparks on them.
        float facing=max(0.,dot(m,v)),fresnel=.05+.95*pow(1.-facing,5.);
        c=mix(c,hallAt(reflect(-v,m),1.+1.2*smoothstep(10.,50.,range))*(.35+.65*light.y)*1.3,fresnel);
        c+=vec3(1.,.87,.70)*(day*pow(max(0.,dot(m,normalize(v+CRACK))),90.)*1.0+light.x*pow(max(0.,dot(m,normalize(v+SUN))),120.)*5.);
        // Worn edges catch a hair of whatever light there is, more in some places than in others.
        float hair=.006+.009*min(size,1.8),line=(1.-smoothstep(hair*.4,hair+px,e))*min(1.,hair*1.5/px)*step(.03,rise);
        c+=line*(vec3(1.,.90,.80)*(day*.45+light.x*1.15)+vec3(.075,.066,.096)*ao+localHue(vWorld)*light.z*light.z)*smoothstep(.30,.75,s.r);
        // Standing in the lake they are crusted and dark at the foot.
        c*=.45+.55*smoothstep(WATER-.02,WATER+.30,vWorld.y);
        gl_FragColor=vec4(air(c*calm(vWorld),vWorld),1.);${finish}}`});
}
