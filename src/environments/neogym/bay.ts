import * as T from 'three';
import {finish} from '../kit';
import {lightGLSL,type Daylight} from './light';
import {HALL,PENDANT} from './plan';

/** Chart of the painted bay: degrees of bearing and of elevation (tools/gen/env/neogym/prepare-hall.py). */
const LEFT=-152,RIGHT=12,LOW=-7,HIGH=37,WATER=-6.4;
const f=(n:number)=>n.toFixed(4);

/** City, bridge, sky and water outside, drawn only where the glass leaves them open. */
export function bay(light:Daylight){
  const pos:number[]=[],R=420,turn=(d:number)=>d*Math.PI/180;
  const p=(a:number,e:number)=>[R*Math.sin(turn(a)),R*Math.tan(turn(e)),-R*Math.cos(turn(a))];
  for(let a=-164;a<14;a+=8)for(const [e0,e1] of [[-32,0],[0,30],[30,58]]){const q=[p(a,e0),p(a+8,e0),p(a+8,e1),p(a,e1)];for(const i of [0,1,2,0,2,3])pos.push(...q[i]);}
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  const material=new T.ShaderMaterial({depthWrite:false,side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,plate:{value:light.bay},surface:{value:light.surface}},
    vertexShader:`varying vec3 vWorld;void main(){vWorld=position+vec3(cameraPosition.x,0.,cameraPosition.z);gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate,surface;
      float boxLine(float a,float b,float c,float d){return 0.;}${lightGLSL}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        float azimuth=degrees(atan(ray.x,-ray.z)),up=degrees(asin(clamp(ray.y,-1.,1.)));
        vec2 uv=vec2((azimuth-(${f(LEFT)}))/${f(RIGHT-LEFT)},(up-(${f(LOW)}))/${f(HIGH-LOW)});
        vec2 dx=dFdx(uv),dy=dFdy(uv);float sea=1.-smoothstep(-.10,.0,up),swell=0.;
        if(up<0.){ // Slow swell carries the painted ripples and breaks the lights standing on the water.
          vec2 w=cameraPosition.xz+ray.xz*min(900.,(cameraPosition.y-(${f(WATER)}))/max(.004,-ray.y));
          swell=(texture2D(surface,w*vec2(.021,.034)+vec2(.003,.006)*time).r+texture2D(surface,w*vec2(.008,.013)-vec2(.002,.003)*time).r-1.04);
          swell*=smoothstep(-.35,-3.2,up);
          uv+=vec2(swell*.0016,swell*.010);
        }
        vec3 c=textureGrad(plate,clamp(uv,vec2(.002),vec2(.998)),dx,dy).rgb;
        vec3 top=mix(vec3(.0900,.2850,.6700),vec3(.0016,.0100,.0440),night);
        c=mix(c,top,smoothstep(33.,38.,up));
        c*=1.+swell*sea*.55;
        float s=max(0.,dot(ray,keyDir));
        if(night<.5){
          // Morning haze lifts the distance, most of all under the sun.
          float beam=pow(max(0.,dot(normalize(ray.xz),normalize(keyDir.xz))),6.);
          c=mix(c*1.12,vec3(.80,.72,.60),.10+.16*beam*exp(-abs(up)*.06));
          c+=vec3(1.,.78,.50)*(.16*pow(s,14.)+.55*pow(s,160.)+2.2*smoothstep(.99985,.99996,s));
          c+=vec3(1.,.82,.56)*beam*sea*max(0.,swell-.02)*1.6;
          // Through the end window everything stands in calm haze: targets appear in front of it.
          c=mix(c,vec3(.40,.40,.385),.32*smoothstep(-13.,-7.,azimuth));c*=1.-.30*smoothstep(-13.,-7.,azimuth);
        }else{
          c*=1.-.30*smoothstep(-13.,-7.,azimuth);
          c+=vec3(.05,.065,.09)*pow(s,40.);
          // The panes return the lamps of the hall.
          if(ray.x<-.05){
            float t=(${f(HALL.left)}-cameraPosition.x)/ray.x;vec3 q=cameraPosition+ray*t;
            for(int i=0;i<2;i++){
              float far=${f(-HALL.left)}*1.+(i==0?${f(-PENDANT.x)}:${f(PENDANT.x)}),k=(${f(HALL.left)}-far-cameraPosition.x)/ray.x;vec3 h=cameraPosition+ray*k;
              float w=.05+.002*k,mid=floor(h.z/6.+.5)*6.,on=clamp((1.75-abs(h.z-mid))/w+.5,0.,1.)*(1.-step(.5,fract(mid/12.+.25)));
              c+=vec3(1.,.70,.40)*clamp((.05-abs(h.y-(${f(PENDANT.y)})))/w+.5,0.,1.)*min(1.,.1/w)*on*.24*step(-86.,h.z)*step(h.z,16.);
            }
            c+=vec3(.017,.012,.007)*smoothstep(4.,-1.,q.y);
          }
        }
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Group(),view=new T.Mesh(geometry,material);view.name='bay-and-city';view.renderOrder=4;view.frustumCulled=false;object.add(view,sails(light));
  return {object,ready:light.ready,mood:light.mood};
}

/** Yachts tacking across the bay; one mesh, each vertex knows its boat. */
function sails(light:Daylight){
  const pos:number[]=[],tone:number[]=[],boat:number[]=[];
  // Bearing and distance, size, heading, drift.
  const fleet=[[-96,150,1,.35,1.1],[-78,235,1.15,.9,.8],[-118,190,1,-.6,.9],[-50,265,1.1,.5,.7],[-131,130,.8,.2,1.],[-66,380,1.3,-.4,.6],[-37,330,1.2,.7,.6]];
  for(const [a,d,s,yaw,drift] of fleet){
    const x=d*Math.sin(a*Math.PI/180),z=-d*Math.cos(a*Math.PI/180),c=Math.cos(yaw),q=Math.sin(yaw);
    const tri=(p:number[][],t:number)=>{for(const [u,v,w] of p){pos.push(x+u*c*s+w*q*s,WATER+v*s,z-u*q*s+w*c*s);tone.push(t);boat.push(x,z,drift);}};
    const belly=(u:number,v:number)=>.75*Math.sin(Math.PI*Math.min(1,v/10))*(u>0?.6:1);
    // Mainsail and jib in two panels each, then the hull and what the water keeps of the sails.
    const main=[[.15,1.3],[-3.5,1.4],[-2.5,5.2],[.12,5.6],[-.55,9.4],[.1,10.6]].map(([u,v])=>[u,v,belly(u,v)]);
    tri([main[0],main[1],main[2]],1);tri([main[0],main[2],main[3]],1);tri([main[3],main[2],main[4]],.96);tri([main[3],main[4],main[5]],.96);
    const jib=[[3.3,.9],[.5,1.2],[.45,4.6],[1.75,5.0],[.35,8.8]].map(([u,v])=>[u,v,belly(1,v)*1.2]);
    tri([jib[0],jib[1],jib[2]],.88);tri([jib[0],jib[2],jib[3]],.88);tri([jib[3],jib[2],jib[4]],.86);
    tri([[-3.9,.95,0],[-3.4,0,0],[3.0,0,0]],.32);tri([[-3.9,.95,0],[3.0,0,0],[4.2,1.05,0]],.36);
    tri([[-3.2,-.1,0],[3.2,-.1,0],[.1,-7.5,0]],-1);
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['tone',tone,1],['boat',boat,3]] as const)geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
  const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,defines:{AUTHORED_NIGHT:1},uniforms:light.uniforms,
    vertexShader:`attribute float tone;attribute vec3 boat;uniform float time,night;varying float shade,deep;varying float far;
      void main(){float id=boat.x*.13+boat.y*.07;shade=tone;vec3 p=position-vec3(boat.x,${f(WATER)},boat.y);deep=max(0.,-p.y);
        float heel=.10+.025*sin(time*.5+id);p.z+=p.y*heel;
        vec2 way=normalize(vec2(-boat.y,boat.x));vec3 at=vec3(boat.x,${f(WATER)}+.12*sin(time*.7+id),boat.y);at.xz+=way*(mod(time*boat.z*.55+id*9.,60.)-30.);
        if(tone<-.5)p.x+=.25*sin(p.y*2.6+time*1.7);far=length(boat.xy);gl_Position=projectionMatrix*viewMatrix*vec4(at+p*(1.-night),1.);}`,
    fragmentShader:`varying float shade,deep,far;uniform float night;uniform vec3 low;void main(){
      vec3 c=mix(vec3(.90,.86,.78)*max(0.,shade),vec3(.66,.72,.74),clamp(far*.0016,0.,.6));float a=1.;
      if(shade<0.){c=vec3(.70,.72,.70);a=.34*(1.-deep/7.5);}
      gl_FragColor=vec4(c,a);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='bay-yachts';object.renderOrder=4.2;object.frustumCulled=false;return object;
}
