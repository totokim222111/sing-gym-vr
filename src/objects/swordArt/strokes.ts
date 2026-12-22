import * as T from 'three';
import type {XYZ} from './types';

/** One transparent submission for ribbons, slashes and contact sparks. */
export class SwordStrokes {
  readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  private positions:T.BufferAttribute;
  private colors:T.BufferAttribute;
  private coords:T.BufferAttribute;
  private count=0;
  private eye=new T.Vector3();
  private delta=new T.Vector3(); private side=new T.Vector3();
  private a=new T.Vector3();private b=new T.Vector3();private c=new T.Vector3();private d=new T.Vector3();
  constructor(private capacity=768){
    const g=new T.BufferGeometry();
    const attr=(size:number)=>new T.BufferAttribute(new Float32Array(capacity*6*size),size).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',this.positions=attr(3));g.setAttribute('ink',this.colors=attr(4));g.setAttribute('uv',this.coords=attr(2));
    const mat=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false,
      vertexShader:`attribute vec4 ink;varying vec4 dye;varying vec2 st;
        void main(){st=uv;dye=ink;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec4 dye;varying vec2 st;
        void main(){
          // A slash (u from 2 to 3) is a blade-shaped sliver: pointed at both ends, white along its middle.
          float lens=step(1.5,st.x),x=st.x-2.*lens,y=abs(st.y)/mix(1.,max(.02,sin(3.14159*x)),lens);
          float edge=(1.-smoothstep(.08,1.,y))*mix(smoothstep(0.,.14,x)*(1.-smoothstep(.82,1.,x)),1.,lens);float core=exp(-9.*y*y);
          gl_FragColor=vec4(mix(dye.rgb,vec3(1.),min(1.,core*mix(.40,1.5,lens))),dye.a*min(1.,edge*mix(1.,1.7,lens)));
          #include <colorspace_fragment>
        }`});
    this.mesh=new T.Mesh(g,mat);this.mesh.frustumCulled=false;this.mesh.renderOrder=4;
  }
  begin(eye:XYZ){this.count=0;this.eye.copy(eye);}
  private vertex(p:XYZ,u:number,v:number,c:T.Color,alpha:number){
    const i=this.count++;this.positions.setXYZ(i,p.x,p.y,p.z);this.colors.setXYZW(i,c.r,c.g,c.b,alpha);this.coords.setXY(i,u,v);
  }
  quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,color:T.Color,start:number,end:number,cap=false){
    if(this.count+6>this.capacity*6)return;
    const u=cap?0:.15,v=cap?1:.81;
    this.vertex(a,u,-1,color,start);this.vertex(b,u,1,color,start);this.vertex(c,v,-1,color,end);
    this.vertex(c,v,-1,color,end);this.vertex(b,u,1,color,start);this.vertex(d,v,1,color,end);
  }
  line(from:XYZ,to:XYZ,halfWidth:number,color:T.Color,opacity:number,taper=.25){
    this.delta.subVectors(to,from);this.side.subVectors(this.eye,from).cross(this.delta).normalize().multiplyScalar(halfWidth);
    this.a.copy(from).sub(this.side);this.b.copy(from).add(this.side);
    this.c.copy(to).addScaledVector(this.side,-taper);this.d.copy(to).addScaledVector(this.side,taper);
    this.quad(this.a,this.b,this.c,this.d,color,opacity,opacity*.80,true);
  }
  /** A pointed sliver of light, white-hot along its middle with a rim in `color`. */
  slash(from:XYZ,to:XYZ,halfWidth:number,color:T.Color,opacity:number){
    if(this.count+6>this.capacity*6)return;
    this.delta.subVectors(to,from);this.side.subVectors(this.eye,from).cross(this.delta).normalize().multiplyScalar(halfWidth);
    this.a.copy(from).sub(this.side);this.b.copy(from).add(this.side);this.c.copy(to).sub(this.side);this.d.copy(to).add(this.side);
    this.vertex(this.a,2,-1,color,opacity);this.vertex(this.b,2,1,color,opacity);this.vertex(this.c,3,-1,color,opacity);
    this.vertex(this.c,3,-1,color,opacity);this.vertex(this.b,2,1,color,opacity);this.vertex(this.d,3,1,color,opacity);
  }
  end(){
    this.mesh.visible=this.count>0;this.mesh.geometry.setDrawRange(0,this.count);
    if(this.count)this.positions.needsUpdate=this.colors.needsUpdate=this.coords.needsUpdate=true;
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}
