import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finish,seeded} from '../kit';
import type {Motion} from '../kit';

// Sections run nose to tail along +X. Fins carry real camber and taper at the tips.
type Section=readonly [number,number,number,number];
function body(sections:Section[],sides:number){
  const p:number[]=[],index:number[]=[];
  for(let i=0;i<sections.length;i++){
    const [x,y,h,w]=sections[i];
    for(let j=0;j<sides;j++){
      const a=2*Math.PI*j/sides;
      p.push(x,y+h*Math.cos(a),w*Math.sin(a));
      if(i<sections.length-1){
        const u=i*sides+j,v=i*sides+(j+1)%sides;index.push(u,v,u+sides,v,v+sides,u+sides);
      }
    }
  }
  return shape(p,index);
}
function shape(p:number[],index:number[]){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(index);g.computeVertexNormals();
  return g;
}
function fin(points:number[][],center:number[]){
  const n=points.length,p=points.flat(),idx:number[]=[];
  p.push(...center,center[0],center[1]-.095,center[2]);
  for(let i=0;i<n;i++)idx.push(i,(i+1)%n,n,(i+1)%n,i,n+1);
  return shape(p,idx);
}
function combine(parts:T.BufferGeometry[]){
  const g=mergeGeometries(parts);for(const part of parts)part.dispose();return g;
}
function animalMaterial(clock:Motion,kind:'whale'|'ray'|'fish'){
  return new T.ShaderMaterial({uniforms:{time:clock.time},side:T.DoubleSide,
    vertexShader:`uniform float time;varying vec3 local,w,skinNormal;varying float dorsal;
    void main(){vec3 p=position;local=p;dorsal=normal.y;
      ${kind==='whale'?'p.y+=sin(time*.48-p.x*.38)*smoothstep(.4,5.6,p.x)*.48;':
        kind==='ray'?'p.y+=sin(time*.57+abs(p.z)*1.1)*abs(p.z)*.24;':
        'p.z+=sin(time*2.4+p.x*6.+instanceMatrix[3].x)*smoothstep(.05,.47,p.x)*.12;'}
      vec4 v=vec4(p,1.);vec3 n=normal;
      #ifdef USE_INSTANCING
      v=instanceMatrix*v;n=mat3(instanceMatrix)*n;
      #endif
      w=(modelMatrix*v).xyz;skinNormal=normalize(mat3(modelMatrix)*n);
      gl_Position=projectionMatrix*modelViewMatrix*v;}`,
    fragmentShader:`varying vec3 local,w,skinNormal;varying float dorsal;
      void main(){float belly=1.-smoothstep(-.82,-.15,local.y);float rim=.5+.5*dorsal;
      vec3 c=mix(vec3(.011,.032,.049),vec3(.044,.084,.105),rim*.73+belly*.23);
      ${kind==='whale'?'c*=vec3(.35,.39,.46);':''}
      ${kind==='whale'?'c+=vec3(.007,.011,.014)*sin(local.z*18.+local.x*.58)*(1.-smoothstep(-.85,-.22,local.y))*(1.-smoothstep(-1.,1.4,local.x));':''}
      ${kind==='fish'?`
        vec3 n=normalize(skinNormal)*(gl_FrontFacing?1.:-1.);
        vec3 v=normalize(cameraPosition-w),key=normalize(vec3(-.38,.88,-.29));
        float diffuse=max(0.,dot(n,key)),grazing=pow(1.-max(0.,dot(n,v)),2.2);
        float flash=pow(max(0.,dot(n,normalize(v+key))),16.);
        float silver=1.-smoothstep(-.09,.075,local.y);
        float line=exp(-abs(local.y+.008)*62.)*(1.-smoothstep(.13,.31,local.x));
        float flecks=.8+.20*cos(local.y*107.+21.*sin(local.x*60.));
        c=mix(vec3(.017,.050,.074),vec3(.118,.173,.207),silver)*(.42+.58*diffuse)*flecks;
        c+=vec3(.093,.119,.138)*flash+vec3(.022,.047,.066)*grazing+vec3(.027,.051,.067)*line;
      `:''}
      c=mix(c,vec3(.011,.037,.071),smoothstep(18.,58.,length(cameraPosition-w))*.70);
      gl_FragColor=vec4(c,1.);${finish}}`});
}
function humpback(){
  const parts=[body([[-5.2,.13,.07,.10],[-4.9,.14,.47,.78],[-3.85,.06,.90,1.14],[-2.4,.02,1.13,1.30],
    [-.65,0,1.20,1.37],[1.1,-.035,1.00,1.12],[2.5,-.15,.69,.71],[3.9,-.25,.39,.35],[5.14,-.32,.19,.17]],24)];
  for(const s of [-1,1]){
    parts.push(fin([[-2.6,-.24,s*.88],[-2.1,-.42,s*1.73],[-.87,-.91,s*3.08],[.19,-1.05,s*3.53],
      [-.1,-.76,s*2.65],[-.87,-.4,s*1.04]],[-1.33,-.54,s*1.91]));
    parts.push(fin([[4.72,-.23,0],[4.80,-.29,s*.91],[5.46,-.37,s*2.33],[5.97,-.41,s*2.68],
      [5.74,-.43,s*1.57],[5.66,-.35,s*.52],[5.41,-.31,0]],[5.34,-.24,s*.92]));
  }
  parts.push(fin([[.51,.98,0],[1.10,1.14,0],[1.63,1.57,0],[1.49,1.12,0],[2.30,.62,0]],[1.27,.95,.14]));
  return combine(parts);
}
function skate(){
  const parts=[body([[-1.29,0,.06,.07],[-.69,.06,.24,.49],[.09,.04,.28,.64],[.75,-.01,.18,.43],
    [1.25,-.06,.09,.13],[2.75,-.29,.019,.017]],12)];
  for(const s of [-1,1])parts.push(fin([[-1.09,.04,s*.12],[-.53,.05,s*.95],[.29,.13,s*1.86],[.71,.19,s*2.25],
    [.69,.08,s*1.42],[1.11,-.08,s*.59],[.84,-.05,0]], [.15,.16,s*.68]));
  return combine(parts);
}
export function pelagicLife(clock:Motion){
  const object=new T.Group(),rng=seeded(1209);
  const whale=new T.Mesh(humpback(),animalMaterial(clock,'whale')),ray=new T.Mesh(skate(),animalMaterial(clock,'ray'));
  whale.name='humpback';ray.name='eagle-ray';object.add(whale,ray);
  const fishGeometry=combine([body([[-.45,.01,.01,.012],[-.29,.015,.12,.065],[.02,.01,.146,.083],[.32,0,.032,.029]],8),
    fin([[.30,0,0],[.51,.142,0],[.46,0,0],[.53,-.14,0]],[.40,.02,.022])]);
  const fishMat=animalMaterial(clock,'fish'),schools:T.InstancedMesh[]=[];
  const pose=new T.Object3D();
  for(const s of [-1,1,2]){
    const school=new T.InstancedMesh(fishGeometry,fishMat,s===2?15:34);
    for(let j=0;j<school.count;j++){
      const a=rng()*6.283,r=Math.sqrt(rng());
      pose.position.set(Math.cos(a)*3.8*r,(rng()-.5)*1.5,Math.sin(a)*2.9*r);
      pose.rotation.set(.06*rng(),(rng()-.5)*.43,(rng()-.5)*.18);pose.scale.setScalar(.54+rng()*.48);
      pose.updateMatrix();school.setMatrixAt(j,pose.matrix);
    }
    school.name='school-'+s;schools.push(school);object.add(school);
  }
  function update(t:number){
    const angle=(t-24)*Math.PI*2/90;
    whale.position.set(-Math.sin(angle)*32,22.8+Math.cos(angle)*1.4,3.0-22*Math.cos(angle));
    whale.rotation.y=-Math.atan2(22*Math.sin(angle),-32*Math.cos(angle))+Math.PI;
    whale.rotation.z=.025*Math.cos(angle);whale.scale.setScalar(1.32);
    ray.position.set(13.9-25*Math.sin(t*.037),12.2+1.4*Math.sin(t*.11),-24.5+9.9*Math.cos(t*.037));
    ray.rotation.y=Math.atan2(-9.9*Math.sin(t*.037),25*Math.cos(t*.037));
    for(let i=0;i<2;i++){
      const s=i===0?-1:1,a=t*.093+i*2.4;
      schools[i].position.set(s*(13+2.3*Math.cos(a)),3.25+.85*Math.sin(t*.116+i),-6+5*Math.sin(a));
      schools[i].rotation.y=Math.atan2(5*Math.cos(a),s*2.3*Math.sin(a));
    }
    const drift=t*.047;
    schools[2].position.set(-16+12*Math.sin(drift),11.5+2.4*Math.cos(drift*1.3),-36+9*Math.cos(drift));
    schools[2].rotation.y=Math.atan2(9*Math.sin(drift),-12*Math.cos(drift));
  }
  update(0);return {object,update};
}

export function kelp(clock:Motion){
  const rng=seeded(62),p:number[]=[],colors:number[]=[],indices:number[]=[];
  const species=[{stem:[.053,.065,.024],leaf:[.106,.124,.043],length:1.18,width:.15,lean:.47},
    {stem:[.070,.036,.021],leaf:[.147,.068,.043],length:.72,width:.25,lean:.66},
    {stem:[.046,.029,.058],leaf:[.111,.063,.131],length:1.41,width:.104,lean:.26}];
  for(let j=0;j<34;j++){
    const s=j%2?1:-1,near=j<12,plant=species[j%species.length];
    const cx=s*(near?7.6+rng()*5.8:12+rng()*19),cz=near?14-rng()*42:19-rng()*83,reach=(2.6+rng()*4.3)*plant.length;
    const stems=near?3+(j%3===0?1:0):2;
    for(let stem=0;stem<stems;stem++){
      const phase=rng()*6.28,x=cx+(rng()-.5)*1.1,z=cz+(rng()-.5)*1.4,h=reach*(.52+rng()*.46);
      const shade=.5+rng()*.5,stipe=p.length/3;
      for(let i=0;i<=8;i++){
        const t=i/8;
        for(const side of [-1,1]){
          p.push(x+plant.lean*t*Math.sin(phase+t*4)+side*.055*(1.-t*.9),-.99+t*h,z+.32*t*Math.cos(t*4+phase));
          for(const channel of plant.stem)colors.push(channel*shade);
        }
        if(i<8){const u=stipe+2*i;indices.push(u,u+1,u+2,u+1,u+3,u+2);}
      }
      const blades=j%3===0?4:5,steps=near?5:3;
      for(let f=0;f<blades;f++){
        const at=.19+.68*f/blades,angle=phase+f*2.42,L=(.68+rng()*.92)*(1.-.45*at)*plant.length,start=p.length/3;
        const ax=x+plant.lean*at*Math.sin(phase+at*4),az=z+.32*at*Math.cos(at*4+phase);
        for(let k=0;k<=steps;k++){
          const t=k/steps,width=plant.width*Math.pow(Math.sin(Math.PI*.97*t+.055),.77);
          const curl=.23*Math.sin(phase+t*4.+f),dy=(.39+j%3*.17)*t+.37*Math.sin(t*2.6);
          for(const side of [-1,0,1]){
            p.push(ax+L*Math.cos(angle)*t-side*width*Math.sin(angle),-.99+at*h+dy+side*width*curl+(1-Math.abs(side))*width*.47,
              az+L*Math.sin(angle)*t+side*width*Math.cos(angle));
            const value=(.52+.40*t)*shade*(side===0?1.13:side>0?1:.69);
            for(const channel of plant.leaf)colors.push(channel*value);
          }
          if(k<steps)for(let l=0;l<2;l++){
            const u=start+3*k+l;indices.push(u,u+1,u+3,u+1,u+4,u+3);
          }
        }
      }
    }
  }
  const geo=shape(p,indices);geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const object=new T.Mesh(geo,new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,uniforms:{time:clock.time},
    vertexShader:`uniform float time;varying vec3 pigment,w,n;void main(){vec3 p=position;
      p.x+=max(0.,p.y+1.)*.14*sin(p.z*.35+p.y*.72+time*.47);
      p.z+=max(0.,p.y+1.)*.11*cos(p.x*.24+p.y*.58+time*.38);pigment=color;w=p;n=normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec3 pigment,w,n;void main(){
      float light=.46+.65*abs(dot(normalize(n),vec3(-.36,.85,-.38)));
      vec3 c=pigment*light;
      c=mix(c,vec3(.01,.034,.061),smoothstep(8.,53.,length(cameraPosition-w))*.84);
      gl_FragColor=vec4(c,1.);${finish}
    }`}));
  object.name='kelp-beds';return {object};
}
