import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {getSceneLook,lightingUniforms,copyLighting,lookFinish} from './sceneLook';
import {pbrGLSL} from './pbr';

class StrikeCoating extends T.ShaderMaterial{
  get emissiveIntensity(){return this.uniforms.strike.value as number;}
  set emissiveIntensity(value:number){this.uniforms.strike.value=value;}
}

export class GloveCoating extends StrikeCoating{
  constructor(handColor:string){
    super({vertexColors:true,uniforms:{...lightingUniforms(),accent:{value:new T.Color(handColor)},strike:{value:0}},
      vertexShader:`uniform float nightAmount;attribute vec3 softNormal;varying vec3 world,n,local,localN;varying vec4 paint;
        void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;local=position;localN=normal;
        n=mat3(modelMatrix)*mix(normal,softNormal,nightAmount);paint=color;gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader:`${pbrGLSL}
      uniform float strike;uniform vec3 accent;varying vec3 world,n,local,localN;varying vec4 paint;
      void main(){
        bool pad=paint.g>.5,fabric=paint.b>.5,line=pad&&fabric;
        vec3 base=pad?vec3(.041,.056,.068):fabric?mix(vec3(.029,.048,.056),accent,.12):accent*.73;
        float rough=pad?.42:fabric?.74:.48;
        vec3 N=normalize(n),V=normalize(cameraPosition-world);
        vec2 uv=vec2(local.x+local.y*.48,local.z+local.y*.57)*2300.;
        vec2 footprint=fwidth(uv);
        float detail=1.-smoothstep(.6,2.6,max(footprint.x,footprint.y));
        float grain=sin(uv.x)*sin(uv.y)+.32*cos(dot(uv,vec2(1.7,-.64)));
        if(useProbe>.5){
          // Analytic micro-normal uses world-space screen tangents, so it follows grip rotation.
          vec3 dx=dFdx(world),dy=dFdy(world);
          N=normalize(N+detail*.023*(cos(uv.x)*normalize(dx+vec3(1e-8))+sin(uv.y)*normalize(dy+vec3(1e-8))));
          rough+=.045*grain*detail;base*=1.+(fabric?.085:.034)*grain*detail;
        }
        // Palm-side grip knit is continuous with the dyed leather.
        if(!pad&&!fabric){
          float palm=smoothstep(.22,.78,-normalize(localN).y);
          base*=1.-palm*(.09+.025*grain*detail);
          rough=mix(rough,.64,palm);
        }
        float reflectionGain=(!pad&&!fabric)?mix(1.,.30,nightAmount):1.;
        vec3 c=surfaceLight(base,N,V,.045,rough,paint.a,reflectionGain);
        if(nightAmount>.5){
          c*=.75;
          c+=nightHorizon*.115*reflectionGain*pow(1.-max(0.,dot(N,V)),3.)*smoothstep(-.5,.65,N.y);
        }
        if(line)c=accent*(1.48+.34*strike);
        c+=accent*strike*.37;gl_FragColor=vec4(c,1.);${lookFinish}
        if(nightAmount>.5&&!line&&strike<.01)gl_FragColor.rgb=reflectionShoulder(gl_FragColor.rgb);
      }`});
  }
}
// Smooth split normals only within a dyed panel. Keep the contrasting cuff and
// seams crisp and keep authored daytime normals intact. Geometry stays in grip space.
function smoothPanelNormals(geometry:T.BufferGeometry){
  if(!geometry.hasAttribute('normal'))geometry.computeVertexNormals();
  const p=geometry.getAttribute('position'),n=geometry.getAttribute('normal'),paint=geometry.getAttribute('color');
  const ids=new Uint32Array(p.count),groups=new Map<string,number>(),normals:T.Vector3[]=[],roles:number[]=[];
  const neighbours:Set<number>[]=[],v=new T.Vector3();
  for(let i=0;i<n.count;i++){
    const role=Number((paint?.getY(i)??0)>.5)+2*Number((paint?.getZ(i)??0)>.5);
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*20000)).join(',')+'/'+role;
    let id=groups.get(key);
    if(id===undefined){id=normals.length;groups.set(key,id);normals.push(new T.Vector3());neighbours.push(new Set());roles.push(role);}
    ids[i]=id;normals[id].add(v.fromBufferAttribute(n,i));
  }
  for(const normal of normals)normal.normalize();
  const index=geometry.index,corners=index?.count??p.count;
  for(let k=0;k+2<corners;k+=3){
    for(let corner=0;corner<3;corner++){
      const a=ids[index?.getX(k+corner)??k+corner],b=ids[index?.getX(k+(corner+1)%3)??k+(corner+1)%3];
      if(a===b||roles[a]!==roles[b]||normals[a].dot(normals[b])<.50)continue;
      neighbours[a].add(b);neighbours[b].add(a);
    }
  }
  // Two rings on the welded topology give both sides of a UV split the same
  // highlight without rounding over a stitch or moving the knuckle silhouette.
  let current=normals;
  for(let pass=0;pass<2;pass++)current=current.map((normal,i)=>{
    const sum=new T.Vector3();
    for(const j of neighbours[i])sum.add(current[j]);
    return sum.normalize().multiplyScalar(.85).add(normal).normalize();
  });
  const smooth=new Float32Array(n.count*3);
  for(let i=0;i<n.count;i++)current[ids[i]].toArray(smooth,i*3);
  geometry.setAttribute('softNormal',new T.BufferAttribute(smooth,3));
}
function gloveMesh(hand:number,color:string,geometry:T.BufferGeometry){
  geometry.computeBoundingBox();
  const bounds=geometry.boundingBox!,size=bounds.getSize(new T.Vector3());
  geometry.translate(-(bounds.min.x+bounds.max.x)/2,0,-bounds.min.z)
    .scale(.10/size.x,1,.115/size.z).translate(0,0,-.05);
  mirrorHand(geometry,hand);
  smoothPanelNormals(geometry);
  return coatedMesh(geometry,new GloveCoating(color),'fitted-sport-glove');
}

function mirrorHand(geometry:T.BufferGeometry,hand:number){
  if(hand===1){
    geometry.scale(-1,1,1);
    const idx=geometry.index!;
    for(let i=0;i<idx.count;i+=3){const b=idx.getX(i+1);idx.setX(i+1,idx.getX(i+2));idx.setX(i+2,b);}
  }
}

function coatedMesh<M extends StrikeCoating>(geometry:T.BufferGeometry,material:M,name:string){
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  mesh.onBeforeRender=(_r,scene)=>copyLighting(material.uniforms as ReturnType<typeof lightingUniforms>,getSceneLook(scene).lighting);
  return mesh;
}

function fittedHand(hand:number,color:string,source:T.BufferGeometry,name:string,fragmentShader:string){
  const geometry=source.clone();
  mirrorHand(geometry,hand);
  const material=new StrikeCoating({
    vertexColors:true,
    uniforms:{...lightingUniforms(),accent:{value:new T.Color(color)},strike:{value:0}},
    vertexShader:`varying vec3 world,n,local; varying vec4 paint;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;n=mat3(modelMatrix)*normal;local=position;paint=color;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader,
  });
  return coatedMesh(geometry,material,name);
}

export function mechanicalGlove(hand:number,color:string,source:T.BufferGeometry){
  return fittedHand(hand,color,source,'mechanical-fist',`${pbrGLSL}
      uniform float strike; uniform vec3 accent; varying vec3 world,n,local; varying vec4 paint;
      void main(){
        float role=dot(step(vec3(.5),paint.rgb),vec3(1.,2.,4.));
        vec3 base=vec3(.078,.095,.112);float metal=.68,rough=.45;
        if(role==1.){base=vec3(.19,.225,.25);metal=.74;}
        if(role==2.){base=vec3(.53,.57,.58);metal=.86;rough=.33;}
        if(role==3.){base=vec3(.022,.029,.033);metal=.035;rough=.78;}
        if(role==4.||role==5.){base=accent*.64;metal=.63;rough=.37;}
        bool liner=role==6.;
        if(liner){base=vec3(.008,.010,.012);metal=0.;rough=.91;}
        // Filter the brushed finish as soon as a pixel spans a machining mark.
        float tool=(local.z+.29*local.x)*8300.;
        rough+=.036*sin(tool)*(1.-smoothstep(.5,2.5,fwidth(tool)))*metal;
        vec3 lit=surfaceLight(base,normalize(n),normalize(cameraPosition-world),metal,rough,paint.a,liner?.06:1.);
        vec3 N=normalize(n),V=normalize(cameraPosition-world);
        float darkness=max(landscapeAmount,1.-smoothstep(.045,.28,dot(lookSky,vec3(.2126,.7152,.0722))));
        float rim=pow(1.-abs(dot(N,V)),2.);
        lit+=darkness*(base*(.18+.19*max(N.y,0.))+vec3(.05,.067,.089)*rim)*paint.a;
        if(role==5.)lit+=accent*(.66+.65*darkness+3.8*strike);
        if(role==7.){
          float fade=smoothstep(.155,.166,local.z);
          lit=mix(vec3(.040,.052,.063),vec3(.012,.016,.020),fade)*(.65+.35*rim);
          // Coverage fade keeps this short sleeve in the opaque, single-draw hand.
          if(fract(dot(floor(gl_FragCoord.xy),vec2(.754877,.56984)))<fade*fade)discard;
        }
        float nose=1.-smoothstep(-.032,.018,local.z);
        if(!liner)lit+=accent*strike*(.045+.55*nose);
        gl_FragColor=vec4(lit,1.);${lookFinish}
      }`);
}

// Height fields in metres, turned into a normal with screen derivatives. `detail` fades a pattern
// of the given frequency (radians per mm) before its period reaches two pixels, so a moving hand
// never shimmers. Every derivative is taken once, outside the branches on the coating role.
const reliefGLSL=`
  vec3 relief(vec3 N,float h){
    vec3 dx=dFdx(world),dy=dFdy(world),a=cross(dy,N),b=cross(N,dx);
    float det=dot(dx,a);
    return normalize(abs(det)*N-sign(det)*(dFdx(h)*a+dFdy(h)*b));
  }
  float detail(float frequency,float texel){return 1.-smoothstep(.7,2.4,frequency*texel);}`;

/** Padded boxing glove. Roles: leather, piping, cuff leather, strap, lining. */
export function boxingGlove(hand:number,color:string,source:T.BufferGeometry){
  return fittedHand(hand,color,source,'boxing-glove',`${pbrGLSL}
      uniform float strike; uniform vec3 accent; varying vec3 world,n,local; varying vec4 paint;
      ${reliefGLSL}
      void main(){
        float role=dot(step(vec3(.5),paint.rgb),vec3(1.,2.,4.));
        vec3 N=normalize(n),V=normalize(cameraPosition-world),mm=local*1000.;
        vec3 span=fwidth(mm);
        float texel=max(span.x,max(span.y,span.z)),turn=atan(mm.y,mm.x),ao=paint.a,rough=.36,h=0.;
        vec3 base=accent*.58;
        if(role==1.||role==3.){
          // Pebbled grain, then the long creases where the hand folds against the cuff.
          vec2 g=vec2(mm.x+mm.y*.62,mm.z-mm.y*.48)*2.6;
          g+=1.1*sin(g.yx*.37+vec2(0.,1.7));
          float grain=smoothstep(-1.3,.9,sin(g.x)+sin(.5*g.x+.866*g.y)+sin(.5*g.x-.866*g.y+2.));
          h=.000045*grain*detail(4.,texel);
          float fold=exp(-pow((mm.z-40.)/12.,2.))*step(role,1.5);
          float crease=sin(mm.z*.92+2.1*sin(turn*3.)+1.2*sin(turn*7.+1.));
          h+=.00042*fold*crease;
          base*=1.-.16*fold*(1.-smoothstep(-.9,.1,crease));
          rough+=.06*(1.-grain)*detail(3.,texel);
          if(role==3.){base*=.80;rough=.46;}
        }else if(role==2.){base=vec3(.66,.63,.55);rough=.50;}
        else if(role==4.){
          // Webbing with two rows of thread in the hand colour.
          base=vec3(.028,.040,.052);rough=.70;
          h=.00005*sin(mm.z*3.6)*detail(3.6,texel);
          float row=min(abs(mm.z-67.6),abs(mm.z-94.4)),along=turn*18.;
          float thread=(1.-smoothstep(.55,.80+texel,row))*mix(.62,smoothstep(-.35,.1,sin(along)),detail(.45,texel));
          base=mix(base,accent*.85,thread);
        }else{base=mix(vec3(.030,.038,.046),accent,.07);rough=.92;}
        N=relief(N,h);
        vec3 lit=surfaceLight(base,N,V,role==5.?0.:.03,rough,ao,role==5.?.1:1.);
        float dark=max(landscapeAmount,1.-smoothstep(.045,.28,dot(lookSky,vec3(.2126,.7152,.0722))));
        float rim=pow(1.-abs(dot(N,V)),3.);
        lit+=dark*(base*(.22+.20*max(N.y,0.))+lookRim*rim*.05)*ao;
        float nose=1.-smoothstep(-.036,.040,local.z);
        if(role!=5.)lit+=accent*strike*(.10+.52*nose);
        gl_FragColor=vec4(lit,1.);${lookFinish}
      }`);
}
/** Plate gauntlet. Roles: plate, polished edge, leather, inlay, dark plate, lining, engraved band. */
export function gauntletGlove(hand:number,color:string,source:T.BufferGeometry){
  return fittedHand(hand,color,source,'steel-gauntlet',`${pbrGLSL}
      uniform float strike; uniform vec3 accent; varying vec3 world,n,local; varying vec4 paint;
      ${reliefGLSL}
      void main(){
        float role=dot(step(vec3(.5),paint.rgb),vec3(1.,2.,4.));
        vec3 N=normalize(n),V=normalize(cameraPosition-world),mm=local*1000.;
        vec3 span=fwidth(mm);
        float texel=max(span.x,max(span.y,span.z)),turn=atan(mm.y,mm.x),ao=paint.a,h=0.,glow=0.;
        vec3 base=vec3(.40,.44,.48);float metal=.90,rough=.34;
        if(role==2.){base=vec3(.66,.69,.71);rough=.22;}
        else if(role==3.){
          base=vec3(.105,.066,.044);metal=0.;rough=.66;
          float grain=sin(mm.x*2.1+sin(mm.z*1.7))*sin(mm.z*2.3+mm.y*1.9);h=.00004*grain*detail(3.,texel);
        }else if(role==4.){base=vec3(.020,.024,.028);metal=.4;rough=.6;glow=1.;}
        else if(role==5.){base=vec3(.15,.17,.19);rough=.42;}
        else if(role==6.){base=mix(vec3(.060,.052,.050),accent,.10);metal=0.;rough=.9;float quilt=sin(turn*8.);h=.0009*quilt*quilt*smoothstep(18.,30.,length(mm.xy));}
        if(role==1.||role==7.){
          // Planished steel: broad, shallow hammer marks that only bend the highlight.
          vec2 p=vec2(mm.x+.4*mm.y,mm.z+.5*mm.y)*.62;
          h=.00005*(sin(p.x+1.4*sin(p.y*.8))+sin(p.y*1.1+1.2*sin(p.x*.9)));
          rough+=.05*sin((mm.z+.2*mm.x)*7.)*detail(7.,texel);
        }
        // Two crossing waves with a bead in every loop, cut into a darkened band. Select it by weight:
        // Direct3D drivers dropped this block when it sat in a branch.
        float band=step(6.5,role),bell=step(90.,mm.z),lead=4.*pow(max(.001,sin(turn)),8.)*step(mm.z,64.8);
        float v=mix((mm.z-64.8+lead)/3.1,(mm.z-112.2)/3.7,bell),wave=sin(turn*mix(8.,11.,bell)),aa=.27*texel+.03;
        float inlay=1.-smoothstep(.13,.13+aa,min(abs(v-.62*wave),abs(v+.62*wave)));
        inlay=max(inlay,1.-smoothstep(.20,.20+aa,length(vec2(v,1.9-1.9*abs(wave)))));
        inlay*=band*(1.-smoothstep(.95,1.05,abs(v)));
        glow=max(glow,inlay);
        base=mix(base,mix(base*.42,vec3(.02),inlay),band);rough=mix(rough,.5,band);
        N=relief(N,h);
        vec3 lit=surfaceLight(base,N,V,metal,rough,ao,role==6.?.12:1.);
        float dark=max(landscapeAmount,1.-smoothstep(.045,.28,dot(lookSky,vec3(.2126,.7152,.0722))));
        // Maps without a reflection probe still need a horizon in the metal.
        vec3 R=reflect(-V,N);
        float horizon=smoothstep(-.10,.06,R.y)*(1.-smoothstep(.10,.75,R.y));
        lit+=metal*base*lookSky*horizon*(.30+.75*dark)*ao*step(role,5.5);
        float rim=pow(1.-abs(dot(N,V)),2.5);
        lit+=dark*(base*(.26+.34*max(N.y,0.))+vec3(.09,.115,.145)*rim)*ao;
        lit+=accent*glow*(.62+.55*dark+3.4*strike);
        float nose=1.-smoothstep(-.034,.030,local.z);
        if(role!=6.)lit+=accent*strike*(.06+.50*nose);
        gl_FragColor=vec4(lit,1.);${lookFinish}
      }`);
}
export function bakedGlove(hand:number,color:string,geometry:T.BufferGeometry){return gloveMesh(hand,color,geometry.clone());}

/** Lightweight fitted glove for the procedural art setting and asynchronous asset loading. */
export function sculptGlove(hand:number,color:string){
  const pieces:T.BufferGeometry[]=[];
  function pad(x:number,y:number,z:number,w:number,h:number,d:number,role:number,angle=0){
    const g=new T.SphereGeometry(1,12,8).scale(w,h,d).rotateZ(angle).translate(x,y,z);
    const n=g.attributes.position.count,rgba=new Float32Array(n*4);
    for(let i=0;i<n;i++)rgba.set([+(role===0),+(role===1||role===3),+(role>=2),.89+.1*g.attributes.normal.getY(i)],i*4);
    g.setAttribute('color',new T.BufferAttribute(rgba,4));pieces.push(g);
  }
  pad(-.001,.002,-.002,.039,.035,.044,0);
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.019,tip=.004*Math.abs(i-1.5);
    pad(x,-.005,-.035+tip,.010,.029,.016,0);
    pad(x,.014,-.034+tip,.0095,.019,.017,1);
    pad(x,-.023,-.016+tip,.010,.013,.022,0);
  }
  pad(.025,-.015,-.005,.014,.024,.023,0,.53);
  pad(.016,-.026,-.030,.021,.011,.013,0,.29);
  pad(.0,.001,.035,.028,.024,.020,2);
  pad(0,.001,.036,.029,.025,.011,1);
  pad(0,.001,.040,.0292,.0252,.002,3);
  const geometry=mergeGeometries(pieces);for(const g of pieces)g.dispose();
  geometry.computeBoundingBox();const b=geometry.boundingBox!,size=b.getSize(new T.Vector3());
  geometry.translate(-b.min.x,-b.min.y,-b.min.z).scale(.09/size.x,.085/size.y,.105/size.z).translate(-.045,-.0425,-.05);
  return gloveMesh(hand,color,geometry);
}

