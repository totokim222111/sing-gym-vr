import * as T from 'three';
import {finish} from '../kit';
import {lightGLSL,plateGLSL,seaUV,type Daylight} from './light';
import {WATER} from './plan';

/** Slopes of the long swell and two scales of wind sea. Shared by the water and by what floats on it. */
export const swell=(x:number,z:number,time:number)=>
  .055*Math.sin(x*.21+z*.09+time*.85)+.030*Math.sin(x*-.13+z*.31+time*1.17);

/** Flat to the horizon: every wave is a slope. Real sky is folded back by the slope at each pixel,
 * the low sun by the share of facets that face it, so glitter breaks near and merges far. */
export function sea(light:Daylight){
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,plate:{value:light.plate},waves:{value:light.water},surface:{value:light.surface},chart:{value:light.sea}},
    vertexShader:`varying vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D waves,surface,chart;${lightGLSL}${plateGLSL}
      void main(){
        vec2 p=vWorld.xz;vec3 to=vWorld-cameraPosition;float d=length(to);vec3 ray=to/d;
        vec2 uv=${seaUV('p')};vec4 near=texture2D(chart,clamp(uv,.002,.998));
        vec2 rim=abs(uv-.5);float inside=1.-smoothstep(.44,.5,max(rim.x,rim.y));
        float open=mix(1.,near.r,inside),shore=mix(16.,near.g*near.g*16.,inside);
        // The harbour lies in the lee of the mole.
        float lee=(1.-smoothstep(-9.,4.,p.x+max(0.,-70.-p.y)*.9))*(1.-.75*smoothstep(60.,240.,d));
        float rough=mix(1.,.27,lee);
        vec2 a=mat2(.83,.56,-.56,.83)*p,b=mat2(.97,-.24,.24,.97)*p;
        vec3 s1=texture2D(waves,a*.128+vec2(.010,.034)*time).rgb-.5;
        vec3 s2=texture2D(waves,b*.0265+vec2(-.004,.0088)*time).rgb-.5;
        vec3 s3=texture2D(waves,b*.0061+vec2(.0010,.0021)*time).rgb-.5;
        vec2 slope=(s1.xy*.62+s2.xy*.74+s3.xy*.42)*rough;
        float level=s2.z*1.1+s3.z*1.5;
        // Slopes that no longer fit a pixel become roughness.
        float foot=d*.0011/max(.02,-ray.y);
        float lost=1.-1./(1.+foot*foot*.55);
        float variance=(.0016+.0145*lost)*mix(1.,.30,lee);
        vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
        float facing=max(.02,dot(n,-ray));
        float fresnel=.02+.98*pow(1.-facing,5.);fresnel=mix(fresnel,min(fresnel,.62),lost);
        vec3 r=reflect(ray,n);r.y=abs(r.y)+.012+.085*lost*(1.-.7*lee);r=normalize(r);
        vec3 seen=skyAt(r,1.+1.5*lost+1.6*lee);if(r.y>.66)seen=mix(vec3(.050,.098,.175),vec3(.001,.016,.056),night); // Read outside the branch: the plate measures its own footprint.
        // Body colour: deep green blue, clear green over the foot stones, lit through the crests.
        float shallow=exp(-shore*.55);
        vec3 body=mix(vec3(.0085,.034,.043),vec3(.030,.105,.082),shallow);
        body=mix(body,body*vec3(.34,.62,1.05),night);
        body+=mix(vec3(.030,.052,.030),vec3(.003,.009,.013),night)*max(0.,level)*rough*(1.-lost);
        vec3 c=mix(body*(.55+.45*open),seen*mix(1.18,1.,night),fresnel);
        // Glitter: distance in slope space to the facet that mirrors the disk.
        vec3 h=normalize(discDir-ray);vec2 miss=-h.xz/h.y-slope;
        // A real sea this rough spreads the path sideways: the swell leans both ways across it.
        vec2 lean=normalize(discDir.xz);miss=vec2(dot(miss,lean),dot(miss,vec2(-lean.y,lean.x))*mix(.34,.42,night));
        float spread=variance*2.+mix(.0022,.0008,night);
        float g=exp(-dot(miss,miss)/spread)/spread;
        float f=.02+.98*pow(1.-max(0.,dot(h,discDir)),5.);
        vec3 sparkle=mix(vec3(1.,.56,.215),vec3(.62,.76,.95)*.42,night)*min(3.2,g*f*.060*(1.+2.2*lost))*open;
        c+=sparkle*mix(1.,.72,lee);
        // Foam: a torn hem on the stones, lines of spent swell outside, a few whitecaps far out.
        float lace=texture2D(surface,p*.115+slope*.05+vec2(.004,.002)*time).b,fine=texture2D(surface,p*.31-vec2(.006,.003)*time).b;
        float beatline=sin(shore*1.15+time*.62+s3.z*5.),pulse=.5+.5*sin(time*.62+p.y*.11+s3.z*3.);
        float hem=(1.-smoothstep(.10,mix(1.9,.35,lee)*(.55+.6*pulse),shore));
        float lines=smoothstep(.55,1.,beatline)*exp(-shore*.21)*(1.-lee)*step(.3,shore)*inside;
        float caps=smoothstep(.20,.42,level+s1.z*.22)*(1.-lee)*smoothstep(9.,26.,shore+d*.02)*(1.-lost*.65);
        float cover=max(hem*1.05,max(lines*.74,caps*.44));
        float foam=smoothstep(1.02-cover*.95,1.22-cover*.72,lace*.62+fine*.52)*smoothstep(.02,.2,cover);
        vec3 white=vec3(.80,.79,.76)*(keyLight*.30*open+skyUp*.95+skySide*.62);
        c=mix(c,white,foam*.88);
        c=roll(c);
        c=mix(c,farSea(ray)+sparkle*.55,smoothstep(120.,700.,d));
        gl_FragColor=vec4(c,1.);${finish}}`});
  const geometry=new T.CircleGeometry(838,64).rotateX(-Math.PI/2);
  const object=new T.Mesh(geometry,material);
  object.name='coast-sea';object.position.set(0,WATER,0);object.renderOrder=3;object.frustumCulled=false;
  return {object};
}
