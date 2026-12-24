import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {finish,imageAsset,type EnvironmentPart,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {shipLightGLSL} from './light';

type Grain=ReturnType<typeof imageAsset>;
/** Everything that stands on the deck or drifts beside it, as a few merged blocks with their light
 * baked in (see art/env/horizon/build.mjs for the surface kinds). */
export function ship(clock:Motion,grain:Grain):EnvironmentPart{
  const material=new T.ShaderMaterial({uniforms:{grain:{value:grain.texture},time:clock.time,beat:clock.beat},
    vertexShader:`attribute vec4 color;attribute vec2 uv1;
      varying vec3 vWorld,vNormal,base;varying vec2 chart;varying float sun,lamp;flat varying float kind;
      void main(){vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;vNormal=normal;base=color.rgb*color.rgb;lamp=color.a*color.a;kind=uv.x;sun=uv.y/255.;chart=uv1*.01;
        gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`varying vec3 vWorld,vNormal,base;varying vec2 chart;varying float sun,lamp;flat varying float kind;
      uniform sampler2D grain;uniform float time,beat;
      ${shipLightGLSL}${windowFilterGLSL}
      float dice(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),a=abs(n),pigment=base,glow=vec3(0.);
        vec2 face=a.y>.6?vWorld.xz:(a.x>a.z?vWorld.zy:vWorld.xy);
        float range=length(cameraPosition-vWorld),fine=1.-smoothstep(9.,34.,range);
        vec3 g=texture2D(grain,face*.62).rgb;float wear=texture2D(grain,face*.083+.37).b;
        float metal=.55,rough=.44,lit=sun;
        if(kind<.5||kind>8.5){ // Plated hull: seams in surface metres, one plate in four a shade off.
          vec2 cell=chart/vec2(1.25,.74);cell.x+=.5*mod(floor(cell.y),2.);
          vec2 w=max(fwidth(cell),vec2(.0004));float seam=max(boxLine(cell.x,w.x,0.,.010),boxLine(cell.y,w.y,0.,.016));
          float plate=dice(floor(cell)+floor(vWorld.zz*.02));
          pigment*=(.80+.34*plate)*(.80+.44*wear)*(1.+.30*(g.b-.5))*(1.-.62*seam*fine);
          rough=.40+.16*plate-.14*(g.b-.5);metal=kind>8.5?.0:.42;
          if(kind>8.5){vec2 t=chart/.24,q=max(fwidth(t),vec2(.0004));pigment*=1.-.55*max(boxLine(t.x,q.x,0.,.05),boxLine(t.y,q.y,0.,.05))*(1.-smoothstep(.2,.7,max(q.x,q.y)));rough=.74;}
          n=normalize(n+(g.r-.5)*.10*fine*vec3(1.,.3,1.));
        }else if(kind<1.5){pigment*=.74+.5*g.b;metal=.92;rough=.30+.16*wear;}
        else if(kind<2.5){pigment*=.8+.4*g.b;metal=.1;rough=.66;}
        else if(kind<3.5){ // Crinkled film.
          vec2 c=texture2D(grain,face*vec2(1.9,1.3)).rg-.5,d=texture2D(grain,face.yx*.71+.2).rg-.5;
          n=normalize(n+vec3(c.x+d.y,c.y-d.x,d.x+c.y)*1.5*(1.-.6*smoothstep(12.,60.,range)));metal=.96;rough=.26;pigment*=1.2;
        }else if(kind<4.5){
          // Strips are rows of modules; far ones sink back, they stand close to the notes' path.
          // Amber marker lights high up breathe slowly.
          float run=abs(vWorld.x)<3.6&&vWorld.y<1.4?vWorld.z:atan(abs(vWorld.x),vWorld.y-4.)*6.,cell=run/.42;
          float module=1.-.80*boxLine(cell,max(fwidth(cell),.0004),0.,.055),strip=(.84+.16*sin(time*.9+vWorld.z*.35))*(1.+.5*(beat-1.));
          float breath=vWorld.y>3.?.25+.95*smoothstep(-.2,.8,sin(time*1.6+vWorld.x)):1.;
          glow=(base.b>.35?vec3(1.02,.86,.64)*strip*module:base*1.25*breath)*sqrt(sun)*mix(1.,.38,smoothstep(16.,60.,range));pigment=vec3(.02);lit=0.;
        }else if(kind<5.5){ // Panes with the ceiling light above and somebody's console below.
          vec2 cell=vec2(chart.x/.485,chart.y);float room=dice(vec2(floor(cell.x),floor(vWorld.x*.4)+floor(vWorld.z*.3)));
          float awake=mix(.16,1.,smoothstep(.30,.52,room));
          glow=base*sun*awake*(.50+.50*smoothstep(-.3,.3,chart.y))*mix(vec3(1.),vec3(.62,.86,1.12),step(.86,room));
          pigment=vec3(.03);metal=.2;rough=.12;lit=0.;
        }else if(kind<6.5){ // Radiator: fine fins, dull heat at the root.
          vec2 f=chart/vec2(.36,.05),w=max(fwidth(f),vec2(.0004));
          pigment*=1.-.70*boxLine(f.x,w.x,0.,.05)-.42*boxLine(f.y,w.y,.5,.24)*(1.-smoothstep(.4,1.2,w.y));metal=.30;rough=.36;
        }else if(kind<7.5){
          float d=(face.x+face.y)/.22,w=max(fwidth(d),.0004);pigment=mix(base*.10,base,boxLine(d,w,.5,.25))*(.6+.6*wear);metal=0.;rough=.6;
        }else{pigment*=(.45+1.1*texture2D(grain,face*.05).b)*(.7+.6*texture2D(grain,face.yx*.21).r);metal=0.;rough=.9;}
        vec3 c=shipLight(pigment,n,v,metal,rough,lit,lamp,1.,2.3);
        // Nothing beside the lane may outshine the notes.
        float level=dot(c,vec3(.2126,.7152,.0722)),over=max(0.,level-.30);
        c*=(min(level,.30)+over/(1.+over*1.7))/max(level,.0001);
        gl_FragColor=vec4(c+glow,1.);${finish}
      }`});
  const object=new T.Group();object.name='survey-ship';
  const parts=['fore','flank','aft','far'].map(name=>{const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.name=name;mesh.visible=false;object.add(mesh);return mesh;});
  const ready=new GLTFLoader().loadAsync(new URL('models/env/horizon/scenery.glb',document.baseURI).href).then(asset=>{
    for(const mesh of parts){
      const source=asset.scene.getObjectByName(mesh.name);
      if(!(source instanceof T.Mesh))throw Error('horizon: missing block '+mesh.name);
      mesh.geometry.copy(source.geometry);mesh.scale.copy(source.scale);mesh.geometry.computeBoundingSphere();mesh.visible=true;source.geometry.dispose();(source.material as T.Material).dispose();
    }
  });
  return {object,ready:Promise.all([ready,grain.ready]).then(()=>{})};
}
