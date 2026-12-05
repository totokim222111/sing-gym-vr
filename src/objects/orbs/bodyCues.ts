import * as T from 'three';
import {backedLightGLSL,hazardUniforms,hazardGLSL} from './bodyMaterial';

// Both the approaching guard and its floor projection use the same clenched
// hand silhouette. Positive local X points towards the little finger.
const strokes=`
  float segment(vec2 p,vec2 a,vec2 b){
    vec2 v=b-a;
    return length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.));
  }
  float roundedBox(vec2 p,vec2 halfSize,float radius){
    vec2 q=abs(p)-halfSize+radius;
    return length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
  }
  float fistShape(vec2 p){
    float palm=roundedBox(p-vec2(.001,.009),vec2(.065,.058),.023);
    for(int i=0;i<4;i++){
      float k=float(i);
      vec2 centre=vec2(-.048+k*.032,.065-.005*abs(k-1.)-.004*k);
      palm=min(palm,roundedBox(p-centre,vec2(.0178,.025),.012));
    }
    float thumb=segment(p,vec2(-.068,.010),vec2(-.046,.038))-.024;
    float cuff=roundedBox(p-vec2(.005,-.065),vec2(.048,.021),.008);
    return min(min(palm,thumb),cuff);
  }
  float fistDetail(vec2 p){
    float joint=segment(p,vec2(-.069,.014),vec2(-.041,.042));
    float strap=segment(p,vec2(-.038,-.045),vec2(.047,-.045));
    float fingers=10.;
    for(int i=0;i<3;i++){
      float x=-.032+float(i)*.032;
      fingers=min(fingers,segment(p,vec2(x,.056),vec2(x,.066-.004*float(i))));
    }
    return min(joint,min(strap,fingers))+.002;
  }
  float fistPair(vec2 p){
    p.x=abs(p.x)-.11;
    return min(abs(fistShape(p)),fistDetail(p));
  }
`;

export function guardMaterial(pulse:{value:number}){
  return new T.ShaderMaterial({uniforms:{pulse,...hazardUniforms()},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:`attribute float bladeAlpha;varying vec2 p;varying float depth,appearance;
      void main(){vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
        p=position.xy;depth=-mv.z;appearance=bladeAlpha;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`${hazardGLSL}${strokes}
      uniform float pulse;varying vec2 p;varying float depth,appearance;
      void main(){
        // Twin tapered bevels meet behind a pair of upright knuckles.
        vec2 q=vec2(abs(p.x),abs(p.y));
        vec2 end=vec2(.49,.32),axis=normalize(end);
        float along=dot(q,axis),t=clamp(along/length(end),0.,1.);
        float d=abs(dot(q,vec2(-axis.y,axis.x)));
        float aa=max(.0005,fwidth(d)),taper=1.-smoothstep(.58,1.,t);
        float stop=1.-smoothstep(length(end)-aa,length(end)+aa,along);
        float edge=stop*(1.-smoothstep(-aa,aa,d-max(.010*taper,1.55*aa)));
        float glow=stop*exp2(-pow(d/max(.036*taper,2.9*aa),2.));
        vec2 fist=vec2(abs(p.x)-.11,p.y)/1.13;
        float silhouette=fistShape(fist),pixel=max(.001,fwidth(silhouette));
        float fill=1.-smoothstep(-pixel*.5,pixel*.5,silhouette);
        float ink=1.-smoothstep(.003,.005+pixel*.5,abs(silhouette));
        float joints=fistDetail(fist);
        float detail=(1.-smoothstep(.002,.004+fwidth(joints)*.55,joints))*fill;
        // A socket keeps the diagonal behind the icon out of its silhouette.
        float behind=smoothstep(.008,.035,silhouette)*smoothstep(.32,.80,depth);
        float aura=exp2(-pow(silhouette/max(.015,pixel*1.2),2.));
        float nearFade=smoothstep(.10,.26,depth);
        vec3 rgb=behind*(hazardEdge*glow*.70+hazardCore*edge)
                +hazardEdge*aura*.19+hazardCore*fill*(.52-.34*detail)
                +mix(hazardCore,vec3(1.,.87,.97),.73)*ink*(.92+.08*pulse);
        float coverage=max(behind*max(glow,edge),max(max(ink,fill*.52),aura*.45));
        float alpha=coverage*nearFade*appearance;
        if(alpha<.005)discard;
        gl_FragColor=vec4(rgb/max(.001,coverage),alpha);
        #include <colorspace_fragment>
      }`});
}

export const floorGlyph={line:0,squat:1,weave:2,step:3,guard:4};

export function floorCueMaterial(contrast:{value:number}){
  return new T.ShaderMaterial({uniforms:{contrast,...hazardUniforms()},transparent:true,premultipliedAlpha:true,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
    vertexShader:`attribute vec3 floorCue;varying vec2 p;varying vec3 cue;
      void main(){p=uv-.5;cue=floorCue;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`${hazardGLSL}${strokes}
      ${backedLightGLSL}
      uniform float contrast;varying vec2 p;varying vec3 cue;
      void main(){
        vec2 q=vec2(p.x*cue.y,p.y);float d=1.,w=.018;
        if(cue.x<.5){d=0.;}
        else if(cue.x<1.5){
          d=min(segment(q,vec2(0.,.32),vec2(0.,-.16)),
                segment(vec2(abs(q.x),q.y),vec2(0.,-.17),vec2(.20,.025)));
          d=min(d,segment(q,vec2(-.15,-.29),vec2(.15,-.29))+.006);
        }else if(cue.x<2.5){
          // One diagonal path from the low side to the open side.
          d=segment(q,vec2(-.30,.23),vec2(.30,-.20));
          d=min(d,segment(q,vec2(.30,-.20),vec2(.08,-.17)));
          d=min(d,segment(q,vec2(.30,-.20),vec2(.24,.015)));
        }else if(cue.x<3.5){
          d=min(segment(q,vec2(-.30,0.),vec2(.30,0.)),
                segment(vec2(q.x,abs(q.y)),vec2(.30,0.),vec2(.10,.19)));
        }else{d=fistPair(q*.57)/.57;w=.012;}
        float aa=max(.001,fwidth(d)),core=1.-smoothstep(w-aa,w+aa,d);
        float glow=exp2(-pow(d/(w*2.6),2.));
        float daylight=cue.x>.5?contrast:0.;
        float outline=daylight*(1.-smoothstep(w+.32*aa,w+max(.020,1.8*aa),d));
        float backing=.94*outline*cue.z;
        float alpha=(.73*core+.22*glow)*(1.-.86*outline*(1.-core))*cue.z;
        if(max(alpha,backing)<.005)discard;
        vec3 ink=cue.x>3.5?mix(hazardCore,vec3(1.,.86,.96),.65):hazardCore*(1.+.22*daylight);
        gl_FragColor=backedLight(mix(hazardEdge,ink,core),alpha,backing);
        gl_FragColor.a=max(backing,alpha);
      }`});
}
