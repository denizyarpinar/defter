import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Scene, Texture } from 'three';
// @ts-expect-error Node built-in used by this test; the project has no @types/node dependency.
import { mkdirSync, writeFileSync } from 'node:fs';
// @ts-expect-error Node built-in, like node:fs above (no @types/node dependency).
import { env } from 'node:process';
import { parseBook, parseLibrary } from '../model/parse';
import { newArrivals } from '../model/library';
import { Library3D } from './library3d';
import { makeMaterials } from './materials';
import { bookScale } from './bookcase';
import { viewParams } from './camera';
import { izdusenKutu, kitaplikKamerasi, kutuKoseleri, rafAlanlari, rafKamerasi, sirtAlanlari, yaklasma, yiginAlani } from './sirtAlanlari';

vi.mock('./textures', async importOriginal => {
  const original = await importOriginal<typeof import('./textures')>();
  const texture = () => new Texture();
  return { ...original, woodTex: texture, floorTex: texture, plasterTex: texture,
    clothNoise: texture, pagesTex: texture, plateTex: () => ({ map: texture(), bumpMap: texture() }) };
});

function fixture(n: number, count = 4) {
  const library = parseLibrary({ raflar: Array.from({ length: n }, (_, i) => ({ kitaplar: Array.from({ length: count }, (_, j) => `book-${i}-${j}`) })) });
  const books = new Map([...library.raflar.flatMap(s => s.kitaplar), 'pile-z', 'pile-a'].map(id => [id, parseBook(id, null)]));
  makeMaterials(library.oda);
  const lib = new Library3D(new Scene(), { library, books }); lib.layout(true);
  return { lib, library, books };
}

describe('real Library3D homes (V6), raw projections and touch boxes', () => {
  for (const n of [2, 3, 4, 5, 6]) for (const [w, h] of [[1180, 820], [590, 820], [820, 590], [960, 1080]]) {
    it(`${n} shelves ${w}x${h}: corners, midpoints, gaps, rows and arrivals`, () => {
      const { lib, library, books } = fixture(n);
      const poses = lib.evPozlari(), size = { w, h };
      const camera = kitaplikKamerasi('shelf', { shelfCount: n, pile: true }, size);
      const areas = sirtAlanlari(poses, camera, size);
      expect(areas).toHaveLength(n * 4);
      expect(newArrivals(library, books)).toEqual(['pile-a', 'pile-z']);
      expect(areas.some(a => a.raf === -1)).toBe(false);
      expect(yiginAlani(poses, camera, size)).not.toBeNull();
      for (const a of areas) {
        const raw = izdusenKutu(kutuKoseleri(poses.find(p => p.id === a.id)!), camera, size)!;
        expect(a.ham).toEqual(raw);
        for (const p of kutuKoseleri(poses.find(p => p.id === a.id)!)) {
          p.project(camera); const x = (p.x + 1) * w / 2, y = (1 - p.y) * h / 2;
          expect(x + 1e-8).toBeGreaterThanOrEqual(a.ham.x);
          expect(x - 1e-8).toBeLessThanOrEqual(a.ham.x + a.ham.w);
          expect(y + 1e-8).toBeGreaterThanOrEqual(a.ham.y);
          expect(y - 1e-8).toBeLessThanOrEqual(a.ham.y + a.ham.h);
        }
        expect(a.kutu.x + 1e-8).toBeGreaterThanOrEqual(a.ham.x);
        expect(a.kutu.x + a.kutu.w).toBeLessThanOrEqual(a.ham.x + a.ham.w + 1e-8);
        expect(a.kutu.y).toBeCloseTo(a.ham.y, 8);
        expect(a.kutu.h).toBeCloseTo(a.ham.h, 8);
      }
      for (let row = 0; row < n; row++) {
        const items = areas.filter(a => a.raf === row);
        for (let i = 1; i < items.length; i++) {
          const a = items[i - 1], b = items[i];
          expect(a.kutu.x + a.kutu.w).toBeLessThanOrEqual(b.kutu.x + 1e-8);
          if (a.ham.x + a.ham.w > b.ham.x) {
            const mid = (a.ham.x + a.ham.w + b.ham.x) / 2;
            expect(a.kutu.x + a.kutu.w).toBeCloseTo(mid, 8);
            expect(b.kutu.x).toBeCloseTo(mid, 8);
          } else {
            expect(a.kutu.x + a.kutu.w).toBeCloseTo(a.ham.x + a.ham.w, 8);
            expect(b.kutu.x).toBeCloseTo(b.ham.x, 8);
          }
        }
      }
      const shelves = rafAlanlari(n, camera, size);
      expect(shelves).toHaveLength(n);
      for (let i = 1; i < n; i++) expect(shelves[i - 1].kutu.y + shelves[i - 1].kutu.h).toBeLessThanOrEqual(shelves[i].kutu.y);
    });
  }
  for (const n of [2, 3, 4, 5, 6]) it(`${n} shelves: add, remove, move to arrivals; homes are copies`, () => {
    const { lib, library, books } = fixture(n);
    const size = { w: 1180, h: 820 }, camera = kitaplikKamerasi('shelf', { shelfCount: n, pile: true }, size);
    const areas = () => sirtAlanlari(lib.evPozlari(), camera, size);
    const original = areas();
    books.set('inserted', parseBook('inserted', null)); library.raflar[0].kitaplar.splice(1, 0, 'inserted'); lib.layout(true);
    const added = areas(); expect(added).toHaveLength(original.length + 1);
    expect(added.find(a => a.id === 'book-0-2')!.ham.x).toBeGreaterThan(original.find(a => a.id === 'book-0-2')!.ham.x);
    books.delete('inserted'); library.raflar[0].kitaplar.splice(1, 1); lib.layout(true);
    expect(areas()).toEqual(original);
    library.raflar[0].kitaplar.splice(1, 1); lib.layout(true);
    expect(areas().some(a => a.id === 'book-0-1')).toBe(false);
    expect(newArrivals(library, books)).toContain('book-0-1');
    expect(areas().find(a => a.id === 'book-0-2')!.ham.x).toBeLessThan(original.find(a => a.id === 'book-0-2')!.ham.x);
    const copy = lib.evPozlari(); copy[0].pos[0] = 100; copy[0].quat[0] = 99; copy[0].boyut[0] = 99;
    expect(lib.evPozlari()[0]).not.toEqual(copy[0]);
  });
  it('explicit size agrees with the existing default viewParams camera', () => {
    vi.stubGlobal('document', { documentElement: { clientWidth: 1180, clientHeight: 820 } });
    try {
      const framing = { shelfCount: 5, pile: true }, expected = viewParams(new PerspectiveCamera(26), 'shelf', framing);
      const actual = kitaplikKamerasi('shelf', framing, { w: 1180, h: 820 });
      expect(actual.position.toArray()).toEqual(expected.pos.toArray());
      const target = new PerspectiveCamera(26, 1180 / 820, .1, 200); target.position.copy(expected.pos); target.lookAt(expected.tgt);
      expect(actual.quaternion.toArray()).toEqual(target.quaternion.toArray());
    } finally { vi.unstubAllGlobals(); }
  });
  it('omits offscreen boxes and clips touch boxes while retaining raw corners', () => {
    const { lib } = fixture(2), size = { w: 590, h: 820 }, camera = rafKamerasi(0, 2, size);
    const poses = lib.evPozlari().filter(p => p.raf === 0);
    poses[0].pos[0] = -100;
    expect(sirtAlanlari(poses, camera, size).some(a => a.id === poses[0].id)).toBe(false);
    poses[0].pos[0] = 3.14;
    const first = sirtAlanlari(poses, camera, size).find(a => a.id === poses[0].id)!;
    expect(first.kutu.x).toBeGreaterThanOrEqual(0);
  });
  it('unsubscribes without keeping any listeners', () => {
    const { lib } = fixture(2), listener = vi.fn(), stop = lib.kitaplikDegisti(listener);
    lib.layout(true); expect(listener).toHaveBeenCalledTimes(1);
    stop(); stop(); expect(lib.aboneSayisi).toBe(0);
    lib.layout(true); expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('44 CSS px zoom and 4 MP ceiling', () => {
  const table: object[] = [];
  for (const n of [2, 3, 4, 5, 6]) for (const [w, h] of [[590, 820], [820, 590], [960, 1080]]) {
    it(`${n} shelves, full thin-book row, ${w}x${h}`, () => {
      const count = Math.floor((352 - 9 + 1.2) / (17 * bookScale(n) + 1.2));
      const { lib } = fixture(n, count), size = { w, h }, poses = lib.evPozlari().filter(p => p.raf === 0);
      const initial = sirtAlanlari(poses, rafKamerasi(0, n, size), size), zoom = yaklasma(initial, size);
      const large = { w: zoom.cekimW, h };
      const final = sirtAlanlari(poses, rafKamerasi(0, n, large), large);
      expect(final).toHaveLength(count);
      const before = Math.min(...initial.map(a => a.kutu.w)), after = Math.min(...final.map(a => a.kutu.w));
      expect(after).toBeGreaterThanOrEqual(44);
      expect(zoom.mp).toBeLessThanOrEqual(4); expect(zoom.sinirli).toBe(false);
      table.push({ rafSayisi: n, panel: size, kitapSayisi: count, enInceOnce: before, enInceSonra: after, ...zoom });
      if (table.length === 15) {
        const out = env.D2_TEST_OUT ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/4-dilim1/D1-2';
        mkdirSync(out, { recursive: true }); writeFileSync(`${out}/yaklasma-tablosu.json`, JSON.stringify(table, null, 2));
      }
    });
  }
});
