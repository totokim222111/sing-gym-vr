import * as T from 'three';
import {finish,type Motion} from '../kit';
import {lightUniforms,polarLightGLSL,snowGLSL,type Show,type Surfaces} from './light';

/** Glacier ice you can look into. Vertices carry open sky, curtain visibility, lamplight, and how much
 * ice lies behind the surface; alpha says where the snow cushion begins. */
export function iceMaterial(maps:Surfaces,clock:Motion,show:Show){
  return new T.ShaderMaterial({vertexColors:true,uniforms:{...lightUniforms(clock,show),wall:{value:maps.glacier.texture},snowMap:{value:maps.snow.texture},mirror:{value:maps.mirror.texture}},
    vertexShader:`attribute vec4 _bake;varying vec3 vWorld,vNormal;varying vec4 baked;varying float white;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;baked=_bake;white=color.a;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec4 baked;varying float white;uniform sampler2D wall;${polarLightGLSL}${snowGLSL}
      void main(){
        vec3 to=cameraPosition-vWorld;float range=length(to);vec3 v=to/range,n=normalize(vNormal);
        float ao=baked.x,seen=baked.y,lamp=baked.z*baked.z*4.,thick=baked.w;
        // Two upright charts, blended by facing; the far front reads the picture larger.
        float size=mix(.19,.062,smoothstep(26.,62.,range));
        vec2 a=abs(n.xz)+.001;float side=smoothstep(.38,.62,a.x/(a.x+a.y));
        vec2 dip=vec2(0.,vWorld.x*.05+vWorld.z*.03);
        vec3 t=mix(texture2D(wall,(vWorld.xy+dip)*size).rgb,texture2D(wall,(vWorld.zy+dip+vec2(7.3,0.))*size).rgb,side);
        // Upper faces show the same picture lying down.
        float flat1=smoothstep(.72,.90,abs(n.y));if(flat1>.01)t=mix(t,texture2D(wall,vWorld.xz*size*1.3).rgb,flat1);
        // Within a few steps a finer copy brings out small fractures.
        float close=1.-smoothstep(9.,24.,range);
        if(close>0.){vec2 e=side<.5?vWorld.xy:vWorld.zy;e=mix(e,vWorld.xz,step(.6,abs(n.y)));t=mix(t,texture2D(wall,mat2(.88,.47,-.47,.88)*e*.62).rgb*.62+t*.38,close*.85);}
        vec2 s=(t.gb-.5)*1.7*(1.-.5*smoothstep(30.,90.,range));
        vec3 across=normalize(vec3(n.z,0.,-n.x)+vec3(1e-4,0.,0.));if(side<.5)across*=sign(across.x+1e-5);else across*=sign(across.z+1e-5);
        vec3 m=normalize(n-across*s.x+vec3(0.,s.y,0.)*(1.-abs(n.y)));
        vec3 tint=curtainLight(vWorld.xz);
        float cloud=t.r;
        // Strata: bubbly bands scatter, clear bands swallow the light and turn deep blue.
        float strata=.5+.5*sin(vWorld.y*2.6+dip.y*9.+3.*cloud+sin(vWorld.x*.23+vWorld.z*.19)*2.);
        float milk=clamp(cloud*.95+.30*strata-.22,0.,1.);
        vec3 deep=mix(vec3(.110,.365,.510),vec3(.008,.070,.175),thick);
        vec3 pale=mix(vec3(.54,.71,.80),vec3(.190,.375,.520),thick*.85);
        vec3 body=mix(deep,pale,milk*milk);
        float key=max(0.,(dot(m,KEY)+.28)/1.28);
        // Light that has come through: strong at thin edges and where the curtain stands behind.
        float through=pow(max(0.,dot(-v,KEY)*.5+.5),2.)*(1.-thick)*.9+(1.-thick)*.22;
        vec3 c=body*(fillLight(.5+.5*m.y)*2.1*(.15+.85*ao)+tint*key*seen*1.02+tint*through*(.35+.65*ao)*.55);
        c+=vec3(.004,.026,.046)*(1.-milk)*(.30+.70*ao);
        c+=(body*.9+vec3(.03))*LAMP*lamp*(1.15+.8*(1.-thick));
        // Fresh breaks shine; the reflection is the sky's own picture.
        float facing=max(0.,dot(m,v)),fresnel=.04+.62*pow(1.-facing,4.);
        c+=mirrorAt(reflect(-v,m),3.+1.8*smoothstep(14.,45.,range))*fresnel*(.25+.75*ao)*1.1;
        c+=tint*pow(max(0.,dot(m,normalize(v+KEY))),56.)*seen*.75*(.4+.9*cloud);
        // The arch holds a faint light of its own, deep in its flanks. Its middle stays dark.
        if(vWorld.z<-88.){
          vec2 q=vec2(abs(vWorld.x)/9.4,max(0.,vWorld.y-4.)/10.2);float ring=length(q);
          float inner=exp(-pow((ring-1.)/.42,2.))*smoothstep(-97.,-106.,vWorld.z)+.34*exp(-pow((ring-1.05)/.36,2.));
          c+=vec3(.018,.190,.330)*inner*(.45+.75*cloud)*(1.-.45*thick);
        }
        float rim=smoothstep(.42,.56,white+(cloud-.5)*.22);
        // Drift settles in patches on anything that lies flat.
        rim=max(rim,smoothstep(.62,.80,n.y+.45*(noise(vWorld.xz*1.9)-.5)+.25*(cloud-.5)));
        if(rim>.004)c=mix(c,snowShade(vWorld,n,v,vec3(seen,ao,baked.z),range),rim);
        gl_FragColor=vec4(air(c,vWorld),1.);${finish}}`});
}
