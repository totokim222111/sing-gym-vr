import * as T from 'three';
import {finish} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {lightGLSL,type Daylight} from './light';
import {FIRST,GALLERY,TERRACE} from './plan';

/** Balustrades of the gallery and the terrace: clear sheets that show by their edges and what they mirror. */
export function glass(light:Daylight){
  const pos:number[]=[],uv:number[]=[],nor:number[]=[];
  const pane=(x:number,z0:number,z1:number,y0:number,y1:number,n:number)=>{
    const l=z0-z1,q=[[x,y0,z0,0,0],[x,y0,z1,l,0],[x,y1,z1,l,1],[x,y1,z0,0,1]];
    for(const i of [0,1,2,0,2,3]){pos.push(q[i][0],q[i][1],q[i][2]);uv.push(q[i][3],q[i][4]);nor.push(n,0,0);}
  };
  const y=GALLERY.floor;for(let z=17;z>GALLERY.end;z-=12)pane(GALLERY.edge+.05,z,Math.max(z-12,GALLERY.end),y+.10,y+1.02,-1);
  for(let z=17;z>-88;z-=15)pane(TERRACE.edge+.04,z,z-15,TERRACE.y+.14,TERRACE.y+1.08,1);void FIRST;
  const geometry=new T.BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['normal',nor,3],['uv',uv,2]] as const)geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},uniforms:light.uniforms,
    vertexShader:`varying vec3 vWorld,vNormal;varying vec2 chart;void main(){vWorld=position;vNormal=normal;chart=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec2 chart;${windowFilterGLSL}${lightGLSL}
      void main(){
        vec3 v=normalize(cameraPosition-vWorld),r=reflect(-v,vNormal);float graze=pow(1.-abs(v.x),4.);
        bool outside=vWorld.x<-12.;
        vec3 c=outside?mix(low,high,.3)*.9:room(vWorld,r,.02);
        float gap=boxLine(chart.x/1.5,fwidth(chart.x)/1.5,.0,.008),top=smoothstep(.97,.99,chart.y);
        float a=.07+.42*graze;c=mix(c,vec3(.30,.40,.40)*mix(1.,.10,night),.35);
        a=mix(a,.55,top*.8);a*=1.-gap;
        gl_FragColor=vec4(aerial(c,vWorld),a);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='balustrade-glass';object.renderOrder=5;
  return {object};
}
