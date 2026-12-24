import * as T from 'three';
import {finish,type EnvironmentPart,type Motion} from '../kit';
import {DOME,FLOOR,f,mirrorGLSL,plan,seaUniforms,waterGLSL,type Grain,type Mirror} from './light';

/** Inner face of every pane. uv runs over one pane, so seams, streaks and beads know where the frame is. */
function panes(){
  const p:number[]=[],n:number[]=[],uv:number[]=[],size:number[]=[],index:number[]=[];
  const pane=(at:(u:number,v:number)=>[number,number,number],normal:(q:[number,number,number])=>[number,number,number],nu:number,nv:number,w:number,h:number)=>{
    const o=p.length/3;for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const q=at(i/nu,j/nv);p.push(...q);n.push(...normal(q));uv.push(i/nu,j/nv);size.push(w,h);}
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=o+j*(nu+1)+i;index.push(a,a+1,a+nu+1,a+1,a+nu+2,a+nu+1);}
  };
  const {ribs,rings}=plan.dome,step=2*Math.PI/ribs,rad=Math.PI/180,R=DOME-.03;
  const bands=[1,...rings,88];
  for(let i=0;i<ribs;i++)for(let j=0;j+1<bands.length;j++){
    if(j===0&&(i===0||i===ribs-1||i===ribs/2||i===ribs/2-1))continue; // Tunnel mouth and pressure door.
    const a=i*step,lo=bands[j]*rad,hi=bands[j+1]*rad;
    pane((u,v)=>{const e=lo+(hi-lo)*v,q=a+step*u;return [R*Math.cos(e)*Math.sin(q),R*Math.sin(e),-R*Math.cos(e)*Math.cos(q)];},q=>[-q[0]/R,-q[1]/R,-q[2]/R],3,3,R*step*Math.cos((lo+hi)/2),R*(hi-lo));
  }
  const {half,spring,first,to}=plan.tunnel,H=half-.02,cuts=[-10.2,first];for(let z=first-plan.tunnel.step;z>to+6;z-=plan.tunnel.step)cuts.push(z);cuts.push(to);
  const arc=[0,38,90,142,180];
  for(let k=0;k+1<cuts.length;k++)for(let j=0;j<4;j++){
    const a=arc[j]*rad,b=arc[j+1]*rad,z=cuts[k],d=cuts[k+1]-z;
    pane((u,v)=>{const e=a+(b-a)*u;return [H*Math.cos(e),spring+H*Math.sin(e),z+d*v];},q=>[-q[0]/H,(spring-q[1])/H,0],k<3?4:3,1,H*(b-a),-d);
  }
  for(const s of [-1,1])for(let k=0;k+1<cuts.length;k++){const z=cuts[k],d=cuts[k+1]-z;pane((u,v)=>[s*H,FLOOR+.3+(spring-FLOOR-.3)*(s>0?u:1-u),z+d*v],()=>[-s,0,0],1,1,spring-FLOOR-.3,-d);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('size',new T.Float32BufferAttribute(size,2));g.setIndex(index);return g;
}
export function glazing(clock:Motion,grain:Grain,mirror:Mirror):EnvironmentPart{
  const object=new T.Mesh(panes(),new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    uniforms:{...seaUniforms(clock,grain),mirror:mirror.map,hasMirror:mirror.on},
    vertexShader:`attribute vec2 size;varying vec3 vWorld,vNormal;varying vec2 chart,edge;void main(){vWorld=position;vNormal=normal;chart=uv*size;edge=size;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec2 chart,edge;uniform sampler2D surface;
      ${waterGLSL}${mirrorGLSL}
      void main(){
        vec3 n=normalize(vNormal),d=vWorld-cameraPosition;float range=length(d);vec3 v=d/range;
        vec2 rim=min(chart,edge-chart);float seam=min(rim.x,rim.y),face=abs(dot(n,v));
        // Thick glass: bright at a glance, a second, fainter picture from its outer side.
        float fres=.032+.62*pow(1.-face,4.2);vec3 ray=reflect(v,n);bool dome=vWorld.z>-10.1;
        vec3 seen=dome&&hasMirror>.5?mirrorRow(mirrorUV(insideDome(vWorld*.98,ray)),0.):water(ray)*1.3;
        // Dried runs hang from the seams; fine beads sit low on each pane.
        float lane=chart.x*4.7+1.9*sin(chart.x*2.3+floor(vWorld.x*.21)*2.),run=pow(.5+.5*sin(lane),7.)+.6*pow(.5+.5*sin(lane*2.37+1.),9.);
        float streak=run*(.35+.65*smoothstep(.1,.9,sin(chart.y*1.3+lane*.6)*.5+.5)),near=1.-smoothstep(9.,15.,range);
        float fog=exp(-seam*7.5)*.55+exp(-rim.y*3.2)*step(chart.y,edge.y*.5)*.30;
        float bead=smoothstep(.80,.93,texture2D(surface,chart*1.45).g)*fog*near;
        float film=(fog*.085+streak*.011*(1.-.5*face)+bead*.16);
        vec3 lit=water(vec3(v.x,.45,v.z))*1.5+vec3(.03,.05,.05);
        float fade=1.-.75*smoothstep(16.,60.,range);
        float cover=(.030+film*.8)*fade; // The pane itself swallows a little light.
        gl_FragColor=vec4((seen*fres+lit*film)*fade,cover);${finish}
      }`}));
  object.name='laminated-tunnel-glass';object.renderOrder=6;return {object};
}
