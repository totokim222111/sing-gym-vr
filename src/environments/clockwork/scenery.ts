import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {finish} from '../kit';
import {boxView} from '../kit/boxView';
import {windowFilterGLSL} from '../kit/windowFilter';
import {glassWork} from './glass';
import {lightGLSL,probeGLSL,type Daylight} from './light';
import {FLOOR,SWING,WHEELS} from './plan';

/** Cut by direction, so whatever lies behind the player costs nothing. */
const STILL=['house','machine','fountain','parterre','right','far-right','rear-left','left','walk','rear-right','far-left','birds','sky-chains'];
const TURNING=['machine-wheels','house-wheels','pendulum-works','sky-wheels','sky-rear'];
const COUNT=WHEELS.length+2,f=(n:number)=>n.toFixed(4);
const pivots=[...WHEELS.map(w=>w.at),SWING.at],axes=[...WHEELS.map(w=>[w.yaw,w.pitch??0]),[SWING.yaw,0]].map(([y,p])=>[Math.cos(p)*Math.sin(y),-Math.sin(p),Math.cos(p)*Math.cos(y)]);

/** House, machine, garden and wheels. Surface kind, traced light and pigment travel with the vertices,
 * so everything solid shares one shader. Turning parts add the number of the shaft they ride on. */
export function scenery(light:Daylight){
  const object=new T.Group();object.name='clockwork-scenery';object.position.y=FLOOR;
  const uniforms={...light.uniforms,surface:{value:light.surface},plants:{value:light.plants},lookProbe:{value:null as T.Texture|null},useProbe:{value:0}};
  const spin={value:new Float32Array(COUNT)};
  const make=(turning:boolean)=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1,...(turning?{TURNING:1}:{})},
    uniforms:{...uniforms,...(turning?{spin}:{})},
    vertexShader:`attribute vec4 color,_bake,_kind;
      varying vec3 vWorld,vNormal,base;varying vec2 chart;varying vec4 traced;varying float ao;flat varying float kind;
      uniform float night;
      #ifdef TURNING
      uniform float spin[${COUNT}];
      const vec3 pivot[${COUNT}]=vec3[](vec3(0.),${pivots.map(p=>`vec3(${p.map(f).join(',')})`).join(',')});
      const vec3 axis[${COUNT}]=vec3[](vec3(0.,0.,1.),${axes.map(p=>`vec3(${p.map(f).join(',')})`).join(',')});
      vec3 swung(vec3 v,vec3 k,float a){float c=cos(a),s=sin(a);return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c);}
      #endif
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);vec3 n=normal;kind=floor(_kind.x+.5);
        base=color.rgb*color.rgb;ao=color.a;traced=vec4(mix(_bake.x,_bake.y,night),_bake.z*_bake.z*2.,_bake.w,0.);chart=uv*.005;
        #ifdef TURNING
        int at=int(_kind.y+.5);vec3 o=pivot[at]+vec3(0.,${f(FLOOR)},0.);
        w.xyz=o+swung(w.xyz-o,axis[at],spin[at]);n=swung(n,axis[at],spin[at]);
        // Light was averaged round each wheel; the pit takes it away again below the ground.
        if(o.y<6.){ao*=smoothstep(-4.2,.6,w.y);traced.x*=smoothstep(-.5,.9,w.y);}
        #endif
        vWorld=w.xyz;vNormal=n;gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec2 chart;varying vec4 traced;varying float ao;flat varying float kind;
      uniform sampler2D surface,plants;${lightGLSL}${probeGLSL}${windowFilterGLSL}
      vec3 map(vec2 p){return texture2D(surface,p).rgb;}
      void main(){
        vec3 n=normalize(vNormal),v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec3 pigment=base,emission=vec3(0.);float gloss=.10,open=traced.x,warm=traced.y,mark=traced.z;
        float near=1.-smoothstep(5.,26.,range);
        vec2 wide=max(fwidth(chart),vec2(.0003));
        if(kind<.5){ // Limestone: dressed blocks, turned work and mouldings.
          float id=hash(floor(base.rg*91.));
          vec3 t=map(chart*.41+id*5.);float stain=map(chart*.043+vWorld.xz*.004).r,mid=map(chart*.15+id).b;
          pigment*=(.52+.92*t.g)*(.74+.50*mid);
          n=normalize(n+vec3(.50,.30,.50)*(t.g-.52)*near);
          if(mark>.4){ // Coursed ashlar.
            float row=chart.y/.62,course=floor(row),x=chart.x/1.45+.5*mod(course,2.);
            float joint=max(boxLine(row,wide.y/.62,.0,.020),boxLine(x,wide.x/1.45,.0,.009));
            float tone=hash(vec2(floor(x),course)),fade=1.-smoothstep(.25,.9,max(wide.x/1.45,wide.y/.62));
            pigment*=mix(1.,.80+.38*tone,fade)*(1.-.50*joint);
            pigment=mix(pigment,pigment*vec3(1.10,.98,.80),step(.7,fract(tone*7.3))*fade);
          }else if(mark>.15){
            float row=chart.y/.95,course=floor(row),x=chart.x/1.3+hash(vec2(course,5.))*4.;
            float joint=max(boxLine(row,wide.y/.95,.0,.016),boxLine(x,wide.x/1.3,.0,.010));
            pigment*=mix(1.,.80+.40*hash(vec2(floor(x),course)),1.-smoothstep(.25,.9,max(wide.x,wide.y)))*(1.-.5*joint);
          }
          // Rain runs down the faces, lichen sits on the ledges, damp climbs from the ground.
          float streak=map(vec2(vWorld.x*.31+vWorld.z*.31,vWorld.y*.030)).b,face=1.-abs(n.y);
          pigment*=1.-.28*smoothstep(.52,.74,streak+.18*(stain-.5))*face;
          pigment=mix(pigment,vec3(.215,.205,.110)*(.5+t.g),.34*smoothstep(.54,.72,stain+.2*(mid-.5))*smoothstep(.2,.9,n.y));
          float damp=1.-smoothstep(.02,.55,vWorld.y+(mid-.5)*.5);
          pigment=mix(pigment,vec3(.120,.118,.060)*(.4+1.1*t.g),.46*damp);
          pigment*=mix(.62,1.,smoothstep(.10,.80,ao)); // Dust stays in the hollows.
          gloss=mix(.10,.45,damp*.5);
        }else if(kind<1.5||kind>8.5&&kind<9.5){ // Brass and weathered copper.
          vec3 t=map(chart*.55+base.rg*3.),u=map(chart*.13+vWorld.xy*.021);
          float drip=map(vec2((vWorld.x+vWorld.z)*.27,vWorld.y*.05)).b;bool roof=kind>5.;
          float worn=mark*smoothstep(.30,.62,t.g+.25*mark),cover=smoothstep(.15,.80,ao);
          // Verdigris where rain runs and settles; brown oil in the corners; clean metal where teeth touch.
          float green=smoothstep(.60,.76,u.r*.55+drip*.55+.06*(t.g-.5)+.12*(1.-cover))*(1.-.92*worn);
          green=roof?mix(.74,1.,green):green*.50;
          float brown=(1.-worn)*mix(.62,.26,smoothstep(.22,.78,u.b+.08*(t.g-.5)))*mix(1.9,.80,cover)+.42*(1.-smoothstep(.02,.10,mark))*(1.-.35*t.g);
          vec3 f0=mix(vec3(.780,.515,.200),vec3(.165,.108,.050),clamp(brown,0.,1.));f0=mix(f0,vec3(.98,.78,.40),worn*.8);
          vec3 crust=mix(vec3(.105,.215,.160),vec3(.265,.400,.310),t.g)*(roof?base*2.6:vec3(1.));
          if(roof)f0=vec3(.42,.36,.22);
          // Hand-dressed plate is never flat: slow waves break up the mirror on the large faces.
          vec2 wave=vec2(map(chart*.16+.13).b,map(chart*.16+.61).b)-.5;
          n=normalize(n+vec3(.34,.24,.34)*(t.g-.52)*near*(1.-worn*.7)+vec3(wave.x,wave.y,wave.x-wave.y)*.26);
          float nv=max(0.,dot(n,v)),rough=mix(mix(.34,.14,worn),.92,green)+.14*(u.b-.5);
          vec3 r=reflect(-v,n),mirror=mirrored(r,rough);
          // The probe stands where the player stands: seen from a wheel, what lies low is the dark pit or the lawn.
          mirror=mix(mirror,(bounce+skySide*.25)*.55,smoothstep(.05,-.55,r.y)*.7);
          vec3 F=f0+(1.-f0)*.6*pow(1.-nv,5.);
          vec3 h=normalize(v+discDir);float nh=max(0.,dot(n,h));
          vec3 lampRay=vec3(0.);
          vec3 metal=F*(mirror*mix(.30,1.,cover)*1.10+keyLight*open*(pow(nh,mix(26.,210.,worn))*mix(.5,2.6,worn)*mix(1.,2.4,night)+.10*max(0.,dot(n,keyDir)))+LAMPLIGHT*lamp*warm*(.55+.45*n.y)*.55+lampRay);
          metal+=f0*fill(n)*ao*.20;
          vec3 matt=crust*(keyLight*max(0.,(dot(n,keyDir)+.10)/1.10)*open+fill(n)*ao+LAMPLIGHT*lamp*warm);
          vec3 c=mix(metal,matt,green*(roof?.92:.86));
          gl_FragColor=vec4(aerial(roll(c),vWorld),1.);${finish}
          return;
        }else if(kind<2.5){vec3 t=map(chart*.7);pigment*=.60+.85*t.g;gloss=.46*(1.-.4*t.r);
        }else if(kind<3.5){ // Clipped box, yew and cypress.
          vec3 a=texture2D(plants,chart*1.55).rgb,b=texture2D(plants,chart*.42+.3).rgb;
          float leaf=mix(a.r,b.r,smoothstep(7.,24.,range)*.75),clump=b.b;
          float lift=clamp(leaf*1.05+.35*mark-.06,0.,1.);
          pigment=mix(base*.34,base*2.35+vec3(.030,.034,.004),lift*lift*(3.-2.*lift))*(.72+.56*clump);
          pigment=mix(pigment,pigment*vec3(1.55,1.12,.60),smoothstep(.58,.76,map(chart*.07).r)*.45);
          n=normalize(n+vec3(.8,.45,.8)*(leaf-.5)*(.35+.65*near));gloss=.09*lift;
          pigment*=mix(.42,1.,smoothstep(.05,.75,ao));
          float back=max(0.,-dot(v,vec3(discDir.x,0.,discDir.z)));
          emission=pigment*vec3(1.35,1.15,.45)*keyLight*back*back*open*(.10+.42*lift);
        }else if(kind<4.5){vec3 t=map(vec2(chart.x*.10+chart.y*.10,chart.x*1.1-chart.y*1.1)+hash(floor(base.rg*70.))*3.);pigment*=.42+1.12*t.g;gloss=.18;
        }else if(kind<5.5){ // Slate in courses.
          float row=chart.y/.34,course=floor(row),x=chart.x/.40+.5*mod(course,2.);
          float fade=1.-smoothstep(.30,1.,max(wide.x/.40,wide.y/.34)),lap=boxLine(row,wide.y/.34,.0,.10);
          pigment*=mix(1.,.72+.56*hash(vec2(floor(x),course)),fade)*(1.-.4*lap)*(.70+.60*map(chart*.05).r);gloss=.26;
        }else if(kind<6.5){ // Tall windows: rooms behind them, sky across them.
          float bars=max(max(boxLine(chart.x,wide.x,.0,.045),boxLine(chart.x*1.5,wide.x*1.5,.5,.022)),boxLine(chart.y*3.2,wide.y*3.2,.0,.045));
          vec3 r=reflect(-v,n);float fresnel=.06+.75*pow(1.-max(0.,dot(n,v)),4.);
          float curtain=.55+.45*smoothstep(.2,.95,abs(chart.x)),pick=.72+.5*hash(floor(chart*vec2(1.5,3.2))+floor(vWorld.x*.21));
          emission=vec3(1.,.56,.215)*room*mark*curtain*pick*(1.-.22*chart.y)*(1.-bars);
          pigment=mix(vec3(.020,.025,.028),vec3(.30,.27,.20),bars);
          emission+=dome(r)*fresnel*(1.-bars);gloss=.05;
        }else if(kind<7.5){ // Lit lantern panes.
          float core=exp(-2.2*dot(chart,chart));
          emission=mix(vec3(1.,.50,.17),vec3(1.,.76,.42),core)*(.50+.62*core)*mix(1.0,1.30,night)*mark*(1.+.5*(beat-1.));
          pigment=vec3(.05);
        }else if(kind<8.5){emission=base*keyLight*max(0.,-dot(n,keyDir))*open*.42;gloss=.04; // Petals and leaves.
        }else if(kind<10.5){emission=base*keyLight*max(0.,-dot(n,keyDir))*.34;open=1.;gloss=.03; // Birds against the light.
        }else if(kind<11.5){pigment*=(.30+1.35*map(chart*2.7).g)*(.7+.6*map(chart*.3).b);gloss=.05;emission=base*keyLight*pow(max(0.,-dot(v,keyDir)),2.)*open*.10;
        }else{ // Milk glass of the great dial, lit from behind after dark.
          float cloud=.80+.34*map(chart*.21).b;pigment*=cloud;gloss=.30;
          emission=mix(vec3(.46,.37,.235),vec3(1.,.70,.36)*.62,night)*cloud;
        }
        vec3 c=shade(pigment,n,v,open,ao,warm,gloss);
        gl_FragColor=vec4(aerial(roll(c)+emission,vWorld),1.);${finish}}`});
  const still=make(false),turning=make(true),glass=glassWork(light);
  // The meshes exist before the file arrives, so assemble owns them and nothing compiles while playing.
  const meshes=[...STILL,...TURNING].map(name=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),TURNING.includes(name)?turning:still);
    mesh.name=name;mesh.visible=false;object.add(mesh);return mesh;
  });
  object.add(glass.water,glass.bulbs,glass.drops);
  const boxes:T.Box3[]=[],box=new T.Box3(),view=boxView();
  const cull=(camera:T.Camera)=>{
    if(!view.aim(camera))return;
    for(let i=0;i<boxes.length;i++)meshes[i].visible=view.sees(box.copy(boxes[i]).applyMatrix4(object.matrixWorld));
  };
  const ready=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('models/env/clockwork/scenery.glb',document.baseURI).href).then(({scene})=>{
    scene.updateMatrixWorld(true);
    const take=(name:string)=>{const source=scene.getObjectByName(name);if(!(source instanceof T.Mesh))throw Error('clockwork: missing part '+name);return source;};
    for(const mesh of meshes){
      const source=take(mesh.name);
      mesh.geometry.copy(source.geometry);mesh.geometry.computeBoundingSphere();
      source.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);mesh.visible=true;mesh.updateMatrix();
      boxes.push(new T.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as T.BufferAttribute).applyMatrix4(mesh.matrix).expandByScalar(TURNING.includes(mesh.name)?.9:.1));
    }
    glass.fill(take('glass'),take('bulbs'),take('drops'));
    scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();(node.material as T.Material).dispose();}});
  });
  let beats=0,last=0;
  return {object,ready,update(_time:number,beat:number,camera:T.Camera){
    cull(camera);
    // Only the phase of the beat arrives, so whole beats are counted here. Small steps back are ignored.
    const step=beat-last-Math.floor(beat-last);last=beat;if(step<.5)beats+=step;
    // One tooth in eight beats: a slow creep with a gentle push in it.
    const s=beats/8,whole=Math.floor(s),t=s-whole,x=Math.min(1,t/.7),teeth=whole+.35*t+.65*x*x*(3-2*x);
    for(let i=0;i<WHEELS.length;i++)spin.value[i+1]=(WHEELS[i].turn*teeth*2*Math.PI)%(2*Math.PI);
    spin.value[COUNT-1]=.135*Math.sin(beats*Math.PI/4);
  }};
}
