import * as T from 'three';
import {finish,imageAsset,type EnvironmentPart} from '../kit';
import {windowFilterGLSL} from '../kit/windowFilter';
import {shipLightGLSL} from './light';

/** Beyond the flight corridor the two sides of the spine rise towards the hole. */
export function floorAt(z:number){return -.22+Math.max(0,-z-28)*.094;}
/** Stations along the hull: z, half width, half width of the sight slot between the bow fairings. */
const stations=[[36,12,0],[28,21,0],[11,20.5,0],[-4,17.2,0],[-18,13.6,0],[-28,9.4,0],
    [-35,9.0,2.65],[-48,8.6,2.65],[-98,6.1,2.65],[-133,.38,.10]];
export function deckHeight(x:number,z:number){
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i];
    if(z>a[0]||z<b[0])continue;
    const t=(z-a[0])/(b[0]-a[0]),offset=Math.abs(x);
    if(offset<T.MathUtils.lerp(a[2],b[2],t)||offset>T.MathUtils.lerp(a[1],b[1],t))return;
    return floorAt(z);
  }
}

/** Deck plating in metres. Shadows, occlusion and lamp light come from the same trace as the
 * structures (deck-light.webp: red, green, blue); the disc lies mirrored down the middle. */
export function deckPlating(grain:ReturnType<typeof imageAsset>):EnvironmentPart{
  const pos:number[]=[],idx:number[]=[];
  for(const side of [-1,1]){
    let previous=-1;
    for(const [z,w,gap] of stations){
      const y=floorAt(z),lip=Math.min(.44,(w-gap)*.18),start=pos.length/3;
      for(const [x,dy] of [[gap,-1.08],[gap,0],[w-lip,0],[w,-.34],[w-lip,-1.32]])pos.push(side*x,y+dy,z);
      if(previous>=0)for(let j=0;j<4;j++){
        // Skip the coplanar faces along the joined part of the centreline.
        if(j===0&&gap===0&&z>=-28)continue;
        const a=previous+j,b=start+j;
        if(side>0)idx.push(a,a+1,b,a+1,b+1,b);else idx.push(a,b,a+1,a+1,b,b+1);
      }
      previous=start;
    }
  }
  const indexed=new T.BufferGeometry();indexed.setAttribute('position',new T.Float32BufferAttribute(pos,3));indexed.setIndex(idx);
  const geometry=indexed.toNonIndexed();indexed.dispose();geometry.computeVertexNormals();
  const bake=imageAsset('environments/horizon/deck-light.webp');bake.texture.colorSpace=T.NoColorSpace;
  const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{grain:{value:grain.texture},bake:{value:bake.texture}},
    vertexShader:'varying vec3 vWorld,vNormal;void main(){vWorld=position;vNormal=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 vWorld,vNormal;uniform sampler2D grain,bake;
      ${shipLightGLSL}${windowFilterGLSL}
      float dice(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float stroke(float d,float halfWidth,float px){return clamp((halfWidth-d)/px+.5,0.,1.)*min(1.,2.*halfWidth/px);}
      void main(){
        vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);if(dot(n,v)<0.)n=-n;
        vec2 p=vWorld.xz,dx=dFdx(p),dy=dFdy(p);float x=abs(p.x),px=max(length(dx),length(dy)),range=length(cameraPosition-vWorld);
        vec3 light=texture2D(bake,vec2(p.x/42.+.5,(p.y+64.)/80.)).rgb;light.b*=light.b;
        light=mix(vec3(.8,1.,0.),light,smoothstep(-64.,-58.,p.y)*step(.6,abs(n.y)));
        // Long plates under the lane, broad ones outside it, a grated channel between the two.
        bool lane=x<2.72;vec2 size=lane?vec2(1.36,3.4):vec2(2.3,1.9);
        vec2 cell=vec2((p.x+(lane?0.:.40))/size.x,p.y/size.y);cell.y+=dice(vec2(floor(cell.x),lane?3.:8.));
        vec2 id=floor(cell)+(lane?0.:57.),at=fract(cell),near=min(at,1.-at)*size;
        float seed=dice(id),split=lane?0.:step(.58,seed);
        // Some of the broad plates are cut again.
        if(split>.5){float half1=(at.y-.5)*size.y;near.y=min(near.y,abs(half1));id.y+=.5*step(.5,at.y);seed=dice(id+9.);}
        float d=min(near.x,near.y),cross=near.x<near.y?abs(dx.x)+abs(dy.x):abs(dx.y)+abs(dy.y);
        vec2 fall=near.x<near.y?vec2(sign(at.x-.5),0.):vec2(0.,sign(at.y-.5));
        vec3 g=textureGrad(grain,(lane?p.xy:mod(id.x+id.y*2.,2.)<1.?p.xy:p.yx)*1.15+seed,dx*1.15,dy*1.15).rgb;
        float wear=texture2D(grain,p*.061+.21).b,fine=1.-smoothstep(5.,26.,range);
        vec3 pigment=(lane?vec3(.030,.035,.045):vec3(.052,.061,.077))*(lane?.76+.42*seed:.55+1.05*seed*seed)*(.62+.72*wear)*(1.+.7*(g.b-.5)*fine);
        float metal=.80,rough=(lane?.10:.20)+.15*seed*seed-.20*(g.b-.5)*fine+.20*wear*wear;
        float shut=stroke(d,.0075,max(cross,.0004)),edge=smoothstep(.7,3.,.030/max(cross,.0004));
        float lipLight=edge*exp(-max(0.,d-.0075)/.012);
        // Fixings in the corners, tie-down points on the outer deck.
        float bolt=length(near-.085),pin=stroke(bolt,.014,px);
        pigment*=1.-.55*stroke(bolt,.021,px);pigment=mix(pigment,pigment*1.9,pin);
        if(!lane){
          vec2 q=(at-.5)*size;
          float hatch=step(.80,dice(id+31.))*step(5.2,x)*(1.-split);
          vec2 e=abs(q)-vec2(.62,.50);float box=length(max(e,0.))+min(max(e.x,e.y),0.)-.10;
          pigment*=1.-.72*hatch*stroke(abs(box),.012,px);pigment*=1.+hatch*(box<0.?.22:0.);
          float slots=boxLine(q.y/.11,px/.11,.5,.30)*step(abs(q.x),.42)*step(abs(q.y),.33);
          pigment*=1.-.75*hatch*slots;
          // Channel cover beside the lane.
          float bars=boxLine(p.y/.085,(abs(dx.y)+abs(dy.y))/.085,.5,.27),channel=step(x,3.03);
          pigment=mix(pigment,vec3(.030,.034,.040)*(1.-.80*bars),channel);shut*=1.-channel;lipLight*=1.-channel;
          // Worn paint: a boundary line and a few diagonal blocks at the edge of the walkway.
          float paint=stroke(abs(x-5.02),.045,px)*step(p.y,9.)+stroke(abs(x-5.02-.34),.20,px)*boxLine((p.y+x)/.62,px/.62,.5,.25)*step(abs(p.y+8.6),2.6);
          paint*=smoothstep(.10,.55,wear+.6*g.b)*.85*step(-56.,p.y);
          pigment=mix(pigment,vec3(.30,.235,.115),min(1.,paint));metal=mix(metal,.1,min(1.,paint));rough=mix(rough,.6,min(1.,paint));
        }
        pigment*=1.-.90*shut;
        // No two plates lie quite level, so the light ahead breaks at the seams.
        vec2 tilt=fall*lipLight*.34+(g.rg-.5)*(lane?.050:.075)*fine+(vec2(dice(id+4.7),dice(id+17.3))-.5)*vec2(.034,.046);
        n=normalize(n+vec3(tilt.x,0.,tilt.y));
        float ao=light.g*light.g*(3.-2.*light.g),sun=max(0.,dot(n,AXIS))*light.r;
        vec3 c=shipLight(pigment,n,v,metal*(1.-shut),clamp(rough,.07,.9),sun,light.b*.75,1.7,.80)*(.35+.65*ao)*(1.-.70*shut);
        // The far lane is where notes appear: it stays dim.
        c*=1.-.62*smoothstep(12.,44.,range)*step(x,3.6);
        if(abs(normalize(vNormal).y)<.6)c*=.45;
        c+=pigment*lipLight*light.r*EMBER*1.6;
        float level=dot(c,vec3(.2126,.7152,.0722)),over=max(0.,level-.09);
        c*=(min(level,.09)+over/(1.+over*3.4))/max(level,.0001);
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(geometry,material);object.name='tapered-panelled-keel';
  return {object,ready:Promise.all([bake.ready,grain.ready]).then(()=>{})};
}
