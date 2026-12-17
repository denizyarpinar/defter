import { Vector2, type PerspectiveCamera } from 'three';
import { newArrivals } from '../model/library';
import { frame } from './frame';
import type { Library3D, LibraryData } from './library3d';
import type { Stage } from './renderer';
import { kitaplikKamerasi, pikselButcesi, rafAlanlari, rafKamerasi, sirtAlanlari, yaklasma, yiginAlani, type Boyut } from './sirtAlanlari';

export interface Parca { x: number; y: number; w: number; h: number }
export function parcaPlani(boyut: Boyut, buffer: Boyut): Parca[] {
  if ([boyut.w, boyut.h, buffer.w, buffer.h].some(n => !Number.isInteger(n) || n <= 0)) throw new RangeError('capture size');
  const out: Parca[] = [];
  for (let y = 0; y < boyut.h; y += buffer.h) for (let x = 0; x < boyut.w; x += buffer.w) {
    out.push({ x, y, w: Math.min(buffer.w, boyut.w - x), h: Math.min(buffer.h, boyut.h - y) });
  }
  return out;
}

// 8 × 8 sample centres, including the small-tile case.
export function boslukIzgarasi(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): boolean {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const px = Math.min(w - 1, Math.floor((x + .5) * w / 8)), py = Math.min(h - 1, Math.floor((y + .5) * h / 8));
    if (rgba[(py * w + px) * 4 + 3] > 0) return false;
  }
  return true;
}

export function tuvaliBirak(tuval: HTMLCanvasElement): void { tuval.width = tuval.height = 0; }
export interface CekimSecimi { yedek?: boolean }
export interface RafOdak { raf: number }
export interface KitaplikGoruntusu {
  tuval: HTMLCanvasElement; w: number; h: number; pr: number; readonly mp: number; sure: number;
  yol: 'drawImage' | 'readPixels'; bosKopya: boolean; sinirli: boolean;
  kitaplar: ReturnType<typeof sirtAlanlari>;
  raflar: (ReturnType<typeof rafAlanlari>[number] & { ad: string })[];
  yigin: ReturnType<typeof yiginAlani>; yeniGelenler: { id: string; baslik: string }[];
  kamera: PerspectiveCamera; birak(): void;
}

// One lazily allocated 2D surface, shared by successive captures; no extra WebGL context.
export class KitaplikCekici {
  private tuval: HTMLCanvasElement | null = null;
  constructor(private readonly stage: Stage, private readonly library: Library3D, private readonly data: LibraryData) {}

  get tuvalMp(): number { return this.tuval ? this.tuval.width * this.tuval.height / 1e6 : 0; }
  birak(): void { if (this.tuval) tuvaliBirak(this.tuval); }

  cek(boyut: Boyut, odak?: RafOdak, sec?: CekimSecimi): KitaplikGoruntusu {
    if (![boyut.w, boyut.h].every(n => Number.isFinite(n) && n > 0)) throw new RangeError('capture size');
    const start = performance.now(), { renderer, scene } = this.stage;
    const count = this.data.library.raflar.length, poses = this.library.evPozlari();
    if (odak && (!Number.isInteger(odak.raf) || odak.raf < 0 || odak.raf >= count)) throw new RangeError('shelf index');
    let size = { w: Math.ceil(boyut.w), h: Math.ceil(boyut.h) };
    const makeCamera = () => odak ? rafKamerasi(odak.raf, count, size) : kitaplikKamerasi('shelf', { shelfCount: count, pile: this.library.hasPile }, size);
    let camera = makeCamera();
    if (odak) {
      const areas = sirtAlanlari(poses.filter(p => p.raf === odak.raf), camera, size);
      size = { w: yaklasma(areas, size).cekimW, h: size.h };
      camera = makeCamera();
    }
    const budget = pikselButcesi(size, renderer.getPixelRatio());
    const canvas = this.tuval ??= document.createElement('canvas');
    canvas.width = budget.w; canvas.height = budget.h;
    const ctx = canvas.getContext('2d')!;
    const buffer = renderer.getDrawingBufferSize(new Vector2()), rendererPr = renderer.getPixelRatio();
    const target = renderer.getRenderTarget();
    const saved = poses.flatMap(p => {
      const group = this.library.groups.get(p.id);
      return group ? [{ group, pos: group.position.clone(), quat: group.quaternion.clone(), scale: group.scale.clone(), home: p }] : [];
    });
    let yol: KitaplikGoruntusu['yol'] = 'drawImage', bosKopya = false;
    try {
      for (const { group, home } of saved) {
        group.position.fromArray(home.pos); group.quaternion.fromArray(home.quat);
        // Homes include scale in their dimensions; meshes keep the original dimensions.
        const original = group.userData.dims as { t: number };
        group.scale.setScalar(home.boyut[0] / (original.t * .01));
        group.updateMatrixWorld(true);
      }
      renderer.setRenderTarget(null); renderer.setScissorTest(true);
      for (const tile of parcaPlani({ w: budget.w, h: budget.h }, { w: buffer.x, h: buffer.y })) {
        camera.setViewOffset(budget.w, budget.h, tile.x, tile.y, tile.w, tile.h);
        // Device-pixel rounding must not change the CSS camera used by hit boxes.
        camera.aspect = size.w / size.h; camera.updateProjectionMatrix();
        renderer.setViewport(0, 0, tile.w / rendererPr, tile.h / rendererPr);
        renderer.setScissor(0, 0, tile.w / rendererPr, tile.h / rendererPr);
        renderer.render(scene, camera);
        // This render, copy, validation and fallback are synchronous, even during a tween.
        ctx.drawImage(renderer.domElement, 0, buffer.y - tile.h, tile.w, tile.h, tile.x, tile.y, tile.w, tile.h);
        const blank = boslukIzgarasi(ctx.getImageData(tile.x, tile.y, tile.w, tile.h).data, tile.w, tile.h);
        bosKopya ||= blank;
        if (blank || sec?.yedek) {
          yol = 'readPixels';
          const gl = renderer.getContext(), pixels = new Uint8Array(tile.w * tile.h * 4);
          gl.readPixels(0, 0, tile.w, tile.h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const image = ctx.createImageData(tile.w, tile.h);
          for (let y = 0; y < tile.h; y++) for (let x = 0; x < tile.w; x++) {
            const from = ((tile.h - 1 - y) * tile.w + x) * 4, to = (y * tile.w + x) * 4;
            const alpha = pixels[from + 3], factor = alpha ? 255 / alpha : 0;
            for (let c = 0; c < 3; c++) image.data[to + c] = Math.round(pixels[from + c] * factor);
            image.data[to + 3] = alpha;
          }
          ctx.putImageData(image, tile.x, tile.y);
        }
      }
    } finally {
      for (const { group, pos, quat, scale } of saved) {
        group.position.copy(pos); group.quaternion.copy(quat); group.scale.copy(scale); group.updateMatrixWorld(true);
      }
      camera.clearViewOffset();
      renderer.setRenderTarget(target); renderer.setScissorTest(false);
      renderer.setViewport(0, 0, buffer.x / rendererPr, buffer.y / rendererPr);
      renderer.setScissor(0, 0, buffer.x / rendererPr, buffer.y / rendererPr);
      frame.dirty = true;
    }
    // Klasik also exposes the existing #app gradient where the finite room geometry
    // ends (notably tall screens). Composite only behind transparent WebGL pixels.
    const app = renderer.domElement.closest('#app');
    if (app) {
      const style = getComputedStyle(app), rx = canvas.width * 1.2, ry = canvas.height * .9;
      ctx.save(); ctx.globalCompositeOperation = 'destination-over';
      ctx.translate(canvas.width * .5, canvas.height * .4); ctx.scale(rx, ry);
      const background = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      background.addColorStop(0, style.getPropertyValue('--stageA').trim());
      background.addColorStop(1, style.getPropertyValue('--stageB').trim());
      ctx.fillStyle = background; ctx.fillRect(-.5 / 1.2, -.4 / .9, 1 / 1.2, 1 / .9); ctx.restore();
    }
    return {
      tuval: canvas, w: size.w, h: size.h, pr: budget.pr, get mp() { return canvas.width * canvas.height / 1e6; },
      sure: performance.now() - start, yol, bosKopya, sinirli: budget.sinirli,
      kitaplar: sirtAlanlari(poses, camera, size),
      raflar: rafAlanlari(count, camera, size).map(r => ({ ...r, ad: this.data.library.raflar[r.sira].ad })),
      yigin: yiginAlani(poses, camera, size),
      yeniGelenler: newArrivals(this.data.library, this.data.books).map(id => ({ id, baslik: this.data.books.get(id)!.baslik })),
      kamera: camera, birak: () => this.birak()
    };
  }
}
