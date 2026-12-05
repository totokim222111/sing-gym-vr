import * as T from 'three';
import {lightingUniforms,lookFinish,lookNormalGLSL} from '../../render/sceneLook';
import {pbrGLSL} from '../../render/pbr';

export const HAZARD_CORE='#ff5bd6',HAZARD_EDGE='#b44cff';
export const hazardUniforms=()=>({hazardCore:{value:new T.Color(HAZARD_CORE)},hazardEdge:{value:new T.Color(HAZARD_EDGE)}});
export const hazardGLSL='uniform vec3 hazardCore,hazardEdge;';
export const backedLightGLSL=`
  vec4 backedLight(vec3 light,float emission,float backing){
    vec3 glow=linearToOutputTexel(vec4(light,1.)).rgb*emission;
    return vec4(glow+vec3(.047,.019,.078)*backing,backing);
  }
`;

export function emitterMaterial(lighting:ReturnType<typeof lightingUniforms>){
  return new T.ShaderMaterial({uniforms:{...lighting,...hazardUniforms()},
    vertexShader:`${lookNormalGLSL}
      attribute float finish; varying vec3 N,P,local;varying float land;
      void main(){mat4 m=modelMatrix*instanceMatrix;vec4 p=m*vec4(position,1.);
        N=lookNormal(mat3(m),normal);P=p.xyz;local=position;land=finish;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`${pbrGLSL} ${hazardGLSL}
      varying vec3 N,P,local;varying float land;
      void main(){vec3 n=normalize(N),v=normalize(cameraPosition-P);
        vec3 base=mix(vec3(.068,.086,.12),vec3(.34,.40,.46),land);
        vec3 c=surfaceLight(base,n,v,.96,mix(.39,.27,land),.92)+base*(.065+.13*land);
        float inset=abs(abs(local.y)-.35),aa=max(.0001,fwidth(local.y));
        float inlay=(1.-smoothstep(.012,.012+aa,inset))*(1.-smoothstep(.03,.12,aa));
        c=mix(c,hazardEdge*.62,inlay);
        gl_FragColor=vec4(c,1.);${lookFinish}}`});
}

export function fieldMaterial(kind:'beam'|'wall'|'roof'|'foot',clock:{value:number},contrast:{value:number}){
  return new T.ShaderMaterial({uniforms:{clock,contrast,...hazardUniforms()},
    transparent:true,premultipliedAlpha:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute float bladeAlpha;varying vec2 st;varying float strength,dist,depthMetres;
      void main(){st=uv;strength=bladeAlpha;depthMetres=position.z*length(instanceMatrix[2].xyz);vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
        dist=-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`${hazardGLSL}${backedLightGLSL}
      uniform float clock,contrast;varying vec2 st;varying float strength,dist,depthMetres;
      void main(){
        float phase=${kind==='beam'?'st.x*1.35-clock*.34':`st.x*3.5+st.y*${kind==='wall'?'4.':'1.'}+${kind==='roof'?'depthMetres*.65':'0.'}-clock*.46`};
        float pattern=.5+.5*cos(6.283*phase)*(1.-smoothstep(.13,.50,fwidth(phase)));
        float core,body,halo;
        float whiteHot=0.;
        ${kind==='beam'?`
          float section=st.y-.24;
          float d=abs(section),aa=.5*fwidth(section);
          core=1.-smoothstep(.060,.137+aa,d);
          body=1.-smoothstep(.23,.68,d);
          halo=(1.-smoothstep(.10,.64,d))*(.60+.40*pattern);
          whiteHot=core*.77;
        `:kind==='wall'?`
          float rim=min(min(st.x,1.-st.x),2.*min(st.y,1.-st.y));
          core=1.-smoothstep(.014,.054,rim);body=.73+.17*pattern;halo=exp(-7.*rim);
          // Exit chevrons point across the bright jamb into the open lane.
          float y=st.y-.48;
          float mark=st.x-.20-abs(y)*1.7;
          float aa=fwidth(mark),tipAA=fwidth(y);
          float ends=1.-smoothstep(.108-tipAA*.5,.116+tipAA*.5,abs(y));
          float chevron=(1.-smoothstep(.036,.072+aa*.5,abs(mark)))*ends;
          whiteHot=(1.-smoothstep(.019,.039+aa*.45,abs(mark)))*ends;
          core=max(core,chevron);
          halo=max(halo,.48*chevron);
        `:kind==='roof'?`
          float rim=min(st.x,1.-st.x);
          core=.4*exp(-rim*29.);body=.38+.19*pattern;halo=.15;
        `:`
          vec2 p=st*2.-1.;
          body=exp(-3.*dot(p,p))*(1.-smoothstep(.73,1.,max(abs(p.x),abs(p.y))));
          core=0.;halo=body*.8;
        `}
        float fade=strength*smoothstep(.12,.48,dist);
        float backing=(.41+.27*contrast)*body;
        vec3 light=mix(hazardEdge,hazardCore,clamp(.23+core+.23*pattern,0.,1.));
        light=mix(light,vec3(1.,.94,.99),whiteHot);
        ${kind==='foot'?`
          float coverage=fade*body*.48;
          gl_FragColor=vec4(linearToOutputTexel(vec4(light,1.)).rgb*coverage,coverage);
        `:`
          gl_FragColor=backedLight(light,fade*(.29*body+.53*core+.19*halo),fade*backing);
        `}
      }`});
}

