import * as T from 'three';
import {finish,fogGLSL,fogUniforms,imageAsset,seeded} from '../kit';
import {lightingUniforms,paintedLightingGLSL} from '../../render/sceneLook';
import type {EnvironmentSettings} from '../types';

export const top=.004;
export const PIER={far:-64,bridge:-77.4,rear:14} as const;
/** Rope posts: a wide landing around the player, then the long walk. Every bay is the same length. */
export const POSTS={bay:4.6,landing:5.40,first:12,walk:3.96,start:-7.9} as const;
/** Half the width: the landing, the walk, and a footbridge over to the island. */
export function halfWidth(z:number){return z>-6?5.65:z>-8?5.65-(Math.abs(z)-6)*.72:z>PIER.far?4.21:1.72;}

const f=(n:number)=>n.toFixed(4);

/** Weathered larch boards. Each row is one quad with ragged ends; joints, nails, grain and the
 * shadows of the rope posts are drawn in metres and averaged over the pixel, so nothing crawls. */
export function pierDeck(settings:EnvironmentSettings,sun:readonly [number,number,number]){
  const grain=imageAsset('assets/deck/timber.webp');
  grain.texture.colorSpace=T.NoColorSpace;grain.texture.wrapS=grain.texture.wrapT=T.RepeatWrapping;grain.texture.anisotropy=4;
  const random=seeded(271),position:number[]=[],row:number[]=[],index:number[]=[];
  for(let z=PIER.bridge as number;z<PIER.rear;){
    let depth=.148+random()*.040;if(PIER.rear-z-depth<.11)depth=PIER.rear-z;
    const w=halfWidth(z+depth*.5),a=-w-random()*.055,b=w+random()*.055,seed=random(),split=(random()-.5)*3.8,at=position.length/3;
    position.push(a,top,z,a,top,z+depth,b,top,z+depth,b,top,z);
    for(let i=0;i<4;i++)row.push(z,depth,seed,split);
    index.push(at,at+1,at+2,at,at+2,at+3);z+=depth;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('row',new T.Float32BufferAttribute(row,4));geometry.setIndex(index);
  const slide=[-sun[0]/sun[1],-sun[2]/sun[1]];
  const material=new T.ShaderMaterial({uniforms:{...fogUniforms(settings),...lightingUniforms(settings.lighting),
      grain:{value:grain.texture},pigment:{value:new T.Color('#c28d54')}},
    vertexShader:`attribute vec4 row;varying vec4 board;varying vec3 vWorld,vNormal;
      void main(){board=row;vWorld=(modelMatrix*vec4(position,1.)).xyz;vNormal=vec3(0.,1.,0.);gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`${fogGLSL}${paintedLightingGLSL}
      varying vec4 board;uniform sampler2D grain;uniform vec3 pigment;
      const float LENGTH=3.84;
      float dice(float n){return fract(sin(n*12.9898+4.1)*43758.5453);}
      float stroke(float d,float halfWidth,float px){return clamp((halfWidth-d)/px+.5,0.,1.)*min(1.,2.*halfWidth/px);}
      // Follow the sun back from the boards to the posts, the ropes between them and the lamp standards.
      float casters(vec2 p){
        const vec2 slide=vec2(${f(slide[0])},${f(slide[1])});
        float shade=0.;
        for(int k=0;k<2;k++){
          float t=(p.x+(k==0?${f(POSTS.landing)}:${f(POSTS.walk)}))/slide.x;
          if(t<-.18||t>2.45)continue;
          float z=p.y-t*slide.y;
          if(k==0?z<-6.75:(z>-7.5||z<-63.6))continue;
          float s=(${f(POSTS.start)}-z)/${f(POSTS.bay)}+(k==0?${f((POSTS.first-POSTS.start)/POSTS.bay)}:0.);
          float bay=fract(s),soft=.010+.040*max(0.,t);
          float post=(1.-smoothstep(.145-soft,.145+soft,abs(fract(s+.5)-.5)*${f(POSTS.bay*.86)}))*(1.-smoothstep(.85,.91,t));
          float rope=(1.-smoothstep(.016,.020+soft,abs(t-.69+1.04*bay*(1.-bay))*.82))*.62*step(-6.2,k==0?z:0.);
          float lamp=0.;
          if(k==1){
            float q=abs(fract((-13.26-z)/13.8+.5)-.5)*13.8*.86;
            lamp=(1.-smoothstep(.030,.034+soft,q))*(1.-smoothstep(2.0,2.1,t))+(1.-smoothstep(.13,.15+soft,q))*smoothstep(1.84,1.90,t)*(1.-smoothstep(2.26,2.36,t));
          }
          shade=max(shade,max(max(post,rope),lamp*.85)*smoothstep(-.18,-.05,t));
        }
        return shade;
      }
      void main(){
        vec2 p=vWorld.xz;
        // The inset standing marker exposes the stage's own hit response.
        float reach=length(p);if(reach<1.045)discard;
        vec3 v=normalize(cameraPosition-vWorld);
        vec2 dx=dFdx(p),dy=dFdy(p);
        vec2 px=max(vec2(.0004),abs(dx)+abs(dy));
        float run=(p.x-board.w)/LENGTH,cell=floor(run),at=fract(run);
        float id=dice(board.z*91.7+cell*7.3),tint=dice(id*37.1);
        float across=p.y-board.x,ez=min(across,board.y-across),ex=min(at,1.-at)*LENGTH;
        float gap=max(stroke(ez,.0048,px.y),stroke(ex,.0030,px.x));
        vec2 near=smoothstep(vec2(.7),vec2(3.2),.008/px);
        // Two nails where a board crosses each bearer.
        float bearer=abs(fract((p.x+.42)/1.68)-.5)*1.68,nail=length(vec2(bearer,ez-.034));
        float head=max(stroke(nail,.0075,max(px.x,px.y)),stroke(length(vec2(ex-.045,ez-.036)),.0075,max(px.x,px.y)));
        const float tiles=.94;
        vec2 uv=p*tiles+vec2(id*7.1,tint*5.3);
        vec3 cut=textureGrad(grain,uv,dx*tiles,dy*tiles).rgb;
        float tone=cut.b-.5,weather=texture2D(grain,p.yx*vec2(.031,.019)+.31).b-.5;
        // Sun-bleached silver over warm larch; each board has gone its own way.
        vec3 silver=vec3(dot(pigment,vec3(.34,.44,.22)))*vec3(1.16,1.05,.92);
        vec3 col=mix(pigment,silver,.05+.36*tint*tint*tint+.18*weather)*(.72+.42*id)*(1.+1.05*tone)*(1.+.28*weather);
        float groove=max(0.,ez-.0048),edge=exp(-groove/.010)*near.y;
        col+=edge*smoothstep(-.16,.24,tone)*(col*.42+.010);
        float ao=1.-.36*exp(-groove/.018)*min(1.,.030/px.y);
        col*=(1.-.86*gap)*(1.-.62*head);
        // A dark damp line follows the marker and the board ends over the water.
        col*=1.-.55*(1.-smoothstep(.0,.05,reach-1.045));
        vec2 tilt=(cut.rg-.5)*.85*min(1.,.006/max(px.x,px.y));
        tilt.y+=sign(across-board.y*.5)*(1.-smoothstep(0.,.008,groove))*.50*near.y;
        vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
        float shadow=casters(p);
        vec3 lit=paintedLight(col,n,v,ao,0.);
        // Low sun slides along the polished grain, and the sky takes over at grazing angles.
        vec3 h=normalize(v+lookKeyDirection);
        float gloss=pow(max(0.,dot(n,h)),26.)*(.55+1.2*max(0.,tone+.1))*(1.-gap);
        lit*=mix(vec3(1.),vec3(.40,.50,.62),shadow);
        lit+=lookKey*gloss*.150*(1.-.9*shadow)+lookSky*pow(1.-max(0.,dot(n,v)),4.)*.10*(1.-gap);
        gl_FragColor=vec4(aerial(lit),1.);${finish}
      }`});
  const object=new T.Mesh(geometry,material);object.name='larch-pier';
  return {object,ready:grain.ready};
}
