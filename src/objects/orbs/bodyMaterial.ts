import * as T from 'three';
import {STEP_WALL_HEIGHT,STEP_WALL_WIDTH} from '../../game/bodyJudge';
import {lookFinish} from '../../render/sceneLook';

// Premultiplied RGB carries the light while alpha dims scenery under the dark ink.
// With zero backing this gives the same additive glow as the original blend.
export const backedLightGLSL=`
  vec4 backedLight(vec3 light,float emission,float backing){
    vec3 glow=linearToOutputTexel(vec4(light,1.)).rgb*emission;
    return vec4(glow+vec3(.047,.019,.078)*backing,backing);
  }
`;

export function stepWallMaterial(clock:{value:number},eyeZ:{value:number},contrast:{value:number}){
  return new T.ShaderMaterial({transparent:true,premultipliedAlpha:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{clock,eyeZ,contrast},
    defines:{WALL_HEIGHT:STEP_WALL_HEIGHT.toFixed(3),WALL_WIDTH:STEP_WALL_WIDTH.toFixed(3)},
    vertexShader:`attribute float bladeAlpha;varying vec2 wall;varying float distance,appearance;
      uniform float eyeZ;
      void main(){vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
        wall=position.xy;distance=eyeZ-world.z;appearance=bladeAlpha;
        gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`${backedLightGLSL}
      uniform float clock,contrast;varying vec2 wall;varying float distance,appearance;
      void main(){
        float x=wall.x,y=wall.y,height=min(y,WALL_HEIGHT-y);
        float end=smoothstep(0.,.085,height);
        float pixel=max(.0006,length(vec2(dFdx(x),dFdy(x))));
        float width=max(.009,1.65*pixel)*mix(.3,1.,end);
        float d=abs(x);
        float core=(1.-smoothstep(width-.55*pixel,width+.55*pixel,d))*end;
        float edge=(1.-smoothstep(width+.85*pixel,width+max(.016,2.45*pixel),d))*end;
        float halo=exp2(-d*d/max(.0012,12.*pixel*pixel))*end;

        // Soft outer falloff leaves the edge that borders the safe lane sharp.
        float sheet=smoothstep(0.,.024,x)*(1.-smoothstep(.10,WALL_WIDTH,x))*end;
        float column=x*13.;
        float filament=1.-smoothstep(.035,.115+min(.15,fwidth(column)),abs(fract(column)-.5));
        float phase=fract(y*.79-clock*.29+floor(column)*.382);
        float run=smoothstep(.05,.24,phase)*(1.-smoothstep(.35,.72,phase));
        float trail=sheet*filament*run;

        float fade=appearance*smoothstep(.09,.23,distance);
        float emission=max(core,halo*.56*(1.-.88*contrast*edge*(1.-core)))+.16*sheet+.37*trail;
        float backing=max((.10+.24*contrast)*sheet,.94*contrast*edge);
        vec3 violet=mix(vec3(.32,.015,.75),vec3(.83,.045,.62),clamp(trail*2.+halo*.35,0.,1.));
        vec3 light=mix(violet,vec3(1.,.91,1.),core);
        if(fade*max(emission,backing)<.004)discard;
        gl_FragColor=backedLight(light,fade*min(1.,emission),fade*backing);
      }`});
}

export function bladeMaterial(clock:{value:number},pulse:{value:number},eyeZ:{value:number},contrast:{value:number}){
  return new T.ShaderMaterial({transparent:true,premultipliedAlpha:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{clock,pulse,eyeZ,contrast},
    defines:{LEGACY_BLADE:1},
    vertexShader:`attribute vec3 bladeCoord;attribute float spineDistance,bladeAlpha,bladeKind;varying float back,appearance,kind;varying vec3 blade,normalW,world,tint;
      void main(){mat4 frame=modelMatrix*instanceMatrix;world=(frame*vec4(position,1.)).xyz;
        back=spineDistance;appearance=bladeAlpha;kind=bladeKind;blade=bladeCoord;normalW=mat3(frame)*normal;tint=instanceColor;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`${backedLightGLSL}
      uniform float clock,pulse,eyeZ,contrast;varying float back,appearance,kind;varying vec3 blade,normalW,world,tint;
      void main(){
        float d=blade.y,u=blade.x;
        #if !LEGACY_BLADE
          float distance=eyeZ-world.z;
          float taper=pow(max(0.,1.-u*u),.62);
          float pixel=max(.00005,length(vec2(dFdx(d),dFdy(d))));
          // Keep the leading edge readable without merging the distant tunnel bars.
          float pixelWidth=kind>.5?1.05:2.20;
          float halfWidth=max(.00675*taper,pixelWidth*pixel);
          float tip=smoothstep(0.,.065,taper);
          float edge=(1.-smoothstep(halfWidth-.48*pixel,halfWidth+.48*pixel,abs(d)))*tip;
          float haloHalfWidth=max(.025*taper,halfWidth);
          float halo=exp2(-pow(abs(d)/haloHalfWidth,2.))*tip;
          float distanceFade=smoothstep(1.50,1.95,cameraPosition.z-world.z);
          float faceWidth=max(.0001,back+d);
          float fog=step(0.,d)*.30*(1.-smoothstep(.07,.40,d/faceWidth))*distanceFade*tip;
          float curtain=d<0.?.075*pow(clamp(1.+blade.z,0.,1.),2.)*distanceFade*taper:0.;
          float rhythm=.94+.06*cos(clock*2.1)+.02*pulse;
          float fringe=halo*.94*mix(.52,1.,distanceFade)+curtain;
          float fade=appearance*smoothstep(.09,.23,distance);
          float outline=0.;
          if(contrast>0.){
            outline=contrast*tip*(1.-smoothstep(halfWidth+.62*pixel,
              halfWidth+max(.011,2.25*pixel),abs(d)));
          }
          float alpha=min(1.,edge+fringe+fog)*fade;
          float backing=.95*outline*fade;
          if(max(alpha,backing)<.0039)discard;
          vec3 magenta=mix(vec3(.24,.014,1.),vec3(.88,.024,.82),.60+.28*sin(3.*u-clock*.85));
          vec3 fogInk=vec3(.72,.085,1.);
          vec3 light=(fringe*magenta+fog*fogInk)/max(fringe+fog,.001);
          light=mix(light,vec3(1.,.91,1.),edge)*rhythm;
          gl_FragColor=backedLight(light,alpha*(1.-.92*outline*(1.-edge)),backing);
        #else
        float aa=max(.0004,fwidth(d));
        float flow=pow(.5+.5*cos(9.*u-clock*4.2),9.);
        vec3 neon=mix(vec3(.31,.068,1.),tint,.48+.44*cos(2.8*u-.6*clock));
        float power=.90+.09*pulse+.15*flow;
        float edge=1.-smoothstep(.0013,.0013+aa,abs(d));
        float fringe=exp(-abs(d)*115.);
        vec3 color;float alpha;
        if(d<0.){
          // The curtain is one feathered skirt continuous with the cutting edge.
          alpha=.14*pow(max(0.,1.+blade.z),2.)*(.73+.27*flow)+.45*fringe+.40*edge;
          color=neon*(1.+fringe)+vec3(3.6,2.7,3.8)*edge;
        }else{
          float fresnel=pow(1.-abs(dot(normalize(normalW),normalize(cameraPosition-world))),2.6);
          float veins=pow(max(0.,cos(17.*u+72.*d-clock*1.25)),18.);
          float spine=pow(smoothstep(.76,1.,blade.z),6.);
          color=vec3(.014,.009,.035)+neon*(.035+.025*veins+.20*fresnel+.18*spine);
          color+=neon*fringe*1.9*power+vec3(3.6,2.7,3.8)*edge;
          alpha=.68+.13*fresnel+.17*max(edge,fringe);
        }
        alpha*=appearance*smoothstep(.22,.59,eyeZ-world.z);
        if(alpha<.006)discard;
        gl_FragColor=vec4(color,alpha);${lookFinish}
        #include <premultiplied_alpha_fragment>
        #endif
      }`});
}

