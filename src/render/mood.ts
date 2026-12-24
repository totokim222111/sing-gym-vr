import * as T from 'three';

export type Mood = 'night'|'day';
/** Legacy callers also use this to decode an unspecified UI-art brightness. */
export const readMood=(value:unknown):Mood=>value==='day'?'day':'night';
export const readEnvironmentMood=(value:unknown):Mood=>value==='night'?'night':'day';

const defaultNight={gain:1,tint:'#587fc8',horizon:'#4a9bff',fog:'#192b48'};
const palettes={
  autumn:{gain:1.7,tint:'#a1aab7',horizon:'#9daebe',fog:'#374252'},
  horizon:{gain:1,tint:'#7f8a9a',horizon:'#c6b899',fog:'#0a101a'},
  lake: {gain:1.28,tint:'#7791bc',horizon:'#86a3cc',fog:'#263650'},
  coast:{gain:1.28,tint:'#8197bc',horizon:'#f3e3c3',fog:'#293950'},
  isles:{gain:1.32,tint:'#7d96bc',horizon:'#cfe3ff',fog:'#2b3b54'},
  neogym:{gain:1.3,tint:'#9c8d7b',horizon:'#c9b393',fog:'#111b33'},
  ruins:{gain:1.8,tint:'#879ab6',horizon:'#9cacc5',fog:'#354356'},
};
export function nightPalette(id:string){return palettes[id as keyof typeof palettes]??defaultNight;}

export function moodUniforms(){
  return {sceneryExposure:{value:1},landscapeAmount:{value:0},nightGain:{value:1},nightAmount:{value:0},nightTint:{value:new T.Color()},nightHorizon:{value:new T.Color()}};
}

export function copyMood(target:ReturnType<typeof moodUniforms>,source:ReturnType<typeof moodUniforms>){
  target.landscapeAmount.value=source.landscapeAmount.value;
  target.nightGain.value=source.nightGain.value;
  target.nightAmount.value=source.nightAmount.value;
  target.nightTint.value.copy(source.nightTint.value);
  target.nightHorizon.value.copy(source.nightHorizon.value);
}

// Shared by the landscape and its prefiltered reflection. Elevation is in world space.
export const moodGLSL=`
uniform float nightAmount,nightGain,sceneryExposure,landscapeAmount;
uniform vec3 nightTint,nightHorizon;
// Sunlit paint is compressed before the exposure change. The moonlit shelf and
// the thin emitter are distinct: the former preserves silhouettes above the horizon.
vec3 gradeNight(vec3 rgb,float elevation,float forward,float distanceWeight){
  if(landscapeAmount<.5)return rgb;
  float y=dot(rgb,vec3(.2126,.7152,.0722));
  float highlight=max(y-.55,0.);
  float knee=min(y,.55)+highlight/(1.+highlight/.075);
  vec3 pigment=mix(vec3(y),rgb,.65)/max(.0001,y);
  float shelf=exp(-14.*(elevation-.245)*(elevation-.245));
  float front=mix(.28,1.,smoothstep(-.65,.78,forward));
  float exposure=(.11+.89*shelf)*front;
  vec3 deep=vec3(.00152,.00212,.00368);
  vec3 moon=mix(vec3(.19),nightTint,.72)*mix(pigment,vec3(1.),.23);
  moon=mix(moon,mix(vec3(.16),nightTint,.84),smoothstep(.35,.62,y)*.91);
  vec3 graded=deep+moon*pow(max(0.,knee-.047),1.42)*exposure*.64*nightGain*smoothstep(.028,.15,knee);
  float h=abs(elevation-.012);
  float shadow=dot(graded,vec3(.2126,.7152,.0722));
  graded=mix(deep,graded,smoothstep(.0015,.013,shadow));
  graded=mix(graded,deep,smoothstep(sin(radians(35.)),sin(radians(80.)),elevation));
  graded*=1.-.66*distanceWeight*exp(-h*114.);
  float beam=.037*exp(-h*32.)+.22*exp(-h*230.);
  float lane=1.-.50*smoothstep(cos(radians(24.)),cos(radians(15.)),forward);
  return graded+distanceWeight*beam*lane*nightHorizon;
}`;

/** Grade the final pigment of painted meshes, water, particles and the panorama in their original draw. */
export function gradeScenery(material:T.Material,u:ReturnType<typeof moodUniforms>,laneContrast=0){
  const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>cacheKey+'-environment-look-'+laneContrast;
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);Object.assign(shader.uniforms,u);shader.uniforms.nightAmount=u.landscapeAmount;
    shader.vertexShader='varying vec3 nightRay;\n'+shader.vertexShader.replace(/void\s+main\s*\(/,'void landscapeVertex(')+`
      void main(){
        landscapeVertex();
        vec3 viewRay=vec3((gl_Position.x+projectionMatrix[2][0]*gl_Position.w)/projectionMatrix[0][0],
          (gl_Position.y+projectionMatrix[2][1]*gl_Position.w)/projectionMatrix[1][1],-gl_Position.w);
        nightRay=viewRay*mat3(viewMatrix);
      }`;
    // The bright lake reflection and cloud shelf sit directly behind the blade edge.
    // Roll off only distant highlights in that sightline; zenith and side views keep their sun.
    // A landmark that stands at the end of the lane keeps its own highlights in check (OWN_LANE).
    const own=material instanceof T.ShaderMaterial&&material.defines.OWN_LANE===1;
    const lane=laneContrast&&!own?`
      if(landscapeAmount<.5){
        vec3 ray=normalize(nightRay);
        float lane=smoothstep(.921,.986,-ray.z)*(1.-smoothstep(.045,.235,abs(ray.y+.034)));
        float amount=lane*smoothstep(9.,34.,length(nightRay))*${laneContrast.toFixed(3)};
        float l=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        float bright=max(0.,l-.23);
        float rolled=min(.23,l)+bright/(1.+bright*3.);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(gl_FragColor.rgb,vec3(l),.14)*rolled/max(.0001,l),amount);
      }`:'';
    // Materials with an authored night branch still use the scenery exposure and day contrast.
    const authoredNight=material instanceof T.ShaderMaterial&&material.defines.AUTHORED_NIGHT===1;
    const grade=lane+(authoredNight?'gl_FragColor.rgb*=sceneryExposure;':
      'gl_FragColor.rgb=gradeNight(gl_FragColor.rgb*sceneryExposure,normalize(nightRay).y,-nightRay.z/max(.0001,length(nightRay.xz)),smoothstep(24.,130.,length(nightRay)));');
    shader.fragmentShader='varying vec3 nightRay;\n'+moodGLSL+'\n'+shader.fragmentShader;
    if(shader.fragmentShader.includes('#include <colorspace_fragment>')){
      shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',grade+'\n#include <colorspace_fragment>');
    }else{
      shader.fragmentShader=shader.fragmentShader.replace(/void\s+main\s*\(/,'void landscapeFragment(')+'\nvoid main(){landscapeFragment();'+grade+'}';
    }
  };
}

