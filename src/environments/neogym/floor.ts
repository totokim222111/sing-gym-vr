import * as T from 'three';
import {finish} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {floorUV,lightGLSL,type Daylight} from './light';
import {FLOOR,GALLERY,HALL,MATS,TRACK} from './plan';

const f=(n:number)=>n.toFixed(4);
/** Polished concrete, the rubber track with its raised edge, and the mats under the equipment. */
export function floor(light:Daylight){
  const pos:number[]=[],nor:number[]=[],kind:number[]=[];
  const quad=(p:number[][],n:number[],k:number)=>{for(const i of [0,1,2,0,2,3]){pos.push(...p[i]);nor.push(...n);kind.push(k);}};
  const flat=(x0:number,x1:number,z0:number,z1:number,y:number,k:number)=>quad([[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]],[0,1,0],k);
  const cuts=[HALL.back,4,-10,-30,-56,HALL.end],h=TRACK.half,r=TRACK.rise,b=.05;
  for(let i=0;i+1<cuts.length;i++){
    const [z1,z0]=[cuts[i],cuts[i+1]],t0=Math.max(z0,TRACK.end);
    flat(HALL.left,-h,z0,z1,FLOOR,0);flat(h,GALLERY.edge+.55,z0,z1,FLOOR,0);flat(GALLERY.edge+.55,HALL.right,z0,z1,FLOOR,3);
    flat(-h+b,h-b,t0,z1,FLOOR+r,1);
    for(const s of [-1,1]){const a=[s*h,FLOOR,z1],c=[s*h,FLOOR,t0],d=[s*(h-b),FLOOR+r,t0],e=[s*(h-b),FLOOR+r,z1];quad(s<0?[a,e,d,c]:[a,c,d,e],[s*.4,.92,0],2);}
    if(z0<TRACK.end)flat(-h,h,z0,TRACK.end,FLOOR,0);
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['normal',nor,3],['kind',kind,1]] as const)geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms:{...light.uniforms,surface:{value:light.surface},ground:{value:light.floor}},
    vertexShader:`attribute float kind;varying vec3 vWorld,vNormal;varying float form;void main(){vWorld=position;vNormal=normal;form=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying float form;uniform sampler2D surface,ground;${windowFilterGLSL}${lightGLSL}
      float mat1(vec2 p,vec4 m,out float rim){
        vec2 c=vec2(m.x+m.y,m.z+m.w)*.5,h=vec2(m.y-m.x,m.w-m.z)*.5,q=abs(p-c)-h+.06;
        float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.06,w=max(.004,fwidth(d));rim=d;return 1.-smoothstep(-w,w,d);
      }
      void main(){
        vec2 p=vWorld.xz;vec3 v=cameraPosition-vWorld;float range=length(v);v/=range;vec3 n=normalize(vNormal);
        vec2 wide=max(fwidth(p),vec2(.0004));float grazing=1.-v.y;
        vec4 lit=texture2D(ground,${floorUV('p')});
        vec3 soft;float open=0.;
        if(night<.5){soft=lit.b*lit.b*2.3*vec3(1.04,1.,.93);open=smoothstep(.03,.97,lit.r)*smoothstep(.05,.95,lit.g);}
        else soft=lit.rgb*lit.rgb*2.*(form>.5&&form<2.5?vec3(.86,.88,1.05):vec3(1.));
        vec3 t=texture2D(surface,p*.42).rgb;float broad=texture2D(surface,p*.057).r,near=1.-smoothstep(3.,17.,range);
        vec3 pigment;float gloss,rough,sheen;
        bool track=form>.5&&form<2.5,rubber=track||form>2.5;
        float rim=1.,pad=0.,edge=1.;
        ${MATS.map(([x0,x1,z0,z1])=>`pad=max(pad,mat1(p,vec4(${f(x0)},${f(x1)},${f(z0)},${f(z1)}),edge));rim=min(rim,abs(edge));`).join('')}
        vec3 stone=vec3(0.);float soften=0.;
        if(rubber||pad>.001){
          // Pressed granulate: chips close up, an even tone beyond them.
          float chip=mix(.47,texture2D(surface,p*1.9).g,1.-smoothstep(.4,2.2,length(wide)*150.));
          pigment=(form>2.5?vec3(.060,.058,.055):track?vec3(.044,.054,.058):vec3(.030,.050,.054))*(.18+1.75*chip)*(.76+.46*broad);
          // Coarser coloured flecks pressed into the top layer.
          pigment+=vec3(.085,.092,.085)*smoothstep(.54,.63,texture2D(surface,p*.83+.3).g)*(1.-smoothstep(.5,2.4,length(wide)*90.));
          if(track){
            // Feet have greyed and polished the middle; two faint lanes run along it.
            float worn=exp(-pow(abs(p.x)*.92,2.))*(.55+.9*broad),drag=texture2D(surface,vec2(p.y*.035,p.x*.42)).b;
            pigment=mix(pigment,vec3(.082,.084,.082)*(.6+.8*chip),worn*.55*smoothstep(.44,.66,drag));
            float line=boxLine(abs(p.x)/8.,wide.x/8.,${f(2.42/8)},${f(.0225/8)})+.55*boxLine(abs(p.x)/8.,wide.x/8.,${f(.86/8)},${f(.011/8)});
            float mark=boxLine(p.y/10.,wide.y/10.,.5,.0025)*step(2.05,abs(p.x))*step(abs(p.x),2.42);
            pigment=mix(pigment,vec3(.40,.385,.345)*(.62+.6*t.r),clamp(line+mark,0.,1.)*(.80-.35*worn));
            if(form>1.5)pigment*=.55;
          }
          gloss=.018;rough=.42;sheen=track?.22:.14;stone=pigment;soften=rubber?1.:pad;
        }
        if(soften<.999){
          // Power-floated concrete: pours of three metres, saw cuts, faint trowel arcs and scuffs.
          vec2 cell=vec2(p.x/3.02+.36,p.y/3.+.5);vec2 id=floor(cell);
          float joint=max(boxLine(cell.x,wide.x/3.02,.0,.0011),boxLine(cell.y,wide.y/3.,.0,.0011));
          float tone=hash(id+.5),fine=texture2D(surface,p*1.7+.4).r;
          pigment=mix(vec3(.330,.312,.284),vec3(.395,.376,.342),tone)*(.60+.50*t.r)*(.62+.72*broad)*(.93+.14*fine);
          float scuff=smoothstep(.70,.80,texture2D(surface,vec2(p.x*.31+p.y*.12,p.y*.29-p.x*.11)).b)*smoothstep(.50,.62,broad);
          pigment*=1.-.16*scuff;pigment*=1.-.62*joint;
          gloss=.045;rough=mix(.018,.050,smoothstep(.35,.65,t.r))+.03*scuff;sheen=.72*(1.-.6*joint);
          n=normalize(n+vec3(t.r-.52,0.,fine-.52)*.018*near*(1.-soften));
          // Edges of the mats are blended, never cut, so they stay smooth in the headset.
          pigment=mix(pigment,stone,soften);gloss=mix(gloss,.018,soften);sheen=mix(sheen,.14,soften);rough=mix(rough,.42,soften);
        }
        // Everything heavy presses a dark line into the floor beside it.
        float beside=track?0.:1.-smoothstep(.0,.10,abs(abs(p.x)-${f(TRACK.half)}));
        if(form<.5&&p.y>${f(TRACK.end)})soft*=1.-.45*beside;
        if(form<.5||form>2.5)soft*=1.-.38*(1.-smoothstep(0.,.05,rim))*(1.-pad);
        vec3 c=pigment*(soft+keyLight*(dot(n,keyDir)+.02)*open);
        vec3 r=reflect(-v,n);r.y=abs(r.y)+.004;
        float fresnel=gloss+sheen*pow(grazing,rubber||pad>.5?6.:4.2);
        if(fresnel>.004){
          vec3 seen=room(vWorld,r,rough+.10*float(rubber||pad>.5));
          // The far end of the lane mirrors calm timber, not the bright window over it.
          float calm=smoothstep(8.,40.,range)*(1.-smoothstep(2.,5.5,abs(p.x)));
          c=mix(c,seen*mix(1.,.55,calm)*mix(.62,1.,smoothstep(.05,.32,dot(soft,vec3(.33)))),min(.62,fresnel));
          float shine=pow(max(0.,dot(r,keyDir)),mix(180.,14.,clamp(rough*2.4,0.,1.)));
          c+=keyLight*shine*open*mix(.30,.05,float(rubber||pad>.5));
        }
        gl_FragColor=vec4(aerial(roll(c),vWorld),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='neogym-floor';object.renderOrder=2;object.frustumCulled=false;
  return {object};
}
