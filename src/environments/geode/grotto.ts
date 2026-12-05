import {backgroundGLSL,backgroundPath,backgroundCapPath} from '../kit/background';
import * as T from 'three';
import { finish, imageAsset, seeded, vertexWorld, type Motion, type Placement } from '../kit';

import {blendSky,zenithProjection} from '../kit/zenith';
import {useZenithCap} from '../zenithAssets';

export const lakeY=-1.64;
// The waterline in the painting is 62.6% from the top. Register the opening at +65°.
export const plateUV=`vec2 plateUV(vec3 d){
  return vec2(atan(d.x,-d.z)*.15915494+.556,clamp(.374+asin(clamp(d.y,-1.,1.))/2.54,.002,.998));}`;

export function galleryShader(cap?:T.Texture){
  return plateUV+backgroundGLSL('geode/panorama')+(cap?zenithProjection('geode')+'uniform sampler2D ceiling;':'')+`
    vec3 galleryColor(sampler2D wall,vec3 d,vec2 uv,float bias){
      return ${cap?blendSky('d','sampleBackground(wall,uv,bias).rgb','texture2D(ceiling,capUV(d),bias).rgb'):'sampleBackground(wall,uv,bias).rgb'};
    }`;
}

export function grotto(clock:Motion){
  const plate=imageAsset(backgroundPath('environments/geode/panorama.webp'));plate.texture.wrapS=T.RepeatWrapping;
  const cap=useZenithCap()?imageAsset(backgroundCapPath('environments/geode/zenith.webp')):undefined;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
    uniforms:{wall:{value:plate.texture},...(cap?{ceiling:{value:cap.texture}}:{}),time:clock.time},vertexShader:vertexWorld,
    fragmentShader:`uniform sampler2D wall;uniform float time;varying vec3 vWorld;
      ${galleryShader(cap?.texture)}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec2 uv=plateUV(normalize(vWorld));float lat=ray.y;
        if(lat<-.012){
          vec2 water=cameraPosition.xz+ray.xz*(${lakeY}-cameraPosition.y)/ray.y;
          float fade=1.-smoothstep(22.,165.,length(water));
          uv+=fade*vec2(.00075*sin(water.y*.89+time*.21),.0012*sin(water.x*.72+water.y*1.74-time*.31));
        }
        vec3 c=galleryColor(wall,ray,uv,0.);
        vec3 shaft=normalize(vec3(.91,.12,-.36));
        float shore=smoothstep(.80,.971,dot(ray,shaft))*smoothstep(-.08,.065,lat)*(1.-smoothstep(.11,.43,lat));
        vec2 p=vec2(atan(ray.x,-ray.z)*13.,lat*14.);
        vec2 drift=vec2(time*.072,-time*.043);
        float swell=.52*sin(p.x+p.y*.58+drift.x)+.31*sin(p.y*1.43-p.x*.37+drift.y)
          +.17*sin(p.x*1.73+p.y+.5*sin(p.y+drift.x));
        float dapple=smoothstep(.04,.85,swell);
        c+=vec3(.062,.044,.024)*dapple*shore;
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(185,72,40),material);
  object.name='agate-vault-and-lake';object.renderOrder=-100;
  return {part:{object,ready:Promise.all([plate.ready,cap?.ready]).then(()=>{})},texture:plate.texture,cap:cap?.texture};
}

export function dust(clock:Motion){
  const random=seeded(621),points:number[]=[],phases:number[]=[];
  for(let i=0;i<183;i++){
    const h=random()*22;
    points.push(20+h*.32+(random()-.5)*6,h-.8,-9-h*.13+(random()-.5)*5.5);
    phases.push(random()*6.28);
  }
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points,3))
    .setAttribute('phase',new T.Float32BufferAttribute(phases,1));
  const mat=new T.ShaderMaterial({uniforms:{time:clock.time,pulse:clock.beat},transparent:true,depthWrite:false,
    vertexShader:`attribute float phase;uniform float time,pulse;varying float opacity;
      void main(){float a=time*.093+phase;vec3 p=position+vec3(.23*sin(a),.39*sin(a*.71+phase),.18*cos(a));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(66./gl_Position.w,1.2,3.1);
        opacity=(.26+.35*pow(.5+.5*cos(a),2.))*pulse;}`,
    fragmentShader:`varying float opacity;void main(){
      gl_FragColor=vec4(.86,.72,.51,opacity*(1.-smoothstep(.05,.50,length(gl_PointCoord-.5))));${finish}}`});
  const object=new T.Points(geo,mat);object.name='dust-in-skylight';return {object};
}

export function causeway(wall:T.Texture,pools:Placement[],cap?:T.Texture){
  const pos:number[]=[],idx:number[]=[],stone:number[]=[];
  function vertex(x:number,y:number,z:number,cx=0,cz=0,seed=0,water=0){
    pos.push(x,y,z);stone.push(cx,cz,seed,water);return pos.length/3-1;
  }
  // Follow an irregular pair of erosion scarps. The centre of the basalt shelf is walkable.
  const random=seeded(197);
  const rows:number[][][]=[],rowSeed=seeded(175);
  for(let i=0;i<=64;i++){
    const z=38-i*2;
    const left=4.85+.32*Math.cos(z*.169)+random()*.58,right=4.77+.34*Math.sin(z*.31)+random()*.61;
    const section=[[-left-.5,-3.2],[-left-.20,-1.08-random()*.44],[-left,-.40],[-left+.35,-.25],
      [right-.43,-.25],[right,-.40],[right+.32,-1.24-random()*.37],[right+.62,-3.2]];
    const start=pos.length/3;
    for(const [x,y] of section)vertex(x,Math.min(y,-.37),z);
    const cuts=[-left+.34,-2.2+.81*rowSeed(),-.72+1.61*rowSeed(),2.03+.84*rowSeed(),right-.42];
    rows.push(cuts.map(x=>[x,z+(i===0||i===64?0:(rowSeed()-.5)*.72)]));
    if(i)for(let j=0;j<7;j++){
      const a=start-8+j,b=start+j;idx.push(a,a+1,b,a+1,b+1,b);
    }
  }
  // Split the shelf into keyed polygonal flags. Bevels descend into a real
  // joint bed. Five outer flags have shallow basins and a level water surface.
  for(let row=0;row<64;row++)for(let col=0;col<4;col++){
    const corners=[rows[row][col],rows[row][col+1],rows[row+1][col+1],rows[row+1][col]];
    const cx=corners.reduce((s,p)=>s+p[0],0)/4,cz=corners.reduce((s,p)=>s+p[1],0)/4;
    const seed=rowSeed(),h=-.254+.014*seed;
    const basin=(col===0&&[12,20,29].includes(row))||(col===3&&[16,24].includes(row));
    const border:number[]=[],bevel:number[]=[],bank:number[]=[],bed:number[]=[],surface:number[]=[];
    for(let k=0;k<4;k++)for(let j=0;j<3;j++){
      const a=corners[k],b=corners[(k+1)%4],t=j/3;
      const dx=a[0]+(b[0]-a[0])*t-cx,dz=a[1]+(b[1]-a[1])*t-cz;
      const edge=.961+.025*rowSeed();
      border.push(vertex(cx+dx*.997,-.367,cz+dz*.997,cx,cz,seed));
      bevel.push(vertex(cx+dx*edge,h,cz+dz*edge,cx,cz,seed));
      if(basin){
        const r=.49+.23*rowSeed();
        bank.push(vertex(cx+dx*r,h,cz+dz*r,cx,cz,seed));
        bed.push(vertex(cx+dx*r*.81,h-.084,cz+dz*r*.81,cx,cz,seed));
        surface.push(vertex(cx+dx*r*.927,h-.031,cz+dz*r*.927,cx,cz,seed,1));
      }
    }
    function strip(outer:number[],inner:number[]){
      for(let i=0;i<outer.length;i++){
        const j=(i+1)%outer.length;idx.push(outer[i],outer[j],inner[j],outer[i],inner[j],inner[i]);
      }
    }
    function lid(loop:number[],y:number,water:number){
      const mid=vertex(cx,y,cz,cx,cz,seed,water);
      for(let i=0;i<loop.length;i++)idx.push(loop[i],loop[(i+1)%loop.length],mid);
    }
    strip(border,bevel);
    if(basin){strip(bevel,bank);strip(bank,bed);lid(bed,h-.084,0);lid(surface,h-.031,1);}
    else lid(bevel,h,0);
  }
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('stone',new T.Float32BufferAttribute(stone,4));
  geo.setIndex(idx);geo.computeVertexNormals();
  const material=new T.ShaderMaterial({uniforms:{wall:{value:wall},...(cap?{ceiling:{value:cap}}:{}),
      minerals:{value:pools.map(p=>new T.Vector4(p.x,p.z,p.scale??1,p.model==='citrine'?1:0)) }},
    vertexShader:'attribute vec4 stone;varying vec4 slab;'+vertexWorld.replace('vec4 world=', 'slab=stone;vec4 world='),
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec4 slab;uniform sampler2D wall;
      uniform vec4 minerals[${pools.length}];
      ${galleryShader(cap)}
      float hash(vec2 p){return fract(sin(dot(p,vec2(77.4,93.1)))*3912.3);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec2 p=vWorld.xz;
        float coarse=noise(p*.40),grain=noise(p*5.6),chips=noise(p*18.0);
        float crown=smoothstep(.39,.91,vNormal.y);
        bool nearSection=(slab.y< -3.9&&slab.y> -6.1&&slab.x<0.&&slab.x> -2.3)
          ||(slab.y>5.7&&slab.y<8.25&&slab.x>0.&&slab.x<2.4);
        float gritFade=1.-smoothstep(.011,.08,max(fwidth(p.x),fwidth(p.y)));
        float fleck=noise(p*vec2(31.,37.));
        float bedding=noise(vec2(p.x*2.+p.y*.65,p.y*8.1)+coarse*1.5);
        vec3 c=mix(vec3(.034,.032,.043),vec3(.088,.079,.091),coarse*.52+slab.z*.30+bedding*.18);
        c*=.73+.27*grain+.12*chips+(.25*fleck-.125)*gritFade;
        c+=vec3(.020,.017,.022)*smoothstep(.65,.9,fleck)*gritFade;
        // An oblique section seldom cuts the centre of a nodule. Drift the
        // successive growth fronts and expose only part of the rind in a flag.
        if(nearSection||slab.z>.77){
          float a=slab.z*126.;
          vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*(p-slab.xy);
          q+=(nearSection?.35:.81)*vec2(sin(65.*slab.z),cos(47.*slab.z));
          q*=vec2(.67+.26*cos(a),1.01+.33*sin(a));
          q+=.37*vec2(noise(q*2.1+slab.z)-.5,noise(q*2.7+9.)-.5);
          float radial=length(q)+.081*noise(q*4.1)+.026*noise(q*10.2);
          float exposure=noise(p*.94+slab.z*16.);
          float exposed=nearSection?.94:smoothstep(.16,.57,exposure);
          float rind=exposed*(1.-smoothstep(.48,nearSection?1.16:.93,radial));
          float phase=radial*(34.+13.*sin(a))+2.3*sin(radial*14.+slab.z*11.)+grain*.36;
          float bands=cos(phase)*(1.-smoothstep(.5,2.3,fwidth(phase)));
          // A ~0.29 linear-light modulation is about 15 percent in display value.
          c=mix(c,c*vec3(1.25,.94,1.18)+vec3(.010,.006,.013),rind);
          c*=1.+rind*.29*bands;
        }
        c+=vec3(.007,.007,.009)*pow(1.-abs(normalize(vWorld-cameraPosition).y),3.)*grain;
        if(slab.w>.5){
          vec3 view=normalize(vWorld-cameraPosition);
          vec3 ray=reflect(view,normalize(vec3(.006*sin(p.y*12.),1.,.010*sin(p.x*9.))));
          vec3 mirrored=galleryColor(wall,ray,plateUV(ray),1.45);
          for(int i=0;i<${pools.length};i++){
            vec4 m=minerals[i];
            vec2 offset=m.xy-p;
            float t=dot(offset,ray.xz)/max(.025,dot(ray.xz,ray.xz));
            float height=(vWorld.y+t*ray.y-(${lakeY}))/m.z;
            float width=m.z*mix(.78,.08,smoothstep(2.2,3.78,height));
            float dist=length(offset-ray.xz*t);
            float crystal=(1.-smoothstep(width*.58,width,dist))*smoothstep(-.13,.2,height)*
              (1.-smoothstep(3.22,3.80,height))*step(.0,t);
            vec3 pigment=mix(vec3(.109,.052,.196),vec3(.25,.13,.059),m.w);
            mirrored=mix(mirrored,pigment*(.75+.25*step(width*.49,dist)),crystal*.93);
          }
          float fres=.40+.53*pow(1.-abs(view.y),4.);
          c=mix(c*.48,mirrored*.83+vec3(.007,.006,.012),fres);
          c+=vec3(.021,.018,.029)*fres;
        }
        c*=.63+.37*crown+.23*max(0.,dot(vNormal,normalize(vec3(.84,.53,-.28))));
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(geo,material);object.name='banded-stone-causeway';return {object};
}
