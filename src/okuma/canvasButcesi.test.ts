import { afterEach, describe, expect, it, vi } from 'vitest';
import { transformWithOxc } from 'vite';
import { CanvasBudget, DESKTOP_LIMITS, MIN_SHARE, TOUCH_LIMITS, allowance, deviceLimits, izlenenButce, shareBudget, toFree, type BudgetSide, type CanvasEntry, type CanvasSide } from './canvasButcesi';
import { canvasSize } from './sanalListe';
import { TAP_ZOOM, detailRect } from './yakinlastirma';
import readerSource from './OkuyucuTaraf.ts?raw';
import okuyucuSource from './Okuyucu.ts?raw';
import { B_KAPALI, bKapali } from './ikiKitapBayrak';
import { yakinlastirmayiKapat } from './ikiKitap';
import { ZoomController, type ZoomHost } from './zoomKontrol';
import type { TarafKapali } from './okuyucuYonetici';
import { bellekJson, bellekMetni } from '../ui/olcum';

const MP = 1_000_000;

it('D1-3: library pixels count but A/B visibility and memory eviction leave the visible frame alone', () => {
  const budget = new CanvasBudget({ perCanvas: 8 * MP, total: 4 * MP });
  let freed = 0;
  budget.set('kitaplik', { page: -1, kind: 'ana', px: 2 * MP, visible: true, taraf: 'kitaplik' }, () => { freed++; budget.delete('kitaplik'); });
  budget.set('a:ana0', { page: 0, kind: 'ana', px: MP, visible: false, taraf: 'a' }, () => budget.delete('a:ana0'));
  budget.markVisible('a', () => false); budget.markVisible('b', () => false);
  expect(budget.entries().find(([key]) => key === 'kitaplik')![1].visible).toBe(true);
  expect(budget.used).toBe(3 * MP);
  expect(toFree(budget.entries(), 10 * MP, 0, 'b')).toEqual(['a:ana0']);
  budget.makeRoom(10 * MP, 0, 'a');
  expect(budget.keys).toEqual(['kitaplik']); expect(freed).toBe(0); expect(budget.used).toBe(2 * MP);
  budget.delete('kitaplik'); expect(budget.used).toBe(0);
});
const e = (page: number, kind: CanvasEntry['kind'], mp: number, visible: boolean): CanvasEntry => ({ page, kind, px: mp * MP, visible });

describe('deviceLimits', () => {
  it('touch devices (iPad says it is a Mac, but has touch points) get the lower limits', () => {
    expect(deviceLimits(5)).toEqual({ perCanvas: 8 * MP, total: 24 * MP });
    expect(deviceLimits(0)).toEqual({ perCanvas: 16 * MP, total: Infinity });
    expect(deviceLimits(1)).toBe(DESKTOP_LIMITS);   // a pen / single touch point isn't a touch screen
  });
});

describe('toFree', () => {
  const entries: [string, CanvasEntry][] = [
    ['ana3', e(3, 'ana', 4, true)],
    ['ana4', e(4, 'ana', 4, true)],
    ['ana1', e(1, 'ana', 4, false)],
    ['ana5', e(5, 'ana', 4, false)],
    ['ana6', e(6, 'ana', 4, false)],
    ['detay6', e(6, 'detay', 3, false)],
  ];

  it('frees off-screen canvases only, zoom details first, then the farthest page', () => {
    expect(toFree(entries, 3 * MP, 3)).toEqual(['detay6']);
    expect(toFree(entries, 6 * MP, 3)).toEqual(['detay6', 'ana6']);
    expect(toFree(entries, 9 * MP, 3)).toEqual(['detay6', 'ana6', 'ana1']);   // 1 and 5 are both 2 away: order kept
  });

  it('never frees a visible page, even if that is not enough', () => {
    const out = toFree(entries, 100 * MP, 3);
    expect(out).not.toContain('ana3');
    expect(out).not.toContain('ana4');
    expect(out).toHaveLength(4);
  });

  it('nothing needed → nothing freed', () => {
    expect(toFree(entries, 0, 3)).toEqual([]);
  });
});

describe('allowance / shareBudget', () => {
  it('a new canvas gets at most one canvas worth, and never more than what is left', () => {
    expect(allowance(0, TOUCH_LIMITS)).toBe(8 * MP);
    expect(allowance(20 * MP, TOUCH_LIMITS)).toBe(4 * MP);
    expect(allowance(30 * MP, TOUCH_LIMITS)).toBe(0);
    expect(allowance(500 * MP, DESKTOP_LIMITS)).toBe(16 * MP);
  });

  it('two zoomed pages share what is left in proportion', () => {
    expect(shareBudget(10 * MP, [4 * MP, 4 * MP])).toEqual([4 * MP, 4 * MP]);     // fits: unchanged
    expect(shareBudget(10 * MP, [8 * MP, 8 * MP])).toEqual([5 * MP, 5 * MP]);
    expect(shareBudget(9 * MP, [8 * MP, 4 * MP])).toEqual([6 * MP, 3 * MP]);
    expect(shareBudget(-1, [8 * MP])).toEqual([0]);
    expect(shareBudget(Infinity, [8 * MP, 8 * MP])).toEqual([8 * MP, 8 * MP]);  // desktop
  });
});

describe('CanvasBudget', () => {
  // a budget whose free() callbacks behave like the reader's (they delete their entry)
  function setup(limits = TOUCH_LIMITS) {
    const freed: string[] = [];
    const b = new CanvasBudget(limits);
    const add = (key: string, entry: CanvasEntry) => b.set(key, entry, () => { freed.push(key); b.delete(key); });
    return { b, add, freed };
  }

  it('a visible page makes room by freeing off-screen ones; the total stays ≤ 24 MP', () => {
    const { b, add, freed } = setup();
    add('ana2', e(2, 'ana', 8, false));
    add('ana3', e(3, 'ana', 8, true));
    add('ana5', e(5, 'ana', 8, false));
    const cap = b.reserve(8 * MP, true, 4);
    expect(freed).toEqual(['ana2']);   // 2 and 5 are both off screen; 2 is farther from page 4
    expect(cap).toBe(8 * MP);
    expect(b.used + cap).toBeLessThanOrEqual(TOUCH_LIMITS.total);
  });

  it('an off-screen page gets no canvas when too little is left, and frees nothing', () => {
    const { b, add, freed } = setup();
    add('ana3', e(3, 'ana', 8, true));
    add('ana4', e(4, 'ana', 8, true));
    add('ana5', e(5, 'ana', 7, false));
    expect(b.reserve(8 * MP, false, 3)).toBe(0);   // 1 MP left < 25 % of 8
    expect(freed).toEqual([]);
    expect(b.reserve(3 * MP, false, 3)).toBe(1 * MP >= 3 * MP * MIN_SHARE ? 1 * MP : 0);
  });

  it('only visible pages left: the new canvas gets a lower resolution, never more than the rest', () => {
    const { b, add } = setup();
    add('ana3', e(3, 'ana', 8, true));
    add('ana4', e(4, 'ana', 8, true));
    add('detay3', e(3, 'detay', 6, true));
    expect(b.reserve(8 * MP, true, 3)).toBe(2 * MP);
  });

  it('keeps count and total for the ?fps=1 box', () => {
    const seen: [number, number][] = [];
    const b = new CanvasBudget(TOUCH_LIMITS, (n, px) => seen.push([n, px]));
    b.set('a', e(1, 'ana', 2, true), () => {});
    b.set('b', e(2, 'detay', 3, true), () => {});
    b.delete('a');
    expect(seen).toEqual([[1, 2 * MP], [2, 5 * MP], [1, 3 * MP]]);
    expect(b.usedBy('detay')).toBe(3 * MP);
  });
});

describe('two pages zoomed on an iPad stay inside the budget', () => {
  it('book mode, 4×: pages + sharp parts ≤ 24 MP and each canvas ≤ 8 MP', () => {
    const L = TOUCH_LIMITS;
    // iPad landscape: two A4 pages of 470 × 665 css px at devicePixelRatio 2
    const page = canvasSize(470, 665, 2, L.perCanvas);
    const pagesPx = 2 * page.w * page.h;
    // zoomed 4×: each page is 1880 × 2660 on screen, about half of each is visible
    const vis = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    const want = detailRect(vis, 1880, 2660, 2, L.perCanvas);
    const caps = shareBudget(L.total - pagesPx, [want.pw * want.ph, want.pw * want.ph]);
    const parts = caps.map(c => detailRect(vis, 1880, 2660, 2, Math.min(c, L.perCanvas)));
    for (const p of parts) expect(p.pw * p.ph).toBeLessThanOrEqual(L.perCanvas);
    expect(pagesPx + parts.reduce((s, p) => s + p.pw * p.ph, 0)).toBeLessThanOrEqual(L.total);
  });

  it('on a desktop nothing changes: 16 MP per canvas, no total', () => {
    expect(canvasSize(470, 665, 2, DESKTOP_LIMITS.perCanvas)).toEqual(canvasSize(470, 665, 2));
    const vis = { x: 0, y: 0, w: 1, h: 1 };
    expect(detailRect(vis, 1880, 2660, 2, DESKTOP_LIMITS.perCanvas)).toEqual(detailRect(vis, 1880, 2660, 2));
  });

  it('a smaller allowance lowers the resolution (a bit blurry), the part shown stays the same', () => {
    const vis = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 };
    const full = detailRect(vis, 1880, 2660, 2, 8 * MP);
    const half = detailRect(vis, 1880, 2660, 2, 2 * MP);
    expect(half.pw * half.ph).toBeLessThanOrEqual(2 * MP);
    expect(half.pw).toBeLessThan(full.pw);
  });
});

describe('makeRoom', () => {
  it('frees only as much as needed, and nothing on a desktop (no total)', () => {
    const freed: string[] = [];
    const mk = (limits: typeof TOUCH_LIMITS) => {
      const b = new CanvasBudget(limits);
      for (const [k, v] of [['ana1', e(1, 'ana', 6, false)], ['ana2', e(2, 'ana', 6, false)], ['ana3', e(3, 'ana', 6, true)]] as const) {
        b.set(k, v, () => { freed.push(k); b.delete(k); });
      }
      return b;
    };
    mk(DESKTOP_LIMITS).makeRoom(Infinity, 3);
    mk(DESKTOP_LIMITS).makeRoom(50 * MP, 3);
    expect(freed).toEqual([]);
    mk(TOUCH_LIMITS).makeRoom(8 * MP, 3);   // 18 + 8 = 26 > 24: one page is enough
    expect(freed).toEqual(['ana1']);
  });
});

describe('D1-1: two sides share one budget', () => {
  const s = (side: 'a' | 'b', page: number, kind: CanvasEntry['kind'], mp: number, visible: boolean): CanvasEntry => ({ ...e(page, kind, mp, visible), taraf: side });
  function setup() {
    const freed: string[] = [];
    const b = new CanvasBudget(TOUCH_LIMITS);
    const add = (key: string, entry: CanvasEntry) => b.set(key, entry, () => { freed.push(key); b.delete(key); });
    return { b, add, freed };
  }

  it('A and B use the same page number under their own keys; neither overwrites the other', () => {
    const { b, add } = setup();
    add('a:ana3', s('a', 3, 'ana', 4, true));
    add('b:ana3', s('b', 3, 'ana', 2, true));
    expect(b.keys).toEqual(['a:ana3', 'b:ana3']);
    expect(b.used).toBe(6 * MP);
    expect(b.entries()).toEqual([['a:ana3', s('a', 3, 'ana', 4, true)], ['b:ana3', s('b', 3, 'ana', 2, true)]]);
  });

  it("markVisible('b', …) changes only B's entries", () => {
    const { b, add } = setup();
    add('a:ana3', s('a', 3, 'ana', 4, true));
    add('a:ana5', s('a', 5, 'ana', 4, false));
    add('b:ana3', s('b', 3, 'ana', 4, true));
    b.markVisible('b', () => false);
    expect(b.entries().map(([k, x]) => [k, x.visible])).toEqual([['a:ana3', true], ['a:ana5', false], ['b:ana3', false]]);
    b.markVisible('a', p => p === 5);
    expect(b.entries().map(([k, x]) => [k, x.visible])).toEqual([['a:ana3', false], ['a:ana5', true], ['b:ana3', false]]);
  });

  it("B's room never takes a visible A canvas; A's off-screen ones count as the farthest for B", () => {
    const { b, add, freed } = setup();
    add('a:ana3', s('a', 3, 'ana', 8, true));
    add('a:ana9', s('a', 9, 'ana', 4, false));
    add('b:ana1', s('b', 1, 'ana', 4, false));
    add('b:ana2', s('b', 2, 'ana', 4, true));
    add('b:ana8', s('b', 8, 'ana', 4, false));
    // 24 used, B wants 8 more for its page 2: A's off-screen page goes first, then B's farthest (8 from focus 2)
    expect(b.reserve(8 * MP, true, 2, 'b')).toBe(8 * MP);
    expect(freed).toEqual(['a:ana9', 'b:ana8']);
    b.makeRoom(100 * MP, 2, 'b');
    expect(freed).toEqual(['a:ana9', 'b:ana8', 'b:ana1']);
    expect(b.keys).toContain('a:ana3');
    expect(b.keys).toContain('b:ana2');
  });

  it("all of B's canvases gone: A's keys, pixels and visibility are as before", () => {
    const { b, add } = setup();
    add('a:ana3', s('a', 3, 'ana', 4, true));
    add('a:detay3', s('a', 3, 'detay', 2, true));
    add('a:ana4', s('a', 4, 'ana', 4, false));
    const before = b.entries();
    add('b:ana3', s('b', 3, 'ana', 4, true));
    add('b:detay3+', s('b', 3, 'detay', 1, true));
    b.markVisible('b', () => false);
    for (const k of b.keys.filter(k => k.startsWith('b:'))) b.delete(k);
    expect(b.entries()).toEqual(before);
  });

  it('only A: the order of before (entries marked a or unmarked, the caller a or nothing)', () => {
    const plain: [string, CanvasEntry][] = [
      ['ana3', e(3, 'ana', 4, true)], ['ana1', e(1, 'ana', 4, false)], ['ana5', e(5, 'ana', 4, false)],
      ['ana6', e(6, 'ana', 4, false)], ['detay6', e(6, 'detay', 3, false)],
    ];
    const marked = plain.map(([k, x]) => ['a:' + k, { ...x, taraf: 'a' as const }] as [string, CanvasEntry]);
    for (const need of [3, 6, 9, 100]) {
      const old = toFree(plain, need * MP, 3);
      expect(toFree(plain, need * MP, 3, 'a')).toEqual(old);
      expect(toFree(marked, need * MP, 3, 'a')).toEqual(old.map(k => 'a:' + k));
    }
    expect(toFree(plain, 9 * MP, 3)).toEqual(['detay6', 'ana6', 'ana1']);
  });
});

// ---- D2-1 P4 (KARAR 3, K120): two sides zoomed, the order of freeing, the 24 MP total ----

describe('D2-1: KARAR 3 order of freeing between the sides (3a–3d, then e)', () => {
  const s = (side: 'a' | 'b', page: number, kind: CanvasEntry['kind'], mp: number, visible: boolean): CanvasEntry => ({ ...e(page, kind, mp, visible), taraf: side });
  // A reads page 1, B page 2; each side: visible page + sharp part, off-screen pages and one off-screen sharp part
  const entries: [string, CanvasEntry][] = [
    ['a:ana1', s('a', 1, 'ana', 3, true)], ['a:detay1', s('a', 1, 'detay', 4, true)],
    ['a:ana5', s('a', 5, 'ana', 3, false)], ['a:ana9', s('a', 9, 'ana', 3, false)], ['a:detay5', s('a', 5, 'detay', 2, false)],
    ['b:ana2', s('b', 2, 'ana', 3, true)], ['b:detay2', s('b', 2, 'detay', 4, true)],
    ['b:ana3', s('b', 3, 'ana', 3, false)], ['b:ana6', s('b', 6, 'ana', 3, false)], ['b:detay6', s('b', 6, 'detay', 2, false)],
  ];

  it('A in focus, A asks: (a) B\'s off-screen part, (b) A\'s, (c) B\'s pages farthest from B\'s page first, (d) A\'s, (e) B\'s visible part', () => {
    expect(toFree(entries, 1000 * MP, 1, 'a', { odak: 'a', sayfalar: { b: 2 } }))
      .toEqual(['b:detay6', 'a:detay5', 'b:ana6', 'b:ana3', 'a:ana9', 'a:ana5', 'b:detay2']);
  });

  it('B in focus, A asks: A\'s own off-screen ones go first; no visible part is taken (A is not in focus)', () => {
    expect(toFree(entries, 1000 * MP, 1, 'a', { odak: 'b', sayfalar: { b: 2 } }))
      .toEqual(['a:detay5', 'b:detay6', 'a:ana9', 'a:ana5', 'b:ana6', 'b:ana3']);
  });

  it('B in focus, B asks: A\'s off-screen ones first, A\'s visible sharp part last (e)', () => {
    expect(toFree(entries, 1000 * MP, 2, 'b', { odak: 'b', sayfalar: { a: 1 } }))
      .toEqual(['a:detay5', 'b:detay6', 'a:ana9', 'a:ana5', 'b:ana6', 'b:ana3', 'a:detay1']);
  });

  it('step by step: only as much as needed, the next step only when the one before is not enough', () => {
    const o = { odak: 'a' as const, sayfalar: { b: 2 } };
    expect(toFree(entries, 1, 1, 'a', o)).toEqual(['b:detay6']);                                   // (a) is enough
    expect(toFree(entries, 2 * MP + 1, 1, 'a', o)).toEqual(['b:detay6', 'a:detay5']);              // (b)
    expect(toFree(entries, 4 * MP + 1, 1, 'a', o)).toEqual(['b:detay6', 'a:detay5', 'b:ana6']);    // (c)
    expect(toFree(entries, 10 * MP + 1, 1, 'a', o)).toEqual(['b:detay6', 'a:detay5', 'b:ana6', 'b:ana3', 'a:ana9']);   // (d)
    expect(toFree(entries, 16 * MP + 1, 1, 'a', o)).toEqual(['b:detay6', 'a:detay5', 'b:ana6', 'b:ana3', 'a:ana9', 'a:ana5', 'b:detay2']);   // (e)
  });

  it('a visible page canvas is NEVER freed (any focus, any caller, any need); a visible part only by the focused side', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const sides: CanvasSide[] = ['a', 'b', 'kitaplik'];
    for (let run = 0; run < 300; run++) {
      const list: [string, CanvasEntry][] = [];
      for (let i = 0; i < 2 + rnd(12); i++) {
        const taraf = sides[rnd(3)], kind = rnd(2) ? 'ana' : 'detay';
        list.push([`${taraf}:${kind}${i}`, { page: rnd(20), kind, px: (1 + rnd(8)) * MP, visible: rnd(2) === 1, taraf }]);
      }
      const side = (['a', 'b'] as const)[rnd(2)], odak = (['a', 'b'] as const)[rnd(2)];
      const out = toFree(list, rnd(60) * MP, rnd(20), side, { odak, sayfalar: { a: rnd(20), b: rnd(20) } });
      const byKey = new Map(list);
      for (const k of out) {
        const x = byKey.get(k)!;
        if (!x.visible) continue;
        expect(x.kind).toBe('detay');            // never a visible page
        expect(side).toBe(odak);                 // only the focused side takes a visible part …
        expect(x.taraf).not.toBe(odak);          // … and only the other side's
      }
    }
  });

  it('no focus given: the order of before exactly (D1-1: other side all "farthest", nothing visible ever freed)', () => {
    expect(toFree(entries, 1000 * MP, 1, 'a')).toEqual(['b:detay6', 'a:detay5', 'b:ana3', 'b:ana6', 'a:ana9', 'a:ana5']);
    expect(toFree(entries, 1000 * MP, 1, 'a', { sayfalar: { b: 2 } })).toEqual(toFree(entries, 1000 * MP, 1, 'a'));
  });
});

describe('D2-1: the budget with its sides (focus, counters, waiting for room)', () => {
  function setup(limits = TOUCH_LIMITS) {
    const freed: string[] = [];
    const b = new CanvasBudget(limits);
    const add = (key: string, entry: CanvasEntry) => b.set(key, entry, () => { freed.push(key); b.delete(key); });
    let odak: 'a' | 'b' = 'a';
    const netlesti: string[] = [];
    const taraf = (ad: 'a' | 'b', z = 1, yakinlasmaAcik = true): BudgetSide => ({ yakinlasmaAcik, acik: () => true, yakinlik: () => z, odak: () => odak, netlestir: () => { netlesti.push(ad); } });
    return { b, add, freed, netlesti, taraf, odakla: (x: 'a' | 'b') => { odak = x; } };
  }
  const s = (side: 'a' | 'b', page: number, kind: CanvasEntry['kind'], mp: number, visible: boolean): CanvasEntry => ({ ...e(page, kind, mp, visible), taraf: side });

  it('the focus comes from the registered sides; the other side\'s focus page (markVisible) measures its distance', () => {
    const { b, add, freed, taraf, odakla } = setup();
    b.tarafKaydet('a', taraf('a')); b.tarafKaydet('b', taraf('b'));
    add('a:ana1', s('a', 1, 'ana', 6, true));
    add('a:ana2', s('a', 2, 'ana', 4, false));
    add('b:ana4', s('b', 4, 'ana', 6, true));
    add('b:ana5', s('b', 5, 'ana', 4, false));
    add('b:ana9', s('b', 9, 'ana', 4, false));
    b.markVisible('b', p => p === 4, 4);
    odakla('a');
    b.makeRoom(6 * MP, 1, 'a');               // 24 + 6 − 24: B (not in focus) gives its page farthest from ITS page 4
    expect(freed).toEqual(['b:ana9', 'b:ana5']);
    odakla('b');
    b.makeRoom(100 * MP, 4, 'b');
    expect(freed).toEqual(['b:ana9', 'b:ana5', 'a:ana2']);
    expect(b.keys).toEqual(['a:ana1', 'b:ana4']);   // the visible ones stay
  });

  it('counts what it freed per side and kind, keeps the peak; Sıfırla clears them', () => {
    const { b, add, taraf } = setup();
    b.tarafKaydet('a', taraf('a', 3)); b.tarafKaydet('b', taraf('b', 3));
    add('a:ana1', s('a', 1, 'ana', 8, true));
    add('b:ana1', s('b', 1, 'ana', 8, true));
    add('b:detay1', s('b', 1, 'detay', 6, true));
    add('b:ana7', s('b', 7, 'ana', 2, false));
    b.makeRoom(8 * MP, 1, 'a');               // over by 8: B's page 7, then (e) B's visible part
    const d = b.durum();
    expect(d.tepe).toBe(24 * MP);
    expect(d.px).toBe(16 * MP);
    expect(d.taraflar.map(x => [x.taraf, x.odakta, x.tuval, x.gorunur, x.birakilan, x.yakinlik, x.bekliyor])).toEqual([
      ['a', true, 1, 1, { ana: 0, detay: 0 }, 3, false],
      ['b', false, 1, 1, { ana: 1, detay: 1 }, 3, true],   // its visible sharp part was taken: it waits for room
    ]);
    b.sayaclariSifirla();
    expect(b.durum().taraflar[1].birakilan).toEqual({ ana: 0, detay: 0 });
    expect(b.durum().tepe).toBe(16 * MP);
    expect(izlenenButce()).toBe(b);
  });

  it('a waiting side is told when another side frees room (never by its own canvases); the focused side never waits', () => {
    const { b, add, netlesti, taraf } = setup();
    b.tarafKaydet('a', taraf('a')); b.tarafKaydet('b', taraf('b'));
    b.bekle('a');                              // A is in focus: it does not wait
    expect(b.bekliyor('a')).toBe(false);
    b.bekle('b');
    add('b:ana3', s('b', 3, 'ana', 2, false));
    b.delete('b:ana3');                        // B's own: no
    expect(netlesti).toEqual([]);
    add('a:detay1', s('a', 1, 'detay', 4, true));
    b.delete('a:detay1');                      // A zoomed out: B tries again, once
    expect(netlesti).toEqual(['b']);
    expect(b.bekliyor('b')).toBe(false);
    add('a:ana2', s('a', 2, 'ana', 1, true)); b.delete('a:ana2');
    expect(netlesti).toEqual(['b']);
  });

  // karar 8: the new order only with two sides and zoom on in B; everywhere else the budget frees exactly as today
  describe('karar 8: the order of before wherever B is not open with zoom on (touch device, narrow memory)', () => {
    function iki(kayit: 'yok' | 'kilitsiz' | 'bKapali' | 'bBayrakKapali' | 'bBayrakAcik') {
      const freed: string[] = [];
      const b = new CanvasBudget(TOUCH_LIMITS);   // a touch device: 8 MP per canvas, 24 MP in all
      const add = (key: string, entry: CanvasEntry) => b.set(key, entry, () => { freed.push(key); b.delete(key); });
      const yan = (yakinlasmaAcik: boolean, acik: boolean): BudgetSide => ({ yakinlasmaAcik, acik: () => acik, yakinlik: () => 3, odak: () => 'a', netlestir() {} });
      if (kayit !== 'yok') b.tarafKaydet('a', yan(true, true));
      if (kayit === 'bKapali') b.tarafKaydet('b', yan(!bKapali({ yakinlasma: false }).yakinlasma, false));   // locked, B closed
      if (kayit === 'bBayrakKapali') b.tarafKaydet('b', yan(!bKapali({ yakinlasma: true }).yakinlasma, true));   // B open, zoom flag off
      if (kayit === 'bBayrakAcik') b.tarafKaydet('b', yan(!bKapali({ yakinlasma: false }).yakinlasma, true));
      return { b, add, freed };
    }

    it('unlocked, one book (A only; even a stale focus on B): makeRoom / reserve free exactly what the unregistered budget does', () => {
      const run = (kayit: 'yok' | 'kilitsiz') => {
        const { b, add, freed } = iki(kayit);
        add('a:ana1', s('a', 1, 'ana', 6, true)); add('a:detay1', s('a', 1, 'detay', 8, true));
        add('a:detay5', s('a', 5, 'detay', 2, false)); add('a:ana3', s('a', 3, 'ana', 4, false)); add('a:ana6', s('a', 6, 'ana', 4, false));
        b.markVisible('a', p => p === 1, 1);
        const cap = b.reserve(8 * MP, true, 1, 'a');
        b.makeRoom(100 * MP, 1, 'a');
        return { freed, cap, keys: b.keys, ikiTaraf: b.ikiTaraf() };
      };
      expect(run('kilitsiz')).toEqual(run('yok'));
      expect(run('kilitsiz')).toEqual({ freed: ['a:detay5', 'a:ana6', 'a:ana3'], cap: 8 * MP, keys: ['a:ana1', 'a:detay1'], ikiTaraf: false });
    });

    const ikiYan = (kayit: 'yok' | 'bKapali' | 'bBayrakKapali' | 'bBayrakAcik') => {
      const { b, add, freed } = iki(kayit);
      add('a:ana1', s('a', 1, 'ana', 6, true)); add('a:detay1', s('a', 1, 'detay', 6, true));
      add('a:ana4', s('a', 4, 'ana', 3, false)); add('a:ana8', s('a', 8, 'ana', 3, false));
      add('b:ana2', s('b', 2, 'ana', 3, true)); add('b:ana3', s('b', 3, 'ana', 3, false)); add('b:ana7', s('b', 7, 'ana', 3, false));
      b.markVisible('a', p => p === 1, 1); b.markVisible('b', p => p === 2, 2);
      b.reserve(8 * MP, true, 2, 'b');   // B draws a visible page: 27 + 8 − 24 = 11 MP to free
      b.makeRoom(100 * MP, 2, 'b');
      return { freed, ikiTaraf: b.ikiTaraf() };
    };

    it('locked, B closed or B open with the flag off (B_KAPALI): the D1-1 order, A\'s visible sharp part never taken', () => {
      const once = ikiYan('yok');
      expect(once).toEqual({ freed: ['a:ana4', 'a:ana8', 'b:ana7', 'b:ana3'], ikiTaraf: false });
      expect(ikiYan('bKapali')).toEqual(once);
      expect(ikiYan('bBayrakKapali')).toEqual(once);
    });

    it('control: B open with zoom on (bKapali yakinlasma: false) → KARAR 3 (A in focus: B\'s off-screen ones first)', () => {
      expect(ikiYan('bBayrakAcik')).toEqual({ freed: ['b:ana7', 'b:ana3', 'a:ana8', 'a:ana4'], ikiTaraf: true });
    });

    it('the sharp part\'s total limit is on only with two sides (one book: no limit, as before)', () => {
      expect(readerSource).toMatch(/const sigar = this\.servis\.budget\.ikiTaraf\(\) \? [^\n]* : Infinity;/);
      expect(readerSource).toMatch(/yakinlasmaAcik: !this\.s\.kapali\?\.yakinlasma, acik: \(\) => this\.open,/);
      const { b } = iki('bBayrakKapali');
      b.bekle('b');
      expect(b.bekliyor('b')).toBe(false);   // nobody waits for room without two zoomable sides
    });
  });

  it('only A (one book): registering changes nothing in the order', () => {
    const run = (kayit: boolean) => {
      const { b, add, freed, taraf } = setup();
      if (kayit) b.tarafKaydet('a', taraf('a'));
      for (const [k, x] of [['a:ana1', s('a', 1, 'ana', 6, false)], ['a:ana2', s('a', 2, 'ana', 6, false)], ['a:detay2', s('a', 2, 'detay', 3, false)], ['a:ana3', s('a', 3, 'ana', 6, true)], ['a:detay3', s('a', 3, 'detay', 3, true)]] as const) add(k, x);
      b.reserve(8 * MP, true, 3, 'a');
      return freed;
    };
    expect(run(true)).toEqual(run(false));
    expect(run(true)).toEqual(['a:detay2', 'a:ana1']);
  });

  it('the total and each canvas stay inside the iPad limits; pixel ratio at most 2', () => {
    expect(TOUCH_LIMITS).toEqual({ perCanvas: 8 * MP, total: 24 * MP });
    expect(canvasSize(470, 665, 3, TOUCH_LIMITS.perCanvas)).toEqual(canvasSize(470, 665, 2, TOUCH_LIMITS.perCanvas));
    const vis = { x: 0.2, y: 0.2, w: 0.3, h: 0.3 };
    expect(detailRect(vis, 1410, 1995, 3, TOUCH_LIMITS.perCanvas)).toEqual(detailRect(vis, 1410, 1995, 2, TOUCH_LIMITS.perCanvas));
  });
});

// The real sharpen() of OkuyucuTaraf.ts (compiled from its source) on two sides sharing one budget; the pages are
// stand-ins whose detail() does what mountPdf's does with the budget (the old part replaced, never over the total).
describe('D2-1: two sides at 300 % with a fake budget (the real sharpen of OkuyucuTaraf)', () => {
  async function sides(limits = { perCanvas: 8 * MP, total: 24 * MP }, anaMp = 3) {
    const compiled = await transformWithOxc(readerSource, 'OkuyucuTaraf.ts');
    const decl = compiled.code.match(/^\tsharpen = [\s\S]*?^\t\};/m)?.[0];
    expect(decl).toBeDefined();
    const budget = new CanvasBudget(limits);
    let odak: 'a' | 'b' = 'a';
    const kuyruk: (() => void)[] = [];   // netlestir → settleLater: later, not inside the budget's call
    const view = { left: 0, top: 0, right: 500, bottom: 700, width: 500, height: 700 };
    const taraf = (ad: 'a' | 'b') => {
      const t = new Function('shareBudget', `return new class { ${decl} };`)(shareBudget) as Record<string, unknown> & { sharpen(): void };
      const zoom = { z: 3, get zoomed() { return this.z > 1.01; }, settleLater: () => { kuyruk.push(() => t.sharpen()); } };
      const mounted = new Map<number, unknown>();
      const shownPx = new Map<number, number>();
      for (const i of [0, 1]) {   // two visible pages (book spread), each a page canvas of anaMp
        budget.set(`${ad}:ana${i}`, { page: i, kind: 'ana', px: anaMp * MP, visible: true, taraf: ad }, () => budget.delete(`${ad}:ana${i}`));
        const dKey = `${ad}:detay${i}`;
        mounted.set(i, {
          detailWant: () => 8 * MP,
          detail: (v: unknown, maxPx = limits.perCanvas, yukselt = false) => {
            if (!v) { budget.delete(dKey); shownPx.delete(i); return; }
            const have = shownPx.get(i);
            const sigar = limits.total - budget.used + (have ?? 0);
            const px = Math.min(8 * MP, maxPx, limits.perCanvas, sigar);
            if (have !== undefined && !(yukselt && px >= 1.25 * have)) return;
            if (px <= 0) { budget.bekle(ad); return; }
            if (have !== undefined) { budget.delete(dKey); shownPx.delete(i); }
            budget.set(dKey, { page: i, kind: 'detay', px, visible: true, taraf: ad }, () => { shownPx.delete(i); budget.delete(dKey); });
            shownPx.set(i, px);
          },
        });
      }
      Object.assign(t, {
        open: true, keskinlestir: false, mode: 'kitap', zoom, mounted, s: { ad }, servis: { budget },
        dom: { kitap: { getBoundingClientRect: () => view }, scroll: { getBoundingClientRect: () => view } },
        isVisible: () => true, focusPage: () => 0,
      });
      budget.tarafKaydet(ad, { yakinlasmaAcik: true, acik: () => true, yakinlik: () => zoom.z, odak: () => odak, netlestir: () => { if (!zoom.zoomed) return; t.keskinlestir = true; zoom.settleLater(); } });
      return { t, zoom, px: () => budget.usedBy('detay', ad) };
    };
    const a = taraf('a'), b = taraf('b');
    const bosalt = () => { for (let n = 0; kuyruk.length && n < 50; n++) kuyruk.shift()!(); expect(kuyruk).toEqual([]); };
    return { a, b, budget, bosalt, odakla: (x: 'a' | 'b') => { odak = x; } };
  }

  it('memory enough: both sides keep their full sharp parts and their zoom', async () => {
    const { a, b, budget, bosalt } = await sides({ perCanvas: 8 * MP, total: 48 * MP });
    a.t.sharpen(); b.t.sharpen(); bosalt();
    expect([a.px(), b.px()]).toEqual([16 * MP, 16 * MP]);
    expect([a.zoom.z, b.zoom.z]).toEqual([3, 3]);
    expect(budget.used).toBeLessThanOrEqual(48 * MP);
  });

  it('memory short: the focused side keeps its detail; the other stays zoomed with less (blurry) and never goes over 24 MP', async () => {
    const { a, b, budget, bosalt, odakla } = await sides();
    const tepe: number[] = [];
    const bak = () => { tepe.push(budget.used); expect(budget.used).toBeLessThanOrEqual(24 * MP); };
    odakla('a');
    a.t.sharpen(); bak();
    expect(a.px()).toBe(12 * MP);   // 24 − 12 of page canvases, shared by its two pages
    b.t.sharpen(); bosalt(); bak();
    expect(b.px()).toBe(0);         // nothing left: B shows its page canvases, still at 300 %
    expect(budget.bekliyor('b')).toBe(true);
    expect([a.zoom.z, b.zoom.z]).toEqual([3, 3]);
    // B is touched: it takes A's visible parts back (e); A stays zoomed and waits
    odakla('b');
    b.t.keskinlestir = true; b.t.sharpen(); bosalt(); bak();
    expect(b.px()).toBe(12 * MP);
    expect(a.px()).toBe(0);
    expect(budget.bekliyor('a')).toBe(true);
    expect([a.zoom.z, b.zoom.z]).toEqual([3, 3]);
    // B back to 100 %: its parts go, A's come back by themselves
    b.zoom.z = 1; b.t.sharpen(); bosalt(); bak();
    expect(b.px()).toBe(0);
    expect(a.px()).toBe(12 * MP);
    expect(Math.max(...tepe)).toBeLessThanOrEqual(24 * MP);
  });

  it('one side does not lower the other side\'s zoom (only the budget changes, never zoom.z)', async () => {
    const { a, b, bosalt, odakla } = await sides({ perCanvas: 8 * MP, total: 20 * MP });
    for (const x of ['a', 'b', 'a', 'b', 'a'] as const) { odakla(x); (x === 'a' ? a : b).t.keskinlestir = true; (x === 'a' ? a : b).t.sharpen(); bosalt(); }
    expect([a.zoom.z, b.zoom.z]).toEqual([3, 3]);
    expect(a.px()).toBe(8 * MP);     // A in focus last: 20 − 12 of page canvases
    expect(b.px()).toBe(0);
  });

  it('the sharp-part code keeps the total: what fits once the old part is gone (both sides together)', () => {
    expect(readerSource).toMatch(/const sigar = this\.servis\.budget\.ikiTaraf\(\) \? this\.servis\.budget\.limits\.total - this\.servis\.budget\.used \+ \(shown \? shown\.canvas\.width \* shown\.canvas\.height : 0\) : Infinity;/);
    expect(readerSource).toMatch(/Math\.min\(maxPx, this\.servis\.budget\.limits\.perCanvas, sigar\)\);\r?\n\s*if \(r\.pw \* r\.ph > sigar\)/);
    expect(readerSource).toMatch(/this\.birak\.push\(this\.servis\.budget\.tarafKaydet\(this\.s\.ad, \{/);
  });
});

describe('D2-1: zoom in B behind the flag (the same controller and path as A)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  function zoom(mode: 'pdf' | 'kitap', kapali: Readonly<TarafKapali> | undefined) {
    vi.stubGlobal('window', { addEventListener() {}, setTimeout, clearTimeout });
    vi.stubGlobal('document', { addEventListener() {} });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const dinle = new Map<string, (e: unknown) => void>();
    const el = (ad: string) => ({
      addEventListener: (t: string, f: (e: unknown) => void) => { dinle.set(`${ad}:${t}`, f); },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 700 }), style: {} as Record<string, string>,
      classList: { toggle() {} }, offsetWidth: 500, offsetHeight: 700, clientWidth: 500, clientHeight: 700, scrollLeft: 0, scrollTop: 0,
      setPointerCapture() {}, contains: () => true,
    }) as unknown as HTMLElement;
    const host: ZoomHost = { mode: () => mode, hasPages: () => true, pdfZoom: vi.fn(), settled: vi.fn(), tap: () => false, swipe: vi.fn() };
    const z = new ZoomController(el('root'), el('kitap'), el('zoom'), el('scroll'), el('pages'), host);
    // OkuyucuTaraf's own gate line, run as written on this controller
    const gate = readerSource.match(/^  if \(this\.s\.kapali\?\.yakinlasma\) yakinlastirmayiKapat\(this\.zoom\);/m)?.[0];
    expect(gate).toBeDefined();
    new Function('yakinlastirmayiKapat', gate!).call({ s: { kapali }, zoom: z }, yakinlastirmayiKapat);
    const ic = z as unknown as { onTap(x: number, y: number): void; commitPreview(): void };
    const ptr = (t: string, id: number, x: number, y: number) => dinle.get(`kitap:${t}`)!({ pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, target: { closest: () => null } });
    return { z, ic, host, dinle, ptr };
  }
  const flags = [['A (no kapali)', undefined, true], ['B, flag on (bKapali yakinlasma: false)', bKapali({ yakinlasma: false }), true], ['B, flag off (bKapali yakinlasma: true)', bKapali({ yakinlasma: true }), false], ['B, merged flag (B_KAPALI, D2-1)', B_KAPALI, true]] as const;

  it.each(flags)('%s: double tap', (_ad, kapali, zooms) => {
    const { z, ic } = zoom('pdf', kapali);
    ic.onTap(100, 100); ic.onTap(100, 100);
    expect(z.z).toBe(zooms ? TAP_ZOOM : 1);
    z.reset();
  });

  it.each(flags)('%s: Ctrl + wheel (trackpad pinch, mouse)', (_ad, kapali, zooms) => {
    const { z, ic, host, dinle } = zoom('pdf', kapali);
    dinle.get('root:wheel')!({ ctrlKey: true, deltaY: -110, deltaMode: 0, clientX: 100, clientY: 100, preventDefault() {}, target: null });
    ic.commitPreview();
    expect(z.zoomed).toBe(zooms);
    expect(host.pdfZoom).toHaveBeenCalledTimes(zooms ? 1 : 0);
    z.reset();
  });

  it.each(flags)('%s: two-finger pinch (book mode)', (_ad, kapali, zooms) => {
    const { z, ptr } = zoom('kitap', kapali);
    ptr('pointerdown', 1, 200, 300); ptr('pointerdown', 2, 300, 300);
    ptr('pointermove', 1, 100, 300); ptr('pointermove', 2, 400, 300);   // fingers 3× apart
    expect(z.z).toBeCloseTo(zooms ? 3 : 1, 5);
    ptr('pointerup', 1, 100, 300); ptr('pointerup', 2, 400, 300);
    z.reset();
  });

  it('the flag is still off in this part (merging turns it on); with it on B keeps its zoom on a resize like A', () => {
    expect(B_KAPALI.yakinlasma).toBe(false);
    expect(okuyucuSource).toMatch(/kapali: B_KAPALI, boyuttaYakiniKoru: !B_KAPALI\.yakinlasma \}/);
    expect(!bKapali({ yakinlasma: false }).yakinlasma).toBe(true);
    expect(readerSource).toMatch(/if \(!this\.s\.boyuttaYakiniKoru\) this\.zoom\.reset\(\); this\.dropDetails\(\); this\.relayout\(\);/);
  });

  it('a waiting, zoomed side that is touched draws its sharp parts again (focus = the side touched last)', async () => {
    const compiled = await transformWithOxc(readerSource, 'OkuyucuTaraf.ts');
    const decl = compiled.code.match(/^\todakla = [\s\S]*?^\t\};/m)?.[0];
    expect(decl).toBeDefined();
    const t = new Function(`return new class { ${decl} };`)() as Record<string, unknown> & { odakla(): void };
    const odaklandi: string[] = [];
    const settleLater = vi.fn();
    let bekliyor = true;
    Object.assign(t, { s: { ad: 'b', yanYana: () => false }, open: true, keskinlestir: false, yonetici: { odakla: (x: string) => odaklandi.push(x) },
      servis: { budget: { bekliyor: () => bekliyor } }, zoom: { zoomed: true, settleLater } });
    t.odakla();
    expect(odaklandi).toEqual(['b']);
    expect(settleLater).toHaveBeenCalledTimes(1);
    expect(t.keskinlestir).toBe(true);
    bekliyor = false; t.keskinlestir = false; t.odakla();
    expect(settleLater).toHaveBeenCalledTimes(1);
  });
});

describe('D2-1: ?olcum=1 "Bellek" tab text', () => {
  it('total / limit, peak, each side: focused, visible, released, zoom (keys of D2-0)', () => {
    const b = new CanvasBudget(TOUCH_LIMITS);
    b.tarafKaydet('a', { yakinlasmaAcik: true, acik: () => true, yakinlik: () => 3, odak: () => 'a', netlestir() {} });
    b.tarafKaydet('b', { yakinlasmaAcik: !B_KAPALI.yakinlasma, acik: () => false, yakinlik: () => 1, odak: () => 'a', netlestir() {} });
    b.set('a:ana1', { page: 1, kind: 'ana', px: 3_400_000, visible: true, taraf: 'a' }, () => {});
    b.set('a:detay1', { page: 1, kind: 'detay', px: 8 * MP, visible: true, taraf: 'a' }, () => {});
    const metin = bellekMetni(b.durum());
    expect(metin).toBe([
      'Tuval: 2 · 11.4 MP / tavan 24 MP · ↑ 11.4 MP',
      'Taraf A (odakta) · Tuval 2 · 11.4 MP · görünür 2 · Bırakılan 0 · Yakınlık 300 %',
      'Taraf B · Tuval 0 · 0 MP · görünür 0 · Bırakılan 0 · Yakınlık –',
    ].join('\n'));
    expect(bellekMetni(null)).toBe('Tuval: –');
    const desk = new CanvasBudget(DESKTOP_LIMITS);
    expect(bellekMetni(desk.durum())).toMatch(/^Tuval: 0 · 0 MP \/ tavan ∞ MP/);
    expect(JSON.parse(bellekJson(b.durum()))).toMatchObject({ tuval: 2, tavan: 24 * MP, taraflar: [{ taraf: 'a', odakta: true, yakinlik: 3 }, { taraf: 'b', yakinlik: null }] });
  });
});
