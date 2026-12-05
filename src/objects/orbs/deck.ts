import type {Hand} from '../../game/types';
import {HAND_COLORS} from '../../render/style';
import * as THREE from 'three';
import { addOutline,toonMat } from '../../render/toon';
import { copyLighting,getSceneLook,lightingUniforms,lookFinish,paintedLightingGLSL } from '../../render/sceneLook';
import {findModel,type ArtMode} from '../../render/models';
import {alloyGLSL,hullPlatesGLSL} from '../../environments/kit/surfaces';

function matSurface(radius:number,top:string){
  const palette=lightingUniforms();
  return new THREE.ShaderMaterial({
    uniforms:{...palette,radius:{value:radius},pigment:{value:new THREE.Color(top)},detail:{value:1}},
    vertexShader:`varying vec2 deck;void main(){deck=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 deck;
      uniform float radius,detail;
      uniform vec3 pigment,lookKey,lookSky;
      float line(float pos,float centre,float width,float aa){
        return 1.-smoothstep(width,width+aa,abs(pos-centre));
      }
      void main(){
        vec2 q=deck/radius;
        float r=length(q),aa=max(fwidth(r),.0006);
        float edge=smoothstep(.73,1.,r);
        vec3 centre=pigment*vec3(1.019,1.006,.984);
        vec3 surround=pigment*vec3(.85,.79,.70);
        vec3 c=mix(centre,surround,edge*.71);
        c*=mix(vec3(1.),mix(lookSky,lookKey,.66),.047);
        float segments=smoothstep(.18,.21,abs(fract(atan(q.y,q.x+.00001)*1.90986+.5)-.5));
        float joints=segments*smoothstep(.55,.61,r)*(1.-smoothstep(.85,.91,r));
        float rings=line(r,.39,.0021,aa)*.60+line(r,.64,.0023,aa)+line(r,.845,.0027,aa)*.83;
        c=mix(c,surround*.91,clamp(rings*.46+joints*.11,0.,.50));
        float innerBand=line(r,.879,.0055,aa),outerBand=line(r,.983,.0022,aa);
        c=mix(c,centre*1.024,innerBand*.49+outerBand*.61);
        c*=1.-smoothstep(.934,1.,r)*.107;
        if(detail>.5){
          float grain=sin(deck.x*211.+deck.y*144.)*sin(deck.y*195.-deck.x*92.);
          float antiAlias=1.-smoothstep(.012,.033,length(fwidth(deck)));
          c*=1.+grain*.022*antiAlias;
        }
        gl_FragColor=vec4(c,1.);
        ${lookFinish}
      }`,
  });
}

/** Stage furniture only. The environment never moves the player coordinate frame. */
export function createDeck(stage:THREE.Object3D,radius=5.1,deckCenterZ=1.5){
  function disc(radius:number,thickness:number,top:string){
    const surface=matSurface(radius,top);
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,thickness,80),[toonMat('#2b2f4a'),surface,toonMat('#2b2f4a')]);
    mesh.onBeforeRender=(_renderer,scene,_camera,_geometry,material)=>{
      if(material!==surface)return;
      const look=getSceneLook(scene);
      copyLighting(surface.uniforms as ReturnType<typeof lightingUniforms>,look.lighting);
      surface.uniforms.detail.value=look.quality==='low'?0:1;
    };
    mesh.position.y=-thickness*.5;addOutline(mesh,.006);return mesh;
  }
  const deck=disc(radius,.35,'#f4efe6');deck.position.z=deckCenterZ;deck.name='skyDeck-platform';stage.add(deck);
  const baked=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({fog:false}));
  baked.name='baked-arena';baked.position.z=deckCenterZ;baked.visible=false;
  baked.scale.set(radius/5.1,1,radius/5.1);
  stage.add(baked);
  const hitAt=[-100,-100];
  const uniforms={
    ...lightingUniforms(),pigment:{value:new THREE.Color()},timber:{value:0},metal:{value:0},
    horizon:{value:new THREE.Color()},pulse:{value:0},radius:{value:radius},centreZ:{value:deckCenterZ},
    impact:{value:[new THREE.Vector2(),new THREE.Vector2()]},impactTint:{value:HAND_COLORS.map(c=>new THREE.Color(c))},hitAge:{value:new THREE.Vector2(10,10)},
  };
  const graphite=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,.35,120),new THREE.ShaderMaterial({
    uniforms,toneMapped:false,vertexShader:`varying vec3 local,world;void main(){local=position;world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 local,world;uniform vec3 horizon,pigment,impactTint[2];uniform float timber,metal;uniform vec2 impact[2],hitAge;
      uniform float pulse,radius,centreZ,landscapeAmount,nightGain; uniform vec3 nightTint;
      ${paintedLightingGLSL}${alloyGLSL}${hullPlatesGLSL}
      float reflectionFlash(vec2 delta,float age){
        if(age>.65)return 0.;
        float dist=length(delta*vec2(1.,.88))/.60;
        float splash=exp(-dist*dist/(.14+age*.9))+.19*exp(-42.*abs(dist-age*2.9));
        return 1.32*splash*exp(-age*8.);
      }
      void main(){
        vec2 p=local.xz;float r=length(p),d=abs(r-radius+.13),aa=max(.001,fwidth(r));
        float top=smoothstep(.16,.174,local.y);
        const float roughness=.42;
        vec3 view=normalize(cameraPosition-world);
        float grazing=1.-clamp(view.y,0.,1.);
        float rimMask=1.-smoothstep(.75,.998,r/radius);
        vec3 c=mix(vec3(.0018,.0024,.0033),vec3(.010,.014,.020),top*rimMask);
        if(metal>.5){
          vec3 n=normalize(mix(vec3(p.x,0.,p.y),vec3(0.,1.,0.),top));
          c=alloyLight(hullPlating(world.xz,pigment)*(.66+.30*top),n,view,.58);
        }else if(timber>.5){
          float board=floor(p.x/.21);
          float grain=sin(p.x*149.+2.8*sin(p.y*1.5+board)+sin(p.y*.64-board));
          float joint=abs(fract(p.x/.21+.5)-.5)*.21;
          c=pigment*(.89+.065*sin(board*17.)+.035*grain)*(.65+.35*smoothstep(.002,.009+aa,joint));
        }else{
          vec2 panel=abs(fract(p*vec2(.71,.37)+.5)-.5);
          c+=pigment*(.63+.37*smoothstep(.002,.009+aa,min(panel.x,panel.y)))*top;
        }
        vec2 floorXZ=p+vec2(0.,centreZ);
        float brush=sin(173.*p.x+81.*p.y)*sin(102.*p.y-27.*p.x);
        c*=1.+.05*brush*(1.-smoothstep(.004,.022,length(fwidth(p))));
        // Reflected strip broadens on the polished top at grazing angles.
        vec2 reflectedXZ=p-.055*view.xz/max(.075,view.y);
        float reflectedRing=abs(length(reflectedXZ)-radius+.13);
        float shoulder=exp(-reflectedRing/(.058+.39*roughness*grazing));
        float ringBand=exp2(-pow((r-radius+.30)/(.095+.095*grazing),2.));
        // A brushed annulus catches the low trim even when looking straight down.
        shoulder+=ringBand*(.40+.45*grazing);
        float stanceRadius=length(floorXZ),stanceAA=max(.001,fwidth(stanceRadius));
        float radialGap=abs(fract((stanceRadius-.60)/.78+.5)-.5)*.78;
        float groove=(1.-smoothstep(.005,.005+stanceAA,radialGap))*rimMask*smoothstep(.7,.85,stanceRadius);
        c=mix(c,vec3(.20,.22,.26),mix(.05,.014,metal)*groove*top);
        c+=horizon*top*(mix(.20,.084,metal)*shoulder+.019*pow(grazing,5.)*rimMask);
        float stance=abs(stanceRadius-.60);
        c+=horizon*.11*(1.-smoothstep(.003,.003+stanceAA,stance))*top;
        float seam=abs(r-radius+.26);
        c*=.78+.22*smoothstep(.002,.002+aa,seam);
        float width=mix(.008,.006,metal);
        float edge=(1.-smoothstep(width,width+aa,d))*(mix(.69,.65,metal)+.06*pulse)+.08*exp(-d*32.);
        c+=horizon*edge*top;
        // Match the moonlit walkway through its circular inlay cutout.
        float luma=dot(c,vec3(.2126,.7152,.0722));
        vec3 moon=(.15*c+.85*luma)*mix(lookSky,nightTint,.38)*nightGain*.88;
        c=mix(c,moon+lookSky*.016,landscapeAmount);
        c+=top*(1.30*impactTint[0]*reflectionFlash(floorXZ-impact[0],hitAge.x)
               +.70*impactTint[1]*reflectionFlash(floorXZ-impact[1],hitAge.y));
        gl_FragColor=vec4(c,1.);${lookFinish}
      }`}));
  graphite.position.set(0,-.175,deckCenterZ);graphite.name='graphite-deck';graphite.visible=false;stage.add(graphite);
  let installed=false,art:ArtMode='legacy',night=false;
  function setArt(mode:ArtMode){
    const model=findModel('deck');
    if(mode==='new'&&model?.map&&!installed){
      baked.geometry.copy(model.geometry);baked.material.map=model.map;baked.material.needsUpdate=true;
      installed=true;
    }
    art=mode;baked.visible=!night&&mode==='new'&&installed;
    deck.visible=!night&&!baked.visible;
  }
  function ring(radius:number,width:number,hex:string){const mesh=new THREE.Mesh(new THREE.RingGeometry(radius-width*.5,radius+width*.5,80),toonMat(hex,{emissive:hex,emissiveIntensity:.04}));mesh.rotation.x=-Math.PI/2;mesh.position.y=.003;stage.add(mesh);return mesh;}
  const coral=ring(radius-.16,.065,'#ff7a59');coral.position.z=deckCenterZ;
  const standing=new THREE.Mesh(new THREE.CircleGeometry(.6,48),toonMat('#2b2f4a',{emissive:'#2b2f4a',emissiveIntensity:.04}));standing.rotation.x=-Math.PI/2;standing.position.y=.004;standing.name='player-circle';stage.add(standing);const stanceRing=ring(.6,.018,'#2b2f4a');
  return {disc,setArt,reset(){hitAt.fill(-100); },hit(x:number,z:number,hand:Hand,time:number){
    const i=hand==='L'?0:1;uniforms.impact.value[i].set(x,z);hitAt[i]=time;
  },update(time:number,beatPhase=0){
    const sceneLook=getSceneLook(stage),look=sceneLook.lighting,hint=sceneLook.palette.deck,next=!!look.nightAmount.value||!!hint;
    if(next!==night){night=next;graphite.visible=night;standing.visible=stanceRing.visible=coral.visible=!night;setArt(art);}
    const pulse=Math.pow(1-beatPhase,3);
    if(night){uniforms.pulse.value=pulse;uniforms.timber.value=Number(hint?.material==='timber');uniforms.metal.value=Number(hint?.material==='hull');
      copyLighting(uniforms,look);
      uniforms.pigment.value.set(hint?.pigment??'#000000');
      if(hint)uniforms.horizon.value.set(hint.ring);else uniforms.horizon.value.copy(look.nightHorizon.value);uniforms.hitAge.value.set(Math.max(0,time-hitAt[0]),Math.max(0,time-hitAt[1]));}
    else{coral.material.emissiveIntensity=standing.material.emissiveIntensity=.04+.12*pulse;}
  }};
}
