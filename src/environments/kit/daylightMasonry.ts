import * as T from 'three';
import {finish,fogGLSL,fogUniforms,seeded} from './core';
import {imageAsset} from './assets';
import {lightingUniforms,paintedLightingGLSL} from '../../render/sceneLook';
import type {EnvironmentSettings} from '../types';

type Point = readonly [number,number];
type Finish = 'oak'|'granite'|'limestone';

// Individual sawn or split blocks. The faces, chamfer and reveal share a single draw.
export function walkway(id:string,settings:EnvironmentSettings,kind:Finish){
  const surface=imageAsset('environments/'+id+'/workshop.webp');
  surface.texture.colorSpace=T.NoColorSpace;
  const shadeMap=imageAsset('environments/'+id+'/day-shadows.webp');
  shadeMap.texture.colorSpace=T.NoColorSpace;
  const random=seeded(kind==='oak'?271:kind==='granite'?182:841);
  const positions:number[]=[],surfaces:number[]=[],indices:number[]=[];
  function block(outline:Point[],top:number,depth:number,bevel:number,shade=1){
    const xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
    const cx=(minX+maxX)/2,cz=(minZ+maxZ)/2,seed=random()*93;
    const start=positions.length/3,n=outline.length;
    for(let layer=0;layer<3;layer++){
      for(const [x,z] of outline){
        const inset=layer===2?bevel:0;
        positions.push(x-(x-cx)*inset/Math.max(.01,maxX-cx),layer===0?top-depth:layer===1?top-bevel:top,z-(z-cz)*inset/Math.max(.01,maxZ-cz));
        surfaces.push(seed,shade*(layer===0?.55:layer===1?.78:1),x-minX,z-minZ);
      }
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      for(let layer=0;layer<2;layer++){
        const bottom=start+layer*n,upper=bottom+n;
        indices.push(bottom+i,upper+j,upper+i,bottom+i,bottom+j,upper+j);
      }
      if(i>0&&i<n-1)indices.push(start+2*n,start+2*n+i,start+2*n+i+1);
    }
  }
  function slab(x:number,z:number,w:number,d:number,y:number,depth:number,clip:number,shade=1){
    const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2;
    // Clockwise from above (+Y). Clip lengths differ at each cleaved corner.
    const h=Array.from({length:4},()=>Math.min(w*.21,d*.21,clip*(.55+random()*.85)));
    const distantBoard=kind==='oak'&&(z < -12 || z > 8);
    const distantPaving=kind==='granite'&&depth<=.4&&Math.abs(z)>18;
    if(distantBoard||distantPaving){
      // Keep the four corners and per-block seed on distant deck tops. Only
      // remove buried faces, preserving the raised curbs and the seaward walls.
      const start=positions.length/3,seed=random()*93;
      positions.push(a,y,c,a,y,e,b,y,e,b,y,c);
      surfaces.push(seed,shade,0,0, seed,shade,0,d, seed,shade,w,d, seed,shade,w,0);
      indices.push(start,start+1,start+2,start,start+2,start+3);
      return 4;
    }
    if(kind==='granite'&&Math.abs(z)>19&&clip<=.15){
      block([[a,c],[a,e],[b,e],[b,c]],y,depth,.045,shade);
      return 12;
    }
    block([[a+h[0],c],[a,c+h[0]],[a,e-h[1]],[a+h[1],e],[b-h[2],e],[b,e-h[2]],[b,c+h[3]],[b-h[3],c]],y,depth,Math.min(kind==='oak'?.009:.045,depth*.16),shade);
    return 24;
  }
  function build(){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('stoneData',new T.Float32BufferAttribute(surfaces,4));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    const timber=kind==='oak',granite=kind==='granite';
    const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...fogUniforms(settings),...lightingUniforms(settings.lighting),
      shadeMap:{value:shadeMap.texture},workshop:{value:surface.texture},base:{value:new T.Color(timber?'#aa855c':granite?'#a29c8e':'#b8b39c')}},
      vertexShader:`attribute vec4 stoneData;varying vec4 blockData;varying vec3 vWorld,vNormal;
      void main(){blockData=stoneData;vWorld=(modelMatrix*vec4(position,1.)).xyz;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
      fragmentShader:`${fogGLSL}${paintedLightingGLSL}
      uniform sampler2D workshop,shadeMap;uniform vec3 base;varying vec4 blockData;
      float scan(vec2 p){vec2 uv=fract(p)*.478+vec2(${timber?'.510,.510':'.008,.510'});
        return dot(textureGrad(workshop,uv,dFdx(p)*.478,dFdy(p)*.478).rgb,vec3(.30,.54,.16));}
      float stroke(float d,float w){return 1.-smoothstep(w,w+max(.001,fwidth(d)),d);}
      void main(){vec2 p=vWorld.xz;float id=blockData.x;
        // The small inset standing marker exposes the stage's native hit response.
        if(length(p)<1.03 && vWorld.y>-.35)discard;
        vec2 st=vec2(p.x+vWorld.y*.63,p.y+vWorld.y*.8);
        float grain=scan(st*vec2(${timber?'.38,.66':'.46,.52'})+vec2(id*.31,id*.77));
        float weather=scan(st*vec2(.065,.098)+vec2(id*.13,3.2));
        float mottle=.57+.73*grain+.39*weather;
        vec3 col=base*mottle*(.88+.18*fract(id))*blockData.y;
        ${timber?`float knot=sin(30.*st.y+id+3.*sin(st.x*1.1+id)+1.6*sin(st.y*9.-st.x*.29));
        col*=1.+.033*knot*(1.-smoothstep(.01,.065,fwidth(st.y)));
        vec2 pin=vec2(abs(fract((p.x+.42)/1.85)-.5)*1.85,abs(blockData.w-.085));
        col=mix(col,vec3(.13,.104,.076),stroke(length(pin),.017)*.85);`:''}
        float r=length(p);float inner=stroke(abs(r-1.065),.008);
        col=mix(col,vec3(.39,.29,.15),inner*.78);
        vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        vec3 lit=paintedLight(col,n,normalize(cameraPosition-vWorld),1.,.032);
        vec2 shadowUV=(p+vec2(8.,78.))/vec2(16.,100.);
        float shadow=1.-texture2D(shadeMap,shadowUV).r;
        lit*=mix(vec3(1.),vec3(.45,.53,.62),shadow*smoothstep(-.24,.0,vWorld.y));
        gl_FragColor=vec4(aerial(lit),1.);${finish}}`});
    const object=new T.Mesh(geometry,mat);object.name=kind+'-walkway';
    return {object,ready:Promise.all([surface.ready,shadeMap.ready]).then(()=>{})};
  }
  return {surface,random,slab,block,build};
}

