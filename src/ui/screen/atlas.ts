import * as T from 'three';
import glyphSeed from 'virtual:hud-glyphs';
import { glassColor } from '../glass';

export const C={navy:glassColor.tint,dark:glassColor.dark,cream:glassColor.text,yellow:glassColor.yellow,mint:glassColor.mint,coral:glassColor.coral,lavender:glassColor.text,gold:glassColor.yellow,edge:glassColor.edge};
export type Tile={u:number;v:number;w:number;h:number;aspect:number};
export {glyphSeed};
const glyphWidth=2048,cell=102,columns=Math.floor(glyphWidth/cell),artSize=1024;
const glyphKeys=['white',...new Set(glyphSeed+' ')];
const glyphHeight=2**Math.ceil(Math.log2(Math.ceil(glyphKeys.length/columns)*cell));
const missingGlyphs=new Set<string>();
const expressions=['deadpan','smug','delight','shock','apology'];
const poses=['cheer','praise','finish'];

function canvas(width:number,height=width){
  const element=document.createElement('canvas');element.width=width;element.height=height;return element;
}
function uv(x:number,y:number,w:number,h:number,width:number,aspect=w/h,height=width):Tile{
  const inset=.5;
  return {u:(x+inset)/width,v:1-(y+h-inset)/height,w:(w-2*inset)/width,h:(h-2*inset)/height,aspect};
}
function loadArt(path:string){
  return new Promise<HTMLImageElement>((resolve,reject)=>{
    const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error(`screen asset: ${path}`));
    image.src=new URL(`assets/coach/chatjip/chibi/${path}.png`,document.baseURI).href;
  });
}

/** Immutable atlases. Text stores two linear coverage masks, art stores premultiplied sRGB. */
export class ScreenAtlas {
  private glyphs=canvas(glyphWidth,glyphHeight);
  private art=canvas(artSize);
  readonly texture=new T.CanvasTexture(this.glyphs);
  readonly artTexture=new T.CanvasTexture(this.art);
  readonly tiles=new Map<string,Tile>();
  readonly ready:Promise<void>;
  readonly stats={bakes:0,uploadsAfterReady:0,width:glyphWidth,height:glyphHeight,glyphs:glyphKeys.length,artSize};
  private disposed=false;
  private faces:FontFace[]=[];

  constructor(private legacyArt=true){
    this.texture.name='screen:glyph-coverage';
    this.texture.minFilter=T.LinearMipmapLinearFilter;
    this.artTexture.name='screen:coach-art';
    this.artTexture.generateMipmaps=false;
    this.artTexture.minFilter=T.LinearFilter;
    this.artTexture.premultiplyAlpha=true;
    this.ready=this.bake();
  }

  private bakeGlyphs(){
    const context=this.glyphs.getContext('2d')!;
    context.fillStyle='#000';context.fillRect(0,0,glyphWidth,glyphHeight);
    glyphKeys.forEach((key,i)=>{
      const x=(i%columns)*cell,y=Math.floor(i/columns)*cell;
      if(key==='white'){
        context.fillStyle='#0f0';context.fillRect(x,y,cell,cell);
        this.tiles.set(key,uv(x+16,y+16,80,80,glyphWidth,1,glyphHeight));return;
      }
      if(key==='.'||key===','){
        // A 76px-wide font tile used to be squeezed into a quarter-em quad.
        // Match the sampled tile's aspect to the actual advance to keep the dot round.
        const w=32,h=96,left=x+(cell-w)/2,top=y+(cell-h)/2,cx=left+w/2,cy=top+71;
        const radius=6.3;
        context.beginPath();context.arc(cx,cy,radius,0,Math.PI*2);
        if(key===','){context.moveTo(cx+radius,cy);context.quadraticCurveTo(cx+5,cy+10,cx-4,cy+15);context.lineTo(cx-1,cy+4);context.closePath();}
        context.strokeStyle='#f00';context.lineWidth=2;context.stroke();
        context.fillStyle='#0f0';context.fill();
        this.tiles.set(key,uv(left,top,w,h,glyphWidth,w/h,glyphHeight));return;
      }
      const korean=/\p{Script=Hangul}/u.test(key),digit=/[0-9]/.test(key);
      const width=key==='W'?96:korean?72:digit?80:76,height=96,pointSize=korean?76:digit?98:84;
      const font=(size:number)=>`${korean?600:650} ${size}px ${korean||key==='W'?'ScreenNoto':'ScreenOxanium,ScreenNoto'},sans-serif`;
      context.font=font(pointSize);context.textAlign='center';context.textBaseline='alphabetic';context.lineJoin='round';
      const metrics=context.measureText(key),stroke=korean?3:6,margin=8+stroke/2;
      const x0=(cell-width)/2,y0=(cell-height)/2;
      const inkWidth=metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight;
      const inkHeight=metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent;
      const scale=Math.min(1,(width-2*margin)/Math.max(1,inkWidth),(height-2*margin)/Math.max(1,inkHeight));
      const middle=x+cell/2+(metrics.actualBoundingBoxLeft-metrics.actualBoundingBoxRight)*scale/2;
      const baseline=y+y0+Math.min(height-margin-metrics.actualBoundingBoxDescent*scale,Math.max(75,margin+metrics.actualBoundingBoxAscent*scale));
      if(key!==' '){
        context.font=font(pointSize*scale);context.lineWidth=stroke;
        context.strokeStyle='#f00';context.strokeText(key,middle,baseline);
        context.fillStyle='#0f0';context.fillText(key,middle,baseline);
      }
      const aspect=korean?.81:digit?.67:Math.max(.25,Math.min(.85,metrics.width/pointSize));
      this.tiles.set(key,uv(x+x0,y+y0,width,height,glyphWidth,aspect,glyphHeight));
    });
  }

  private bakeArt(images:HTMLImageElement[]){
    const context=this.art.getContext('2d')!;
    expressions.forEach((name,i)=>{
      const x=4+(i%3)*280,y=4+Math.floor(i/3)*280;
      context.save();context.beginPath();context.arc(x+136,y+136,124,0,Math.PI*2);context.clip();const img=images[i],scale=249/img.height;
      context.drawImage(img,x+136-img.width*scale/2,y+10,img.width*scale,249);context.restore();
      this.tiles.set(`expr/${name}`,uv(x,y,272,272,artSize));
    });
    poses.forEach((name,i)=>{
      const x=4+i*328,y=556,w=320,h=464,img=images[expressions.length+i],scale=Math.min(w/img.width,h/img.height);
      context.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale);
      this.tiles.set(`pose/${name}`,uv(x,y,w,h,artSize));
    });
  }

  private async bake(){
    const [oxanium,noto,...images]=await Promise.all([
      new FontFace('ScreenOxanium',`url(${new URL('fonts/oxanium.woff2',document.baseURI).href})`,{weight:'200 800'}).load(),
      new FontFace('ScreenNoto',`url(${new URL('fonts/noto-sans-kr.woff2',document.baseURI).href})`,{weight:'100 900'}).load(),
      ...(this.legacyArt?[...expressions.map(name=>loadArt(`expr/${name}`)),...poses.map(name=>loadArt(`pose/${name}`))]:[]),
    ]);
    if(this.disposed)return;
    document.fonts.add(oxanium);document.fonts.add(noto);this.faces=[oxanium,noto];
    this.bakeGlyphs();if(this.legacyArt)this.bakeArt(images);
    this.stats.bakes++;this.texture.needsUpdate=true;this.artTexture.needsUpdate=true;
  }

  get(key:string){
    const tile=this.tiles.get(key);
    if(tile)return tile;
    if(!missingGlyphs.has(key)){
      missingGlyphs.add(key);console.warn(`[screen] Missing atlas glyph ${JSON.stringify(key)}`);
    }
    return this.tiles.get('?')!;
  }

  dispose(){
    this.disposed=true;this.texture.dispose();this.artTexture.dispose();
    for(const face of this.faces)document.fonts.delete(face);
    this.faces.length=0;this.glyphs.width=this.glyphs.height=this.art.width=this.art.height=1;
  }
}
