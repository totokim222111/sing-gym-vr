import * as T from 'three';
import {HAND_COLORS} from '../../render/style';
import {pbrGLSL} from '../../render/pbr';
import {lightingUniforms,lookFinish} from '../../render/sceneLook';

export type DeckMaterial='hull'|'timber'|'stone';
/** Metres: piece width and length, column shift (below zero: random), groove, bevel, grain repeats a metre. Then metalness, roughness, relief and tone of the grain. */
const FLOORS:Record<DeckMaterial,{pieces:number[];joint:number[];finish:number[]}>={
  hull:{pieces:[.92,1.56,.5],joint:[.0034,.010,1.45],finish:[.42,.42,.20,.15]},
  timber:{pieces:[.176,2.16,-1],joint:[.0026,.008,.94],finish:[0,.55,.75,.62]},
  stone:{pieces:[.74,1.04,-1],joint:[.0048,.015,.86],finish:[0,.64,.85,.44]},
};

/** Flat top, chamfered lip and wall. Every ring has its own normals, so the lip catches the light as an edge. */
export function platformGeometry(radius:number,thickness=.35,segments=112){
  const lip=.018,position:number[]=[],normal:number[]=[],index:number[]=[];
  const ring=(r:number,y:number,nr:number,ny:number)=>{
    const first=position.length/3;
    for(let i=0;i<=segments;i++){
      const a=i/segments*Math.PI*2,x=Math.cos(a),z=Math.sin(a);
      position.push(r*x,y,r*z);normal.push(nr*x,ny,nr*z);
    }
    return first;
  };
  const band=(upper:number,lower:number)=>{for(let i=0;i<segments;i++)index.push(upper+i,upper+i+1,lower+i,lower+i,upper+i+1,lower+i+1);};
  const top=ring(radius-lip,0,0,1),centre=position.length/3;
  position.push(0,0,0);normal.push(0,1,0);
  for(let i=0;i<segments;i++)index.push(centre,top+i+1,top+i);
  band(ring(radius-lip,0,.7071,.7071),ring(radius,-lip,.7071,.7071));
  band(ring(radius,-lip,1,0),ring(radius,-thickness,1,0));
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  geometry.setIndex(index);return geometry;
}

/** One material for every venue: the floor kind is a uniform, so a map change never compiles a shader. */
export function deckSurface(radius:number,centreZ:number){
  const uniforms={
    ...lightingUniforms(),pigment:{value:new T.Color()},horizon:{value:new T.Color()},
    kind:{value:0},pieces:{value:new T.Vector3()},joint:{value:new T.Vector3()},surface:{value:new T.Vector4()},
    grain:{value:null as T.Texture|null},detail:{value:0},pulse:{value:0},radius:{value:radius},centreZ:{value:centreZ},
    impact:{value:[new T.Vector2(),new T.Vector2()]},impactTint:{value:HAND_COLORS.map(c=>new T.Color(c))},hitAge:{value:new T.Vector2(10,10)},
  };
  const maps=new Map<DeckMaterial,T.Texture>();
  let floor:DeckMaterial|undefined;
  const material=new T.ShaderMaterial({uniforms,toneMapped:false,
    vertexShader:`varying vec3 world,face;varying vec2 plan;
    void main(){plan=position.xz;face=normal;vec4 at=modelMatrix*vec4(position,1.);world=at.xyz;gl_Position=projectionMatrix*viewMatrix*at;}`,
    fragmentShader:`varying vec3 world,face;varying vec2 plan;
    uniform sampler2D grain;uniform vec3 horizon,pigment,impactTint[2],pieces,joint;uniform vec4 surface;
    uniform vec2 impact[2],hitAge;uniform float kind,detail,pulse,radius,centreZ;
    ${pbrGLSL}
    const float TRIM=.155,BORDER=.60,PAD=.60,INLAY=1.03,TAU=6.2831853;
    float dice(float n){return fract(sin(n*12.9898+4.1)*43758.5453);}
    // Lines and dots keep their weight below a pixel instead of flickering.
    float stroke(float d,float halfWidth,float px){return clamp((halfWidth-d)/px+.5,0.,1.)*min(1.,2.*halfWidth/px);}
    float reflectionFlash(vec2 delta,float age){
      if(age>.65)return 0.;
      float dist=length(delta*vec2(1.,.88))/.60;
      float splash=exp(-dist*dist/(.14+age*.9))+.19*exp(-42.*abs(dist-age*2.9));
      return 1.32*splash*exp(-age*8.);
    }
    void main(){
      vec3 v=normalize(cameraPosition-world);
      vec2 stance=plan+vec2(0.,centreZ),dx=dFdx(plan),dy=dFdy(plan);
      float r=length(plan),s=length(stance),edge=radius-r,px=max(.0004,max(length(dx),length(dy)));
      vec2 outward=plan/max(r,.001),away=stance/max(s,.001);
      vec2 u=vec2(0.,1.),w=vec2(1.,0.),uv,fall,id;
      vec3 base=pigment;
      float metal=surface.x,rough=surface.y,relief=surface.z,contrast=surface.w,d,fixings=1.,holes=0.;
      if(edge<BORDER){
        // Curved border plates between the trim and the floor.
        float turn=atan(plan.y,plan.x)/TAU,cell=turn*36.,at=fract(cell);
        u=vec2(-outward.y,outward.x);w=outward;id=vec2(floor(cell),91.);uv=vec2(turn*TAU*radius,r);
        float along=min(at,1.-at)*TAU*r/36.,across=min(edge-TRIM,BORDER-edge);
        d=min(along,across);fall=along<across?u*sign(at-.5):outward*(edge-TRIM<BORDER-edge?1.:-1.);
        if(kind!=1.)fixings=length(vec2(along-.052,abs(edge-.5*(TRIM+BORDER))-.135));
        base*=kind==1.?.66:.84;
        if(edge<TRIM){
          float part=fract(turn*12.);
          d=min(part,1.-part)*TAU*r/12.;fall=vec2(0.);fixings=1.;
          base=mix(pigment,vec3(dot(pigment,vec3(.33))),.45)*.92;metal=.62;rough=.36;relief=.35;contrast=.20;
        }
      }else if(s<INLAY){
        // The stance: a grip pad inside an engraved ring.
        float turn=atan(stance.x,-stance.y)/TAU;
        u=vec2(-away.y,away.x);w=away;uv=vec2(turn*TAU*.8,s);id=vec2(17.,s<PAD?3.:5.);
        d=min(abs(s-PAD),INLAY-s);fall=away*(s<PAD||INLAY-s<s-PAD?1.:-1.);
        if(s<PAD){
          vec2 grid=stance/vec2(.036,.0312);grid.x+=.5*mod(floor(grid.y),2.);
          vec2 knob=(fract(grid)-.5)*vec2(.036,.0312);float k=length(knob),near=min(1.,.007/px);
          base=mix(vec3(.021,.023,.027),pigment,.10)*(1.+.40*near*(1.-smoothstep(.0085,.0115,k)));
          if(PAD-s>.03){fall=knob/max(k,.0001);d=.5;}
          relief=near*smoothstep(.006,.010,k)*(1.-smoothstep(.010,.0125,k));
          metal=0.;rough=.80;contrast=0.;uv=stance;
        }else{
          float tick=abs(fract(turn*72.+.5)-.5)*TAU*s/72.,major=step(abs(fract(turn*12.+.5)-.5),.05);
          holes=stroke(tick,.0016+.0010*major,px)*step(INLAY-.052-.055*major,s)*step(s,INLAY-.022);
          base=mix(mix(pigment,vec3(dot(pigment,vec3(.33))),.35)*.70,horizon,.045);metal=.62;rough=.36;relief=.22;contrast=.16;
        }
      }else{
        float column=floor(stance.x/pieces.x+.5),shift=pieces.z>0.?pieces.z*mod(column,2.):dice(column+7.);
        vec2 cell=vec2(stance.x/pieces.x,stance.y/pieces.y+shift)+.5,at=fract(cell),near=min(at,1.-at)*pieces.xy;
        id=floor(cell);d=min(near.x,near.y);
        fall=near.x<near.y?vec2(sign(at.x-.5),0.):vec2(0.,sign(at.y-.5));
        if(kind==1.)holes=stroke(length(vec2(abs(at.x-.5)*pieces.x-.052,min(near.y-.034,abs(fract(stance.y/.54)-.5)*.54))),.0032,px)*.8;
        else{
          if(mod(id.x+id.y,2.)<.5){u=vec2(1.,0.);w=vec2(0.,1.);}
          if(kind==0.)fixings=length(near-.056);
        }
        uv=vec2(dot(stance,u),dot(stance,w));
        if(edge-BORDER<d){d=edge-BORDER;fall=outward;}
        if(s-INLAY<d){d=s-INLAY;fall=-away;}
      }
      // The footprint across the joint. A bevel narrower than a pixel or two averages out to a flat floor.
      float cross=max(.0004,abs(dot(fall,dx))+abs(dot(fall,dy))),span=edge<TRIM?px:cross;
      float seat=dice(id.x*3.17+id.y*17.7),near=smoothstep(.7,3.2,joint.y/span);
      vec3 cut=vec3(.5);
      if(detail>.5&&s>PAD){
        float tiles=joint.z;
        uv=uv*tiles+vec2(seat,dice(id.x*5.3+id.y*9.1));
        cut=textureGrad(grain,uv,vec2(dot(dx,u),dot(dx,w))*tiles,vec2(dot(dy,u),dot(dy,w))*tiles).rgb;
      }
      float tone=cut.b-.5,groove=max(0.,d-joint.x);
      vec3 c=base*(.84+.30*seat)*(1.+contrast*2.*tone);
      // Traffic polishes the arrises; dirt stays in the joints.
      float worn=near*exp(-groove/.010)*smoothstep(-.16,.24,tone)*(kind==1.?.22:.55);
      c+=worn*(base*.8+.012);
      float shut=stroke(d,joint.x,span),ao=1.-.40*exp(-groove/.020)*min(1.,.030/span);
      c*=(1.-.88*shut)*(1.-.72*holes);
      if(fixings<.03){
        float head=stroke(fixings,.0105,px);
        c=mix(c*(1.-.45*stroke(fixings,.0145,px)),base*1.25+.006,head)*(1.-.80*stroke(fixings,.0042,px));
      }
      vec2 tilt=fall*(s<PAD-.03?relief*.75:(1.-smoothstep(0.,joint.y,groove))*.62*near);
      if(s>PAD)tilt+=(u*(cut.r-.5)+w*(cut.g-.5))*relief*2.*min(1.,.006/px);
      vec3 n=normalize(face.y>.9?vec3(tilt.x,1.,tilt.y):face);
      if(face.y<.9){ao=mix(.42,1.,smoothstep(-.33,-.01,world.y));c=base*.8;}
      rough=clamp(rough-tone*.22+.20*shut-.06*worn,.2,.95);
      c=surfaceLight(max(c,vec3(.0016)),n,v,metal*(1.-shut),rough,ao*(1.-.6*shut));
      // Match the moonlit ground around the platform.
      float luma=dot(c,vec3(.2126,.7152,.0722));
      c=mix(c,mix(vec3(luma),c,.45)*(.52+.48*nightTint)*nightGain*.62,landscapeAmount);
      float top=smoothstep(.6,.9,face.y),lamp=abs(edge-TRIM),glow=.70+.06*pulse;
      c=mix(c,vec3(.002),stroke(lamp,.013,px)*.7*top);
      c+=horizon*top*(glow*stroke(lamp,.0065,px)+.10*exp(-lamp*26.)+.26*stroke(abs(s-PAD),.0030,px));
      // A small mark at the front of the stance keeps the player square to the lane.
      float point=max(abs(stance.x)-.030*(1.-(-stance.y-.775)/.075),max(.775+stance.y,-stance.y-.850));
      c+=horizon*.34*top*clamp(.5-point/px,0.,1.);
      c+=top*(1.30*impactTint[0]*reflectionFlash(stance-impact[0],hitAge.x)
             +.70*impactTint[1]*reflectionFlash(stance-impact[1],hitAge.y));
      gl_FragColor=vec4(c,1.);${lookFinish}
    }`});
  return {material,uniforms,
    /** Pick the floor. The grain of a kind loads on first use; until then the pieces are plain. */
    use(next:DeckMaterial,quality:'low'|'mid'|'high'){
      if(next!==floor){
        floor=next;const {pieces,joint,finish}=FLOORS[next];
        uniforms.kind.value=next==='hull'?0:next==='timber'?1:2;
        uniforms.pieces.value.fromArray(pieces);uniforms.joint.value.fromArray(joint);uniforms.surface.value.fromArray(finish);
        if(!maps.has(next)&&typeof document!=='undefined'){
          const map=new T.TextureLoader().load(new URL('assets/deck/'+next+'.webp',document.baseURI).href);
          map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;map.colorSpace=T.NoColorSpace;maps.set(next,map);
        }
        uniforms.grain.value=maps.get(next)??null;
      }
      uniforms.detail.value=Number(quality!=='low'&&!!(uniforms.grain.value?.image as {width?:number}|undefined)?.width);
    }};
}
