import * as T from 'three';
export const PALETTE={navy:'#2b2f4a',mint:'#3fd6b0',coral:'#ff7a59',yellow:'#ffd66b',cream:'#fff7e8',horizon:'#dff3ff'};
export const HAND_COLORS=[PALETTE.mint,PALETTE.coral];
export const FONTS={number:'Fredoka',korean:'Jua'};
export const temp=new T.Object3D();
export function instances(geometry:T.BufferGeometry,material:T.Material,capacity:number,parent:T.Object3D) {
  const mesh=new T.InstancedMesh(geometry,material,capacity);mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(mesh);return mesh;
}
let glow:T.CanvasTexture|undefined;
export function glowTexture() {
  if(glow)return glow;
  const c=document.createElement('canvas');c.width=c.height=128;const p=c.getContext('2d')!;
  const g=p.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#fff');g.addColorStop(.2,'rgba(255,255,255,.8)');g.addColorStop(.55,'rgba(255,255,255,.18)');g.addColorStop(1,'rgba(255,255,255,0)');p.fillStyle=g;p.fillRect(0,0,128,128);
  glow=new T.CanvasTexture(c);glow.colorSpace=T.SRGBColorSpace;return glow;
}
export function additive(color:T.ColorRepresentation,opacity=1,map:T.Texture|null=glowTexture()) {
  return new T.MeshBasicMaterial({color,opacity,map,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
}
export const fontsReady=Promise.all([
  new FontFace('Fredoka',`url(${new URL('fonts/fredoka.woff2',document.baseURI).href})`,{weight:'300 700'}).load(),
  new FontFace('Jua',`url(${new URL('fonts/jua.woff2',document.baseURI).href})`).load(),
]).then(fonts=>{for(const font of fonts)document.fonts.add(font);});
