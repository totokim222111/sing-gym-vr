import {viewBatch} from '../kit/viewBatches';
import * as T from 'three';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {assemble,birds,canopyGLSL,canopyLight,contactShadows,finish,fogGLSL,fogUniforms,imageAsset,motion,pairedRow,panorama,ridge,routeProps,seeded,skyDome,surfaceAtlas,vertexWorld} from '../kit';
import {grove,leafGeometry} from './grove';
import {understory} from './understory';
import {moonDirection,woodlandMoonGLSL} from './moon';
import type {Motion} from '../kit';
import type {Placement} from '../kit/route';

export const meta={id:'autumn',title:'가을 숲',description:'은행잎과 단풍잎 사이로 늦은 햇살이 비치는 산책길',thumb:'environments/autumn/thumb.webp'};
const direction=[-.54,.29,-.82] as const;
const nightHaze='#25384e';
const streamZ=-34.5;
const creek=(x:number)=>streamZ+x*.15+1.18*Math.sin(x*.10);
function terrain(x:number,z:number){
  const bank=T.MathUtils.smoothstep(Math.abs(x),10,37),rear=T.MathUtils.smoothstep(z,10,33);
  const rise=Math.max(bank,rear)*(.98+.65*Math.sin(z*.14+x*.18)+.42*Math.cos(x*.32-z*.24));
  const bed=Math.exp(-((z-creek(x))**2)/12);
  return -.21+rise*(1.-bed)-1.03*bed;
}
export const settings:EnvironmentSettings={lighting:{direction,key:'#ffe0aa',sky:'#a9b9ce',ground:'#7d7d90',rim:'#edc38a',fog:'#ad9e8d',
  deck:{material:'timber',pigment:'#69523d',ring:'#8e806a'}},lights:{direction,ambient:'#8493ad',tint:'#f8e6c8'},
  fog:{color:'#ad9e8d',near:29,far:153},exposure:.96,laneContrast:.57,probe:'environments/probes/autumn.png',floor:terrain};

function lanternLight(places:Placement[]){
  const lanterns=places.filter(place=>place.model==='lantern');
  const uniforms={lanternAt:{value:lanterns.map(({x,y,z})=>new T.Vector3(x,y+1.30,z))}};
  const shader=`
    uniform vec3 lanternAt[${lanterns.length}];
    vec3 lanternBounce(vec3 world,vec3 normal){
      float light=0.;
      for(int i=0;i<${lanterns.length};i++){
        vec3 d=lanternAt[i]-world;
        if(abs(d.z)<4.){
          float toward=max(0.,dot(normal,normalize(d)));
          float range=1.-.96*smoothstep(24.,46.,-lanternAt[i].z);
          light+=exp(-dot(d,d)*.22)*(.24+.76*toward)*(1.-smoothstep(3.,4.,abs(d.z)))*range;
        }
      }
      return vec3(.33,.184,.063)*light;
    }`;
  return {uniforms,shader};
}

function ground(clock:Motion,light:ReturnType<typeof canopyLight>,lanterns:ReturnType<typeof lanternLight>){
  const {texture,ready}=imageAsset('environments/autumn/soil-tile.webp');
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;
  const geo=new T.PlaneGeometry(208,160,28,96).rotateX(-Math.PI/2).translate(0,0,-41);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,terrain(p.getX(i),p.getZ(i)));
  geo.computeVertexNormals();
  const mat=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms:{soil:{value:texture},...light.uniforms,...fogUniforms(settings),...lanterns.uniforms},vertexShader:vertexWorld,
    fragmentShader:`${fogGLSL}${canopyGLSL}${woodlandMoonGLSL}${lanterns.shader}uniform sampler2D soil;
      void main(){
        vec2 p=vWorld.xz;
        float edge=abs(p.x+.17*sin(p.y*.81))+.16*sin(p.y*1.45);
        float bank=smoothstep(2.28,3.63,edge);
        vec3 a=texture2D(soil,p*.46).rgb,b=texture2D(soil,mat2(.8,-.6,.6,.8)*p*.33).rgb;
        vec3 grit=texture2D(soil,p*1.58).rgb;
        float mottling=.5+.5*sin(p.x*.72+p.y*.28+2.*sin(p.y*.53));
        vec3 c=mix(a,b,bank*(.18+.30*mottling))*(.76+.62*grit);
        c*=mix(vec3(1.21,1.07,.88),vec3(.69,.69,.56)*(.80+.36*mottling),bank);
        if(landscapeAmount>.5){
          float pigment=dot(c,vec3(.2126,.7152,.0722));
          float forwardFade=1.-.63*smoothstep(22.,69.,-p.y);
          vec3 moon=canopyMoonlight(vWorld,pigment)*forwardFade;
          c=moon+c*.044+lanternBounce(vWorld,normalize(vNormal));
        }else c*=canopyLightAt(vWorld);
        float wet=1.-smoothstep(-.86,-.38,vWorld.y);
        c=mix(c,c*vec3(.28,.43,.44),wet);
        gl_FragColor=vec4(aerial(c),1.);${finish}}`});
  const object=new T.Group();object.add(new T.Mesh(geo,mat));
  const water=new T.PlaneGeometry(208,8.1,28,1).rotateX(-Math.PI/2),bank=water.attributes.position;
  for(let i=0;i<bank.count;i++)bank.setXYZ(i,bank.getX(i),-.64,bank.getZ(i)+creek(bank.getX(i)));
  const stream=new T.Mesh(water,new T.ShaderMaterial({uniforms:{time:clock.time,...light.uniforms,...fogUniforms(settings)},vertexShader:vertexWorld,
    fragmentShader:`${fogGLSL}${canopyGLSL}uniform float time;
    void main(){vec2 p=vWorld.xz;
      float flow=p.x*1.22-time*1.8;
      float chop=sin(flow+p.y*13.+sin(p.x*1.71+p.y*4.2))*sin(flow*.71-p.y*16.);
      float glint=smoothstep(.51,.93,chop)*(.35+.65*canopySun(vWorld));
      float sky=smoothstep(-.8,.5,sin(p.x*.43+p.y*.9));
      vec3 c=mix(vec3(.066,.101,.10),vec3(.23,.27,.26),sky)+vec3(.26,.22,.13)*glint;
      gl_FragColor=vec4(aerial(c),1.);${finish}}`}));
  stream.name='woodland-creek';object.add(stream);
  return {object,ready,mood(night:boolean){mat.uniforms.haze.value.set(night?nightHaze:settings.fog.color);}};
}
function stones(atlas:T.Texture,light:ReturnType<typeof canopyLight>,lanterns:ReturnType<typeof lanternLight>){
  const random=seeded(463),geo=new T.IcosahedronGeometry(1,1),p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=.94+.11*Math.sin(x*13+y*7+z*19);
    p.setXYZ(i,x*f,y*f,z*f);
  }
  geo.computeVertexNormals();
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms:{atlas:{value:atlas},...light.uniforms,...lanterns.uniforms},vertexShader:`
    varying vec3 w,n,tint;void main(){vec4 world=instanceMatrix*vec4(position,1.);
      w=world.xyz;n=normalize(mat3(instanceMatrix)*normal);tint=instanceColor;
      gl_Position=projectionMatrix*modelViewMatrix*world;}`,
    fragmentShader:`${canopyGLSL}${woodlandMoonGLSL}${lanterns.shader}uniform sampler2D atlas;varying vec3 w,n,tint;
      void main(){vec2 p=vec2(w.x+sin(w.z*.7)*.33,w.z*.76+w.y);
      vec3 mineral=textureGrad(atlas,fract(p)*.49+vec2(.005,.505),dFdx(p)*.49,dFdy(p)*.49).rgb;
      float light=max(0.,dot(normalize(n),normalize(vec3(-.54,.29,-.82))));
      vec3 shade=mix(vec3(.31,.35,.39),vec3(1.02,.88,.68),light);
      float ao=mix(.47,1.,smoothstep(-.20,-.07,w.y));
      vec3 c=tint*mineral*1.45*shade*ao*canopyLightAt(w);
      float air=smoothstep(25.,110.,length(w.xz))*.62;
      vec3 haze=vec3(.28,.25,.21);
      if(landscapeAmount>.5){
        float albedo=dot(tint*mineral,vec3(.2126,.7152,.0722));
        float moon=max(0.,dot(normalize(n),normalize(woodlandMoon)));
        c=vec3(.45,.66,.96)*(.007+albedo*(.13+.66*moon)*ao*(.58+.61*canopyMoon(w)));
        c+=lanternBounce(w,normalize(n))*.70;
        haze=vec3(.024,.038,.057);
      }
      gl_FragColor=vec4(mix(c,haze,air),1.);${finish}}`});
  const count=134,mesh=new T.InstancedMesh(geo,material,count),pose=new T.Object3D(),color=new T.Color(),footprints=[];
  const far=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),material,count);
  mesh.count=far.count=0;
  for(let i=0;i<count;i++){
    const side=i%2?1:-1,shore=i>=106;
    const x=side*(shore?2.95+random()*14:3.08+.32*random()),
      z=shore?creek(x)+(i%4<2?-1:1)*(2.5+random()*.9):9-Math.floor(i/2)*1.17+random()*.69;
    pose.position.set(x,terrain(x,z),z);
    pose.rotation.set(random()*.35,random()*6,random()*.27);pose.scale.set(.14+random()*(shore?.55:.24),.09+random()*(shore?.41:.16),.23+random()*.30);
    const group=x*x+z*z>16*16?far:mesh;
    pose.updateMatrix();group.setMatrixAt(group.count,pose.matrix);
    group.setColorAt(group.count++,color.set('#948570').multiplyScalar(.80+random()*.42));
    if(!shore)footprints.push({x,y:pose.position.y,z,yaw:pose.rotation.y,contact:[pose.scale.x*1.48,pose.scale.z*1.43] as const});
  }
  const object=new T.Group();mesh.name='weathered-trail-stones';far.name=mesh.name+'-far';
  viewBatch(mesh);viewBatch(far);object.add(mesh,far,contactShadows(footprints));return {object};
}
function shafts(){
  const object=new T.Group(),material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;void main(){float width=.115+.14*(1.-q.y);
      float x=(q.x-.5)/width;float a=exp(-x*x)*sin(q.y*3.14159);
      float filaments=.70+.30*cos(x*9.)*cos(x*4.);
      gl_FragColor=vec4(.64,.40,.18,a*filaments*.30);
      if(landscapeAmount>.5){
        float edge=exp(-1.34*x*x)*sin(q.y*3.14159);
        vec3 ray=normalize(nightRay);
        float bearing=abs(atan(ray.x,-ray.z));
        float clear=smoothstep(radians(8.),radians(16.),bearing);
        gl_FragColor=vec4(.22,.37,.61,edge*filaments*.28*clear);
      }
      ${finish}}`});
  const stations=[
    {day:[-3.9,-8.7],night:[-5.8,-10.3],length:19,nightLength:10.5,width:5.9},
    {day:[7.7,-22],night:[9.6,-17.2],length:23,nightLength:13.5,width:6.1},
  ];
  const beams=stations.map(station=>new T.Mesh(new T.PlaneGeometry(station.width,station.length),material));
  const axis=new T.Vector3(),across=new T.Vector3(),normal=new T.Vector3(),orientation=new T.Matrix4();
  const mood=(night:boolean)=>{
    stations.forEach((station,i)=>{
      const [x,z]=night?station.night:station.day;
      const [dx,dy,dz]=night?moonDirection:direction;
      const length=night?station.nightLength:station.length;
      axis.set(dx,dy,dz).normalize();
      across.set(0,0,1).cross(axis).normalize();
      orientation.makeBasis(across,axis,normal.crossVectors(across,axis));
      const beam=beams[i];
      beam.position.set(x,.03,z).addScaledVector(axis,length*.5);
      beam.quaternion.setFromRotationMatrix(orientation);
      beam.scale.set(night?.49:1,length/station.length,1);
    });
  };
  object.add(...beams);mood(false);
  return {object,additiveMeshes:beams,mood};
}
function litter(light:ReturnType<typeof canopyLight>,lanterns:ReturnType<typeof lanternLight>){
  const random=seeded(324),positions:number[]=[],colors:number[]=[];
  const palette=['#bc843c','#9a5533','#a66c49','#cfab60','#74523c'].map(hex=>new T.Color(hex));
  const templates=[0,1,2].map(kind=>{
    const form=leafGeometry(kind),geo=form.toNonIndexed();form.dispose();
    geo.rotateX(-Math.PI/2);const position=geo.attributes.position;geo.dispose();return position;
  });
  const pose=new T.Object3D(),v=new T.Vector3();
  for(let patch=0;patch<23;patch++){
    const centerX=(patch%2===0?-1:1)*(3.35+random()*4.3),centerZ=14-random()*46;
    for(let i=0;i<18;i++){
      const x=centerX+(random()-.5)*1.33,z=centerZ+(random()-.5)*1.94;
      const scale=.066+random()*.077;
      pose.position.set(x,terrain(x,z)+.022+random()*.041,z);
      pose.rotation.set((random()-.5)*.58,random()*6.28,(random()-.5)*.58);
      pose.scale.setScalar(scale);pose.updateMatrix();
      const tint=palette[Math.floor(random()*palette.length)],leaf=templates[i%3];
      if(Math.abs(z)>14){
        // A coloured folded diamond still shows the patch at sub-leaf distances.
        const outline=[[-.74,0],[0,-.93],[.72,0],[-.74,0],[.72,0],[0,1]];
        for(let j=0;j<6;j++){
          const [u,w]=outline[j];v.set(u,j%3===1?.06:0,w).applyMatrix4(pose.matrix);
          positions.push(v.x,v.y,v.z);const shade=j%3===0?.6:j%3===1?1:.8;
          colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
        }
        continue;
      }
      for(let j=0;j<leaf.count;j++){
        v.fromBufferAttribute(leaf,j).applyMatrix4(pose.matrix);positions.push(v.x,v.y,v.z);
        const shade=j%3===0?.58:j%3===1?1:.82;colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},side:T.DoubleSide,vertexColors:true,uniforms:{...light.uniforms,...lanterns.uniforms},
    vertexShader:`varying vec3 world,pigment;void main(){world=position;pigment=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`${canopyGLSL}${woodlandMoonGLSL}${lanterns.shader} varying vec3 world,pigment;
    void main(){
      vec3 c=pigment*canopyLightAt(world);
      if(landscapeAmount>.5){
        float value=dot(pigment,vec3(.2126,.7152,.0722));
        c=pigment*.25+canopyMoonlight(world,value);
        c+=lanternBounce(world,vec3(0.,1.,0.))*(.47+.44*pigment);
      }
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(geo,material);object.name='leaf-litter-clumps';return {object};
}
function motes(clock:Motion){
  const random=seeded(73),p=[];
  for(let i=0;i<72;i++)p.push((i%2?1:-1)*(3.1+random()*8),.4+random()*5,3-random()*32);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  const object=new T.Points(geo,new T.ShaderMaterial({uniforms:{time:clock.time},transparent:true,depthWrite:false,
    vertexShader:`uniform float time;void main(){vec3 p=position;p.xy+=.21*vec2(sin(p.z+time*.36),cos(p.x+time*.42));gl_PointSize=1.45;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`void main(){gl_FragColor=vec4(.66,.49,.24,.44);${finish}}`}));
  return {object,daylightObjects:[object]};
}

function woodlandSky(clock:Motion){
  const sky=skyDome({top:'#aaaab0',horizon:'#e4be97',sunColor:'#ffdd9f',sunDirection:direction,
    sunRadius:6,raySize:285,rayStrength:.36,lateAfternoon:true},clock);
  const backdrop=panorama({url:'environments/autumn/valley.webp',radius:155,height:87,centerY:24,top:'#dec2a3',
    bottom:'#776947',horizon:'#c9a580'},clock);
  const scatter=`
    vec3 nightSkyColor(vec3 ray){
      vec3 low=vec3(.034,.056,.095),high=vec3(.007,.015,.035);
      float halo=pow(max(0.,dot(ray,normalize(vec3(${moonDirection.join(',')})))),12.);
      return mix(low,high,smoothstep(.03,.65,ray.y))+vec3(.038,.065,.113)*halo;
    }`;
  const dome=(sky.object.children[0] as T.Mesh<T.SphereGeometry,T.ShaderMaterial>).material;
  dome.defines.AUTHORED_NIGHT=1;
  dome.fragmentShader=scatter+dome.fragmentShader.replace('gl_FragColor=vec4(c,1.);',
    'gl_FragColor=vec4(landscapeAmount>.5?nightSkyColor(ray):c,1.);');
  const valley=(backdrop.object as T.Mesh<T.CylinderGeometry,T.ShaderMaterial>).material;
  valley.defines.AUTHORED_NIGHT=1;
  valley.vertexShader='varying vec3 nightWorld;'+valley.vertexShader.replace('vUv=uv;',
    'vUv=uv;nightWorld=(modelMatrix*vec4(position,1.)).xyz;');
  valley.fragmentShader=scatter+'varying vec3 nightWorld;'+valley.fragmentShader.replace('gl_FragColor=vec4(c,alpha);',`
    if(landscapeAmount>.5){
      vec3 ray=normalize(nightWorld-cameraPosition);
      float l=dot(c,vec3(.2126,.7152,.0722));
      float mist=exp(-pow((q.y-.30)*5.1,2.));
      vec3 pigment=vec3(.010,.021,.039)+vec3(.039,.061,.087)*l+vec3(.009,.014,.017)*mist;
      c=mix(pigment,nightSkyColor(ray),smoothstep(.54,.97,q.y));
    }
    gl_FragColor=vec4(c,alpha);`);
  return [sky,backdrop];
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),surface=surfaceAtlas(),light=canopyLight('environments/autumn/canopy-light.webp',direction,38),places=pairedRow(5,96,6.5,(d,s,i)=>{
    const model=['lantern','bench','sign','fence'][(i+(s>0?1:0))%4];
    const x=s*(model==='fence'?3.55:4.25);
    if(Math.abs(-d-creek(x))<4)return [];
    return [{model,x,y:terrain(x,-d),z:-d,yaw:model==='bench'?(s<0?Math.PI:0):s*.11,contact:model==='bench'?[.65,1.28]:[.70,.68]}];
  });
  const bridgeX=-3.6;
  places.push({model:'footbridge',x:bridgeX,y:-.16,z:creek(bridgeX),scale:1.12},
    {model:'bench',x:-5.2,y:-.21,z:8,yaw:Math.PI,contact:[.63,1.26]});
  const lanterns=lanternLight(places),props=routeProps('autumn',settings,places,27,surface,{canopy:light});
  const batch=props.object.getObjectByName('lantern') as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  const material=batch.material;
  material.defines.AUTHORED_NIGHT=1;
  Object.assign(material.uniforms,lanterns.uniforms);
  material.fragmentShader=lanterns.shader+material.fragmentShader.replace('varying vec2 response;',`varying vec2 response;flat varying float stationZ;`);
  material.vertexShader=material.vertexShader.replace('varying vec2 response;','varying vec2 response;flat varying float stationZ;')
    .replace('base=color;','base=color;stationZ=instanceMatrix[3].z;');
  material.fragmentShader=material.fragmentShader.replace(finish,`
    if(landscapeAmount>.5){
      float l=dot(lit,vec3(.2126,.7152,.0722));
      vec3 shade=vec3(.70,.73,.77)*(.009+.24*l)+lit*vec3(.11,.077,.042);
      shade+=lanternBounce(vWorld,n);
      float paper=step(.07,response.y)*smoothstep(1.12,1.17,local.y)*(1.-smoothstep(1.41,1.46,local.y));
      float falloff=1.-smoothstep(24.,48.,-stationZ);
      vec3 diffuser=vec3(.88,.55,.21)*(.70+.20*grain.r);
      gl_FragColor.rgb=aerial(mix(shade,diffuser,paper*falloff));
    }${finish}`);
  props.mood=night=>material.uniforms.haze.value.set(night?nightHaze:settings.fog.color);
  const valley=ridge({points:[[-108,15,-104],[-72,21,-119],[-52,13,-112],[-35,26,-125],[-18,20,-132],[1,12,-126],[24,17,-132],[57,28,-127],[95,20,-110]],
    depth:15,base:-1,low:'#8e8b79',high:'#898e8d',seed:185},settings);
  return assemble(meta,context,settings,clock,[
    ...woodlandSky(clock),valley,
    ground(clock,light,lanterns),stones(surface.texture,light,lanterns),understory(terrain,light),litter(light,lanterns),
    props,...grove(clock,light,terrain),shafts(),motes(clock),
    birds({count:7,distance:77,spread:35,altitude:17,color:'#606064'},clock),
  ],{probe:'environments/autumn/probe-night.png',direction:moonDirection});
}
