import * as T from 'three';
import { C as hudColors } from '../ui/screen/atlas';
import { menuGlass, registerGlassBoard } from '../ui/menuGlass';

export const C={...hudColors,lavender:'#B8D2E1'};
export type Ink = CanvasRenderingContext2D;
export type Rect = { x: number; y: number; w: number; h: number };
export const baseURL = (path: string) => new URL(path, document.baseURI).href;

let menuFaces:Promise<FontFace[]>|undefined;
let menuFontUsers=0;
export async function menuFonts() {
  const faces = await (menuFaces??=Promise.all([
    new FontFace('MenuNoto', `url(${baseURL('fonts/noto-sans-kr.woff2')})`, { weight: '100 900' }).load(),
    new FontFace('MenuOxanium', `url(${baseURL('fonts/oxanium.woff2')})`, { weight: '200 800' }).load(),
  ]));
  if(++menuFontUsers===1)for(const face of faces)document.fonts.add(face);
  return () => { if(--menuFontUsers===0)for(const face of faces)document.fonts.delete(face); };
}

export function canvasTexture(source: HTMLCanvasElement | HTMLImageElement, name: string) {
  const texture = source instanceof HTMLCanvasElement ? new T.CanvasTexture(source) : new T.Texture(source);
  texture.name = `menu:${name}`;
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.premultiplyAlpha = false;
  texture.needsUpdate = true;
  return texture;
}

export const flat = (map?: T.Texture) => new T.MeshBasicMaterial({
  map: map ?? null, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  premultipliedAlpha: false, alphaTest: .006,
});

// Dense score and session tables stay legible against daylight and moving scenery.
const scorePanels=new Set(['menu:center-panel','menu:left-panel','menu:session-panel','menu:next-workout','menu:session-awards','menu:archive-panel','menu:archive-side']);
const windowAreas = new WeakMap<Ink, Rect>();
type SurfacePage = {canvas:HTMLCanvasElement;ink:Ink;texture:T.Texture;area?:Rect};
export const pendingPageBitmaps=new WeakSet<T.Texture>();

export class Surface {
  canvas = document.createElement('canvas');
  ink: Ink;
  texture: T.Texture;
  readonly mesh: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private glass: ReturnType<typeof menuGlass>;
  private area?: Rect;

  constructor(readonly w: number, readonly h: number, name: string, order: number, density = 2, private cacheSize=10, private unfoldStandalone=true, segments=w>=500?16:1) {
    if (w >= 500 && order === 10) density = Math.min(density, 1.15);
    this.canvas.width = Math.ceil(w * density);
    this.canvas.height = Math.ceil(h * density);
    this.ink = this.canvas.getContext('2d',{willReadFrequently:true})!;
    this.ink.scale(this.canvas.width / w, this.canvas.height / h);
    this.texture = canvasTexture(this.canvas, name);
    this.mesh = new T.Mesh(new T.PlaneGeometry(w / 500, h / 500, segments), flat(this.texture));
    this.mesh.name = this.texture.name;
    this.mesh.renderOrder = order;
    this.glass = menuGlass(this.mesh);
  }

  private pages=new Map<string,SurfacePage>();
  private page='';
  reservePages(count:number){this.cacheSize=count;}
  *textures(){yield this.texture;for(const slot of this.pages.values())yield slot.texture;}
  pageTexture(key:string){return key===this.page?this.texture:this.pages.get(key)?.texture;}

  private newPage():SurfacePage{
    const canvas=document.createElement('canvas');canvas.width=this.canvas.width;canvas.height=this.canvas.height;
    const ink=canvas.getContext('2d',{willReadFrequently:true})!;
    ink.scale(canvas.width/this.w,canvas.height/this.h);
    return {canvas,ink,texture:canvasTexture(canvas,this.mesh.name.slice(5))};
  }
  private trimPages(){
    while(this.pages.size>this.cacheSize){
      const first=this.pages.keys().next().value!;
      this.disposePage(this.pages.get(first)!);this.pages.delete(first);
    }
  }
  usePage(key:string){
    if(key===this.page)return false;
    this.pages.set(this.page,{canvas:this.canvas,ink:this.ink,texture:this.texture,area:this.area});
    const cached=this.pages.get(key);
    if(cached){this.pages.delete(key);Object.assign(this,cached);this.setGlass(cached.area);}
    else Object.assign(this,this.newPage());
    this.mesh.material.map=this.texture;this.page=key;
    this.trimPages();
    return !!cached;
  }

  *preparePage(key:string,draw:(ink:Ink)=>void|Generator<void>):Generator<void,T.Texture>{
    const page=this.newPage();
    let complete=false;
    try{
      yield* this.drawPage(page,draw);
      this.pages.set(key,page);this.trimPages();
      complete=true;
      if(typeof createImageBitmap==='function'){
        yield;
        const {texture,canvas}=page;
        pendingPageBitmaps.add(texture);
        void createImageBitmap(canvas,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'}).then(bitmap=>{
          if(canvas.width===1||texture===this.texture){bitmap.close();return;}
          texture.image=bitmap;texture.needsUpdate=true;
        }).catch(()=>{}).finally(()=>pendingPageBitmaps.delete(texture));
      }
      return page.texture;
    }finally{if(!complete)this.disposePage(page);}
  }

  paint(draw: (ink: Ink) => void|Generator<void>) {
    const page={canvas:this.canvas,ink:this.ink,texture:this.texture,area:this.area};
    for(const _ of this.drawPage(page,draw)){ /* Paint the live page in this frame. */ }
    this.setGlass(page.area);
  }

  private *drawPage(page:SurfacePage,draw:(ink:Ink)=>void|Generator<void>){
    const {ink,canvas,texture}=page;
    windowAreas.delete(ink);
    ink.clearRect(0,0,this.w,this.h);
    ink.save();
    const chunks=draw(ink);
    if(chunks)yield* chunks;
    ink.restore();
    page.area=windowAreas.get(ink);
    if(texture.image!==canvas){(texture.image as ImageBitmap).close();texture.image=canvas;}
    texture.needsUpdate=true;
  }

  private disposePage({texture,canvas}:SurfacePage){
    texture.dispose();
    if(texture.image!==canvas)(texture.image as ImageBitmap).close();
    canvas.width=canvas.height=1;
  }

  private setGlass(area?:Rect){
    this.area=area;
    if (area) {
      this.glass.uArBounds.value.set((area.x + area.w / 2 - this.w / 2) / 500,
        (this.h / 2 - area.y - area.h / 2) / 500, area.w / 1000, area.h / 1000);
      this.glass.uArMode.value = 1;
      const board = this.mesh.renderOrder === 10 && this.mesh.parent;
      this.glass.uArOpacity.value = scorePanels.has(this.mesh.name) ? .965
        : !board ? .70 : this.w < 500 ? .78 : .71;
      if (board) registerGlassBoard(board, this.w);
      else if(this.unfoldStandalone)this.glass.uArStarted.value = performance.now() / 1000;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.disposePage({canvas:this.canvas,ink:this.ink,texture:this.texture});
    for(const slot of this.pages.values())this.disposePage(slot);
    this.pages.clear();
  }
}

const plateFills: Record<string, string> = {
  [C.dark]: '#061D2880', [C.navy]: '#163D4E45',
  '#303552': '#367B911E', '#252943': '#204C5F23', '#242840': '#18425150',
  '#383e60': '#3C8AA22D', '#272b44': '#1336476B',
  '#404566': '#367B913D',
};

export function box(c: Ink, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string, line = 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  c.fillStyle = plateFills[fill] ?? fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke === C.dark ? C.edge + '9C' : C.edge + '86';
    c.lineWidth = Math.min(1.25, line);
    c.stroke();
  }
}

export function controlCell(c: Ink, { x, y, w, h }: Rect, action: 'secondary' | 'selected' | 'primary' = 'secondary') {
  const fill = action === 'primary' ? C.yellow : action === 'selected' ? '#82E8DC' : '#173549';
  box(c, x, y, w, h, 4, fill, action==='secondary'?C.edge:undefined, 1);
}

export function outline(c: Ink, area: Rect) {
  windowAreas.set(c, area);
}

function useFont(c: Ink, size: number, weight: number) {
  c.font = `${weight} ${size}px MenuOxanium, MenuNoto, sans-serif`;
}

export function write(c: Ink, value: string | number, x: number, y: number, size: number,
  color = C.cream, align: CanvasTextAlign = 'left', maxWidth?: number, stroke = C.dark, weight = 600, baseline: CanvasTextBaseline = 'middle') {
  const label = String(value);
  useFont(c, size, weight);
  c.textBaseline = baseline;
  c.textAlign = align;
  if (stroke) {
    c.lineJoin = 'round';
    c.lineWidth = Math.max(1, size * .035);
    c.strokeStyle = C.dark + 'A0';
    c.strokeText(label, x, y, maxWidth);
  }
  c.fillStyle = color;
  if (size >= 70 && /[A-Z0-9]/u.test(label)) {
    c.save();
    c.shadowBlur = size * .09;
    c.shadowColor = C.edge + '60';
    c.fillText(label, x, y, maxWidth);
    c.restore();
  } else c.fillText(label, x, y, maxWidth);
}

export function textWidth(c: Ink, label: string | number, size: number, weight = 600) {
  useFont(c, size, weight);
  return c.measureText(String(label)).width;
}

export function ellipsis(c: Ink, label: string, width: number, size: number, weight = 600): string {
  useFont(c, size, weight);
  if (c.measureText(label).width <= width) return label;
  const letters = [...label];
  while (letters.length && c.measureText(letters.join('') + '…').width > width) letters.pop();
  return letters.join('').trimEnd() + '…';
}

export function wrap(c: Ink, label: string, width: number, size: number, maxLines: number, weight = 700) {
  useFont(c, size, weight);
  const lines: string[] = [];
  let remaining = label.trim();
  while (remaining && lines.length < maxLines - 1 && c.measureText(remaining).width > width) {
    let split = 1;
    while (split < remaining.length && c.measureText(remaining.slice(0, split + 1)).width <= width) split++;
    const space = remaining.lastIndexOf(' ', split);
    if (space > split / 2) split = space;
    lines.push(remaining.slice(0, split).trim());
    remaining = remaining.slice(split).trim();
  }
  if (remaining) lines.push(ellipsis(c, remaining, width, size, weight));
  return lines;
}

export function wrapWords(c: Ink, label: string, width: number, size: number, maxLines: number, weight = 700) {
  useFont(c, size, weight);
  const words = label.trim().split(/\s+/u).filter(Boolean);
  const lines: string[] = [];
  let start = 0;
  while (start < words.length && lines.length < maxLines) {
    let end = start + 1;
    if (lines.length === maxLines - 1) {
      lines.push(ellipsis(c, words.slice(start).join(' '), width, size, weight));
      break;
    }
    while (end < words.length && c.measureText(words.slice(start, end + 1).join(' ')).width <= width) end++;
    lines.push(ellipsis(c, words.slice(start, end).join(' '), width, size, weight));
    start = end;
  }
  return lines;
}

export function rule(c: Ink, x: number, y: number, w: number) {
  c.fillStyle = C.edge + '3A';
  c.fillRect(x, y, w, 1.5);
}

export function place(surface: Surface, parent: Surface, x: number, y: number, depth: number) {
  surface.mesh.position.set((x - parent.w / 2) / 500, (parent.h / 2 - y) / 500, depth);
}

export function arrow(c: Ink, x: number, y: number, direction: 'up' | 'down' | 'left' | 'right', color = C.cream, size = 8) {
  const rotation = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
  c.save();
  c.translate(x, y);
  c.rotate(rotation[direction]);
  c.beginPath();
  c.moveTo(-size * .6, -size);
  c.lineTo(size * .4, 0);
  c.lineTo(-size * .6, size);
  c.strokeStyle = color;
  c.lineWidth = Math.max(2.5, size * .4);
  c.lineJoin = c.lineCap = 'round';
  c.stroke();
  c.restore();
}


export function flame(c: Ink, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  c.scale(size / 50, size / 50);
  c.beginPath();
  c.moveTo(1, -24);
  c.bezierCurveTo(20, -11, 11, -4, 21, 0);
  c.bezierCurveTo(33, 21, 7, 32, -10, 23);
  c.bezierCurveTo(-24, 16, -27, 3, -14, -9);
  c.bezierCurveTo(-15, 1, -5, 4, -4, -5);
  c.bezierCurveTo(-1, -11, -1, -17, 1, -24);
  c.fillStyle = C.coral;
  c.strokeStyle = C.dark;
  c.lineWidth = 3;
  c.stroke();
  c.fill();
  c.beginPath();
  c.moveTo(3, 1);
  c.bezierCurveTo(19, 19, 5, 26, -3, 20);
  c.bezierCurveTo(-12, 15, -5, 8, 3, 1);
  c.fillStyle = C.yellow;
  c.fill();
  c.restore();
}
