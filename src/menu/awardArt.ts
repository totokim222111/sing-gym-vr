import * as T from 'three';
import type { MilestoneStage } from '../progress';
import { artImage,metals } from '../flow/achievements';

export class AwardArt {
  private maps=new Map<string,T.Texture>();
  private material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{art:{value:null},metal:{value:new T.Color()},reveal:{value:0},flash:{value:0}},
    vertexShader:`
      varying vec2 point;
      void main(){
        point=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D art;
      uniform vec3 metal;
      uniform float reveal,flash;
      varying vec2 point;
      void main(){
        float clarity=smoothstep(.06,1.,reveal);
        float radius=length(point);
        float angle=atan(point.y,point.x);
        float ray=pow(.5+.5*cos(angle*12.+.55*reveal),13.);
        ray+=.35*pow(.5+.5*cos(angle*23.-.9*reveal),19.);
        float halo=exp(-3.6*radius*radius);
        float frame=.83+.05*clarity;
        vec2 uv=point/frame+.5;
        float edge=max(abs(uv.x-.5),abs(uv.y-.5));
        // The line lies over both sides of the picture's edge, so the slanted edge itself never shows as steps.
        float outer=max(abs(point.x),abs(point.y));
        float border=1.-smoothstep(.001,.001+max(.005,1.5*fwidth(outer)),abs(outer-frame*.5));
        if(edge>.5){
          float spill=(.34+ray*.52)*halo*(1.+flash);
          float falloff=(1.-smoothstep(.49,.62,abs(point.y)))*(1.-smoothstep(.63,.86,abs(point.x)));
          gl_FragColor=vec4(metal,max(border,spill*falloff));
        }else{
          vec2 blur=vec2(.054*(1.-clarity));
          vec3 color=texture2D(art,uv).rgb*.24;
          color+=.12*(texture2D(art,clamp(uv+blur*vec2(1.,0.),0.,1.)).rgb+
                      texture2D(art,clamp(uv-blur*vec2(1.,0.),0.,1.)).rgb+
                      texture2D(art,clamp(uv+blur*vec2(0.,1.),0.,1.)).rgb+
                      texture2D(art,clamp(uv-blur*vec2(0.,1.),0.,1.)).rgb);
          color+=.07*(texture2D(art,clamp(uv+blur,0.,1.)).rgb+
                      texture2D(art,clamp(uv-blur,0.,1.)).rgb+
                      texture2D(art,clamp(uv+blur*vec2(1.,-1.),0.,1.)).rgb+
                      texture2D(art,clamp(uv+blur*vec2(-1.,1.),0.,1.)).rgb);
          color=mix(metal*.15,color,.29+.71*clarity);
          gl_FragColor=vec4(mix(color,metal,border),max(border,.68+.32*clarity));
        }
        #include <colorspace_fragment>
      }`,
  });
  readonly mesh=new T.Mesh(new T.PlaneGeometry(1.72,1.24),this.material);

  constructor(){
    this.mesh.position.set(0,.095,.04);
    this.mesh.renderOrder=11;
    this.mesh.visible=false;
  }

  texture(stage:MilestoneStage){
    let map=this.maps.get(stage.imagePath);
    if(map){
      this.maps.delete(stage.imagePath);
      this.maps.set(stage.imagePath,map);
      return map;
    }
    const image=artImage(stage);
    if(!image)return;
    map=new T.Texture(image);
    map.colorSpace=T.SRGBColorSpace;
    map.generateMipmaps=false;
    map.minFilter=T.LinearFilter;
    map.needsUpdate=true;
    this.maps.set(stage.imagePath,map);
    // The gallery keeps the decoded art. Only the current and adjacent large
    // illustrations need a GPU texture during a run of unlocks.
    if(this.maps.size>2){
      const oldest=this.maps.keys().next().value!;
      this.maps.get(oldest)!.dispose();
      this.maps.delete(oldest);
    }
    return map;
  }

  show(stage:MilestoneStage,celebrating:boolean){
    const map=this.texture(stage);
    this.mesh.visible=!!map;
    this.material.uniforms.art.value=map??null;
    this.material.uniforms.metal.value.set(metals[stage.grade-1]);
    this.reveal(celebrating?0:Infinity);
  }

  reveal(seconds:number){
    const sharpAt=.48,flashFor=.30;
    this.material.uniforms.reveal.value=Math.min(1,seconds/sharpAt);
    this.material.uniforms.flash.value=seconds>=sharpAt
      ? 1-T.MathUtils.smoothstep(seconds,sharpAt+flashFor*.6,sharpAt+flashFor)
      : 0;
  }
  textures(){return this.maps.values();}
  dispose(){
    this.mesh.geometry.dispose();
    this.material.dispose();
    for(const map of this.maps.values())map.dispose();
  }
}
