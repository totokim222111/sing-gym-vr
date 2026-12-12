import * as T from 'three';
import {walkway} from './daylightMasonry';
import {routeProps} from './route';
import type {Placement} from './route';
import type {EnvironmentSettings} from '../types';

const stoneFinish = `
  vec2 st=p+vec2(.63,.8)*vWorld.y;
  float angle=id*2.39996;
  mat2 rotation=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
  vec2 q=rotation*st+vec2(id*.31,id*.77);
  float grain=scan(q*.81), grit=scan(q*3.57+.43);
  float weather=scan(st*.18+vec2(.19,.52));
  float lamina=scan(q*vec2(.28,1.06)+vec2(.37,.84));
  float pores=smoothstep(.33,.71,grit)*(1.-smoothstep(.045,.17,length(fwidth(q))));
  float salt=smoothstep(.40,.68,grain*.66+lamina*.34);
  vec3 col=base*(.64+.36*weather+.31*lamina+.19*grain)*(1.04-.19*pores);
  col*=mix(vec3(.82,.74,.63),vec3(1.13,1.10,1.01),fract(id*.721));
  col=mix(col,vec3(.44,.36,.25),salt*.24);
  col*=blockData.y;
`;

const harborFinish = `
  float wetEdge=smoothstep(2.68,5.73,abs(p.x+.6*sin(p.y*.23)));
  float damp=smoothstep(.36,.62,weather*.62+lamina*.38)*(.40+.60*wetEdge);
  col*=mix(vec3(1.),vec3(.50,.55,.59),damp*.72);
  float pale=worn*salt;
  col+=vec3(.10,.069,.034)*pale;
`;

const bridgeFinish = `
  float outer=abs(p.x);
  float court=step(-5.2,p.y);
  float border=mix(2.98,4.24,court);
  float stripe=abs(outer-border);
  float rim=stroke(abs(stripe-.15),.015)+stroke(abs(stripe-.207),.013);
  float key=abs(abs(fract(p.y*.91+.5)-.5)*.51+stripe-.129);
  float pattern=stroke(key,.014)*(1.-smoothstep(.125,.16,stripe));
  col=mix(col,vec3(.19,.14,.071)*(.55+.55*grain),min(.88,rim*.67+pattern*.75));
  float growth=smoothstep(.36,.68,weather*.47+grain*.39+grit*.14);
  float moss=smoothstep(border-.45,border+.49,outer)*growth*(.64+.36*worn);
  col=mix(col,vec3(.082,.123,.041)*(.59+.88*lamina),moss*.79);
  float lane=1.-smoothstep(1.79,2.58,outer);
  col*=mix(vec3(1.),vec3(.82,.80,.73),lane);
  col+=worn*salt*vec3(.051,.039,.019);
`;

const timberFinish = `
  vec2 st=p+vec2(.63,.8)*vWorld.y;
  vec2 q=st*vec2(.29,3.10)+vec2(id*.31,id*.77);
  float grain=scan(q), weather=scan(st*vec2(.21,.098)+vec2(id*.13,3.2));
  vec3 ash=vec3(.83,.78,.68), honey=vec3(1.11,1.02,.84);
  vec3 oak=vec3(.94,.87,.77), umber=vec3(.76,.66,.57);
  float tone=floor(fract(id*.721)*4.);
  vec3 stain=tone<1.?ash:tone<2.?honey:tone<3.?oak:umber;
  float fiber=sin(53.*st.y+id+2.1*sin(st.x*1.4+id)+1.6*sin(st.y*9.-st.x*.29));
  vec3 col=base*stain*(.68+.36*grain+.19*weather+.047*fiber*(1.-smoothstep(.016,.073,fwidth(st.y))))*blockData.y;
  float seam=min(blockData.w,brickSpan.y-blockData.w);
  float ends=min(blockData.z,brickSpan.x-blockData.z);
  col*=mix(.64,1.,smoothstep(.004,.031,min(seam,ends)));
  float knotX=(blockData.z-fract(id*.339)*brickSpan.x)*13.;
  float knotZ=(blockData.w-brickSpan.y*.49)*67.;
  float knot=exp(-knotX*knotX-knotZ*knotZ)*smoothstep(.45,.86,fract(id*.61));
  col*=1.-.32*knot;
  float width=brickSpan.x;
  float head=mix(.082,.147,fract(id*.412));
  float pinX=min(abs(blockData.z-head),abs(width-blockData.z-head));
  float pinZ=abs(blockData.w-mix(.072,brickSpan.y-.083,step(.5,fract(id*.27))));
  float nail=length(vec2(pinX,pinZ));
  col*=1.-.48*stroke(nail,.015)*step(.18,fract(id*.913));
  col+=vec3(.046,.034,.020)*stroke(length(vec2(pinX-.006,pinZ+.006)),.005);
`;

export function finishedWalkway(id:string,settings:EnvironmentSettings,kind:'oak'|'granite'|'limestone'){
  const deck=walkway(id,settings,kind);
  const spans:number[]=[];
  function slab(...args:Parameters<typeof deck.slab>){
    const count=deck.slab(...args);
    for(let i=0;i<count;i++)spans.push(args[2],args[3]);
  }
  function block(...args:Parameters<typeof deck.block>){
    deck.block(...args);
    for(let i=0;i<args[0].length*3;i++)spans.push(0,0);
  }
  function build(){
    const part=deck.build();
    const {geometry,material}=part.object;
    geometry.setAttribute('stoneSpan',new T.Float32BufferAttribute(spans,2));
    const oak=kind==='oak',coast=kind==='granite';
    material.uniforms.base.value.set(oak?'#ae865b':coast?'#b7956c':'#a6a28a');
    material.vertexShader=material.vertexShader.replace('attribute vec4 stoneData;',
      'attribute vec4 stoneData;attribute vec2 stoneSpan;varying vec2 brickSpan;')
      .replace('blockData=stoneData;','blockData=stoneData;brickSpan=stoneSpan;');
    material.fragmentShader=material.fragmentShader.replace('varying vec4 blockData;',
      'varying vec4 blockData;varying vec2 brickSpan;')
      .replace(/vec2 st=vec2\(p\.x[\s\S]*?float r=length\(p\);/,
        (oak?timberFinish:stoneFinish+`
          float edge=min(min(blockData.z,brickSpan.x-blockData.z),min(blockData.w,brickSpan.y-blockData.w));
          float worn=(1.-smoothstep(.043,.112,edge))*step(.02,brickSpan.x);
        `+(coast?harborFinish:bridgeFinish))+'float r=length(p);')
      .replace('vec3 lit=paintedLight(col,n,normalize(cameraPosition-vWorld),1.,.032);',`
        vec3 lit=paintedLight(col,n,normalize(cameraPosition-vWorld),1.,.022);
        ${coast?'lit*=vec3(1.13,1.04,.91);':''}`)
      .replace('lit*=mix(vec3(1.),vec3(.45,.53,.62),shadow*smoothstep(-.24,.0,vWorld.y));',`
        lit*=mix(vec3(1.),vec3(${coast?'.42,.53,.64':oak?'.38,.49,.61':'.56,.65,.73'}),shadow*smoothstep(-.24,.0,vWorld.y));`);
    return part;
  }
  return {...deck,slab,block,build};
}

export function daylightProps(id:string,settings:EnvironmentSettings,places:Placement[],detailDistance:number,surface:ReturnType<typeof walkway>['surface']){
  const part=routeProps(id,settings,places,detailDistance,surface);
  const mesh=part.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  const mat=mesh.material;
  mat.vertexShader=mat.vertexShader.replace('varying vec2 response;','varying vec2 response;flat varying vec2 anchor;')
    .replace('base=color;','base=color;anchor=instanceMatrix[3].xz;');
  mat.fragmentShader=mat.fragmentShader.replace('varying vec2 response;','varying vec2 response;flat varying vec2 anchor;')
    .replace('vec2 tiled=fract(coords*.91)*.49+tile*.5+.005;',`
      float turn=fract(sin(dot(anchor,vec2(127.1,311.7)))*43758.5453)*6.2831853;
      float wood=step(.75,rough)*(1.-step(.87,rough));
      turn=mix(turn,sin(turn)*.29,wood);
      coords=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*coords;
      vec2 tiled=fract(coords*.91+vec2(turn*.63,turn*.91))*.49+tile*.5+.005;`)
    .replace('vec3 normalDetail=',`
      vec3 stoneBase=base;
      ${id==='isles'?`if(rough>.972){
        float angle=.27+turn*.10;
        vec2 section=vec2(local.x*.61+local.z*.76,local.y+local.x*.29);
        section=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*section;
        vec2 uv=section*vec2(1.14,2.5)+turn*.41;
        vec3 rock=textureGrad(surfaceAtlas,fract(uv)*.49+vec2(.005,.505),dFdx(uv)*.49,dFdy(uv)*.49).rgb;
        float shelves=smoothstep(.23,.71,rock.r*.67+grain.r*.33);
        vec3 soil=mix(base*vec3(.82,.82,.75),vec3(.34,.25,.16),shelves*.53);
        vec3 turf=base*(.77+.31*grain.g)+vec3(.049,.076,.008)*shelves;
        stoneBase=mix(soil,turf,smoothstep(.12,.37,local.y+.105*(rock.g-.5)));
      }`:''}
      vec3 normalDetail=`)
    .replace('vec3 pigment=base*','vec3 pigment=stoneBase*')
    .replace('gl_FragColor=vec4(aerial(mix(lit,base*1.25,response.y)),1.);',`
      vec3 lamp=mix(base,vec3(.30,.176,.063),.64);
      lamp*=min(1.,.205/max(.001,dot(lamp,vec3(.2126,.7152,.0722))));
      gl_FragColor=vec4(aerial(mix(lit,lamp,response.y)),1.);`);
  return part;
}
