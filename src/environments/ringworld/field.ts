import * as T from 'three';
import {finish} from '../kit';
import {f,ground,lightGLSL,walk} from './light';

const polar=`
  uniform sampler2D relief,glow;
  // Azimuth by the logarithm of distance: a texel covers the same angle for the player everywhere.
  vec2 polarUV(vec2 p){return vec2(atan(p.x,-p.y)*.15915494+.5,log(max(length(p),${f(ground.near)})/${f(ground.near)})/${f(Math.log(ground.far/ground.near))});}
  void groundLight(vec2 p,out vec3 n,out float sunlit,out float open,out vec3 extra){
    vec2 uv=polarUV(p),dx=dFdx(uv),dy=dFdy(uv);dx.x-=round(dx.x);dy.x-=round(dy.x);
    vec4 a=textureGrad(relief,uv,dx*.8,dy*.8);extra=textureGrad(glow,uv,dx,dy).rgb;
    vec2 s=a.rg*2.-1.;s*=abs(s);n=normalize(vec3(s.x,sqrt(max(.05,1.-dot(s,s))),s.y));sunlit=a.b;open=a.a;
  }`;
const vertexShader='varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
type Uniforms=Record<string,T.IUniform>;

/** Wind-packed snow. Ridges, ruts, prints and every shadow come from the traced polar maps. */
export const snow=(uniforms:Uniforms)=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms,vertexShader,
  fragmentShader:`varying vec3 vWorld;uniform sampler2D surface;${lightGLSL}${polar}
    // Single crystals: rare cells that catch the light from one angle, gone before they get smaller than a pixel.
    float sparkle(vec2 p,vec3 v,float size){
      vec2 g=p/size,w=fwidth(g);float fine=1.-smoothstep(.28,.62,max(w.x,w.y));if(fine<=0.)return 0.;
      vec2 cell=floor(g);float seed=hash12(cell);if(seed<.93)return 0.;
      vec2 q=fract(g)-.5-.4*(vec2(hash12(cell+3.7),hash12(cell+11.9))-.5);
      float turn=hash12(cell+27.1)*6.2832,face=.5+.5*cos(turn+dot(v,vec3(9.,5.,7.)));
      return fine*(1.-smoothstep(.10,.30,length(q)))*pow(face,9.);
    }
    void main(){
      vec3 n,extra;float sunlit,open;vec2 p=vWorld.xz;groundLight(p,n,sunlit,open,extra);
      vec3 v=normalize(cameraPosition-vWorld);float range=length(cameraPosition-vWorld);
      float near=1.-smoothstep(7.,30.,range);
      float g=texture2D(surface,p*.62).g,g2=texture2D(surface,p.yx*.083+.3).g;
      n=normalize(n+vec3(g-.5,0.,texture2D(surface,p*.62+vec2(.013,.0)).g-g)*vec3(.55,0.,2.2)*near);
      float bare=clamp(extra.b*2.-1.,0.,1.),packed=clamp(1.-extra.b*2.,0.,1.);
      vec3 pigment=vec3(.86,.89,.91)*(.90+.20*(g2-.5)+.16*(g-.5)*near);
      pigment=mix(pigment,vec3(.74,.80,.86),packed*.55);
      // Scoured windows: blue ice under a dust of snow.
      vec2 deep=p-v.xz/max(.25,v.y)*.10;
      float crack=texture2D(surface,deep*.16).r;
      float window=smoothstep(.30,.72,bare+.55*(g2-.5)+.25*(g-.5));
      pigment=mix(pigment,mix(vec3(.10,.24,.33),vec3(.52,.68,.74),smoothstep(.30,.85,crack)),window*.86);
      vec3 c=pigment*daylight(n,sunlit,extra.r,open,warmOf(extra.g));
      // Snow passes light sideways: shaded faces near a lit crest stay a clear blue.
      if(!dark())c+=pigment*vec3(.030,.066,.115)*open*(1.-sunlit)*(1.-window);
      // Crests that look towards the dawn take its colour, the hollows behind them stay blue.
      if(!dark())c+=pigment*vec3(.36,.13,.055)*smoothstep(.10,.55,dot(n,normalize(vec3(SUN.x,0.,SUN.z))))*(.35+.65*sunlit)*open;
      vec3 r=reflect(-v,n);r.y=abs(r.y);float fresnel=pow(1.-max(0.,dot(n,v)),4.);
      c+=skyTone(r)*fresnel*(.10+.55*window)*open;
      vec3 h=normalize(v+(dark()?PLANET:SUN));float gleam=pow(max(0.,dot(n,h)),mix(22.,120.,window));
      c+=(dark()?PLANETLIGHT*extra.r*.8:SUNLIGHT*sunlit*.30)*gleam*(.35+.9*window);
      float light=dark()?extra.r*.30:.18+.82*sunlit;
      c+=vec3(.95,.97,1.)*(sparkle(p,v,.034)+.8*sparkle(p+5.3,v,.085))*light*.62;
      gl_FragColor=vec4(shoulder(air(c,vWorld)),1.);${finish}}`});

/** Frosted plates, open gratings and wet patches of the walk. */
export const plates=(uniforms:Uniforms)=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms,vertexShader,
  fragmentShader:`varying vec3 vWorld;uniform sampler2D surface;${lightGLSL}${polar}
    float bar(float x,float w,float half1){float d=abs(fract(x)-.5);return mix(1.-smoothstep(half1-w*.5,half1+w*.5+.0005,d),half1*2.,smoothstep(.35,.9,w));}
    float line(float d,float w,float wide){return (1.-smoothstep(wide,wide+w,d))*min(1.,wide*2.2/max(w,1e-4)+.12);}
    float rim(vec2 p){
      float z=p.y,x=abs(p.x),a=(z-(${f(walk.taper[0])}))/${f(walk.taper[1]-walk.taper[0])},b=(${f(walk.taper[3])}-z)/${f(walk.taper[3]-walk.taper[2])},t=clamp(min(a,b),0.,1.);
      return (${f(walk.narrow)}+${f(walk.wide-walk.narrow)}*t-x)*(t>0.&&t<1.?.85:1.);
    }
    void main(){
      vec3 n,extra;float sunlit,open;vec2 p=vWorld.xz;groundLight(p,n,sunlit,open,extra);
      vec3 v=normalize(cameraPosition-vWorld);float range=length(cameraPosition-vWorld);
      vec2 wide=max(fwidth(p),vec2(.0002));float e=rim(p),close=1.-smoothstep(5.,20.,range),warm=warmOf(extra.g);
      vec3 tex=texture2D(surface,p*.31).rgb;float fine=texture2D(surface,p*1.37+.2).b,wear=texture2D(surface,p.yx*vec2(.045,.12)).g;
      // Plates 1.05 by 2.1 m in a running bond, with a lifted tread pattern.
      float col=floor(p.x/1.05+.5),row=p.y/2.1+.5*mod(col,2.);vec2 q=vec2(fract(p.x/1.05+.5)-.5,fract(row)-.5)*vec2(1.05,2.1);
      vec2 toEdge=vec2(.525,1.05)-abs(q);float tone=hash12(vec2(col,floor(row)));
      float seam=max(line(toEdge.x,wide.x,.006),line(toEdge.y,wide.y,.006)),m=min(toEdge.x,toEdge.y);
      vec3 pigment=mix(vec3(.120,.140,.160),vec3(.165,.188,.210),tone)*(.72+.56*tex.g);
      const mat2 DIAGONAL=mat2(.7071,.7071,-.7071,.7071);
      vec2 cell=DIAGONAL*p/.062,cw=fwidth(cell);float tread=1.-smoothstep(.25,.7,max(cw.x,cw.y));
      vec2 k=fract(cell)-.5;float odd=mod(floor(cell.x)+floor(cell.y),2.);vec2 turned=odd<.5?k:k.yx;
      float lug=(1.-smoothstep(.75,1.05,length(turned/vec2(.40,.13))))*tread*step(.075,m);
      vec2 tilt=k*DIAGONAL*lug*.9;
      vec3 nn=normalize(vec3(tilt.x+.05*(tone-.5)+.10*(fine-.5)*close,1.,tilt.y+.04*(hash12(vec2(floor(row),col))-.5)));
      pigment*=1.+.35*lug;
      // Countersunk bolts at the corners.
      vec2 bolt=vec2(abs(q.x)-.455,min(abs(abs(q.y)-.98),abs(abs(q.y)-.33)));float bd=length(bolt),bw=max(wide.x,wide.y);
      pigment*=1.-.62*line(abs(bd-.021),bw,.004)*close;pigment=mix(pigment,vec3(.26,.28,.30),line(bd,bw,.013)*close*.7);
      // Grating along the edges, with the snow lying half a metre below it.
      float grid=smoothstep(.27,.27+wide.x,e)*(1.-smoothstep(.93,.93+wide.x,e)),frame=line(abs(e-.95),wide.x,.022)+line(abs(e-.27),wide.x,.02);
      float melt=clamp(extra.b*2.-1.,0.,1.),crust=clamp(1.-extra.b*2.,0.,1.);
      // Frost creeps out from the joints and the edges, and is walked off along the middle.
      float walked=exp(-p.x*p.x*.55);
      float cling=.62*exp(-m*9.)+.52*exp(-max(0.,e-.9)*1.5)+.30*(wear-.5)-.30*walked;
      float frost=smoothstep(.40,.86,tex.b*.75+.35*fine+cling-.28)*(1.-melt);
      pigment=mix(pigment,vec3(.60,.67,.72)*(.86+.28*fine),frost*.62);
      nn=normalize(nn+vec3(fine-.5,0.,tex.b-.5)*.30*frost*close);
      pigment*=1.-.80*seam*(1.-.5*frost);
      pigment*=mix(1.,.45,melt);pigment=mix(pigment,vec3(.66,.76,.82),crust*.75);
      float gloss=mix(.16,.05,frost)+.9*melt;
      vec3 lamplight=daylight(nn,sunlit,extra.r,open,warm);
      vec3 c=pigment*lamplight;
      if(grid>.001){
        vec2 slip=v.xz/max(.12,v.y),pitch=vec2(.040,.115),gw=wide/pitch,g=p/pitch;
        float top=max(bar(g.x,gw.x,.13),bar(g.y,gw.y,.085));
        vec2 s=(p-slip*.055)/pitch;float side=max(bar(s.x,gw.x,.20),bar(s.y,gw.y,.12));
        float joist=line(abs(fract(p.y/1.05)-.5)*1.05,wide.y,.03);
        float below=.35+.65*texture2D(surface,(p-slip*.52)*.5).g;
        vec3 under=vec3(.30,.40,.52)*below*(dark()?.055:.42)*open+EMBER*warm*.06;
        vec3 hollow=mix(under,vec3(.030,.040,.052)*(dark()?.14:1.),side*.85);
        vec3 steel=vec3(.25,.285,.315)*(.80+.4*tex.g)*(1.+.7*frost)*lamplight;
        c=mix(c,mix(hollow,steel,max(top,joist)),grid);
      }
      c=mix(c,vec3(.23,.26,.285)*lamplight,clamp(frame,0.,1.)*.85);
      c*=.42+.58*smoothstep(.0,.16,e-.14);
      vec3 r=reflect(-v,nn);r.y=abs(r.y)+.02;float fresnel=.04+.96*pow(1.-max(0.,dot(nn,v)),5.);
      c+=skyTone(normalize(r))*fresnel*gloss*2.0*open*(1.-grid*.8);
      vec3 h=normalize(v+(dark()?PLANET:SUN));
      c+=(dark()?PLANETLIGHT*extra.r*1.3:SUNLIGHT*sunlit*.55)*pow(max(0.,dot(nn,h)),mix(26.,190.,melt))*(.25+1.6*melt+.6*lug)*(1.-grid);
      // Edge lights spill a hand's width over the plates.
      c+=(dark()?vec3(.105,.120,.150):vec3(.030,.034,.038))*exp(-max(0.,e-.30)*4.2)*smoothstep(.28,.36,e)*(1.-.5*smoothstep(20.,70.,range));
      gl_FragColor=vec4(shoulder(air(c,vWorld)),1.);${finish}}`});
