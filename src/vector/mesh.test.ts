import { describe, expect, it, vi } from 'vitest';
import { decodeVectorMesh, loadVectorMesh, makeVectorMesh } from './mesh';

function triangle(wide = false) {
  const raw = new ArrayBuffer(20 + 3 * 12 + 3 * (wide ? 4 : 2));
  const view = new DataView(raw);
  view.setUint32(0, 0x56454331);
  view.setUint32(4, 3, true);
  view.setUint32(8, 3, true);
  view.setUint32(12, wide ? 4 : 0, true);
  view.setFloat32(16, 1.25, true);
  for (let i = 0; i < 3; i++) {
    view.setInt16(20 + 12 * i + i * 2, 4096, true);
    view.setUint8(26 + 12 * i, 128);
    view.setUint8(29 + 12 * i, 255);
    view.setUint8(30 + 12 * i, i);
    if (wide) view.setUint32(56 + 4 * i, i, true);
    else view.setUint16(56 + 2 * i, i, true);
  }
  return raw;
}

describe('VEC1 vector mesh', () => {
  it('decodes indexed geometry, part tags and linear colors', () => {
    const data = decodeVectorMesh(triangle());
    expect(data.aspect).toBe(1.25);
    expect(data.triangles).toBe(1);
    expect([...data.geometry.index!.array]).toEqual([0, 1, 2]);
    expect([...data.geometry.attributes.part.array]).toEqual([0, 1, 2]);
    expect(data.geometry.attributes.position.getX(0)).toBe(.5);
    expect(data.geometry.attributes.paint.getX(0)).toBeCloseTo(.21586, 5);
    expect(data.geometry.attributes.paint.getW(0)).toBe(1);
    const mesh = makeVectorMesh(data);
    expect(mesh.geometry.groups).toHaveLength(0);
    expect(mesh.material.forceSinglePass).toBe(true);
  });

  it('supports the wide-index layout', () => {
    expect(decodeVectorMesh(triangle(true)).geometry.index!.array).toBeInstanceOf(Uint32Array);
  });

  it('rejects truncation, invalid mesh indices and unknown part tags', () => {
    expect(() => decodeVectorMesh(triangle().slice(0, -1))).toThrow('layout');
    const raw = triangle();
    const view = new DataView(raw);
    view.setUint16(56, 3, true);
    expect(() => decodeVectorMesh(raw)).toThrow('index');
    view.setUint8(30, 6);
    expect(() => decodeVectorMesh(raw)).toThrow('metadata');
  });

  it('fetches binary assets and reports HTTP errors with their path', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(triangle())).mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetch);
    try {
      expect((await loadVectorMesh('/coach.vec')).triangles).toBe(1);
      await expect(loadVectorMesh('/missing.vec')).rejects.toThrow('404: /missing.vec');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
