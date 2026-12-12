import * as T from 'three';
import {canopyGLSL,contactShadows,coverageAsset,finish,seeded} from '../kit';
import type {Motion} from '../kit';
import type {canopyLight} from '../kit';
import {woodlandMoonGLSL} from './moon';

function treeSpecies(species:'maple'|'ginkgo',clock:Motion,light:ReturnType<typeof canopyLight>,ground:(x:number,z:number)=>number){
  const random=seeded(species==='maple'?715:4731);
  const {texture,ready}=coverageAsset('environments/autumn/'+species+'-coverage.webp',1024,1024);
  const geo=new T.PlaneGeometry(1,1,5,6).translate(0,.5,0),count=56;
  const shape=new Float32Array(count*4),mirror=new Float32Array(count);
  const mat=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},side:T.DoubleSide,alphaToCoverage:true,uniforms:{map:{value:texture},time:clock.time,...light.uniforms},
    vertexShader:`attribute vec4 crown;attribute float flip;varying vec2 tex;varying vec3 world,faceNormal;
      varying float strain;uniform float time;
      void main(){
        tex=vec2(.5+(uv.x-.5)*flip,uv.y);strain=crown.w;
        vec3 p=position;
        float bough=smoothstep(.25,.82,p.y);
        p.x+=bough*(crown.x+p.x*crown.y*sin(p.y*6.+crown.z));
        p.y+=bough*(1.-p.y)*crown.z*(p.x+.6)*.55;
        p.z=(crown.y*.37+.12)*(1.-min(.96,abs(p.x)*2.))*sin(p.y*2.9)+.088*sin(p.x*8.+p.y*5.)*bough;
        vec4 w=instanceMatrix*vec4(p,1.);
        w.x+=.095*bough*sin(time*.68+w.z*.41+w.y*.53);
        world=w.xyz;faceNormal=normalize(instanceMatrix[2].xyz);
        gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`${canopyGLSL}${woodlandMoonGLSL}
      varying vec2 tex;varying vec3 world,faceNormal;varying float strain;uniform sampler2D map;
      // Use the coverage-preserving mip for a pixel footprint with a little head motion.
      // The fine gaps between leaves would otherwise alternate between sky and bark.
      void main(){vec4 leaf=texture2D(map,tex,1.10);
      float aa=clamp(fwidth(leaf.a)*.84,.08,.33);
      if(leaf.a<.325-aa||(abs(world.x)<2.5&&world.y<3.55))discard;
      float foliage=smoothstep(.29,.60,tex.y)*smoothstep(.006,.035,leaf.r-leaf.b);
      vec3 sunDir=normalize(vec3(-.54,.29,-.82));
      vec3 n=gl_FrontFacing?faceNormal:-faceNormal;
      vec3 v=normalize(cameraPosition-world);
      float sunlight=canopySun(world);
      vec3 tone=mix(vec3(1.07,.79,.67),vec3(.95,1.14,.76),strain);
      vec3 c=leaf.rgb*mix(vec3(1.),tone,foliage)*mix(canopyLightAt(world),vec3(.58,.56,.48),foliage*.40);
      float thin=foliage*(.4+.6*(1.-smoothstep(.36,.90,leaf.a)));
      float backlight=pow(max(0.,dot(-v,sunDir)),2.)*(.42+.58*max(0.,dot(-n,sunDir)));
      c+=leaf.r*vec3(.74,.40,.12)*thin*(.17+.54*sunlight)*backlight;
      c=mix(c,vec3(.29,.242,.183),smoothstep(18.,114.,length(cameraPosition-world))*.76);
      if(landscapeAmount>.5){
        float pigment=dot(leaf.rgb,vec3(.2126,.7152,.0722));
        vec3 key=normalize(woodlandMoon);
        float shaft=canopyMoon(world);
        float sideLight=.16+.84*abs(dot(n,key));
        float silver=thin*pow(max(0.,dot(-v,key)),2.4)*(.37+.63*shaft);
        float bark=1.-foliage;
        vec3 moon=vec3(.48,.68,1.)*(.005+pigment*(.13+.24*shaft+.20*silver)*sideLight);
        c=moon+leaf.rgb*(.032+.070*bark*shaft)+vec3(.022,.029,.043)*shaft*bark*sideLight;
        c=mix(c,vec3(.021,.034,.059),smoothstep(18.,114.,length(cameraPosition-world))*.72);
      }
      gl_FragColor=vec4(c,smoothstep(.325-aa,.325+aa,leaf.a));${finish}}`});
  const mesh=new T.InstancedMesh(geo,mat,count),pose=new T.Object3D();
  const footprints=[];
  const crowns=[[-.10,.21,.22,.17],[.12,-.13,.35,.30],[-.044,.51,-.54,.69],[.083,-.41,.06,.94]];
  for(let i=0;i<count;i++){
    const side=i%2?1:-1,row=Math.floor(i/2)%12,outer=i>=24;
    const rear=i>=48,angle=(i-48.5)*.33+(species==='ginkgo'?.14:0),radius=29+random()*20;
    const z=rear?Math.cos(angle)*radius:14-row*9.55-(species==='ginkgo'?4.7:0)+(random()-.5)*5.6;
    const height=(species==='maple'?10.4:13.2)*(1+random()*.45);
    const x=rear?Math.sin(angle)*radius:side*((outer?16:6.40)+random()*(outer?12:3.0));
    const y=ground(x,z);pose.position.set(x,y,z);
    pose.scale.set(height*(species==='maple'?.92:.68)*(.82+random()*.48),height,height);
    pose.rotation.set(0,Math.atan2(-x,-z)+(random()-.5)*1.16,side*(-.04+random()*.14));
    footprints.push({x,y,z,yaw:.58,contact:[1.26,2.8] as const});
    shape.set(crowns[Math.floor(random()*crowns.length)],i*4);mirror[i]=random()>.5?1:-1;
    pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
  }
  geo.setAttribute('crown',new T.InstancedBufferAttribute(shape,4));geo.setAttribute('flip',new T.InstancedBufferAttribute(mirror,1));
  const object=new T.Group();mesh.name=species+'-grove';object.add(mesh,contactShadows(footprints));return {object,ready};
}

export function leafGeometry(kind:number){
  const outlines=[
    [[0,-1],[-.15,-.38],[-.63,-.41],[-.43,-.09],[-.93,.17],[-.41,.25],[-.5,.68],[-.19,.49],[0,1],[.19,.49],[.49,.68],[.4,.25],[.92,.17],[.44,-.09],[.63,-.41],[.15,-.38]],
    [[0,-1],[-.12,-.48],[-.73,.02],[-.92,.50],[-.66,.73],[-.32,.84],[-.06,.74],[0,.48],[.10,.75],[.48,.78],[.84,.59],[.91,.31],[.32,-.30],[.09,-.55]],
    [[0,-1],[-.23,-.57],[-.46,-.06],[-.41,.37],[-.18,.72],[0,1],[.27,.55],[.43,.15],[.35,-.34],[.16,-.68]],
  ];
  const p=[0,0,.17],idx:number[]=[];
  outlines[kind].forEach(([x,y],i)=>{p.push(x,y,-.11+Math.abs(x)*.09);idx.push(0,i+1,(i+1)%outlines[kind].length+1);});
  const geo=new T.BufferGeometry();geo.setIndex(idx);geo.setAttribute('position',new T.Float32BufferAttribute(p,3));return geo;
}
export function fallingLeaves(clock:Motion,kind:number){
  const geo=leafGeometry(kind),random=seeded(972+kind*516),count=112;
  const style=new Float32Array(count*4);
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:clock.time,tint:{value:new T.Color(['#b87547','#c4a558','#aa8855'][kind])}},
    vertexShader:`attribute vec4 flutter;uniform float time;varying float back,vein,gain;
      void main(){float phase=flutter.x+time*flutter.z;
      vec3 p=instanceMatrix[3].xyz;
      float fallHeight=mix(10.8,6.4,step(-14.,p.z));
      p.y=mod(p.y-time*flutter.y,fallHeight)-.07;
      float fade=smoothstep(-.07,.16,p.y)*(1.-smoothstep(fallHeight-.68,fallHeight-.07,p.y));
      float breeze=pow(.5+.5*sin(time*.35+p.z*.17),5.);
      p.x+=sin(phase*.75)*.32+.87*breeze*sin(phase*.32);
      p.z+=.44*sin(phase*.52);float a=phase+sin(phase*.83),b=.5+1.02*sin(phase);
      vec3 l=position*flutter.w;
      l=vec3(l.x,l.y*cos(b)-l.z*sin(b),l.y*sin(b)+l.z*cos(b));
      p+=vec3(l.x*cos(a)-l.z*sin(a),l.y,l.x*sin(a)+l.z*cos(a))*fade;
      back=.41+.57*abs(cos(a)*sin(b));vein=abs(position.x);gain=.73+.27*sin(flutter.x*4.5);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`uniform vec3 tint;varying float back,vein,gain;void main(){
      vec3 c=tint*(.41+1.22*back)*gain*(1.-.22*exp(-vein*19.));
      gl_FragColor=vec4(c,1.);${finish}}`});
  const mesh=new T.InstancedMesh(geo,mat,count),m=new T.Matrix4();
  for(let i=0;i<count;i++){
    const nearby=i<30;
    m.makeTranslation((i%2?1:-1)*(4.15+random()*(nearby?4.0:13)),random()*10.8,nearby?5-random()*19:-14-random()*57);
    mesh.setMatrixAt(i,m);style.set([random()*12,.4+random()*.5,.64+random()*1.2,.071+random()*(nearby?.075:.049)],i*4);
  }
  geo.setAttribute('flutter',new T.InstancedBufferAttribute(style,4));mesh.frustumCulled=false;
  mesh.name='falling-leaf-'+kind;return {object:mesh};
}
export function grove(clock:Motion,light:ReturnType<typeof canopyLight>,ground:(x:number,z:number)=>number){
  return [treeSpecies('maple',clock,light,ground),treeSpecies('ginkgo',clock,light,ground),...[0,1,2].map(k=>fallingLeaves(clock,k))];
}
