import * as T from 'three';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {causticGLSL,FLOOR,f,mirrorGLSL,plan,seaUniforms,waterGLSL,type Grain,type Mirror} from './light';

function sheet(){
  // A disc for the dome and a strip for the tunnel, fine enough that nothing swims in the headset.
  const p:number[]=[],index:number[]=[],rings=[2.6,5.4,7.4,9.75],n=64;
  for(const r of rings)for(let i=0;i<n;i++){const a=2*Math.PI*i/n;p.push(r*Math.sin(a),0,-r*Math.cos(a));}
  for(let j=0;j+1<rings.length;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;index.push(a,a+n,b,b,a+n,b+n);}
  const from=p.length/3,rows=[-9.3,-16,-28,-46,-66,plan.tunnel.to];
  for(const z of rows)p.push(-3.62,0,z,3.62,0,z);
  for(let i=0;i+1<rows.length;i++){const a=from+i*2;index.push(a,a+1,a+2,a+2,a+1,a+3);}
  // Threshold in front of the pressure door.
  const back=p.length/3;p.push(-3.9,0,9.2,3.9,0,9.2,-3.9,0,8.4,3.9,0,8.4);index.push(back,back+1,back+2,back+2,back+1,back+3);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(index);return g;
}
export function deck(clock:Motion,grain:Grain,mirror:Mirror):EnvironmentPart{
  const baked=imageAsset('environments/abyss/deck-light.webp');baked.texture.colorSpace=T.NoColorSpace;baked.texture.generateMipmaps=false;baked.texture.minFilter=T.LinearFilter;
  const {x:X,rear,knee,front}=plan.map;
  const object=new T.Mesh(sheet(),new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...seaUniforms(clock,grain),baked:{value:baked.texture},mirror:mirror.map,hasMirror:mirror.on},
    vertexShader:`varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D baked;
      ${waterGLSL}${causticGLSL}${mirrorGLSL}${windowFilterGLSL}
      float dice(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec2 room(vec2 p){return vec2(.5+p.x/${f(2*X)},1.-(p.y>${f(knee)}?(${f(rear)}-p.y)/${f(2*(rear-knee))}:.5+(${f(knee)}-p.y)/${f(2*(knee-front))}));}
      void main(){
        vec2 p=vWorld.xz;vec3 eye=cameraPosition-vWorld;float range=length(eye);vec3 v=eye/range;
        float r=length(p),near=1.-smoothstep(5.,16.,range);
        vec2 px=max(fwidth(p),vec2(.0004));float grainy=max(px.x,px.y);
        vec3 fine=texture2D(surface,p*.73).rgb,broad=texture2D(surface,p*.057+.31,3.).rgb;
        bool hall=p.y<-9.35;
        // Layout. mat: ribbed rubber, grid: open grating with the bilge under it, the rest is plate.
        float edge=hall?abs(p.x):r,mat=0.,grid=0.,seam=0.,shade=1.,bolt=0.;vec2 cell;
        if(hall){
          mat=1.-smoothstep(1.24,1.25+px.x,edge);
          grid=smoothstep(2.18-px.x,2.18,edge)*(1.-smoothstep(3.08,3.08+px.x,edge));
          cell=vec2(floor(edge/1.25),p.y/2.4667);
          seam=max(boxLine(cell.y,px.y/2.4667,0.,.0030),max(boxLine((edge-2.14)*.2,px.x*.2,0.,.0040),boxLine((edge-1.29)*.2,px.x*.2,0.,.0030)));
          shade=.90+.2*dice(vec2(sign(p.x)*cell.x,floor(cell.y)));
          vec2 b=vec2(edge-2.02,(fract(cell.y+.5)-.5)*2.4667);b.y=abs(b.y)-.10;bolt=1.-smoothstep(.013,.018+grainy,length(b));
        }else{
          float a=atan(p.x,-p.y)*2.5464791;                       // Sixteen bays, like the ribs above.
          grid=smoothstep(6.05-grainy,6.05,r)*(1.-smoothstep(7.0,7.0+grainy,r));
          float lane=smoothstep(1.26,1.24,abs(p.x))*step(p.y,0.);mat=lane*smoothstep(3.2,3.3,r);grid*=1.-smoothstep(1.32,1.30,abs(p.x))*step(p.y,0.);
          float ring=r<4.6?0.:r<6.05?1.:r<7.?2.:r<8.4?3.:4.,turn=a*(ring>2.5?2.:1.)+.5*mod(ring,2.),w=grainy*2.55/r*(ring>2.5?2.:1.);
          seam=boxLine(turn,w,0.,.0065*(ring>2.5?2.:1.)*2.55/r);
          for(int i=0;i<4;i++){float at=i==0?4.6:i==1?6.02:i==2?7.04:8.4;seam=max(seam,boxLine((r-at)*.2,grainy*.2,0.,.0036));}
          shade=.88+.24*dice(vec2(floor(turn),ring+3.));
          seam=max(seam,boxLine((abs(p.x)-1.29)*.2,px.x*.2,0.,.003)*step(p.y,-3.));
          vec2 b=vec2((fract(turn+.5)-.5)*r/2.55/(ring>2.5?2.:1.),0.);b.x=abs(b.x)-.09;
          float q=ring<.5?4.44:ring<1.5?min(abs(r-4.76),abs(r-5.86)):ring<2.5?9.:ring<3.5?min(abs(r-7.2),abs(r-8.24)):min(abs(r-8.56),9.);
          b.y=ring<.5?abs(r-4.44):q;bolt=1.-smoothstep(.014,.020+grainy,length(b));
        }
        vec4 light=vec4(texture2D(baked,room(p)).rgb,1.);light.b*=light.b;
        float drain=hall?smoothstep(3.14,3.17,edge):smoothstep(9.22,9.25,r)*(1.-smoothstep(9.50,9.53,r));
        // Damp patches gather along the walls and seams.
        float wet=smoothstep(.45,.68,broad.r*.80+.20*fine.r+(hall?.10*smoothstep(1.2,3.,edge):.16*smoothstep(7.,9.6,r)-.10*smoothstep(6.,3.,r)));
        wet=max(wet,drain);
        vec3 metal=vec3(.112,.118,.118)*shade*(.93+.14*fine.r)*(.86+.28*broad.r);
        // Rolled tread: short raised bars, alternating.
        vec2 t=p*7.4;t=vec2(t.x+t.y,t.x-t.y)*.7071;vec2 tc=floor(t),tf=fract(t)-.5;if(mod(tc.x+tc.y,2.)>.5)tf=tf.yx;
        float bar=(1.-smoothstep(.30,.36,abs(tf.x)))*(1.-smoothstep(.07,.13,abs(tf.y)))*(1.-smoothstep(.0035,.012,grainy))*(1.-grid)*(1.-mat)*(1.-drain);
        vec3 n=vec3(0.,1.,0.);n.xz+=(fine.rg-vec2(.5,.66))*.10*near*(1.-wet)+bar*tf*vec2(.5,1.3);n=normalize(n);
        vec3 pigment=metal*(1.+.38*bar)*(1.-.80*seam)*(1.-.35*bolt);
        float rough=mix(.34+.20*(fine.r-.5),.05,wet),shine=.62;
        pigment*=1.-.42*wet*(1.-drain);
        if(mat>0.){
          float rib=boxLine(p.x/.052,px.x/.052,.5,.24);
          pigment=mix(pigment,vec3(.030,.034,.036)*(.70+.60*rib)*(.7+.6*fine.r),mat);rough=mix(rough,.62,mat);shine*=1.-.75*mat;
        }
        float hollow=0.;
        if(grid>0.){
          // Bars run across the walkway; between them the eye drops thirty centimetres to wet pipes.
          vec2 g=hall?vec2(p.y,edge):vec2(r,atan(p.x,-p.y)*6.5),w=hall?px.yx:vec2(grainy);
          float bars=max(boxLine(g.x/.058,w.x/.058,.5,.19),boxLine(g.y/.29,w.y/.29,.5,.045));
          vec2 q=p-v.xz/max(.12,v.y)*.30;float along=hall?abs(q.x)-2.62:length(q)-6.5;
          float pipe=exp(-pow(along*7.,2.))+.7*exp(-pow((along-.27)*11.,2.));
          vec3 under=vec3(.012,.018,.020)+vec3(.085,.066,.040)*pipe*(.5+.5*texture2D(surface,q*.6).r);
          hollow=(1.-bars)*grid;pigment=mix(pigment,mix(under,metal*1.18,bars),grid);shine*=1.-hollow*.92;wet*=1.-grid;rough=mix(rough,.36,grid);
        }
        float waves=caustic(vWorld,0.)*.80,up=.30+.70*light.g;
        vec3 glow=vec3(.62,1.02,.94)*light.r*waves+vec3(.115,.290,.360)*light.g*light.g*1.25+vec3(1.65,1.02,.50)*light.b;
        vec3 c=pigment*glow;
        // One mirror read: the ribs and the bright water stand in the damp plate.
        vec3 ray=reflect(-v,n);float fres=pow(1.-max(0.,dot(n,v)),5.),gain=(mix(.045,.05,wet)+shine*.16+fres*(.62-.40*rough))*(1.-.72*mat)*(1.-hollow)*(1.-.5*bolt);
        vec3 seen=hall?water(ray)*(.55+.45*boxLine((p.y-ray.z/max(.1,ray.y)*3.8+18.9)/9.4,.10,.5,.44)):mirrored(insideDome(vWorld,ray),rough*4.2);
        c+=seen*gain*up*(hall?.75:1.);
        vec3 h=normalize(v+SUN);c+=vec3(.8,1.1,1.)*light.r*waves*pow(max(0.,dot(n,h)),mix(26.,240.,wet))*(.10+.55*wet)*(1.-mat)*(1.-hollow);
        if(hall){float l=max(0.,range-12.)*.30;c=c*through(l)+water(-v)*veil(l);c*=1.-.30*smoothstep(12.,60.,-p.y);}
        gl_FragColor=vec4(c,1.);${finish}
      }`}));
  object.position.y=FLOOR;object.name='deck';object.renderOrder=1;
  return {object,ready:baked.ready};
}
