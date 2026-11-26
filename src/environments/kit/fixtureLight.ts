import * as T from 'three';
import {finish, fogUniforms} from './core';
import type {Motion} from './core';
import type {EnvironmentSettings} from '../types';

export interface LightCard {
  center: readonly [number, number, number];
  across: readonly [number, number, number];
  up: readonly [number, number, number];
  /** Linear RGB at the emitter. The axes are half the card dimensions. */
  color: readonly [number, number, number];
  shape?: number;
}

/** The light diffusers and their soft edges share one draw, even across fixtures. */
export function fixtureLight(cards: LightCard[], settings: EnvironmentSettings, clock: Motion) {
  const positions: number[] = [], coords: number[] = [], colors: number[] = [], shapes: number[] = [];
  const corners = [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];
  for (const {center, across, up, color, shape = 0} of cards) {
    for (const [u,v] of corners) {
      for (let i=0;i<3;i++) positions.push(center[i]+across[i]*u+up[i]*v);
      coords.push(u,v);colors.push(...color);shapes.push(shape);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  geometry.setAttribute('glowColor',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('shape',new T.Float32BufferAttribute(shapes,1));
  const material = new T.ShaderMaterial({
    side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{...fogUniforms(settings),time:clock.time},
    vertexShader:`
      attribute vec3 glowColor;
      attribute float shape;
      varying vec2 q;varying vec3 pigment,world;varying float form;
      void main(){
        q=uv;pigment=glowColor;form=shape;world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec2 q;varying vec3 pigment,world;varying float form;
      uniform float time,hazeNear,hazeFar;
      void main(){
        float endFade=1.-smoothstep(.64,1.,abs(q.x));
        float profile=exp(-7.*q.y*q.y)*(1.-smoothstep(.69,1.,abs(q.y)));
        float core=1.-smoothstep(.075,.145,abs(q.y));
        float alpha=endFade*(profile*.068+core*.58);
        vec3 c=pigment;
        if(form>.5&&form<1.5){
          // Turbulence stays within the card. Independent phase at each hearth.
          float h=q.y*.5+.5,phase=time*2.1+world.z*.72;
          float sway=h*(.19*sin(phase+h*6.9)+.11*sin(phase*1.7-h*9.));
          float tip=.85+.075*sin(phase+h*7.)+.045*sin(phase*2.3);
          float narrow=abs(q.x-sway)/(max(.07,1.-h)*.66+.06);
          float body=(1.-smoothstep(.48,1.02,narrow))*(1.-smoothstep(tip-.16,tip+.08,h));
          float tongue=(1.-smoothstep(.15,.57,narrow))*smoothstep(.08,.29,h)*(1.-smoothstep(.43,.70,h));
          float halo=exp(-4.4*q.x*q.x-7.*pow(h-.33,2.))*endFade;
          c*=mix(vec3(1.,.28,.11),vec3(1.,1.12,1.12),clamp(tongue*1.8+.48*(1.-h),0.,1.));
          alpha=(body*.54+halo*.042)*smoothstep(0.,.14,h);
        }
        if(form>1.5&&form<2.5){
          vec2 e=abs(q);
          alpha=exp(-3.5*dot(q,q))*(1.-smoothstep(.57,1.,max(e.x,e.y)))*.085;
        }
        if(form>2.5){
          vec2 e=abs(q);
          float mask=(1.-smoothstep(.77,.83,e.x))*(1.-smoothstep(.60,.67,e.y));
          float scan=.79+.21*cos(q.y*82.);
          float diagonal=1.-smoothstep(.062,.109,abs(fract((q.x+q.y*.59)*1.59+.5)-.5));
          float band=(1.-smoothstep(.11,.16,abs(q.y+.28)))*smoothstep(-.58,-.33,q.x);
          float uneven=step(-.77,q.x+.36*q.y)*(1.-smoothstep(.63,.84,q.x+.04));
          float spill=exp(-4.1*dot(q,q))*(1.-smoothstep(.84,1.,max(e.x,e.y)));
          float design=.70*diagonal*uneven+.34*band;
          if(form>3.5){
            float edge=abs(abs(q.y+.12*sin(q.x*3.5))-.22);
            design=(1.-smoothstep(.035,.076,edge))*.72*(1.-smoothstep(.56,.74,e.x));
            design+=.40*(1.-smoothstep(.07,.14,abs(q.y+.49)))*smoothstep(-.42,.12,q.x);
          }
          alpha=mask*(.09+design)*scan+.11*spill;
        }
        alpha*=1.-.96*smoothstep(hazeNear*.72,hazeFar,length(cameraPosition-world));
        gl_FragColor=vec4(c,alpha);
        ${finish}
      }`
  });
  const object = new T.Mesh(geometry,material);
  object.name='fixture-light-cards';
  return {object,additiveMeshes:[object]};
}

/** Coordinates shared by the painted bounce and the light geometry. */
export function lightStations(places: ReadonlyArray<{x:number;z:number}>){
  return {lightsAt:{value:places.map(({x,z})=>new T.Vector2(x,z))}};
}
