import * as T from 'three';
import {finish,fogGLSL,fogUniforms,vertexWorld} from '../kit';
import type {EnvironmentSettings} from '../types';

export interface Billboard {
  center:readonly [number,number,number];
  halfWidth:number;
  halfHeight:number;
  /** 0 faces +Z; 1 faces inward across the rooftop. */
  side:number;
  motif:number;
  emission:readonly [number,number,number];
}

const signPattern=`
  float trace(float d,float width,float blur){return 1.-smoothstep(width,width+blur,abs(d));}
  float pattern(vec2 p,float motif,float blur){
    if(motif<.5){
      float columns=trace(abs(p.x+.30*p.y)-.35,.104,blur);
      return columns*trace(p.y+.10*p.x,.70,blur);
    }
    if(motif<1.5){
      float bands=trace(p.y-.29*cos(2.6*p.x)-.14*p.x,.104,blur)
        +.54*trace(p.y+.37-.12*sin(4.*p.x),.078,blur);
      return bands*trace(p.x,.72,blur);
    }
    if(motif<2.5){
      vec2 grid=p*vec2(3.3,1.9);
      float dotMask=trace(length(fract(grid+.5)-.5),.23,blur);
      return dotMask*mix(.28,1.,step(-.12,p.x+.65*p.y))*trace(p.x,.73,blur)*trace(p.y,.74,blur);
    }
    float bars=trace(p.y+.50,.086,blur)*trace(p.x+.25,.48,blur);
    bars+=trace(p.y-.02,.093,blur)*trace(p.x-.12,.64,blur);
    bars+=trace(p.y-.48,.068,blur)*trace(p.x-.26,.43,blur);
    return bars;
  }`;

export function billboards(signs:Billboard[],settings:EnvironmentSettings){
  const positions:number[]=[],coords:number[]=[],colors:number[]=[],motifs:number[]=[];
  const corners=[[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];
  for(const {center:[x,y,z],halfWidth,halfHeight,side,emission,motif} of signs){
    for(const [u,v] of corners){
      positions.push(x+(1-side)*halfWidth*u,y+halfHeight*v,z+side*halfWidth*u);
      coords.push(u,v);colors.push(...emission);motifs.push(motif);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  geometry.setAttribute('signColor',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('motif',new T.Float32BufferAttribute(motifs,1));
  geometry.computeVertexNormals();
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:fogUniforms(settings),
    vertexShader:'attribute vec3 signColor;attribute float motif;varying vec2 q;varying vec3 glow;varying float design;'+
      vertexWorld.replace('vec4 world=', 'q=uv;glow=signColor;design=motif;vec4 world='),
    fragmentShader:fogGLSL+signPattern+`
      varying vec2 q;varying vec3 glow;varying float design;
      void main(){
        float blur=clamp(max(fwidth(q.x),fwidth(q.y)),.008,.14);
        float form=pattern(q,design,blur);
        float halo=pattern(q,design,.22);
        float pixels=.9+.1*cos(188.*q.y)*(1.-smoothstep(.008,.028,fwidth(q.y)));
        vec3 face=vec3(.016,.021,.026)+glow*(.035+.10*halo+.80*form*pixels);
        gl_FragColor=vec4(aerial(face),1.);${finish}
      }`,
  });
  const object=new T.Mesh(geometry,material);
  object.name='rooftop-billboards';
  const uniforms={
    signCenters:{value:signs.map(({center:[x,y,z],side})=>new T.Vector4(x,y,z,side))},
    signSizes:{value:signs.map(({halfWidth,halfHeight})=>new T.Vector2(halfWidth,halfHeight))},
    signColors:{value:signs.map(({emission})=>new T.Vector3(...emission))},
  };
  return {object,uniforms};
}

export const signReflectionGLSL=(count:number)=>`
  uniform vec4 signCenters[${count}];
  uniform vec2 signSizes[${count}];
  uniform vec3 signColors[${count}];
  vec3 signReflection(vec3 ground,vec3 ray,float wet){
    vec3 reflected=vec3(0.);
    for(int i=0;i<${count};i++){
      vec4 source=signCenters[i];
      float advance=mix(ray.z,ray.x,source.w);
      float delta=mix(source.z-ground.z,source.x-ground.x,source.w);
      float distance=delta/(sign(advance)*max(abs(advance),.001)+1e-5);
      if(distance<=0.||distance>=96.)continue;
      vec3 offset=ground+distance*ray-source.xyz;
      vec2 q=vec2(mix(offset.x,offset.z,source.w),offset.y)/signSizes[i];
      q.y*=.58;
      float smear=exp(-dot(q*vec2(1.13,.86),q*vec2(1.13,.86))*2.2);
      float edge=1.-smoothstep(.89,1.6,abs(q.x));
      reflected+=signColors[i]*smear*edge*(.035+.23*wet);
    }
    return reflected;
  }`;
