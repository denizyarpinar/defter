import { afterEach, describe, expect, it, vi } from 'vitest';
import { transformWithOxc } from 'vite';
import { PDFDocument } from 'pdf-lib';
import readerSource from './OkuyucuTaraf.ts?raw';
import { IkiKitapKabugu, gizliTut, ikiKitapAcik, ikiKitapDuzeni, ikiKitapSifirla, kilitOku, yakinlastirmayiKapat, type KabukTarafi, type Olcu } from './ikiKitap';
import { OkuyucuServis } from './okuyucuServis';
import { OkuyucuYonetici, type YonetilenTaraf } from './okuyucuYonetici';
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

describe('the lock', () => {
  it.each([['?ikiKitap=1', true], ['?demo&ikiKitap=1&lang=en', true], ['', false], ['?ikiKitap=0', false], ['?demo', false], ['?ikiKitap', false]] as const)(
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

function kur(olcu: Olcu = { w: 1180, h: 820 }, servis: Pick<OkuyucuServis, 'sonTarafKapandi'> = { sonTarafKapandi: vi.fn() }) {
  const s = sahne();
  const a = sahteA();
  const m = new OkuyucuYonetici({ a }, servis);
  m.bagla();   // A's initOkuyucu
  const b = sahteB(m);
  const o = { ...olcu };
  let kurulum = 0;
  const kabuk = new IkiKitapKabugu<SahteB>({
    belge: s.belge, yonetici: m, yer: () => null, olcu: () => o,
    kur: () => { kurulum++; return { taraf: b, kitap: { readerShell: vi.fn() } }; },
  });
  return { ...s, a, m, b, o, kabuk, kurulum: () => kurulum };
}

describe('B shell', () => {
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

// ---- B's limits (kisitli) ----

describe('B (kisitli)', () => {
  it('the 8 buttons stay hidden whatever the side sets after a topic / material change', () => {
    const ad = ['oPenBtnB', 'oAraBtnB', 'oFotoB', 'oDosyaB', 'oOkuB', 'oSayfaEkleB', 'oCopB', 'oTocEditB'];
    const dugmeler = ad.map(id => oge(id) as unknown as HTMLElement);
    for (const d of dugmeler) gizliTut(d);
    // what renderBar / okuDugmesi / sayfaEkleBalon.goster / tocEditDugmesi do for a topic with materials
    for (const d of dugmeler) d.hidden = false;
    expect(dugmeler.map(d => d.hidden)).toEqual(ad.map(() => true));
    gizliTut(null);   // a missing element: nothing
  });

  async function keydown(kisitli: boolean) {
    const compiled = await transformWithOxc(readerSource, 'OkuyucuTaraf.ts');
    const decl = compiled.code.match(/^\tkeydown = [\s\S]*?^\t\};/m)?.[0];
    expect(decl).toBeDefined();
    vi.stubGlobal('document', { getElementById: () => null });
    const taraf = new Function('typing', `return new class { open = true; konusuz = false; bosDurum = null; penOn = true; mode = 'pdf'; ${decl} };`)(() => false) as
      { keydown(e: Partial<KeyboardEvent>): void };
    const ac = vi.fn(), undoRedo = vi.fn();
    Object.assign(taraf, { s: { kisitli }, arama: { ac, acik: false }, undoRedo });
    const tus = (key: string) => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    return { taraf, ac, undoRedo, tus };
  }

  it('Ctrl+F opens no search in B (the browser box stays shut); A opens it as before', async () => {
    const b = await keydown(true);
    const e = b.tus('f');
    b.taraf.keydown(e);
    expect(b.ac).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
    const a = await keydown(false);
    a.taraf.keydown(a.tus('f'));
    expect(a.ac).toHaveBeenCalledTimes(1);
  });

  it("the pen's undo key does nothing in B; in A as before", async () => {
    const b = await keydown(true);
    b.taraf.keydown(b.tus('z'));
    expect(b.undoRedo).not.toHaveBeenCalled();
    const a = await keydown(false);
    a.taraf.keydown(a.tus('z'));
    expect(a.undoRedo).toHaveBeenCalledExactlyOnceWith(false);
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
