import * as T from 'three';
import {lookFinish} from './sceneLook';

const batches=new WeakMap<T.Group,GlowBatch>();
export function glows(stage:T.Group){
  let batch=batches.get(stage);
  if(!batch||batch.mesh.parent!==stage){batch=new GlowBatch(stage);batches.set(stage,batch);}
  return batch;
}

/** All emitters share a front-facing quad batch. Each XR eye projects its own billboard. */
class GlowBatch {
  readonly mesh:T.InstancedMesh;
  private data=new T.InstancedBufferAttribute(new Float32Array(192*4),4).setUsage(T.DynamicDrawUsage);
  private transform=new T.Matrix4();
  private enabled=false;
  constructor(stage:T.Group){
    const geo=new T.PlaneGeometry(2,2);
    geo.setAttribute('glow',this.data);
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,premultipliedAlpha:true,
      vertexShader:`attribute vec4 glow;varying vec2 disc;varying vec3 tint;varying float power,body;
      void main(){vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        disc=position.xy;tint=instanceColor;
        // Hollow (negative): a glow much wider than its own body shines around it and leaves the face clear.
        float r=abs(glow.w);body=glow.w<0.&&r<.7*glow.x?r*r/(glow.x*glow.x):0.;power=glow.z*smoothstep(.34,.53,-p.z);
        p.xy+=disc*glow.xy;gl_Position=projectionMatrix*p;
        // A flat card in front of a tilted face would be cut where it meets the face: test its depth nearer to the eye.
        vec4 lifted=projectionMatrix*vec4(p.xy,min(p.z+r,-.08),1.);gl_Position.z=lifted.z/lifted.w*gl_Position.w;}`,
      fragmentShader:`varying vec2 disc;varying vec3 tint;varying float power,body;
      void main(){float d=dot(disc,disc);float a=max(0.,exp(-3.9*d)-.02025)*power;
        if(body>0.)a*=mix(.28,1.,smoothstep(.55*body,1.1*body,d));
        if(a<.0039)discard;gl_FragColor=vec4(tint*1.8,a);${lookFinish}
        #include <premultiplied_alpha_fragment>
      }`});
    this.mesh=new T.InstancedMesh(geo,mat,192);this.mesh.name='emitter-halos';
    this.mesh.setColorAt(0,new T.Color());
    this.mesh.count=0;this.mesh.frustumCulled=false;this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.renderOrder=2;stage.add(this.mesh);
  }
  begin(enabled:boolean){this.enabled=enabled;this.mesh.count=0;this.mesh.visible=false;}
  /** `radius`: size of the emitter's own body, which must never cut the light. `hollow` keeps its face clear. */
  put(x:number,y:number,z:number,rx:number,ry:number,tint:T.Color,power:number,essential=false,radius=0,hollow=false){
    const i=this.mesh.count;if((!this.enabled&&!essential)||i>=this.data.count||power<.004)return;
    this.mesh.visible=true;this.mesh.setMatrixAt(i,this.transform.makeTranslation(x,y,z));
    this.mesh.setColorAt(i,tint);this.data.setXYZW(i,rx,ry,power,hollow?-radius:radius);this.mesh.count++;
    this.mesh.instanceMatrix.needsUpdate=this.mesh.instanceColor!.needsUpdate=this.data.needsUpdate=true;
  }
}

