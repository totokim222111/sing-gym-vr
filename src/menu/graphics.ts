import * as T from 'three';
import { C } from '../ui/screen/atlas';
import { menuGlass, registerGlassBoard } from '../ui/menuGlass';

export { C };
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

const windowAreas = new WeakMap<Ink, Rect>();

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

  private pages=new Map<string,{canvas:HTMLCanvasElement;ink:Ink;texture:T.Texture;area?:Rect}>();
  private page='';
  reservePages(count:number){this.cacheSize=count;}
  *textures(){yield this.texture;for(const slot of this.pages.values())yield slot.texture;}
  usePage(key:string){
    if(key===this.page)return false;
    this.pages.set(this.page,{canvas:this.canvas,ink:this.ink,texture:this.texture,area:this.area});
    const cached=this.pages.get(key);
    if(cached){this.pages.delete(key);Object.assign(this,cached);this.setGlass(cached.area);}
    else{
      const canvas=document.createElement('canvas');canvas.width=this.canvas.width;canvas.height=this.canvas.height;
      this.canvas=canvas;this.ink=canvas.getContext('2d',{willReadFrequently:true})!;
      this.ink.scale(canvas.width/this.w,canvas.height/this.h);
      this.texture=canvasTexture(canvas,this.mesh.name);
    }
    this.mesh.material.map=this.texture;this.page=key;
    while(this.pages.size>this.cacheSize){const first=this.pages.keys().next().value!;const old=this.pages.get(first)!;old.texture.dispose();old.canvas.width=1;this.pages.delete(first);}
    return !!cached;
  }

  paint(draw: (ink: Ink) => void) {
    windowAreas.delete(this.ink);
    this.ink.clearRect(0, 0, this.w, this.h);
    this.ink.save();
    draw(this.ink);
    this.ink.restore();
    this.setGlass(windowAreas.get(this.ink));
    this.texture.needsUpdate = true;
  }

  private setGlass(area?:Rect){
    this.area=area;
    if (area) {
      this.glass.uArBounds.value.set((area.x + area.w / 2 - this.w / 2) / 500,
        (this.h / 2 - area.y - area.h / 2) / 500, area.w / 1000, area.h / 1000);
      this.glass.uArMode.value = 1;
      const board = this.mesh.renderOrder === 10 && this.mesh.parent;
      this.glass.uArOpacity.value = !board ? .70 : this.w < 500 ? .78 : .71;
      if (board) registerGlassBoard(board, this.w);
      else if(this.unfoldStandalone)this.glass.uArStarted.value = performance.now() / 1000;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
    this.canvas.width = this.canvas.height = 1;for(const slot of this.pages.values()){slot.texture.dispose();slot.canvas.width=1;}this.pages.clear();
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
  c.roundRect(x, y, w, h, stroke ? Math.min(w, h) / 2 : r);
  c.fillStyle = plateFills[fill] ?? fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke === C.dark ? C.edge + '9C' : C.edge + '86';
    c.lineWidth = Math.min(1.25, line);
    c.stroke();
  }
}

export function accentPill(c: Ink, { x, y, w, h }: Rect, action: 'selected' | 'primary') {
  const primary = action === 'primary';
  const compact = h < 30;
  const tint = c.createLinearGradient(x, y, x, y + h);
  tint.addColorStop(0, primary ? '#FFECB0FA' : C.edge);
  tint.addColorStop(.48, primary ? C.yellow + 'F5' : '#8DE8F1');
  tint.addColorStop(1, primary ? '#E5AB38EF' : '#7DDEEA');

  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(w, h) / 2);
  c.fillStyle = tint;
  c.fill();
  c.strokeStyle = primary ? '#FFF3C5' : C.edge;
  c.lineWidth = compact ? .75 : 1.5;
  c.stroke();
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
  c.fillStyle = size >= 70 || color === C.navy ? color : C.cream;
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

export function sticker(c: Ink, label: string, r: Rect, color = C.yellow, size = 29, muted = false) {
  const { x, y, w, h } = r;
  box(c, x, y, w, h, h / 2, muted ? '#2D819B22' : '#397B8D49', muted ? C.edge : color);
  const opacity = c.globalAlpha;
  c.globalAlpha = 1;
  write(c, label, x + w / 2, y + h / 2, size, C.cream, 'center', w - 12, C.dark, 700);
  c.globalAlpha = opacity;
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
