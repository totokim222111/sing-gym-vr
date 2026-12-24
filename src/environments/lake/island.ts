import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {finish,fogGLSL,fogUniforms,type EnvironmentPart,type imageAsset,type Motion} from '../kit';
import {nightPalette} from '../../render/mood';
import type {EnvironmentSettings} from '../types';
import {lakeMoon} from './moonlight';

/** Water level, and the centre of the island beyond the end of the pier. */
export const waterline=-.5;
export const ISLAND={x:0,z:-92} as const;
/** The painted cliffs are lit from this side. The visible sun stands further round, behind the peaks. */
const shaping=new T.Vector3(-.84,.50,.21).normalize();
const v3=(v:T.Vector3)=>`vec3(${v.toArray().map(n=>n.toFixed(5)).join(',')})`;

const vertex=`
  attribute vec2 uv1;
  varying vec3 vWorld,vNormal,base;varying vec2 chart;varying float glow;flat varying float kind;
  uniform float time;
  void main(){
    vec4 w=modelMatrix*vec4(position,1.);
    vNormal=normal;base=color;kind=uv.x;glow=uv.y;chart=uv1;
    #ifdef MIRROR
      float h=max(0.,w.y-(${waterline.toFixed(2)}));
      w.y=${waterline.toFixed(2)}-h;w.x+=min(.42,h*.045)*sin(h*1.9+time*.85)+min(.2,h*.02)*sin(h*5.3-time*1.3);
    #else
      if(uv.x>8.5&&uv.x<9.5)w.xz+=vec2(.055,.03)*uv.y*sin(time*1.05+w.x*.35+w.y*.6);
    #endif
    vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;
  }`;

const fragment=`${fogGLSL}
  varying vec3 base;varying vec2 chart;varying float glow;flat varying float kind;
  uniform sampler2D surfaceAtlas;uniform float time,beat;
  const vec3 KEY=${v3(shaping)},MOON=${v3(new T.Vector3(...lakeMoon).normalize())};
  float grain(vec2 p){return texture2D(surfaceAtlas,p).g;}
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // One bar of a repeating pattern, averaged over the pixel.
  float bar(float x,float w,float at,float half1){float d=abs(fract(x-at+.5)-.5);return clamp((half1-d)/max(w,.0005)+.5,0.,1.)*min(1.,2.*half1/max(w,.0005));}
  void main(){
    vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),pigment=base,emission=vec3(0.);
    float sheen=0.,leaf=0.;
    vec2 face=abs(n.y)>.7?vWorld.xz:(abs(n.x)>abs(n.z)?vWorld.zy:vWorld.xy);
    if(kind<.5)pigment*=.66+.62*grain(face*.17);
    else if(kind<1.5)pigment*=.72+.52*grain(vec2(face.x*.11,face.y*.62));
    else if(kind>4.5&&kind<5.5)pigment*=.88+.22*grain(face*.071);
    else if(kind>6.5&&kind<7.5){
      // Lamp panes and the belfry: dull glass by day, a small flame after dark.
      emission=vec3(1.,.55,.20)*glow*.92*(.94+.06*sin(time*2.3+vWorld.x*3.));
    }else if(kind<8.5&&kind>7.5)sheen=.55;
    else if(kind<9.5&&kind>8.5){
      leaf=glow;pigment*=.80+.42*grain(vWorld.xy*.23+vWorld.z*.11);
    }else if(kind<10.5&&kind>9.5)pigment*=mix(.58+.86*grain(vWorld.xy*.13+vWorld.zz*vec2(.09,.05)),.74+.52*grain(vWorld.xz*.21),glow);
    else if(kind<11.5&&kind>10.5){
      vec2 wide=fwidth(chart);
      float mullion=max(bar(chart.x*2.,wide.x*2.,0.,.07),bar(chart.y*3.,wide.y*3.,0.,.055));
      vec3 sky=mix(vec3(.10,.17,.22),vec3(.42,.60,.72),smoothstep(-.1,1.1,chart.y+.35*chart.x));
      pigment=mix(sky*.72,vec3(.70,.64,.52),mullion);sheen=.35*(1.-mullion);
      emission=vec3(1.,.60,.24)*glow*(1.-mullion)*(.80+.20*smoothstep(1.,.2,chart.y));
    }else if(kind>11.5){
      float course=chart.y/.42,wide=fwidth(course),near=1.-smoothstep(.35,1.2,wide);
      float lap=fract(course),id=hash(vec2(floor(course),floor(chart.x/.36+.5*mod(floor(course),2.))));
      pigment*=(1.+(.42*id-.21)*near)*(1.-.42*near*(1.-smoothstep(.0,.26,lap)))*(.74+.50*grain(chart*.083));
    }
    float lit=max(0.,(dot(n,KEY)+.18)/1.18),up=.5+.5*n.y;
    if(landscapeAmount<.5){
      vec3 c=pigment*(mix(vec3(.25,.23,.19),vec3(.30,.41,.60),up)+vec3(1.22,.97,.63)*lit);
      // Sun through the bough tips, from behind the peaks.
      c+=leaf*vec3(.110,.112,.012)*(.25+.75*lit);
      c+=vec3(1.,.90,.70)*sheen*pow(max(0.,dot(reflect(-v,n),KEY)),14.)*.4;
      c+=emission*vec3(.10,.085,.06);
      // Bright plaster stays under the brightness of the notes that cross in front of it.
      float level=dot(c,vec3(.2126,.7152,.0722)),over=max(0.,level-.26);
      c*=(min(level,.26)+over/(1.+over*2.1))/max(level,.0001);
      // Air over ninety metres of water: a thin blue veil, thicker at the shore.
      c=mix(c,vec3(.27,.47,.60),.055+.10*(1.-smoothstep(-.5,3.4,vWorld.y)));
      #ifdef MIRROR
        c*=vec3(.62,.82,.86);
      #endif
      gl_FragColor=vec4(c,1.);
    }else{
      float moon=max(0.,dot(n,MOON)*.7+.30),luma=dot(pigment,vec3(.2126,.7152,.0722));
      vec3 c=mix(vec3(luma),pigment,.42)*(vec3(.030,.043,.078)*(.55+.45*up)+vec3(.12,.16,.25)*moon);
      c+=leaf*vec3(.006,.010,.016)*moon;
      // Windows spill a little warmth on the walls and the landing.
      float home=exp(-.055*dot(vWorld.xz-vec2(0.,${(ISLAND.z+8).toFixed(1)}),vWorld.xz-vec2(0.,${(ISLAND.z+8).toFixed(1)})))*(1.-smoothstep(2.,9.,vWorld.y));
      c+=pigment*vec3(.52,.27,.09)*home*.50+emission*1.05;
      gl_FragColor=vec4(aerial(c),1.);
      #ifdef MIRROR
        gl_FragColor.rgb*=.72;
      #endif
    }
    #ifdef MIRROR
      // Wavelets cross the image where the line of sight meets the lake.
      vec3 ray=vWorld-cameraPosition;vec2 q=cameraPosition.xz+ray.xz*((${waterline.toFixed(2)}-cameraPosition.y)/min(ray.y,-.0001));
      float row=q.y*1.6+.9*sin(q.x*.31+time*.4),fine=1.-smoothstep(.6,2.6,fwidth(row));
      float ripple=.80+.20*sin(row+time*.9)*fine,deep=smoothstep(0.,17.,${waterline.toFixed(2)}-vWorld.y);
      gl_FragColor.a=ripple*mix(.80,.30,deep);
    #endif
    ${finish}
  }`;

/** An island with a lodge and a bell tower. The lake carries a simpler, broken copy of it. */
export function island(settings:EnvironmentSettings,clock:Motion,surface:ReturnType<typeof imageAsset>):EnvironmentPart{
  const object=new T.Group(),haze=nightPalette('lake').fog;
  const uniforms={...fogUniforms(settings),surfaceAtlas:{value:surface.texture},time:clock.time,beat:clock.beat};
  const paint=(mirror:boolean)=>new T.ShaderMaterial({vertexColors:true,uniforms,defines:{AUTHORED_NIGHT:1,OWN_LANE:1,...(mirror?{MIRROR:1}:{})},
    side:T.DoubleSide,forceSinglePass:true,transparent:mirror,depthWrite:!mirror,vertexShader:vertex,fragmentShader:fragment});
  const land=new T.Mesh(new T.BufferGeometry(),paint(false)),image=new T.Mesh(new T.BufferGeometry(),paint(true));
  land.name='island-lodge';image.name='island-reflection';image.renderOrder=-5;
  for(const mesh of [land,image]){mesh.position.set(ISLAND.x,waterline,ISLAND.z);mesh.visible=false;object.add(mesh);}
  const model=new GLTFLoader().loadAsync(new URL('models/env/lake/island.glb',document.baseURI).href).then(asset=>{
    const used=new Set<T.Material>();
    for(const [mesh,name] of [[land,'island'],[image,'island_far']] as const){
      const source=asset.scene.getObjectByName(name);
      if(!(source instanceof T.Mesh))throw Error('lake: missing '+name);
      mesh.geometry.copy(source.geometry);mesh.geometry.computeBoundingSphere();mesh.visible=true;
    }
    // The mirrored copy hangs below the water.
    image.geometry.boundingSphere!.center.y*=-1;image.geometry.boundingSphere!.radius+=1;
    asset.scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();used.add(node.material as T.Material);}});
    for(const material of used)material.dispose();
  });
  return {object,ready:Promise.all([surface.ready,model]).then(()=>{}),
    mood(night){uniforms.haze.value.set(night?haze:settings.fog.color);}};
}
