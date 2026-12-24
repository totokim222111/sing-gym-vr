import * as T from 'three';
import {finish,type EnvironmentPart,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {inView,type SetFile} from './blocks';
import {causticGLSL,mirrorGLSL,seaUniforms,waterGLSL,type Grain,type Mirror} from './light';

/** Everything people built, as merged blocks with their light baked in. Kinds are listed in art/env/abyss/kit.mjs. */
export function structure(clock:Motion,grain:Grain,mirror:Mirror,set:SetFile):EnvironmentPart{
  const material=new T.ShaderMaterial({uniforms:{...seaUniforms(clock,grain),mirror:mirror.map,hasMirror:mirror.on},defines:{OWN_LANE:1},
    vertexShader:`attribute vec4 color;attribute vec2 uv1;
      varying vec3 vWorld,vNormal,base;varying vec2 chart;varying float sun,lamp;flat varying float kind;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;base=color.rgb*color.rgb;lamp=color.a*color.a;kind=uv.x;sun=uv.y/255.;chart=uv1*.01;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec2 chart;varying float sun,lamp;flat varying float kind;
      ${waterGLSL}${causticGLSL}${mirrorGLSL}${windowFilterGLSL}
      float dice(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      void main(){
        vec3 n=normalize(vNormal),eye=cameraPosition-vWorld;float range=length(eye);vec3 v=eye/range,a=abs(n),pigment=base,glow=vec3(0.);
        vec2 face=a.y>.6?vWorld.xz:(a.x>a.z?vWorld.zy:vWorld.xy);
        float near=1.-smoothstep(6.,22.,range),far=smoothstep(60.,80.,-vWorld.z);
        vec3 g=texture2D(surface,face*.61).rgb;float metal=.35,rough=.45,lit=sun,wear=g.r;
        if(kind<.5){ // Rolled ribs: enamel over bronze-grey steel, rubbed bright on the edges, a bolt every hand's width.
          float run=chart.x/.42;pigment*=.84+.34*g.r;metal=.45;rough=.38+.18*g.r;
          float row=fract(run)-.5,spot=length(vec2(row*.42,fract(chart.y+.5)-.5));
          pigment*=1.-.55*(1.-smoothstep(.020,.034,spot))*near;
          float drip=smoothstep(.62,.80,texture2D(surface,vec2(face.x*1.7,face.y*.13)).r);pigment*=1.-.26*drip*near;rough-=.14*drip;
        }else if(kind<1.5){pigment*=.76+.42*g.g;metal=.92;rough=.24+.26*g.r;}
        else if(kind<2.5){pigment*=.75+.5*g.g;metal=0.;rough=.55;}
        else if(kind<3.5){glow=base*sun*(kind>0.?1.55:1.);pigment=vec3(.02);lit=0.;}
        else if(kind<4.5){ // Sleeping screen: one faint trace, no writing.
          pigment=vec3(.010,.016,.020);metal=.0;rough=.07;
        }else if(kind<5.5){ // Cloth and leather.
          vec2 w=face*62.;float weave=(sin(w.x)*sin(w.y))*(1.-smoothstep(.4,1.6,max(fwidth(w.x),fwidth(w.y))));
          pigment*=(.74+.52*g.r)*(1.+.14*weave);metal=0.;rough=.78;
        }else if(kind<6.5){ // Painted panels with seams in surface metres.
          vec2 cell=vec2(chart.x/.94,chart.y/.62),w=max(fwidth(cell),vec2(.0005));
          float seam=max(boxLine(cell.x,w.x,0.,.0055),boxLine(cell.y,w.y,0.,.008))*(1.-smoothstep(.25,.8,max(w.x,w.y)));
          float chip=smoothstep(.70,.80,g.r*.6+.4*texture2D(surface,face*.17).r);
          pigment*=(.82+.22*dice(floor(cell)+floor(vWorld.z)))*(.84+.32*g.r)*(1.-.50*seam*near);
          pigment=mix(pigment,vec3(.10,.055,.028),chip*.55);metal=.12;rough=.42+.25*chip;
        }else if(kind<7.5){ // Perforated sheet.
          vec2 q=chart/.030,w=max(fwidth(q),vec2(.001));q.x+=.5*mod(floor(q.y),2.);float hole=(1.-smoothstep(.26,.34,length(fract(q)-.5)));
          pigment*=1.-.86*mix(hole,.27,smoothstep(.25,.8,max(w.x,w.y)));metal=.5;rough=.4;
        }else if(kind<8.5){ // Lit rooms of the station, seen from outside.
          glow=base*sun*(.80+.45*g.g);pigment=base*.12;lit=0.;
        }else if(kind<9.5){pigment*=.7+.6*g.r;metal=0.;rough=.6;n.y=abs(n.y);}
        else if(kind<10.5){pigment=vec3(.008,.014,.018);metal=0.;rough=.03;}
        else if(kind<11.5){vec2 cell=face/vec2(1.9,1.25),w=max(fwidth(cell),vec2(.001));float seam=max(boxLine(cell.x,w.x,0.,.012),boxLine(cell.y,w.y,0.,.016))*(1.-smoothstep(.3,.9,max(w.x,w.y)));pigment*=(.82+.30*dice(floor(cell)))*(1.-.5*seam)*(.86+.28*g.r);metal=.10;rough=.5;}
        else{ // Windows: a frame, mullions and somebody's lamp behind some of them.
          float room=dice(floor(vWorld.xy*.37)+floor(vWorld.z*.5)),pane=1.-.55*max(boxLine(face.x/.42,max(fwidth(face.x/.42),.002),0.,.06),boxLine(face.y/.62,max(fwidth(face.y/.62),.002),0.,.05));
          glow=base*sun*(.45+.75*room)*pane;pigment=vec3(.02);rough=.1;lit=0.;}
        float waves=lit>.004?caustic(vWorld,0.):0.;
        float up=.5+.5*n.y,shine=1.-rough;
        vec3 ambient=mix(vec3(.066,.120,.132),vec3(.115,.290,.355),up*up);
        vec3 direct=vec3(.62,1.02,.94)*lit*waves,warm=vec3(1.65,1.02,.50)*lamp;
        vec3 c=pigment*(ambient*1.15+direct*max(.16,dot(n,SUN)*.8+.2)+warm)*(1.-.62*metal);
        vec3 ray=reflect(-v,n);float fres=pow(1.-max(0.,dot(n,v)),5.);
        vec3 seen=(far<.5&&vWorld.z>-10.6?mirrored(insideDome(vWorld,ray),rough*4.4):water(ray)*1.2)*(.35+.65*up)+warm*.35;
        c+=seen*(mix(vec3(.04),pigment*1.9,metal)+fres*shine*.45);
        vec3 h=normalize(v+SUN);c+=(vec3(.75,1.05,.95)*direct.g)*pow(max(0.,dot(n,h)),mix(90.,10.,rough))*shine*mix(vec3(.22),pigment*3.,metal);
        // The tunnel is full of air; the station beyond it stands in clear, lit water.
        float l=max(0.,range-13.)*mix(.24,.34,far);c=c*through(l)+water(-v)*veil(l);
        c+=glow*mix(vec3(1.),vec3(1.06,.72,.27)*1.15,far);
        float lane=(1.-smoothstep(3.5,8.,abs(vWorld.x)))*(1.-smoothstep(4.,8.,vWorld.y))*far;c*=1.-.45*lane;
        gl_FragColor=vec4(c,1.);${finish}
      }`});
  const object=new T.Group();object.name='station';
  for(const name of ['front','left','right','back','rackLeft','rackRight','far'])object.add(set.block(name,material));
  return {object,update:inView(object)};
}
