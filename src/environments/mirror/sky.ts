import * as T from 'three';
import {finish,type Motion} from '../kit';
import {exposurePair} from '../kit/assets';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,vaultCap,zenithProjection} from '../kit/zenith';
import {arc,WATER} from './light';
import {imageDepthGLSL} from './water';

/** Painted dawn and Milky Way; the lake reads the same plate for its reflection. */
export function lakeSky(){
  const plates=exposurePair(backgroundPath('environments/mirror/panorama.webp'),backgroundPath('environments/mirror/night.webp'),true),cap=vaultCap('mirror');
  plates.day.wrapS=plates.night.wrapS=T.RepeatWrapping;
  const moon=new T.Vector3(...arc(66,19)),east=new T.Vector3(...arc(156,0)),north=moon.clone().cross(east).normalize();if(north.y<0)north.negate();
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,defines:{AUTHORED_NIGHT:1},
    uniforms:{plate:{value:plates.day},dayCap:cap.uniforms.dayCap,moon:{value:moon},east:{value:east},north:{value:north}},
    // Pinned to the far plane: the lake runs out to 900 m, past the sphere.
    vertexShader:`varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;gl_Position.z=gl_Position.w*.999999;}`,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate,dayCap;uniform vec3 moon,east,north;
      ${backgroundGLSL('mirror/panorama')}${zenithProjection('mirror')}
      vec3 land(vec3 ray){
        float v=(degrees(asin(clamp(ray.y,-1.,1.)))+2.)/52.;
        return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.003,.997)),0.).rgb;
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','land(ray)','texture2D(dayCap,capUV(ray)).rgb')};
        if(landscapeAmount<.5&&dot(ray,moon)> .9994){ // Thin old moon, its dark side just visible.
          vec2 q=vec2(dot(ray,east),dot(ray,north))/.0175;float d=length(q),aa=max(.03,fwidth(d)*.8);
          float disk=1.-smoothstep(1.-aa,1.+aa,d),bite=smoothstep(1.-aa,1.+aa,length(q-vec2(.20,.13)));
          c=mix(c,c+vec3(.016,.016,.022),disk*(1.-bite));c=mix(c,vec3(.98,.92,.84),disk*bite*.92);
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  object.name='lake-sky';object.renderOrder=3; // Last: only what nothing else covers.
  return {plate:plates.day,part:{object,ready:Promise.all([plates.ready,cap.ready]).then(()=>{}),mood(night:boolean){plates.mood?.(night);cap.mood?.(night);}}};
}

/** Clean points of light above and in the water. By day only the last few remain, away from the sun. */
export function stars(clock:Motion){
  let seed=20;const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};
  const position:number[]=[],look:number[]=[],tilt=35*Math.PI/180,node=-83*Math.PI/180;
  const pole=new T.Vector3(Math.sin(node),0,-Math.cos(node)).cross(new T.Vector3(Math.sin(node+Math.PI/2)*Math.cos(tilt),Math.sin(tilt),-Math.cos(node+Math.PI/2)*Math.cos(tilt)));
  const direction=new T.Vector3();
  for(let i=0;i<2600;){
    const y=.02+.98*random(),a=random()*2*Math.PI,r=Math.sqrt(1-y*y);direction.set(Math.sin(a)*r,y,-Math.cos(a)*r);
    const band=Math.exp(-((direction.dot(pole)/.16)**2));if(random()>.34+.66*band)continue;
    i++;const size=Math.pow(random(),8),low=T.MathUtils.smoothstep(y,.03,.22),tone=random();
    // The strongest of the bright ones stay clear of the road, where targets come from.
    const lane=1-.65*T.MathUtils.smoothstep(-direction.z,.93,.985)*(1-T.MathUtils.smoothstep(y,.2,.35));
    const last=T.MathUtils.smoothstep(direction.x,.45,.8)*T.MathUtils.smoothstep(y,.18,.45)*(size>.25?1:0);
    for(const side of y<.60?[1,-1]:[1]){position.push(direction.x*600,direction.y*side,direction.z*600);look.push(size,low*lane*(.30+.70*size+.25*random()),tone,last*side);}
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));geometry.setAttribute('look',new T.Float32BufferAttribute(look,4));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,defines:{AUTHORED_NIGHT:1},uniforms:{time:clock.time},
    vertexShader:`attribute vec4 look;uniform float time,landscapeAmount;varying vec3 tint;varying float soft;const float WATER=${WATER.toFixed(2)};${imageDepthGLSL}
      void main(){
        vec3 d=vec3(position.x/600.,position.y,position.z/600.);
        float shown=landscapeAmount>.5?look.y:look.w>0.?look.w*.20:0.,size=mix(1.7,4.0,look.x);
        if(position.y<0.){ // In the water: deeper, softer, and lost where the crust breaks through.
          gl_Position=onWater(cameraPosition+d*600.,-.000004);
          shown*=.62*pow(1.+d.y,3.)*smoothstep(.0,.03,-d.y);size*=1.12;
        }else{gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d*600.,1.);gl_Position.z=gl_Position.w*.99999;}
        // Twinkle is a slow breath of a few percent.
        shown*=1.+.12*sin(time*(.7+look.z)+look.z*60.);
        tint=mix(vec3(1.,.80,.60),vec3(.70,.83,1.),smoothstep(.12,.45,look.z))*shown;soft=size;
        gl_PointSize=size;if(shown<.004)gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`varying vec3 tint;varying float soft;void main(){
      float d=length(gl_PointCoord-.5)*2.,core=exp(-d*d*3.6)*(1.-smoothstep(.75,1.,d));gl_FragColor=vec4(tint*core*1.15,1.);${finish}}`});
  const object=new T.Points(geometry,material);object.name='lake-stars';object.frustumCulled=false;object.renderOrder=5;
  return {object,additiveMeshes:[object]};
}
