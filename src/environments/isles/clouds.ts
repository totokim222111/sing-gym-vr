import * as T from 'three';
import {finish,imageAsset,type Motion} from '../kit';
import {islesLightGLSL} from './light';

const SPAN=120,RISE=11.17; // Metres of the tile and the height of its tallest top (prepare.py prints it).

/** Rings around the bridge, listed from far to near, so the blended tops sort themselves. */
function rings(radii:number[],sides:number){
  const at:number[]=[],index:number[]=[];
  for(const [j,r] of radii.entries())for(let i=0;i<sides;i++){const a=(i+(j%2)*.5)/sides*Math.PI*2;at.push(Math.sin(a)*r,0,-Math.cos(a)*r);}
  for(let j=radii.length-2;j>=0;j--)for(let i=0;i<sides;i++){
    const n=(i+1)%sides,a=j*sides+i,b=j*sides+n,c=(j+1)*sides+i,d=(j+1)*sides+n;
    if(j%2)index.push(a,b,d,a,d,c);else index.push(a,b,c,b,d,c);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setIndex(index);return g;
}

/** Two seas of cloud. The upper one parts over the lower, and both drift with the wind at their own pace. */
export function cloudSeas(clock:Motion){
  const tile=imageAsset('environments/isles/clouds.webp'),shade=imageAsset('environments/isles/cloud-shadow.webp');
  tile.texture.colorSpace=shade.texture.colorSpace=T.NoColorSpace;tile.texture.wrapS=tile.texture.wrapT=T.RepeatWrapping;tile.texture.anisotropy=4;
  const object=new T.Group();object.name='cloud-seas';
  const layers=[
    {name:'low-cloud-sea',y:-58,scale:1.9,drift:[.16,.07],offset:[.37,.61],near:120,far:330,sides:32,radii:[14,34,56,82,112,150,205,330],depth:.42,part:.0},
    {name:'high-cloud-sea',y:-25,scale:1,drift:[.34,.12],offset:[.10,.18],near:95,far:215,sides:68,
      radii:[9,12.5,16,19.5,23,27,31,35.5,40,45,50.5,56,62,69,77,86,97,111,130,158,215],depth:0,part:1},
  ];
  layers.forEach(({name,y,scale,drift,offset,near,far,sides,radii,depth,part},i)=>{
    const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,
      uniforms:{tile:{value:tile.texture},shade:{value:shade.texture},time:clock.time,drift:{value:new T.Vector2(...drift)},offset:{value:new T.Vector2(...offset)},
        span:{value:SPAN*scale},rise:{value:RISE*scale},edge:{value:new T.Vector2(near,far)},depth:{value:depth},part:{value:part}},
      vertexShader:`uniform sampler2D tile;uniform float time,span,rise;uniform vec2 drift,offset,edge;varying vec2 chart;varying vec3 vWorld;
        void main(){
          vWorld=(modelMatrix*vec4(position,1.)).xyz;chart=(vWorld.xz-drift*time)/span+offset;
          float far=length(position.xz);
          vWorld.y+=textureLod(tile,vec2(chart.x,1.-chart.y),1.5+far*.012).r*rise*(1.-.55*smoothstep(edge.x*.8,edge.y,far));
          gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
        }`,
      fragmentShader:`uniform sampler2D tile,shade;uniform float depth,part;uniform vec2 edge;varying vec2 chart;varying vec3 vWorld;${islesLightGLSL}
        void main(){
          vec3 t=texture2D(tile,vec2(chart.x,1.-chart.y)).rgb;float d=length(vWorld.xz);
          vec2 s=vec2(vWorld.x+260.,260.-vWorld.z)/520.;
          vec2 island=abs(s.x-.5)<.495&&abs(s.y-.5)<.495?texture2D(shade,s).rg:vec2(1.);
          float top=smoothstep(.05,.62,t.r),lit,alpha=mix(1.,smoothstep(.045,.17,t.r),part);
          vec3 c;
          if(night()){
            lit=t.b*mix(.25,1.,island.y);
            c=mix(vec3(.022,.040,.088),vec3(.225,.300,.450),pow(lit,1.25))*(.60+.55*top);
            c=mix(c,vec3(.030,.052,.105),depth+.5*smoothstep(60.,220.,d));
          }else{
            float fine=texture2D(tile,vec2(chart.y,chart.x)*3.7+.31).g-.5;fine*=1.-smoothstep(30.,90.,d);
            lit=clamp(smoothstep(.16,1.02,t.g)+fine*.26,0.,1.)*mix(.22,1.,island.x);
            c=mix(vec3(.215,.390,.760),vec3(.520,.670,.920),smoothstep(0.,.55,lit+top*.22));
            c=mix(c,vec3(.970,.890,.780),smoothstep(.40,1.,lit));
            c=mix(c,vec3(.300,.560,.890),depth+(1.-depth)*.40*smoothstep(50.,220.,d));
          }
          gl_FragColor=vec4(c,alpha*(1.-smoothstep(edge.x,edge.y*.97,d)));${finish}}`});
    const mesh=new T.Mesh(rings(radii,sides),material);mesh.name=name;mesh.position.y=y;mesh.renderOrder=-20+i;
    mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(0,RISE*scale/2,0),far+RISE*scale);object.add(mesh);
  });
  return {object,ready:Promise.all([tile.ready,shade.ready]).then(()=>{}),
    quality(level:'low'|'mid'|'high'){object.children[0].visible=level!=='low';}};
}
