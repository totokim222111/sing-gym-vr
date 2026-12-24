import * as T from 'three';
import {finish,imageAsset,type Motion} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {lightUniforms,polarLightGLSL,type Show,type Surfaces} from './light';
import skyline from './skyline.json';

/** Painted range on a ring that ends just above its crest. It writes depth, so the curtains
 * hang behind the mountains and the sky is never drawn twice. */
export function mountains(clock:Motion,show:Show,maps:Surfaces){
  const plate=imageAsset(backgroundPath('environments/aurora/panorama.webp'));plate.texture.wrapS=T.RepeatWrapping;
  const R=192,LOW=-1.5,SPAN=24,pos:number[]=[],chart:number[]=[],index:number[]=[],n=skyline.length;
  for(let i=0;i<=n;i++){
    const a=(i/n-.5)*Math.PI*2;
    for(const e of [LOW,skyline[i%n]]){
      pos.push(Math.sin(a)*R,1.6+Math.tan(e*Math.PI/180)*R,-Math.cos(a)*R);chart.push(i/n,(e-LOW)/SPAN);
    }
    if(i<n){const k=i*2;index.push(k,k+2,k+3,k,k+3,k+1);}
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('chart',new T.Float32BufferAttribute(chart,2));geometry.setIndex(index);
  const material=new T.ShaderMaterial({side:T.DoubleSide,alphaToCoverage:true,uniforms:{...lightUniforms(clock,show),plate:{value:plate.texture},mirror:{value:maps.mirror.texture}},
    vertexShader:`attribute vec2 chart;varying vec2 q;varying vec3 vWorld;void main(){q=chart;vWorld=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;varying vec3 vWorld;uniform sampler2D plate;${polarLightGLSL}${backgroundGLSL('aurora/panorama')}
      void main(){
        vec4 c=sampleBackground(plate,q,0.);
        float cover=clamp((c.a-.5)/max(fwidth(c.a),.02)+.5,0.,1.);if(cover<.02)discard;
        vec3 ray=normalize(vWorld-cameraPosition);
        float lum=dot(c.rgb,vec3(.3,.5,.2));c.rgb*=.55+smoothstep(.02,.14,lum)*1.0;
        // Snow faces take the colour that travels through the sky above them.
        vec3 land=c.rgb*(.62+.55*curtainLight(vWorld.xz*.35)*2.)+vec3(.0,.012,.018)*smoothstep(.02,.12,lum);
        land=mix(land,airAt(ray),.24+.40*exp(-max(0.,ray.y)*22.));
        land*=1.-.45*exp(-pow(atan(ray.x,-ray.z)/.13,2.));
        gl_FragColor=vec4(land,cover);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='painted-range';object.renderOrder=40;
  return {object,ready:plate.ready};
}

/** Clear polar night: gradient and stars, all by direction. */
export function nightVault(clock:Motion,show:Show,maps:Surfaces){
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{...lightUniforms(clock,show),mirror:{value:maps.mirror.texture}},
    vertexShader:'varying vec3 vWorld;void main(){vWorld=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 vWorld;${polarLightGLSL}
      float star(vec2 grid,float density){
        vec2 cell=floor(grid),q=fract(grid)-.5;float seed=hash(cell);
        q-=.5*(vec2(hash(cell+7.1),hash(cell-13.3))-.5);
        float size=mix(.028,.085,pow(hash(cell+72.4),7.)),aa=clamp(length(fwidth(grid))*.6,.01,.22);
        return (1.-smoothstep(max(0.,size-aa),size+aa,length(q)))*pow(size/max(size,aa),1.4)*step(1.-density,seed)*(.12+hash(cell+31.7));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);float h=max(0.,ray.y);
        vec3 c=mix(vec3(.0062,.0185,.0440),vec3(.0042,.0125,.0370),smoothstep(0.,.38,h));
        c=mix(c,vec3(.0022,.0060,.0215),smoothstep(.35,1.,h));
        vec2 field=2.*ray.xz/(1.+h);
        float clear=smoothstep(.03,.20,h);
        if(clear>0.)c+=vec3(.62,.74,.92)*(star(field*31.,.20)+.42*star(field*63.+9.,.22))*clear;
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(760,24,12),material);object.name='polar-night-vault';object.renderOrder=50;object.frustumCulled=false;
  return {object};
}

interface Curtain {edge:[number,number][];high:number;tall:number;power:number;phase:number}
// The lower edge as the player sees it: azimuth and elevation in degrees. All of an edge hangs at one
// height, so a dip in elevation is a stretch that runs away, and a step back in azimuth is a fold.
const curtains:Curtain[]=[
  {edge:[[-128,19],[-104,16.5],[-84,20],[-64,27],[-46,29.5],[-34,25.5],[-31,20.5],[-37,17.6],[-24,17.2],[-9,19.5],[5,24.5],[17,29],[27,27.5],[29.5,22],[24,18.6],[36,17.6],[54,21],[72,28],[90,29],[108,22]],high:100,tall:300,power:1,phase:0},
  {edge:[[-6,14.5],[10,16],[24,20.5],[36,21.5],[43,18],[40,15],[52,14.2],[70,17],[88,19],[106,16]],high:135,tall:300,power:.42,phase:2.2},
  {edge:[[-150,40],[-95,52],[-35,62],[25,66],[85,56],[140,42]],high:260,tall:300,power:.13,phase:4.4},
  {edge:[[122,17],[142,22.5],[158,25.5],[169,22.5],[172,18],[166,15.4],[180,14.8],[199,18],[217,24],[234,24],[250,17]],high:105,tall:280,power:.74,phase:1.2},
];
/** Every ray stands along the magnetic field, which leans away over the glacier: in front of the
 * player the rays draw together towards one point high in the sky. */
const FIELD=[.13,.92,-.37].map(n=>n/.92);
/** Folded sheets of light, drawn as real ribbons hanging free in the sky. Folds travel sideways in
 * 64 beats and more; rays drift along the sheet, and nothing flickers. */
export function auroraCurtains(clock:Motion,show:Show,maps:Surfaces){
  const pos:number[]=[],along:number[]=[],sheet:number[]=[],index:number[]=[],STEP=8,ROWS=[-16,34,1];
  for(const {edge,high,tall,power,phase} of curtains){
    const curve=new T.CatmullRomCurve3(edge.map(([az,el])=>{
      const a=az*Math.PI/180,r=high/Math.tan(el*Math.PI/180);return new T.Vector3(Math.sin(a)*r,0,-Math.cos(a)*r);}),false,'centripetal');curve.arcLengthDivisions=600;
    let line=curve.getSpacedPoints(Math.round(curve.getLength()/STEP));const n=line.length-1;
    // Round the turns: a tight one would end the sheet in a hard upright side.
    for(let pass=0;pass<3;pass++)line=line.map((_,i)=>{
      const w=Math.min(3,i,n-i),sum=new T.Vector3();for(let k=-w;k<=w;k++)sum.add(line[i+k]);return sum.multiplyScalar(1/(2*w+1));});
    let s=phase*977;
    for(let i=0;i<=n;i++){
      const p=line[i],t=line[Math.min(n,i+1)].clone().sub(line[Math.max(0,i-1)]).normalize(),ends=Math.min(1,i/n*7,(1-i/n)*7);
      for(const row of ROWS){
        const h=row===1?tall:row,at=pos.length/3;
        pos.push(p.x+FIELD[0]*h,high+1.6+h,p.z+FIELD[2]*h);along.push(t.x,t.z,s,phase);sheet.push(h,power*ends*ends*(3-2*ends));
        if(i<n&&row!==1)index.push(at,at+3,at+4,at,at+4,at+1);
      }
      s+=p.distanceTo(line[Math.min(n,i+1)]);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('along',new T.Float32BufferAttribute(along,4));geometry.setAttribute('sheet',new T.Float32BufferAttribute(sheet,2));geometry.setIndex(index);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,uniforms:{...lightUniforms(clock,show),mirror:{value:maps.mirror.texture}},
    vertexShader:`attribute vec4 along;attribute vec2 sheet;uniform float pulse;varying vec3 vWorld,across;varying vec2 q;varying float power,run;
      const float TURN=6.2831853;
      void main(){
        vec2 t=along.xy,n=vec2(-t.y,t.x);float s=along.z;
        // A travelling wave on top of the standing folds, and a smaller ripple of the edge itself.
        float a=s/46.+along.w-TURN*pulse/64.,b=s/21.+2.*along.w-TURN*pulse/96.;
        vec3 p=position;p.xz+=n*(8.*sin(a)+1.6*sin(b));p.y+=3.*sin(s/33.-TURN*pulse/96.)+1.5*sin(b+1.);
        vec2 d=t+n*(8./46.*cos(a)+1.6/21.*cos(b));
        across=cross(vec3(d.x,0.,d.y),vec3(${FIELD.map(v=>v.toFixed(4)).join(',')}));
        vWorld=p;q=vec2(s,sheet.x);power=sheet.y;run=along.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 vWorld,across;varying vec2 q;varying float power,run;uniform float pulse;
      const float TURN=6.2831853;
      float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
      float line(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
      // Averages out before a ray gets narrower than a pixel.
      float rays(float x,float w){return mix(line(x),.5,smoothstep(.3,.9,w));}
      void main(){
        float s=q.x,h=q.y,w=fwidth(s);
        vec3 ray=normalize(vWorld-cameraPosition);
        float drift=TURN*pulse/96.;
        // Slow clouds of brightness, then rays, all without a hard side.
        float cloud=line(s/58.+3.*run+1.2*sin(drift)),low=line(s/23.+9.*run-.8*sin(drift+run));
        float fine=rays(s/5.2+1.8*sin(drift*1.5+run),w/5.2),hair=rays(s/2.1+7.-2.*sin(drift*2.),w/2.1);
        float bright=(.20+1.05*cloud*cloud+.28*low),comb=.62+.50*fine+.26*hair;
        // How far the light reaches up changes slowly along the sheet, never from ray to ray.
        float reach=mix(34.,104.,line(s/90.+run*5.+.5*sin(drift)))*(.90+.20*fine);
        float soft=mix(5.5,2.2,cloud),u=max(0.,h);
        float edge=smoothstep(-soft,soft,h);
        float lip=exp(-u/9.),body=exp(-u/reach),crown=smoothstep(20.,120.,u)*exp(-u/(reach*.95));
        vec3 c=(vec3(.060,.440,.465)*lip*(.75+.25*comb)+vec3(.030,.190,.360)*body*comb+vec3(.100,.066,.235)*crown*comb)*edge;
        // A breath of light below the edge, and a thin rose fringe where the sheet burns brightest.
        c+=vec3(.010,.045,.070)*exp(min(0.,h)/7.)*(1.-edge)*smoothstep(-16.,-8.,h);
        c+=vec3(.260,.055,.120)*exp(-pow((h+2.2)/2.,2.))*smoothstep(.55,.95,cloud)*.55;
        // Rays crowd where a fold turns away. The very rim thins out again, so no fold ends in a bar.
        float facing=abs(dot(ray,normalize(across)));
        float pile=1.15*smoothstep(-.02,.62,facing*facing*1.5)/(.45+.70*facing);
        c*=pile*bright*power*(1.-smoothstep(120.,280.,h));
        c*=smoothstep(.10,.26,ray.y)*(1.-.38*exp(-pow(ray.x/.16,2.))*step(ray.z,0.));
        c*=.80;gl_FragColor=vec4(c/(1.+.55*max(c.g,c.b)),1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='aurora-curtains';object.renderOrder=60;object.frustumCulled=false;
  return {object,additiveMeshes:[object] as T.Object3D[]};
}
