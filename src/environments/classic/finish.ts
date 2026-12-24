import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {finish} from '../kit';
import {boxView} from '../kit/boxView';
import {viewBatch} from '../kit/viewBatches';
import {windowFilterGLSL} from '../kit/windowFilter';
import {clothGLSL,PHASE,pigmentGLSL,windGLSL} from './cloth';
import {boardsGLSL,timber} from './deck';
import {lightGLSL,bare,type Daylight} from './light';
import {FLAGSHIP,FLEET,MOORED} from './plan';

/** Cut by direction, so whatever lies behind the player costs nothing. */
const SOLID=['front-left','front-right','side-left','side-right','rear','house','landing-front','landing-back','bunting','ahead','tower','flagship'];
const CLOTH=['landing-front-cloth','landing-back-cloth','ahead-cloth','flagship-cloth'];
const FREE=['fleet-near','fleet-far'],NEAR=100;
const f=(n:number)=>n.toFixed(3);

const vertex=(fleet:boolean)=>`attribute vec4 color,_bake,_kind;
  varying vec3 vWorld,vNormal,base;varying vec2 chart;varying vec4 traced;varying float ao;flat varying float kind;
  flat varying vec3 dyeA,dyeB,dyeC;flat varying vec4 cut;
  ${lightGLSL}${pigmentGLSL}${fleet?'':windGLSL}
  void main(){
    kind=floor(_kind.x+.5);int owner=int(_kind.y+.5);chart=uv*.002;
    base=color.rgb*color.rgb;ao=color.a;traced=vec4(mix(_bake.x,_bake.y,night),_bake.z*_bake.z*2.,_bake.w,0.);
    vec3 p=position,n=normal;
    ${fleet?`// instanceColor: design plus phase, three dyes in one number, radius.
    vec3 c=instanceColor;float design=floor(c.x),phase=fract(c.x);int dye=int(c.y+.5);
    dyeA=DYE[dye%6];dyeB=DYE[(dye/6)%6];dyeC=DYE[(dye/36)%6];cut=vec4(design,phase,c.z,1.);
    float fire=burner(phase);if(kind>9.5)p=mix(vec3(0.,-1.56,0.),p,.25+.75*fire);
    vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);n=normalize(mat3(instanceMatrix)*n);
    // Each drifts on its own slow round. Matrices stay still, so the batch can be cut by view.
    float t=time*.05+phase*6.2831853;w.xyz+=vec3(sin(t)*3.2,sin(t*1.7+phase*9.)*1.3,cos(t*.8)*3.2);`:
    `int pack=int(_kind.w+.5);dyeA=base;dyeB=DYE[pack%6];dyeC=DYE[(pack/6)%6];
    float phase=owner==1?${f(PHASE.moored)}:owner==2?${f(PHASE.lying)}:owner==3?${f(PHASE.flagship)}:position.x>0.?.80:.05;
    cut=vec4(_kind.z,phase,owner==1?${f(MOORED.radius)}:owner==2?3.:owner==3?${f(FLAGSHIP.radius)}:1.25,owner==2?.25:1.);
    vec4 w=modelMatrix*vec4(p,1.);
    if(kind>9.5&&kind<10.5){float fire=burner(phase);w.y-=chart.y*(1.-fire)*.86;}
    ride(w.xyz,n,owner,chart);`}
    vWorld=w.xyz;vNormal=n;gl_Position=projectionMatrix*viewMatrix*w;
  }`;
const fragmentHead=`varying vec3 vWorld,vNormal,base;varying vec2 chart;varying vec4 traced;varying float ao;flat varying float kind;
  uniform sampler2D surface;${lightGLSL}${windowFilterGLSL}`;
const wickerGLSL=`
  vec3 wicker(vec3 pigment,vec2 q,vec2 w,inout vec3 n){
    // Withies woven over upright stakes, flattening to one tone with distance.
    float row=q.y/.034,stake=q.x/.105,turn=mod(floor(row),2.),fade=1.-smoothstep(.25,.9,max(w.x/.105,w.y/.034));
    float bulge=sin(3.14159*fract(row)),over=.5+.5*cos(6.2831853*(stake+.5*turn));
    n=normalize(n+vec3(0.,(.5-fract(row))*.9*fade,0.));
    return pigment*mix(.72,(.30+.80*bulge)*(.58+.55*over)*(.75+.5*hash(vec2(floor(row),floor(stake)))),fade);
  }`;

/** Deck, station, balloons: surface kind, traced light and pigment travel with the vertices. */
export function scenery(light:Daylight){
  const object=new T.Group();object.name='classic-scenery';
  const wood=timber(),uniforms={...light.uniforms,surface:{value:light.surface}},defines={AUTHORED_NIGHT:1};
  const solid=new T.ShaderMaterial({defines,uniforms,vertexShader:vertex(false),
    fragmentShader:`${fragmentHead}${wickerGLSL}flat varying vec4 cut;
      vec3 map(vec2 p){return texture2D(surface,p).rgb;}
      void main(){
        vec3 n=normalize(vNormal),v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec3 pigment=base,emission=vec3(0.);float gloss=.10,open=traced.x,warm=traced.y,mark=traced.z;
        vec2 wide=max(fwidth(chart),vec2(.0003));float near=1.-smoothstep(4.,18.,range);
        if(kind<.5){ // Oiled and weathered timber; the grain runs along the chart's v.
          vec3 t=map(vec2(chart.x*1.45,chart.y*.21)+hash(floor(base.rg*70.))*3.);
          pigment*=.40+1.18*t.g;pigment=mix(pigment,vec3(dot(pigment,vec3(.34)))*vec3(1.12,1.04,.94),smoothstep(.45,.7,t.r)*.45);gloss=.16;
        }else if(kind<1.5){ // Marine paint, brushed, a little chalked and worn at the rubbed places.
          vec3 t=map(chart*vec2(.83,.16));float worn=smoothstep(.72,.86,t.r+.34*(t.g-.5))*near;
          pigment*=.86+.26*t.g*near+.08*(1.-near);pigment=mix(pigment,vec3(.30,.235,.165)*(.5+t.g),worn*.55);gloss=.34*(1.-.7*worn);
        }else if(kind<2.5){ // Brass and iron take their light from the sky around them.
          vec3 t=map(chart*.9);vec3 r=reflect(-v,n);float bright=dot(base,vec3(.4));
          float polish=smoothstep(.05,.20,bright);
          emission=dome(r)*mix(vec3(.10),base*2.0,polish)*ao*(.70+.5*t.g)*mix(.35,1.,polish);
          emission+=keyLight*pow(max(0.,dot(r,keyDir)),mix(18.,70.,polish))*open*mix(vec3(.16),base*2.6,polish);
          pigment*=mix(1.,.42,polish)*(.62+.6*t.r);gloss=.12;
        }else if(kind<3.5){ // Laid rope: three strands turning round each other.
          float lay=chart.y/.052+chart.x/.052,w=wide.y/.052+wide.x/.052,fade=1.-smoothstep(.3,1.,w);
          pigment*=mix(.80,.42+.80*abs(sin(3.14159*lay)),fade)*(.8+.4*map(chart*.6).r);gloss=.03;
        }else if(kind<4.5){pigment=wicker(pigment,chart,wide,n);gloss=.10;
        }else if(kind<6.5){ // Canvas and spare cloth; the sun comes through where it hangs free.
          vec3 t=map(chart*.62),u=map(chart*1.9+.4);pigment*=.70+.44*t.r+.16*(u.g-.5)*near;
          n=normalize(n+vec3(.9,.7,.9)*(t.b-.5)*near);gloss=.02;
          float through=max(0.,-dot(n,keyDir));emission=base*base*keyLight*through*open*.55;
        }else if(kind<7.5){ // Shingles: roof courses when marked, walls otherwise.
          float high=mix(.20,.27,step(.5,mark)),each=mix(.15,.20,step(.5,mark));
          float row=chart.y/high,course=floor(row),x=chart.x/each+.37*hash(vec2(course,3.))*5.;
          float fade=1.-smoothstep(.30,1.,max(wide.x/each,wide.y/high)),id=hash(vec2(floor(x),course));
          float butt=boxLine(row,wide.y/high,.03,.045),gap=boxLine(x,wide.x/each,.0,.045);
          vec3 t=map(chart*vec2(1.3,.24)+id*3.);
          pigment*=mix(1.,.66+.66*id,fade)*(1.-.46*max(butt,gap*.75))*(.60+.8*t.g)*(.72+.55*map(chart*.055).r);
          n=normalize(n+vec3(0.,.22*fade*(fract(row)-.5),0.));gloss=.07;
        }else if(kind<8.5){ // Glass: rooms behind it, sky across it.
          vec2 e=abs(chart);float rnd=step(.5,cut.x);
          float bars=mix(max(boxLine(chart.x,wide.x,.0,.045),boxLine(chart.y,wide.y,.25,.04)),max(boxLine(chart.x,wide.x,.0,.035),boxLine(chart.y,wide.y,.0,.035)),rnd);
          float fresnel=.05+.75*pow(1.-max(0.,dot(n,v)),4.),curtain=.66+.34*smoothstep(.25,.95,e.x);
          emission=vec3(1.,.58,.235)*room*mark*curtain*(1.-.14*chart.y)*(1.-bars);
          pigment=mix(vec3(.022,.028,.034),vec3(.62,.58,.50),bars);emission+=dome(reflect(-v,n))*fresnel*(1.-bars);gloss=.05;
        }else if(kind<9.5){ // Lantern panes.
          float core=exp(-1.8*dot(chart,chart));
          emission=mix(vec3(1.,.52,.18),vec3(1.,.80,.48),core)*(.42+.62*core)*mix(.62,1.25,night)*mark*(1.+.6*(beat-1.));pigment=vec3(.06);
        }else{ // Burner flame, blue at the nozzle.
          emission=mix(vec3(.10,.22,.85),vec3(1.05,.56,.16),smoothstep(.05,.42,chart.y))*mix(.9,1.15,night);pigment=vec3(0.);open=0.;warm=0.;}
        vec3 c=shade(pigment,n,v,open,ao,warm,gloss);
        gl_FragColor=vec4(aerial(roll(c)+emission,vWorld),1.);${finish}}`});
  const cloth=new T.ShaderMaterial({defines,uniforms,vertexShader:vertex(false),
    fragmentShader:`${fragmentHead}${clothGLSL}void main(){
      vec3 v=normalize(cameraPosition-vWorld);
      gl_FragColor=vec4(aerial(roll(envelope(chart,normalize(vNormal),v,traced.x,ao,traced.y)),vWorld),1.);${finish}}`});
  const free=new T.ShaderMaterial({defines,uniforms,vertexShader:vertex(true),
    fragmentShader:`${fragmentHead}${clothGLSL}${wickerGLSL}void main(){
      vec3 v=normalize(cameraPosition-vWorld),n=normalize(vNormal),c;
      if(kind>4.5&&kind<5.5)c=envelope(chart,n,v,1.,1.,0.);
      else if(kind>9.5)c=vec3(1.05,.56,.16)*1.2;
      else{vec3 p=base;if(kind>3.5&&kind<4.5)p*=.62;c=shade(p,n,v,1.,.8,0.,.06)+p*vec3(1.,.55,.2)*burner(cut.y)*night*.9;}
      gl_FragColor=vec4(aerial(roll(c),vWorld),1.);${finish}}`});
  const boards=new T.ShaderMaterial({defines,uniforms:{...uniforms,ground:{value:light.ground},grain:{value:wood.texture}},
    vertexShader:`varying vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;${lightGLSL}${boardsGLSL}`});

  // The meshes exist before the file arrives, so assemble owns them and nothing compiles while playing.
  const mesh=(name:string,material:T.Material)=>{const m=new T.Mesh(new T.BufferGeometry(),material);m.name=name;m.visible=false;object.add(m);return m;};
  const meshes=[...SOLID.map(n=>mesh(n,solid)),...CLOTH.map(n=>mesh(n,cloth)),mesh('boards',boards)];
  const pose=new T.Object3D(),tint=new T.Color(),flocks=FREE.map((name,far)=>{
    const list=FLEET.map((b,i)=>({b,i})).filter(({b})=>Number(b[2]>NEAR)===far),batch=new T.InstancedMesh(new T.BufferGeometry(),free,list.length);
    list.forEach(({b:[azimuth,elevation,distance,radius,design,a,c,accent],i},at)=>{
      const q=azimuth*Math.PI/180,e=elevation*Math.PI/180;
      pose.position.set(Math.sin(q)*Math.cos(e)*distance,1.6+Math.sin(e)*distance,-Math.cos(q)*Math.cos(e)*distance);
      pose.rotation.y=i*1.7;pose.scale.set(radius,radius*(design===5?1.10:1),radius);pose.updateMatrix();
      batch.setMatrixAt(at,pose.matrix);batch.setColorAt(at,tint.setRGB(design+((i*.381966)%1)*.98+.01,a+6*c+36*accent,radius));
    });
    batch.name=name;batch.visible=false;batch.frustumCulled=false;viewBatch(batch,4);object.add(batch);return batch;
  });
  const boxes:T.Box3[]=[],view=boxView();
  const ready=bare()?Promise.resolve():Promise.all([wood.ready,new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('models/env/classic/scenery.glb',document.baseURI).href).then(({scene})=>{
    scene.updateMatrixWorld(true);
    for(const target of [...meshes,...flocks]){
      const source=scene.getObjectByName(target.name);
      if(!(source instanceof T.Mesh))throw Error('classic: missing part '+target.name);
      target.geometry.copy(source.geometry);
      if(target instanceof T.InstancedMesh){ // Undo the packing here; the instances need the plain model.
        const packed=source.geometry.getAttribute('position'),at=new T.Vector3(),plain=new Float32Array(packed.count*3);
        for(let i=0;i<packed.count;i++)at.fromBufferAttribute(packed,i).applyMatrix4(source.matrixWorld).toArray(plain,i*3);
        target.geometry.setAttribute('position',new T.BufferAttribute(plain,3));target.geometry.computeBoundingBox();
      }
      else{source.matrixWorld.decompose(target.position,target.quaternion,target.scale);target.updateMatrix();
        // Room for things that sway.
        boxes.push(new T.Box3().setFromBufferAttribute(target.geometry.getAttribute('position') as T.BufferAttribute).applyMatrix4(target.matrix).expandByScalar(target.name==='boards'?.1:.7));}
      target.geometry.computeBoundingSphere();target.visible=true;
    }
    scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();(node.material as T.Material).dispose();}});
  })]).then(()=>{});
  return {object,ready,update(_time:number,_beat:number,camera:T.Camera){
    if(!boxes.length||!view.aim(camera))return;
    for(let i=0;i<boxes.length;i++)meshes[i].visible=view.sees(boxes[i]);
  }};
}
