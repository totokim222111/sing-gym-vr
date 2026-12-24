import * as T from 'three';
import {finish} from '../kit';
import {lightGLSL} from './light';

type Uniforms=Record<string,T.IUniform>;

/** Glacier ice: a dark blue heart, pale rims where the sun comes through, cracks and bubbles at two depths. */
export const ice=(uniforms:Uniforms)=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms,
  vertexShader:`attribute vec4 _lit,_tone;varying vec3 vWorld,vNormal;varying vec4 lit;varying vec3 tone;flat varying float seed;
    void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;lit=_lit;tone=_tone.xyz;seed=_tone.w;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`varying vec3 vWorld,vNormal;varying vec4 lit;varying vec3 tone;flat varying float seed;uniform sampler2D surface;${lightGLSL}
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),a=abs(n);float range=length(cameraPosition-vWorld);
      float open=lit.x,sunlit=lit.y,through=lit.z,thick=lit.w,warm=warmOf(tone.y);
      // The chart follows the main face of each block; the second layer slides under it with the eye.
      vec3 u=a.y>.7||a.x<=a.z?vec3(1.,0.,0.):vec3(0.,0.,1.),w=normalize(cross(n,u));u=cross(w,n);
      vec2 p=vec2(dot(vWorld,u),dot(vWorld,w))+seed*17.;vec3 bend=refract(-v,n,.77);vec2 slide=vec2(dot(bend,u),dot(bend,w))/max(.35,-dot(bend,n));
      float skin=texture2D(surface,p*.19).r,heart=texture2D(surface,p*.082+slide*.045+.37).r,grain=texture2D(surface,p*.71).g,rough=texture2D(surface,p*.13+.6).b;
      vec3 bumped=normalize(n+u*(skin-.42)*.42+w*(heart-.42)*.34+u*(grain-.5)*.30*(1.-smoothstep(10.,40.,range)));
      // Snow holds on upper faces, in a ragged line.
      float settled=max(tone.z,smoothstep(.50,.74,n.y+.42*(rough-.5)+.20*(grain-.5)));
      float core=smoothstep(.10,.92,thick+.30*(.45-heart));
      vec3 body=mix(vec3(.400,.590,.640),vec3(.085,.255,.350),smoothstep(0.,.45,core));body=mix(body,vec3(.014,.066,.122),smoothstep(.35,1.,core));
      // Faint yearly layers in the big walls.
      body*=1.+.22*sin(vWorld.y*3.1+heart*5.+seed*9.)*smoothstep(.4,.9,thick)*(1.-a.y);
      float vein=smoothstep(.50,.92,heart),scar=smoothstep(.55,.95,skin),bloom=smoothstep(.48,.86,rough)*.42;
      vec3 inside=daylight(normalize(bumped+vec3(0.,.5,0.)),sunlit*.55,tone.x,.35+.65*open,warm);
      if(!dark())inside*=vec3(.70,.94,1.18); // Ice swallows the red of the low sun.
      vec3 c=body*inside*1.45;
      c+=vec3(.52,.66,.70)*(vein*.20+scar*.30+bloom*.34)*inside;
      // Thin edges pass more light than the heart: a pale rim, warm where it faces the dawn.
      float rim=(1.-smoothstep(.06,.36,thick+.22*(heart-.45)))*open*(1.-settled);
      c+=(dark()?vec3(.020,.028,.055)*tone.x:mix(vec3(.12,.27,.32),vec3(.62,.36,.24),.75*max(0.,dot(n,GLOW))))*rim;
      // Light that has crossed the block.
      if(dark())c+=vec3(.030,.038,.078)*(1.-core)*tone.x*(.6+.8*vein);
      else{float ahead=max(0.,dot(-v,SUN));c+=vec3(.34,.76,.82)*SUNLIGHT*through*(.50+.85*vein+.5*scar)*(.42+.95*ahead*ahead)*(1.-.45*core);}
      vec3 r=reflect(-v,bumped);r.y=abs(r.y);float fresnel=.03+.97*pow(1.-max(0.,dot(bumped,v)),5.);
      c+=skyTone(normalize(r))*fresnel*(.20+.60*open)*.8;
      vec3 h=normalize(v+(dark()?PLANET:SUN));
      c+=(dark()?PLANETLIGHT*tone.x*2.:SUNLIGHT*sunlit*1.1)*pow(max(0.,dot(bumped,h)),90.);
      vec3 cover=vec3(.86,.89,.91)*(.90+.18*(grain-.5))*daylight(normalize(n+vec3(grain-.5,0.,rough-.5)*.30),sunlit,tone.x,open,warm);
      if(!dark())cover+=vec3(.026,.058,.100)*open*(1.-sunlit)+vec3(.10,.15,.16)*through;
      c=mix(c,cover,settled);
      gl_FragColor=vec4(shoulder(air(c,vWorld)),1.);${finish}}`});

/** Panels, steel, foil, glass, cells, cloth: everything built, in one program. Kinds follow art/env/ringworld/kit.mjs. */
export const built=(uniforms:Uniforms)=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms,
  vertexShader:`attribute vec4 _lit,_tone;varying vec3 vWorld,vNormal,base;varying vec4 lit;varying vec2 chart;flat varying float kind;uniform float time;
    void main(){
      kind=floor(_tone.w*12.75+.5);base=_tone.rgb*_tone.rgb;lit=_lit;chart=uv*16.;
      vec4 w=modelMatrix*vec4(position,1.);vNormal=normalize(mat3(modelMatrix)*normal);
      if(kind==9.){ // Pennants: a slow travelling fold, still at the wand.
        float t=chart.x*5.2-time*2.1+w.x*.7,s=chart.x*(1.+.3*sin(time*.55+w.z));
        w.xyz+=vNormal*sin(t)*.085*s;w.y-=.10*s*s;vNormal=normalize(vNormal+vec3(vNormal.z,0.,-vNormal.x)*cos(t)*.62*s);
      }
      vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec4 lit;varying vec2 chart;flat varying float kind;uniform sampler2D surface;uniform float beat;${lightGLSL}
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),a=abs(n),pigment=base,shine=vec3(0.);float range=length(cameraPosition-vWorld);
      vec2 p=a.y>.6?vWorld.xz:(a.x>a.z?vWorld.zy:vWorld.xy);
      vec3 tex=texture2D(surface,p*.47).rgb,big=texture2D(surface,p*.11+.4).rgb;
      float open=lit.x,sunlit=lit.y,planetlit=lit.z,warm=warmOf(lit.w),gloss=.10,power=24.;
      if(kind<.5){ // Composite skin: faint streaks below the ribs, chalky wear.
        pigment*=.84+.30*tex.g;pigment*=1.-.26*smoothstep(.55,.85,texture2D(surface,vec2(p.x*.9,p.y*.07)).g)*(1.-a.y);gloss=.16;power=34.;
      }else if(kind<1.5){pigment*=.72+.56*tex.g;gloss=.42;power=30.;
      }else if(kind<2.5){pigment*=.8+.4*tex.g;gloss=.05;power=8.;
      }else if(kind<3.5){ // A lit room behind double glazing, warmer and darker towards the frame.
        float r=length(chart);vec3 room=mix(vec3(1.,.66,.32),vec3(.80,.40,.13),clamp(r*.75-dot(n,v)*.2,0.,1.));
        shine=room*lit.w*(dark()?.86:.80)*(.80+.20*big.g);pigment=vec3(.03,.045,.055);gloss=.9;power=160.;warm=0.;
        if(!dark())shine=shine*.8+vec3(.42,.215,.150)*(.22+.78*max(0.,dot(n,GLOW)))*smoothstep(50.,80.,range); // Far panes hold the dawn.
      }else if(kind<4.5){shine=base*lit.w*(dark()?1.25:.66)*(1.+.6*(beat-1.));pigment=vec3(.05);warm=0.;
      }else if(kind<5.5){ // Solar cells under glass.
        vec2 g=chart*vec2(1.5,2.),w=fwidth(g);float gap=max(1.-smoothstep(.03,.03+w.x,.5-abs(fract(g.x)-.5)),1.-smoothstep(.03,.03+w.y,.5-abs(fract(g.y)-.5)));
        pigment=mix(vec3(.012,.026,.068)*(.7+.6*hash12(floor(g))),vec3(.20,.23,.26),gap*(1.-smoothstep(.3,.8,max(w.x,w.y))));gloss=1.;power=110.;
      }else if(kind<6.5){n=normalize(n+vec3(tex.r-.42,big.r-.42,tex.b-.4)*1.05);pigment*=.62+.8*tex.r;gloss=.85;power=26.;
      }else if(kind<7.5){float bands=.5+.5*sin(chart.x*9.+big.r*5.);pigment=mix(vec3(.16,.36,.46),vec3(.62,.75,.80),clamp(.25+.5*bands+.5*(tex.r-.4),0.,1.));gloss=.5;power=70.;
      }else if(kind>9.5){pigment*=.86+.24*tex.g;gloss=.12;}
      // Rime on whatever faces the sky, thinner on warm or working parts.
      float rime=smoothstep(.62,.92,n.y+.55*(tex.b-.5)+.35*(big.g-.5))*(kind<2.5||kind==8.?.80:kind==6.?.45:0.);
      pigment=mix(pigment,vec3(.80,.85,.89),rime);gloss*=1.-.8*rime;
      vec3 c=pigment*daylight(n,sunlit,planetlit,open,warm);
      if(!dark())c+=pigment*vec3(.10,.125,.150)*(1.-n.y)*.5*open; // Light thrown back by the snow.
      vec3 r=reflect(-v,n);float fresnel=.04+.96*pow(1.-max(0.,dot(n,v)),5.);bool metal=kind==1.||kind==6.;
      vec3 seen=r.y>-.05?skyTone(normalize(vec3(r.x,abs(r.y)+.02,r.z))):dome(vec3(0.,-1.,0.))*1.3;
      c+=seen*gloss*(metal?.36+.64*fresnel:fresnel*1.5+.035)*(.35+.65*open)*(metal?pigment*2.2+.10:vec3(1.));
      vec3 h=normalize(v+(dark()?PLANET:SUN));
      c+=(dark()?PLANETLIGHT*planetlit*1.6:SUNLIGHT*sunlit)*pow(max(0.,dot(n,h)),power)*gloss*1.5;
      // Thin edge towards the low sun.
      if(!dark())c+=SUNLIGHT*sunlit*pow(1.-max(0.,dot(n,v)),3.)*.16;
      // Lamplight carries through thin air better than lit walls do; windows near the lane stay low.
      gl_FragColor=vec4(shoulder(air(c,vWorld)+shine*(1.-.30*smoothstep(50.,95.,range))),1.);${finish}}`});

/** Soft light around lamps. They face the eye and never reach over the lane. */
export const halo=()=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`attribute vec4 _card;varying vec2 q;varying float power;
    void main(){q=_card.xy*2.-1.;power=_card.w;vec4 e=viewMatrix*modelMatrix*vec4(position,1.);e.xyz*=1.-min(.4,.35/max(.4,-e.z));e.xy+=q*_card.z*1.9;gl_Position=projectionMatrix*e;}`,
  fragmentShader:`varying vec2 q;varying float power;void main(){float r=min(1.,length(q)),g=pow(1.-r,3.2);
    gl_FragColor=vec4(vec3(1.,.60,.27)*g*power*(landscapeAmount>.5?.62:.16),1.);${finish}}`});
