import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { transformWithOxc } from 'vite';
import readerSource from './OkuyucuTaraf.ts?raw';
import { cizimKilidi, cizimKilidiYap, type CizimKilidi, type CizimTarafi } from './cizimKilidi';
import { OkuyucuServis, type OkuyucuServisKancalari } from './okuyucuServis';
import { pageKind } from './sayfaIcerik';
import type { BookPage } from './kitapSayfalari';
import { isSampleId } from './ornekKaynak';
import { PenInput, type PenHost, type PenPage } from '../kalem/kalemModu';
import { PenModel, fileIdOf, versionOf } from '../kalem/cizimModeli';
import { inView, type Stroke } from '../kalem/cizgi';
import { locative } from '../kalem/gecmis';
import { elModuEnabled } from '../kalem/girdi';
import { remainingDiff, type PendingRecord } from '../kalem/bekleyenFark';
import { DriveUploader, type UploadDeps, type UploaderHooks, type UploadStatus, type Uploaded } from '../kalem/pdfKayit';
import { readDefterStrokes } from '../kalem/pdfNotlari';
import { ekleVeYukle } from '../defter/ozeteEkle';
import { SahteDrive } from '../drive/sahteDrive';
import { yedekBelleginiSifirla } from '../drive/pdfYazici';
import { dil, t as dilT } from '../dil';
import { toast } from '../ui/toast';

// sayfaIcerik.ts reads location.search when it loads (the pen layer mode): a plain page address for this file
vi.hoisted(() => { if (typeof location === 'undefined') Object.defineProperty(globalThis, 'location', { value: { search: '' }, configurable: true, writable: true }); });
vi.mock('../kalem/kalemOlcum', () => ({ kalemOlcer: null }));
vi.mock('../ui/toast', () => ({ toast: vi.fn() }));

// Two books, D2-2 P5: the pen in both books. One pen model per file and one Drive queue (okuyucuServis.ts), the
// page's one-movement lock (cizimKilidi.ts, KARAR 4), undo = the newest stroke whichever side (KARAR 1).
// The plan's V rows of the pen (PLAN.md "Drive: veri kaybı senaryoları") are here; ikiKitapYazim.test.ts keeps
// them as it.todo (it is P6's file in D2-2): V1, V2, V5 (R2), V11, V12.
// OkuyucuTaraf's members are run as written (the compiled source, as ikiKitap.test.ts / ikiKitapAkis.test.ts do)
// on small stand-ins; the Drive side runs the real DriveUploader / ekleVeYukle on drive/sahteDrive.ts.

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.mocked(toast).mockClear(); });

// ---- 1. the lock ----

describe('cizimKilidi (KARAR 4): one movement at a time across the two books', () => {
  it('free: either side may take it; it remembers the side drawing', () => {
    const k = cizimKilidiYap();
    expect(k.sahibi).toBeNull();
    expect(k.serbest('a')).toBe(true);
    expect(k.serbest('b')).toBe(true);
    expect(k.al('a', 1)).toBe(true);
    expect(k.sahibi).toBe('a');
    expect(k.serbest('a')).toBe(true);
    expect(k.serbest('b')).toBe(false);
  });

  it('while A draws, B is refused (whatever pointer); after A gives it back, B may', () => {
    const k = cizimKilidiYap();
    k.al('a', 1);
    expect(k.al('b', 2)).toBe(false);
    expect(k.al('b', 1)).toBe(false);
    expect(k.sahibi).toBe('a');
    k.birak('b', 2);   // another side's end changes nothing
    k.birak('b');
    expect(k.sahibi).toBe('a');
    k.birak('a', 1);
    expect(k.sahibi).toBeNull();
    expect(k.al('b', 2)).toBe(true);
    expect(k.sahibi).toBe('b');
  });

  it('the same side may take it again with a new pointer; the old movement\'s late end then gives nothing back', () => {
    const k = cizimKilidiYap();
    k.al('a', 1);
    expect(k.al('a', 5)).toBe(true);   // an end that never came does not block the side itself
    k.birak('a', 1);
    expect(k.sahibi).toBe('a');
    k.birak('a', 5);
    expect(k.sahibi).toBeNull();
  });

  it('birak without a pointer: whatever the side holds (pen off, the side closed)', () => {
    const k = cizimKilidiYap();
    k.al('b', 9);
    k.birak('a');
    expect(k.sahibi).toBe('b');
    k.birak('b');
    expect(k.sahibi).toBeNull();
  });

  it('the page has one lock; a new one is separate', () => {
    expect(cizimKilidi.sahibi).toBeNull();
    const k = cizimKilidiYap();
    k.al('a', 1);
    expect(cizimKilidi.sahibi).toBeNull();
    expect(cizimKilidi.serbest('b')).toBe(true);
  });
});

// ---- 2. V12: the real PenInput of each side with the lock ----

// An event surface (capture listeners first, as kalemGezinme.test.ts) that is also the target: its .o-page is `kutu`
class Yuzey {
  readonly ekler: unknown[] = [];
  readonly kutu = {
    append: (x: unknown) => { this.ekler.push(x); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 800 }),
    setPointerCapture() {}, releasePointerCapture() {},
    classList: { add() {}, remove() {} },
  };
  private dinle = new Map<string, { capture: boolean; fn: (e: Event) => void }[]>();
  addEventListener(type: string, fn: (e: Event) => void, o?: boolean | AddEventListenerOptions): void {
    const l = this.dinle.get(type) ?? [];
    l.push({ capture: o === true || (typeof o === 'object' && !!o.capture), fn });
    this.dinle.set(type, l);
  }
  closest(sel: string): unknown { return sel === '.o-page' ? this.kutu : null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 600, height: 800 }; }
  scrollBy() {}
  yay(type: string, props: Record<string, unknown>): void {
    const e = new Event(type, { cancelable: true });
    Object.defineProperties(e, { target: { value: this }, currentTarget: { value: this } });
    for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v });
    const l = this.dinle.get(type) ?? [];
    for (const x of [...l.filter(y => y.capture), ...l.filter(y => !y.capture)]) x.fn(e);
  }
}

const VP = { width: 600, height: 800, scale: 1, convertToPdfPoint: (x: number, y: number) => [x, 800 - y], convertToViewportPoint: (x: number, y: number) => [x, 800 - y] };

function svgOgesi() {
  return { setAttribute() {}, append() {}, remove() {} };
}

function ortam() {
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('window', Object.assign(new Yuzey(), { setTimeout: () => 1 }));
  vi.stubGlobal('document', Object.assign(new Yuzey(), { hidden: false, createElementNS: () => svgOgesi() }));
  vi.stubGlobal('location', { search: '' });
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) });
}

interface Taraf { pen: PenInput; alan: Yuzey; add: ReturnType<typeof vi.fn>; erase: ReturnType<typeof vi.fn>; eraseEnd: ReturnType<typeof vi.fn>; eraseCancel: ReturnType<typeof vi.fn>; kilitli: ReturnType<typeof vi.fn>; arac: { v: 'kalem' | 'silgi' } }

function kalemTarafi(ad: CizimTarafi, kilit: CizimKilidi | null): Taraf {
  const alan = new Yuzey();
  const page: PenPage = { index: 0, viewport: VP as never };
  const arac = { v: 'kalem' as 'kalem' | 'silgi' };
  const add = vi.fn(), erase = vi.fn(), eraseEnd = vi.fn(), eraseCancel = vi.fn(), kilitli = vi.fn();
  const host: PenHost = {
    pageAt: () => page, pageAtPoint: () => ({ box: alan.kutu as never, page }), tool: () => arac.v,
    style: () => ({ arac: 'kalem', renk: ad === 'a' ? '#222222' : '#1d3a8a', kalinlik: 2.2, opaklik: 1 }),
    add, erase, eraseEnd, eraseCancel, penSeen() {}, elModuDegisti() {}, fingerPan: () => true, scroller: alan as never,
    ...(kilit ? { kilit: { al: (id: number) => kilit.al(ad, id), birak: (id?: number) => kilit.birak(ad, id) }, kilitli } : {}),
  };
  const pen = new PenInput([alan as never], host);
  pen.active = true;
  return { pen, alan, add, erase, eraseEnd, eraseCancel, kilitli, arac };
}

let zaman = 1000;
const isaret = (t: Taraf, type: string, id: number, x: number, y: number, pointerType = 'pen') =>
  t.alan.yay(type, { pointerId: id, pointerType, button: 0, clientX: x, clientY: y, width: 1, pressure: 0.5, timeStamp: zaman += 8, isPrimary: true });
const cizgi = (t: Taraf, id: number, noktalar: [number, number][], pointerType = 'pen') => {
  isaret(t, 'pointerdown', id, ...noktalar[0], pointerType);
  for (const p of noktalar.slice(1)) isaret(t, 'pointermove', id, ...p, pointerType);
  isaret(t, 'pointerup', id, ...noktalar[noktalar.length - 1], pointerType);
};

describe('V12 · A\'da çizgi ya da silgi sürerken B\'ye dokunuş: B\'de çizgi başlamaz, A\'nınki bozulmaz (KARAR 4)', () => {
  beforeEach(ortam);

  const A_YOLU: [number, number][] = [[100, 100], [140, 120], [180, 150], [220, 190]];

  it('a pen on B while A draws: nothing starts in B, A\'s stroke is exactly what A alone draws; once A lifts, B draws', () => {
    // A alone (control): the same path without B
    const tek = kalemTarafi('a', cizimKilidiYap());
    cizgi(tek, 1, A_YOLU);
    const yalniz = (tek.add.mock.calls[0][1] as Stroke).noktalar;
    tek.pen.dispose();

    const k = cizimKilidiYap();
    const a = kalemTarafi('a', k), b = kalemTarafi('b', k);
    isaret(a, 'pointerdown', 1, ...A_YOLU[0]);
    isaret(a, 'pointermove', 1, ...A_YOLU[1]);
    expect(k.sahibi).toBe('a');
    // B: a pen down, moves and up in the middle of A's stroke
    isaret(b, 'pointerdown', 2, 300, 300);
    expect(b.pen.isDrawing()).toBe(false);
    expect(b.alan.ekler).toHaveLength(0);   // no live path in B
    expect(b.kilitli).toHaveBeenCalledTimes(1);
    isaret(b, 'pointermove', 2, 320, 330);
    isaret(b, 'pointerup', 2, 340, 360);
    expect(b.add).not.toHaveBeenCalled();
    expect(a.pen.isDrawing()).toBe(true);
    isaret(a, 'pointermove', 1, ...A_YOLU[2]);
    isaret(a, 'pointermove', 1, ...A_YOLU[3]);
    isaret(a, 'pointerup', 1, ...A_YOLU[3]);
    expect(a.add).toHaveBeenCalledTimes(1);
    expect((a.add.mock.calls[0][1] as Stroke).noktalar).toEqual(yalniz);
    expect((a.add.mock.calls[0][1] as Stroke).renk).toBe('#222222');
    expect(k.sahibi).toBeNull();   // A lifted: free
    cizgi(b, 3, [[300, 300], [350, 350]]);
    expect(b.add).toHaveBeenCalledTimes(1);
    expect((b.add.mock.calls[0][1] as Stroke).renk).toBe('#1d3a8a');
    expect(k.sahibi).toBeNull();
  });

  it('a finger on B (no Pencil seen there: a finger would draw) is refused the same way', () => {
    const k = cizimKilidiYap();
    const a = kalemTarafi('a', k), b = kalemTarafi('b', k);
    isaret(a, 'pointerdown', 1, 100, 100);
    isaret(b, 'pointerdown', 7, 300, 300, 'touch');
    isaret(b, 'pointerup', 7, 300, 300, 'touch');
    expect(b.add).not.toHaveBeenCalled();
    expect(b.kilitli).toHaveBeenCalledTimes(1);
    isaret(a, 'pointermove', 1, 150, 150);
    isaret(a, 'pointerup', 1, 150, 150);
    expect(a.add).toHaveBeenCalledTimes(1);
  });

  it('an eraser drag in A: B\'s pen erases / draws nothing until A\'s drag ends; the drag is one operation in A', () => {
    const k = cizimKilidiYap();
    const a = kalemTarafi('a', k), b = kalemTarafi('b', k);
    a.arac.v = 'silgi';
    isaret(a, 'pointerdown', 1, 100, 100);
    expect(k.sahibi).toBe('a');
    b.arac.v = 'silgi';
    isaret(b, 'pointerdown', 2, 300, 300);
    isaret(b, 'pointermove', 2, 310, 310);
    expect(b.erase).not.toHaveBeenCalled();
    isaret(a, 'pointermove', 1, 140, 140);
    isaret(a, 'pointerup', 1, 140, 140);
    expect(a.erase.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(a.eraseEnd).toHaveBeenCalledTimes(1);
    expect(a.eraseCancel).not.toHaveBeenCalled();
    expect(k.sahibi).toBeNull();
    isaret(b, 'pointerup', 2, 310, 310);   // B's refused pointer ends: nothing
    expect(b.eraseEnd).not.toHaveBeenCalled();
  });

  it('A\'s movement dropped (pen off, pointercancel, dispose): the lock is free at once', () => {
    const k = cizimKilidiYap();
    const a = kalemTarafi('a', k);
    isaret(a, 'pointerdown', 1, 100, 100);
    a.pen.cancel();   // setPen(false) / undo
    expect(k.sahibi).toBeNull();
    isaret(a, 'pointerdown', 2, 100, 100);
    isaret(a, 'pointercancel', 2, 100, 100);
    expect(k.sahibi).toBeNull();
    a.arac.v = 'silgi';
    isaret(a, 'pointerdown', 3, 100, 100);
    expect(k.sahibi).toBe('a');
    a.pen.dispose();   // the side goes
    expect(k.sahibi).toBeNull();
    expect(a.eraseCancel).toHaveBeenCalledTimes(1);
  });

  it('one reader (no lock in the host, as a PenInput without the two-books part): draws as before', () => {
    const a = kalemTarafi('a', null);
    cizgi(a, 1, A_YOLU);
    expect(a.add).toHaveBeenCalledTimes(1);
  });
});

// ---- 3. OkuyucuTaraf's members, as written ----

let derlenmis = '';
beforeAll(async () => { derlenmis = (await transformWithOxc(readerSource, 'OkuyucuTaraf.ts')).code; });

// One class member of the compiled source: from `\t<ad> = ` to the next member (one tab in) or the class end
function uye(ad: string): string {
  const bas = derlenmis.search(new RegExp(`^\\t${ad} = `, 'm'));
  expect(bas, ad).toBeGreaterThanOrEqual(0);
  const sonra = derlenmis.slice(bas + 1);
  const son = sonra.search(/\n\t(?:[A-Za-z_$][\w$]*\s*=|constructor\(|get |set |static |async |[A-Za-z_$][\w$]*\()|\n\}/);
  return derlenmis.slice(bas, bas + 1 + son);
}

const UYELER = ['keydown', 'undoRedo', 'oteki', 'ikiKalem', 'otekiKalemde', 'kalemGorunumu', 'yerGorunumu', 'onScreen', 'whereText', 'changed', 'relayer',
  'otekiyeBildir', 'otekiKalemDegisti', 'kilitAl', 'kilitUyarisi', 'otekiCiziyor', 'ayniDosyaAcik', 'uploadStatus', 'renderTools', 'moveVersion'];

const fileKey = (p: BookPage) => `${p.dosyaId}@${p.modifiedTime}`;
const typing = () => false;

const sayfa = (n: number, dosyaId = 'P', modifiedTime = 'v1'): BookPage => ({ bolumIndex: 0, tur: 'orijinal' as BookPage['tur'], dosyaId, modifiedTime, mimeType: 'application/pdf', ad: `${dosyaId}.pdf`, pdfSayfa: n });
const vurus = (id: string, renk = '#222222'): Stroke => ({ id, arac: 'kalem', renk, kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30] });

interface YanTaraf {
  s: { ad: 'a' | 'b'; kapali?: { kalem: boolean; arama: boolean; yakinlasma: boolean; driveYaz: boolean } };
  open: boolean; penOn: boolean; pages: BookPage[]; mounted: Map<number, { pdf: BookPage; layer: ReturnType<typeof vi.fn> }>;
  pen: { cancel: ReturnType<typeof vi.fn>; isDrawing: () => boolean };
  gorunen: number[]; temizSayfalar: number[];
  toolbar: { set: ReturnType<typeof vi.fn> };
  keydown(e: Partial<KeyboardEvent>): void; undoRedo(redo: boolean): void; changed(id: string): void; kilitAl(id: number): boolean;
  otekiKalemDegisti(v: { id: string; taraf?: 'a' | 'b' }): void; otekiyeBildir(id: string): void; otekiCiziyor(): void; ayniDosyaAcik(): boolean;
  kalemGorunumu(): unknown; yerGorunumu: unknown; uploadStatus(s: UploadStatus): void; renderTools(): void; moveVersion(id: string, eski: string, yeni: string): void;
  otekiKalemde(): boolean; ikiKalem(): boolean;
}

const KAPALI = { kalem: true, arama: true, yakinlasma: false, driveYaz: true };   // the flag as in this tree (ikiKitapBayrak.ts)
const ACIK = { ...KAPALI, kalem: false, arama: false };                              // what the merge turns on

async function ikiTaraf(o: { bKapali?: typeof KAPALI; aSayfalar?: BookPage[]; bSayfalar?: BookPage[] } = {}) {
  vi.stubGlobal('document', { getElementById: () => null });
  vi.stubGlobal('addEventListener', vi.fn());
  const kilit = cizimKilidiYap();
  const pageCache = new Map(), topicCache = new Map();
  const Sinif = new Function('toast', 'dilT', 'dil', 'locative', 'fileIdOf', 'pageKind', 'fileKey', 'cizimKilidi', 'typing', 'isSampleId', 'elModuEnabled', 'pageCache', 'topicCache',
    `return class {\n${UYELER.map(uye).join('\n')}\n};`)(toast, dilT, dil, locative, fileIdOf, pageKind, fileKey, kilit, typing, isSampleId, elModuEnabled, pageCache, topicCache);
  const servis = new OkuyucuServis();
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) pdf.addPage([200, 200]);
  await servis.penModel.ensure('P@v1', async () => pdf.save());
  servis.saver = { changed: vi.fn(), flush: vi.fn(async () => {}) } as unknown as OkuyucuServis['saver'];
  servis.uploader = { soon: vi.fn(), request: vi.fn(async () => {}) } as unknown as OkuyucuServis['uploader'];
  const taraflar: Record<string, YanTaraf> = {};
  const yonetici = { taraflar };
  const kur = (ad: 'a' | 'b', kapali: typeof KAPALI | undefined, pages: BookPage[], gorunen: number[]): YanTaraf => {
    const t = new Sinif() as YanTaraf;
    Object.assign(t, {
      s: { ad, kapali }, servis, yonetici, open: true, penOn: false, pages, gorunen, temizSayfalar: [], folder: 'kitap-klasoru', bosSahte: null,
      mounted: new Map(gorunen.map(i => [i, { pdf: pages[i], layer: vi.fn() }])),
      pen: { cancel: vi.fn(), isDrawing: () => false, penSeen: false }, toolbar: { set: vi.fn() }, dom: { penBtn: null },
      isVisible(this: YanTaraf, i: number) { return this.gorunen.includes(i); },
      sayfaGorunumu(this: YanTaraf, i: number) { return this.temizSayfalar.includes(i) ? 'temiz' : 'orijinal'; },
      ekGosteriliyor: () => false, arama: { ac: vi.fn(), acik: false },
    });
    servis.abone('kalemDegisti', t.otekiKalemDegisti);   // the constructor's listener (checked against the source below)
    servis.abone('dosyaSurumu', v => t.moveVersion(v.id, v.eski, v.yeni));
    taraflar[ad] = t;
    return t;
  };
  const aSayfalar = o.aSayfalar ?? [sayfa(1), sayfa(2), sayfa(3)];
  const bSayfalar = o.bSayfalar ?? [sayfa(1), sayfa(2), sayfa(3)];
  const a = kur('a', undefined, aSayfalar, [0]);
  const b = kur('b', o.bKapali ?? ACIK, bSayfalar, [0]);
  // a stroke drawn on a side: what PenInput's add does there (the model, then changed)
  const ciz = (t: YanTaraf, sayfaNo: number, s: Stroke) => { servis.penModel.add('P@v1', sayfaNo - 1, inView(s, t.temizSayfalar.includes(sayfaNo - 1) ? 'temiz' : 'orijinal')); t.changed('P'); };
  const idler = (sayfaNo: number) => servis.penModel.strokes('P@v1', sayfaNo - 1).map(x => x.id);
  return { a, b, servis, kilit, ciz, idler, pageCache };
}

describe('the wiring in OkuyucuTaraf.ts (source)', () => {
  it('the constructor listens with otekiKalemDegisti; the pen input gets the side\'s lock; setPen and the gizliTut block keep their D2-0 lines', () => {
    expect(readerSource).toMatch(/servis\.abone\('kalemDegisti', this\.otekiKalemDegisti\),/);
    expect(readerSource).toMatch(/kilit: \{ al: this\.kilitAl, birak: id => cizimKilidi\.birak\(this\.s\.ad, id\) \},\r?\n\s*kilitli: this\.otekiCiziyor,/);
    expect(readerSource).toMatch(/if \(on === this\.penOn \|\| \(on && this\.s\.kapali\?\.kalem\)\) return;/);
    expect(readerSource).toMatch(/const gizli = \[kapali\.kalem \? d\.penBtn : null, kapali\.arama \? d\.araBtn : null,/);
    expect(readerSource).toMatch(/import \{ cizimKilidi \} from '\.\/cizimKilidi';/);
  });
});

describe('V1 · aynı PDF iki tarafta: A\'da çizilen B\'de, B\'de çizilen A\'da hemen görünür; tek model', () => {
  it('a stroke drawn in A: B draws its pages of that file again at once (same call, no frame waited); and back', async () => {
    const { a, b, ciz, idler } = await ikiTaraf();
    ciz(a, 1, vurus('a1'));
    expect(b.mounted.get(0)!.layer).toHaveBeenCalledTimes(1);   // synchronously, inside A's add
    expect(a.mounted.get(0)!.layer).not.toHaveBeenCalled();      // A's own page: by its add, not by the event
    ciz(b, 1, vurus('b1', '#1d3a8a'));
    expect(a.mounted.get(0)!.layer).toHaveBeenCalledTimes(1);
    expect(idler(1)).toEqual(['a1', 'b1']);   // one model: both views draw the same list
    expect(a.toolbar.set).toHaveBeenCalled();
    expect(b.toolbar.set).toHaveBeenCalled();
  });

  it('a file\'s strokes changed elsewhere (another file): the side\'s pages of other files are not drawn again', async () => {
    const { a, b } = await ikiTaraf({ bSayfalar: [sayfa(1, 'Q')] });
    a.changed('P');
    expect(b.mounted.get(0)!.layer).not.toHaveBeenCalled();
  });

  it('an eraser drag on its way / given back (otekiyeBildir): the other book follows; with B\'s pen off (flag) nothing is told, as before', async () => {
    const { a, b, servis } = await ikiTaraf();
    const yay = vi.spyOn(servis, 'yay');
    a.otekiyeBildir('P');
    expect(yay).toHaveBeenCalledExactlyOnceWith('kalemDegisti', { id: 'P', taraf: 'a' });
    expect(b.mounted.get(0)!.layer).toHaveBeenCalledTimes(1);
    const k = await ikiTaraf({ bKapali: KAPALI });
    const yay2 = vi.spyOn(k.servis, 'yay');
    k.a.otekiyeBildir('P');
    expect(yay2).not.toHaveBeenCalled();
    k.b.open = false;
  });

  it('pen on in A with the same file open in B: the toast says notes show in both; another file, B closed or the flag off: the usual text', async () => {
    const { a, b } = await ikiTaraf();
    expect(a.ayniDosyaAcik()).toBe(true);
    expect(b.ayniDosyaAcik()).toBe(true);
    b.open = false;
    expect(a.ayniDosyaAcik()).toBe(false);
    expect((await ikiTaraf({ bSayfalar: [sayfa(1, 'Q')] })).a.ayniDosyaAcik()).toBe(false);
    expect((await ikiTaraf({ bKapali: KAPALI })).a.ayniDosyaAcik()).toBe(false);
    expect(readerSource).toMatch(/toast\(this\.ayniDosyaAcik\(\) \? `\$\{dilT\('okuyucu\.kalemAcik'\)\} \$\{dilT\('iki\.kalem\.ayniDosya'\)\}` : dilT\('okuyucu\.kalemAcik'\)\);/);
  });

  it('a new version after an upload moves in both sides (dosyaSurumu → moveVersion)', async () => {
    const { a, b, servis } = await ikiTaraf();
    servis.yay('dosyaSurumu', { id: 'P', eski: 'v1', yeni: 'v2' });
    expect(a.pages.every(p => p.modifiedTime === 'v2')).toBe(true);
    expect(b.pages.every(p => p.modifiedTime === 'v2')).toBe(true);
  });
});

describe('V11 · geri al iki tarafta: son çizgi, hangi tarafta çizildiyse (KARAR 1)', () => {
  it('Ctrl+Z in A after a stroke in B: B\'s stroke goes (one model, both views), the B pen\'s movement is dropped too; again: A\'s', async () => {
    const { a, b, ciz, idler, servis } = await ikiTaraf();
    ciz(a, 1, vurus('a1'));
    ciz(b, 1, vurus('b1', '#1d3a8a'));
    b.mounted.get(0)!.layer.mockClear();
    a.undoRedo(false);
    expect(idler(1)).toEqual(['a1']);
    expect(b.pen.cancel).toHaveBeenCalledTimes(1);
    expect(a.pen.cancel).toHaveBeenCalledTimes(1);
    expect(b.mounted.get(0)!.layer).toHaveBeenCalled();   // B's view drawn again
    expect(a.mounted.get(0)!.layer).toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();   // on A's screen (same page): nothing to say
    expect(servis.saver.changed).toHaveBeenLastCalledWith('P');   // to the device, then Drive (Drive gets it: V11)
    b.undoRedo(false);   // from B: the next newest, A's
    expect(idler(1)).toEqual([]);
    b.undoRedo(true);
    expect(idler(1)).toEqual(['a1']);
  });

  it('the stroke only the other book shows: the toast says it was undone / restored there', async () => {
    const { a, b, ciz, idler } = await ikiTaraf();
    b.gorunen = [1]; b.mounted = new Map([[1, { pdf: b.pages[1], layer: vi.fn() }]]);
    ciz(a, 1, vurus('a1'));
    ciz(b, 2, vurus('b1', '#1d3a8a'));
    a.undoRedo(false);
    expect(idler(2)).toEqual([]);
    expect(toast).toHaveBeenLastCalledWith('Son çizgi öteki kitapta geri alındı.');
    a.undoRedo(true);
    expect(idler(2)).toEqual(['b1']);
    expect(toast).toHaveBeenLastCalledWith('Çizgi öteki kitapta yeniden eklendi.');
  });

  it('a page shown in clean handwriting only in B: its stroke is undone from A (B\'s view counts); the flag off: as before (A\'s view only)', async () => {
    const k = await ikiTaraf({ aSayfalar: [sayfa(1)], bSayfalar: [sayfa(1), sayfa(2)] });
    k.b.temizSayfalar = [1]; k.b.gorunen = [1]; k.b.mounted = new Map([[1, { pdf: k.b.pages[1], layer: vi.fn() }]]);
    k.ciz(k.b, 2, vurus('t1', '#1d3a8a'));
    k.a.undoRedo(false);
    expect(k.idler(2)).toEqual([]);
    // flag off (today): A alone decides the view; the page isn't in A → 'orijinal' → the clean stroke is not A's to undo
    const kapali = await ikiTaraf({ bKapali: KAPALI, aSayfalar: [sayfa(1)], bSayfalar: [sayfa(1), sayfa(2)] });
    kapali.b.temizSayfalar = [1];
    kapali.servis.penModel.add('P@v1', 1, inView(vurus('t1'), 'temiz'));
    expect(kapali.a.kalemGorunumu()).toBe(kapali.a.yerGorunumu);   // exactly the old function
    kapali.a.undoRedo(false);
    expect(kapali.idler(2)).toEqual(['t1']);
    expect(kapali.b.pen.cancel).not.toHaveBeenCalled();
  });

  it('flag off: the toast is the old one (the page / the file), B\'s movement is not touched', async () => {
    const { a, b, servis } = await ikiTaraf({ bKapali: KAPALI });
    servis.penModel.add('P@v1', 2, vurus('x'));
    a.undoRedo(false);
    expect(toast).toHaveBeenLastCalledWith(dilT('okuyucu.geriAlindi', { sayfa: locative(3) }));
    expect(b.pen.cancel).not.toHaveBeenCalled();
  });

  it('Ctrl+Z in B with B\'s pen off and A\'s on (flag on): undoes; both pens off, or the flag off: nothing', async () => {
    const { a, b } = await ikiTaraf();
    const geri = vi.fn();
    Object.assign(b, { undoRedo: geri });
    const tus = (key: string, shiftKey = false) => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey, target: null, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    b.keydown(tus('z'));
    expect(geri).not.toHaveBeenCalled();   // no pen on anywhere
    a.penOn = true;
    expect(b.otekiKalemde()).toBe(true);
    b.keydown(tus('z'));
    b.keydown(tus('z', true));
    b.keydown(tus('y'));
    expect(geri.mock.calls).toEqual([[false], [true], [true]]);
    const k = await ikiTaraf({ bKapali: KAPALI });
    const geri2 = vi.fn();
    Object.assign(k.b, { undoRedo: geri2 }); k.a.penOn = true; k.b.penOn = true;
    k.b.keydown(tus('z'));
    expect(geri2).not.toHaveBeenCalled();
  });
});

describe('V12 · the lock in OkuyucuTaraf (kilitAl, otekiCiziyor)', () => {
  it('B is refused while A draws; a lock A keeps while drawing nothing (an end that never came) is taken over', async () => {
    const { a, b, kilit } = await ikiTaraf();
    let ciziyor = true;
    a.pen.isDrawing = () => ciziyor;
    expect(a.kilitAl(1)).toBe(true);
    expect(b.kilitAl(2)).toBe(false);
    expect(kilit.sahibi).toBe('a');
    ciziyor = false;
    expect(b.kilitAl(2)).toBe(true);
    expect(kilit.sahibi).toBe('b');
    kilit.birak('a', 1);   // A's late end: nothing
    expect(kilit.sahibi).toBe('b');
  });

  it('the refusal is told once in a while, not at every touch', async () => {
    const { b } = await ikiTaraf();
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    b.otekiCiziyor(); b.otekiCiziyor();
    expect(toast).toHaveBeenCalledExactlyOnceWith('Öteki kitapta çizim sürüyor; bitince burada yazılabilir.');
    now.mockReturnValue(14_000);
    b.otekiCiziyor();
    expect(toast).toHaveBeenCalledTimes(2);
  });
});

// ---- 4. the Drive side: one model, one queue ----

let tabanPdf: Uint8Array, ekPdf: Uint8Array;
beforeAll(async () => {
  const d = await PDFDocument.create();
  for (let i = 0; i < 2; i++) d.addPage([300, 400]);
  tabanPdf = await d.save();
  const e = await PDFDocument.create();
  e.addPage([300, 400]);
  ekPdf = await e.save();
});

// The model and the uploader as okuyucuServis has them (record = the model's file, done = rebase as fileUploaded)
async function kuyruk(d: SahteDrive, status: UploaderHooks['status'] = () => {}) {
  const model = new PenModel();
  const mt0 = d.modifiedTime('P');
  await model.ensure(`P@${mt0}`, async () => d.bayt('P'));
  const sira: string[] = [];
  const deps: UploadDeps = { drive: d.pdfDrive(), bytes: async id => d.bayt(id) };
  const hooks: UploaderHooks = {
    record: async id => {
      const key = model.keyOf(id);
      if (!key) return null;
      return { fileId: id, kaynakModifiedTime: versionOf(key), dosyaAdi: 'ders.pdf', ...model.diff(key), guncelleme: 'x' } satisfies PendingRecord;
    },
    done: (u: Uploaded) => {
      sira.push(`cizgiler:${[...u.pages.values()].flat().map(s => s.id).join(',')}`);
      const oldKey = `${u.fileId}@${u.kaynakModifiedTime}`;
      model.rebase(oldKey, `${u.fileId}@${u.modifiedTime}`, u.pages, remainingDiff(u.sent, model.diff(oldKey), u.removed));
    },
    status,
  };
  const uploader = new DriveUploader(deps, hooks);
  return { model, mt0, uploader, deps, sira };
}
const dosyadakiler = async (b: Uint8Array) => [...(await readDefterStrokes(b)).entries()].map(([p, l]) => `${p}:${l.map(s => s.id).join(',')}`);
const sayfaSayisi = async (b: Uint8Array) => (await PDFDocument.load(b)).getPageCount();

describe('V1 · iki tarafta çizim, 30 sn sonra yükleme: tek yükleme, bütün çizgiler dosyada', () => {
  beforeEach(() => yedekBelleginiSifirla());

  it('A and B draw on the same file (each change asks for an upload 30 s later): one upload with both sides\' strokes', async () => {
    vi.useFakeTimers();
    try {
      const d = new SahteDrive().ekleBayt('P', tabanPdf);
      const { model, mt0, uploader } = await kuyruk(d);
      model.add(`P@${mt0}`, 0, vurus('a1'));
      uploader.soon('P');   // A's changed()
      await vi.advanceTimersByTimeAsync(10_000);
      model.add(`P@${mt0}`, 1, vurus('b1', '#1d3a8a'));
      uploader.soon('P');   // B's changed(): the same file, the same timer
      await vi.advanceTimersByTimeAsync(29_999);
      expect(d.cagrilar('upload')).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      await uploader.idle();
      expect(d.cagrilar('upload')).toHaveLength(1);
      expect(await dosyadakiler(d.bayt('P'))).toEqual(['0:a1', '1:b1']);
      expect(model.dirtyFileIds()).toEqual([]);
    } finally { vi.useRealTimers(); }
  });
});

describe('V2 · A çizerken B aynı dosyaya sayfa ekler: önce çizgiler, sonra sayfalar; çizgi kaybı 0', () => {
  beforeEach(() => yedekBelleginiSifirla());

  it('the strokes waiting go first, the page adding after them (the same queue); a stroke drawn during the upload stays and goes next', async () => {
    const d = new SahteDrive().ekleBayt('P', tabanPdf);
    const { model, mt0, uploader, deps, sira } = await kuyruk(d);
    model.add(`P@${mt0}`, 0, vurus('a1'));   // A drew; its upload is not due yet (30 s)
    const kapi = d.kapi({ islem: 'upload', dosya: 'P' });   // the strokes' upload waits here
    const ekleme = uploader.sirada('P', async () => { sira.push('sayfalar'); return ekleVeYukle(deps, 'P', { pdf: ekPdf }, 'is-1'); });   // B adds a page
    await vi.waitFor(() => expect(d.cagrilar('upload')).toHaveLength(1));
    expect(sira).toEqual([]);   // the page adding has not started: the strokes are on their way
    model.add(model.keyOf('P')!, 1, vurus('a2'));   // A draws on during the upload
    kapi.ac();
    const s = await ekleme;
    await uploader.idle();
    expect(sira).toEqual(['cizgiler:a1', 'sayfalar']);   // first the strokes, then the pages
    expect(s.zatenVardi).toBe(false);
    expect(await sayfaSayisi(d.bayt('P'))).toBe(3);
    expect(await dosyadakiler(d.bayt('P'))).toEqual(['0:a1']);   // the page adding kept the strokes in the file
    expect(model.dirtyFileIds()).toEqual(['P']);   // a2 still waits (drawn during the upload)
    await uploader.request(['P']);
    expect(await dosyadakiler(d.bayt('P'))).toEqual(['0:a1', '1:a2']);
    expect(await sayfaSayisi(d.bayt('P'))).toBe(3);
    expect(model.dirtyFileIds()).toEqual([]);
    expect(d.cagrilar('upload').map(c => c.sonuc)).toEqual(['tamam', 'tamam', 'tamam']);
  });
});

describe('V5 / R2 · B kapanırken yükleme sürüyor: yükleme biter, durum A\'da; iki araç çubuğu aynı durum', () => {
  beforeEach(() => yedekBelleginiSifirla());

  it('B closes in the middle of the upload: A\'s dirty file stays in the model, the upload ends, both bars showed the same status', async () => {
    const { a, b, servis } = await ikiTaraf();
    const d = new SahteDrive().ekleBayt('P', tabanPdf);
    const mt0 = d.modifiedTime('P');
    // the service's real routing (tarafKaydet): the record from the model, done / status to the side showing the file
    const kancalar = (t: YanTaraf, done: (u: Uploaded) => void): OkuyucuServisKancalari => ({
      dosyaVar: id => t.pages.some(p => p.dosyaId === id) && t.open, araclariYenile: t.renderTools,
      pendingSnapshot: () => null, kayitYazildi: () => {},
      yukleme: { record: async id => { const key = servis.penModel.keyOf(id); return key ? { fileId: id, kaynakModifiedTime: versionOf(key), dosyaAdi: 'P.pdf', ...servis.penModel.diff(key), guncelleme: 'x' } : null; }, done, status: s => t.uploadStatus(s) },
      foto: () => ({ depo: { kaydet: async () => {}, durumGuncelle: async () => null, sil: async () => {} }, ortam: () => { throw new Error('test'); }, ui: { durum() {}, basari() {}, hata() {} } }) as never,
      yer: () => null, ocrYenilendi: () => {},
      temiz: { sahte: () => null, boyut: async () => ({ width: 1, height: 1 }), tercih: () => ({ acik: false, stil: 'tukenmez' }), degisti: () => {} } as never,
    });
    const tamam: string[] = [];
    const done = (ad: string) => (u: Uploaded) => {
      tamam.push(ad);
      const oldKey = `P@${u.kaynakModifiedTime}`;
      servis.penModel.rebase(oldKey, `P@${u.modifiedTime}`, u.pages, remainingDiff(u.sent, servis.penModel.diff(oldKey), u.removed));
    };
    const s2 = new OkuyucuServis();   // a fresh service: tarafKaydet builds its uploader once
    Object.assign(s2, { penModel: servis.penModel });
    s2.tarafKaydet('a', kancalar(a, done('a')));
    s2.tarafKaydet('b', kancalar(b, done('b')));
    for (const t of [a, b]) Object.assign(t, { servis: s2 });
    const hooks = (s2.uploader as unknown as { hooks: UploaderHooks }).hooks;
    s2.uploader = new DriveUploader({ drive: d.pdfDrive(), bytes: async id => d.bayt(id) }, hooks);
    s2.saver = { flush: vi.fn(async () => {}), changed: vi.fn() } as unknown as OkuyucuServis['saver'];
    // the file of version mt0 in the model, a stroke from each side
    servis.penModel.clear();
    for (const t of [a, b]) for (const p of t.pages) p.modifiedTime = mt0;
    await servis.penModel.ensure(`P@${mt0}`, async () => d.bayt('P'));
    servis.penModel.add(`P@${mt0}`, 0, vurus('a1'));
    servis.penModel.add(`P@${mt0}`, 1, vurus('b1', '#1d3a8a'));
    const kapi = d.kapi({ islem: 'upload', dosya: 'P' });
    const gidiyor = s2.uploader.request(['P']);
    await vi.waitFor(() => expect(d.cagrilar('upload')).toHaveLength(1));
    const durum = (t: YanTaraf) => (t.toolbar.set.mock.lastCall?.[0] as { kayit: { durum: UploadStatus } }).kayit.durum;
    expect(durum(a)).toEqual({ tur: 'kaydediliyor' });
    expect(durum(b)).toEqual({ tur: 'kaydediliyor' });   // the same status in both bars (#6)
    // B closes now (closeOkuyucu → yonetici.kapandi → sonTarafKapandi(false): A is still open)
    b.open = false;
    s2.sonTarafKapandi(false);
    expect(servis.penModel.dirtyFileIds()).toEqual(['P']);   // not cleared
    kapi.ac();
    await gidiyor;
    await s2.uploader.idle();
    expect(tamam).toEqual(['a']);   // the upload's end went to A (the side showing the file)
    expect(await dosyadakiler(d.bayt('P'))).toEqual(['0:a1', '1:b1']);
    expect(servis.penModel.dirtyFileIds()).toEqual([]);
    expect(servis.penModel.strokes(servis.penModel.keyOf('P')!, 1).map(x => x.id)).toEqual(['b1']);   // B's stroke still in the model, A shows it
    expect(durum(a)).toEqual({ tur: 'kaydedildi' });
    expect(durum(b)).toEqual({ tur: 'kaydedildi' });
    expect(s2.saveState).toEqual({ tur: 'kaydedildi' });
    expect(toast).not.toHaveBeenCalled();   // A is open: no "saved" toast (as with one reader)
  });
});
