import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {assemble,color,finish,hullPlatesGLSL,imageAsset,motion,pairedRow,routeProps,seeded,vertexWorld} from '../kit';
import type {Motion,Placement} from '../kit';
import {lightingUniforms,paintedLightingGLSL} from '../../render/sceneLook';
import {lensSky} from './sky';
import {brushedAlloyGLSL} from './metal';
import {fixtureLight} from '../kit/fixtureLight';

export const meta={id:'horizon',title:'사건의 지평선',description:'강착 원반을 향해 뻗은 탐사선의 등쪽 갑판',thumb:'environments/horizon/thumb.webp'};
const direction=[-.24,.27,-1] as const;
const graphite='#303a46';
// Beyond the flight corridor the two sides of the spine rise towards the optical axis.
function floorAt(z:number){return -.22+Math.max(0,-z-28)*.094;}
const stations=[[36,12,0],[28,21,0],[11,20.5,0],[-4,17.2,0],[-18,11.5,0],[-28,8.55,0],
    [-35,8.45,2.65],[-48,8.3,2.65],[-98,6.1,2.65],[-133,.38,.10]];

function deckHeight(x:number,z:number){
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i];
    if(z>a[0]||z<b[0])continue;
    const t=(z-a[0])/(b[0]-a[0]),offset=Math.abs(x);
    if(offset<T.MathUtils.lerp(a[2],b[2],t)||offset>T.MathUtils.lerp(a[1],b[1],t))return;
    return floorAt(z);
  }
}
export const settings:EnvironmentSettings={
  lighting:{direction,key:'#ffdbad',sky:'#839ebf',ground:'#2c3549',rim:'#dfb98c',fog:'#0b1321',
    deck:{material:'hull',pigment:graphite,ring:'#657e8b'}},
  lights:{direction,ambient:'#394a66',tint:'#dfd7c9'},fog:{color:'#0b1321',near:84,far:340},
  exposure:1,probe:skyProbe('horizon'),floor:deckHeight,
};

function hull(){
  const pos:number[]=[],idx:number[]=[];
  // A sight slot between the raised bow fairings lets distant notes silhouette
  // against the shadow. Runway fittings remain on solid plating on either side.
  for(const side of [-1,1]){
    let previous=-1;
    for(const [z,w,gap] of stations){
      const y=floorAt(z),lip=Math.min(.44,(w-gap)*.18),start=pos.length/3;
      for(const [x,dy] of [[gap,-1.08],[gap,0],[w-lip,0],[w,-.34],[w-lip,-1.32]])pos.push(side*x,y+dy,z);
      if(previous>=0)for(let j=0;j<4;j++){
        // Skip the coplanar faces along the joined part of the centreline.
        if(j===0&&gap===0&&z>=-28)continue;
        const a=previous+j,b=start+j;
        if(side>0)idx.push(a,a+1,b,a+1,b+1,b);else idx.push(a,b,a+1,a+1,b,b+1);
      }
      previous=start;
    }
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setIndex(idx);geometry.computeVertexNormals();
  const {texture,ready}=imageAsset('environments/horizon/plating.webp');
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;
  const material=new T.ShaderMaterial({uniforms:{plating:{value:texture},pigment:color(graphite),...lightingUniforms(settings.lighting)},side:T.DoubleSide,vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld,vNormal;uniform sampler2D plating;
    uniform vec3 pigment;
    ${paintedLightingGLSL}${brushedAlloyGLSL}${hullPlatesGLSL}
    float inlay(float distanceToEdge,float width){return 1.-smoothstep(width,width+max(.001,fwidth(distanceToEdge)),distanceToEdge);}
    void main(){
      vec2 p=vWorld.xz,cell=hullPanels(p),tile=fract(cell);
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
      if(!gl_FrontFacing)n=-n;
      float brushed=dot(texture2D(plating,p*vec2(.24,.29)).rgb,vec3(.33));
      float serial=plateHash(floor(cell)+23.);
      vec2 edges=min(tile,1.-tile);
      float seam=min(edges.x,edges.y);
      vec3 coating=mix(vec3(.77,.84,1.12),vec3(1.24,1.13,.92),serial);
      vec3 base=hullPlating(p,pigment)*(.66+brushed*.86)*coating;
      base*=1.-inlay(seam,.011)*.58;
      base+=pigment*inlay(abs(seam-.025),.005)*(.12+.48*serial);
      float x=abs(p.x),downrange=-p.y;
      float hatch=max(abs(tile.x-.5)*1.3,abs(tile.y-.5));
      float bay=step(.66,plateHash(floor(cell)+7.))*smoothstep(4.,6.,x)*step(.45,n.y);
      base*=1.-bay*.66*inlay(hatch,.34);
      base+=pigment*bay*.83*inlay(abs(hatch-.35),.008);
      base*=1.-.43*bay*inlay(hatch,.26)*inlay(abs(fract(tile.y*10.)-.5),.16);
      float warmReflection=smoothstep(3.7,6.8,x);
      float shoulder=smoothstep(2.4,5.6,x);
      float bevel=inlay(abs(seam-.023),.006);
      float specular=mix(.045,.30+.70*bevel,shoulder);
      vec3 c=alloyLight(base,n,v,.31+.29*brushed+.14*serial,warmReflection,specular);
      float track=abs(x-3.00),along=fract((downrange+2.)/3.4);
      float lamp=mix(.68+.32*step(.04,along),smoothstep(.14,.18,along)*(1.-smoothstep(.66,.75,along)),smoothstep(12.,38.,downrange));
      float installed=smoothstep(3.0,5.2,downrange)*(1.-.85*smoothstep(24.,60.,downrange))*smoothstep(.70,.94,n.y);
      c*=1.-installed*.62*inlay(track,.073);
      c+=installed*lamp*(inlay(track,.023)*vec3(.137,.144,.207)+exp(-track*16.)*vec3(.022,.024,.041));
      float deckStripe=inlay(abs(x-10.3),.028)*step(.21,fract(p.y*.58))*(1.-smoothstep(11.,17.,downrange));
      c+=deckStripe*vec3(.045,.040,.028)*smoothstep(.65,.93,n.y);
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='tapered-panelled-keel';return {object,ready};
}

function dust(clock:Motion){
  const random=seeded(112),pos=[];
  for(let i=0;i<64;i++)pos.push((i%2?1:-1)*(6+random()*42),4+random()*15,-random()*60);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const mat=new T.ShaderMaterial({uniforms:{time:clock.time},depthWrite:false,transparent:true,
    vertexShader:`uniform float time;void main(){vec3 p=position;p.z=-22.-mod(-p.z+time*.16,60.);gl_PointSize=1.2;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`void main(){gl_FragColor=vec4(.15,.17,.19,.38);${finish}}`});
  const object=new T.Points(geo,mat);object.frustumCulled=false;return {object};
}
function furnishings(){
  const rng=seeded(278);
  const places:Placement[]=pairedRow(5,101,6,(d,s,i)=>{
    const z=-d+(rng()-.5)*1.12,y=floorAt(z);
    return [{model:i%2?'railBay':'junctionRail',x:s*(5.21+rng()*.21),y,z,yaw:s*.05,scale:.89+.14*rng(),contact:[.43,1.94]},
      ...(i%3===0?[{model:'pylon',x:s*5.64,y:floorAt(z+1.2),z:z+1.2,yaw:s*.18,scale:.9+rng()*.13,contact:[.65,.76] as const}]:[])];
  });
  places.push(...pairedRow(6,90,12,(d,s,i)=>{
    const scale=1+.051*Math.sin(i*2.30),z=-d+.81*Math.sin(i*1.81);
    return [{model:'arch',x:s*4.66*scale,y:floorAt(z),z,yaw:s<0?Math.PI:0,scale,contact:[.57,.57]}];
  }));
  places.push(...pairedRow(8,51,14,(d,s,i)=>{
    const z=-d+(rng()-.5)*2.;
    return [{model:i%2?'dish':'pod',x:s*((d<18?7.6:6.85)+rng()*.27),y:floorAt(z),z,
      yaw:s*(.25+rng()*.46),scale:.83+rng()*.24,contact:[1.18,1.58]}];
  }));
  places.push({model:'bridge',x:0,y:floorAt(17),z:17,contact:[4.8,4.2]},
    {model:'vessel',x:-39,y:13,z:-50,yaw:1.43,scale:1.18});
  for(const side of [-1,1]){
    places.push({model:'nacelle',x:side*13.2,y:floorAt(1),z:1,yaw:side<0?Math.PI:0,contact:[2.3,5.3]},
      {model:'railBay',x:side*8.7,y:floorAt(5),z:5,contact:[.32,1.75]},
      {model:'pod',x:side*8.3,y:floorAt(9),z:9,yaw:side*.11,contact:[1.25,1.75]});
  }
  return routeProps('horizon',settings,places,27,undefined,{metal:true,alloyShader:brushedAlloyGLSL});
}
function bridgeBeacons(clock:Motion){
  const part=fixtureLight([
    {center:[1.60,floorAt(17)+9.60,16.92],across:[.11,0,0],up:[0,.12,0],color:[.68,.13,.037],shape:2},
    {center:[-1.05,floorAt(17)+8.33,17.28],across:[.08,0,0],up:[0,.08,0],color:[.62,.66,.78],shape:2},
  ],settings,clock);
  part.object.material.fragmentShader=part.object.material.fragmentShader.replace(
    'gl_FragColor=vec4(c,alpha);','gl_FragColor=vec4(c,alpha*pow(max(0.,cos(time*2.7+world.x)),9.)*5.);');
  return part;
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion();return assemble(meta,context,settings,clock,[lensSky(clock),hull(),furnishings(),dust(clock),bridgeBeacons(clock)]);
}
