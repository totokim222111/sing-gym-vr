import {vaultPlatesGLSL} from '../kit/zenith';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish, vertexWorld, type Motion } from '../kit';

export function iceField(day:T.Texture,night:T.Texture){
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms:{day:{value:day},night:{value:night}},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D day,night;
      ${vaultPlatesGLSL('ringworld')}
      void main(){
        vec2 p=vWorld.xz;
        vec3 ray=normalize(vWorld-vec3(0.,1.59,0.));
        vec2 uv=vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(.416+asin(ray.y)/2.9,.002,.998));
        vec3 c=landscapeAmount>.5?nightSample(night,uv,0.).rgb:daySample(day,uv,0.).rgb;
        float coast=p.x-13.5-2.9*sin(.086*p.y)+.9*sin(.37*p.y)+.22*sin(1.3*p.y);
        float crack=abs(coast);
        float detail=1.-smoothstep(35.,92.,length(p));
        float fissure=1.-smoothstep(.055,.48,crack);
        float shelf=exp(-abs(coast+.58)*4.);
        float striae=sin(p.y*1.8+.39*p.x+2.3*sin(p.x*.72+p.y*.27));
        c*=1.+detail*(.054*striae+.14*shelf);
        float sledLine=p.x-6.18-.61*sin(p.y*.091);
        float groove=abs(abs(sledLine)-.43);
        float tracks=(1.-smoothstep(.025,.11+fwidth(groove),groove))*
          (1.-smoothstep(24.,45.,abs(p.y+5.)));
        float stepZ=fract(p.y*1.55)-.5;
        float walking=-p.x-5.48-.31*sin(p.y*.20)+(mod(floor(p.y*1.55),2.)-.5)*.32;
        float heel=length(vec2(walking*7.+stepZ*.26,stepZ*2.1));
        float prints=(1.-smoothstep(.36,.56+fwidth(heel),heel))*(1.-smoothstep(16.,33.,abs(p.y+2.)));
        c*=1.-.36*tracks-.31*prints;
        c+=vec3(.052,.075,.096)*(1.-smoothstep(.10,.19,abs(groove-.16)))*tracks;
        c=mix(c,landscapeAmount>.5?vec3(.009,.017,.039):vec3(.046,.125,.204),detail*.84*fissure);
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.PlaneGeometry(290,290).rotateX(-Math.PI/2),material);
  object.position.y=-1.48;object.name='glacier-pressure-field';return {object};
}

export function walkway(){
  const mat=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld,vNormal;
      float joint(float p,float w){return 1.-smoothstep(w,w+max(.002,fwidth(p)),p);}
      float frostNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec4 h=fract(sin(dot(i,vec2(17.13,41.17))+vec4(0.,17.13,41.17,58.30))*3481.92);
        return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
      }
      void main(){
        vec2 p=vWorld.xz;float x=abs(p.x),z=p.y;
        vec2 panel=vec2((p.x+.71)/1.42,(z+1.13)/2.26);
        vec2 cell=fract(panel)-.5;
        float seam=max(joint(.5-abs(cell.x),.012),joint(.5-abs(cell.y),.018));
        float wear=.5+.5*sin(p.x*7.1+z*1.9+1.7*sin(z*3.3-p.x*4.1));
        float id=fract(sin(dot(floor(panel),vec2(9.73,71.91)))*2347.);
        float plateShade=.81+.29*id+.12*wear;
        vec3 c=vec3(.155,.194,.229)*plateShade*(1.-.59*seam);
        vec2 fastening=(abs(cell)-vec2(.446,.463))*vec2(1.42,2.26);
        float seat=joint(length(fastening),.036);
        float bolt=joint(length(fastening+vec2(.009,-.009)),.022);
        c=mix(c,vec3(.04,.052,.062),seat*.92);
        c=mix(c,vec3(.26,.31,.345),bolt*.92);
        float grill=(smoothstep(2.16,2.23,x)-smoothstep(3.33,3.40,x))*(1.-seam);
        vec2 grate=abs(fract(vec2(p.x*18.,z*8.3))-.5);
        float bar=max(joint(grate.x,.101)*.91,joint(grate.y,.083)*.62);
        float meshDetail=1.-smoothstep(.20,1.03,max(fwidth(p.x)*18.,fwidth(z)*8.3));
        bar=mix(.26,bar,meshDetail);
        vec3 grating=mix(vec3(.034,.058,.082),vec3(.32,.38,.43),bar)*(.83+.17*wear);
        c=mix(c,grating,grill);
        float kerb=smoothstep(3.42,3.46,x);
        float frost=.64*frostNoise(p*4.4)+.36*frostNoise(p*13.3);
        float rimIce=kerb*smoothstep(.36,.73,frost+.17*smoothstep(3.63,3.80,x));
        float splice=joint(abs(fract((z+.37)/3.39+.5)-.5)*3.39,.010);
        c=mix(c,vec3(.205,.256,.288)*(1.-.47*splice),kerb);
        c=mix(c,vec3(.60,.71,.77),.77*rimIce);
        if(vNormal.y<.5){
          // Project onto the channel face in metres, including the two end caps.
          float u=abs(vNormal.x)>.5?z:p.x, h=vWorld.y;
          vec2 face=vec2(u,h);
          float splice=abs(fract(u/3.39+.5)-.5)*3.39;
          float ice=.5+.27*sin(dot(face,vec2(6.3,14.)))+.14*sin(dot(face,vec2(13.,-21.)))+.08*sin(u*28.);
          float lip=max(joint(abs(h+.35),.026),joint(abs(h+.88),.029));
          float top=abs(h+.26)-ice*.080;
          c=mix(vec3(.084,.122,.154),vec3(.224,.282,.319),lip);
          c*=1.-.48*joint(splice,.012);
          c+=vec3(.14,.16,.175)*joint(length(vec2(splice-.066,h+.49)),.024);
          c=mix(c,vec3(.52,.64,.72),.78*(1.-smoothstep(.011,.09,top)));
        }
        bool dark=landscapeAmount>.5;
        if(dark)c*=vec3(.13,.21,.32);
        float lamp=kerb*joint(abs(x-3.475),.021)*joint(abs(fract((z+1.8)/4.52)-.5),.092);
        float fade=1.-smoothstep(18.,74.,length(vWorld-cameraPosition));
        c+=vec3(.54,.65,.78)*lamp*fade*max(vNormal.y,0.)*(dark?.84:.33);
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Group();object.name='survey-walkway';
  const deck=new T.Mesh(new T.BoxGeometry(7.6,.68,108),mat);
  deck.position.set(0,-.61,-23);object.add(deck);
  for(const s of [-1,1]){
    const curb=new T.Mesh(new T.BoxGeometry(.27,.16,108),mat);
    curb.position.set(s*3.682,-.235,-23);object.add(curb);
  }
  const cables:T.BufferGeometry[]=[];
  const from=new T.Vector3(),to=new T.Vector3(),mid=new T.Vector3(),dir=new T.Vector3(),up=new T.Vector3(0,1,0);
  const lengths=[26,12,-4,-19,-34,-52,-73];
  for(const s of [-1,1])for(let i=1;i<lengths.length;i++){
    for(const h of [.23,.51]){
      for(let j=0;j<3;j++){
        const z1=T.MathUtils.lerp(lengths[i-1],lengths[i],j/3)+s*.41;
        const z2=T.MathUtils.lerp(lengths[i-1],lengths[i],(j+1)/3)+s*.41;
        from.set(s*3.56,h-.11*Math.sin(j*Math.PI/3),z1);
        to.set(s*3.56,h-.11*Math.sin((j+1)*Math.PI/3),z2);
        dir.subVectors(to,from);mid.copy(from).lerp(to,.5);
        cables.push(new T.CylinderGeometry(.012,.012,dir.length(),4,1,true)
          .applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize())).translate(mid.x,mid.y,mid.z));
      }
    }
  }
  const wireMat=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vNormal;void main(){
      vec3 c=vec3(.12,.18,.22)*(.57+.43*abs(vNormal.y));
      if(landscapeAmount>.5)c*=vec3(.23,.31,.43);
      gl_FragColor=vec4(c,1.);${finish}}`});
  object.add(new T.Mesh(mergeGeometries(cables),wireMat));
  for(const segment of cables)segment.dispose();
  return {object};
}

export function vents(clock:Motion){
  const material=new T.ShaderMaterial({uniforms:{time:clock.time},defines:{AUTHORED_NIGHT:1},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 q;varying float phase;
      void main(){q=uv;phase=instanceMatrix[3].x;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time;varying vec2 q;varying float phase;
      float hash(vec2 p){return fract(sin(dot(p,vec2(91.31,37.84)))*4327.3);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){float h=q.y;vec2 f=vec2(q.x*7.,h*5.-time*.19+phase);
        float vapor=.54*noise(f)+.31*noise(f*2.13)+.15*noise(f*4.02);
        float drift=h*h*.21+.04*h*sin(h*7.-time*.19+phase);
        float width=.018+.32*h;
        float plume=exp(-pow((q.x-.39-drift)/width,2.));
        float alpha=plume*smoothstep(.20,.69,vapor)*(1.-smoothstep(.42,1.,h))*smoothstep(0.,.045,h);
        vec3 mist=landscapeAmount>.5?vec3(.19,.22,.31):vec3(.94,.94,.89);
        gl_FragColor=vec4(mist,alpha*.66);${finish}}`});
  const sites=[[-29,-54,10,16],[43,-29,15,22],[-34,30,11,18]];
  const object=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,sites.length);
  const pose=new T.Object3D();
  sites.forEach(([x,z,width,height],i)=>{
    pose.position.set(x,-1.50+height/2,z);pose.rotation.y=Math.atan2(-x,-z);
    pose.scale.set(width,height,1);pose.updateMatrix();object.setMatrixAt(i,pose.matrix);
  });
  object.name='cryovolcanic-vents';return {object};
}
