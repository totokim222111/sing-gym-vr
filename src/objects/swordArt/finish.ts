import * as T from 'three';
import {pbrGLSL} from '../../render/pbr';
import {lightingUniforms,lookFinish,lookNormalGLSL} from '../../render/sceneLook';
import {gemFacets} from './geometry';
import {beadStyles,CORE_RADIUS,handTint,shellStyles,SPLIT_END,type BeadStyle,type ShellStyle} from './types';

const vec=(v:readonly number[])=>`vec3(${v.map(x=>x.toFixed(5)).join(',')})`;
/** A studio card: its direction and the two axes of its plane, as GLSL constants. */
function card(name:string,direction:readonly [number,number,number]){
  const k=new T.Vector3(...direction).normalize(),u=new T.Vector3().crossVectors(k,new T.Vector3(0,1,0)).normalize(),v=new T.Vector3().crossVectors(u,k);
  return `const vec3 ${name}=${vec(k.toArray())},${name}_U=${vec(u.toArray())},${name}_V=${vec(v.toArray())};`;
}
// The crystal's facet planes (direction / distance), shared with the geometry's vertex projection so silhouette
// and shading agree. The fourth component is the facet's own brightness tier.
const FACETS=gemFacets.length;
const facetsGLSL=`const vec4 facetPlane[${FACETS}]=vec4[${FACETS}](${gemFacets.map(([x,y,z,h],i)=>{
  const k=1/(h*Math.hypot(x,y,z)),tier=[.24,.55,1,.36,.85,.18,.70][(i*5+3)%7];
  return `vec4(${(x*k).toFixed(5)},${(y*k).toFixed(5)},${(z*k).toFixed(5)},${tier.toFixed(2)})`;}).join(',')});`;

/**
 * The studio shared by the targets, the hilt and the solid sword blades: footprint-filtered lines, the three
 * analytic light cards and the metal lobe. Needs pbrGLSL before it and `studioTone` set in main().
 */
export const studioGLSL=`${card('KEY',[-.48,.69,.56])}
    ${card('STRIP',[.86,.16,.48])}
    ${card('BACK',[.12,.62,-.78])}
    vec3 studioTone;
    // Integrals of a solid interval and of a repeated interval. The latter also accounts for
    // neighbouring cells when the footprint crosses a period boundary.
    float pipeW(float d,float width,float footprint){
      float w=max(2.*footprint,1e-5),h=.5*w;
      return clamp((min(d+h,width)-max(d-h,-width))/w,0.,1.);
    }
    float pipe(float d,float width){return pipeW(d,width,fwidth(d));}
    float stripeIntegral(float x,float width){return floor(x)*2.*width+clamp(fract(x)-.5+width,0.,2.*width);}
    float stripe(float x,float width,float footprint){
      float w=max(2.*footprint,1e-4),h=w*.5;
      return (stripeIntegral(x+h,width)-stripeIntegral(x-h,width))/w;
    }
    // A locally planar contour. Signed distance derivatives include both changes in shape
    // and the projected direction of the edge.
    float coverage(float d,float footprint){return clamp(.5-d/max(footprint,1e-5),0.,1.);}
    float contour(float d){
      float w=max(.00001,fwidth(d));
      return 1.-smoothstep(-w,w,d);
    }
    float sinc(float x){return abs(x)<1e-3?1.:sin(x)/x;}
    float sineMeanAt(float phase,float coordinate){
      return sin(phase)*sinc(.5*dFdx(coordinate))*sinc(.5*dFdy(coordinate));
    }
    float sineMean(float phase){return sineMeanAt(phase,phase);}
    float bell(float d,float width,float footprint){
      float w=sqrt(width*width+footprint*footprint/6.);
      return width/w*exp(-d*d/(w*w));
    }
    // A rounded mark needs a two-dimensional footprint: the slice across its edge alone
    // would leave too much colour when the entire mark fits inside a pixel.
    float discMean(vec2 q,float radius,float soft){
      vec2 dx=dFdx(q),dy=dFdy(q);
      float d=length(q),fw=abs(dot(dx,q))+abs(dot(dy,q));
      float w=length(vec2(soft,.5*fw/max(d,1e-6)));
      float area=abs(dx.x*dy.y-dx.y*dy.x);
      return (1.-smoothstep(radius-w,radius+w,d))*min(1.,3.14159265*radius*radius/max(area,1e-8));
    }
    // Approximate the display-space mix of two separate painted areas with gamma 2.
    vec3 paintCoverage(vec3 ground,vec3 pattern,float amount){
      vec3 mean=mix(sqrt(max(vec3(0.),ground)),sqrt(max(vec3(0.),pattern)),amount);
      return mean*mean;
    }
    float spillMean(float d,float footprint){
      const float decay=.0032;
      float width=length(vec2(decay,.35*footprint));
      return exp(-abs(d)/width)*decay/width;
    }
    float hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float hash1(float n){return fract(sin(n*91.3458)*47453.5453);}
    // A smooth periodic ridge integrates to zero once its period is wholly in the footprint.
    float mottle(vec3 p){
      return .5+.25*sineMean(p.x*1.7+sin(p.y*1.3+p.z))+.25*sineMean(p.z*1.9+sin(p.x*1.1-p.y));
    }
    // Integral of the authored smooth card profile on one side of its centre.
    float cardArea(float halfWidth,float soft){
      float t=max(0.,.5-.5*halfWidth/soft);
      return halfWidth+soft*t*t*t*(2.-t);
    }
    float cardBox(float x,float halfWidth,float soft,float footprint){
      float w=sqrt(soft*soft+footprint*footprint);
      return (1.-smoothstep(halfWidth-w,halfWidth+w,abs(x)))*cardArea(halfWidth,soft)/cardArea(halfWidth,w);
    }
    float pow5(float x){float x2=x*x;return x2*x2*x;}
    // A dark studio with three bright HDR cards: a gridded key softbox, a cool strip and a warm back rim.
    vec3 cards(vec3 r,float rough,float facetFootprint){
      float soft=.012+.55*rough*rough;
      float kd=dot(r,KEY),ki=1./max(kd,.3);
      vec2 q=vec2(dot(r,KEY_U),dot(r,KEY_V))*ki;
      vec2 kw=facetFootprint>0.?vec2(facetFootprint*ki):fwidth(q);
      float grid=1.-smoothstep(.067,.073,soft);
      float key=cardBox(q.x,.34,soft,kw.x)*cardBox(q.y,.22,soft,kw.y)*step(.3,kd)
        *(1.-.5*cardBox(q.x,.012+soft,soft,kw.x)*grid);
      float sd=dot(r,STRIP),si=1./max(sd,.3);
      vec2 stripUV=vec2(dot(r,STRIP_U),dot(r,STRIP_V))*si;
      vec2 sw=facetFootprint>0.?vec2(facetFootprint*si):fwidth(stripUV);
      float strip=cardBox(stripUV.x,.055,soft,sw.x)*cardBox(stripUV.y,.8,soft,sw.y)*step(.3,sd);
      float backD=dot(r,BACK),bw=length(vec2(soft+.015,facetFootprint>0.?facetFootprint:fwidth(backD)));
      float back=smoothstep(.915-bw,.915+bw,backD);
      return (key*vec3(3.3,3.15,2.95)+strip*vec3(1.25,1.5,1.9)+back*vec3(1.5,1.18,.82))*studioTone;
    }
    vec3 cards(vec3 r,float rough){return cards(r,rough,0.);}
    // Hard surface: wrapped diffuse, the place's probe and the studio cards in one Fresnel-weighted lobe.
    vec3 lit(vec3 base,vec3 n,vec3 r,float nv,float metal,float rough,float ao,float cardGain){
      vec3 f0=mix(vec3(.045),base,metal),F=f0+(1.-f0)*pow5(1.-nv);
      vec3 spec=reflectedSky(r,rough)*(1.-.36*rough)+cards(r,rough)*cardGain*(1.-.5*rough);
      return (base*(1.-metal)*wrappedIrradiance(n)+spec*F)*ao+lookRim*pow(1.-nv,4.)*(.035+.38*nightAmount)*ao;
    }`;

export interface SwordStyle {bead:BeadStyle; shell:ShellStyle}
const defines=({bead,shell}:SwordStyle)=>({BEAD:beadStyles.indexOf(bead),SHELL:shellStyles.indexOf(shell)});
/**
 * Plasma filaments: four bolts steered on the CPU once per frame (direction, reach and flicker), each built here
 * as a kinked polyline with a fork (three points: kink, end, fork tip) for both nucleus positions: the centre of
 * a free bead and the open half under a cone. The shader only turns them per note and measures their distance.
 */
const FILAMENTS=4;
/** The nucleus under a cone, in bead radii: in the open half, toward the eye. */
export const HOODED_NUCLEUS=[0,-.52,.16] as const;
const steer=new T.Vector3(),side=new T.Vector3(),side2=new T.Vector3(),nucleus=new T.Vector3(),kink=new T.Vector3();
const across=new T.Vector3(.31,.83,.47).normalize();
function boltPoints(seconds:number,i:number,d:T.Vector3,crawl:number,hooded:boolean,out:T.Vector4[]){
  nucleus.set(0,0,0);if(hooded)nucleus.set(...HOODED_NUCLEUS);
  const b=nucleus.dot(d),L=(-b+Math.sqrt(Math.max(0,b*b-nucleus.lengthSq()+.90)))*crawl;
  side.crossVectors(d,across).normalize();side2.crossVectors(d,side);
  const ph=seconds*(3.1+i*.7)+i*2.3,o=(hooded?3*FILAMENTS:0)+3*i;
  kink.copy(nucleus).addScaledVector(d,L*.45).addScaledVector(side,Math.cos(ph)*L*.22).addScaledVector(side2,Math.sin(ph*1.3)*L*.22);
  out[o].set(kink.x,kink.y,kink.z,0);
  const e=steer.copy(nucleus).addScaledVector(d,L).addScaledVector(side2,Math.cos(ph*.8)*L*.12).addScaledVector(side,-Math.sin(ph*1.1)*L*.12);
  out[o+1].set(e.x,e.y,e.z,0);
  kink.addScaledVector(d,L*.34*.55).addScaledVector(side2,L*.34*.80);
  out[o+2].set(kink.x,kink.y,kink.z,0);
}
const direction=new T.Vector3();
function steerFilaments(seconds:number,paths:T.Vector4[],flicker:number[],points:T.Vector4[]){
  for(let i=0;i<FILAMENTS;i++){
    const t=seconds;
    // A fan across the open half, in the plane facing the player, each arm swinging slowly.
    const a=Math.PI*(.94+.40*i)+.38*Math.sin(t*(.29+.05*i)+1.1*i);
    const d=direction.set(Math.cos(a),.92*Math.sin(a)-.10,.22*Math.sin(t*(.25+.04*i)+i*2.09)).normalize();
    const crawl=.70+.30*T.MathUtils.smoothstep(.5+.5*Math.sin(t*(.83+.11*i)+i*1.9),.15,.85);
    paths[i].set(d.x,d.y,d.z,crawl);
    flicker[i]=.80+.20*Math.sin(t*(9+i*2.3)+i)*Math.sin(t*(5.3+i*.9)+2*i);
    boltPoints(t,i,d,crawl,false,points);boltPoints(t,i,d,crawl,true,points);
  }
}

/**
 * The material of every sword target, cut piece and saber hilt. A song shows one bead and one cone, so the
 * program is specialised per combination with two defines: each of the twelve programs carries only its own
 * two finishes. Hands and note kinds still share each draw. `precompile` builds all twelve up front, so a
 * style shown for the first time compiles nothing. Reflections are the place's prefiltered probe plus a dark
 * studio with three bright cards evaluated analytically: no texture, no extra pass. Fine detail is
 * integrated over its pixel footprint.
 */
export function artFinish({multisampled=true,bead='gel',shell='steel'}:{multisampled?:boolean}&Partial<SwordStyle>={}){
  const filamentPaths=Array.from({length:FILAMENTS},()=>new T.Vector4()),filamentFlicker=new Array<number>(FILAMENTS).fill(1);
  const filamentPoints=Array.from({length:6*FILAMENTS},()=>new T.Vector4());
  const uniforms={...lightingUniforms(),seconds:{value:0},viewportHeight:{value:900},mint:{value:handTint.L},coral:{value:handTint.R},
    filamentPaths:{value:filamentPaths},filamentFlicker:{value:filamentFlicker},filamentPoints:{value:filamentPoints}};
  const style:SwordStyle={bead,shell};
  const material=new T.ShaderMaterial({uniforms,alphaToCoverage:multisampled,defines:defines(style),
    blending:multisampled?T.NoBlending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    vertexShader:`
    ${lookNormalGLSL}
    attribute float role,partSide;
    attribute vec4 state,cutRotation;
    #if SHELL==3
    // Declared attributes count against the limit of 16 even when unused: only what this program reads.
    attribute vec4 posD,leafD;attribute vec3 nrmD;varying vec4 leaf;
    #if BEAD==2
    attribute vec3 posC,nrmC;
    #endif
    #else
    attribute vec3 posB,posC,nrmB,nrmC;
    #endif
    uniform float seconds;
    varying float projectedDepth;varying vec3 P,N,local,axisX,axisY,eyeModel;
    varying vec4 paint;
    varying float finish,fade,piece,hood,spin;
    vec3 rotateQ(vec3 p,vec4 q){return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);}
    vec3 chipOffset(vec3 p){
      vec3 q=floor(p*2600.+.5);
      return fract(sin(vec3(dot(q,vec3(12.9898,78.233,37.719)),dot(q,vec3(39.346,11.135,83.155)),dot(q,vec3(73.156,52.235,9.151))))*43758.5453)-.5;
    }
    void main(){
      const float bead=float(BEAD),shell=float(SHELL);
      hood=step(4095.5,role);float packed=role-4096.*hood;
      float roleA=mod(packed,16.),roleB=mod(floor(packed/16.+.001),16.),roleC=floor(packed/256.+.001);
      #if SHELL==3
      // The bamboo cone brings its own triangles, roles and husk coordinates; hilts and droplets carry a plain copy.
      #if BEAD==2
      vec3 p=posC,n=nrmC;
      #else
      vec3 p=position,n=normal;
      #endif
      float part=roleA;leaf=leafD;
      if(roleA>1.5){p=posD.xyz;n=nrmD;part=posD.w;}
      #else
      float alt=roleA<1.5?bead:shell;
      vec3 p=alt<.5?position:alt<1.5?posB:posC;
      vec3 n=alt<.5?normal:alt<1.5?nrmB:nrmC;
      float part=alt<.5?roleA:alt<1.5?roleB:roleC;
      #endif
      float split=max(0.,state.z);
      local=p;paint=state;finish=part;fade=1.;piece=partSide;
      // The note's own seed (state.y), stable while it flies: filament turn, wobble phase, sparkle timing.
      spin=state.y-.5;
      // The cut faces only exist once the bead parts; on a whole note they would show through the slit.
      if(part>.5&&part<1.5&&state.z<=0.)p=vec3(0.);
      vec3 ax=vec3(1.,0.,0.),ay=vec3(0.,1.,0.);
      #if SHELL==1
      // Basalt is hewn: every vertex moves by a hash of its own position, so the faces stay closed.
      if(part>1.5&&part<4.5)p+=chipOffset(p)*vec3(.0042,.0030,.0042);
      #endif
      if(partSide!=0.){
        // The halves burst apart and drag to a stop. They stay solid and near full
        // size while the cut reads, then shrink away about their own centres.
        float open=1.-exp(-5.2*split);
        float size=mix(1.,.72,smoothstep(0.,.42,split))*(1.-smoothstep(.27,${SPLIT_END},split));
        p*=size;
        // Both parts of the target leave along the plane the blade really cut.
        vec3 apart=normalize(mix(vec3(1.,0.,0.),rotateQ(vec3(1.,0.,0.),cutRotation),.7));
        if(part<1.5){
          #if BEAD==0
            // Jelly: a slow squash along a drifting axis, volume kept, then the soft peel when cut.
            float ph=seconds*1.75+state.y*6.2831853;
            vec3 axis=normalize(vec3(.45*sin(ph*.41),1.,.38*cos(ph*.33)));
            float w=.024*sin(ph)+.011*sin(ph*1.71+1.3)+split*.11*sin(split*18.);
            float along=dot(p,axis);
            p+=axis*along*w-(p-axis*along)*w*.5;
            float a=-partSide*open*1.05;
            mat2 peel=mat2(cos(a),sin(a),-sin(a),cos(a));
            p.xz=peel*p.xz;n.xz=peel*n.xz;ax.xz=peel*ax.xz;ay.xz=peel*ay.xz;
            p.x+=partSide*.118*open;
          #elif BEAD==1
            // Plasma: the glass halves part fast and collapse while the core flashes out.
            float a=-partSide*open*1.10;
            mat2 peel=mat2(cos(a),sin(a),-sin(a),cos(a));
            p*=1.-.62*smoothstep(.08,.9,split);
            p.xz=peel*p.xz;n.xz=peel*n.xz;ax.xz=peel*ax.xz;ay.xz=peel*ay.xz;
            p.x+=partSide*.122*open;
          #else
            // Crystal: a rigid cleave. The halves keep their facets and tumble apart.
            float a=-partSide*open*.62;
            mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
            p.xy=turn*p.xy;n.xy=turn*n.xy;ax.xy=turn*ax.xy;ay.xy=turn*ay.xy;
            #if SHELL==3
            float b=-partSide*open*.70;mat2 peel=mat2(cos(b),sin(b),-sin(b),cos(b));
            p.xz=peel*p.xz;n.xz=peel*n.xz;ax.xz=peel*ax.xz;ay.xz=peel*ay.xz;
            #endif
            p.x+=partSide*.125*open;
          #endif
          p=rotateQ(p,cutRotation);n=rotateQ(n,cutRotation);ax=rotateQ(ax,cutRotation);ay=rotateQ(ay,cutRotation);
        }
        #if SHELL==3
        else{
          // Bamboo splits clean: each jaw leaves with its half of the bead, and the section turns to the player.
          float a=-partSide*(split*.42+open*(BEAD==2?.62:0.)),b=-partSide*open*(BEAD==2?.70:1.05);
          mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a)),peel=mat2(cos(b),sin(b),-sin(b),cos(b));
          p.xy=turn*p.xy;n.xy=turn*n.xy;p.xz=peel*p.xz;n.xz=peel*n.xz;
          p.x+=partSide*.124*open;
          p=rotateQ(p,cutRotation);n=rotateQ(n,cutRotation);
        }
        #else
        else{
          float a=-partSide*(open*.55+split*.75);
          mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
          p.xy=turn*(p.xy-vec2(0.,-.018))+vec2(0.,-.018);n.xy=turn*n.xy;
          p+=apart*partSide*.130*open;
          p.y+=.045*open;
        }
        #endif
        fade=1.-smoothstep(.52,${SPLIT_END},split);
      }
      mat4 m=modelMatrix*instanceMatrix;vec4 w=m*vec4(p,1.);
      P=w.xyz;N=lookNormal(mat3(m),n);gl_Position=projectionMatrix*viewMatrix*w;
      // The eye from the note's centre in model axes: one value per note (the crystal's sparkle sits on it).
      vec3 toEye=cameraPosition-m[3].xyz;eyeModel=vec3(dot(toEye,m[0].xyz),dot(toEye,m[1].xyz),dot(toEye,m[2].xyz));
      axisX=normalize(mat3(m)*ax);axisY=normalize(mat3(m)*ay);
      projectedDepth=gl_Position.w/(projectionMatrix[1][1]*max(.00001,length(m[0].xyz)));
    }`,fragmentShader:`
    ${pbrGLSL}
    uniform float viewportHeight;varying float projectedDepth;varying vec3 P,N,local,axisX,axisY,eyeModel;varying vec4 paint;varying float finish,fade,piece,hood,spin;
    uniform vec3 mint,coral;uniform float seconds;
    uniform vec4 filamentPoints[${6*FILAMENTS}];uniform float filamentFlicker[${FILAMENTS}];
    ${studioGLSL}
    vec3 toWorld(vec3 d){vec3 az=cross(axisX,axisY);return normalize(d.x*axisX+d.y*axisY+d.z*az);}
    vec3 toModel(vec3 d){vec3 az=cross(axisX,axisY);return normalize(vec3(dot(d,axisX),dot(d,axisY),dot(d,az)));}
    // ---------- beads ----------
    // Every bead has a hot heart and a halo from the shared glow batch (notes.ts).
    // The structures inside it keep their colour contribution when averaged over a pixel.
    #if BEAD==0
    vec3 gelBead(vec3 tint,vec3 n,vec3 v,vec3 lv,float nv,float f,bool drop){
      vec3 o=local/max(.0001,length(local)),d=-lv;
      vec3 qs=o-d*dot(o,d);float thick=sqrt(max(0.,1.-dot(qs,qs)));
      // The light sits deep inside (in the open half under a cone). Through the soft body it spreads into a wide
      // glow around a small hot heart, while the skin stays dark and saturated: depth in any light.
      vec3 co=o-hood*vec3(0.,-.50,.16),qc=co-d*dot(co,d);float dc2=dot(qc,qc);
      vec3 lite=mix(tint,vec3(1.),.10);
      float lift=dot(n,vec3(-.4766,.8645,.3768));
      vec3 body=(tint*tint*.11+tint*.012)*(.60+.50*max(0.,lift));
      // Light gathers with the depth of jelly the eye looks through, around a soft, wide heart.
      body+=lite*(.16*thick*thick+exp(-dc2*1.5)*.48*(.35+.65*thick)+exp(-dc2*5.)*.80)+mix(tint,vec3(1.),.50)*exp(-dc2*13.)*.85;
      // Light that crosses the jelly gathers in a crescent on the side away from the key.
      body+=lite*smoothstep(.40,.92,1.-nv)*smoothstep(-.1,.6,-lift)*.42;
      // Two suspended bubbles at fixed depths parallax against the skin as the note turns.
      float bubbles=0.,footprint=.5*(length(dFdx(qs))+length(dFdy(qs)));
      if(!drop)for(int i=0;i<2;i++){
        float fi=float(i);vec3 b=vec3(-.30+.50*fi,-.40+.12*fi,.36-.08*fi),rel=b-o;
        vec3 q=rel-d*dot(rel,d);
        float dist=length(q),rr=.085-.03*fi;
        float outer=1.-smoothstep(rr-length(vec2(.014,.5*footprint)),rr+length(vec2(.014,.5*footprint)),dist);
        float inner=smoothstep(rr*.5,rr,dist);
        bubbles+=outer*(.30+.70*inner)*min(1.,3.14159265*rr*rr/max(footprint*footprint,1e-6));
      }
      vec3 c=body+mix(tint,vec3(1.),.55)*bubbles*.30;
      // Wet skin: a crisp softbox reflection riding the wobble and a hot pin-point of the sun.
      vec3 wn=drop?n:normalize(n+.085*vec3(sin(seconds*1.3+local.y*31.),0.,cos(seconds*1.5+local.z*29.))),wr=reflect(-v,wn);
      float wf=.04+.96*pow5(1.-max(0.,dot(wn,v)));
      c+=cards(wr,.02)*(.24+.82*wf)+reflectedSky(wr,.05)*(.05+.42*wf);
      float sun=dot(wr,lookKeyDirection);
      float pinW=length(vec2(.006,fwidth(sun)));
      float pin=smoothstep(1.-pinW,1.,sun)*.006/pinW;
      c+=lookKey*pin*2.8*(1.-.65*nightAmount);
      float meniscus=bell(nv-.30,.11043,fwidth(nv))*(1.-smoothstep(-.44,.64,lift));
      return c+mix(tint,vec3(1.),.35)*meniscus*.30+tint*.10*f;
    }
    #elif BEAD==1
    // Distance from the view ray (entry point o, direction d) to the segment a-b, and how deep along the ray.
    vec2 raySegment(vec3 o,vec3 d,vec3 a,vec3 b){
      vec3 u=b-a,w=o-a;float bu=dot(d,u),dw=dot(d,w),uu=max(1e-6,dot(u,u));
      float s=clamp((dot(u,w)-bu*dw)/max(1e-6,uu-bu*bu),0.,1.);
      vec3 q=a+u*s-o;float t=dot(q,d);
      return vec2(length(q-d*t),t);
    }
    // A bolt's cross-section: a bright core with a soft skirt (one division), dimmer the deeper it lies.
    float bolt(vec2 dt,float width,float px){
      float w=sqrt(width*width+px*px/12.);
      return width*w/(dt.x*dt.x+w*w)/(1.+.9*max(0.,dt.y));
    }
    vec3 plasmaBead(vec3 tint,vec3 n,vec3 v,vec3 lv,float nv,float px,float split){
      vec3 unit=local/max(.0001,length(local)),d=-lv;
      // Under a cone the nucleus sits in the open half, so it is never behind the rim.
      vec3 C=hood*vec3(${HOODED_NUCLEUS.join(',')}),w0=unit-C,q=w0-d*dot(w0,d);
      float dc2=dot(q,q),chord=max(0.,-2.*dot(unit,d)),depthC=dot(C-unit,d);
      vec3 hot=mix(tint,vec3(1.),.72);
      // Filaments are 3D bolts from the nucleus to the glass: two segments and a fork each, drawn by their
      // distance from the view ray, so they cross in depth and slide past each other as the note turns.
      float unitPx=px*${(1/CORE_RADIUS).toFixed(4)},cs=cos(spin*1.2),sn=sin(spin*1.2),filaments=0.;
      // Bolts are turned per note about the nucleus, in the plane facing the player, and shrink as it is cut.
      int base=hood>.5?${3*FILAMENTS}:0;float shrink=1.-.88*split;
      mat2 turn=mat2(cs,sn,-sn,cs)*shrink;
      for(int i=0;i<${FILAMENTS};i++){
        vec3 K=filamentPoints[base+3*i].xyz-C,E=filamentPoints[base+3*i+1].xyz-C,Fk=filamentPoints[base+3*i+2].xyz-C;
        K=C+vec3(turn*K.xy,K.z*shrink);E=C+vec3(turn*E.xy,E.z*shrink);Fk=C+vec3(turn*Fk.xy,Fk.z*shrink);
        vec2 s1=raySegment(unit,d,C,K),s2=raySegment(unit,d,K,E),s3=raySegment(unit,d,K,Fk);
        s1.y-=depthC;s2.y-=depthC;s3.y-=depthC;
        float line=bolt(s1,.040,unitPx)+bolt(s2,.030,unitPx)+.80*bolt(s3,.020,unitPx);
        filaments+=line*filamentFlicker[i];
      }
      vec3 interior=tint*tint*(.06+.10*chord)+tint*exp(-dc2*3.2)*.62+tint*exp(-dc2*20.)*.95+hot*exp(-dc2*90.)*3.4;
      interior+=mix(tint*1.6,hot*1.9,.50)*filaments*1.10;
      float F=.04+.96*pow5(1.-nv);
      vec3 r=reflect(-v,n);
      vec3 c=interior*(1.-F*.80)+(reflectedSky(r,.03)*.45+cards(r,.012)*.9)*(.025+F*.85);
      // The glass edge: a clean bright line just inside the silhouette.
      // The glass limb glows in the hand colour, melting into the halo outside it; a crisp line when close.
      return c+mix(tint,vec3(1.),.30)*(1.-smoothstep(.0,.42,nv))*.30+mix(tint,vec3(1.),.65)*(1.-smoothstep(0.,length(vec2(.12,fwidth(nv))),nv))*.12/length(vec2(.12,fwidth(nv)))*.40;
    }
    #else
    ${facetsGLSL}
    // The gem facet met first along unit model direction u (largest dot(u, d / h)), how close an edge is, an id
    // and the facet's brightness tier.
    void facet(vec3 u,out vec3 best,out vec3 runner,out float edge,out vec3 edgePlane,out vec2 tiers){
      float b1=-9.,b2=-9.;int i1=0,i2=0;
      for(int i=0;i<${FACETS};i++){
        float s=dot(u,facetPlane[i].xyz);
        if(s>b1){b2=b1;i2=i1;b1=s;i1=i;}else if(s>b2){b2=s;i2=i;}
      }
      vec4 p1=facetPlane[i1],p2=facetPlane[i2];
      best=normalize(p1.xyz);runner=normalize(p2.xyz);edge=b1-b2;edgePlane=p1.xyz-p2.xyz;tiers=vec2(p1.w,p2.w);
    }
    vec3 crystalPlane(vec3 tint,vec3 fn,vec3 fm,vec3 v,vec3 lv,float tier,float rayFootprint){
      if(dot(fn,v)<0.)fn=-fn;
      float nv=max(.001,dot(fn,v)),F=.06+.42*pow5(1.-nv);
      vec3 r=reflect(-v,fn),surface=reflectedSky(r,.02)*.35+cards(r,.008,rayFootprint)*1.9;
      vec3 t=refract(-lv,fm,.62),C=hood*vec3(0.,-.46,.16);
      vec3 w=C-fm*.93,qc=w-t*dot(w,t);float dc2=dot(qc,qc);
      float level=tier*(.22+exp(-dc2*2.6)*.75+exp(-dc2*11.)*.95);
      vec3 interior=tint*tint*.05+tint*level*.88+mix(tint,vec3(1.),.28)*max(0.,level-.70)*.70;
      return interior*(1.-F)+surface*F;
    }
    vec3 crystalBead(vec3 tint,vec3 v,vec3 lv,bool cap,bool drop){
      vec3 u=normalize(local+vec3(1e-6)),dm,dr,edgePlane;float edgeDist;vec2 tiers;
      facet(u,dm,dr,edgeDist,edgePlane,tiers);
      vec3 fn=cap||drop?normalize(cross(dFdx(P),dFdy(P))):toWorld(dm);
      float rayFootprint=length(fwidth(v));
      vec3 c=crystalPlane(tint,fn,cap?toModel(fn):dm,v,lv,cap?.62:tiers.x,rayFootprint);
      // Integrate radiance on either side of the facet boundary. A mixed normal
      // would change the directions of both reflections and refractions.
      float fw=abs(dot(dFdx(u),edgePlane))+abs(dot(dFdy(u),edgePlane));
      if(!cap&&!drop&&edgeDist<fw){
        float other=coverage(edgeDist,2.*fw);
        c=mix(c,crystalPlane(tint,toWorld(dr),dr,v,lv,tiers.y,rayFootprint),other);
      }
      float limb=max(0.,dot(u,lv));
      if(!cap&&!drop)c+=mix(tint,vec3(1.),.25)*(1.-smoothstep(0.,.40,limb))*.26;
      float edge=pipeW(edgeDist,.005,fw);
      float F=.06+.42*pow5(1.-abs(dot(fn,v)));
      if(!cap)c+=mix(tint,vec3(1.),.70)*(.30+.35*F)*edge;
      // A sparkle now and then: a four-point star on the side facing the eye, timed by the seed of the note.
      float slotT=seconds*.62+paint.y*13.7,slot=floor(slotT),phase=fract(slotT);
      float on=step(.30,fract(slot*.618034+paint.y*.5))*smoothstep(0.,.10,phase)*(1.-smoothstep(.16,.42,phase));
      if(on>0.&&!cap&&!drop){
        vec3 e=normalize(eyeModel),e1=normalize(cross(e,vec3(.13,1.,.07))),e2=cross(e,e1);
        float a=fract(slot*.381966+paint.y*.77)*6.2832,k=.25+.45*fract(slot*.707107+paint.y*.31);
        // On the side facing the eye and, under a cone, in the open half.
        vec3 S=normalize(e+vec3(0.,-.75,.0)*hood+(e1*cos(a)+e2*sin(a))*k*.7);
        vec3 right=toModel(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])),up=toModel(vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]));
        vec3 g=u-S;vec2 s2=vec2(dot(g,right),dot(g,up));
        vec2 fw=fwidth(s2);
        float star=bell(s2.x,.032,fw.x)*bell(s2.y,.032,fw.y)*2.2;
        star+=(bell(s2.y,.016,fw.y)*max(0.,1.-abs(s2.x)/.55)+bell(s2.x,.016,fw.x)*max(0.,1.-abs(s2.y)/.55))*1.3;
        c+=mix(vec3(1.),tint,.25)*star*on*(1.-.3*nightAmount)+mix(tint,vec3(1.),.5)*exp(-dot(s2,s2)*18.)*.5*on;
      }
      return c;
    }
    #endif
    #if BEAD!=2
    vec3 cutFace(vec3 tint,vec3 c,float f,float lift,float split){
      #if BEAD==0
        float radius=length(local.yz),vein=sin(radius*155.+2.4*sin(local.y*49.));
        float wet=exp(-pow((local.y+.33*local.z-.024)/.011,2.));
        float rim=1.-smoothstep(.001,.011,abs(local.x));
        vec3 cutLight=mix(tint*.47,vec3(.94,.99,.96),.13+.07*vein+.21*wet);
        return mix(c,cutLight,.67)*(1.+.24*lift)+mix(tint,vec3(1.),.41)*(.21*f+.22*rim);
      #else
        // Plasma core laid open: a white flash that falls back to the hand colour.
        float rr=length(local.yz)/.104;
        return mix(mix(tint,vec3(1.),.55)*(1.6*exp(-rr*rr*6.)+.35),vec3(1.35),1.-smoothstep(.0,.30,split));
      #endif
    }
    #endif
    // ---------- cones ----------
    #if SHELL==0
    void cone(inout vec3 c,vec3 n,vec3 v,vec3 r,float nv,vec3 tint,float seat,float theta,float rr){
      bool face=finish>1.5&&finish<2.5,bevel=finish>2.5&&finish<3.5,under=finish>3.5&&finish<4.5,channel=finish>4.5&&finish<5.5;
      float plate=seat<.027?0.:seat<.0804?1.:seat<.1253?2.:3.;
      float hammer=mottle(local*95.+plate*3.1)-.5;
      float brush=sineMean(rr*theta*2200.+2.*sin(seat*900.));
      // Anodised in the hand colour: the plates mirror the place, but never pass for a piece of it.
      vec3 anodised=mix(vec3(1.),tint*1.7,.80);
      vec3 base=vec3(.40,.415,.435)*(1.+.12*hammer)*anodised;
      float rough=.33+.05*plate-.06*float(plate>2.5)+.03*brush+.06*hammer,ao=1.;
      if(bevel){base=vec3(.66,.665,.67)*mix(vec3(1.),anodised,.55);rough=.13;}
      if(under){base=vec3(.10,.105,.115);rough=.48;ao=.42;}
      if(channel){base=vec3(.05,.055,.06);rough=.45;ao=.55;}
      // Staggered panel seams and one rivet per panel just above each plate's proud lower edge.
      float seam=0.,rivet=0.,seamLight=0.,rivetTop=0.;
      if(plate>.5&&face){
        float cell=theta*.95493+(plate==2.?.5:0.),arc=1.0472*rr;
        float fw=fwidth(cell),invArc=1./max(arc,.004);
        seam=stripe(cell+.5,.00075*invArc,fw);seamLight=stripe(cell+.5-.0011*invArc,.00035*invArc,fw);
        float bottom=plate==1.?.031:plate==2.?.0855:.1305;
        vec2 q=vec2((fract(cell)-.5)*arc,seat-bottom-.0045);
        rivet=discMean(q,.0021,.0003);
        rivetTop=discMean(q+vec2(.0006,.0006),.00055,.00055);
      }
      c=lit(base,n,r,nv,face?.66:1.,max(.08,rough),ao,1.);
      c=c*(1.-.62*seam)+vec3(.20,.21,.22)*seamLight;
      c=mix(c,c*.55+vec3(.06),rivet*.6)+vec3(.42,.43,.45)*rivetTop;
      // Worn edges: the bevels shine brighter where they meet the slit.
      if(bevel)c*=1.+.35*(1.-smoothstep(0.,.02,abs(local.x)-.0065));
      // The hand-coloured light line in the rim channel: steady, lit glass rather than a lamp.
      if(channel){float line=pipe(seat,.0011);c=mix(c,tint*1.25+vec3(.10),line)+tint*.20*(1.-line);}
    }
    #elif SHELL==1
    float segment(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
    // One carved rune in a cell: a stave and up to three branches, chosen by the cell's hash (Futhark-like).
    float rune(vec2 g,float h){
      float d=segment(g,vec2(0.,-.0105),vec2(0.,.0105));
      float k=floor(h*6.),s=fract(h*7.3)>.5?1.:-1.;
      if(k<1.){d=min(d,segment(g,vec2(0.,.0105),vec2(.0062*s,.0045)));d=min(d,segment(g,vec2(0.,.0105),vec2(-.0062*s,.0045)));}
      else if(k<2.){d=min(d,segment(g,vec2(0.,.0105),vec2(.0068*s,.0035)));d=min(d,segment(g,vec2(.0068*s,.0035),vec2(0.,-.0015)));}
      else if(k<3.){d=min(d,segment(g,vec2(0.,.004),vec2(.0062,.0105)));d=min(d,segment(g,vec2(0.,.004),vec2(-.0062,.0105)));}
      else if(k<4.){d=min(d,segment(g,vec2(-.0060*s,-.0050),vec2(.0060*s,.0050)));}
      else if(k<5.){d=min(d,segment(g,vec2(0.,.0060),vec2(.0068*s,.0105)));d=min(d,segment(g,vec2(0.,-.0005),vec2(.0068*s,.0050)));}
      else{d=min(d,segment(g,vec2(-.0055,.0040),vec2(.0055,-.0040)));d=min(d,segment(g,vec2(-.0055,-.0040),vec2(.0055,.0040)));}
      return d;
    }
    void cone(inout vec3 c,vec3 n,vec3 v,vec3 r,float nv,vec3 tint,float seat,float theta,float rr){
      bool band=finish>4.5&&finish<5.5,lipEdge=finish>2.5&&finish<3.5,inner=finish>3.5&&finish<4.5,face=finish>1.5&&finish<2.5;
      // The chipped triangles keep their own normal at every distance.
      vec3 hewn=normalize(cross(dFdx(P),dFdy(P)));if(dot(hewn,v)<0.)hewn=-hewn;
      vec3 sn=inner?n:normalize(mix(n,hewn,.60));
      vec3 sr=reflect(-v,sn);float snv=max(.001,dot(sn,v));
      // Basalt: two rotated sine mottles (no lattice), a mm-scale grain and pale mineral flecks.
      float broad=mottle(local*29.),mid=mottle(vec3(local.z-local.y,local.x+local.z,local.y-local.x)*87.+5.);
      vec3 grainUV=local*900.;
      float grain=hash3(floor(grainUV));
      float cells=length(fwidth(grainUV));
      float unresolved=smoothstep(.5,1.5,cells);
      vec3 base=mix(vec3(.016,.015,.016),vec3(.092,.084,.074),.60*broad+.40*mid)*mix(.70+.60*grain,1.,unresolved);
      // A uniform grain cell contributes 3.5% of a pale fleck after averaging.
      float fleck=mix(smoothstep(.94,.99,grain),.035,unresolved);
      // Honed patches (worn smooth by handling) against rough split faces: the roughness varies, not one sheen.
      float honed=smoothstep(.50,.68,broad)*(face||band?1.:.35);
      float rough=mix(.92,.30,honed),ao=inner?.40:1.;
      // Chipped edges: the lips and the slit edges break into paler fresh stone in irregular notches.
      float chip=lipEdge?smoothstep(.36,.52,mottle(local*150.+2.)):0.;
      // The band's carved borders break too.
      float border=min(seat-.003,.036-seat);
      if(band&&border<.003)chip=max(chip,(1.-smoothstep(.0015,.0030,border))*smoothstep(.40,.56,mottle(vec3(theta*40.,seat*60.,2.))));
      float slitD=abs(local.x)-.0065*clamp(rr/.045,0.,1.);
      if(slitD<.006)chip=max(chip,(1.-smoothstep(.0022,.0060,slitD))*smoothstep(.36,.58,mottle(vec3(seat*190.,theta*3.,1.7))));
      chip*=inner?0.:1.;
      base=mix(base,vec3(.20,.192,.180),chip*.85);rough=mix(rough,.96,chip);
      // Dust in the hollows and on upward faces of the rough stone.
      base=mix(base,vec3(.17,.16,.14),smoothstep(.25,.85,sn.y)*smoothstep(.40,.80,mid)*.40*(1.-honed));
      // Carved, lit grooves: a band of runes framed by two channels, and chevrons climbing each jaw to the tip.
      float floorLit=0.,wall=0.,frameLit=0.,spill=0.;
      float s=theta*rr,fw=fwidth(seat),su=fwidth(s);
      if(band){
        float cell=.0205,k=floor(s/cell);
        vec2 g=vec2((fract(s/cell)-.5)*cell,seat-.0195);
        float glyph=rune(g*vec2(1.08,1.),hash1(k*1.73+3.));
        float w=max(fw,su),ends=pipeW(g.y,.0105,w);
        // The stave plus branches average to their actual ink area over a rune cell.
        float unresolved=clamp((su-.5*cell)/cell,0.,1.);
        floorLit=mix(pipeW(glyph,.000806,w),.119*ends,unresolved);
        wall=mix(pipeW(glyph,.001495,w),.217*ends,unresolved);
        float frame=min(abs(seat-.0058),abs(seat-.0332));
        frameLit=pipeW(seat-.0058,.0006,fw)+pipeW(seat-.0332,.0006,fw);
        spill=max(mix(spillMean(glyph,w),.40*ends,unresolved),spillMean(frame,fw));
      }else if(face){
        float across=(abs(theta)-.80)*rr;
        float gate=pipeW(across,.0080,fwidth(across))*pipeW(seat-.1075,.0575,fw);
        float wave=(seat+abs(across)*1.25)/.0205,period=fwidth(wave);
        floorLit=stripe(wave,.00062/.0205,period)*gate;
        wall=stripe(wave,.00115/.0205,period)*gate;
        float d=(fract(wave)-.5)*.0205;
        spill=spillMean(d,period*.0205)*gate;
      }
      // Stone light: wrapped diffuse and a specular lobe that rough, unpolished faces mostly mask, so only the
      // honed patches carry a sheen (no plastic Fresnel all round the edges).
      float F=.04+.96*pow5(1.-snv),mask=mix(1.,.20,smoothstep(.45,.90,rough))*(1.-.3*fleck);
      // Matte stone does not need the place's probe: its blurred sky is the painted hemisphere, and the honed
      // patches catch the studio cards.
      vec3 spec=mix(lookGround*.21,lookSky*.85,smoothstep(-.28,.6,sr.y))*(1.-.36*rough)+cards(sr,rough)*(.55+.45*honed)*(1.-.5*rough);
      float aoG=ao*(1.-.70*max(wall-floorLit,0.));
      c=(base*wrappedIrradiance(sn)+spec*F*mask)*aoG+lookRim*pow(1.-snv,4.)*(.02+.20*nightAmount)*aoG;
      c+=vec3(.55,.5,.42)*fleck*smoothstep(.92,1.,dot(sr,KEY))*.9*studioTone;
      // The groove floors carry the hand colour as a steady glow that spills a little onto the stone.
      float glow=max(floorLit,frameLit*.85);
      c=mix(c,tint*1.25+vec3(.06),glow)+tint*spill*(band?.16:.10)*(1.-glow);
      if(lipEdge)c*=1.10;
    }
    #elif SHELL==2
    void cone(inout vec3 c,vec3 n,vec3 v,vec3 r,float nv,vec3 tint,float seat,float theta,float rr){
      bool body=finish>1.5&&finish<2.5,gold=finish>4.5&&finish<5.5,inner=finish>3.5&&finish<4.5;
      // A faint cool light along the silhouette keeps the black body apart from a night sky.
      float edgeCool=pow(1.-nv,3.)*(.10+.30*nightAmount);
      if(gold){
        float ek=seat*420.,engrave=stripe(ek,.12,fwidth(ek));
        vec3 au=vec3(1.,.74,.32);
        c=lit(au,n,r,nv,1.,.16+.12*engrave,1.-.35*engrave,1.9)+au*vec3(.09,.075,.05)*(1.+.8*nightAmount)*(1.-.4*engrave);
        c+=au*pow(1.-nv,2.)*(.10+.16*nightAmount);
        return;
      }
      if(!body){c=lit(vec3(.012,.010,.010),n,r,nv,0.,.5,inner?.35:.6,.4);return;}
      // Inlay in angular cells and height: two cut-strip bands at the rim, nine large rosettes with leaves, a
      // lozenge chain, and a strip under the ferrule. Bold enough to read across the room.
      float sw=fwidth(seat);
      float pearl=max(max(pipeW(seat-.0080,.0017,sw),pipeW(seat-.0150,.0009,sw)),pipeW(seat-.1400,.0012,sw));
      float inlay=pearl*.13;
      float ang=theta*1.432394,k=floor(ang),ca=(fract(ang)-.5)*.69813*rr;
      vec2 fq=vec2(ca,seat-.058);
      float fr=length(fq),cx=fq.x/max(fr,1e-5),cx2=cx*cx;
      // A five-petal rosette: cos(5 theta) from the Chebyshev polynomial, no angle needed.
      float petal=cx*(16.*cx2*cx2-20.*cx2+5.),petals=.0205*(.58+.42*petal);
      float flower=contour(fr-petals);
      // Lacquer veins between the petals and a lacquer ring round the heart keep the flower legible.
      float fw=fwidth(fr),heart=coverage(fr-.005,fw),ring=pipeW(fr-.0068,.0008,fw);
      flower*=1.-.85*ring*(1.-heart);flower*=1.-.75*(1.-smoothstep(-.95,-.70,petal))*smoothstep(.008,.012,fr);
      // Two leaves on the vine between rosettes.
      float sg=ca<0.?-1.:1.;vec2 lq=vec2(ca-sg*.0262,seat-.064-.0038*sg);
      vec2 lr=mat2(.8,-.6,.6,.8)*lq*vec2(1.,sg);
      float leafD=length(lr*vec2(98.,230.));
      float leaf=contour(leafD-1.);
      float vine=pipe(seat-.058-.0085*sin(ca/.0349*1.5708),.0007)*(1.-smoothstep(.018,.022,fr));
      // Lozenges between the rosette row and the ferrule.
      float lzA=theta*2.864789,lz=(fract(lzA)-.5)*.34907*rr;
      float lzd=abs(lz)*150.+abs(seat-.104)*140.;
      float lzw=fwidth(lzd),lozenge=coverage(lzd-1.,lzw)-.8*coverage(lzd-.45,lzw);
      inlay+=flower*(.3+.7*hash1(k))+leaf*hash1(k+5.)*.8+lozenge*hash1(floor(lzA)+17.)+vine*.4;
      // When the angular cell itself is subpixel, integrate its cross-section at the current
      // height. The leaf, stem and rosette share one row; the lozenges have their own period.
      float row=seat-.058,cell=.69813*rr;
      float flowerShare=.024*sqrt(max(0.,1.-pow(row/.017,2.)));
      float leafShare=.014*sqrt(max(0.,1.-pow((seat-.064)/.007,2.)));
      float vineShare=pipeW(row,.0085,sw)*.0052;
      float lozengeShare=(max(0.,1.-abs(seat-.104)*140.)-.8*max(0.,.45-abs(seat-.104)*140.))*(2./150.);
      float avg=min(1.,(flowerShare+leafShare+vineShare)/max(.001,cell));
      float cellWidth=fwidth(ang),lozengeWidth=fwidth(lzA);
      float flowerRow=mix(max(max(flower,leaf),vine),avg,clamp(cellWidth-.5,0.,1.));
      float lozengeRow=mix(lozenge,min(1.,lozengeShare/max(.001,cell*.5)),clamp(lozengeWidth-.5,0.,1.));
      pearl=max(pearl,max(flowerRow,lozengeRow));
      // Deep black lacquer under a glassy coat: a near-black diffuse and one crisp reflection.
      float coat=.045+.955*pow5(1.-nv);
      vec3 sky=reflectedSky(r,.04),studio=cards(r,.018);
      vec3 lac=vec3(.008,.006,.006)*wrappedIrradiance(n)*.30+(sky*.32+studio*1.65)*coat;
      lac+=vec3(.030,.010,.006)*nv*nv*nv*(1.-nightAmount*.6)+vec3(.20)*smoothstep(.80,.97,dot(r,KEY))*coat*studioTone;
      // Mother-of-pearl: thin layered shell; its hue shifts with the viewing angle and per piece.
      float layerPhase=(theta*rr*.8+seat)*2600.;
      float layers=sineMeanAt(layerPhase+inlay*9.,layerPhase);
      float hue=fract(.62*nv+.36*dot(r,vec3(.35,.75,.55))+inlay*.45+.06*layers);
      vec3 irid=clamp(abs(fract(hue+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);
      vec3 nacre=mix(vec3(.82,.84,.86),irid,.62)*(.60+.38*max(0.,dot(n,lookKeyDirection))+.10*wrappedIrradiance(n).g);
      nacre+=studio*.10*coat+mix(irid,vec3(1.),.6)*smoothstep(.85,.99,dot(r,KEY))*.40;
      nacre*=mix(1.,.62,nightAmount);
      c=paintCoverage(lac,mix(lac,nacre,.95),pearl)+vec3(.30,.42,.62)*edgeCool;

    }
    #else
    // leaf: distance to the husk's edge, share of its length, angle from its midrib, tone of the husk.
    // On the cut section: skin radius, -, 1 for the flat face or 2 for the hollow.
    varying vec4 leaf;
    // The flesh laid open: pale walls, stacked chambers parted by thin floors, and the husks' layers at the skin.
    vec3 flesh(vec3 n,vec3 v,vec3 tint,float seat,float rr){
      float depth=leaf.x-rr,storey=seat/.0132,w=fwidth(storey);
      bool hollow=leaf.z>1.5;
      float floors=stripe(storey,.15,w);
      vec3 pale=vec3(1.,.92,.55),c=pale*(.42+.62*wrappedIrradiance(n))*mix(1.,.80,nightAmount);
      if(hollow){
        c=mix(c*vec3(.46,.42,.34)+tint*.14,c*1.05,floors);
      }else{
        float dw=fwidth(depth);
        float room=(1.-floors)*smoothstep(.0085,.0085+.004+dw,depth);
        c=mix(c,c*vec3(.58,.52,.40)+tint*.10,room);
        float layers=stripe(depth/.0030,.13,dw/.0030)*(1.-smoothstep(.0085,.0085+dw+.0005,depth));
        c=mix(c,vec3(.17,.17,.05)*(.4+.6*wrappedIrradiance(n)),layers*.75);
      }
      return c;
    }
    void cone(inout vec3 c,vec3 n,vec3 v,vec3 r,float nv,vec3 tint,float seat,float theta,float rr){
      bool face=finish>1.5&&finish<2.5,inner=finish>3.5&&finish<4.5,gap=finish>4.5&&finish<5.5;
      if(inner){c=flesh(n,v,tint,seat,rr);return;}
      float e=leaf.x,along=leaf.y,few=fwidth(e),px=fwidth(seat);
      if(gap){
        // Light from inside spills out from under the husk's edge and dies away over the one below.
        float g=exp(min(0.,e)/.0009);
        c=vec3(.030,.026,.012)*wrappedIrradiance(n)+tint*(.08+1.05*g)+vec3(.10)*g*g;
        return;
      }
      // Older husks low on the shoot are brown, the young ones olive; each has its own tone. The hand's colour
      // stains them, so a left shoot leans green and a right one russet.
      vec3 stain=mix(vec3(1.),tint*1.7,.20);
      float age=smoothstep(.2,.8,.62-seat*3.2+1.1*(leaf.w-.5)+.36*(paint.x-.5));
      vec3 base=mix(vec3(.125,.200,.022),vec3(.280,.105,.020),age);
      float rib=leaf.z*30.,ribW=fwidth(rib);
      // The free target's band is a plain strip of the same bamboo.
      float groove=0.,pale=0.,fleck=0.,rough=.44,foot=1.-step(.25,along);
      vec3 bn=n,round=toWorld(normalize(vec3(local.z,0.,-local.x)+vec3(1e-5)));
      if(face){
        // Lengthwise ribs run together toward the tip. Their slope tips the silky highlight.
        // Every fourth one is a stout vein.
        groove=.65*stripe(rib,.12,ribW)+.55*stripe(rib*.25,.045,ribW*.25);
        float phase=rib*6.2831853,slope=sineMeanAt(phase,phase);
        float roll=(1.-smoothstep(0.,.0065,e))*sign(leaf.z);
        bn=normalize(n+round*(.17*slope+.42*roll));
        // Paler and greener where the husk wraps the shoot, darker toward its leaf tip.
        base=mix(base,mix(vec3(.500,.560,.130),vec3(.640,.370,.110),age),.85*(1.-smoothstep(.0,.62,along)));
        base=mix(base,vec3(.120,.040,.040),.60*smoothstep(.62,.98,along)*smoothstep(.002,.010,e));
        // Purple-brown flecks gather near the tip: short dashes along the ribs.
        vec2 q=vec2(rib*.5,seat*105.+leaf.w*17.),cellW=fwidth(q);
        float share=.62*smoothstep(.40,.92,along),far=smoothstep(.45,1.1,max(cellW.x,cellW.y));
        float h=hash3(vec3(floor(q),floor(leaf.w*97.)));
        vec2 d=(fract(q)-.5)*vec2(1.,.62);
        float dash=(1.-smoothstep(.10+.16*fract(h*37.),.30+cellW.x,length(d)))*step(1.-share,h);
        fleck=mix(dash,share*.22,far);
        // The fibrous edge: pale, and frayed rib by rib.
        float fray=.0030+.0026*mix(hash1(floor(rib*1.5)+floor(leaf.w*31.)*7.),.5,smoothstep(.4,1.,ribW*1.5));
        pale=1.-smoothstep(fray-.0012-few,fray+.0004+few,e);
      }else{
        // The cut node at the foot: a pale ring with its row of root buds.
        base=vec3(.56,.45,.19);rough=.55;
        float a=theta*3.8197,arc=.2618*rr;
        fleck=foot*.85*discMean(vec2((fract(a)-.5)*arc,seat+.0105),.0034,.0007);
        pale=foot*pipeW(seat+.0175,.0016,px)*.6;
      }
      base*=stain;
      base=mix(base,base*.42,groove*.75);
      base=mix(base,vec3(.115,.040,.050),fleck*.80);
      base=mix(base,vec3(.62,.53,.29)*mix(vec3(1.),stain,.35),pale*.85);
      // A dry, silky sheen: the painted sky and one broad card, no wet reflection.
      vec3 sr=reflect(-v,bn);float bnv=max(.001,dot(bn,v)),F=.045+.40*pow5(1.-bnv);
      vec3 sky=mix(lookGround*.21,lookSky*.85,smoothstep(-.28,.6,sr.y));
      float ao=face?mix(.86,1.,smoothstep(0.,.12,along)):.95;
      c=(base*wrappedIrradiance(bn)*1.12+sky*F)*ao+cards(sr,rough)*(.035+F*.8)*(1.-.5*pale);
      c+=lookRim*pow(1.-bnv,4.)*(.02+.20*nightAmount);
      // The simpler distant meshes have no groove above the foot ring: its light is painted on.
      float line=face?pipeW(e,.0011,few):foot*pipeW(seat+.0045,.0014,px);
      if(face){
        // Lit from inside: the thin edge glows and the hand's colour soaks a little way into the husk.
        c+=tint*(.02+.20*exp(-max(0.,e)/.0060))*(1.-.4*groove);
        // Far away the upper half turns to the hand's colour: an arrowhead for the way to cut.
        c=mix(c,tint*(.62+.38*wrappedIrradiance(n)),smoothstep(.0035,.0100,px)*.62*smoothstep(.055,.140,seat));
      }
      c=mix(c,tint*1.22+vec3(.10),line);
    }
    #endif
    void main(){
      if(fade<.008)discard;
      vec3 n=normalize(N),v=normalize(cameraPosition-P),r=reflect(-v,n);
      float nv=max(0.,dot(n,v)),f=pow(1.-nv,2.6);
      float px=2.*projectedDepth/viewportHeight;
      studioTone=mix(vec3(1.),vec3(.30,.34,.40),nightAmount);
      vec3 tint=mix(mint,coral,paint.x),c;
      if(finish<1.5){
        bool drop=piece==0.,cap=finish>.5;
        // Inside the cone the bead's light fills the slit: one bright line in the hand colour from the open side
        // to the tip. It is the cut to make, and it reads from far away. No bead shading is needed there.
        float covered=hood*smoothstep(-.026,-.017,local.y+.12*local.z)*(1.-step(.001,paint.z));
        vec3 seamLight=mix(tint,vec3(1.),.34)*1.22;
        if(covered>.999){gl_FragColor=vec4(seamLight,fade);${lookFinish}return;}
        vec3 lv=toModel(v);
        float lift=dot(n,vec3(-.4766,.8645,.3768));
        #if BEAD==0
          c=gelBead(tint,n,v,lv,nv,f,drop);
          if(cap)c=cutFace(tint,c,f,lift,paint.z);
        #elif BEAD==1
          if(drop)c=mix(tint,vec3(1.),.72)*1.6;
          else if(cap)c=cutFace(tint,vec3(0.),f,lift,paint.z);
          else c=plasmaBead(tint,n,v,lv,nv,px,paint.z);
          c=mix(c,vec3(1.3),(1.-smoothstep(.0,.22,paint.z))*step(.001,paint.z));
        #else
          c=crystalBead(tint,v,lv,cap,drop);
        #endif
        c=mix(c,seamLight,covered);
        // The fresh cut is white-hot and cools to the hand colour within 80 ms.
        if(cap){float heat=exp(-9.*paint.z);c=mix(c,mix(tint,vec3(1.),.52)*1.55,.86*heat);}
      }else{
        float theta=atan(local.x,local.z+.000001);
        float seat=local.y+.12*local.z;
        if(finish>5.5){
          vec3 base=vec3(.20,.239,.265);float rough=.27,metal=.96;
          if(finish<6.5){
            float cut=sin(local.y*480.+theta*3.);
            float gripDetail=1.-smoothstep(.36,2.,fwidth(local.y)*480.);
            base=vec3(.032,.042,.046)*(.81+.33*cut*gripDetail);rough=.72;metal=.04;
          }
          float strip=exp(-pow((r.y+.63*r.x-.30)/(.055+rough*.23),2.));
          c=surfaceLight(base,n,v,metal,rough,.88)+base*(.11+metal*strip*.92);
          c+=base*(.24+.31*f)+vec3(.023,.026,.031)*f;
          if(finish>6.5&&finish<7.5)c=tint*(1.05+.29*nv);
        }else{
          float rr=length(local.xz);
          cone(c,n,v,r,max(.001,nv),tint,seat,theta,rr);
          bool outer=finish<3.5||finish>4.5;
          // The walls behind the slit carry the same light on to the tip, where the bead no longer reaches.
          if(!outer&&paint.z<=0.)c=mix(c,mix(tint,vec3(1.),.34)*1.22,1.-smoothstep(.012,.020,abs(local.x)));
          float gap=.0065*clamp(rr/.045,0.,1.);
          float edge=pipe(abs(local.x)-gap-.0028,.0017)*smoothstep(-.021,.005,seat)*float(outer);
          c=mix(c,tint*1.08,edge*.87);
          // A rim of the hand's light keeps the outline apart from any scenery, day or night.
          c+=tint*pow(1.-nv,2.4)*(.30+.12*nightAmount)*float(outer);
          c+=vec3(.98,.79,.48)*paint.w*(.35+.65*f);
        }
      }
      gl_FragColor=vec4(c,fade);${lookFinish}
    }`});
  const viewport=new T.Vector4();
  material.onBeforeRender=renderer=>{
    renderer.getCurrentViewport(viewport);uniforms.viewportHeight.value=Math.max(1,viewport.w);
  };
  return {material,uniforms,
    get style():Readonly<SwordStyle>{return style;},
    /** Advances the clock and the plasma filaments; called once per frame by SwordNotes.begin. */
    tick(seconds:number){uniforms.seconds.value=seconds;steerFilaments(seconds,filamentPaths,filamentFlicker,filamentPoints);},
    /** Switches every target, piece and hilt to another bead and cone (a cached program after `precompile`). */
    setStyle(next:Partial<SwordStyle>){
      const bead=next.bead??style.bead,shell=next.shell??style.shell;
      if(bead===style.bead&&shell===style.shell)return;
      style.bead=bead;style.shell=shell;material.defines=defines(style);material.needsUpdate=true;
    },
    /**
     * Compiles the twelve combinations (the same shaders with each pair of defines share the renderer's
     * program cache) without drawing them. Resolves once all are linked.
     */
    precompile(renderer:T.WebGLRenderer,camera:T.Camera){
      const scene=new T.Scene(),box=new T.BufferGeometry();
      box.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(9),3));
      for(const name of ['normal','posB','posC','nrmB','nrmC'])box.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(9),3));
      for(const name of ['posD','leafD'])box.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(12),4));
      box.setAttribute('nrmD',new T.Float32BufferAttribute(new Float32Array(9),3));
      for(const name of ['role','partSide'])box.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(3),1));
      box.setAttribute('state',new T.InstancedBufferAttribute(new Float32Array(4),4));
      box.setAttribute('cutRotation',new T.InstancedBufferAttribute(new Float32Array([0,0,0,1]),4));
      const variants:T.ShaderMaterial[]=[];
      for(const b of beadStyles)for(const s of shellStyles){
        const m=material.clone();m.uniforms=uniforms;m.defines=defines({bead:b,shell:s});
        const mesh=new T.InstancedMesh(box,m,1);mesh.frustumCulled=false;scene.add(mesh);variants.push(m);
      }
      const done=()=>{for(const m of variants)m.dispose();box.dispose();};
      return renderer.compileAsync(scene,camera).then(done,error=>{done();throw error;});
    },
  };
}
export type ArtFinish=ReturnType<typeof artFinish>;
