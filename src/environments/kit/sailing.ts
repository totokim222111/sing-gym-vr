import * as T from 'three';
import {finish,type Motion,type EnvironmentPart} from './core';

type Point=[number,number,number];
type Venue='lake'|'coast';
const up=new T.Vector3(0,1,0);

// The topsides and sails are lofted from sections. The mirror only needs the
// silhouette, so hardware, ropes and the far side of the hull are left out.
function sloop(venue:Venue){
  const positions:number[]=[],pigment:number[]=[],coords:number[]=[],faces:number[]=[],mirror:number[]=[];
  const timber='#9c5937',edge='#432e31',bronze='#dc9a51',cloth='#fff1cb';
  const accent=venue==='lake'?'#da472d':'#19506e';
  function surface(cols:number,rows:number,tint:string,type:number,reflect:boolean,
    point:(u:number,v:number)=>Point){
    const base=positions.length/3,color=new T.Color(tint);
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const u=i/cols,v=j/rows;
      positions.push(...point(u,v));coords.push(u,v);pigment.push(color.r,color.g,color.b,type);
      if(i&&j){
        const d=base+j*(cols+1)+i,c=d-1,b=d-cols-1,a=b-1;
        faces.push(a,b,d,a,d,c);
        if(reflect)mirror.push(a,b,d,a,d,c);
      }
    }
  }
  function spar(from:Point,to:Point,r:number,tint:string,reflected=false){
    const origin=new T.Vector3(...from),along=new T.Vector3(...to).sub(origin);
    const q=new T.Quaternion().setFromUnitVectors(up,along.clone().normalize());
    surface(r>.034?7:4,1,tint,0,reflected,(u,v)=>{
      const a=u*Math.PI*2;
      return new T.Vector3(Math.sin(a)*r,0,Math.cos(a)*r).applyQuaternion(q)
        .addScaledVector(along,v).add(origin).toArray();
    });
  }
  const breadth=(u:number)=>(.57+.54*Math.sin(Math.PI*u))*(1-u**5);
  const gunwale=(u:number)=>.62+.19*(u*2-.82)**2+.11*u**4;
  for(const k of [-1,1]){
    const skin=(v:number,w:number,y:number,r:number,col:string)=>
      surface(16,1,col,0,k===1,(u,j)=>[
        -3.22+6.8*u+((j?y:v)-1)*.63*(u-.42),
        gunwale(u)*(j?y:v),k*breadth(u)*(j?r:w),
      ]);
    skin(-.4,.54,.4,.88,'#1b3547');
    skin(.4,.88,.76,.994,'#f3dcae');skin(.76,.994,.91,1,accent);skin(.91,1,1,.98,edge);
    for(let i=1;i<=4;i++){
      const u=.26+i*.098,x=-3.22+6.8*u,z=k*(breadth(u)*.963+.015);
      spar([x,.374,z],[x,.374,z+k*.022],.061,edge);
    }
    spar([-2.68,.79,k*.6],[.17,6.18,0],.013,edge);
    spar([.12,4,0],[.12,.62,k*.99],.012,edge);
    for(let i=0;i<5;i++){
      const u=.16+.136*i;
      const p:Point=[-3.22+6.8*u,gunwale(u),breadth(u)*k];
      spar(p,[p[0],p[1]+.208,p[2]],.019,bronze);
    }
  }
  spar([.18,5.64,0],[3.52,.97,0],.014,edge);
  surface(16,1,timber,0,false,(u,v)=>[-3.22+6.8*u,gunwale(u),breadth(u)*1.96*(v-.5)]);
  surface(1,1,edge,0,false,(u,v)=>[-3.22+.265*(1-v),gunwale(0)*v,(u-.5)*(.82+.30*v)]);
  surface(14,1,edge,0,false,(u,v)=>[-.58+(v-.5)*2.33,.57+.42*Math.sin(u*Math.PI),.77*Math.cos(u*Math.PI)]);
  surface(14,1,cloth,0,false,(u,v)=>[-.58+(v-.5)*2.56,.89+.21*Math.sin(u*Math.PI),.77*Math.cos(u*Math.PI)]);
  spar([.12,.68,0],[.12,6.79,0],.055,bronze,true);
  spar([.07,1.51,0],[-2.86,1.37,.34],.059,timber,true);
  spar([.12,6.76,0],[.12,6.91,0],.08,edge);
  surface(8,3,'#ef5b32',2,false,(u,v)=>[.12-u*1.29,6.69-(1-u*.89)*.43*v,.015]);
  surface(8,13,cloth,1,true,(u,v)=>{
    const width=2.8*(1-v**1.34)+.085;
    return [.025-u*width,1.62+4.74*v-.14*u*(1-v),
      width*(.139*u+.181*Math.sin(Math.PI*u)*(.64+.36*Math.sin(Math.PI*v)))];
  });
  surface(8,11,cloth,1,true,(u,v)=>{
    const width=2.79*(1-v)+.046;
    return [.46-.13*v+u*width,1.37+4.08*v-.255*u*(1-v),.09+width*(.03+.21*Math.sin(Math.PI*u))];
  });
  for(const [x,y,z] of [[.12,6.83,0],[-2.64,1.07,.7],[-2.64,1.07,-.7]]){
    surface(6,4,'#ffdc77',3,false,(u,v)=>{
      const a=u*Math.PI*2,w=.088*Math.sin(Math.PI*v);
      return [x+w*Math.cos(a),y+(v-.5)*.2,z+w*Math.sin(a)];
    });
  }
  const hull=new T.BufferGeometry();
  hull.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  hull.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  hull.setAttribute('paint',new T.Float32BufferAttribute(pigment,4));
  hull.setIndex(faces);hull.computeVertexNormals();
  const reflection=new T.BufferGeometry();
  for(const [key,attr] of Object.entries(hull.attributes))reflection.setAttribute(key,attr);
  reflection.setIndex(mirror);
  return {hull,reflection,accent};
}

const vertex=`
attribute vec4 paint;
varying vec4 dye;
varying vec2 st;
varying vec3 p,n;
uniform float time,waterline;
void main(){
  st=uv;
  dye=paint;
  vec3 pos=position;
  if(paint.w>.5&&paint.w<1.5){
    pos.z+=.077*sin(3.14159*uv.x)*(1.-uv.y)*sin(time*1.15-uv.y*2.);
  }
  if(paint.w>1.5&&paint.w<2.5){
    pos.z+=.25*uv.x*sin(time*3.8-uv.x*5.7);
    pos.y+=.09*uv.x*sin(time*3.8-uv.x*6.+1.3);
  }
  p=(modelMatrix*vec4(pos,1.)).xyz;
  n=mat3(modelMatrix)*normal;
  #ifdef MIRROR
    float h=max(0.,p.y-waterline);
    p.y=waterline-h;
    p.x+=min(.24,h*.058)*sin(17.*h+time*.87);
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const fragment=`
varying vec4 dye;
varying vec2 st;
varying vec3 p,n;
uniform vec3 accent,key,air;
uniform float time,waterline;
void main(){
  vec3 color=dye.rgb;
  float light=.57+.38*abs(dot(normalize(n),normalize(vec3(-.72,.33,.6))));
  if(dye.w>.5&&dye.w<1.5){
    float aa=max(.002,.55*fwidth(st.y));
    float stripe=1.-smoothstep(.081-aa,.081+aa,abs(st.y-.263));
    float band=1.-smoothstep(.024-aa,.024+aa,abs(st.y-.119));
    float rising=1.-smoothstep(.052-aa,.052+aa,abs(st.y-.743));
    float thread=1.-smoothstep(.018,.060,aa);
    float seam=(1.-smoothstep(.021,.054+aa*9.,abs(fract(st.y*9.+.5)-.5)))*thread;
    color=mix(color,accent,max(stripe,rising));
    color=mix(color,vec3(.95,.455,.08),band);
    light=(.63+.32*sin(st.x*2.89+.4)+.022*cos(st.y*56.55)*thread-.085*seam);
  }
  color=mix(color*light*key,air,.095);
  // After dark the cloth is one more moonlit shape: little pigment, no glow of its own.
  color=mix(color,mix(vec3(dot(color,vec3(.2126,.7152,.0722))),color,.42)*vec3(.066,.086,.138),nightAmount);
  if(dye.w>2.5)color=dye.rgb*(1.+nightAmount);
  #ifdef MIRROR
    vec3 ray=p-cameraPosition;
    vec2 q=cameraPosition.xz+ray.xz*((waterline-cameraPosition.y)/min(ray.y,-.0001));
    float ripple=sin(8.2*q.y+q.x*2.7+time*1.28+.88*sin(q.x*3.4-time*.81));
    float fidelity=1.-smoothstep(.7,3.1,fwidth(dot(q,vec2(2.7,8.2))));
    float textureStrength=.67+.33*ripple*fidelity;
    float strength=.81*(1.-.42*smoothstep(.1,5.,waterline-p.y));
    gl_FragColor=vec4(color*vec3(.71,.94,1.),textureStrength*strength);
  #else
    if(p.y<waterline)discard;
    gl_FragColor=vec4(color,1.);
  #endif
  ${finish}
}`;

/** Wind in a moored boat. Both eyes project the same geometry below the
 * non-depth-writing water. Break up that image at the ray / water intersection. */
export function sailing(venue:Venue,clock:Motion):EnvironmentPart{
  const lake=venue==='lake',waterline=lake?-.5:-1.66;
  const {hull,reflection,accent}=sloop(venue);
  const uniforms={
    time:clock.time,waterline:{value:waterline},accent:{value:new T.Color(accent)},
    key:{value:new T.Color(lake?'#fff6e2':'#ffdcaf')},air:{value:new T.Color(lake?'#a0cbdb':'#daa876')},
  };
  const paint=(mirror:boolean)=>new T.ShaderMaterial({
    defines:{AUTHORED_NIGHT:1,...(mirror?{MIRROR:1}:{})},
    uniforms,transparent:mirror,depthWrite:!mirror,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:vertex,fragmentShader:fragment,
  });
  const object=new T.Group(),rig=new T.Group();
  const boat=new T.Mesh(hull,paint(false)),image=new T.Mesh(reflection,paint(true));
  boat.name='wind-filled-sloop';image.name='sloop-reflection';image.renderOrder=-4;
  reflection.computeBoundingSphere();
  reflection.boundingSphere!.center.y*=-1;
  reflection.boundingSphere!.radius+=.45;
  rig.add(boat,image);object.add(rig);
  const wake=new T.Mesh(new T.PlaneGeometry(12,7).rotateX(-Math.PI/2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time:clock.time},
    vertexShader:`varying vec2 q;
      void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time;varying vec2 q;
    void main(){
      vec2 w=q*vec2(.34,.94);
      float d=length(w)+.038*sin(q.x*3.1+time*1.44)+.037*sin(q.x*4.19+q.y*1.33-time*1.1);
      float band=sin(d*14.-time*1.94);
      float aa=1.-smoothstep(.12,.42,fwidth(d));
      float a=smoothstep(.67,1.07,d)*(1.-smoothstep(1.08,1.9,d));
      float foam=smoothstep(.4,.95,band)*aa*.61;
      gl_FragColor=vec4(mix(vec3(.023,.074,.067),vec3(.85,.95,1.),foam),.47*a);
      ${finish}
    }`,
  }));
  wake.renderOrder=-3;wake.name='hull-ripples';object.add(wake);
  // Leave the two modes' different HUD positions and the partner's right-hand
  // platform clear even at the extremes of the mooring swing.
  const yaw=lake?.38:-.39;
  const update=(t:number)=>{
    object.position.set((lake?-30.6:35.7)+Math.sin(.044*t)*.68,waterline,lake?-35.75:-36.5);
    object.rotation.y=yaw+Math.sin(.085*t)*.097;
    rig.position.y=.035*Math.cos(t*.89);
    rig.rotation.set(.062+.048*Math.sin(t*.58),0,.017*Math.cos(t*.48));
  };
  update(0);
  return {object,update};
}
