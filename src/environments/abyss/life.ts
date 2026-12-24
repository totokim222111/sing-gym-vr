import * as T from 'three';
import {finish,seeded,type EnvironmentPart,type Motion} from '../kit';
import {boxView} from '../kit/boxView';
import type {SetFile} from './blocks';
import {causticGLSL,seaUniforms,waterGLSL,type Grain,type Swim} from './light';

const range=(n:number,make:(i:number)=>number[])=>Array.from({length:n},(_,i)=>make(i));
/**
 * Whale and calf, a school of silver fish, a turtle and far jellyfish. One program swims them all:
 * every path is a closed curve whose length in beats divides 960, so the clock may wrap unseen.
 */
export function animals(clock:Motion,grain:Grain,swim:Swim,set:SetFile):EnvironmentPart{
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...seaUniforms(clock,grain),pulse:swim.pulse},
    vertexShader:`attribute vec4 color,own;attribute vec2 uv1;uniform float pulse;
      varying vec3 vWorld,vNormal,base,keep,fill;varying vec2 chart;flat varying float kind;
      ${waterGLSL}
      const float TURN=6.2831853;
      vec3 whalePath(float t){return vec3(-4.+29.*cos(t),17.5+2.2*sin(t*2.+.6),-10.+21.*sin(t));}
      vec3 fishPath(float t){return vec3(-18.5+5.5*sin(t),4.4+1.2*sin(t*2.+1.),-8.+10.*cos(t));}
      vec3 turtlePath(float t){return vec3(14.8*sin(t),5.9+1.5*cos(t),-14.8*cos(t));}
      void main(){
        kind=uv.x;base=color.rgb*color.rgb;chart=uv1*.01;float unit=modelMatrix[0][0],give=color.a*color.a;
        vec3 p=position*unit,n=normal,at,f=vec3(1.,0.,0.);float roll=0.;
        if(kind<32.5){ // Tail beat of eight beats; the wave runs from the shoulders to the flukes.
          float s=max(0.,2.2-p.x)/9.2,w=TURN*pulse/8.+own.w+p.x*.42,lift=s*s*1.05;
          n.x+=n.y*lift*.42*cos(w)*-1.;p.y+=lift*sin(w)+give*give*.55*sin(TURN*pulse/16.+own.w);p.z*=1.-.05*give;
          float t=TURN*(pulse/192.+own.x)-2.02;at=whalePath(t);f=whalePath(t+.02)-at;
          vec3 inward=normalize(vec3(-4.,0.,-10.)-vec3(at.x,0.,at.z));at+=inward*own.y+vec3(0.,own.y*-.38,0.);p*=own.z;roll=-.20;
        }else if(kind<33.5){ // Every fish follows the same line a moment later, so the turn runs through the school.
          float t=TURN*pulse/64.-own.w;at=fishPath(t);f=fishPath(t+.03)-at;at+=own.xyz+.16*sin(time*vec3(.7,.9,.6)+own.zxy*3.);
          p.z+=.030*sin(time*7.+own.w*40.+p.x*14.)*(.35-p.x*2.2);p*=1.15+.35*sin(own.x*9.);roll=.5*sin(t*1.);
        }else if(kind<34.5){
          float t=TURN*pulse/240.+own.x,w=TURN*pulse/8.;p.y+=give*(.42*sin(w)+.10);p.x-=give*.20*cos(w);at=turtlePath(t);f=turtlePath(t+.02)-at;roll=-.24;p*=own.z;
        }else{
          float w=TURN*pulse/8.+own.w,open=.5+.5*sin(w);p.xz*=1.+(p.y<.2?.16*open*(1.-give):0.);p.y*=1.-.08*open;
          p.xz+=give*.55*vec2(sin(time*.5+p.y*1.6+own.w),cos(time*.43+p.y*1.4+own.w));at=own.xyz+vec3(.6*sin(time*.07+own.w),.7*sin(time*.11+own.w*2.),0.);p*=1.5;
        }
        f=normalize(f);vec3 r=normalize(cross(f,vec3(0.,1.,0.))),u=cross(r,f);float cr=cos(roll),sr=sin(roll);vec3 u2=u*cr+r*sr,r2=r*cr-u*sr;
        vWorld=at+f*p.x+u2*p.y+r2*p.z;vNormal=normalize(f*n.x+u2*n.y+r2*n.z);
        vec3 d=vWorld-cameraPosition;float l=length(d);d/=l;l=max(0.,l-9.)*(kind<32.5?.55:1.);keep=through(l);fill=water(d)*(.86+.40*shafts(d)*smoothstep(-.05,.45,dot(d,SUN)))*veil(l);
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base,keep,fill;varying vec2 chart;flat varying float kind;
      ${waterGLSL}${causticGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),pigment=base;if(!gl_FrontFacing)n=-n;
        float gloss=.25,thin=0.,sun=1.;
        if(kind<32.5){
          vec3 m=texture2D(surface,chart*vec2(.11,.23)).rgb,k=texture2D(surface,chart*vec2(.41,.63)).rgb;pigment*=.72+.40*m.r+.22*k.r;
          // Throat grooves from the chin to the navel, fading out at both ends.
          float belly=smoothstep(1.72,1.95,chart.y)*(1.-smoothstep(3.0,3.14,chart.y))*smoothstep(.2,1.6,chart.x)*(1.-smoothstep(6.3,6.9,chart.x));
          float q=chart.y*9.5,w=fwidth(q),line=1.-smoothstep(.10,.22+w,abs(fract(q)-.5));pigment*=1.-.62*line*belly*(1.-smoothstep(.5,1.4,w));
          // The mouth, a long line that dips under the eye.
          float lip=1.50+.10*smoothstep(5.,3.9,chart.x);pigment*=1.-.60*(1.-smoothstep(.012,.035,abs(chart.y-lip)))*smoothstep(3.9,4.3,chart.x)*(1.-smoothstep(7.,7.1,chart.x));
          pigment=mix(pigment,vec3(.42,.45,.43),smoothstep(.76,.86,k.g*.7+m.r*.3)*.30);gloss=.35;
        }else if(kind<33.5){gloss=1.;}
        else if(kind<34.5){ // Shell plates.
          if(chart.y<4.){vec2 q=chart*vec2(4.1,3.7);q.x+=.5*mod(floor(q.y+.5),2.);vec2 e=abs(fract(q)-.5);float seam=smoothstep(.40,.48,max(e.x,e.y));pigment*=(.7+.7*texture2D(surface,chart*1.9).r)*(1.-.5*seam);}
          else pigment*=.7+.5*texture2D(surface,vWorld.xy*1.7).g;
        }else thin=.8;
        float waves=caustic(vWorld,.6),up=.5+.5*n.y,nl=dot(n,SUN);
        vec3 light=mix(vec3(.105,.205,.230),vec3(.150,.370,.435),up)+vec3(.95,1.22,1.05)*waves*mix(max(0.,nl),.75,thin);
        vec3 c=pigment*light+vec3(.55,.80,.76)*gloss*(.45*waves*pow(max(0.,dot(n,normalize(v+SUN))),22.)+.10*pow(1.-max(0.,dot(n,v)),3.));
        if(kind>32.5&&kind<33.5)c+=water(reflect(-v,n))*.75;
        gl_FragColor=vec4(c*keep+fill,1.);${finish}
      }`});
  const object=new T.Group();object.name='sea-life';const random=seeded(31),spread=(r:number)=>(random()-random())*r;
  const homes:{mesh:T.Mesh,box:T.Box3}[]=[],view=boxView(),centre=new T.Vector3(),TURN=2*Math.PI;
  const add=(name:string,rows:number[][],x:number,y:number,z:number)=>{
    const g=new T.InstancedBufferGeometry();g.instanceCount=rows.length;g.setAttribute('own',new T.InstancedBufferAttribute(new Float32Array(rows.flat()),4));
    // The shader places every animal itself; the object only stands where its kind lives.
    const mesh=new T.Mesh(g,material);mesh.name=name;mesh.frustumCulled=false;mesh.position.set(x,y,z);object.add(mesh);const box=new T.Box3();homes.push({mesh,box});
    const unit={get value(){return mesh.scale.x;},set value(v){mesh.scale.setScalar(v);}};set.shape(name,g,unit);
  };
  add('whale',[[0,0,1,0],[-.040,3.6,.42,1.4]],-4,26,-34);
  add('fish',range(56,i=>[spread(2.6),spread(1.25),spread(2.4),i/56*.62]),-18,6,-8);
  add('turtle',[[.62,0,1.15,0]],15,7,-6);
  add('jelly',[[27,7.5,-13,0],[33,11,-24,1.7],[30,3.5,4,3.1],[24,12.5,-1,4.4],[38,6.5,-6,5.2],[21,5.5,-26,2.3],[26,9.5,14,.8]],32,8,-8);
  const [whales,school,turtle,jellies]=homes;
  school.box.set(new T.Vector3(-29,0,-22),new T.Vector3(-9,9,6));jellies.box.set(new T.Vector3(18,-2,-29),new T.Vector3(41,16,17));
  return {object,update(_t,beat,camera){
    swim.advance(beat);
    // The same curves as in the shader, only to know which way each animal is.
    let t=TURN*swim.pulse.value/192-2.1;whales.box.makeEmpty().expandByPoint(centre.set(-4+29*Math.cos(t),17.5,-10+21*Math.sin(t))).expandByScalar(11);
    t=TURN*(swim.pulse.value/240+.62);turtle.box.makeEmpty().expandByPoint(centre.set(14.8*Math.sin(t),5.9+1.5*Math.cos(t),-14.8*Math.cos(t))).expandByScalar(1.6);
    const looking=view.aim(camera);for(const {mesh,box} of homes)mesh.visible=!!mesh.geometry.index&&(!looking||view.sees(box));
  }};
}
/** Marine snow just outside the glass and a warm spring on the far ledge. */
export function drift(clock:Motion,grain:Grain,vent:readonly number[]):EnvironmentPart{
  const n=300,random=seeded(9),p=new Float32Array(n*3);for(let i=0;i<n*3;i++)p[i]=random();
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));
  const snow=new T.Points(g,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:clock.time},
    vertexShader:`varying float a;${waterGLSL}
      void main(){vec3 q=fract(position+vec3(time*.0021+.012*sin(time*.11+position.y*20.),-time*(.0016+.0012*position.x),time*.0013))*vec3(44.,17.,44.)-vec3(22.,1.2,22.);
        float r=length(q),clear=smoothstep(10.7,11.6,r)*smoothstep(3.7,4.2,abs(q.x)+step(5.2,q.y)*9.+step(0.,q.z)*9.);vec4 m=viewMatrix*vec4(q,1.);
        a=clear*(1.-smoothstep(16.,24.,r))*(.18+.42*position.z);gl_PointSize=clamp((.6+position.z)*projectionMatrix[1][1]*26./-m.z,1.5,5.);gl_Position=projectionMatrix*m;}`,
    fragmentShader:`varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(.42,.66,.68,a*(1.-smoothstep(.18,.5,d)));${finish}}`}));
  snow.name='marine-snow';snow.frustumCulled=false;snow.renderOrder=4;
  const plume=new T.PlaneGeometry(5,11);plume.translate(0,5,0);
  const smoke=new T.Mesh(plume,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time:clock.time,surface:{value:grain.surface.texture}},
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform sampler2D surface;uniform float time;void main(){
      float lean=.5+.16*q.y*sin(q.y*3.-time*.12),wide=.07+.30*q.y;float a=texture2D(surface,vec2(q.x*.28,q.y*.42-time*.016)).r,b=texture2D(surface,vec2(q.x*.47+.4,q.y*.75-time*.027)).r;
      float body=exp(-pow((q.x-lean+(a-.5)*.45*q.y)/wide,2.)*2.2)*smoothstep(0.,.05,q.y)*(1.-smoothstep(.45,1.,q.y));
      gl_FragColor=vec4(mix(vec3(.150,.130,.095),vec3(.055,.120,.150),smoothstep(.1,.8,q.y)),body*smoothstep(.25,.75,a*.6+b*.5)*.75);${finish}}`}));
  smoke.name='warm-spring';smoke.position.set(vent[0],vent[1],vent[2]);smoke.rotation.y=-Math.atan2(vent[0],-vent[2]);smoke.renderOrder=3;
  const object=new T.Group();object.add(snow,smoke);return {object};
}
