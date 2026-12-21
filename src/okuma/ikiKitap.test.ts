import { afterEach, describe, expect, it, vi } from 'vitest';
import { transformWithOxc } from 'vite';
import { PDFDocument } from 'pdf-lib';
import readerSource from './OkuyucuTaraf.ts?raw';
import {
  IkiKitapKabugu, PANEL_MIN_PX, ORAN_ANAHTARI, cizgiDegeri, gizliTut, ikiKitapAcik, ikiKitapDuzeni, ikiKitapOrani, ikiKitapOraniAyarla, ikiKitapSifirla, ilkPay, kilitOku,
  oranOku, oranSakla, oranSikistir, yakinlastirmayiKapat, type KabukTarafi, type Olcu,
} from './ikiKitap';
import { B_KAPALI, bKapali } from './ikiKitapBayrak';
import okuyucuSource from './Okuyucu.ts?raw';
import { ortaCizgiKur } from './ortaCizgi';
import { ikinciTaraftaAc } from './ikinciTaraftaAc';
import { cizimKilidi, cizimKilidiYap } from './cizimKilidi';
import { yazimBildir, yazimDinle, yazimSirasi } from '../drive/yazimSirasi';
import { OkuyucuServis } from './okuyucuServis';
import { OkuyucuYonetici, type TarafKapali, type YonetilenTaraf } from './okuyucuYonetici';
import { ZoomController, type ZoomHost } from './zoomKontrol';

afterEach(() => { ikiKitapSifirla(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('ikiKitapDuzeni', () => {
  it.each([
    [390, 844, null], [844, 390, null], [820, 1180, 'ust'], [1180, 820, 'yan'],
    [1920, 1080, 'yan'], [600, 600, 'yan'], [599, 1000, null],
  ] as const)('%i × %i → %s', (w, h, beklenen) => {
    expect(ikiKitapDuzeni({ w, h })).toBe(beklenen);
  });
});

// D2-1 P2: the split (A's share), a pure number kept on the device
describe('the split ratio', () => {
  it.each([
    [0.5, 0.5], [0.3, 0.3], [0.7, 0.7], [0.29, 0.3], [0, 0.3], [-4, 0.3], [0.71, 0.7], [1, 0.7], [9, 0.7],
    [0.35, 0.35], [0.3 + 0.05, 0.35], [0.45 + 0.05 + 0.05, 0.55], [0.123456, 0.3], [0.444449, 0.4444],
    [Number.NaN, 0.5], [Number.POSITIVE_INFINITY, 0.5], [Number.NEGATIVE_INFINITY, 0.5],
  ])('oranSikistir(%f) → %f', (x, beklenen) => { expect(oranSikistir(x)).toBe(beklenen); });

  it('5 % steps from 50 % reach exactly 30 % and 70 % and stop there', () => {
    let o = 0.5; const yol: number[] = [];
    for (let i = 0; i < 6; i++) yol.push(o = oranSikistir(o + 0.05));
    expect(yol).toEqual([0.55, 0.6, 0.65, 0.7, 0.7, 0.7]);
    o = 0.5; yol.length = 0;
    for (let i = 0; i < 6; i++) yol.push(o = oranSikistir(o - 0.05));
    expect(yol).toEqual([0.45, 0.4, 0.35, 0.3, 0.3, 0.3]);
  });

  it('the first side on screen: A, or B after ⇄ (the same function both ways); the value text in whole percents', () => {
    expect(ilkPay(0.3, false)).toBe(0.3);
    expect(ilkPay(0.3, true)).toBe(0.7);
    expect(ilkPay(ilkPay(0.35, true), true)).toBe(0.35);
    expect(cizgiDegeri(0.3, false)).toEqual({ ilk: 30, ikinci: 70 });
    expect(cizgiDegeri(0.3, true)).toEqual({ ilk: 70, ikinci: 30 });
    expect(cizgiDegeri(0.55, false)).toEqual({ ilk: 55, ikinci: 45 });
  });

  it('kept on the device as a plain number; broken / missing / no storage → 50 % or clamped', () => {
    const kayit = new Map<string, string>();
    const depo = () => ({ getItem: (k: string) => kayit.get(k) ?? null, setItem: (k: string, v: string) => { kayit.set(k, v); } });
    expect(ORAN_ANAHTARI).toBe('defter.ikiKitap.oran');
    expect(oranOku(depo)).toBe(0.5);
    oranSakla(depo, 0.3); expect(kayit.get(ORAN_ANAHTARI)).toBe('0.3'); expect(oranOku(depo)).toBe(0.3);
    oranSakla(depo, 0.95); expect(kayit.get(ORAN_ANAHTARI)).toBe('0.7');
    for (const [v, o] of [['abc', 0.5], ['', 0.5], ['  ', 0.5], ['0.1', 0.3], ['2', 0.7], ['0.62', 0.62]] as const) { kayit.set(ORAN_ANAHTARI, v); expect(oranOku(depo)).toBe(o); }
    const bozuk = () => { throw new Error('private window'); };
    expect(oranOku(bozuk)).toBe(0.5);
    expect(() => oranSakla(bozuk, 0.4)).not.toThrow();
    const yazilamaz = () => ({ getItem: () => '0.4', setItem: () => { throw new Error('quota'); } });
    expect(oranOku(yazilamaz)).toBe(0.4);
    expect(() => oranSakla(yazilamaz, 0.6)).not.toThrow();
  });

  it('the module ratio: clamped when set, 50 % again after the tests reset', () => {
    expect(ikiKitapOrani()).toBe(0.5);
    expect(ikiKitapOraniAyarla(0.1)).toBe(0.3);
    expect(ikiKitapOrani()).toBe(0.3);
    ikiKitapSifirla();
    expect(ikiKitapOrani()).toBe(0.5);
  });
});

// On by default (Klasik room, Deniz 21 Dec): only ?ikiKitap=0 turns it off.
describe('the lock', () => {
  it.each([
    ['', true], ['?demo', true], ['?demo&lang=tr', true],
    ['?ikiKitap=1', true], ['?demo&ikiKitap=1&lang=en', true],
    ['?ikiKitap', true], ['?ikiKitap=', true], ['?ikiKitap=abc', true], ['?ikiKitap=00', true], ['?ikikitap=0', true],
    ['?ikiKitap=0', false], ['?demo&ikiKitap=0&lang=tr', false], ['?ikiKitap=0&ikiKitap=1', false],
  ] as const)(
    '%s → %s', (search, beklenen) => { expect(kilitOku(search)).toBe(beklenen); });
});

// ---- B's shell with node stand-ins (no browser, no new dependency) ----

function siniflar() {
  const set = new Set<string>();
  return {
    set,
    add: (...n: string[]) => { for (const x of n) set.add(x); },
    remove: (...n: string[]) => { for (const x of n) set.delete(x); },
    toggle: (n: string, on?: boolean) => { const v = on ?? !set.has(n); if (v) set.add(n); else set.delete(n); return v; },
    contains: (n: string) => set.has(n),
  };
}
const oge = (id: string, hidden = false) => ({ id, hidden, classList: siniflar() });

function sahne() {
  const app = oge('app'), dugme = oge('oYanina', true);
  const byId = new Map<string, unknown>([['app', app]]);
  const sayac = { klon: 0, ekle: 0, dugme: 0 };
  // the button's template and A's pen button: bagla() puts a copy right before it
  byId.set('ikiKitapDugmeSablon', { content: { cloneNode: () => ({ querySelectorAll: () => [], firstElementChild: dugme }) } });
  byId.set('oPenBtn', { before: (e: typeof dugme) => { sayac.dugme++; byId.set('oYanina', e); } });
  byId.set('okuyucuBSablon', {
    id: 'okuyucuBSablon',
    content: { cloneNode: () => { sayac.klon++; return { querySelectorAll: () => [] }; } },
    after: () => { sayac.ekle++; byId.set('readerB', oge('readerB', true)); },
  });
  const belge = { getElementById: (id: string) => byId.get(id) ?? null } as unknown as Document;
  vi.stubGlobal('document', belge);   // htmlDoldur compares its root with document
  const win = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', win);
  return { belge, app, dugme, sayac, win, readerB: () => byId.get('readerB') as ReturnType<typeof oge> | undefined };
}

type SahteB = KabukTarafi & { open: boolean; init: number };
function sahteB(m: OkuyucuYonetici): SahteB {
  return {
    open: false, init: 0,
    // like OkuyucuTaraf.initOkuyucu: the manager's listeners (bound once) and the three popover subscriptions
    initOkuyucu() { this.init++; m.bagla(); for (let i = 0; i < 3; i++) m.boyutDinle(() => {}); },
    closeOkuyucu() { if (!this.open) return; this.open = false; m.kapandi(); },
    isOkuyucuOpen() { return this.open; },
    keydown: vi.fn(), resize: vi.fn(),
  };
}
const sahteA = (): YonetilenTaraf & { open: boolean } => ({ open: true, isOkuyucuOpen() { return this.open; }, keydown: vi.fn(), resize: vi.fn() });

function kur(olcu: Olcu = { w: 1180, h: 820 }, servis: Pick<OkuyucuServis, 'sonTarafKapandi'> = { sonTarafKapandi: vi.fn() }, darKapat?: boolean) {
  const s = sahne();
  const a = sahteA();
  const m = new OkuyucuYonetici({ a }, servis);
  m.bagla();   // A's initOkuyucu
  const b = sahteB(m);
  const o = { ...olcu };
  let kurulum = 0;
  const kabuk = new IkiKitapKabugu<SahteB>({
    belge: s.belge, yonetici: m, yer: () => null, olcu: () => o, darKapat,
    kur: () => { kurulum++; return { taraf: b, kitap: { readerShell: vi.fn() } }; },
  });
  return { ...s, a, m, b, o, kabuk, kurulum: () => kurulum };
}

describe('B shell', () => {
  it('D2-1 P2: yerlesim / takasli follow the classes sinif() and ⇄ put on #app (the line reads them)', () => {
    const k = kur(); k.kabuk.bagla();
    expect([k.kabuk.yerlesim, k.kabuk.takasli]).toEqual([null, false]);
    k.kabuk.goster(); k.b.open = true;
    expect([k.kabuk.yerlesim, k.kabuk.takasli]).toEqual(['yan', false]);
    k.kabuk.takas(); expect(k.kabuk.takasli).toBe(true);
    k.o.w = 820; k.o.h = 1180; k.m.resize();
    expect([k.kabuk.yerlesim, k.kabuk.takasli]).toEqual(['ust', true]);
    k.kabuk.gizle();
    expect([k.kabuk.yerlesim, k.kabuk.takasli]).toEqual([null, false]);
  });

  it('D1-4: two swaps restore the CSS order without resizing or rebuilding the sides', () => {
    const k = kur(); k.kabuk.goster(); k.b.open = true;
    const resizes = vi.mocked(k.a.resize).mock.calls.length;
    k.kabuk.takas(); expect(k.app.classList.contains('ik-takas')).toBe(true);
    k.kabuk.takas(); expect(k.app.classList.contains('ik-takas')).toBe(false);
    expect(k.a.resize).toHaveBeenCalledTimes(resizes);
    expect(k.kurulum()).toBe(1);
    k.kabuk.takas(); k.kabuk.gizle();
    expect(k.app.classList.contains('ik-takas')).toBe(false);
  });

  it.each([false, true])('D1-4: opening transition locks input for 300 ms, reduce=%s', reduce => {
    vi.useFakeTimers(); vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
    try {
      const k = kur(); k.kabuk.goster(true);
      expect(k.kabuk.gecis).toBe(!reduce);
      k.kabuk.goster(true); expect(k.kurulum()).toBe(1);
      if (!reduce) { k.kabuk.takas(); expect(k.app.classList.contains('ik-takas')).toBe(false); }
      vi.advanceTimersByTime(300); expect(k.kabuk.gecis).toBe(false);
      k.kabuk.gizle(); expect([...k.app.classList.set]).toEqual([]);
    } finally { vi.useRealTimers(); }
  });
  it('built once on the first opening; 50 open / hide rounds keep one #readerB, the subscriptions and the window listeners', () => {
    const k = kur();
    k.kabuk.bagla();
    k.kabuk.bagla();   // twice: still one button, one subscription
    expect(k.sayac.dugme).toBe(1);
    expect(k.dugme.hidden).toBe(false);
    expect(k.readerB()).toBeUndefined();   // nothing before the first opening
    const pencere = k.win.addEventListener.mock.calls.length;
    let abone = -1;
    for (let i = 0; i < 50; i++) {
      expect(k.kabuk.goster()).toBe(k.b);
      k.b.open = true;
      if (abone < 0) abone = k.m.boyutAboneSayisi;
      expect(k.m.taraflar.b).toBe(k.b);
      expect(k.app.classList.contains('ik-yan')).toBe(true);
      expect(k.readerB()!.hidden).toBe(false);
      expect(k.dugme.hidden).toBe(true);
      expect(ikiKitapAcik()).toBe(true);
      k.kabuk.gizle();
      expect(k.b.open).toBe(false);
      expect([...k.app.classList.set]).toEqual([]);
      expect(k.readerB()!.hidden).toBe(true);
      expect(k.dugme.hidden).toBe(false);
      expect(ikiKitapAcik()).toBe(false);
      expect(k.m.boyutAboneSayisi).toBe(abone);
      expect(k.win.addEventListener.mock.calls.length).toBe(pencere);
    }
    expect(abone).toBe(1 + 3);   // the button's own + B's three popovers
    expect(k.sayac).toEqual({ klon: 1, ekle: 1, dugme: 1 });
    expect(k.kurulum()).toBe(1);
    expect(k.b.init).toBe(1);
    expect(k.a.resize).toHaveBeenCalledTimes(100);   // each opening and hiding resizes A (yerlesimDegisti)
  });

  it('iPad portrait: top / bottom; the window turns while B is open: the layout follows, B stays open (also on a phone width)', () => {
    const k = kur({ w: 820, h: 1180 });
    k.kabuk.bagla();
    k.kabuk.goster(); k.b.open = true;
    expect([...k.app.classList.set]).toEqual(['ik-ust']);
    Object.assign(k.o, { w: 1180, h: 820 });
    k.m.resize();
    expect([...k.app.classList.set]).toEqual(['ik-yan']);
    Object.assign(k.o, { w: 390, h: 844 });
    k.m.resize();
    expect([...k.app.classList.set]).toEqual(['ik-ust']);
    expect(k.b.open).toBe(true);
    expect(k.dugme.hidden).toBe(true);
    k.kabuk.gizle();
    expect(k.dugme.hidden).toBe(true);   // a phone: no button
    expect(k.kabuk.goster()).toBeNull();   // and no B
    expect(ikiKitapAcik()).toBe(false);
  });

  // D2-2 P6 (9a; Okuyucu.ts gives darKapat = B's Drive buttons on): 820 → 390 closes B like its ×, the same screen
  // as opening at 390 (no B, no button, no class); 390 → 820 again: the button is back, B is not, A is untouched.
  it('9a: with darKapat a phone width closes B (its close, once); widening again shows the button, not B; A stays open', () => {
    const servis = { sonTarafKapandi: vi.fn() };
    const k = kur({ w: 820, h: 1180 }, servis, true);
    k.kabuk.bagla();
    k.kabuk.goster(); k.b.open = true;
    expect([...k.app.classList.set]).toEqual(['ik-ust']);
    const kapat = vi.spyOn(k.b, 'closeOkuyucu');
    Object.assign(k.o, { w: 390, h: 844 }); k.m.resize();
    expect(kapat).toHaveBeenCalledTimes(1);
    expect(k.b.open).toBe(false);
    expect([k.kabuk.acik, ikiKitapAcik(), [...k.app.classList.set], k.readerB()!.hidden, k.dugme.hidden]).toEqual([false, false, [], true, true]);
    const ilk = kur({ w: 390, h: 844 }); ilk.kabuk.bagla();   // opening narrow from scratch: the same screen
    expect([ilk.kabuk.acik, [...ilk.app.classList.set], ilk.dugme.hidden]).toEqual([false, [], true]);
    k.m.resize(); expect(kapat).toHaveBeenCalledTimes(1);   // once
    Object.assign(k.o, { w: 820, h: 1180 }); k.m.resize();
    expect([k.kabuk.acik, [...k.app.classList.set], k.dugme.hidden, k.a.open]).toEqual([false, [], false, true]);
    expect(k.a.keydown).not.toHaveBeenCalled();
    expect(k.kabuk.goster()).toBe(k.b);   // it opens again on a press, built once
    expect(k.kurulum()).toBe(1);
  });

  it('a phone: no button and B is never built', () => {
    const k = kur({ w: 390, h: 844 });
    k.kabuk.bagla();
    expect(k.dugme.hidden).toBe(true);
    expect(k.kabuk.goster()).toBeNull();
    expect(k.readerB()).toBeUndefined();
    expect(k.sayac.klon).toBe(0);
    expect([...k.app.classList.set]).toEqual([]);
  });

  it("hiding B gives the keys back to A", () => {
    const k = kur();
    k.kabuk.goster(); k.b.open = true;
    k.m.odakla('b');
    k.kabuk.gizle();
    k.m.keydown({ key: 'Escape' } as KeyboardEvent);
    expect(k.a.keydown).toHaveBeenCalledTimes(1);
    expect(k.b.keydown).not.toHaveBeenCalled();
  });
});

// R2: B closing must not take A's unsaved strokes with it
it("B opened and closed while A has a dirty pen file: the file stays in the model, sonTarafKapandi(false)", async () => {
  const s = new OkuyucuServis();
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  await s.penModel.ensure('dosya@v1', async () => pdf.save());
  s.penModel.add('dosya@v1', 0, { id: 's1', arac: 'kalem', renk: '#222222', kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30] });
  s.penFileNames.set('dosya@v1', 'ders.pdf');
  s.saver = { flush: vi.fn(() => Promise.resolve()) } as unknown as OkuyucuServis['saver'];
  s.uploader = { request: vi.fn(() => Promise.resolve()) } as unknown as OkuyucuServis['uploader'];
  const son = vi.spyOn(s, 'sonTarafKapandi');
  const k = kur({ w: 1180, h: 820 }, s);
  k.kabuk.goster(); k.b.open = true;
  k.kabuk.gizle();
  expect(son).toHaveBeenCalledExactlyOnceWith(false);
  expect(s.penModel.dirtyFileIds()).toEqual(['dosya']);
  expect(s.penModel.strokes('dosya@v1', 0).map(x => x.id)).toEqual(['s1']);
  expect(s.penModel.canUndo()).toBe(true);
  expect(s.penFileNames.get('dosya@v1')).toBe('ders.pdf');
});

// ---- B's limits (slice 1: kisitli; D2-0: kapali.*, from ikiKitapBayrak.ts) ----
// D2-2 merge: the flag turned everything on in B; "B with limits" is now built explicitly (the flag before D2-2).
const ESKI_KAPALI = bKapali({ kalem: true, arama: true, driveYaz: true });

describe('B (kapali)', () => {
  it('the 8 buttons stay hidden whatever the side sets after a topic / material change', () => {
    const ad = ['oPenBtnB', 'oAraBtnB', 'oFotoB', 'oDosyaB', 'oOkuB', 'oSayfaEkleB', 'oCopB', 'oTocEditB'];
    const dugmeler = ad.map(id => oge(id) as unknown as HTMLElement);
    for (const d of dugmeler) gizliTut(d);
    // what renderBar / okuDugmesi / sayfaEkleBalon.goster / tocEditDugmesi do for a topic with materials
    for (const d of dugmeler) d.hidden = false;
    expect(dugmeler.map(d => d.hidden)).toEqual(ad.map(() => true));
    gizliTut(null);   // a missing element: nothing
  });

  async function keydown(kapali?: Readonly<TarafKapali>) {
    const compiled = await transformWithOxc(readerSource, 'OkuyucuTaraf.ts');
    const decl = compiled.code.match(/^\tkeydown = [\s\S]*?^\t\};/m)?.[0];
    expect(decl).toBeDefined();
    vi.stubGlobal('document', { getElementById: () => null });
    const taraf = new Function('typing', `return new class { open = true; konusuz = false; bosDurum = null; penOn = true; mode = 'pdf'; ${decl} };`)(() => false) as
      { keydown(e: Partial<KeyboardEvent>): void };
    const ac = vi.fn(), undoRedo = vi.fn();
    Object.assign(taraf, { s: { kapali }, arama: { ac, acik: false }, undoRedo });
    const tus = (key: string) => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    return { taraf, ac, undoRedo, tus };
  }

  it('Ctrl+F opens no search in B (the browser box stays shut); A opens it as before', async () => {
    const b = await keydown(ESKI_KAPALI);
    const e = b.tus('f');
    b.taraf.keydown(e);
    expect(b.ac).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
    const a = await keydown();
    a.taraf.keydown(a.tus('f'));
    expect(a.ac).toHaveBeenCalledTimes(1);
  });

  it("the pen's undo key does nothing in B; in A as before", async () => {
    const b = await keydown(ESKI_KAPALI);
    b.taraf.keydown(b.tus('z'));
    expect(b.undoRedo).not.toHaveBeenCalled();
    const a = await keydown();
    a.taraf.keydown(a.tus('z'));
    expect(a.undoRedo).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('merged flag (B_KAPALI, D2-2): Ctrl+F opens B\'s own search and Ctrl+Z undoes in B, as in A', async () => {
    const b = await keydown(B_KAPALI);
    b.taraf.keydown(b.tus('f'));
    b.taraf.keydown(b.tus('z'));
    expect(b.ac).toHaveBeenCalledTimes(1);
    expect(b.undoRedo).toHaveBeenCalledExactlyOnceWith(false);
  });

  function zoom(mode: 'pdf' | 'kitap', kapali: boolean) {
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
    if (kapali) yakinlastirmayiKapat(z);
    const ic = z as unknown as { zoomTo(z: number, x: number, y: number, anim: boolean): void; onTap(x: number, y: number): void; commitPreview(): void };
    return { z, ic, host, dinle };
  }

  it.each(['pdf', 'kitap'] as const)('B stays unzoomed in %s mode: double tap, Ctrl + wheel, a direct zoom', mode => {
    const { z, ic, host, dinle } = zoom(mode, true);
    ic.onTap(100, 100); ic.onTap(100, 100);   // a double tap
    dinle.get('root:wheel')!({ ctrlKey: true, deltaY: -300, deltaMode: 0, clientX: 100, clientY: 100, preventDefault() {}, target: null });
    ic.commitPreview();
    ic.zoomTo(3, 100, 100, false);
    expect(z.z).toBe(1);
    expect(z.zoomed).toBe(false);
    expect(host.pdfZoom).not.toHaveBeenCalled();
    z.reset();
  });

  it('control: without the switch the same zoom works (A)', () => {
    const { z, ic, host } = zoom('pdf', false);
    ic.zoomTo(3, 100, 100, false);
    expect(z.z).toBe(3);
    expect(host.pdfZoom).toHaveBeenCalledTimes(1);
    z.reset();
  });
});

// ---- D2-0: slice 2's contract. B is as in slice 1; the hooks are empty ----

describe('D2-0: kapali.* is slice 1 kisitli, feature by feature', () => {
  const SEKIZ = ['penBtn', 'araBtn', 'foto', 'dosya', 'oku', 'sayfaEkle', 'cop', 'tocEdit'];
  // initOkuyucu's block, run as written (plain JS) on stand-in buttons: which ones gizliTut gets, in order
  function gizliListesi(kapali?: Readonly<TarafKapali>): string[] {
    const blok = readerSource.match(/^  const kapali = this\.s\.kapali;\r?\n[\s\S]*?^    for \(const b of gizli\) gizliTut\(b\);\r?\n  \}/m)?.[0];
    expect(blok).toBeDefined();
    const dom = Object.fromEntries(SEKIZ.map(id => [id, { id }]));
    const gizli: string[] = [];
    new Function('gizliTut', blok!).call({ s: { kapali }, dom }, (b: { id: string } | null) => { if (b) gizli.push(b.id); });
    return gizli;
  }

  it("B_KAPALI hides slice 1's 8 buttons in the same order; A (no kapali) hides none", () => {
    expect(gizliListesi(ESKI_KAPALI)).toEqual(SEKIZ);
    expect(gizliListesi()).toEqual([]);
    expect(gizliListesi(B_KAPALI)).toEqual([]);   // merged flag (D2-2): B hides none of the 8
  });

  it('each feature hides only its own buttons (a part turning one on in its test)', () => {
    expect(gizliListesi({ ...ESKI_KAPALI, kalem: false })).toEqual(SEKIZ.filter(x => x !== 'penBtn'));
    expect(gizliListesi({ ...ESKI_KAPALI, arama: false })).toEqual(SEKIZ.filter(x => x !== 'araBtn'));
    expect(gizliListesi({ ...ESKI_KAPALI, driveYaz: false })).toEqual(['penBtn', 'araBtn']);
    expect(gizliListesi({ ...ESKI_KAPALI, yakinlasma: false })).toEqual(SEKIZ);
    expect(gizliListesi(bKapali({ kalem: false, arama: false, yakinlasma: false, driveYaz: false }))).toEqual([]);
  });

  async function keydown(kapali?: Readonly<TarafKapali>) {
    const compiled = await transformWithOxc(readerSource, 'OkuyucuTaraf.ts');
    const decl = compiled.code.match(/^\tkeydown = [\s\S]*?^\t\};/m)?.[0];
    vi.stubGlobal('document', { getElementById: () => null });
    const taraf = new Function('typing', `return new class { open = true; konusuz = false; bosDurum = null; penOn = true; mode = 'pdf'; ${decl} };`)(() => false) as
      { keydown(e: Partial<KeyboardEvent>): void };
    const ac = vi.fn(), undoRedo = vi.fn();
    Object.assign(taraf, { s: { kapali }, arama: { ac, acik: false }, undoRedo });
    const tus = (key: string) => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    taraf.keydown(tus('f'));
    taraf.keydown(tus('z'));
    return { arama: ac.mock.calls.length, geriAl: undoRedo.mock.calls.length };
  }

  it('Ctrl+F follows kapali.arama, Ctrl+Z kapali.kalem', async () => {
    expect(await keydown(ESKI_KAPALI)).toEqual({ arama: 0, geriAl: 0 });
    expect(await keydown({ ...ESKI_KAPALI, arama: false })).toEqual({ arama: 1, geriAl: 0 });
    expect(await keydown({ ...ESKI_KAPALI, kalem: false })).toEqual({ arama: 0, geriAl: 1 });
    expect(await keydown()).toEqual({ arama: 1, geriAl: 1 });
    expect(await keydown(B_KAPALI)).toEqual({ arama: 1, geriAl: 1 });   // merged flag (D2-2): B as A
  });

  it('the pen and zoom gates read kapali.*; no kisitli is left; B is built from the flag', () => {
    expect(readerSource).not.toMatch(/kisitli/);
    expect(readerSource).toMatch(/if \(on === this\.penOn \|\| \(on && this\.s\.kapali\?\.kalem\)\) return;/);
    expect(readerSource).toMatch(/if \(this\.s\.kapali\?\.yakinlasma\) yakinlastirmayiKapat\(this\.zoom\);/);
    expect(readerSource).toMatch(/if \(import\.meta\.env\.DEV && this\.s\.ad === 'a'\) \{/);   // the dev hooks: A's only, as before
    expect(okuyucuSource).not.toMatch(/kisitli/);
    expect(okuyucuSource).toMatch(/ad: 'b', [^\n]*kapali: B_KAPALI, boyuttaYakiniKoru: !B_KAPALI\.yakinlasma \}/);
    expect(okuyucuSource).toMatch(/kabuk\.bagla\(\);\r?\n[^\n]*\r?\n  ortaCizgiKur\(kabuk, yonetici\);/);
    expect(okuyucuSource).toMatch(/return kilit && ikinciBaglam \? ikinciTarafaDevret\(ikinciBaglam, hedef\) : Promise\.resolve\(false\);/);
  });
});

describe('D2-0: the empty hooks', () => {
  // anything read or written on these is recorded
  function izle(ad: string, erisim: string[]): object {
    return new Proxy({}, {
      get: (_t, k) => { erisim.push(`${ad}.${String(k)}`); return undefined; },
      set: (_t, k) => { erisim.push(`${ad}.${String(k)}=`); return true; },
      has: (_t, k) => { erisim.push(`${ad} has ${String(k)}`); return false; },
    });
  }

  // D2-1 P2 filled ortaCizgiKur (its own tests: ortaCizgi.test.ts). What stays of the contract: with no #app it adds
  // nothing, and Okuyucu.ts still calls it only in ikiKitapKur (the locked address), right after kabuk.bagla().
  it('D2-1 P2: ortaCizgiKur with no #app adds nothing; its undo does nothing', () => {
    const erisim: string[] = [];
    const belge = { getElementById: (id: string) => { erisim.push(`document.getElementById(${id})`); return null; } };
    const birak = ortaCizgiKur(izle('kabuk', erisim) as never, izle('yonetici', erisim) as never, { belge: belge as never, pencere: izle('window', erisim) as never, depo: () => izle('depo', erisim) as never });
    expect(typeof birak).toBe('function');
    birak();
    expect(erisim).toEqual(['document.getElementById(app)']);
    expect(okuyucuSource.match(/ortaCizgiKur\(/g)).toHaveLength(1);
    expect(okuyucuSource).toMatch(/function ikiKitapKur\([\s\S]*?kabuk\.bagla\(\);[\s\S]*?ortaCizgiKur\(kabuk, yonetici\);[\s\S]*?^\}/m);
    expect(okuyucuSource).toMatch(/if \(kilit\) ikiKitapKur\(yer\);/);
  });

  it('ikinciTaraftaAc says false for both sides and touches nothing', async () => {
    const erisim: string[] = [];
    vi.stubGlobal('document', izle('document', erisim));
    const kitap = { id: 'k', title: 'K' } as never;
    await expect(ikinciTaraftaAc(izle('baglam', erisim) as never, { taraf: 'sag', kitap, klasor: 'f', konu: { unit: 0, topic: 1 }, metin: 'q' })).resolves.toBe(false);
    await expect(ikinciTaraftaAc(izle('baglam', erisim) as never, { taraf: 'sol', kitap, klasor: null })).resolves.toBe(false);
    expect(erisim).toEqual([]);
  });

  it('cizimKilidi (D2-2 P5, KARAR 4): one movement at a time; the other side is refused until the holder gives it back', () => {
    expect(cizimKilidi.sahibi).toBeNull();
    const k = cizimKilidiYap();
    expect(k.al('a', 1)).toBe(true);
    expect(k.sahibi).toBe('a');
    expect(k.serbest('b')).toBe(false);
    expect(k.al('b', 2)).toBe(false);
    expect(k.serbest('a')).toBe(true);
    k.birak('b');
    expect(k.sahibi).toBe('a');
    k.birak('a', 1);
    expect(k.sahibi).toBeNull();
    expect(k.al('b', 2)).toBe(true);
    k.birak('b');
    expect(k.sahibi).toBeNull();
  });

  it('yazimSirasi (D2-1 P1): jobs of one file run one after another, an error does not block the next; the steps are told', async () => {
    const duyulan = vi.fn();
    const birak = yazimDinle(duyulan);
    let bitir!: () => void;
    const uzun = new Promise<void>(r => { bitir = r; });
    const sira: string[] = [];
    const a = yazimSirasi('dosya', async () => { sira.push('a+'); await uzun; sira.push('a-'); });
    const b = yazimSirasi('dosya', async () => { sira.push('b'); });
    await vi.waitFor(() => expect(sira).toEqual(['a+']));
    await new Promise(r => setTimeout(r, 5));
    expect(sira).toEqual(['a+']);   // b waits for a (KARAR 3)
    bitir(); await a; await b;
    expect(sira).toEqual(['a+', 'a-', 'b']);
    const hata = new Error('drive');
    await expect(yazimSirasi('dosya', () => Promise.reject(hata))).rejects.toBe(hata);
    expect(await yazimSirasi('dosya', async () => 7)).toBe(7);
    expect(duyulan.mock.calls.map(([d]) => d.asama)).toContain('sirada');
    // the listeners (P1 tells, P6 listens)
    const n = duyulan.mock.calls.length;
    const d = { dosya: 'dosya', asama: 'bitti' as const, sonuc: 'yazildi' as const, zaman: 1 };
    yazimBildir(d);
    expect(duyulan).toHaveBeenLastCalledWith(d);
    birak();
    yazimBildir(d);
    expect(duyulan).toHaveBeenCalledTimes(n + 1);
  });
});

describe('D2-3 pixel and percentage floors', () => {
  it.each([1180, 1280, 1920, 784, 780, 600])('%i px: both floors, or equal halves when impossible', width => {
    const low = oranSikistir(0, width), high = oranSikistir(1, width);
    expect(low + high).toBe(1);
    if (width < 2 * PANEL_MIN_PX) {
      expect([low, high]).toEqual([0.5, 0.5]);
    } else {
      expect(low * width).toBeGreaterThanOrEqual(PANEL_MIN_PX);
      expect((1 - high) * width).toBeGreaterThanOrEqual(PANEL_MIN_PX);
      expect(low).toBeGreaterThanOrEqual(0.3);
      expect(high).toBeLessThanOrEqual(0.7);
      if (width === 1920) expect([low, high]).toEqual([0.3, 0.7]);
    }
  });
});
