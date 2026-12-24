import type {Hand} from '../../game/types';
import * as THREE from 'three';
import { addOutline,toonMat } from '../../render/toon';
import { copyLighting,getSceneLook,lightingUniforms,lookFinish } from '../../render/sceneLook';
import {findModel,type ArtMode} from '../../render/models';
import {deckSurface,platformGeometry} from './deckSurface';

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
  const floor=deckSurface(radius,deckCenterZ),uniforms=floor.uniforms;
  const graphite=new THREE.Mesh(platformGeometry(radius),floor.material);
  graphite.position.z=deckCenterZ;graphite.name='graphite-deck';graphite.visible=false;stage.add(graphite);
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
    if(night){uniforms.pulse.value=pulse;floor.use(hint?.material??'hull',sceneLook.quality);
      copyLighting(uniforms,look);
      uniforms.pigment.value.set(hint?.pigment??'#000000');
      if(hint)uniforms.horizon.value.set(hint.ring);else uniforms.horizon.value.copy(look.nightHorizon.value);uniforms.hitAge.value.set(Math.max(0,time-hitAt[0]),Math.max(0,time-hitAt[1]));}
    else{coral.material.emissiveIntensity=standing.material.emissiveIntensity=.04+.12*pulse;}
  }};
}
