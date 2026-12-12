import * as T from 'three';
export {HAND_COLORS,PALETTE,instances} from './instances';
export const FONTS={number:'Fredoka',korean:'Jua'};
export const temp=new T.Object3D();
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
