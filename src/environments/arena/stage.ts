import * as T from 'three';
import {finish,type Motion,type imageAsset} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {SCREENS} from './show';
import {FLOOR,houseLightGLSL,lightUniforms,RUNWAY,STAGE,type Show} from './light';

/** Outline of the walk-out stage and the runway that leaves it, clockwise from the back left. */
const WIDE=8.4,BACK=15.2,SHOULDER=-3.6,NECK=-9.4;
const right:[number,number][]=[[WIDE,BACK],[WIDE,SHOULDER],[RUNWAY.half,NECK],[RUNWAY.half,RUNWAY.end]];
const outline:[number,number][]=[...right,...right.slice().reverse().map(([x,z]):[number,number]=>[-x,z])];

/** Deck panels, their chamfered lip and fascia, and the arena floor below: one surface, one draw. */
export function walkway(surface:ReturnType<typeof imageAsset>,clock:Motion,show:Show){
  const pos:number[]=[],nor:number[]=[],kind:number[]=[];
  const tri=(a:number[],b:number[],c:number[],n:number[],k:number[])=>{
    const e=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],f=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const flip=(e[1]*f[2]-e[2]*f[1])*n[0]+(e[2]*f[0]-e[0]*f[2])*n[1]+(e[0]*f[1]-e[1]*f[0])*n[2]<0;
    for(const p of flip?[a,c,b]:[a,b,c]){pos.push(...p);nor.push(...n);kind.push(k[0],k[1]);}
  };
  const quad=(a:number[],b:number[],c:number[],d:number[],n:number[],k:number[])=>{tri(a,b,c,n,k);tri(a,c,d,n,k);};
  const lip=.05,up=[0,1,0];
  // Tops in bands along the walk, so interpolation stays exact at grazing angles.
  const cuts=[24.6,BACK,6,SHOULDER,NECK,-16,-28,-44,-60,RUNWAY.end];
  const half=(z:number)=>z>BACK+.01?2.7:z>=SHOULDER?WIDE:z<=NECK?RUNWAY.half:RUNWAY.half+(WIDE-RUNWAY.half)*(z-NECK)/(SHOULDER-NECK);
  for(let i=0;i+1<cuts.length;i++){
    const z0=cuts[i],z1=cuts[i+1],w0=i?half(z0)-lip:2.7,w1=i?half(z1)-lip:2.7;
    quad([-w0,STAGE,z0],[w0,STAGE,z0],[w1,STAGE,z1],[-w1,STAGE,z1],up,[0,0]);
  }
  let run=0;
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);
    let n=[-dz/l,0,dx/l];const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    if(n[0]*mid[0]+n[2]*(mid[1]+10)<0)n=n.map(v=>-v);
    if(l<1e-3)continue;
    const inset=(p:[number,number])=>[p[0]-Math.sign(p[0])*lip,STAGE,p[1]];
    quad([a[0],STAGE-lip,a[1]],[b[0],STAGE-lip,b[1]],inset(b),inset(a),[n[0]*.7,.71,n[2]*.7],[1,run]);
    quad([a[0],FLOOR,a[1]],[b[0],FLOOR,b[1]],[b[0],STAGE-lip,b[1]],[a[0],STAGE-lip,a[1]],n,[2,run]);
    run+=l;
  }
  for(const [z0,z1] of [[25.2,4],[4,-16],[-16,-44],[-44,-76],[-76,-109]])for(const [x0,x1] of [[-15,0],[0,15]])
    quad([x0,FLOOR,z0],[x1,FLOOR,z0],[x1,FLOOR,z1],[x0,FLOOR,z1],up,[3,0]);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
  geometry.setAttribute('kind',new T.Float32BufferAttribute(kind,2));
  const f=(n:number)=>n.toFixed(4);
  const material=new T.ShaderMaterial({uniforms:{...lightUniforms(clock,show),surface:{value:surface.texture}},
    vertexShader:`attribute vec2 kind;varying vec3 vWorld,vNormal;varying vec2 form;
      void main(){vWorld=position;vNormal=normal;form=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec2 form;uniform sampler2D surface;${houseLightGLSL}${windowFilterGLSL}
      float segment(vec2 p,vec2 a,vec2 b){vec2 d=b-a,q=p-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
      // Distance to the inlaid light line, which follows the stage edge half a metre in.
      float inlay(vec2 p){
        p.x=abs(p.x);
        float d=segment(p,vec2(${f(RUNWAY.half-.44)},${f(NECK-.2)}),vec2(${f(RUNWAY.half-.44)},${f(RUNWAY.end+.5)}));
        if(p.y>-12.){d=min(d,segment(p,vec2(${f(RUNWAY.half-.44)},${f(NECK-.2)}),vec2(${f(WIDE-.44)},${f(SHOULDER-.2)})));
          d=min(d,segment(p,vec2(${f(WIDE-.44)},${f(SHOULDER-.2)}),vec2(${f(WIDE-.44)},10.4)));}
        return d;
      }
      vec3 wall(vec3 p,vec3 r,vec3 centre,vec3 across,vec3 out1,vec3 tint){
        float t=dot(centre-p,out1)/min(-.02,dot(r,out1));
        vec3 q=p+r*t-centre;float soft=.55+t*.045;
        vec2 e=(abs(vec2(dot(q,across),q.y))-vec2(5.4,3.0))/(soft*2.2);
        return tint*(1.-smoothstep(-1.,1.,e.x))*(1.-smoothstep(-1.,1.,e.y))*step(0.,t);
      }
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
        vec2 p=vWorld.xz;float range=length(cameraPosition-vWorld),kind=floor(form.x+.5);
        vec2 wide=fwidth(p);vec3 c;
        vec3 g=texture2D(surface,p*.23).rgb;float wear=noise(p*vec2(.55,.21)+3.);
        if(kind<.5){
          // Staging panels 1.22 by 2.44 m, laid in a running bond. A satin top coat, scuffed by crews.
          float col=floor(p.x/1.22+.5),row=p.y/2.44+.5*mod(col,2.);
          float seam=max(boxLine(p.x/1.22,wide.x/1.22,.5,.0042),boxLine(row,wide.y/2.44,.0,.0024));
          float tone=hash(vec2(col,floor(row)));
          vec3 pigment=vec3(.019,.023,.031)*(.76+.48*tone)*(.70+.62*g.g);
          pigment*=1.-.72*seam;
          vec3 tilt=normalize(n+vec3(.020*(tone-.5),0.,.016*(hash(vec2(floor(row),col))-.5))+vec3(.030,0.,.030)*(g.g-.5)*(1.-smoothstep(5.,24.,range)));
          c=houseLight(pigment,tilt,v,.10,vWorld);
          vec3 r=reflect(-v,tilt);r.y=abs(r.y);
          float fresnel=.035+.80*pow(clamp(1.-dot(tilt,v),0.,1.),4.);
          float polish=fresnel*(.62+.38*smoothstep(.30,.70,wear))*(1.-.5*seam);
          vec3 seen=hazeAt(r)*1.25;
          ${SCREENS.filter(s=>s.z<0).map(s=>`seen+=wall(vWorld,r,vec3(${f(s.x)},${f(s.y)},${f(s.z)}),vec3(${f(Math.cos(s.yaw))},0.,${f(-Math.sin(s.yaw))}),vec3(${f(Math.sin(s.yaw))},0.,${f(Math.cos(s.yaw))}),vec3(.21,.135,.062));`).join('')}
          // Lit canvas and lamps of the rig, drawn out into a low broken path.
          vec3 toRing=normalize(vec3(0.,5.,-88.)-vWorld);
          seen+=vec3(.36,.23,.115)*pow(max(0.,dot(normalize(vec3(r.x,r.y*.42,r.z)),normalize(vec3(toRing.x,toRing.y*.42,toRing.z)))),420.)*.55;
          c+=seen*polish;
        }else if(kind<1.5){
          c=houseLight(vec3(.17,.18,.20),n,v,.8,vWorld);
        }else if(kind<2.5){ // Fascia: black panels over a shadowed toe with a hidden wash of warm light.
          float along=form.y+dot(p,vec2(-n.z,n.x)),h=(vWorld.y-(${f(FLOOR)}))/${f(STAGE-FLOOR)};
          float w=fwidth(along),joint=boxLine(along/1.22,w/1.22,.5,.006);
          c=houseLight(vec3(.030,.034,.042)*(1.-.6*joint),n,v,.3,vWorld)*(.35+.65*h);
          c+=vec3(.36,.215,.095)*exp(-h*5.2)*(.30+.70*exp(-7.*pow(fract(along/2.44)-.5,2.)));
        }else{ // Arena floor: worn dark concrete under seat matting, taped cable runs along the barriers.
          vec3 pigment=vec3(.046,.050,.058)*(.55+.8*g.g)*(.7+.6*wear);
          float mat=smoothstep(6.55,6.62,abs(p.x))*(1.-smoothstep(-11.3,-11.2,p.y));
          pigment=mix(pigment,vec3(.024,.026,.032)*(.7+.5*g.r),mat);
          float tape=stroke(abs(p.x),wide.x,5.55,.10)+.8*stroke(abs(p.x),wide.x,5.05,.05);
          pigment=mix(pigment,vec3(.018),clamp(tape,0.,1.)*step(p.y,-9.));
          c=houseLight(pigment,n,v,.10,vWorld)*.85;
          // Contact shade beside the podium and under the bowl wall.
          vec2 q=vec2(abs(p.x),p.y);float side=q.y<${f(NECK)}?q.x-${f(RUNWAY.half)}:q.y<${f(SHOULDER)}?(q.x-${f(RUNWAY.half)}-(q.y-(${f(NECK)}))*${f((WIDE-RUNWAY.half)/(SHOULDER-NECK))})*.78:q.x-${f(WIDE)};
          c*=.35+.65*smoothstep(0.,1.1,side);
          c+=vec3(.120,.070,.030)*exp(-max(0.,side)*1.9)*(.35+.65*g.g)*.62;
          c*=.45+.55*smoothstep(0.,1.6,14.6-q.x);
        }
        if(kind<.5){ // Thin diffuser in a dark channel. Its light spills a hand's width over the panels.
          // The footprint across the line comes from its direction: distance itself folds at the core.
          vec2 across=p.y<${f(SHOULDER-.2)}&&p.y>${f(NECK-.2)}?vec2(.777,.629):vec2(1.,0.);
          float d=inlay(p),w=max(dot(wide,across),.0008);
          float seenWidth=min(1.,.022/w*1.6);
          float core=(1.-smoothstep(.013,.013+w*1.1,d))*max(.42,seenWidth);
          float channel=1.-smoothstep(.030,.034+w,d);
          float run=.86+.14*sin(TURN*(p.y*.022+pulse/8.));
          float away=1.-.52*smoothstep(18.,70.,range);
          c=mix(c,c*.25,channel*(1.-smoothstep(6.,18.,range)));
          c+=vec3(1.,.70,.37)*(core*.92+.060*exp(-d*9.)+.022*exp(-d*2.6))*run*away;
        }
        gl_FragColor=vec4(air(c,vWorld),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='runway-and-arena-floor';
  return {object};
}
