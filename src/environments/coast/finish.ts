import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {finish} from '../kit';
import {boxView} from '../kit/boxView';
import {windowFilterGLSL} from '../kit/windowFilter';
import {lightGLSL,type Daylight} from './light';
import {FLOOR,MOORED,WATER} from './plan';
import {swell} from './sea';

/** Cut by direction, so whatever lies behind the player costs nothing. */
const PARTS=['near-left','near-left-back','near-right','near-right-back','ahead','head','rear','town','sails','fleet-front','fleet-back','mirror-front','mirror-back'];
const AFLOAT=MOORED.length+1,f=(n:number)=>n.toFixed(3);

/** Mole, lighthouse, boats and town. Surface kind, traced light and pigment travel with the vertices,
 * so everything solid shares one shader. Things afloat add their berth number and ride on the swell. */
export function scenery(light:Daylight){
  const object=new T.Group();object.name='coast-scenery';object.position.y=FLOOR;
  const uniforms={...light.uniforms,surface:{value:light.surface}};
  const ride={value:Array.from({length:AFLOAT},()=>new T.Vector3())};
  const make=(moving:boolean,mirror=false)=>new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1,...(moving?{AFLOAT:1}:{}),...(mirror?{MIRROR:1}:{})},
    ...(mirror?{transparent:true,depthWrite:false,side:T.BackSide}:{}),
    uniforms:{...uniforms,...(moving?{ride}:{}),...(mirror?{waves:{value:light.water}}:{})},
    vertexShader:`attribute vec4 color,_bake,_kind;
      varying vec3 vWorld,vNormal,base;varying vec2 chart;varying vec4 traced;varying float ao;flat varying float kind,berth;
      uniform float time,night;
      #ifdef MIRROR
      varying vec3 glance;
      #endif
      #ifdef AFLOAT
      uniform vec3 ride[${AFLOAT}];
      const vec2 moor[${AFLOAT}]=vec2[](vec2(0.),${MOORED.map(([x,z])=>`vec2(${f(x)},${f(z)})`).join(',')});
      #endif
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);vec3 n=normal;
        kind=floor(_kind.x+.5);berth=_kind.y;
        #ifdef AFLOAT
        int at=int(berth+.5);vec3 m=ride[at];vec3 q=vec3(w.x-moor[at].x,w.y-(${f(WATER)}),w.z-moor[at].y);
        w.xyz+=vec3(-m.z*q.y,m.x+m.y*q.z+m.z*q.x,-m.y*q.y);n=normalize(n+vec3(-m.z*n.y,m.y*n.z+m.z*n.x,-m.y*n.y));
        #endif
        if(kind>11.5&&kind<12.5){ // Pennants stream and lift.
          w.z+=sin(w.x*2.1+time*2.3)*.05*step(${f(WATER+5)},w.y);
        }
        vWorld=w.xyz;vNormal=n;base=color.rgb*color.rgb;ao=color.a;
        traced=vec4(mix(_bake.x,_bake.y,night),_bake.z*_bake.z*2.,_bake.w,0.);chart=uv*.005;
        #ifdef MIRROR
        w.y=2.*(${f(WATER)})-max(w.y,${f(WATER)});
        gl_Position=projectionMatrix*viewMatrix*w;
        // The image lies in the surface: its depth is that of the water it is seen through.
        float t=(cameraPosition.y-(${f(WATER)}))/(cameraPosition.y-w.y);
        vec4 hit=projectionMatrix*viewMatrix*vec4(mix(cameraPosition,w.xyz,t)+vec3(0.,.012,0.),1.);
        gl_Position.z=hit.z/hit.w*gl_Position.w;glance=cameraPosition-w.xyz;
        #else
        gl_Position=projectionMatrix*viewMatrix*w;
        #endif
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec2 chart;varying vec4 traced;varying float ao;flat varying float kind,berth;
      uniform sampler2D surface;${lightGLSL}${windowFilterGLSL}
      #ifdef MIRROR
      varying vec3 glance;uniform sampler2D waves;
      #endif
      vec3 map(vec2 p){return texture2D(surface,p).rgb;}
      void main(){
        vec3 n=normalize(vNormal),v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec3 pigment=base,emission=vec3(0.);float gloss=.10,open=traced.x,warm=traced.y,mark=traced.z;
        float near=1.-smoothstep(5.,26.,range);
        vec2 wide=max(fwidth(chart),vec2(.0003));
        if(kind<.5||kind>10.5&&kind<11.5){ // Granite, dressed or quarried.
          float id=hash(floor(base.rg*91.));
          vec3 t=map(chart*.47+id*5.);float stain=map(chart*.043+vWorld.xz*.004).r,mid=map(chart*.15+id).r;
          pigment*=(.36+1.22*t.g)*(.58+.80*mid);
          n=normalize(n+vec3(.55,.30,.55)*(t.g-.52)*near);
          if(mark>.4){ // Coursed facing: blocks of uneven length, each course set off from the last.
            float row=chart.y/.52,course=floor(row),x=chart.x/1.35+.37*hash(vec2(course,3.))*3.;
            float joint=max(boxLine(row,wide.y/.52,.0,.028),boxLine(x,wide.x/1.35,.0,.011));
            float tone=hash(vec2(floor(x),course)),fade=1.-smoothstep(.25,.9,max(wide.x/1.35,wide.y/.52));
            pigment*=mix(1.,.62+.76*tone,fade)*(1.-.62*joint);
            pigment=mix(pigment,pigment*vec3(1.12,.98,.80),step(.7,fract(tone*7.3))*fade);
          }else if(mark>.15){ // Paving seen from afar.
            float row=chart.y/1.05,course=floor(row),x=chart.x/1.6+hash(vec2(course,5.))*4.;
            float joint=max(boxLine(row,wide.y/1.05,.0,.016),boxLine(x,wide.x/1.6,.0,.010));
            pigment*=mix(1.,.72+.56*hash(vec2(floor(x),course)),1.-smoothstep(.25,.9,max(wide.x,wide.y)))*(1.-.55*joint);
          }
          // Tide marks: weed at the water, black lichen above it, rain streaks from the coping.
          float h=vWorld.y-(${f(WATER)})+(mid-.5)*.42;
          float weed=1.-smoothstep(.10,.42,h),lichen=1.-smoothstep(.34,.92,h);
          pigment=mix(pigment,vec3(.052,.050,.040)*(.5+t.g),.74*lichen);
          pigment=mix(pigment,vec3(.050,.068,.026)*(.4+1.3*t.g),.85*weed);
          pigment*=1.-.34*smoothstep(.50,.66,stain)*(1.-abs(n.y));
          gloss=mix(kind>1.?.16:.12,.72,max(weed,lichen*.6));
        }else if(kind<1.5){ // Weathered timber: the grain runs along the longer side of the chart.
          vec3 t=map(vec2(chart.x*.10+chart.y*.10,chart.x*1.1-chart.y*1.1)+hash(floor(base.rg*70.))*3.);
          pigment*=.42+1.12*t.g;gloss=.14;
        }else if(kind<2.5){ // Boat paint, chalked and scuffed.
          vec3 t=map(chart*.31+berth*.17);float worn=smoothstep(.60,.76,t.r+.30*(t.g-.5));
          pigment*=.80+.38*t.g;pigment=mix(pigment,vec3(.24,.21,.175)*(.5+t.g),worn*.42);
          if(berth>.5){float line=vWorld.y-(${f(WATER)});pigment=mix(pigment,vec3(.055,.056,.034),(1.-smoothstep(.03,.20,line+.12*(t.r-.5)))*.75);}
          gloss=.46*(1.-.6*worn);
        }else if(kind<3.5){ // Slate and clay in courses.
          float row=chart.y/.30,course=floor(row),x=chart.x/.34+.5*mod(course,2.);
          float fade=1.-smoothstep(.30,1.,max(wide.x/.34,wide.y/.30)),lap=boxLine(row,wide.y/.30,.0,.10),gap=boxLine(x,wide.x/.34,.0,.05);
          pigment*=mix(1.,.70+.62*hash(vec2(floor(x),course)),fade)*(1.-.40*max(lap,gap*.7))*(.66+.70*map(chart*.05).r);gloss=.20;
        }else if(kind<4.5){ // Glass: rooms behind it, sky across it.
          vec2 e=abs(chart);bool house=max(e.x,e.y)<1.02;
          float bars=house?max(boxLine(chart.x,wide.x,.0,.055),boxLine(chart.y*1.5,wide.y*1.5,.25,.05)+boxLine(chart.y*1.5,wide.y*1.5,-.25+.5,.0)):0.;
          vec3 r=reflect(-v,n);float fresnel=.05+.75*pow(1.-max(0.,dot(n,v)),4.);
          float curtain=house?.62+.38*smoothstep(.2,.95,e.x):1.;
          emission=vec3(1.,.55,.205)*room*mark*curtain*(house?1.-.11*chart.y:.30+.42*map(chart*.9).r)*(1.-bars);
          pigment=mix(vec3(.020,.025,.030),vec3(.40,.37,.32),bars);
          emission+=dome(r)*fresnel*(1.-bars);gloss=.05;
        }else if(kind<5.5){ // Limewash and render.
          vec3 t=map(chart*.16+base.rg*3.);float streak=map(vec2(chart.x*.22,chart.y*.018)).r;
          pigment*=(.76+.40*t.g)*(.70+.58*streak);
          pigment=mix(pigment,vec3(.27,.235,.195),smoothstep(.60,.74,t.r)*.30);gloss=.06;
        }else if(kind<6.5){ // Net and rope: crossing twine, closing to a tone with distance.
          vec2 q=vec2(chart.x+chart.y,chart.x-chart.y)/.085,w=fwidth(q);
          float twine=1.-(1.-boxLine(q.x,w.x,.5,.14))*(1.-boxLine(q.y,w.y,.5,.14));
          pigment*=(.34+1.15*twine)*(.7+.6*map(chart*.4).r);gloss=.04;
          float through=max(0.,-dot(n,keyDir))*open;emission=base*keyLight*through*.16;
        }else if(kind<7.5){ // Lit lantern panes.
          float core=exp(-2.2*dot(chart,chart));
          emission=mix(vec3(1.,.50,.17),vec3(1.,.76,.42),core)*(.50+.62*core)*mix(1.05,1.30,night)*mark*(1.+.7*(beat-1.));
          pigment=vec3(.05);
        }else if(kind<8.5){ // Gorse, pine and grass.
          vec3 t=map(chart*.10);vec3 u=map(chart*.031+.3);
          float clump=t.b*.9+t.g*.5+u.r*.5;pigment*=.22+1.30*smoothstep(.45,1.15,clump);pigment=mix(pigment,pigment*vec3(1.35,1.10,.62),smoothstep(.5,.66,u.r));
          n=normalize(n+vec3(.5,.3,.5)*(clump-.8));gloss=.02;
          emission=base*keyLight*pow(max(0.,-dot(v,keyDir)),3.)*open*.10;
        }else if(kind<9.5){ // Striped sails with the light behind them.
          float stripe=chart.y*8.,on=boxLine(stripe*.5,fwidth(stripe)*.5,.25,.25);
          float seam=boxLine(chart.y*24.,fwidth(chart.y)*24.,.0,.03);
          pigment=mix(vec3(.72,.60,.42),vec3(.47,.105,.045),on)*(.86+.24*map(chart*1.7).g)*(1.-.18*seam);
          emission=pigment*keyLight*max(0.,-dot(n,keyDir))*open*.34;gloss=.03;
        }else if(kind<10.5){vec3 t=map(chart*.7);pigment*=.55+.85*t.g;gloss=.42*(1.-.4*t.r);
        }else if(kind<12.5){emission=base*keyLight*max(0.,-dot(n,keyDir))*open*.30;pigment*=.8+.4*map(chart*.8).g;
        }else{ // Rubble walls: uneven courses of field stone under old lime.
          float bend=map(chart*.045).r*.9,row=(chart.y+bend*.35)/.34,course=floor(row),x=(chart.x+bend)/.52+hash(vec2(course,7.))*5.;
          float fade=1.-smoothstep(.28,.95,max(fwidth(chart.x)/.52,fwidth(chart.y)/.34));
          float joint=max(boxLine(row,wide.y/.34,.0,.07),boxLine(x,wide.x/.52,.0,.05)),tone=hash(vec2(floor(x),course));
          vec3 t=map(chart*.12+base.rg*3.);
          pigment*=mix(1.,.62+.76*tone,fade)*(1.-.38*joint)*(.55+.55*t.g+.45*t.r);
          pigment=mix(pigment,pigment*vec3(1.10,.94,.76),step(.72,fract(tone*9.1))*fade);gloss=.04;}
        vec3 c=shade(pigment,n,v,open,ao,warm,gloss);
        // Sea light under hulls and along the foot of the walls.
        c+=pigment*mix(glow*.16,skyUp*.6,night)*exp(-max(0.,vWorld.y-(${f(WATER)}))*1.3)*max(0.,.6-n.y);
        gl_FragColor=vec4(aerial(roll(c)+emission,vWorld),1.);
        #ifdef MIRROR
        // Broken up by the same ripples as the water, longest towards the eye.
        vec3 g=normalize(glance);float far=(cameraPosition.y-(${f(WATER)}))/max(.02,g.y);
        vec2 p=(cameraPosition-g*far).xz;
        vec2 a=mat2(.83,.56,-.56,.83)*p,b=mat2(.97,-.24,.24,.97)*p;
        float chop=(texture2D(waves,a*.128+vec2(.010,.034)*time).y-.5)*1.1+(texture2D(waves,b*.0265+vec2(-.004,.0088)*time).y-.5)*1.5;
        float deep=(${f(WATER)}-vWorld.y);
        gl_FragColor.a=(.16+.72*pow(1.-g.y,3.))*smoothstep(-.30,.16,.12-chop)*(1.-.62*smoothstep(0.,9.,deep));
        #endif${finish}}`});
  const still=make(false),moving=make(true),mirror=make(true,true);
  // The meshes exist before the file arrives, so assemble owns them and nothing compiles while playing.
  const meshes=PARTS.map(name=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),name.startsWith('fleet')?moving:name.startsWith('mirror')?mirror:still);
    if(name.startsWith('mirror'))mesh.renderOrder=4.5;
    mesh.name=name;mesh.visible=false;object.add(mesh);return mesh;
  });
  const boxes:T.Box3[]=[],box=new T.Box3(),view=boxView();
  const cull=(camera:T.Camera)=>{
    if(!view.aim(camera))return;
    // Looking at one's feet: five degrees above the picture is still below the far shore's foot (4 degrees down).
    const first=(camera as T.ArrayCamera).cameras?.[0]??camera,m=first.matrixWorld.elements,p=first.projectionMatrix.elements,wide=(1+Math.abs(p[8]))/p[0]/.84,tall=(1+Math.abs(p[9]))/p[5]/.84;
    const feet=-m[9]+Math.abs(m[1])*wide+Math.abs(m[5])*tall<-.07*Math.hypot(1,wide,tall);
    for(let i=0;i<boxes.length;i++){
      box.copy(boxes[i]).applyMatrix4(object.matrixWorld);
      meshes[i].visible=!(feet&&(meshes[i].name==='town'||meshes[i].name==='head'))&&view.sees(box);
    }
  };
  const ready=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('models/env/coast/scenery.glb',document.baseURI).href).then(({scene})=>{
    scene.updateMatrixWorld(true);
    for(const mesh of meshes){
      const source=scene.getObjectByName(mesh.name);
      if(!(source instanceof T.Mesh))throw Error('coast: missing part '+mesh.name);
      mesh.geometry.copy(source.geometry);mesh.geometry.computeBoundingSphere();
      source.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);mesh.visible=true;
    }
    for(const mesh of meshes){ // Room for the swell; reflections hang below the water.
      mesh.updateMatrix();const b=new T.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as T.BufferAttribute).applyMatrix4(mesh.matrix);
      if(mesh.name.startsWith('mirror')){b.min.y=2*WATER-b.max.y;b.max.y=WATER+.1;mesh.frustumCulled=false;}
      boxes.push(b.expandByScalar(.6));
    }
    scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();(node.material as T.Material).dispose();}});
  });
  return {object,ready,update(time:number,_beat:number,camera:T.Camera){
    cull(camera);
    for(let i=0;i<MOORED.length;i++){
      const [x,z,roll]=MOORED[i],free=x>0?1.5:.55;
      ride.value[i+1].set(swell(x,z,time)*free,Math.sin(time*.61+i*1.7)*roll*.45+Math.sin(time*1.03+i)*roll*.2,Math.sin(time*.83+i*2.3)*roll*.7);
    }
  }};
}
