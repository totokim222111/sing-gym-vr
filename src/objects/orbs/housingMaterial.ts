import {skin} from './shellGeometry';

export interface HousingUniforms {
  clock:{value:number};
  pulse:{value:number};
  detail:{value:number};
}

export const orbTransformGLSL = `
attribute vec4 orbState;
attribute vec3 orbMotion;
vec4 orbTransform(vec3 local) {
  vec3 offset = mat3(instanceMatrix) * local;
  offset *= vec3(1. + .065 * orbMotion.y, 1. + .065 * orbMotion.y, 1. - .19 * orbMotion.y);
  return vec4(offset + instanceMatrix[3].xyz, 1.);
}`;

// Only the selected shell's finish is compiled. The crown, lens and guide use the core program.
const finishes:Record<string,string>={
  gem:`
    metal=vec3(.23,.28,.33); rough=.105;
    if(surfaceId==${skin.dye}.){metal=mix(metal,tint,.37);accent=.19;}
    if(surfaceId==${skin.facet}.){
      // Bevel the reflection across each triangle's hairline margin.
      float edgeDistance=min(facetCoord.x,min(facetCoord.y,facetCoord.z));
      float pixel=fwidth(edgeDistance);
      float bevel=(1.-smoothstep(.003,.018+pixel,edgeDistance))*(1.-smoothstep(.025,.20,pixel));
      vec3 across=dFdx(world)*dFdx(edgeDistance)+dFdy(world)*dFdy(edgeDistance);
      N=normalize(N-.18*bevel*normalize(across+vec3(1.e-9)));
      metal=mix(metal,vec3(.50,.54,.58),bevel*.68);
    }
  `,
  pad:`
    float a=atan(length(p.xy),p.z);
    float s=(theta-.16*sin(2.*a))*8./(2.*pbrPI);
    float across=(fract(s+.5)-.5)*length(p.xy)*(2.*pbrPI/8.);
    float welt=groove(across,.0021);
    float thread=groove(abs(across)-.0045,.0008)*smoothstep(-.25,.40,cos(a*120.+across*220.));
    float grain=sin(p.x*2200.+2.*sin(p.y*1600.))*sin(p.z*1870.+sin(p.x*1900.));
    grain*=1.-smoothstep(.25,1.8,length(fwidth(p))*1900.);
    metal=mix(vec3(.18,.048,.021),vec3(.054,.013,.009),welt)*(.98+.075*grain);
    metal=mix(metal,vec3(.82,.58,.31),thread);
    metallic=.035;rough=.61+.05*grain;stripGain=.055;
    accent=lightPipe(a-.903,.018,fwidth(a));
  `,
  plate:`
    metal=vec3(.20,.27,.30);rough=.35;
    float latitude=atan(length(p.xy),p.z);
    float grain=sin(p.z*1800.+sin(theta*17.)*2.);
    if(surfaceId==${skin.edge}.){metal=mix(vec3(.40,.43,.42),vec3(.78,.73,.66),.55+.22*grain);rough=.22;}
    if(surfaceId==${skin.chrome}.){metal=vec3(.72,.75,.72);rough=.18;}
    accent=lightPipe(latitude-.885,.013,fwidth(latitude));
  `,
  turbine:`
    metal=vec3(.46,.51,.58);rough=.24;
    if(surfaceId==${skin.heat}.){
      float temper=smoothstep(-.11,.11,p.z);
      metal=mix(mix(vec3(.25,.40,.63),vec3(.46,.33,.52),smoothstep(.05,.52,temper)),
        vec3(.71,.61,.38),smoothstep(.51,.94,temper));rough=.21;
    }
    accent=lightPipe(p.z-.091,.0017,fwidth(p.z));
  `,
  gyro:`
    metal=surfaceId==${skin.chrome}.?vec3(.45,.52,.60):vec3(.25,.31,.37);
    rough=surfaceId==${skin.chrome}.?.13:.23;
    float along=-.4618*p.x+.8870*p.y;
    float ringLine=abs(.6365*along)-abs(.7712*p.z);
    float ringPixel=fwidth(ringLine);
    if(surfaceId==${skin.ringLine}.)accent=.86*lightPipe(ringLine,.00115,ringPixel);
  `,
  forge:`
    // Two staggered courses of overlapping round hammer blows, wrapped around the forging.
    float latitude=atan(length(p.xy),p.z),hammer=0.;
    for(int course=0;course<2;course++){
      float row=floor(latitude*9.+float(course)*.5);
      float columns=max(4.,floor(53.*sin((row+.5-float(course)*.5)/9.)+.5));
      vec2 cell=vec2(theta*columns/(2.*pbrPI)+row*.5+float(course)*.37,latitude*9.+float(course)*.5);
      vec2 uv=fract(cell)-.5;
      float jitter=sin(mod(floor(cell.x),columns)*3.7+row*5.1);
      uv.x+=jitter*.10;uv.y-=jitter*.07;
      float dent=1.-smoothstep(.02,.32,dot(uv,uv));
      hammer=max(hammer,dent*(.73+.23*jitter));
    }
    vec3 dp1=dFdx(world),dp2=dFdy(world);
    vec3 tx=cross(dp2,N),ty=cross(N,dp1);
    float det=dot(dp1,tx);
    N=normalize(abs(det)*N-sign(det)*.0011*(dFdx(hammer)*tx+dFdy(hammer)*ty)+1.e-17*N);
    metal=vec3(.18,.165,.15)*(.82+.16*hammer);rough=.39-.065*hammer;
    float split=sin(3.*theta+.22*sin(p.z*72.)+.05*sin(p.z*320.))*length(p.xy);
    float transverse=p.z+.042+.009*sin(theta*4.)+.003*sin(theta*11.);
    float crack=min(abs(split),abs(transverse));
    metal*=1.-.76*groove(crack,.0021);
    accent=max(lightPipe(split,.00068,fwidth(split)),lightPipe(transverse,.00068,fwidth(transverse)))
      *(1.-smoothstep(.079,.102,p.z));
  `,
  optic:`
    metal=vec3(.155,.19,.22);rough=.25;
    if(surfaceId==${skin.knurl}.){
      float a=theta*42.,z=p.z*420.;
      float diamonds=min(.5+.5*cos(a+z),.5+.5*cos(a-z));
      float lod=1.-smoothstep(.5,2.,max(fwidth(z),fwidth(a)));
      metal*=1.+(diamonds-.4)*1.5*lod;rough+=.13*diamonds;
    }
    if(surfaceId==${skin.blade}.){
      float leaf=fract(theta/(2.*pbrPI)*12.+atan(length(p.xy),p.z)*3.);
      metal=mix(vec3(.085,.12,.15),vec3(.38,.43,.47),leaf);
      metal*=.45+.55*smoothstep(0.,.09,leaf);
    }
    if(surfaceId==${skin.glass}.){
      metal=mix(vec3(.18,.40,.44),vec3(.41,.27,.43),pow(1.-max(0.,dot(N,V)),2.));
      rough=.105;
    }
    accent=lightPipe(p.z-.039,.0017,fwidth(p.z));
  `,
};

export function shellFinish(id:string){
  const finish=finishes[id];
  if(!finish)return '';
  return `
    if(role>9.5){
      vec3 metal=vec3(.68);float rough=.26,metallic=.90,accent=0.,stripGain=.85;
      float surfaceId=floor(role+.5);
      ${finish}
      ${id==='plate'?'':`if(surfaceId==${skin.edge}.){metal=vec3(.74,.77,.79);rough=.21;metallic=.92;}`}
      if(surfaceId==${skin.brass}.){metal=vec3(.76,.43,.15);rough=.27;metallic=.88;stripGain=.8;accent=0.;}
      if(surfaceId==${skin.recess}.){metal=vec3(.043,.057,.065);rough=.39;metallic=.74;stripGain=.35;accent=0.;}
      float dye=clamp(accent,0.,1.);
      metal=mix(metal,tint*.82,dye);
      metal*=mix(vec3(1.),vec3(.39,.44,.52),nightAmount*(1.-dye));
      vec3 reflection=reflect(-V,N);
      float strip=exp(-pow(abs(dot(reflection,normalize(vec3(.64,.69,0.))))/(.038+rough*.08),2.))
        *smoothstep(.40,.90,dot(reflection,normalize(vec3(-.69,.64,.32))));
      c=surfaceLight(metal,N,V,metallic,rough,.91)+metal*(.056+strip*lookSky*stripGain)
        +tint*dye*(.19+.60*nightAmount);
      passive=dye<.01;
    }else`;
}
