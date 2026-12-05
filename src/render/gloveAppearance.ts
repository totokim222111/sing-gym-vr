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

export function mechanicalGlove(hand:number,color:string,source:T.BufferGeometry){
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
    fragmentShader:`${pbrGLSL}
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
      }`,
  });
  return coatedMesh(geometry,material,'mechanical-fist');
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

