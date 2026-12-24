import * as T from 'three';
import {finish,imageAsset,vertexWorld,type Motion} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {zenithProjection} from '../kit/zenith';
import {BED,cloudGLSL,DRIFT,OFFSET,SPAN} from './clouds';
import {deckHalf,floorY,invertedLightGLSL} from './light';
import plan from './plan.json';

const {x:X,near:NEAR,far:FAR}=plan.map;
/** The deck of the bridge: worn asphalt in the middle, laminated glass on both sides of it, stone walkways outside. */
export function bridgeDeck(clock:Motion,shared:{detail:T.Texture;cap:T.Texture;tile:T.Texture}){
  const ground=imageAsset('environments/inverted/deck-light.webp');ground.texture.colorSpace=T.NoColorSpace;ground.texture.anisotropy=4;
  const at:number[]=[],index:number[]=[],rows=[58,40,26,14,5.2,3.2,0,-3,-5.2,-7.2,-14,-27,-44,-60,-77.5],columns=[-1,-.5,0,.5,1];
  for(const z of rows)for(const u of columns)at.push(u*(deckHalf(z)+.12),floorY,z);
  for(let j=0;j+1<rows.length;j++)for(let i=0;i<4;i++){const a=j*5+i,b=a+1,c=a+5,d=c+1;index.push(a,b,c,b,d,c);}
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(at,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(at.map((_,i)=>i%3===1?1:0),3));geometry.setIndex(index);
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},vertexShader:vertexWorld,
    uniforms:{time:clock.time,ground:{value:ground.texture},detail:{value:shared.detail},cap:{value:shared.cap},tile:{value:shared.tile}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D ground,detail,cap,tile;
      ${invertedLightGLSL}${cloudGLSL}${windowFilterGLSL}${zenithProjection('inverted')}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float band(float x,float w,float a,float b){return clamp((min(b,x+w)-max(a,x-w))/(2.*w),0.,1.);} // Share of a pixel between a and b.
      void main(){
        vec2 at=vWorld.xz;float x=abs(at.x),range=length(cameraPosition-vWorld);vec3 v=(cameraPosition-vWorld)/range;
        vec2 w=max(fwidth(at),vec2(.0008))*.6;
        vec4 baked=vec4(1.,1.,.95,0.);
        vec2 m=vec2((at.x+${X.toFixed(1)})/${(2*X).toFixed(1)},(at.y-(${FAR.toFixed(1)}))/${(NEAR-FAR).toFixed(1)});
        if(m.y<1.){vec3 g=texture2D(ground,m).rgb;baked=vec4(mix(g.r,1.,smoothstep(.93,.995,m.y)),1.,g.g,g.b*(1.-smoothstep(.93,.995,m.y)));}
        float fine=texture2D(detail,at*.93).r-.5,broad=texture2D(detail,at.yx*.11+.2).r-.5,run=texture2D(detail,vec2(at.x*.21,at.y*.017)).g-.5,close=1.-smoothstep(5.,24.,range);
        float gloss=.10,metal=0.,wet=0.;vec3 p,n=vec3(0.,1.,0.);
        float bay=at.y/1.6,joint=boxLine(at.y/12.8,2.*w.y/12.8,.5,.0075);
        float glass=band(x,w.x,3.52,4.62),frame=band(x,w.x,3.40,4.74),drain=band(x,w.x,3.12,3.40);
        if(x<3.12){ // Asphalt: fine stone, tyre-dark tracks, mended strips, a worn edge line.
          p=vec3(.134,.141,.150)*(1.+fine*.62*close+broad*.42+run*.34);
          float grit=smoothstep(.16,.34,fine)*close;p+=vec3(.10,.095,.085)*grit;
          float seam=boxLine(at.x/3.12,w.x*2./3.12,.5,.004);p*=1.-.35*seam;
          float patchy=step(.80,hash(vec2(floor(at.y/6.4),step(0.,at.x))))*band(abs(x-1.55),w.x,0.,.95);p*=1.-.16*patchy;
          float line=band(x,w.x,2.70,2.80)*(.62+.9*(fine+broad));p=mix(p,vec3(.62,.58,.50),clamp(line,0.,.80));
          n=normalize(vec3(fine*.10*close,1.,broad*.06*close));gloss=.22;wet=.75+.8*broad;
        }else if(x<4.74){
          p=vec3(.235,.245,.255)*(1.+fine*.25+run*.30);gloss=.55;metal=.45;
          float slot=drain*boxBand(vec2(at.y/.075,.5),vec2(2.*w.y/.075,.01),vec2(.22,0.),vec2(.78,1.)).x*band(x,w.x,3.17,3.35);
          p=mix(p,vec3(.016,.018,.021),slot);
          p*=1.-.55*(1.-smoothstep(0.,.02+w.x,abs(x-3.40)));
          // Bolts on the steel transoms.
          vec2 bolt=vec2(abs(x-4.07)-.42,(fract(bay)-.5)*1.6);float head=(1.-smoothstep(.016,.024,length(bolt)))*close;p=mix(p,p*1.9,head);
          wet=.35;
        }else{ // Walkway: sawn stone in two sizes with a copper rule.
          float row=floor((at.y)/.60),shift=mod(row,2.)*.5;vec2 slab=vec2((x-4.86)/1.07+shift,at.y/.60),e=w*2./vec2(1.07,.60);
          float seams=max(boxLine(slab.x,e.x,.0,.005)+boxLine(slab.x,e.x,1.,.005),boxLine(slab.y,e.y,.0,.009)+boxLine(slab.y,e.y,1.,.009));
          float tone=hash(vec2(floor(slab.x)+(at.x>0.?31.:0.),row));tone=mix(.5,tone,1.-smoothstep(.3,1.,max(e.x,e.y)));
          p=mix(vec3(.330,.312,.282),vec3(.435,.412,.372),tone)*(1.+fine*.26*close+broad*.34);
          p=mix(p,vec3(.24,.25,.26),smoothstep(.80,.96,tone)*.55);
          p*=1.-.55*clamp(seams,0.,1.);
          float rule=band(x,w.x,4.86,4.92);p=mix(p,vec3(.42,.235,.130),rule);metal=.6*rule;gloss=mix(.14,.5,rule);
          float skirt=band(x,w.x,4.74,4.86);p=mix(p,vec3(.17,.175,.18),skirt);
          n=normalize(vec3(fine*.05*close,1.,broad*.04*close));wet=.50+.7*broad;
        }
        // Expansion joints: two steel lips and a dark gap from edge to edge.
        float lip=boxLine(at.y/12.8,2.*w.y/12.8,.5,.0125);p=mix(p,vec3(.30,.31,.32),lip);p=mix(p,vec3(.020,.022,.025),joint*.9);
        baked.z*=.75+.25*baked.x;
        if(night())p*=mix(.52,1.,smoothstep(1.2,3.4,x));                 // The lane stays the quiet part of the wet deck.
        vec3 c=bridgeLight(p,n,v,baked,.02,0.,gloss,metal);
        float graze=pow(1.-max(0.,v.y),5.);
        if(!night())c+=vec3(1.35,.95,.55)*p*baked.x*.55;                 // Low light catches the grain, more than a flat floor would.
        if(x>3.4&&x<4.74){ // Through the panes the clouds pass far below.
          float transom=1.-boxBand(vec2(bay,.5),vec2(2.*w.y/1.6,.01),vec2(.035,0.),vec2(.965,1.)).x,pane=glass*(1.-transom)*(1.-lip);
          if(pane>.004){
            vec3 below=vWorld-v*(vWorld.y-(${(BED+6).toFixed(1)}))/max(.12,v.y);vec2 chart=(below.xz-vec2(${DRIFT.map(n=>n.toFixed(3)).join(',')})*time)/${SPAN.toFixed(1)}+vec2(${OFFSET.map(n=>n.toFixed(3)).join(',')});
            vec3 t=texture2D(tile,vec2(chart.x,1.-chart.y),2.2).rgb,deep=cloudTone(t,1.,0.);
            deep=mix(night()?vec3(.018,.030,.062):vec3(.120,.185,.300),deep*(night()?1.:.62),smoothstep(.03,.62,t.r))*vec3(.78,.86,.88);
            float edge=band(x,w.x,3.52,3.56)+band(x,w.x,4.58,4.62);
            vec3 mirror=around(reflect(-v,vec3(0.,1.,0.)));float f=.06+.52*graze;
            deep=mix(deep,mirror,f)+(night()?vec3(.05,.036,.022):vec3(.10,.085,.06))*baked.x*(.5+fine);
            deep=mix(deep,vec3(.25,.36,.36)*(night()?.15:1.),edge*.5);
            c=mix(c,deep,pane);
          }
        }
        if(night()){ // A wet film: the lights of the city overhead stand in it, drawn long and broken by the grain.
          vec3 r=reflect(-v,normalize(vec3(fine*.05+broad*.05,1.,fine*.05)));r.y=max(r.y,.62);r=normalize(r);
          vec3 city=texture2D(cap,capUV(r),2.6).rgb;
          float film=clamp(wet,0.,1.)*(.10+.70*graze);c+=city*film*mix(.72,1.25,smoothstep(1.,3.4,x))*mix(.5,1.,baked.z);
        }else c+=airTone(normalize(vec3(-v.x,.05,-v.z)))*graze*.34*clamp(wet,.2,1.)*mix(.5,1.,baked.x);
        gl_FragColor=vec4(bridgeAir(c,vWorld),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='bridge-deck';
  return {object,ready:ground.ready};
}

/** Glass between the posts of the railing: a faint sheen, a bright upper edge. */
export function railingGlass(clock:Motion){
  const at:number[]=[],uv:number[]=[],index:number[]=[],edge:[number,number][]=[[7.25,14],[7.25,5.2],[10.8,3.2],[10.8,-5.2],[7.25,-7.2],[7.25,-44]];
  for(const s of [-1,1])for(let i=0;i+1<edge.length;i++){
    const [a,b]=[edge[i],edge[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=at.length/3;
    for(const [p,u] of [[a,0],[b,l]] as const)for(const y of [.24,1.05]){at.push(s*p[0],floorY+y,p[1]);uv.push(u,y);}
    index.push(n,n+1,n+3,n,n+3,n+2);
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(at,3)).setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(index);
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:{time:clock.time},
    vertexShader:`varying vec3 vWorld;varying vec2 vUv;void main(){vUv=uv;vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;varying vec2 vUv;${invertedLightGLSL}
      void main(){
        vec3 v=normalize(cameraPosition-vWorld),n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(dot(n,v)<0.)n=-n;
        float f=pow(1.-max(0.,dot(n,v)),4.),streak=smoothstep(.42,.5,fract(vUv.x*.31+vUv.y*.42))*smoothstep(.80,.62,fract(vUv.x*.31+vUv.y*.42)),top=smoothstep(1.02,1.045,vUv.y);
        vec3 c=around(reflect(-v,n))*(night()?1.2:1.)+top*.25*(night()?.2:1.);
        gl_FragColor=vec4(shoulder(c),.05+.42*f+.055*streak+.35*top);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='railing-glass';object.renderOrder=4;return {object};
}
