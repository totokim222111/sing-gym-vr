import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finish,type EnvironmentPart,type Motion} from '../kit';
import {viewBatch} from '../kit/viewBatches';

// Local Y runs from the wicker basket to the crown. Each lobe has five
// intervals, so the seams are geometric even where the envelope meets the sky.
const tau=2*Math.PI,panels=16;
const profile=[
  [.207,-1.302],[.22,-1.185],[.28,-1.08],[.43,-.899],[.608,-.714],
  [.77,-.511],[.888,-.318],[.973,-.102],[1,.1],[.984,.31],
  [.928,.509],[.831,.692],[.705,.832],[.54,.94],[.36,1.012],
  [.19,1.053],[.092,1.068],[0,1.068],
];
const up=new T.Vector3(0,1,0);
function fleetGeometry(){
  const parts:T.BufferGeometry[]=[];
  const add=(g:T.BufferGeometry,color:string,mode=1)=>{
    const tint=new T.Color(color),n=g.attributes.position.count;
    const attr=new T.BufferAttribute(new Float32Array(n*4),4);
    for(let i=0;i<n;i++)attr.setXYZW(i,tint.r,tint.g,tint.b,mode);
    g.setAttribute('pigment',attr);parts.push(g);
  };
  const body=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),panels*5);
  const {uv,position}=body.attributes;
  for(let i=0;i<position.count;i++){
    const turn=uv.getX(i)*panels;
    const billow=1-.0125*Math.cos(turn*tau);
    position.setXYZ(i,position.getX(i)*billow,position.getY(i),position.getZ(i)*billow);
    uv.setXY(i,turn,(position.getY(i)+1.302)/2.37);
  }
  body.computeVertexNormals();
  const normals=body.attributes.normal;
  for(let i=0;i<profile.length;i++){
    const j=position.count-profile.length+i;
    const v=new T.Vector3().fromBufferAttribute(normals,i).add(new T.Vector3().fromBufferAttribute(normals,j)).normalize();
    normals.setXYZ(i,v.x,v.y,v.z);normals.setXYZ(j,v.x,v.y,v.z);
  }
  add(body,'#fff3d3',0);
  const ring=(r:number,y:number,thickness:number,color:string,count=20)=>
    add(new T.TorusGeometry(r,thickness,5,count).rotateX(Math.PI/2).translate(0,y,0),color);
  const cord=(a:T.Vector3,b:T.Vector3,r:number,color:string)=>{
    const dir=b.clone().sub(a);
    const g=new T.CylinderGeometry(r,r,dir.length(),4,1,true);
    const mid=a.clone().lerp(b,.5);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
    add(g.translate(mid.x,mid.y,mid.z),color);
  };
  const metal='#d9994b',rope='#6c4638',rim='#472e32';
  const radial=(r:number,y:number,a:number)=>new T.Vector3(r*Math.sin(a),y,r*Math.cos(a));
  ring(.204,-1.298,.016,metal);
  add(new T.CircleGeometry(.2,20).rotateX(Math.PI/2).translate(0,-1.287,0),'#faa545',3);
  ring(.154,1.063,.015,metal);
  add(new T.CylinderGeometry(.213,.165,.234,12).translate(0,-1.956,0),'#cd8045',2);
  ring(.215,-1.844,.025,rim,12);ring(.17,-2.07,.015,metal,12);
  for(let j=0;j<8;j++){
    const angle=j*tau/8;
    const joint=radial(.177,-1.58,angle);
    cord(joint,radial(.211,-1.84,angle),.008,rope);
    cord(joint,radial(.207,-1.298,angle-.175),.005,rope);
    cord(joint,radial(.207,-1.298,angle+.175),.005,rope);
    const p=radial(.207,-1.98,angle);
    add(new T.SphereGeometry(1,6,4).scale(.033,.06,.033).translate(p.x,p.y,p.z),'#fae6b1');
  }
  add(new T.CylinderGeometry(.079,.082,.053,10).translate(0,-1.579,0),rim);
  add(new T.SphereGeometry(1,8,5).scale(.058,.226,.058).translate(0,-1.381,0),'#ffb72a',3);
  cord(new T.Vector3(-.155,-1.578,0),new T.Vector3(.155,-1.578,0),.009,metal);
  for(const x of [-1,1]){
    const end=radial(.47,-1.734,x*1.2);
    cord(radial(.17,-1.576,x*1.2),end,.006,metal);
    add(new T.ConeGeometry(.047,.185,4).rotateZ(x*1.15).translate(end.x,end.y,end.z),'#f4b765',4);
  }
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  return geometry;
}

export function aerostats(clock:Motion):EnvironmentPart{
  const fleet:[number,number,number,number,string][]=[
    // Azimuth, envelope elevation, distance, radius and livery.
    [-40.35,-2.42,25,2.91,'#df4936'],[11,24.8,37,2.68,'#117e9c'],
    [-24,30,60,2.12,'#ea8528'],[43,3.5,51,2.79,'#543e97'],
    [79,21,29,3.45,'#db7226'],[126,5,42,3.52,'#138b82'],
    [159,17,24,3.14,'#a02a47'],[-141,10,32,2.90,'#304c9a'],
    [-88,-3,50,2.98,'#bf556f'],
  ];
  const uniforms={time:clock.time,beat:clock.beat,night:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms,defines:{AUTHORED_NIGHT:1},vertexShader:`
      uniform float time,beat;
      attribute vec4 pigment;
      varying vec3 tint,N,W;
      varying vec2 cloth;
      varying vec4 dye;
      varying float heater;
      void main(){
        dye=pigment;cloth=uv;tint=instanceColor;
        mat4 m=modelMatrix*instanceMatrix;
        float phase=m[3].x*.42+m[3].z*.177;
        float yaw=.17*sin(phase+time*.114);
        mat2 turn=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
        vec3 p=position,n=normal;
        p.xz=turn*p.xz;n.xz=turn*n.xz;
        float up=sin(time*.32+phase);
        float wave=sin(time*.52+phase*2.);
        p.y+=up*.082;p.x+=wave*.056;
        heater=mix(.12,1.,smoothstep(.15,.91,cos(time*.32+phase)))*(.90+.10*beat);
        if(dye.w>2.5&&dye.w<3.5&&length(p.xz)<.08)p.y+=(p.y+1.57)*(.18*heater+.035*sin(time*27.));
        vec4 world=m*vec4(p,1.);
        W=world.xyz;N=normalize(mat3(m)*n);
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      uniform float night;
      varying vec3 tint,N,W;
      varying vec2 cloth;
      varying vec4 dye;
      varying float heater;
      float stripe(float x,float r,float aa){return 1.-smoothstep(r-aa,r+aa,abs(x));}
      void main(){
        vec3 n=normalize(N),v=normalize(cameraPosition-W);
        vec3 key=normalize(mix(vec3(-.65,.55,-.44),vec3(.38,.31,-1.),night));
        vec3 base=dye.rgb;
        vec3 brass=vec3(.98,.49,.115),navy=vec3(.024,.054,.113);
        float burner=0.,spec=0.;
        float du=clamp(fwidth(cloth.x)*.58,.004,.5);
        float dv=clamp(fwidth(cloth.y)*.72,.0006,.068);
        if(dye.w<.5){
          float y=cloth.y,section=cloth.x;
          float edge=abs(fract(section)-.5);
          float wide=abs(fract(section*.25)-.5);
          // Striped panels, a scalloped yoke, compass diamonds and a brass collar.
          base=mix(tint,base,smoothstep(.25-du*.25,.25+du*.25,wide));
          float scallop=.044*cos(3.14159*section);
          float crest=stripe(y-.624-scallop,.112,dv);
          base=mix(base,tint*.48+navy*.52,crest);
          base=mix(base,brass,max(stripe(abs(y-.624-scallop)-.102,.008,dv),stripe(abs(y-.624-scallop)-.079,.003,dv)*.62));
          float diamond=abs(y-.624)*11.+abs(fract(section*.5)-.5)*4.2;
          base=mix(base,vec3(1.,.865,.57),1.-smoothstep(.84-dv*8.,.84+dv*8.,diamond));
          base=mix(base,brass,1.-smoothstep(.49-dv*6.,.49+dv*6.,diamond));
          base=mix(base,navy,1.-smoothstep(.135-dv,.135+dv,y));
          base=mix(base,brass,stripe(y-.131,.012,dv));
          base*=1.-.17*stripe(.5-edge,.019,du);
          float sheen=1.-edge*edge*.46;
          base*=sheen;
          burner=(1.-smoothstep(.0,.67,y))*mix(.07,.79,heater);
          spec=.038;
        }else if(dye.w<1.5)spec=.43;
        else if(dye.w<2.5){
          float weave=.5+.5*cos(cloth.y*62.83);
          base*=mix(1.,.75+.25*weave,1.-smoothstep(.02,.068,dv));
        }else if(dye.w<3.5)burner=2.+heater;
        else base=tint;
        float ndl=dot(n,key);
        vec3 direct=mix(vec3(1.02,.881,.707),vec3(.215,.31,.52),night);
        vec3 bounce=mix(vec3(.52,.54,.68),vec3(.038,.06,.14),night)*(.81+.19*n.y);
        float transmit=smoothstep(-.22,.64,dot(v,key));
        vec3 c=base*(bounce+direct*(smoothstep(-.32,1.,ndl)+.34*transmit));
        c+=direct*spec*pow(max(0.,dot(n,normalize(key+v))),26.);
        c+=vec3(1.,.295,.051)*burner*(.45+base)*(.51+1.17*night);
        c+=direct*.23*pow(1.-clamp(dot(n,v),0.,1.),3.)*smoothstep(-.35,.51,ndl);
        float fog=smoothstep(12.,112.,length(W-cameraPosition));
        c=mix(c,mix(vec3(.70,.81,.94),vec3(.029,.051,.107),night),fog*.43);
        gl_FragColor=vec4(c,1.);
        ${finish}
      }`,
  });
  const object=new T.InstancedMesh(fleetGeometry(),material,fleet.length);
  object.name='aerostat-fleet';
  const pose=new T.Object3D();
  for(const [i,[degrees,altitude,d,radius,color]] of fleet.entries()){
    const a=T.MathUtils.degToRad(degrees);
    pose.position.set(Math.sin(a)*d,1.59+d*Math.tan(T.MathUtils.degToRad(altitude)),-Math.cos(a)*d);
    pose.rotation.y=-a+i*.53;
    pose.scale.setScalar(radius);pose.updateMatrix();
    object.setMatrixAt(i,pose.matrix);
    object.setColorAt(i,new T.Color(color));
  }
  viewBatch(object,.68);
  return {object,mood(night:boolean){uniforms.night.value=Number(night);}};
}
