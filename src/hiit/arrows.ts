import * as T from 'three';
import type {Movement} from './session';

// Draw only at load. On each frame the 3 axes share one draw, including their remaining-distance bars.
const labels=['왼쪽','오른쪽','아래','위','앞','뒤'] as const;
export function arrowStrip(){
  const atlas=document.createElement('canvas');atlas.width=1536;atlas.height=128;
  const c=atlas.getContext('2d')!;
  for(let i=0;i<labels.length;i++){
    c.save();c.translate(256*i,0);c.fillStyle='rgba(4,14,27,.95)';c.beginPath();c.roundRect(4,6,248,116,25);c.fill();
    c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.font='bold 44px MenuNoto, HiitTitle, sans-serif';c.fillText(labels[i],175,57,133);
    c.translate(58,56);c.rotate([Math.PI,0,Math.PI/2,-Math.PI/2,-Math.PI/2,Math.PI/2][i]);
    c.strokeStyle=i<4?'#67ffe0':'#ffd66e';c.lineWidth=13;c.lineJoin='round';c.lineCap='round';
    c.beginPath();c.moveTo(-32,0);c.lineTo(31,0);c.moveTo(5,-25);c.lineTo(31,0);c.lineTo(5,25);
    if(i>=4){c.moveTo(-19,-24);c.lineTo(5,0);c.lineTo(-19,24);}
    c.stroke();c.restore();
  }
  return atlas;
}
export class MovementArrows {
  readonly mesh:T.InstancedMesh;
  private values=new T.InstancedBufferAttribute(new Float32Array(9),3).setUsage(T.DynamicDrawUsage);
  private matrix=new T.Matrix4();
  private opacity=[0,0,0];private face=[0,2,4];private progress=[0,0,0];
  private directions=[0,0,0];
  private start=[0,0,0];
  private target?:object;
  constructor(parent:T.Object3D){
    const g=new T.PlaneGeometry(.161,.0805);g.setAttribute('correction',this.values);
    const atlas=new T.CanvasTexture(arrowStrip());atlas.colorSpace=T.SRGBColorSpace;
    const mat=new T.ShaderMaterial({uniforms:{atlas:{value:atlas}},transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
      vertexShader:`attribute vec3 correction;varying vec2 vUv;varying vec3 vCue;
        void main(){vUv=uv;vCue=correction;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vUv;varying vec3 vCue;uniform sampler2D atlas;
        void main(){
          vec4 c=texture2D(atlas,vec2((vUv.x+vCue.x)/6.,vUv.y));
          if(vUv.y>.09&&vUv.y<.145&&vUv.x>.1&&vUv.x<.9)
            c.rgb=vUv.x<.1+.8*vCue.y?vec3(.20,.96,.71):vec3(.062,.115,.14);
          gl_FragColor=vec4(c.rgb,c.a*vCue.z);
          #include <colorspace_fragment>
        }`});
    this.mesh=new T.InstancedMesh(g,mat,3);
    this.mesh.name='hiit-movement';this.mesh.frustumCulled=false;this.mesh.visible=false;this.mesh.renderOrder=8;parent.add(this.mesh);
  }
  update(view:T.Camera,dt:number,delta?:Movement,step?:object){
    const m=this.mesh;
    if(!delta){this.opacity.fill(0);this.target=undefined;m.visible=false;return;}
    if(this.target!==step){this.start.fill(0);this.opacity.fill(0);this.target=step;}
    this.directions[0]=delta.x;this.directions[1]=delta.y;this.directions[2]=delta.z;
    let n=0;
    for(let i=0;i<3;i++){
      const d=this.directions[i];
      if(Math.abs(d)>1e-6){
        const face=i*2+(d>0?1:0);
        if(this.face[i]!==face||this.opacity[i]===0)this.start[i]=0;
        this.face[i]=face;
        this.start[i]=Math.max(this.start[i],Math.abs(d));
        this.progress[i]=1-Math.abs(d)/this.start[i];
        this.opacity[i]=1-.36*this.progress[i];
      }else{
        this.progress[i]=1;this.opacity[i]=Math.max(0,this.opacity[i]-dt*5.5);
      }
      if(this.opacity[i]>.01)this.values.setXYZ(n++,this.face[i],this.progress[i],this.opacity[i]);
    }
    m.visible=n>0;m.count=n;if(!n)return;
    m.quaternion.setFromRotationMatrix(view.matrixWorld);m.position.setFromMatrixPosition(view.matrixWorld);
    for(let i=0;i<n;i++)m.setMatrixAt(i,this.matrix.makeTranslation((i-(n-1)/2)*.17,-.215,-.84));
    this.values.needsUpdate=m.instanceMatrix.needsUpdate=true;
  }
  dispose(){(this.mesh.material as T.ShaderMaterial).uniforms.atlas.value.dispose();this.mesh.dispose();}
}
