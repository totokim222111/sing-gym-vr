import * as T from 'three';
import {PAD_RADIUS} from '../../game/punchLayout';
import {lookFinish,lightingUniforms} from '../../render/sceneLook';
import {pbrGLSL} from '../../render/pbr';
import {shellFinish,type HousingUniforms} from './housingMaterial';

export function coreMaterial(u:HousingUniforms & ReturnType<typeof lightingUniforms>,radius:number,id='core'){
  return new T.ShaderMaterial({uniforms:{...u,radius:{value:radius}},
    vertexShader:`attribute vec4 orbState;attribute vec3 orbMotion;attribute float surface;
    varying float role;varying vec3 p,n,world,tint,motion,localView,stagePos;varying vec4 state;
    ${id==='gem'?'varying vec3 facetCoord;':''}
    void main(){
      mat4 frame=modelMatrix*instanceMatrix;vec4 w=frame*vec4(position,1.);
      vec3 eye=cameraPosition-w.xyz;localView=vec3(dot(frame[0].xyz,eye),dot(frame[1].xyz,eye),dot(frame[2].xyz,eye));
      stagePos=(instanceMatrix*vec4(position,1.)).xyz;p=position;n=mat3(frame)*normal;world=w.xyz;role=surface;tint=instanceColor;motion=orbMotion;state=orbState;
      ${id==='gem'?'int corner=gl_VertexID%3; facetCoord=vec3(corner==0,corner==1,corner==2);':''}
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
    fragmentShader:`${pbrGLSL}
    uniform float clock,pulse,radius,detail;
    varying float role;varying vec3 p,n,world,tint,motion,localView,stagePos;varying vec4 state;
    ${id==='gem'?'varying vec3 facetCoord;':''}
    float groove(float x,float width){float aa=max(.00018,fwidth(x)*.6);return (1.-smoothstep(width-aa,width+aa,abs(x)))*min(1.,width/aa);}
    // Box-filter the light pipe over the pixel. The support widens at distance,
    // while the area under the coverage profile stays equal to twice halfWidth.
    float lightPipe(float distance,float halfWidth,float footprint){
      float pixel=max(.0001,footprint),halfPixel=.5*pixel;
      return clamp((min(distance+halfPixel,halfWidth)-max(distance-halfPixel,-halfWidth))/pixel,0.,1.);
    }
    // Two virtual depths behind one refractive surface. No framebuffer fetch or sorting.
    float filament(vec2 uv,float phase){
      float r=length(uv),theta=atan(uv.y,uv.x+.00001);
      float filamentPhase=r*11.5+2.*theta+.58*sin(3.*theta-2.*r+phase*.38)+phase;
      float footprint=fwidth(filamentPhase);
      float strands=mix(pow(.5+.5*cos(filamentPhase),7.),.2095,smoothstep(.48,2.1,footprint));
      return strands*smoothstep(.045,.31,r)*(1.-smoothstep(.72,1.0,r));
    }
    float energyBands(vec2 uv,float phase){
      float r=length(uv);
      float band=abs(fract(r*4.6+.035*sin(phase))-.5);
      float aa=max(.028,fwidth(r)*4.6);
      return (1.-smoothstep(.038,.038+aa,band))*smoothstep(.10,.26,r)*(1.-smoothstep(.78,.98,r));
    }
    void main(){
      if(state.x<.999||motion.z<1.){
        vec2 pixel=floor(gl_FragCoord.xy);
        if(state.x<.999&&fract(dot(pixel,vec2(.754877,.56984)))>state.x)discard;
        // Complementary coverage leaves the single guide and the depth buffer intact.
        float mask=fract(52.9829189*fract(dot(pixel,vec2(.06711056,.00583715))));
        if(motion.z<0.?mask<-motion.z:mask>=motion.z)discard;
      }
      vec3 N=normalize(n),V=normalize(cameraPosition-world),c;
      bool passive=role<4.5;
      float theta=atan(p.y,p.x+.000001);
      vec3 lv=normalize(localView);
      // Position the rim by the view ray, so it stays continuous over facets
      // and has the same screen-space coverage on both housing LODs.
      float rimDistance=length(cross(p,lv))-${PAD_RADIUS*.87};
      float rimPixel=fwidth(rimDistance);
      ${shellFinish(id)} if(role>4.5){
        vec2 uv=p.xy/radius;
        vec2 shift=lv.xy/(.75+max(.0,lv.z));
        shift*=mix(1.,.18*(1.-smoothstep(.50,.98,length(uv))),nightAmount);
        vec2 deep=uv+shift*.30,nearUV=uv+shift*.085;
        float r=length(uv),t=clock*.52+state.w*6.;
        float charge=.50+motion.x*(.95+.52*pulse)+.14*motion.y;
        float envelope=1.-smoothstep(.71,1.04,r);
        float volume=exp(-3.7*dot(deep,deep))*(.90+.10*sin(t*1.7));
        float plasma=filament(deep,t)*.91+filament(nearUV,-t*.77+2.)*.44;
        if(nightAmount>.5){
          plasma=.62*energyBands(deep,t)+.23*energyBands(nearUV*1.36,-t*.6);
          volume=exp(-4.2*dot(uv,uv))*(.94+.06*sin(t*1.7));
        }
        vec3 glass=tint*vec3(.054,.07,.09);
        vec3 light=tint*charge*(.075+.72*volume+1.10*plasma);
        light+=mix(tint,vec3(.91,1.,.98),.54)*charge*.56*exp(-8.*dot(deep,deep));
        // Keep the virtual filaments and the dark glass lip visible around a hot central emitter.
        float emitter=exp(-5.8*dot(deep,deep));
        light+=motion.x*(.86+.14*pulse)*mix(tint,vec3(1.),.78)*4.8*emitter;
        float nv=max(.0,dot(N,V)),f=.10+.88*pow(1.-nv,3.);
        c=mix(glass+light*envelope,reflectedSky(reflect(-V,N),.095)*mix(1.,.30,nightAmount),f);
        // A reflected strip of sky catches the glass independently of the plasma beneath it.
        vec3 reflection=reflect(-V,N);
        float glint=exp(-48.*abs(reflection.y-.63-.16*reflection.x))*smoothstep(-.2,.65,reflection.x);
        c+=mix(lookSky,vec3(1.),.5)*glint*(.18+.44*f)*mix(1.,.30,nightAmount);
        c+=tint*exp(-90.*abs(r-.96))*.38;
      }else{
        float panel=p.z+.015*abs(sin(2.*theta)),ao=1.;
        float seam=max(groove(panel-.037,.00078),groove(panel+.086,.00086));
        seam=max(seam,groove(sin(2.*theta+.30)*length(p.xy),.00086)*smoothstep(-.086,-.081,panel)*(1.-smoothstep(.034,.038,panel)));
        float panelPixel=fwidth(panel);
        float accent=clamp(lightPipe(panel-.065,.0034,panelPixel)+lightPipe(panel-.073,.0008,panelPixel),0.,1.);
        vec3 metal=mix(vec3(.83,.87,.92),tint*.78,accent);
        float brush=sin(p.z*4900.+2.*sin(theta*17.))*detail*(1.-smoothstep(.2,1.5,fwidth(p.z)*4900.));
        float rough=.27+.019*brush;
        if(role>.5){seam=groove(sin(theta*6.)*radius,.0013);metal=vec3(.67,.73,.82);rough=.25;accent=0.;}
        if(role>2.5){metal=vec3(.06,.085,.14);ao=.62;}
        passive=max(accent,seam)<=.005;
        vec3 reflection=reflect(-V,N);
        // Broad studio strip reflected along the brushed housing.
        vec3 stripAxis=normalize(vec3(-.69,.64,.32));
        vec3 stripAcross=normalize(cross(stripAxis,vec3(0.,0.,1.)));
        float across=dot(reflection,stripAcross)/(.044+rough*.11);
        float strip=exp(-across*across)
                   *smoothstep(.46,.91,dot(reflection,stripAxis));
        metal*=mix(vec3(1.),vec3(.32,.38,.47),nightAmount*(1.-accent));
        vec3 keyMetal=surfaceLight(metal,N,V,.90,rough,ao);
        if(useProbe>.5)keyMetal=mix(keyMetal,reflectionSample(skyUV(reflection),0.)*metal,.24);
        keyMetal=mix(keyMetal,vec3(dot(keyMetal,vec3(.2126,.7152,.0722))),.22*(1.-accent));
        c=(keyMetal+metal*(.065+strip*.76*mix(lookSky,nightHorizon,nightAmount))*ao)*(1.-.58*seam)+tint*accent*(.13+.65*nightAmount);
        if(nightAmount>.5){
          // The horizon and the low circular deck light are two real world-space
          // reflectors. A rough ray footprint softens the trim on the black chrome.
          float ry=reflection.y,blur=.023+.012*abs(brush);
          float horizonStrip=exp(-abs(ry-.012)/blur);
          vec3 localWorld=stagePos;
          float floorT=-(localWorld.y-.025)/min(-.002,ry);
          vec2 reflectedPoint=localWorld.xz+reflection.xz*floorT;
          float ringDist=abs(length(reflectedPoint-vec2(0.,1.5))-4.97);
          float ring=exp(-ringDist/(.055+.032*clamp(floorT,0.,9.)))*step(ry,0.)*step(0.,floorT);
          vec3 chrome=keyMetal*.63+metal*.018+nightHorizon*(horizonStrip*.59+ring*.91);
          if(role>.5)chrome=chrome*.30+tint*(role>2.5?.032:.12);
          vec3 band=chrome*.30*ao+tint*.88;
          c=mix(chrome*ao,band,accent);
          // Panel incisions are light pipes. Their centre carries only the hand dye.
          c=mix(c,tint*.48,seam);
        }
      }
      if(state.w>=0.&&(role<4.5||role>9.5)){
        float rim=lightPipe(rimDistance,${id==='core'?'.0108':'.0068'},rimPixel);
        vec3 inlay=${id==='core'?'tint*mix(tint,vec3(1.),.35)*mix(3.8,3.05,nightAmount)':'tint*mix(2.65,2.05,nightAmount)'};
        float rimMix=mix(${id==='core'?'.20':'.31'},1.,smoothstep(.0035,.017,rimPixel));
        c=mix(c,inlay,rim*rimMix);
      }
      if(state.w<0.){
        if(role<4.5||role>9.5){
          vec3 r=reflect(-V,N);
          float strip=exp(-7.*abs(r.x+.48*r.y-.24));
          c=c*.29+vec3(.035,.041,.055)*(.35+1.7*strip);
        }
        else{
          float r=length(p.xy)/radius;
          float pulse=.87+.13*cos(clock*2.6);
          float angle=atan(p.y,p.x+.00001);
          float shoulder=exp(-36.*abs(r-.92));
          float ticks=(.5+.5*cos(angle*12.))*exp(-31.*abs(r-.84));
          float well=1.-smoothstep(.61,.75,r);
          c=vec3(.032,.037,.045)+vec3(.26,.20,.12)*shoulder+tint*.31*ticks;
          float depth=length(p.xy/radius+vec2(.068,-.088));
          c+=tint*pulse*(.10+1.55*exp(-7.*depth*depth)+.68*exp(-39.*abs(r-.58)))*well;
          c+=vec3(.94,.55,.20)*exp(-16.*depth*depth);
          c+=tint*.12*filament(p.xy/radius,clock*.36)*well;
        }
      }
      c=mix(c,vec3(.53,.59,.67),state.y*.46);gl_FragColor=vec4(c,1.);${lookFinish}
      if(nightAmount>.5&&passive)gl_FragColor.rgb=reflectionShoulder(gl_FragColor.rgb);
    }`});
}

