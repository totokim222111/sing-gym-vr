import * as T from 'three';
import {finish} from '../kit';
import {boxView} from '../kit/boxView';
import banks from './banks.json';
import {lightGLSL,picture,plateGLSL,PUFF,shadeUV,type Daylight} from './light';
import {BANKS,MOON,SEA,SUN} from './plan';

const f=(n:number)=>n.toFixed(3),SIDES=112;
/** Nothing nearer can be seen over the railings; the last ring lies on the painted sea. */
const RADII=[40,48,55,62,69,76,84,92,101,111,122,134,147,161,177,195,215,238,265,300,352];
const seaGLSL=`uniform sampler2D tile,shadows;
  const float SPAN=${f(SEA.span)},RISE=${f(PUFF.rise)};
  vec2 seaChart(vec2 p){vec2 q=(p-vec2(.34,.10)*time)/SPAN;return vec2(q.x,1.-q.y);}`;

/** One sea of cloud with real hills. It drifts under its own shadows and closes into the painted sea. */
export function cloudSea(light:Daylight){
  const tile=picture('environments/classic/sea.webp'),shadows=picture('environments/classic/shade.webp');
  tile.texture.colorSpace=shadows.texture.colorSpace=T.NoColorSpace;tile.texture.wrapS=tile.texture.wrapT=T.RepeatWrapping;tile.texture.anisotropy=4;
  const uniforms={...light.uniforms,plate:{value:light.plate},tile:{value:tile.texture},shadows:{value:shadows.texture}};
  const material=new T.ShaderMaterial({defines:{AUTHORED_NIGHT:1},uniforms,
    vertexShader:`varying vec3 vWorld;varying vec2 chart;${lightGLSL}${seaGLSL}void main(){
      vWorld=position;chart=seaChart(vWorld.xz);float d=length(vWorld.xz);
      vWorld.y+=mix(textureLod(tile,chart,1.+d*.010).r,.36,.75*smoothstep(150.,350.,d))*RISE;
      gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`varying vec3 vWorld;varying vec2 chart;${lightGLSL}${plateGLSL}${seaGLSL}void main(){
      vec3 t=texture2D(tile,chart).rgb;float d=length(vWorld.xz);vec3 ray=normalize(vWorld-cameraPosition);
      vec2 s=${shadeUV('vWorld.xz')};vec2 veil=max(abs(s.x-.5),abs(s.y-.5))<.497?texture2D(shadows,s).rg:vec2(1.);
      float top=smoothstep(.08,.70,t.r);vec3 c;
      if(night<.5){
        float broad=texture2D(tile,chart.yx*.23+.17).r; // Breaks up the repeats of the tile.
        float lit=smoothstep(.04,.86,t.g*(.82+.45*broad))*mix(.30,1.,veil.x);
        c=mix(vec3(.105,.190,.400),vec3(.350,.460,.660),smoothstep(0.,.50,lit+top*.24));
        c=mix(c,vec3(.960,.840,.690),smoothstep(.34,1.,lit));
        // Thin edges between the eye and the sun let it through.
        c+=vec3(.20,.155,.090)*pow(max(0.,dot(ray,normalize(vec3(keyDir.x,0.,keyDir.z)))),5.)*(.35+.65*lit);
      }else{
        float lit=t.b*mix(.25,1.,veil.y);
        c=mix(vec3(.010,.028,.075),vec3(.045,.090,.190),smoothstep(0.,.5,lit+top*.30));
        c=mix(c,vec3(.270,.350,.500),pow(lit,1.5)*.85);
      }
      c=mix(c,airlight(ray),(1.-exp(-d*.0022))*.62);
      float shore=smoothstep(190.,335.,d);if(shore>0.)c=mix(c,skyAt(ray,.5),shore);
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Group();object.name='cloud-sea';
  const boxes:T.Box3[]=[],view=boxView();
  for(let q=0;q<4;q++){ // Quarters, so that the ones behind the player rest.
    const at:number[]=[],index:number[]=[],n=SIDES/4;
    for(const r of RADII)for(let i=0;i<=n;i++){const a=(q+i/n)*Math.PI/2;at.push(Math.sin(a)*r,PUFF.base,-Math.cos(a)*r);}
    for(let j=0;j+1<RADII.length;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i,b=a+1,c=a+n+1,d=c+1;if((i+j)%2)index.push(a,b,d,a,d,c);else index.push(a,b,c,b,d,c);}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(at,3));g.setIndex(index);
    g.computeBoundingBox();const box=g.boundingBox!.clone();box.max.y+=PUFF.rise;boxes.push(box);
    g.boundingSphere=box.getBoundingSphere(new T.Sphere());
    const mesh=new T.Mesh(g,material);mesh.name='cloud-sea-'+q;mesh.renderOrder=3;object.add(mesh);
  }
  return {object,ready:Promise.all([tile.ready,shadows.ready]).then(()=>{}),update(_t:number,_b:number,camera:T.Camera){
    if(view.aim(camera))for(let i=0;i<4;i++)object.children[i].visible=view.sees(boxes[i]);
  }};
}

/** Standing clouds between the station and the painted ones. Their pictures face the deck; each
 * moves at its own pace, so turning and leaning show how far apart they are. */
export function cloudBanks(light:Daylight){
  const atlas=picture('environments/classic/banks.webp');atlas.texture.anisotropy=2;
  const pos:number[]=[],uv:number[]=[],info:number[]=[],across:number[]=[],index:number[]=[];
  for(const [azimuth,distance,foot,width,height,picture,phase] of BANKS){
    const a=azimuth*Math.PI/180,x=Math.sin(a)*distance,z=-Math.cos(a)*distance,{cell:[u,v,w,h],outline}=banks[picture],base=pos.length/3;
    // The pictures are lit from the left. Turn them over where the light stands on the other side.
    const day=Math.sin((SUN.azimuth-azimuth)*Math.PI/180)>0?-1:1,dark=Math.sin((MOON.azimuth-azimuth)*Math.PI/180)>0?-1:1;
    for(const [s,t] of outline){pos.push(x,foot+t*height,z);uv.push(u+s*w,v+t*h);across.push((s-.5)*width);info.push(phase,day,dark,distance);}
    for(let i=2;i<outline.length;i++)index.push(base,base+i-1,base+i);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('across',new T.Float32BufferAttribute(across,1));g.setAttribute('info',new T.Float32BufferAttribute(info,4));g.setIndex(index);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,defines:{AUTHORED_NIGHT:1},
    uniforms:{...light.uniforms,atlas:{value:atlas.texture}},
    vertexShader:`attribute vec4 info;attribute float across;varying vec2 at;varying vec3 vWorld;varying float far;uniform float time,night;void main(){
      at=uv;far=info.w;vec3 side=normalize(vec3(-position.z,0.,position.x));
      vWorld=position+side*(across*mix(info.y,info.z,night)+sin(time*.021+info.x)*(9.-far*.015));gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
    fragmentShader:`uniform sampler2D atlas;varying vec2 at;varying vec3 vWorld;varying float far;${lightGLSL}void main(){
      vec4 t=texture2D(atlas,at);if(t.a<.01)discard;
      vec3 ray=normalize(vWorld-cameraPosition),c=t.rgb;float lum=dot(c,vec3(.3,.5,.2));
      float toward=max(0.,dot(ray,keyDir)),thin=1.-smoothstep(.35,1.,t.a);
      if(night<.5)c=mix(vec3(.130,.215,.420),vec3(.960,.845,.700),smoothstep(.10,1.0,lum))*mix(vec3(1.),t.rgb/max(lum,.05),.35);
      else c=mix(vec3(.008,.024,.070),vec3(.300,.390,.560),pow(smoothstep(.10,.88,lum),1.8));
      c+=glow*thin*pow(toward,6.)*.8;
      c=mix(c,airlight(ray),(1.-exp(-far*.0012))*mix(.85,1.2,night));
      // The foot dissolves into the sea instead of cutting through it.
      gl_FragColor=vec4(c,t.a*smoothstep(${f(SEA.y-3)},${f(SEA.y+7)},vWorld.y));${finish}}`});
  const object=new T.Mesh(g,material);object.name='cloud-banks';object.renderOrder=5;object.frustumCulled=false;
  return {object,ready:atlas.ready};
}
