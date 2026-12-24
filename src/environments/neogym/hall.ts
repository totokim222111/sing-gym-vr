import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {finish} from '../kit';
import {boxView} from '../kit/boxView';
import {windowFilterGLSL} from '../kit/windowFilter';
import {floorUV,lightGLSL,type Daylight} from './light';
import {BAG_PIVOT,BAGS,FLOOR} from './plan';

/** Cut by direction, so whatever lies behind the player costs nothing. */
const PARTS=['left','right','rear','ahead','roof','rear-roof','bags','pennants'];
const f=(n:number)=>n.toFixed(4);

/** Building, equipment and planting. Kind, pigment, bounced daylight and lamplight travel with the
 * vertices; the sun through the mullions is read from the floor map along its own direction. */
export function hall(light:Daylight){
  const object=new T.Group();object.name='neogym-hall';
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,surface:{value:light.surface},ground:{value:light.floor}},
    vertexShader:`attribute vec4 color,_day,_dusk,_kind;
      varying vec3 vWorld,vNormal,base,soft;varying vec2 chart;varying float open,ao,mark;flat varying float kind;
      uniform float time,night;
      const vec2 bagAt[${BAGS.length+1}]=vec2[](vec2(0.),${BAGS.map(([x,z])=>`vec2(${f(x)},${f(z)})`).join(',')});
      const float bagSwing[${BAGS.length+1}]=float[](0.,${BAGS.map(b=>f(b[2])).join(',')});
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);vec3 n=normal;kind=floor(_kind.x+.5);int own=int(_kind.y+.5);chart=uv*.005;mark=color.a;
        if(own>0&&own<${BAGS.length+1}){ // Heavy bags still remember the last round.
          float a=.021*bagSwing[own]*sin(time*1.35+float(own)*1.9),b=.013*bagSwing[own]*sin(time*1.21+float(own)*2.7),h=w.y-(${f(BAG_PIVOT)});
          w.x-=h*a;w.z-=h*b;n=normalize(n+vec3(a*n.y,-a*n.x-b*n.z,b*n.y));
        }else if(own==9){float h=max(0.,7.6-w.y);w.x+=.010*h*sin(time*.72+w.x*1.3-h*.2);w.z+=.008*h*sin(time*.61+w.x*2.);}
        if(kind==7.){ // Leaves indoors stir a little, dune grass outside bends to the sea wind.
          float bend=chart.y*chart.y*mark,out1=step(w.x,-11.5);
          w.x+=bend*mix(.014,.10,out1)*sin(time*mix(.8,1.5,out1)+w.z*1.7+w.x);w.z+=bend*mix(.010,.05,out1)*sin(time*1.1+w.x*2.3+w.z);
        }else if(kind==13.){float k=chart.y;w.z+=.07*k*sin(time*1.4+w.x*1.9);n=normalize(n+vec3(.35*k*cos(time*1.4+w.x*1.9),0.,0.));}
        vWorld=w.xyz;vNormal=n;base=color.rgb*color.rgb;
        // The lamps stay on in the morning; daylight only outshines them.
        soft=mix(_day.rgb*_day.rgb*1.22+_dusk.rgb*_dusk.rgb*.75,_dusk.rgb*_dusk.rgb,night)*2.;open=_day.a;ao=_dusk.a;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`varying vec3 vWorld,vNormal,base,soft;varying vec2 chart;varying float open,ao,mark;flat varying float kind;
      uniform sampler2D surface,ground;${windowFilterGLSL}${lightGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=cameraPosition-vWorld;float range=length(v);v/=range;
        vec3 pigment=base,glow=vec3(0.);float gloss=.04,rough=.30,metal=0.,near=1.-smoothstep(4.,22.,range);
        vec2 wide=max(fwidth(chart),vec2(.0002));
        // The three grains share one read; the chart is scaled to suit the material.
        bool wood=kind==1.||kind==11.;
        vec3 t=texture2D(surface,wood?chart*vec2(.30,.92)+base.rg*3.:kind==0.?chart*.31:kind==4.||kind==16.||kind==5.?chart*2.1:chart*.8).rgb;
        if(kind<.5){ // Fair-faced concrete: pour joints, tie holes, or the print of rough boards.
          float cloud=texture2D(surface,chart*.083+.31).r;
          pigment*=(.52+.62*t.r)*(.66+.66*cloud);
          if(mark>.4){
            float row=chart.y/.22,id=floor(row),fade=1.-smoothstep(.3,1.,wide.y/.22);
            vec3 plank=texture2D(surface,vec2(chart.x*.21+hash(vec2(id,3.))*7.,chart.y*1.2)).rgb;
            float end=boxLine(chart.x/2.6+hash(vec2(id,9.)),wide.x/2.6,.0,.0022);
            pigment*=mix(1.,(.80+.30*hash(vec2(id,1.)))*(.55+.80*plank.b),fade);
            pigment*=1.-.42*max(boxLine(row,wide.y/.22,.0,.030),end*fade);
            n=normalize(n+vec3(0.,(hash(vec2(id,5.))-.5)*.16*fade,0.));
          }
          if(mark>.2){
            float joint=max(boxLine(chart.x/3.,wide.x/3.,.0,.0022),boxLine(chart.y/2.64,wide.y/2.64,.0,.0026));
            vec2 tie=abs(fract(vec2(chart.x/1.5,chart.y/1.32)+.5)-.5)*vec2(1.5,1.32);tie=vec2(.75,.66)-tie;float hole=length(tie);
            pigment*=1.-.55*joint;pigment*=1.-.72*(1.-smoothstep(.018,.030+wide.x,hole))*min(1.,.05/wide.x);
          }
          gloss=.05;rough=.4;
        }else if(wood){ // Oiled oak, or battens over dark felt.
          float broad=texture2D(surface,chart*vec2(.071,.21)+.17).b;
          pigment*=(.42+.86*t.b)*(.74+.46*broad);pigment=mix(pigment,pigment*vec3(1.04,.97,.88),smoothstep(.5,.75,broad));
          gloss=.11;rough=.24;
          if(kind==11.){
            float row=chart.y/.125,gap=boxLine(row,wide.y/.125,.0,.15),id=hash(vec2(floor(row),7.));
            pigment*=mix(1.,.80+.36*id,1.-smoothstep(.3,1.,wide.y/.125));pigment*=1.-.86*gap;
            float side=boxLine(row,wide.y/.125,.17,.030);pigment*=1.+.35*side;gloss*=1.-gap;
          }else n=normalize(n+vec3(0.,1.,0.)*(t.b-.55)*.10*near);
        }else if(kind<2.5){ // Powder coat: a fine orange peel, rubbed at the edges.
          pigment*=.86+.22*t.r;n=normalize(n+(vec3(t.r,t.g,t.b)-.5)*.045*near);gloss=.30;rough=.13;
        }else if(kind<3.5){pigment*=.82+.18*t.r;metal=1.;gloss=1.;rough=.035;
        }else if(kind<4.5){ // Rubber: pressed chips, dead matt.
          float chip=mix(.47,t.g,1.-smoothstep(.25,1.,wide.x*70.));pigment*=.52+1.0*chip;gloss=.045;rough=.5;
          if(mark>.3){float lane=boxLine(chart.y/1.35,wide.y/1.35,.5,.016);pigment=mix(pigment,vec3(.42,.39,.33),lane);}
        }else if(kind<5.5||kind==16.){ // Hide and vinyl, creased and stitched.
          float crease=texture2D(surface,chart*.63+.2).r;
          pigment*=(.70+.52*crease)*(.88+.24*t.g);n=normalize(n+vec3(t.g-.47,crease-.5,t.r-.5)*.22*near);
          if(kind==16.){
            float seam=boxLine(chart.x/.58,wide.x/.58,.0,.010),stitch=boxLine(chart.y*62.,wide.y*62.,.0,.27);
            float beside=boxLine(chart.x/.58,wide.x/.58,.035,.006)+boxLine(chart.x/.58,wide.x/.58,-.035,.006);
            pigment*=1.-.55*seam;pigment=mix(pigment,vec3(.50,.42,.30),clamp(beside*stitch,0.,1.)*.75*near);
            pigment*=1.-.26*smoothstep(.45,.62,crease)*smoothstep(.2,.7,chart.y);
          }
          gloss=.16;rough=.20;
        }else if(kind<6.5){ // Linen, felt and towelling.
          float weave=.5+.5*sin(chart.x*900.)*sin(chart.y*900.)*(1.-smoothstep(.15,.5,wide.x*140.));
          pigment*=.80+.26*weave+.10*t.r;gloss=.0;
          glow=base*mark*mix(1.35,.028,night)*(.86+.14*t.r);
        }else if(kind<7.5){ // Leaves let the light behind them through.
          float rib=1.-.25*boxLine(chart.x*10.,wide.x*10.,.5,.04);pigment*=(.72+.45*t.r)*rib;
          glow=pigment*soft*.55+pigment*vec3(1.1,1.25,.5)*keyLight*open*.16*(1.-night);gloss=.10;rough=.3;
        }else if(kind<8.5){ // Diffusers.
          float facing=.55+.45*abs(dot(n,v));
          glow=mix(vec3(1.,.90,.76)*.92,vec3(1.,.74,.46)*1.25,night)*mix(1.,mark,night)*facing*(1.+.35*(beat-1.));pigment=vec3(0.);
        }else if(kind<9.5){pigment=vec3(.012,.014,.016);gloss=.42;rough=.05;
        }else if(kind<10.5){float cloud=texture2D(surface,chart*.11).r;pigment*=.84+.22*cloud+.06*t.r;gloss=.02;rough=.5;
        }else if(kind<12.5){ // Rooflight: bright milk glass, a faint moon at night.
          float edge=smoothstep(1.75,1.2,abs(chart.x));
          glow=mix(vec3(.60,.76,.96)*(.72+.35*edge),vec3(.018,.030,.066),night);pigment=vec3(0.);
        }else if(kind<14.5){pigment*=.85+.25*t.r;
          if(kind>13.5){float lay=boxLine((chart.y*16.+chart.x*9.),wide.y*16.+.1,.0,.2);pigment*=1.-.35*lay;}
          else glow=pigment*soft*.5;
        }else if(kind<15.5){ // Climbing panels: plywood paint and rows of fixing points.
          float seam=max(boxLine(chart.x/1.22,wide.x/1.22,.0,.005),boxLine(chart.y/1.22,wide.y/1.22,.0,.005));
          vec2 e=abs(fract(chart/.2)-.5);pigment*=(.86+.2*t.r)*(1.-.5*seam);pigment*=1.-.6*(1.-smoothstep(.05,.09,length(e)))*(1.-smoothstep(.01,.05,wide.x));gloss=.05;
        }else{pigment=vec3(.02);gloss=1.;rough=.01;metal=1.;}
        // Sun: past the equipment from the vertex, between the mullions from the floor map.
        float nl=dot(n,keyDir),lit=open*max(0.,(nl+.06)/1.06);
        if(vWorld.x>-10.62&&night<.5){vec2 q=vWorld.xz-keyDir.xz*((vWorld.y-(${f(FLOOR)}))/keyDir.y);lit*=texture2D(ground,${floorUV('q')}).r;}
        lit*=1.-night;
        vec3 c=pigment*(1.-metal)*(soft+keyLight*lit);
        // Gloss: the room thrown back, tighter on chrome and glass than on lacquer.
        float nv=max(0.,dot(n,v)),edge=pow(1.-nv,5.);vec3 r=reflect(-v,n);
        if(gloss>.01){
          vec3 seen=room(vWorld,r,rough);if(kind==17.)seen=seen*.75+soft*.16;
          float amount=metal>.5?.85:gloss*(.10+.9*edge)+edge*.03;
          c+=mix(vec3(1.),pigment,metal)*seen*amount*mix(.30,1.,ao);
          float shine=pow(max(0.,dot(r,keyDir)),mix(700.,9.,clamp(rough*2.4,0.,1.)));
          c+=(metal>.5?pigment:vec3(1.))*keyLight*shine*lit*(metal>.5?1.4:gloss*1.9);
        }
        gl_FragColor=vec4(aerial(roll(c)+glow,vWorld),1.);${finish}}`});
  // The meshes exist before the file arrives, so assemble owns them and nothing compiles while playing.
  const meshes=PARTS.map(name=>{const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.name=name;mesh.visible=false;object.add(mesh);return mesh;});
  const boxes:T.Box3[]=[],view=boxView();
  const ready=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('models/env/neogym/scenery.glb',document.baseURI).href).then(({scene})=>{
    scene.updateMatrixWorld(true);
    for(const mesh of meshes){
      const source=scene.getObjectByName(mesh.name);
      if(!(source instanceof T.Mesh))throw Error('neogym: missing part '+mesh.name);
      mesh.geometry.copy(source.geometry);mesh.geometry.computeBoundingSphere();
      source.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);mesh.updateMatrix();mesh.visible=true;
      boxes.push(new T.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as T.BufferAttribute).applyMatrix4(mesh.matrix).expandByScalar(.15));
    }
    scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();(node.material as T.Material).dispose();}});
  });
  return {object,ready,update(_time:number,_beat:number,camera:T.Camera){
    if(!boxes.length||!view.aim(camera))return;
    for(let i=0;i<boxes.length;i++)meshes[i].visible=view.sees(boxes[i]);
  }};
}
