import * as T from 'three';
import {finish,fogGLSL,fogUniforms,vertexWorld} from './core';
import type {EnvironmentSettings} from '../types';
import {pavingGLSL} from './neogym-scenery';
import {windowFilterGLSL} from './windowFilter';

// Shallow bevels on all twelve edges. Opaque architectural finishes share one draw.
export class Architecture {
  private points:number[]=[];
  private normals:number[]=[];
  private pigment:number[]=[];
  private finishCode:number[]=[];
  private color=new T.Color();
  private normal=new T.Vector3();
  private ab=new T.Vector3();
  private ac=new T.Vector3();

  constructor(private readonly simplifyDistantTrim=false){}

  panel(x:number,y:number,z:number,w:number,h:number,d:number,paint:string,bevel=.035,finish=0){
    const a=w/2,b=h/2,c=d/2,r=Math.min(a*.45,b*.45,c*.45,bevel);
    this.color.set(paint);
    const triangle=(p:T.Vector3,q:T.Vector3,t:T.Vector3)=>{
      this.normal.crossVectors(this.ab.subVectors(q,p),this.ac.subVectors(t,p)).normalize();
      for(const v of [p,q,t]){
        this.points.push(v.x,v.y,v.z);this.normals.push(this.normal.x,this.normal.y,this.normal.z);
        this.pigment.push(this.color.r,this.color.g,this.color.b);this.finishCode.push(finish);
      }
    };
    // Measure to the nearest edge, not the centre of a 70 m handrail. Keep
    // the lit bevel when the stage is close enough to see its specular roll.
    const nearest=Math.hypot(Math.max(0,Math.abs(x)-a-1),Math.max(0,Math.abs(z)-c-1));
    if(this.simplifyDistantTrim&&nearest>8&&r<.00148*nearest){
      const end=(height:number)=>[[-a,-c],[a,-c],[a,c],[-a,c]].map(([u,v])=>new T.Vector3(x+u,height,z+v));
      const lo=end(y-b),hi=end(y+b);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        triangle(lo[i],hi[i],lo[j]);triangle(hi[i],hi[j],lo[j]);
      }
      triangle(lo[0],lo[1],lo[2]);triangle(lo[0],lo[2],lo[3]);
      triangle(hi[0],hi[2],hi[1]);triangle(hi[0],hi[3],hi[2]);
      return;
    }
    const ring=(v:number,dx:number,dz:number,k:number)=>[
      [-dx+k,v,-dz],[dx-k,v,-dz],[dx,v,-dz+k],[dx,v,dz-k],
      [dx-k,v,dz],[-dx+k,v,dz],[-dx,v,dz-k],[-dx,v,-dz+k]
    ].map(([i,j,l])=>new T.Vector3(i+x,j+y,l+z));
    const rings=[ring(-b,a-r,c-r,r*.35),ring(-b+r,a,c,r),ring(b-r,a,c,r),ring(b,a-r,c-r,r*.35)];
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      for(let k=0;k<3;k++){
        const low=rings[k],high=rings[k+1];triangle(low[i],high[i],low[j]);triangle(high[i],high[j],low[j]);
      }
      if(i>0&&i<7){triangle(rings[0][0],rings[0][i],rings[0][j]);triangle(rings[3][0],rings[3][j],rings[3][i]);}
    }
  }
  build(settings:EnvironmentSettings,custom=''){
    const geometry=new T.BufferGeometry();
    for(const [name,array,size] of [['position',this.points,3],['normal',this.normals,3],['color',this.pigment,3],['finishCode',this.finishCode,1]] as const)
      geometry.setAttribute(name,new T.Float32BufferAttribute(array,size));
    const p=settings.lighting!;
    const mat=new T.ShaderMaterial({vertexColors:true,uniforms:{...fogUniforms(settings),keyDir:{value:new T.Vector3(...p.direction).normalize()},sky:{value:new T.Color(p.sky)},sun:{value:new T.Color(p.key)}},
      vertexShader:'attribute float finishCode; flat varying float kind; varying vec3 pigment;'+vertexWorld.replace('vec4 world=', 'kind=finishCode; pigment=color; vec4 world='),
      fragmentShader:`${fogGLSL}${pavingGLSL}${windowFilterGLSL} varying vec3 pigment; flat varying float kind; uniform vec3 keyDir,sky,sun;
      void main(){vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
        float lit=max(0.,dot(n,keyDir)); float grain=softNoise(vWorld.xz*3.6+vWorld.y*vec2(6.1,1.3));
        vec3 c=pigment*(vec3(.30)+sky*.48+sun*lit*.79)*(.95+.08*grain);
        if(kind>.5&&kind<1.5)c+=sky*(.025+.12*pow(1.-abs(dot(v,n)),3.))+.15*pow(max(0.,dot(reflect(-keyDir,n),v)),24.);
        if(kind>1.5&&kind<2.5)c=pigment*(.74+.09*lit);
        ${custom}
        gl_FragColor=vec4(aerial(c),1.);${finish}}`});
    return {object:new T.Mesh(geometry,mat)};
  }
}
