import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, BoxGeometry, Mesh, Scene, Texture } from 'three';
import { parseBook, parseLibrary } from '../model/parse';
import { Library3D } from '../scene/library3d';
import { makeMaterials } from '../scene/materials';
import { bookScale, buildCase, shelfBottom, shelfPitch } from '../scene/bookcase';
import { bookDims } from '../scene/books';
import { PLATE_H, PLATE_W } from '../scene/textures';
import { BASE, BD, BW, BX, SH, U } from '../scene/units';
// Reuse D1-2's projection/zoom helpers, never recreate the projection math in the panel.
import { kitaplikKamerasi, rafAlanlari, rafKamerasi, sirtAlanlari, yaklasma } from '../scene/sirtAlanlari';
import type { Boyut } from '../scene/sirtAlanlari';
import type { KitaplikGoruntusu } from '../scene/kitaplikGoruntusu';
import type { IkiKitapDuzeni } from '../okuma/ikiKitap';
import { CanvasBudget, DESKTOP_LIMITS } from '../okuma/canvasButcesi';
// @ts-expect-error Node built-in used by this test; the project has no @types/node dependency.
import { readFileSync } from 'node:fs';
import { dilAyarla } from '../dil';
import { GECIS_MS, KASA, KENAR, MiniKitaplikCore, bantYerlesimi, ileriHedef, komsuDugmesi, levhaKutusu, panelKutusu, rafAdimi, rafBandi,
  rafCekimYuksekligi, rafSayisiKameradan, rafTabani, sirtDugmeleri, tekRafDonusumu, yiginDugmesi } from './miniKitaplik';
import type { Gecis, PanelActions, PanelRenderer, PanelViewState } from './miniKitaplik';

vi.mock('../scene/textures', async importOriginal => {
  const original = await importOriginal<typeof import('../scene/textures')>();
  const texture = () => new Texture();
  return { ...original, woodTex: texture, floorTex: texture, plasterTex: texture,
    clothNoise: texture, pagesTex: texture, plateTex: () => ({ map: texture(), bumpMap: texture() }) };
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

// Real Library3D homes. `tall` puts, first on every shelf, a book of the tallest possible height (bookDims h = 74).
const TALL = Array.from({ length: 400 }, (_, i) => `tall-${i}`).filter(id => bookDims(parseBook(id, null)).h === 74);
function realLibrary(count: number, perShelf: number, tall = true) {
  const shelves = Array.from({ length: count }, (_, i) => ({ ad: `Shelf ${i}`,
    kitaplar: [...(tall ? [TALL[i]] : []), ...Array.from({ length: perShelf }, (_, j) => `b-${i}-${j}`)] }));
  const library = parseLibrary({ raflar: shelves });
  const books = new Map(library.raflar.flatMap(s => s.kitaplar).map(id => [id, parseBook(id, null)]));
  makeMaterials(library.oda);
  const lib = new Library3D(new Scene(), { library, books }); lib.layout(true);
  return { lib, homes: lib.evPozlari(), library };
}
const inside = (pts: [number, number][], x: number, y: number) => {
  let ok = false;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const [xa, ya] = pts[a], [xb, yb] = pts[b];
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) ok = !ok;
  }
  return ok;
};
function neighbourSamplesVisible(c: ReturnType<typeof capture>, band: ReturnType<typeof rafBandi>, shelf: number, count: number) {
  const boxes = [...c.kitaplar.filter(b => b.raf !== shelf).map(b => b.kutu),
    ...Array.from({ length: count }, (_, j) => j).filter(j => j !== shelf).map(j => levhaKutusu(c.kamera, c, j, count))];
  const p = band.levha;
  let hits = 0;
  for (const b of boxes) for (let y = b.y + .125; y < b.y + b.h; y += .25) for (let x = b.x + .125; x < b.x + b.w; x += .25) {
    if (inside(band.sekil, x, y) && !(x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h)) hits++;
  }
  return hits;
}
// The same camera/size choice as KitaplikCekici.cek (D1-2) and the panel's taller retry, without drawing.
function capture(homes: ReturnType<typeof realLibrary>['homes'], count: number, size: Boyut, raf?: number, pile = false, retried = false): {
  w: number; h: number; pr: number; kamera: ReturnType<typeof rafKamerasi>; kitaplar: ReturnType<typeof sirtAlanlari>; raflar: { sira: number; kutu: Boyut & { x: number; y: number }; ad: string }[];
} {
  let w = size.w, camera = raf === undefined ? kitaplikKamerasi('shelf', { shelfCount: count, pile }, size) : rafKamerasi(raf, count, size);
  if (raf !== undefined) {
    w = yaklasma(sirtAlanlari(homes.filter(p => p.raf === raf), camera, size), size).cekimW;
    camera = rafKamerasi(raf, count, { w, h: size.h });
  }
  const s = { w, h: size.h };
  const c = { w, h: size.h, pr: 2, kamera: camera, kitaplar: sirtAlanlari(homes, camera, s),
    raflar: rafAlanlari(count, camera, s).map(r => ({ ...r, ad: `Shelf ${r.sira}` })) };
  if (raf !== undefined && !retried) {
    const h = rafCekimYuksekligi(c, raf, count);
    if (h > size.h) return capture(homes, count, { w: size.w, h }, raf, pile, true);
  }
  return c;
}

describe('D1-3 panel geometry', () => {
  it('places the half over the future B box, and rejects phones', () => {
    expect(panelKutusu('yan', { w: 1180, h: 820 })).toEqual({ x: 590, y: 0, w: 590, h: 820 });
    expect(panelKutusu('ust', { w: 820, h: 1180 })).toEqual({ x: 0, y: 590, w: 820, h: 590 });
    expect(panelKutusu('yan', { w: 1920, h: 1080 })).toEqual({ x: 960, y: 0, w: 960, h: 1080 });
    expect(panelKutusu('ust', { w: 390, h: 844 })).toBeNull();
    expect(panelKutusu(null, { w: 1180, h: 820 })).toBeNull();
  });
  it('sorts only the requested shelf without mutating its neighbours', () => {
    const b = (id: string, raf: number, x: number) => ({ id, raf, ham: { x, y: 0, w: 45, h: 100 }, kutu: { x, y: 0, w: 45, h: 100 } });
    const books = [b('right', 0, 100), b('neighbour', 1, 0), b('left', 0, 10)];
    expect(sirtDugmeleri(books, 0).map(b => b.id)).toEqual(['left', 'right']);
    expect(books[0].id).toBe('right');
  });
  it('expands the arrivals hit area around its centre, keeping it inside the image', () => {
    const size = { w: 590, h: 760 };
    expect(yiginDugmesi(null, size)).toBeNull();
    for (const p of [{ x: 0, y: 0, w: 1, h: 2 }, { x: 580, y: 750, w: 10, h: 10 }, { x: 50, y: 80, w: 90, h: 20 }]) {
      const b = yiginDugmesi(p, size)!;
      expect(b.w).toBeGreaterThanOrEqual(44); expect(b.h).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(size.w); expect(b.y + b.h).toBeLessThanOrEqual(size.h);
    }
  });
});

describe('D1-3 V2 single shelf band', () => {
  it('mirrors the scene constants and the real name plate meshes', () => {
    expect([KASA.BX, KASA.BW, KASA.BD, KASA.BASE, KASA.SH, KASA.U]).toEqual([BX, BW, BD, BASE, SH, U]);
    expect([KASA.LEVHA_W * U, KASA.LEVHA_H * U]).toEqual([PLATE_W, PLATE_H]);
    for (const n of [2, 3, 4, 5, 6]) {
      expect(rafAdimi(n)).toBeCloseTo(shelfPitch(n), 9);
      const scene = new Scene(); makeMaterials(parseLibrary({ raflar: [] }).oda);
      buildCase(scene, Array.from({ length: n }, (_, i) => ({ name: `S${i}`, decor: null })));
      const plates: Box3[] = [];
      scene.traverse(o => { if (o instanceof Mesh && o.geometry instanceof BoxGeometry && o.geometry.parameters.width === PLATE_W) plates.push(new Box3().setFromObject(o)); });
      expect(plates).toHaveLength(n);
      plates.sort((a, b) => b.min.y - a.min.y).forEach((p, i) => {
        expect(rafTabani(i, n)).toBeCloseTo(shelfBottom(i, n), 9);
        const z = rafTabani(i, n) - KASA.LEVHA_ALT;
        expect(p.min.y / U).toBeCloseTo(z - KASA.LEVHA_H / 2, 6); expect(p.max.y / U).toBeCloseTo(z + KASA.LEVHA_H / 2, 6);
        expect(p.min.x / U).toBeCloseTo(BX + BW / 2 - KASA.LEVHA_W / 2, 6); expect(p.max.x / U).toBeCloseTo(BX + BW / 2 + KASA.LEVHA_W / 2, 6);
        expect(p.min.z / U).toBeCloseTo(BD + KASA.LEVHA_ON - KASA.LEVHA_D / 2, 6); expect(p.max.z / U).toBeCloseTo(BD + KASA.LEVHA_ON + KASA.LEVHA_D / 2, 6);
      });
    }
  });
  it('reads the shelf count back from the D1-2 shelf camera', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) for (let i = 0; i < n; i++) for (const size of [{ w: 566, h: 820 }, { w: 796, h: 590 }, { w: 1400, h: 590 }]) {
      expect(rafSayisiKameradan(rafKamerasi(i, n, size), i)).toBe(n);
    }
  });
  for (const count of [2, 3, 4, 5, 6]) for (const [w, h] of [[590, 820], [820, 590]]) {
    it(`real Library3D ${count} shelves ${w}x${h}: band has no neighbour pixels, covers its shelf, spines >=44x44`, () => {
      const perShelf = Math.floor((352 - 9 + 1.2) / (17 * bookScale(count) + 1.2)) - 1, { homes } = realLibrary(count, perShelf);
      const image = { w, h }, request = { w: w - 2 * KENAR, h };
      for (let shelf = 0; shelf < count; shelf++) {
        const c = capture(homes, count, request, shelf), band = rafBandi(c, shelf, rafSayisiKameradan(c.kamera, shelf));
        expect(band.kesisim).toBe(0);
        // Independent check: sample every neighbouring book/plate box on a 1/4 px grid; no sample may fall inside the
        // visible shape unless the own (front-most) plate covers it.
        expect(neighbourSamplesVisible(c, band, shelf, count)).toBe(0);
        expect(band.tasma).toBeLessThanOrEqual(1.5);
        expect(band.levha.y).toBeGreaterThanOrEqual(band.bant.y - 1.5); expect(band.levha.y + band.levha.h).toBeLessThanOrEqual(band.bant.y + band.bant.h + 1.5);
        expect(band.bant.x).toBe(0); expect(band.bant.w).toBeCloseTo(c.w, 6);
        const spines = sirtDugmeleri(c.kitaplar, shelf);
        expect(spines).toHaveLength(perShelf + 1);
        for (const b of spines) {
          const visibleH = Math.min(b.kutu.y + b.kutu.h, band.bant.y + band.bant.h) - Math.max(b.kutu.y, band.bant.y);
          expect(b.kutu.w).toBeGreaterThanOrEqual(44); expect(visibleH).toBeGreaterThanOrEqual(44);
        }
        // Placement: centred vertically, never taller than the image, only horizontal overflow.
        const { yer, genislik } = bantYerlesimi(band.bant, image, 2);
        expect(yer.y).toBeGreaterThanOrEqual(0); expect(yer.y + yer.h).toBeLessThanOrEqual(h);
        expect(Math.abs(yer.y + yer.h / 2 - h / 2)).toBeLessThanOrEqual(.5);
        expect(yer.x).toBe(KENAR); expect(genislik).toBe(Math.max(w, c.w + 2 * KENAR));
      }
    });
  }
  it('the general frame band of each shelf is free of neighbours too (zoom start)', () => {
    for (const count of [2, 5, 6]) {
      const { homes, lib } = realLibrary(count, 6);
      for (const size of [{ w: 590, h: 760 }, { w: 820, h: 530 }]) {
        const c = capture(homes, count, size, undefined, lib.hasPile);
        expect(c.raflar).toHaveLength(count);
        for (let shelf = 0; shelf < count; shelf++) {
          const band = rafBandi(c, shelf, c.raflar.length);
          expect(band.kesisim).toBe(0);
          expect(band.bant.x).toBeGreaterThan(0); expect(band.bant.x + band.bant.w).toBeLessThan(size.w);
          const target = ileriHedef(band.bant, size), z = tekRafDonusumu(band.bant, target);
          expect(band.bant.x * z.s + z.tx).toBeCloseTo(KENAR); expect(band.bant.w * z.s).toBeCloseTo(size.w - 2 * KENAR);
          expect((band.bant.y + band.bant.h / 2) * z.s + z.ty).toBeCloseTo(size.h / 2);
        }
      }
    }
  });
  for (const box of [{ x: 12, y: 70, w: 300, h: 90 }, { x: 100, y: 0, w: 500, h: 50 }, { x: 0, y: 250, w: 200, h: 200 }]) {
    it(`zoom maps the band onto its target (${box.x},${box.y})`, () => {
      const to = { x: 12, y: 300, w: 566, h: 140 }, a = tekRafDonusumu(box, to);
      expect(box.x * a.s + a.tx).toBeCloseTo(to.x); expect(box.w * a.s).toBeCloseTo(to.w);
      expect((box.y + box.h / 2) * a.s + a.ty).toBeCloseTo(to.y + to.h / 2);
    });
  }
});

function fixture(count = 3) {
  vi.useFakeTimers();
  const sceneListeners = new Set<() => void>(), sizeListeners = new Set<() => void>(), keys = new Set<(e: KeyboardEvent) => void>();
  let layout: IkiKitapDuzeni | null = 'yan', shelves = count, reduced = true, width = 590;
  let state: PanelViewState | undefined, actions: PanelActions | undefined;
  const release = vi.fn(), selected = vi.fn(), budget = new CanvasBudget(DESKTOP_LIMITS);
  const libraries = new Map<number, ReturnType<typeof realLibrary>>();
  const subscribe = (set: Set<() => void>, f: () => void) => { set.add(f); return () => { set.delete(f); }; };
  const capture2 = vi.fn((size: { w: number; h: number }, focus?: { raf: number }): KitaplikGoruntusu => {
    if (focus && focus.raf >= shelves) throw new RangeError('shelf index');
    if (!libraries.has(shelves)) libraries.set(shelves, realLibrary(shelves, 3, false));
    const c = capture(libraries.get(shelves)!.homes, shelves, focus ? size : { w: width, h: size.h }, focus?.raf);
    return { ...c, tuval: { width: c.w * 2, height: c.h * 2 }, mp: c.w * 2 * c.h * 2 / 1e6, sure: 3, yol: 'drawImage', bosKopya: false, sinirli: false,
      yigin: { x: 5, y: 700, w: 20, h: 20 }, yeniGelenler: [{ id: 'new', baslik: 'New' }], birak: release } as unknown as KitaplikGoruntusu;
  });
  const renderer: PanelRenderer = {
    mount: vi.fn(), unmount: vi.fn(), layout: vi.fn(), size: () => ({ w: 590.9, h: 760.8 }),
    render: (s, a) => { state = s; actions = a; }, focus: vi.fn(), focusTrigger: vi.fn(), expanded: vi.fn(),
    listenKeys: f => { keys.add(f); return () => { keys.delete(f); }; },
    transition: vi.fn((_g: Gecis, ms: number, done: () => void) => { const timer = setTimeout(done, ms); return () => clearTimeout(timer); }),
  };
  const core = new MiniKitaplikCore({ renderer, sahne: { kitaplikGoruntusu: capture2, kitaplikDegisti: f => subscribe(sceneListeners, f) },
    boyutDinle: f => subscribe(sizeListeners, f), duzen: () => layout, reducedMotion: () => reduced, butce: budget, onSec: selected });
  const fire = (set: Set<() => void>) => { for (const f of set) f(); };
  return { core, renderer, capture: capture2, release, selected, budget, sceneListeners, sizeListeners, keys,
    get state() { return state!; }, get actions() { return actions!; },
    change: () => fire(sceneListeners), resize: () => fire(sizeListeners), layout: (d: IkiKitapDuzeni | null) => { layout = d; },
    shelves: (n: number) => { shelves = n; }, reduced: (on: boolean) => { reduced = on; }, width: (w: number) => { width = w; } };
}
const esc = () => ({ key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() }) as unknown as KeyboardEvent;
const firstSpine = (f: ReturnType<typeof fixture>) => sirtDugmeleri(f.state.result!.kitaplar, f.core.status().raf!)[0].id;

describe('D1-3 DOM-free panel lifecycle', () => {
  it('coalesces three changes 50ms apart into one capture 150ms after the last; close cancels pending work', () => {
    const f = fixture(); f.core.show();
    f.change(); vi.advanceTimersByTime(50); f.change(); vi.advanceTimersByTime(50); f.change();
    vi.advanceTimersByTime(149); expect(f.capture).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1); expect(f.capture).toHaveBeenCalledTimes(2);
    f.change(); f.core.close(); vi.advanceTimersByTime(1000); expect(f.capture).toHaveBeenCalledTimes(2);
  });
  it('50 reopen cycles return scene/size/key subscriptions, timers and canvas memory to baseline', () => {
    const f = fixture(), baseline = vi.fn(); f.sceneListeners.add(baseline); f.sizeListeners.add(baseline);
    for (let i = 0; i < 50; i++) {
      f.core.show(); f.core.show(); expect(f.keys.size).toBe(1); f.change(); f.core.close(); f.core.close();
      expect(f.sceneListeners.size).toBe(1); expect(f.sizeListeners.size).toBe(1); expect(f.keys.size).toBe(0);
      expect(f.budget.keys).not.toContain('kitaplik'); expect(vi.getTimerCount()).toBe(0);
      expect(f.core.status().aboneler).toEqual({ sahne: false, boyut: false, tus: false });
    }
    expect(f.release).toHaveBeenCalledTimes(50);
  });
  it('Escape: shelf/arrivals -> general with the originating shelf focused; general -> closed with trigger focus', () => {
    const f = fixture(); f.core.show(); f.core.showShelf(1); expect(f.core.status().mod).toBe('raf');
    f.core.keydown(esc()); expect(f.core.status().mod).toBe('genel'); expect(f.renderer.focus).toHaveBeenLastCalledWith(1);
    f.core.showArrivals(); f.core.keydown(esc()); expect(f.core.status().mod).toBe('genel');
    const e = esc(); f.core.keydown(e); expect(e.stopPropagation).toHaveBeenCalledOnce();
    expect(f.core.status().acik).toBe(false); expect(f.renderer.focusTrigger).toHaveBeenCalledOnce();
  });
  it('falls back to general when the focused last shelf no longer exists', () => {
    const f = fixture(); f.core.show(); f.core.showShelf(2); f.shelves(2); f.change(); vi.advanceTimersByTime(150);
    expect(f.core.status().mod).toBe('genel'); expect(f.state.error).toBe(false); expect(f.core.status().rafDugmeSayisi).toBe(2);
  });
  it('does not open at a phone layout; rotation updates layout, then phone width closes', () => {
    const f = fixture(); f.layout(null); f.core.show(); expect(f.capture).not.toHaveBeenCalled();
    f.layout('yan'); f.core.show(); f.layout('ust'); f.resize(); expect(f.renderer.layout).toHaveBeenCalledWith('ust');
    vi.advanceTimersByTime(150); expect(f.capture).toHaveBeenCalledTimes(2);
    f.layout(null); f.resize(); expect(f.core.status().acik).toBe(false); expect(f.keys.size).toBe(0);
  });
  it('reduced motion: forward, neighbour and back are immediate (0 ms, no transition)', () => {
    const f = fixture(); f.core.show(); f.core.showShelf(0);
    expect(f.capture).toHaveBeenCalledTimes(2); expect(f.core.status().mod).toBe('raf');
    f.actions.shelf(1); expect(f.core.status().raf).toBe(1); expect(f.capture).toHaveBeenCalledTimes(3);
    f.core.back(); expect(f.core.status().mod).toBe('genel'); expect(f.capture).toHaveBeenCalledTimes(4);
    expect(f.renderer.transition).not.toHaveBeenCalled(); expect(f.core.status().gecis).toBe(false);
  });
  it('transition <=300ms: no selection during it, changes merge into its final capture and close cancels it', () => {
    const f = fixture(); f.reduced(false); f.core.show(); f.core.showShelf(0);
    expect(vi.mocked(f.renderer.transition).mock.calls[0][1]).toBe(GECIS_MS); expect(GECIS_MS).toBeLessThanOrEqual(300);
    f.core.select('book-0', 'sirt'); f.change(); vi.advanceTimersByTime(249); expect(f.capture).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1); expect(f.capture).toHaveBeenCalledTimes(2); vi.advanceTimersByTime(1000); expect(f.capture).toHaveBeenCalledTimes(2);
    f.core.keydown(esc()); vi.advanceTimersByTime(1000); f.core.showShelf(1); f.core.close(); vi.advanceTimersByTime(1000);
    expect(f.selected).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  });
  it('input lock state machine: while moving, shelf/neighbour/select/arrivals do nothing; Esc cancels to general', () => {
    const f = fixture(); f.reduced(false); f.core.show(); f.core.showShelf(1);
    expect(f.core.status()).toMatchObject({ mod: 'genel', gecis: true });
    const g = vi.mocked(f.renderer.transition).mock.calls[0][0];
    expect(g.tur).toBe('ileri');
    f.core.showShelf(0); f.core.showShelf(2); f.core.showArrivals(); f.actions.select('new', 'liste');
    expect(f.renderer.transition).toHaveBeenCalledOnce(); expect(f.core.status()).toMatchObject({ mod: 'genel', gecis: true });
    vi.advanceTimersByTime(GECIS_MS); expect(f.core.status()).toMatchObject({ mod: 'raf', raf: 1, gecis: false });
    expect(f.renderer.focus).toHaveBeenLastCalledWith(undefined);
    // Neighbour step: the same lock, then the neighbour's single shelf.
    f.actions.shelf(2); expect(vi.mocked(f.renderer.transition).mock.calls[1][0]).toMatchObject({ tur: 'komsu', yon: 1 });
    const id = firstSpine(f); f.actions.select(id, 'sirt'); f.actions.shelf(0);
    expect(f.selected).not.toHaveBeenCalled(); expect(f.core.status()).toMatchObject({ mod: 'raf', raf: 1, gecis: true });
    vi.advanceTimersByTime(GECIS_MS); expect(f.core.status()).toMatchObject({ mod: 'raf', raf: 2, gecis: false });
    expect(f.core.status().tekRaf).toMatchObject({ ust: 1, alt: null, kesisim: 0 });
    // Not a neighbour (two rows away) → ignored.
    f.actions.shelf(0); expect(f.renderer.transition).toHaveBeenCalledTimes(2);
    f.core.showShelf(1); f.core.keydown(esc()); expect(f.core.status()).toMatchObject({ mod: 'genel', gecis: false });
  });
  it('back zooms out from the general frame (captured first), then restores the shelf buttons and focus', () => {
    const f = fixture(); f.reduced(false); f.core.show(); f.core.showShelf(2); vi.advanceTimersByTime(GECIS_MS);
    const before = f.capture.mock.calls.length; f.core.back();
    expect(f.capture).toHaveBeenCalledTimes(before + 1); expect(f.capture).toHaveBeenLastCalledWith({ w: 590, h: 760 });
    const g = vi.mocked(f.renderer.transition).mock.calls.at(-1)![0];
    expect(g.tur).toBe('geri');
    if (g.tur === 'geri') expect(g.hedef).toEqual(ileriHedef(g.bant, { w: 590, h: 760 }));
    expect(f.core.status()).toMatchObject({ mod: 'genel', gecis: true }); f.core.showShelf(0); f.actions.select('new', 'liste');
    expect(f.selected).not.toHaveBeenCalled();
    vi.advanceTimersByTime(GECIS_MS); expect(f.core.status()).toMatchObject({ mod: 'genel', gecis: false });
    expect(f.renderer.focus).toHaveBeenLastCalledWith(2); expect(f.capture).toHaveBeenCalledTimes(before + 1);
    // A change during the zoom-out joins one capture after it.
    f.core.showShelf(0); vi.advanceTimersByTime(GECIS_MS); f.core.back(); f.change(); const n = f.capture.mock.calls.length;
    vi.advanceTimersByTime(GECIS_MS); expect(f.capture).toHaveBeenCalledTimes(n + 1);
  });
  it('neighbour buttons follow the shelf: none above the top shelf, none below the last, live count changes update them', () => {
    const f = fixture(5); f.core.show(); f.core.showShelf(0);
    expect(f.state.tekRaf).toMatchObject({ ust: null, alt: { sira: 1, ad: 'Shelf 1' }, sayi: 5 });
    f.core.back(); f.core.showShelf(4); expect(f.state.tekRaf).toMatchObject({ ust: { sira: 3 }, alt: null });
    f.shelves(6); f.change(); vi.advanceTimersByTime(150);
    expect(f.core.status()).toMatchObject({ mod: 'raf', raf: 4 }); expect(f.state.tekRaf).toMatchObject({ ust: { sira: 3 }, alt: { sira: 5 }, sayi: 6, kesisim: 0 });
  });
  it('a live refresh in shelf mode is again a single-shelf band (no neighbour pixels)', () => {
    const f = fixture(5); f.core.show(); f.core.showShelf(2); const first = f.state.tekRaf!;
    f.width(800); f.change(); vi.advanceTimersByTime(150);
    expect(f.capture).toHaveBeenLastCalledWith({ w: 590 - 2 * KENAR, h: 760 }, { raf: 2 });
    expect(f.state.mode).toBe('raf'); expect(f.state.tekRaf).not.toBe(first);
    expect(f.state.tekRaf).toMatchObject({ kesisim: 0, yukseklik: 760 }); expect(f.state.tekRaf!.tasma).toBeLessThanOrEqual(1.5);
  });
  it('a spine or list click only calls onSec once, with its source; the panel stays open', () => {
    const f = fixture(); f.core.show(); f.core.showShelf(1); const id = firstSpine(f); f.actions.select(id, 'sirt');
    expect(f.selected).toHaveBeenCalledExactlyOnceWith(id, 'sirt'); expect(f.core.status().acik).toBe(true);
    f.selected.mockClear(); f.core.showArrivals(); f.actions.select('new', 'liste');
    expect(f.selected).toHaveBeenCalledExactlyOnceWith('new', 'liste'); expect(f.core.status().acik).toBe(true);
    f.actions.select(id, 'sirt'); expect(f.selected).toHaveBeenCalledOnce();
    expect(f.renderer.unmount).not.toHaveBeenCalled(); expect(f.capture).toHaveBeenCalledTimes(2);
  });
  it('registers physical pixels for every capture; dimensions are floored CSS px; budget release closes', () => {
    const f = fixture(); f.core.show();
    expect(f.capture).toHaveBeenLastCalledWith({ w: 590, h: 760 });
    expect(f.budget.entries()).toEqual([['kitaplik', { page: -1, kind: 'ana', px: 1180 * 1520, visible: true, taraf: 'kitaplik' }]]);
    f.width(800); f.change(); vi.advanceTimersByTime(150); expect(f.budget.used).toBe(1600 * 1520);
    f.core.showShelf(0); expect(f.budget.used).toBe(f.state.result!.tuval.width * f.state.result!.tuval.height);
    f.core.close(); expect(f.budget.used).toBe(0);
  });
  it('capture failure shows an error without hits, and close/reopen recovers', () => {
    const f = fixture(); f.core.show(); f.capture.mockImplementationOnce(() => { throw new Error('render'); });
    f.change(); vi.advanceTimersByTime(150); expect(f.state.error).toBe(true); expect(f.state.result).toBeNull();
    expect(f.core.status().acik).toBe(true); expect(f.budget.keys).toEqual([]);
    f.core.close(); f.core.show(); expect(f.state.error).toBe(false); expect(f.state.result).not.toBeNull();
  });
});

// A minimal DOM stand-in (no DOM package in this repo). Like a browser, a disabled button dispatches no click.
class FakeEl {
  attrs = new Map<string, string>(); children: FakeEl[] = []; listeners: (() => void)[] = [];
  hidden = false; disabled = false; type = ''; className = ''; textContent = ''; dataset: Record<string, string> = {};
  constructor(readonly tagName: string, readonly ns: string | null = null) {}
  classList = {
    toggle: (c: string, on: boolean) => { const set = new Set(this.className.split(' ').filter(Boolean)); if (on) set.add(c); else set.delete(c); this.className = [...set].join(' '); },
    contains: (c: string) => this.className.split(' ').includes(c),
  };
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  removeAttribute(k: string) { this.attrs.delete(k); }
  append(...c: FakeEl[]) { this.children.push(...c); }
  addEventListener(_name: string, f: () => void) { this.listeners.push(f); }
  click() { if (!this.disabled) for (const f of this.listeners) f(); }
}
const fakeDoc = { createElement: (tag: string) => new FakeEl(tag), createElementNS: (ns: string, tag: string) => new FakeEl(tag, ns) } as unknown as Document;
// Vitest stubs CSS imports; inspect the actual stylesheet text instead (as okuyucuDom.test.ts).
const css: string = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const rule = (selector: string) => css.match(new RegExp(`^${selector.replace(/[.:*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
};

describe('D1-3 V2 belirgin: neighbour shelf buttons', () => {
  afterEach(() => dilAyarla('tr'));
  for (const yon of ['ust', 'alt'] as const) {
    it(`${yon}: an active neighbour button has a bold SVG arrow as its own element before the name and steps once`, () => {
      const action = vi.fn(), k = komsuDugmesi(fakeDoc, yon, action), b = k.button as unknown as FakeEl;
      k.set({ sira: 3, ad: 'Felsefe' }, true);
      expect(b.className).toContain(yon === 'ust' ? 'ik-yukari' : 'ik-asagi'); expect(b.className).toContain('ik-komsu');
      expect(b.hidden).toBe(false); expect(b.disabled).toBe(false); expect(b.getAttribute('aria-disabled')).toBeNull();
      expect(b.getAttribute('aria-label')).toBe('Felsefe rafına geç'); expect(b.dataset.raf).toBe('3');
      const [svg, name] = b.children;
      expect(svg.tagName).toBe('svg'); expect(svg.ns).toBe('http://www.w3.org/2000/svg'); expect(svg.getAttribute('class')).toBe('ik-ok');
      expect(svg.getAttribute('aria-hidden')).toBe('true'); expect(Number(svg.getAttribute('height'))).toBeGreaterThanOrEqual(18);
      const path = svg.children[0];
      expect(Number(path.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(2.5); expect(path.getAttribute('stroke')).toBe('currentColor');
      expect(path.getAttribute('d')).toMatch(yon === 'ust' ? /l6-6 6 6$/ : /l6 6 6-6$/);
      expect(name.className).toBe('ik-komsu-ad'); expect(name.textContent).toBe('Felsefe'); expect(name.hidden).toBe(false);
      b.click(); expect(action).toHaveBeenCalledExactlyOnceWith(3);
    });
    it(`${yon}: without a neighbour it stays visible but passive (disabled, aria-disabled, arrow only); a click does nothing`, () => {
      const action = vi.fn(), k = komsuDugmesi(fakeDoc, yon, action), b = k.button as unknown as FakeEl;
      k.set({ sira: 1, ad: 'Tarih' }, true); k.set(null, true);
      expect(b.hidden).toBe(false); expect(b.disabled).toBe(true); expect(b.getAttribute('aria-disabled')).toBe('true');
      expect(b.className).toContain('ik-pasif'); expect(b.dataset.raf).toBeUndefined();
      expect(b.getAttribute('aria-label')).toBe(yon === 'ust' ? 'Üstte raf yok' : 'Altta raf yok');
      expect(b.children[0].getAttribute('class')).toBe('ik-ok'); expect(b.children[1].textContent).toBe(''); expect(b.children[1].hidden).toBe(true);
      b.click(); expect(action).not.toHaveBeenCalled();
      // Even if a click reached the handler (no browser guard), nothing happens.
      for (const f of b.listeners) f(); expect(action).not.toHaveBeenCalled();
      dilAyarla('en'); k.set(undefined, true);
      expect(b.getAttribute('aria-label')).toBe(yon === 'ust' ? 'No shelf above' : 'No shelf below');
      k.set({ sira: 2, ad: 'Din' }, true); expect(b.disabled).toBe(false); expect(b.getAttribute('aria-disabled')).toBeNull();
      expect(b.getAttribute('aria-label')).toBe('Go to shelf Din');
    });
  }
  it('outside shelf mode both buttons are hidden', () => {
    const k = komsuDugmesi(fakeDoc, 'alt', vi.fn()); k.set({ sira: 1, ad: 'Tarih' }, false);
    expect((k.button as unknown as FakeEl).hidden).toBe(true); expect(k.button.disabled).toBe(true);
  });
  it('a long name is cut, the arrow never: the arrow stays a separate flex:none element, the name has ellipsis', () => {
    const long = 'Çok uzun bir raf adı '.repeat(6), k = komsuDugmesi(fakeDoc, 'ust', vi.fn()); k.set({ sira: 0, ad: long }, true);
    const [svg, name] = (k.button as unknown as FakeEl).children;
    expect(svg.getAttribute('class')).toBe('ik-ok'); expect(name.textContent).toBe(long); expect(k.button.getAttribute('aria-label')).toContain(long);
    expect(rule('.ik-panel-top .ik-ok')).toMatch(/flex: none/); expect(rule('.ik-panel-top .ik-ok')).toMatch(/width: 20px; height: 20px/);
    expect(rule('.ik-panel-top .ik-komsu-ad')).toMatch(/min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap/);
    expect(rule('.ik-panel-top .ik-komsu')).toMatch(/min-width: 44px/); expect(rule('.ik-panel-top .ik-komsu')).toMatch(/max-width: \d+px/);
    expect(rule('.ik-panel-top .ik-komsular')).toMatch(/gap: [0-6]px/);
    expect(rule('.ik-panel-top .ik-komsu:disabled')).toMatch(/opacity: \.35/); expect(rule('.ik-panel-top .ik-komsu:disabled')).toMatch(/width: 44px/);
    // h2 gives way first (flex basis 0), neighbour names next; × and the arrows never shrink.
    expect(rule('.ik-panel-top h2')).toMatch(/flex: 1; min-width: 0/);
  });
  it('the filled accent button: white text on --accent has contrast >= 4.5', () => {
    const accent = css.match(/--accent: (#[0-9a-f]{6})/i)![1];
    expect(rule('.ik-panel-top .ik-komsu')).toMatch(/background: var\(--accent\); color: #fff/);
    expect((1.05) / (luminance(accent) + .05)).toBeGreaterThanOrEqual(4.5);
  });
  it('the core ignores a step past the top or bottom shelf: mode and shelf stay', () => {
    const f = fixture(5); f.core.show(); f.core.showShelf(0); const n = f.capture.mock.calls.length;
    f.actions.shelf(-1); expect(f.core.status()).toMatchObject({ mod: 'raf', raf: 0, gecis: false }); expect(f.capture).toHaveBeenCalledTimes(n);
    f.core.back(); f.core.showShelf(4); const m = f.capture.mock.calls.length;
    f.actions.shelf(5); expect(f.core.status()).toMatchObject({ mod: 'raf', raf: 4, gecis: false }); expect(f.capture).toHaveBeenCalledTimes(m);
    expect(f.state.tekRaf).toMatchObject({ ust: { sira: 3 }, alt: null });
  });
});
