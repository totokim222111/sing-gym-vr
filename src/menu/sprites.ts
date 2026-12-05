import * as T from 'three';
import { canvasTexture, flat } from './graphics';
import type { Ink, Rect } from './graphics';
import { menuGlass } from '../ui/menuGlass';

export class SpriteAtlas {
  private canvas = document.createElement('canvas');
  private context: Ink;
  readonly texture: T.Texture;

  constructor(width: number, height: number, name: string) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.context = this.canvas.getContext('2d')!;
    this.texture = canvasTexture(this.canvas, name);
  }

  paint(tile: Rect, draw: (c: Ink) => void, density = 1, dirty = true) {
    const c = this.context;
    c.clearRect(tile.x, tile.y, tile.w, tile.h);
    c.save();
    c.translate(tile.x, tile.y);
    c.scale(density, density);
    draw(c);
    c.restore();
    if(dirty)this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.canvas.width = this.canvas.height = 1;
  }
}

/** A small group of animated quads sharing one padded, straight-alpha texture. */
export class Sprites {
  private geometry = new T.BufferGeometry();
  private position: T.BufferAttribute;
  private uv: T.BufferAttribute;
  private rgba: T.BufferAttribute;
  private count = 0;
  private segments: number;
  readonly mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;

  constructor(private atlas: SpriteAtlas, capacity: number, order: number) {
    this.segments = atlas.texture.name === 'menu:song-atlas' ? 8 : 1;
    const quads = capacity * this.segments;
    this.position = new T.BufferAttribute(new Float32Array(quads * 12), 3).setUsage(T.DynamicDrawUsage);
    this.uv = new T.BufferAttribute(new Float32Array(quads * 8), 2).setUsage(T.DynamicDrawUsage);
    this.rgba = new T.BufferAttribute(new Float32Array(quads * 16), 4).setUsage(T.DynamicDrawUsage);
    const indices = [];
    for (let i = 0; i < quads; i++) indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    this.geometry.setIndex(indices);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('uv', this.uv);
    this.geometry.setAttribute('color', this.rgba);
    const material = flat(atlas.texture);
    material.vertexColors = true;
    this.mesh = new T.Mesh(this.geometry, material);
    if(atlas.texture.name!=='menu:punch-labels')menuGlass(this.mesh);
    this.mesh.name = atlas.texture.name + '-sprites';
    this.mesh.renderOrder = order;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  begin() { this.count = 0; }

  quad(tile: Rect, x: number, y: number, z: number, width: number, height: number, opacity = 1, angle = 0, yaw = 0) {
    if (opacity <= 0) return;
    const start = this.count;
    this.count += this.segments;
    const { width: tw, height: th } = this.atlas.texture.image as HTMLCanvasElement;
    const u0 = tile.x / tw, u1 = (tile.x + tile.w) / tw;
    const v0 = 1 - (tile.y + tile.h) / th, v1 = 1 - tile.y / th;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const yawCos = Math.cos(yaw), yawSin = Math.sin(yaw);
    for (let segment = 0; segment < this.segments; segment++) {
      const i = (start + segment) * 4;
      for (let corner = 0; corner < 4; corner++) {
        const right = corner === 1 || corner === 2, top = corner >= 2;
        const u = (segment + Number(right)) / this.segments;
        const dx = (u - .5) * width;
        const dy = (top ? .5 : -.5) * height;
        const horizontal = dx * cos - dy * sin;
        this.position.setXYZ(i + corner, x + horizontal * yawCos, y + dx * sin + dy * cos, z - horizontal * yawSin);
        this.uv.setXY(i + corner, u0 + u * (u1 - u0), top ? v1 : v0);
        this.rgba.setXYZW(i + corner, 1, 1, 1, opacity);
      }
    }
  }

  end() {
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, this.count * 6);
    this.position.needsUpdate = this.uv.needsUpdate = this.rgba.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.geometry.dispose();
  }
}
