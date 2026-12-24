import * as T from 'three';
import {finish} from '../kit';
import {lightGLSL,plateGLSL,type Daylight} from './light';

/** Water that stopped in the air, the pool under it and the bulbs of the hourglass. It shows the painted
 * sky bent and turned over, as thick clear water does, so no copy of the picture is needed. */
export function glassWork(light:Daylight){
  const uniforms={...light.uniforms,plate:{value:light.plate}};
  const clear=new T.ShaderMaterial({transparent:true,depthWrite:false,defines:{AUTHORED_NIGHT:1},uniforms,
    vertexShader:`attribute vec4 color,_bake,_kind;varying vec3 vWorld,vNormal;varying vec4 traced;varying vec2 chart;flat varying float kind;uniform float night;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormal=normal;kind=_kind.x;chart=uv*.005;
        traced=vec4(mix(_bake.x,_bake.y,night),_bake.z*_bake.z*2.,_bake.w,color.a);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld,vNormal;varying vec4 traced;varying vec2 chart;flat varying float kind;${lightGLSL}${plateGLSL}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);if(!gl_FrontFacing)n=-n;
        bool pool=traced.z<.05,bulb=kind>12.5;
        if(pool)n=normalize(vec3(.030*sin(chart.x*3.+chart.y*7.)+.02*sin(vWorld.x*23.),1.,.030*cos(chart.x*4.-chart.y*5.)+.02*sin(vWorld.z*19.+vWorld.x*7.)));
        else if(!bulb)n=normalize(n+.22*vec3(sin(chart.x*31.+chart.y*6.),.5*sin(chart.y*17.),cos(chart.x*27.-chart.y*8.)));
        float nv=max(0.,dot(n,v)),edge=pow(1.-nv,pool?4.:bulb?2.6:1.7);
        vec3 r=reflect(-v,n);r.y=pool?abs(r.y):r.y;
        // Thick water throws the ray over: bright sky shows below, dark ground above.
        vec3 through=normalize(-v*.8-n*1.1);
        vec3 bent=pool?r:bulb?r:mix(through,r,edge);
        vec3 seen=skyAt(normalize(bent),pool?1.5:2.5);if(bent.y>.68)seen=skyUp*.8;
        if(bent.y<-.22&&!pool)seen=mix(bounce*.9,skySide*.35,.4);
        float open=traced.x;vec3 h=normalize(v+discDir);
        float spark=pow(max(0.,dot(n,h)),pool?420.:120.),glint=pow(max(0.,dot(-v,discDir)),6.);
        vec3 c=seen*(pool?.92:1.05);
        c+=keyLight*open*(spark*(pool?1.6:1.5)+(pool||bulb?0.:.12+.55*glint*(.25+.75*edge)));
        c+=LAMPLIGHT*lamp*traced.y*(.10+.5*edge)*(pool?.4:1.);
        vec3 bed=vec3(.060,.078,.058)*(fill(vec3(0.,1.,0.))*traced.w+keyLight*open*.5);
        float a=pool?1.:bulb?.07+.70*edge+.7*spark*open:clamp(.34+.62*edge+.5*spark*open,0.,.95);
        if(pool)c=mix(bed,c,.06+.94*edge);
        gl_FragColor=vec4(aerial(roll(c),vWorld),a);${finish}}`});
  const [water,bulbs]=['clockwork-water','clockwork-bulbs'].map(name=>{const mesh=new T.Mesh(new T.BufferGeometry(),clear);mesh.name=name;mesh.renderOrder=5;mesh.visible=false;return mesh;});
  // Loose drops: one round point each, shaded as a small ball of water.
  const drops=new T.Points(new T.BufferGeometry(),new T.ShaderMaterial({transparent:true,depthWrite:false,defines:{AUTHORED_NIGHT:1},uniforms,
    vertexShader:`varying vec3 vWorld;varying float size;void main(){vec4 view=modelViewMatrix*vec4(position,1.);vWorld=(modelMatrix*vec4(position,1.)).xyz;
      // Radius in pixels from the lens itself; a drop never shrinks to a flickering dot.
      float r=uv.x*.00005*1.25;gl_Position=projectionMatrix*view;size=r*projectionMatrix[1][1]*tall/gl_Position.w;gl_PointSize=max(size,2.2);}`.replace('varying float size;','varying float size;uniform float tall;'),
    fragmentShader:`varying vec3 vWorld;varying float size;${lightGLSL}${plateGLSL}
      void main(){
        vec2 q=vec2(gl_PointCoord.x*2.-1.,1.-gl_PointCoord.y*2.);float d=dot(q,q);if(d>1.)discard;
        vec3 v=normalize(cameraPosition-vWorld),side=normalize(vec3(v.z,0.,-v.x)),up=cross(v,side);
        vec3 n=side*q.x+up*q.y+v*sqrt(1.-d);
        // The world stands on its head in a drop.
        vec3 bent=normalize(-v-side*q.x*1.25-up*q.y*1.25);
        vec3 c=skyAt(normalize(vec3(bent.x,max(-.18,bent.y),bent.z)),2.)*mix(1.25,.72,smoothstep(.55,1.,d))*mix(.55,1.,smoothstep(-.30,-.02,bent.y));
        float spark=pow(max(0.,dot(n,normalize(v+discDir))),60.),back=pow(max(0.,dot(-v,discDir)),4.);
        c+=keyLight*(spark*1.3+back*.42)+vec3(.55,.68,.85)*spark*night*.8;
        gl_FragColor=vec4(aerial(roll(c),vWorld),mix(.70,.92,smoothstep(.10,.75,d))*(1.-smoothstep(.80,1.,d))*min(1.,size*size/4.8));${finish}}`}));
  drops.name='clockwork-drops';drops.renderOrder=5;drops.visible=false;
  const tall={value:900};(drops.material as T.ShaderMaterial).uniforms={...uniforms,tall};
  drops.onBeforeRender=renderer=>{
    const target=renderer.getRenderTarget();
    tall.value=target?target.height:renderer.domElement.height;
  };
  return {water,bulbs,drops,fill(glass:T.Mesh,hourglass:T.Mesh,loose:T.Mesh){
    for(const [to,from] of [[water,glass],[bulbs,hourglass],[drops,loose]] as const){
      to.geometry.copy(from.geometry);if(to===drops)to.geometry.setIndex(null);to.geometry.computeBoundingSphere();
      from.matrixWorld.decompose(to.position,to.quaternion,to.scale);to.visible=true;
    }
  }};
}
