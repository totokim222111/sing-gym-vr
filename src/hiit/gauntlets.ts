import * as T from 'three';
import type {CoachRig} from './rig';

/** Closed armour sections in millimetres. +Z points from wrist to knuckles,
 * +Y is the back of the hand. The second instance mirrors the shell across the wrist. */
type Section=[z:number,width:number,height:number,raise?:number,slide?:number];
export function gloveShell(){
  const vertices:number[]=[],indices:number[]=[],finish:number[]=[];
  const rubber=0,iron=1,steel=2,edge=3,light=4;
  function loft(coat:number,profile:Section[],sides=12,power=.62){
    const base=vertices.length/3;
    const curve=(v:number)=>Math.sign(v)*Math.abs(v)**power;
    for(const [z,w,h,y=0,x=0] of profile){
      for(let j=0;j<sides;j++){
        const a=(j+.5)*Math.PI*2/sides;
        vertices.push((x+curve(Math.cos(a))*w)*.001,(y+curve(Math.sin(a))*h)*.001,z*.001);
        finish.push(coat);
      }
    }
    for(let i=0;i<profile.length-1;i++)for(let j=0;j<sides;j++){
      const a=base+i*sides+j,b=base+i*sides+(j+1)%sides;
      indices.push(a,b,b+sides,a,b+sides,a+sides);
    }
    const end=base+(profile.length-1)*sides;
    for(let j=1;j<sides-1;j++)indices.push(base,base+j+1,base+j,end,end+j,end+j+1);
  }
  // Tapered locking cuff, recessed light strip and flexible wrist seal.
  loft(rubber,[[-90,46,42],[-81,51,46],[-12,47,43],[20,47,44]],12,.82);
  loft(steel,[[-86,47,44],[-81,54,49],[-72,54,49],[-69,50,46]],12,.78);
  loft(iron,[[-70,51,48],[-66,54,50],[-37,52,48],[-34,48,44]],12,.74);
  loft(light,[[-34,49,46],[-32,52,48],[-25,52,48],[-23,49,45]],12,.74);
  loft(edge,[[-22,49,45],[-18,52,48],[-9,52,48],[-6,47,44]],12,.74);
  loft(iron,[[-4,44,43],[0,48,45],[7,47,46],[10,44,43]]);
  // Padded palm, floating steel metacarpal shield and a raised central spine.
  loft(rubber,[[4,38,36],[19,52,46],[68,64,55,-4],[101,65,52,-7],[127,59,45,-5],[136,42,26,-4]],16);
  loft(steel,[[9,43,19,20],[16,51,25,22],[62,64,29,27],[82,65,27,28],[89,59,20,28]],16);
  loft(iron,[[20,14,3,47],[28,33,6,46],[65,35,7,52],[78,25,4,53]],8);
  loft(light,[[28,5,2,51],[40,11,3,53],[67,9,3,57],[72,5,2,57]],8);
  // Four offset strike plates with visible separation across the fist.
  for(let i=0;i<4;i++){
    const x=(i-1.5)*31,end=[130,141,145,140][i],dy=[-5,1,3,0][i];
    loft(i===0?iron:steel,[[83,12,23,25+dy,x],[91,15,30,23+dy,x],
      [end-17,15,39,13+dy,x],[end-5,14,36,7+dy,x],[end,10,27,5+dy,x]],10,.54);
    loft(iron,[[end-4,12,17,-24+dy,x],[end+1,12,16,-22+dy,x],[end+3,9,12,-22+dy,x]],8);
  }
  // Folded thumb runs along the palm, below the striking surface.
  loft(iron,[[17,12,12,-11,39],[35,23,24,-19,50],[63,23,24,-32,55],
    [92,22,22,-42,40],[113,18,18,-44,24],[122,10,11,-43,17]]);
  loft(edge,[[41,7,10,-20,66],[53,12,13,-24,66],[72,10,12,-33,62],[81,6,7,-37,58]],8);
  loft(light,[[35,3,7,8,-57],[43,4,8,8,-59],[73,4,8,6,-64],[79,2,5,5,-63]],8);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('finish',new T.Float32BufferAttribute(finish,1));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

const vertexShader=`
  attribute float finish;
  varying vec3 N,V;
  varying float surface,side;
  void main(){
    vec3 mirror=vec3(gl_InstanceID==0?1.:-1.,1.,1.);
    mat4 frame=modelMatrix*instanceMatrix;
    vec4 world=frame*vec4(position*mirror,1.);
    N=mat3(frame)*(normal*mirror);
    V=cameraPosition-world.xyz;
    surface=finish;side=float(gl_InstanceID);
    gl_Position=projectionMatrix*viewMatrix*world;
  }`;
export const gloveLight=`
  vec3 armour(vec3 n,vec3 view,float coat,float hand){
    vec3 accent=mix(vec3(.055,.93,.72),vec3(1.,.20,.070),hand);
    vec3 r=reflect(-view,n);
    float rim=pow(1.-clamp(abs(dot(n,view)),0.,1.),3.);
    float key=smoothstep(-.65,.85,dot(n,normalize(vec3(-.38,.74,.57))));
    float band=smoothstep(.63,.94,r.y*.75-r.x*.66)+.46*smoothstep(.91,.99,-r.y);
    float line=1.-smoothstep(.025,.095,abs(r.y+.21));
    vec3 plate=vec3(.48,.61,.76)*(.29+.69*key)+vec3(.72,.85,1.)*(band+.25*line+.46*rim);
    if(coat>3.5)return accent*1.4+vec3(.16)*key;
    if(coat>2.5)return plate*1.32;
    if(coat>1.5)return plate;
    if(coat>.5)return plate*.19+vec3(.015,.024,.044)+accent*.09*rim;
    return vec3(.018,.029,.048)*(.65+.9*key)+rim*.057;
  }`;
const fragmentShader=`
  varying vec3 N,V;
  varying float surface,side;
  ${gloveLight}
  void main(){
    gl_FragColor=vec4(armour(normalize(N),normalize(V),surface,side),1.);
    #include <colorspace_fragment>
  }`;

/** Both fists share one draw. Their transforms live in the same space as the IK rig. */
export class Gauntlets {
  readonly mesh=new T.InstancedMesh(gloveShell(),new T.ShaderMaterial({
    vertexShader,fragmentShader,side:T.DoubleSide,toneMapped:false,
  }),2);
  private readonly x=new T.Vector3();
  private readonly y=new T.Vector3();
  private readonly z=new T.Vector3();
  private readonly pose=new T.Matrix4();private readonly size:T.Vector3;
  constructor(private readonly rig:CoachRig){
    this.mesh.name='hiit-steel';this.mesh.frustumCulled=false;
    this.size=new T.Vector3().setScalar(rig.eye/1.6);
    for(const side of ['L','R'] as const){
      // Tuck the original fingers inside the closed shell, without changing forearm length.
      rig.joint(`${side}_Hand`).bone.scale.setScalar(.48);
    }
    this.update();
  }
  update(){
    for(let i=0;i<2;i++){
      const {x,y,z}=this;
      this.rig.fist(i,z,y);y.negate();x.crossVectors(y,z);
      if(x.lengthSq()<1e-5)x.set(0,Math.abs(z.y)<.9?1:0,Math.abs(z.y)<.9?0:1).cross(z);
      x.normalize();y.crossVectors(z,x).normalize();
      this.mesh.setMatrixAt(i,this.pose.makeBasis(x,y,z).scale(this.size)
        .setPosition(this.rig.joint(i===0?'R_Hand':'L_Hand').at));
    }
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}
