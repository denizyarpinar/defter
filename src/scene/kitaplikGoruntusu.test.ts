import { describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import { boslukIzgarasi, KitaplikCekici, parcaPlani, tuvaliBirak } from './kitaplikGoruntusu';
import { pikselButcesi } from './sirtAlanlari';
import { parseBook, parseLibrary } from '../model/parse';
import type { Stage } from './renderer';
import type { Library3D } from './library3d';
import { frame } from './frame';

describe('capture helpers without WebGL', () => {
  it('tiles a capture larger than the drawing buffer without gaps or overlaps', () => {
    const size = { w: 2003, h: 1301 }, tiles = parcaPlani(size, { w: 590, h: 820 });
    expect(tiles.reduce((sum, p) => sum + p.w * p.h, 0)).toBe(size.w * size.h);
    for (const [i, a] of tiles.entries()) {
      expect(a.x + a.w).toBeLessThanOrEqual(size.w); expect(a.y + a.h).toBeLessThanOrEqual(size.h);
      expect(a.w).toBeLessThanOrEqual(590); expect(a.h).toBeLessThanOrEqual(820);
      for (const b of tiles.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  });
  it('rejects invalid tile sizes rather than looping forever', () => {
    expect(() => parcaPlani({ w: 1, h: 1 }, { w: 0, h: 1 })).toThrow();
  });
  it('all zero alpha is empty, RGB alone does not count', () => {
    const data = new Uint8Array(8 * 8 * 4); data[0] = 255;
    expect(boslukIzgarasi(data, 8, 8)).toBe(true);
    data[3] = 1; expect(boslukIzgarasi(data, 8, 8)).toBe(false);
  });
  it('lowers PR to respect the MP ceiling, never below 1 or above 2', () => {
    const budget = pikselButcesi({ w: 1800, h: 1200 }, 2);
    expect(budget.pr).toBeLessThan(2); expect(budget.pr).toBeGreaterThanOrEqual(1);
    expect(budget.mp).toBeLessThanOrEqual(4); expect(budget.sinirli).toBe(false);
    const limited = pikselButcesi({ w: 4000, h: 2000 }, 2);
    expect(limited.pr).toBe(1); expect(limited.sinirli).toBe(true);
  });
  it('release makes the canvas and its MP zero', () => {
    const canvas = { width: 1180, height: 820 } as HTMLCanvasElement;
    tuvaliBirak(canvas);
    expect([canvas.width, canvas.height, canvas.width * canvas.height / 1e6]).toEqual([0, 0, 0]);
  });
  it('restores a flying book and renderer state even when rendering throws', () => {
    const group = new Group(); group.position.set(1, 2, 3); group.scale.setScalar(.8); group.rotation.set(.3, .2, .4); group.userData.dims = { t: 17 };
    const saved = { position: group.position.clone(), quaternion: group.quaternion.clone(), scale: group.scale.clone() };
    const target = {}, viewport = vi.fn(), scissor = vi.fn(), scissorTest = vi.fn(), setRenderTarget = vi.fn();
    const renderer = {
      getPixelRatio: () => 1, getDrawingBufferSize: (v: { set(w: number, h: number): void }) => { v.set(590, 820); return v; },
      getRenderTarget: () => target, setRenderTarget, setViewport: viewport, setScissor: scissor, setScissorTest: scissorTest,
      render: () => { expect(group.position.toArray()).toEqual([4, 3, .4]); throw new Error('test render failure'); }
    };
    const camera = new PerspectiveCamera(), stage = { scene: new Scene(), camera, renderer } as unknown as Stage;
    const lib = { hasPile: false, groups: new Map([['book', group]]), evPozlari: () => [{ id: 'book', raf: 0, pos: [4, 3, .4], quat: [0, 0, 0, 1], boyut: [.17, .7, .54] }] } as unknown as Library3D;
    const data = { library: parseLibrary({}), books: new Map([['book', parseBook('book', null)]]) };
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) });
    const dirtyBefore = frame.dirty;
    try {
      frame.dirty = false;
      expect(() => new KitaplikCekici(stage, lib, data).cek({ w: 590, h: 820 })).toThrow('test render failure');
      expect(group.position.toArray()).toEqual(saved.position.toArray());
      expect(group.quaternion.toArray()).toEqual(saved.quaternion.toArray());
      expect(group.scale.toArray()).toEqual(saved.scale.toArray());
      expect(scissorTest).toHaveBeenLastCalledWith(false); expect(setRenderTarget).toHaveBeenLastCalledWith(target);
      expect(viewport).toHaveBeenLastCalledWith(0, 0, 590, 820); expect(scissor).toHaveBeenLastCalledWith(0, 0, 590, 820);
      expect(frame.dirty).toBe(true); expect(camera.position.toArray()).toEqual([0, 0, 0]);
    } finally { frame.dirty = dirtyBefore; vi.unstubAllGlobals(); }
  });
});
