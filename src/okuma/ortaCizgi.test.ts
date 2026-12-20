import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORAN_ANAHTARI, PANEL_MIN_PX, oranSikistir, ikiKitapOrani, ikiKitapSifirla, type IkiKitapDuzeni } from './ikiKitap';
import { ortaCizgiKur, type OrtaCizgiKabugu } from './ortaCizgi';
import { OkuyucuYonetici, type YonetilenTaraf } from './okuyucuYonetici';
// @ts-expect-error Node built-in used by this test; the project has no @types/node dependency (as okuyucuDom.test.ts).
import { readFileSync } from 'node:fs';

// vitest gives CSS imports no text (?raw too): the file itself
const styles: string = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

// D2-1 P2: the line between the two books, on node stand-ins (no browser, no new dependency).

afterEach(() => { ikiKitapSifirla(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

type Dinleyici = (e: never) => void;
interface SahteOlay {
  type: string; target: unknown; key?: string; pointerId?: number; pointerType?: string; button?: number; clientX?: number; clientY?: number;
  altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean;
  defaultPrevented: boolean; durdu: boolean; preventDefault(): void; stopImmediatePropagation(): void;
}
const olay = (type: string, target: unknown, ek: Partial<SahteOlay> = {}): SahteOlay => ({
  type, target, defaultPrevented: false, durdu: false,
  preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.durdu = true; }, ...ek,
});

class Oge {
  className = ''; hidden = false; tabIndex = -1; title = '';
  readonly attrs = new Map<string, string>();
  readonly cocuklar: Oge[] = [];
  ebeveyn: Oge | null = null;
  readonly siniflar = new Set<string>();
  readonly classList = {
    add: (...n: string[]) => { for (const x of n) this.siniflar.add(x); },
    remove: (...n: string[]) => { for (const x of n) this.siniflar.delete(x); },
    contains: (n: string) => this.siniflar.has(n),
    toggle: (n: string, on?: boolean) => { const v = on ?? !this.siniflar.has(n); if (v) this.siniflar.add(n); else this.siniflar.delete(n); return v; },
  };
  readonly ozellik = new Map<string, string>();
  readonly style = {
    setProperty: (k: string, v: string) => { this.ozellik.set(k, v); },
    removeProperty: (k: string) => { this.ozellik.delete(k); },
    getPropertyValue: (k: string) => this.ozellik.get(k) ?? '',
  };
  readonly dinleyiciler = new Map<string, Set<Dinleyici>>();
  readonly yakalanan = new Set<number>();
  kutu = { left: 0, top: 0, width: 0, height: 0 };
  constructor(readonly belge: SahteBelge, readonly tag = 'div', public id = '') {}
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  append(...c: Oge[]) { for (const x of c) { x.ebeveyn = this; this.cocuklar.push(x); } }
  remove() { const p = this.ebeveyn; if (p) p.cocuklar.splice(p.cocuklar.indexOf(this), 1); this.ebeveyn = null; }
  addEventListener(t: string, f: Dinleyici) { (this.dinleyiciler.get(t) ?? this.dinleyiciler.set(t, new Set()).get(t)!).add(f); }
  removeEventListener(t: string, f: Dinleyici) { this.dinleyiciler.get(t)?.delete(f); }
  dinleyiciSayisi() { return [...this.dinleyiciler.values()].reduce((n, s) => n + s.size, 0); }
  // an event on a child bubbles to this element (only one level is needed: the strip / grip → the line)
  yay(type: string, ek: Partial<SahteOlay> = {}, hedef: unknown = this): SahteOlay {
    const e = olay(type, hedef, ek);
    for (const f of [...(this.dinleyiciler.get(type) ?? [])]) f(e as never);
    return e;
  }
  getBoundingClientRect() { const k = this.kutu; return { ...k, x: k.left, y: k.top, right: k.left + k.width, bottom: k.top + k.height }; }
  setPointerCapture(id: number) { this.yakalanan.add(id); }
  releasePointerCapture(id: number) { this.yakalanan.delete(id); }
  hasPointerCapture(id: number) { return this.yakalanan.has(id); }
  focus() { this.belge.activeElement = this; }
  blur() { if (this.belge.activeElement === this) this.belge.activeElement = null; }
}

class SahteBelge {
  activeElement: Oge | null = null;
  readonly app = new Oge(this, 'div', 'app');
  readonly reader = new Oge(this, 'div', 'reader');
  readonly readerB = new Oge(this, 'div', 'readerB');
  constructor() { this.app.append(this.reader, this.readerB); }
  createElement(tag: string) { return new Oge(this, tag); }
  getElementById(id: string) { return ({ app: this.app, reader: this.reader, readerB: this.readerB } as Record<string, Oge>)[id] ?? null; }
}

// window: listeners in the order they were added, the same (type, function, capture) only once, as in a browser
class SahtePencere {
  readonly liste: { type: string; f: Dinleyici; capture: boolean }[] = [];
  addEventListener(type: string, f: Dinleyici, capture?: boolean) {
    if (!this.liste.some(l => l.type === type && l.f === f && l.capture === !!capture)) this.liste.push({ type, f, capture: !!capture });
  }
  removeEventListener(type: string, f: Dinleyici, capture?: boolean) {
    const i = this.liste.findIndex(l => l.type === type && l.f === f && l.capture === !!capture);
    if (i >= 0) this.liste.splice(i, 1);
  }
  tus(key: string, target: unknown, ek: Partial<SahteOlay> = {}): SahteOlay {
    const e = olay('keydown', target, { key, ...ek });
    for (const l of [...this.liste]) { if (l.type !== 'keydown') continue; l.f(e as never); if (e.durdu) break; }
    return e;
  }
}

class SahteKabuk implements OrtaCizgiKabugu {
  acik = false; gecis = false; yerlesim: IkiKitapDuzeni | null = null; takasli = false;
  constructor(readonly kok: HTMLElement) {}
  duzen = (): IkiKitapDuzeni | null => this.yerlesim;
}

// MutationObserver stand-in: the test calls tetikle() after a class change (as the browser would, later)
class SahteGozlemci {
  static son: SahteGozlemci | null = null;
  hedef: unknown = null; secenek: unknown = null; bagli = false;
  constructor(readonly f: () => void) { SahteGozlemci.son = this; }
  observe(hedef: unknown, secenek: unknown) { this.hedef = hedef; this.secenek = secenek; this.bagli = true; }
  disconnect() { this.bagli = false; }
  tetikle() { if (this.bagli) this.f(); }
}

function kur({ w = 1180, h = 820, kayitli, depoBozuk = false }: { w?: number; h?: number; kayitli?: string; depoBozuk?: boolean } = {}) {
  const belge = new SahteBelge();
  const pencere = new SahtePencere();
  vi.stubGlobal('window', pencere);   // OkuyucuYonetici.bagla adds its listeners here
  const kayit = new Map<string, string>(kayitli === undefined ? [] : [[ORAN_ANAHTARI, kayitli]]);
  const depo = depoBozuk ? () => { throw new Error('private window'); } : () => ({ getItem: (k: string) => kayit.get(k) ?? null, setItem: (k: string, v: string) => { kayit.set(k, v); } });
  const a: YonetilenTaraf & { open: boolean } = { open: true, isOkuyucuOpen() { return this.open; }, keydown: vi.fn(), resize: vi.fn() };
  const yonetici = new OkuyucuYonetici({ a }, { sonTarafKapandi: vi.fn() });
  yonetici.bagla();   // A's initOkuyucu: the manager's window keydown comes first, as on the page
  const kabuk = new SahteKabuk(belge.readerB as unknown as HTMLElement);
  let saat = 1000;
  const birak = ortaCizgiKur(kabuk, yonetici, { belge: belge as unknown as Document, pencere: pencere as never, depo: depo as never, simdi: () => saat, gozlemci: SahteGozlemci as never });
  const cizgi = belge.app.cocuklar.find(c => c.className === 'ik-cizgi')!;
  const [serit, tutamak] = cizgi.cocuklar;
  let resize = 0;
  yonetici.boyutDinle(() => { resize++; });
  // the two halves' boxes for the ratio (what styles.css gives them once the drag is released)
  const kutular = () => {
    const o = ikiKitapOrani(), tk = kabuk.takasli;
    const yan = kabuk.yerlesim !== 'ust', g = yan ? w : h, aBoy = Math.round(o * g), bBoy = g - aBoy;
    const aBas = tk ? bBoy : 0, bBas = tk ? 0 : aBoy;
    belge.reader.kutu = yan ? { left: aBas, top: 0, width: aBoy, height: h } : { left: 0, top: aBas, width: w, height: aBoy };
    belge.readerB.kutu = yan ? { left: bBas, top: 0, width: bBoy, height: h } : { left: 0, top: bBas, width: w, height: bBoy };
  };
  const bAc = (d: IkiKitapDuzeni = w >= h ? 'yan' : 'ust') => { kabuk.acik = true; kabuk.yerlesim = d; kutular(); yonetici.yerlesimDegisti(); resize = 0; vi.mocked(a.resize).mockClear(); };
  const bKapat = () => { kabuk.acik = false; kabuk.yerlesim = null; kabuk.takasli = false; yonetici.yerlesimDegisti(); };
  const pd = (p: number, ek: Partial<SahteOlay> = {}, hedef: Oge = tutamak) => cizgi.yay('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, ...xy(p), ...ek }, hedef);
  const pm = (p: number, ek: Partial<SahteOlay> = {}) => cizgi.yay('pointermove', { pointerId: 1, ...xy(p), ...ek });
  const pu = (p: number, ek: Partial<SahteOlay> = {}) => { const e = cizgi.yay('pointerup', { pointerId: 1, ...xy(p), ...ek }); kutular(); return e; };
  const xy = (p: number) => (kabuk.yerlesim === 'ust' ? { clientX: w / 2, clientY: p } : { clientX: p, clientY: h / 2 });
  const surukle = (bas: number, son: number) => { pd(bas); for (let i = 1; i <= 5; i++) pm(bas + ((son - bas) * i) / 5); return pu(son); };
  return {
    belge, pencere, a, yonetici, kabuk, cizgi, serit, tutamak, kayit, birak, bAc, bKapat, pd, pm, pu, surukle, kutular,
    resize: () => resize, ileri: (ms: number) => { saat += ms; },
    css: (k: string) => belge.app.ozellik.get(k),
  };
}

describe('the line: element, values, shown with B', () => {
  it('one separator on #app, hidden while B is closed; the ratio from the device is on #app already (B and the panel open with it)', () => {
    const k = kur({ kayitli: '0.35' });
    expect(k.belge.app.cocuklar.filter(c => c.className === 'ik-cizgi')).toHaveLength(1);
    expect(k.cizgi.hidden).toBe(true);
    expect(k.css('--ik-oran')).toBe('0.35');
    expect(ikiKitapOrani()).toBe(0.35);
    expect(k.cizgi.tabIndex).toBe(0);
    expect(Object.fromEntries(k.cizgi.attrs)).toMatchObject({
      role: 'separator', 'aria-label': 'Kitaplar arası bölme', 'aria-valuemin': '30', 'aria-valuemax': '70', 'aria-valuenow': '35',
    });
    expect([k.serit.className, k.tutamak.className]).toEqual(['ik-cizgi-serit', 'ik-cizgi-tutamak']);
    expect([k.serit.getAttribute('aria-hidden'), k.tutamak.getAttribute('aria-hidden')]).toEqual(['true', 'true']);
  });

  it('B opens left / right: shown, vertical, the side-by-side hint and value text; closed: hidden again (focus leaves it)', () => {
    const k = kur({ kayitli: '0.4' });
    k.bAc('yan');
    expect(k.cizgi.hidden).toBe(false);
    expect(k.cizgi.getAttribute('aria-orientation')).toBe('vertical');
    expect(k.cizgi.title).toBe('Sürüklenerek boy ayarlanır. Çift dokunulunca iki taraf eşitlenir. ← → tuşlarıyla %5 değişir.');
    expect(k.cizgi.getAttribute('aria-description')).toBe(k.cizgi.title);
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Sol %40, sağ %60');
    k.cizgi.focus();
    k.bKapat();
    expect(k.cizgi.hidden).toBe(true);
    expect(k.belge.activeElement).toBeNull();
    expect(k.css('--ik-oran')).toBe('0.4');   // the panel still follows it
  });

  it('top / bottom: horizontal, ↑ ↓ hint, top / bottom value text; ⇄ changes the value text, not the ratio', () => {
    const k = kur({ w: 820, h: 1180, kayitli: '0.3' });
    k.bAc('ust');
    expect(k.cizgi.getAttribute('aria-orientation')).toBe('horizontal');
    expect(k.cizgi.title).toContain('↑ ↓');
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Üst %30, alt %70');
    k.kabuk.takasli = true; k.yonetici.resize();
    expect(k.cizgi.getAttribute('aria-valuenow')).toBe('70');
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Üst %70, alt %30');
    expect(ikiKitapOrani()).toBe(0.3);
  });

  it('nothing stored, a broken value or no storage at all: 50 %', () => {
    expect(kur().css('--ik-oran')).toBe('0.5');
    ikiKitapSifirla();
    expect(kur({ kayitli: 'x' }).css('--ik-oran')).toBe('0.5');
    ikiKitapSifirla();
    const k = kur({ depoBozuk: true });
    expect(k.css('--ik-oran')).toBe('0.5');
    k.bAc(); expect(() => k.surukle(590, 354)).not.toThrow();
    expect(ikiKitapOrani()).toBe(0.3323);
  });
});

describe('the line: drag', () => {
  it.each([[0.3, 354], [0.7, 826], [0.5, 590]])('to %f (x %i of 1180): while it lasts only CSS, no resize; on release one resize, kept on the device', (requested, x) => {
    const oran = oranSikistir(requested, 1180);
    const k = kur({ kayitli: oran === 0.5 ? '0.35' : '0.5' });
    k.bAc();
    const bas = k.pd(oran === 0.5 ? 413 : 590);
    expect(bas.defaultPrevented).toBe(true);
    expect(k.cizgi.hasPointerCapture(1)).toBe(true);
    expect(k.belge.app.siniflar.has('ik-suruk')).toBe(true);
    expect(k.css('--ik-oran0')).toBe(oran === 0.5 ? '0.35' : '0.5');
    expect(k.css('--ik-g')).toBe('1180px');
    for (const p of [500, 450, 400, x + 3, x]) k.pm(p);
    expect(k.css('--ik-oran')).toBe(String(oran));
    expect(k.cizgi.getAttribute('aria-valuenow')).toBe(String(Math.round(oran * 100)));
    expect(k.resize()).toBe(0);                 // no relayout while dragging
    expect(k.a.resize).not.toHaveBeenCalled();
    expect(k.kayit.get(ORAN_ANAHTARI)).toBe(oran === 0.5 ? '0.35' : '0.5');   // not yet
    k.pu(x);
    expect(k.resize()).toBe(1);                 // one, on release
    expect(k.a.resize).toHaveBeenCalledTimes(1);
    expect(k.belge.app.siniflar.has('ik-suruk')).toBe(false);
    expect([k.css('--ik-oran0'), k.css('--ik-g')]).toEqual([undefined, undefined]);
    expect(k.cizgi.hasPointerCapture(1)).toBe(false);
    expect(k.kayit.get(ORAN_ANAHTARI)).toBe(String(oran));
    // the halves for that ratio: ±1 px
    expect(Math.abs(k.belge.reader.kutu.width - oran * 1180)).toBeLessThanOrEqual(1);
    expect(Math.abs(k.belge.readerB.kutu.width - (1 - oran) * 1180)).toBeLessThanOrEqual(1);
  });

  it('past the limits it stops at 30 % / 70 % (the strip takes presses too)', () => {
    const k = kur();
    k.bAc();
    k.pd(590, {}, k.serit); k.pm(10); expect(k.css('--ik-oran')).toBe('0.3323'); k.pm(-200); expect(k.css('--ik-oran')).toBe('0.3323');
    k.pm(1170); expect(k.css('--ik-oran')).toBe('0.6677'); k.pm(5000); expect(k.css('--ik-oran')).toBe('0.6677');
    k.pu(5000);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.6677, 1]);
  });

  it('top / bottom: the pointer\'s y in the halves\' height; after ⇄ the first side is B (A = 1 - share)', () => {
    const k = kur({ w: 820, h: 1180 });
    k.bAc('ust');
    k.surukle(590, 354);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.3, 1]);
    k.kabuk.takasli = true; k.kutular();
    // A (30 %) is at the bottom now; the line at 826. Drag it up to 354: the top (B) gets 30 %, A 70 %
    k.surukle(826, 354);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.7, 2]);
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Üst %30, alt %70');
  });

  it('back to where it started: no resize, nothing stored; a press under 4 px is no drag', () => {
    const k = kur();
    k.bAc();
    k.pd(590); k.pm(700); k.pm(590); k.pu(590);
    expect([k.resize(), k.kayit.has(ORAN_ANAHTARI)]).toEqual([0, false]);
    k.pd(590); k.pm(593); k.pu(593);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.5, 0]);
  });

  it('cancelled (pointercancel / lost capture): back to the start, no resize, nothing stored', () => {
    for (const tur of ['pointercancel', 'lostpointercapture']) {
      ikiKitapSifirla();
      const k = kur();
      k.bAc();
      k.pd(590); k.pm(400);
      expect(k.css('--ik-oran')).not.toBe('0.5');
      k.cizgi.yay(tur, { pointerId: 1, clientX: 400, clientY: 410 });
      expect([k.css('--ik-oran'), k.resize(), k.kayit.has(ORAN_ANAHTARI), k.belge.app.siniflar.has('ik-suruk')]).toEqual(['0.5', 0, false, false]);
    }
  });

  it('only the primary mouse button, one pointer at a time, not during B\'s opening, not while B is closed', () => {
    const k = kur();
    k.pd(590); expect(k.belge.app.siniflar.has('ik-suruk')).toBe(false);   // B closed
    k.bAc();
    k.pd(590, { button: 2 }); expect(k.belge.app.siniflar.has('ik-suruk')).toBe(false);
    k.kabuk.gecis = true; k.pd(590); expect(k.belge.app.siniflar.has('ik-suruk')).toBe(false); k.kabuk.gecis = false;
    k.pd(590, { pointerType: 'touch' });
    k.pd(590, { pointerId: 2, pointerType: 'touch' });                     // a second finger is ignored
    k.cizgi.yay('pointermove', { pointerId: 2, clientX: 354, clientY: 400 });
    expect(k.css('--ik-oran')).toBe('0.5');
    k.pm(354); k.pu(354);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.3323, 1]);
  });

  it('a press gives the line no focus (mousedown default prevented): the arrows stay the reader\'s after a drag', () => {
    const k = kur();
    k.bAc();
    expect(k.cizgi.yay('mousedown', {}, k.tutamak).defaultPrevented).toBe(true);
  });

  it('a resize mid-drag (rotation) or B closing ends the drag where it is, without a second resize', () => {
    const k = kur();
    k.bAc();
    k.pd(590); k.pm(413);
    k.yonetici.resize();   // the window changed
    expect([k.resize(), k.belge.app.siniflar.has('ik-suruk'), k.kayit.get(ORAN_ANAHTARI)]).toEqual([1, false, '0.35']);
    k.pu(300);             // that pointer's release does nothing any more
    expect([k.resize(), ikiKitapOrani()]).toEqual([1, 0.35]);
    k.pd(413); k.pm(826);
    k.bKapat();
    expect([k.resize(), k.belge.app.siniflar.has('ik-suruk'), k.cizgi.hidden, k.kayit.get(ORAN_ANAHTARI)]).toEqual([2, false, true, '0.6677']);
  });
});

describe('the line: double tap, keys', () => {
  it('double tap / double click → 50 % with one resize; two slow or far taps do nothing; at 50 % no resize', () => {
    const k = kur({ kayitli: '0.7' });
    k.bAc();
    k.pd(826, { pointerType: 'touch' }); k.pu(826); k.ileri(500);
    k.pd(826, { pointerType: 'touch' }); k.pu(826);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.6677, 0]);                 // 500 ms apart
    k.ileri(500); k.pd(826); k.pu(826); k.ileri(100); k.pd(870); k.pu(870);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.6677, 0]);                 // 44 px apart
    k.ileri(500); k.pd(826); k.pu(826); k.ileri(200); k.pd(830); k.pu(830);
    expect([ikiKitapOrani(), k.resize(), k.kayit.get(ORAN_ANAHTARI)]).toEqual([0.5, 1, '0.5']);
    k.ileri(500); k.pd(590); k.pu(590); k.ileri(100); k.pd(590); k.pu(590);
    expect(k.resize()).toBe(1);                                              // already equal
  });

  it('a drag between two taps is no double tap', () => {
    const k = kur({ kayitli: '0.6' });
    k.bAc();
    k.pd(708); k.pu(708); k.ileri(100);
    k.surukle(708, 649); k.ileri(100);
    k.pd(649); k.pu(649);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.55, 1]);
  });

  it('← → by 5 % within 30 % – 70 %, one resize a step, none at a limit; the reader\'s page turn doesn\'t run', () => {
    const k = kur();
    k.bAc(); k.cizgi.focus();
    const yol: number[] = [];
    for (let i = 0; i < 6; i++) { const e = k.pencere.tus('ArrowLeft', k.cizgi); expect([e.defaultPrevented, e.durdu]).toEqual([true, true]); yol.push(ikiKitapOrani()); }
    expect(yol).toEqual([0.45, 0.4, 0.35, 0.3323, 0.3323, 0.3323]);
    expect(k.resize()).toBe(4);
    for (let i = 0; i < 10; i++) k.pencere.tus('ArrowRight', k.cizgi);
    expect([ikiKitapOrani(), k.resize(), k.kayit.get(ORAN_ANAHTARI)]).toEqual([0.6677, 11, '0.6677']);
    expect(k.a.keydown).not.toHaveBeenCalled();   // OkuyucuYonetici's listener (the page turn) never got these
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Sol %67, sağ %33');
  });

  it('keys elsewhere, other keys, modifiers or the other axis: the reader gets them, the ratio stays', () => {
    const k = kur();
    k.bAc();
    k.pencere.tus('ArrowLeft', k.belge.reader);                       // focus in a book
    k.pencere.tus('ArrowUp', k.cizgi);                                // left / right: ↑ is not ours
    k.pencere.tus('ArrowLeft', k.cizgi, { shiftKey: true });
    k.pencere.tus('Escape', k.cizgi);
    expect([ikiKitapOrani(), k.resize()]).toEqual([0.5, 0]);
    expect(k.a.keydown).toHaveBeenCalledTimes(4);
    k.bKapat(); k.pencere.tus('ArrowLeft', k.cizgi);                  // hidden
    expect(ikiKitapOrani()).toBe(0.5);
  });

  it('top / bottom: ↑ ↓; after ⇄ the arrow moves the line, so A (now second) shrinks on ↓', () => {
    const k = kur({ w: 820, h: 1180 });
    k.bAc('ust');
    k.pencere.tus('ArrowLeft', k.cizgi);
    expect(ikiKitapOrani()).toBe(0.5);
    k.pencere.tus('ArrowUp', k.cizgi); expect(ikiKitapOrani()).toBe(0.45);
    k.kabuk.takasli = true;
    k.pencere.tus('ArrowDown', k.cizgi); expect(ikiKitapOrani()).toBe(0.4);   // top (B) 60 %, A 40 %
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Üst %60, alt %40');
  });

  // D2-2 (9d): no listener is moved any more. The manager's stays first (as added by A's initOkuyucu) and leaves the
  // line's axis keys to ours (okuyucuYonetici.ts, the target .ik-cizgi); the undo takes only ours off.
  it('9d: the manager\'s keydown stays first, ours comes after it once; the manager leaves the line\'s keys; the undo leaves it there', () => {
    const k = kur();
    const keydowns = () => k.pencere.liste.filter(l => l.type === 'keydown');
    expect(keydowns().map(l => l.f === k.yonetici.keydown)).toEqual([true, false]);
    expect(keydowns().every(l => l.capture)).toBe(true);
    k.bAc(); k.cizgi.focus();
    const e = k.pencere.tus('ArrowLeft', k.cizgi);
    expect([ikiKitapOrani(), e.defaultPrevented, e.durdu]).toEqual([0.45, true, true]);
    expect(k.a.keydown).not.toHaveBeenCalled();
    k.birak();
    expect(keydowns().map(l => l.f)).toEqual([k.yonetici.keydown]);
  });
});

describe('the line: ⇄', () => {
  it('⇄ (a class on #app, no resize): the value text follows through the class observer; the ratio and boxes stay', () => {
    const k = kur({ kayitli: '0.3' });
    const g = SahteGozlemci.son!;
    expect([g.hedef, g.secenek]).toEqual([k.belge.app, { attributes: true, attributeFilter: ['class'] }]);
    k.bAc();
    k.kabuk.takasli = true; g.tetikle();
    expect([k.cizgi.getAttribute('aria-valuenow'), k.cizgi.getAttribute('aria-valuetext'), ikiKitapOrani(), k.resize()]).toEqual(['67', 'Sol %67, sağ %33', 0.3323, 0]);
    k.kabuk.takasli = false; g.tetikle();
    expect(k.cizgi.getAttribute('aria-valuetext')).toBe('Sol %33, sağ %67');
    k.birak();
    expect(g.bagli).toBe(false);
  });
});

describe('the line: undo, dev hook, CSS', () => {
  it('the undo removes the element, its listeners, the subscription, --ik-oran and the dev hook', () => {
    const k = kur({ kayitli: '0.4' });
    const abone = k.yonetici.boyutAboneSayisi;
    k.bAc();
    expect((globalThis as Record<string, unknown>).__ortaCizgi).toBeDefined();
    const durum = ((globalThis as Record<string, unknown>).__ortaCizgi as { durum(): Record<string, unknown> }).durum();
    expect(durum).toMatchObject({ oran: 0.4, gorunur: true, yerlesim: 'yan', takas: false, surukleniyor: false });
    k.pd(472); k.pm(400);
    k.birak();
    expect(k.belge.app.cocuklar.some(c => c.className === 'ik-cizgi')).toBe(false);
    expect(k.cizgi.dinleyiciSayisi()).toBe(0);
    expect(k.yonetici.boyutAboneSayisi).toBe(abone - 1);
    expect([k.css('--ik-oran'), k.css('--ik-oran0'), k.belge.app.siniflar.has('ik-suruk')]).toEqual([undefined, undefined, false]);
    expect((globalThis as Record<string, unknown>).__ortaCizgi).toBeUndefined();
  });

  // the CSS the line depends on (styles.css; a browser runs it: scripts/orta-cizgi-kontrol.mjs)
  it('styles.css: halves, panel and line only under the two-book classes; 50 % without --ik-oran; no fixed 50 % left', () => {
    const bas = styles.indexOf('/* B open: the halves'), blok = styles.slice(bas, styles.indexOf('\n.o-tools {', bas));
    expect(bas).toBeGreaterThan(0);
    expect(blok).toContain('#app:is(.ik-yan, .ik-ust) { --ik-kutu: var(--ik-oran, .5) }');
    expect(blok).toContain('#app.ik-suruk { --ik-kutu: var(--ik-oran0, .5) }');
    expect(blok).not.toMatch(/#reader[^\n{]*\{[^}]*(left|right|top|bottom): 50%/);   // the halves: no fixed 50 % left
    expect(styles).toContain('#ikPanel.ik-yan { left: calc(var(--ik-oran, .5) * 100%);');
    expect(styles).toContain('#ikPanel.ik-ust { top: calc(var(--ik-oran, .5) * 100%);');
    expect(styles).not.toMatch(/#ikPanel\.ik-(yan|ust) \{[^}]*50%/);
    // every new rule starts under #app with a two-book class, or is the line's own class (only made when locked)
    const yeni = styles.split(/\r?\n/).filter(l => /--ik-|ik-suruk|ik-cizgi/.test(l) && /\{/.test(l) && !/^\s*(\/\*|@keyframes)/.test(l));
    expect(yeni.length).toBeGreaterThan(20);
    for (const l of yeni) expect(l, l).toMatch(/^(#app(:is\(\.ik-yan, \.ik-ust\)|\.ik-(yan|ust|suruk|acilis))|\.ik-cizgi|#ikPanel\.ik-(yan|ust)|@media \(prefers-reduced-motion: reduce\) \{ \.ik-cizgi)/);
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.ik-cizgi[^\n]*transition: none !important; animation: none !important/);
  });
});

// The grip: one pill (Deniz chose B of the three trials, 19 Dec); the ?tutamak trial parameter is gone.
describe('the line: the pill grip', () => {
  it('the grip holds one box for the pill\'s arrows (aria-hidden); no look parameter: ?tutamak=a / b / c / x change nothing', () => {
    for (const search of [undefined, '?tutamak=a', '?tutamak=b', '?tutamak=c', '?tutamak=x']) {
      if (search !== undefined) vi.stubGlobal('location', { search });
      const k = kur();
      k.bAc();
      expect(k.cizgi.cocuklar.map(c => c.className), search).toEqual(['ik-cizgi-serit', 'ik-cizgi-tutamak']);
      expect(k.tutamak.cocuklar.map(c => [c.className, c.getAttribute('aria-hidden'), c.cocuklar.length]), search).toEqual([['ik-cizgi-hap', 'true', 0]]);
      expect([k.serit.cocuklar.length, k.cizgi.getAttribute('data-tutamak'), k.cizgi.getAttribute('data-tik')], search).toEqual([0, null, null]);
      expect([k.cizgi.getAttribute('role'), k.cizgi.tabIndex], search).toEqual(['separator', 0]);
      k.birak();
      vi.unstubAllGlobals();
    }
  });

  it('a double tap (50 %) sets data-tik for 300 ms; two slow taps, a drag or a key do not; separator and keys stay', () => {
    vi.useFakeTimers();
    try {
      const k = kur({ kayitli: '0.7' });
      k.bAc();
      expect(k.cizgi.getAttribute('aria-valuenow')).toBe('67');
      k.pd(826); k.pu(826); k.ileri(500); k.pd(826); k.pu(826);
      k.surukle(826, 767);
      expect(k.pencere.tus('ArrowLeft', k.cizgi).durdu).toBe(true);
      expect([ikiKitapOrani(), k.cizgi.getAttribute('data-tik')]).toEqual([0.6, null]);
      k.ileri(500); k.pd(708); k.pu(708); k.ileri(100); k.pd(712); k.pu(712);
      expect([ikiKitapOrani(), k.cizgi.getAttribute('data-tik')]).toEqual([0.5, '1']);
      vi.advanceTimersByTime(299);
      expect(k.cizgi.getAttribute('data-tik')).toBe('1');
      vi.advanceTimersByTime(1);
      expect(k.cizgi.getAttribute('data-tik')).toBe('0');
      expect(k.pencere.tus('ArrowRight', k.cizgi).durdu).toBe(true);
      expect(ikiKitapOrani()).toBe(0.55);
      k.ileri(500); k.pd(649); k.pu(649); k.ileri(100); k.pd(649); k.pu(649);
      expect(k.cizgi.getAttribute('data-tik')).toBe('1');
      k.birak();
      expect(vi.getTimerCount()).toBe(0);   // the undo clears the click's timer
    } finally { vi.useRealTimers(); }
  });

  it('styles.css: one grip (the pill on the grip\'s ::before); the line centred on the split: 3 px on each half\'s inner edge at rest, the line element while dragging', () => {
    const bas = styles.indexOf('/* the 6 px line (mockup .ik-cizgi'), blok = styles.slice(bas, styles.indexOf('/* D1-4 drawer', bas));
    expect(bas).toBeGreaterThan(0);
    expect(styles).not.toMatch(/data-tutamak|ik-cizgi-sus/);
    // at rest: each half 3 px on its inner edge (A right / B left; after ⇄ the other way round; top / bottom alike)
    expect(blok).toContain('#app.ik-yan :is(#reader, #readerB)::before { top: 0; bottom: 0; width: 3px }');
    expect(blok).toContain('#app.ik-ust :is(#reader, #readerB)::before { left: 0; right: 0; height: 3px }');
    expect(blok).toContain('#app.ik-yan :is(#reader, #readerB):not(#readerB)::before, #app.ik-yan.ik-takas #readerB::before { left: auto; right: 0;');
    expect(blok).toContain('#app.ik-yan #readerB::before, #app.ik-yan.ik-takas :is(#reader, #readerB):not(#readerB)::before { left: 0; right: auto;');
    expect(blok).toContain('#app.ik-ust :is(#reader, #readerB):not(#readerB)::before, #app.ik-ust.ik-takas #readerB::before { top: auto; bottom: 0;');
    expect(blok).toContain('#app.ik-ust #readerB::before, #app.ik-ust.ik-takas :is(#reader, #readerB):not(#readerB)::before { top: 0; bottom: auto;');
    expect(blok).toContain('#app.ik-acilis :is(#reader, #readerB):not(#readerB)::before, #app.ik-suruk :is(#reader, #readerB)::before { display: none }');
    // while dragging only: the line element's own line, centred on it (= on the split)
    for (const l of blok.split(/\r?\n/).filter(l => /\.ik-cizgi::after \{/.test(l))) expect(l, l).toMatch(/^#app\.ik-suruk/);
    expect(blok).toMatch(/#app\.ik-suruk\.ik-yan \.ik-cizgi::after \{[^}]*left: calc\(50% - 3px\); width: 6px/);
    expect(blok).toMatch(/#app\.ik-suruk\.ik-ust \.ik-cizgi::after \{[^}]*top: calc\(50% - 3px\); height: 6px/);
    // the pill and its arrows' box: centred in the grip (which is centred on the split), above the line
    expect(blok).toMatch(/\.ik-cizgi-tutamak::before, \.ik-cizgi-hap \{[^}]*left: calc\(50% - var\(--sw\) \/ 2\); top: calc\(50% - var\(--sh\) \/ 2\)/);
    expect(blok).toContain('.ik-cizgi-tutamak { z-index: 1 }');
    expect(blok.match(/^\.ik-cizgi-tutamak::before \{/gm)).toHaveLength(1);   // one look for the grip
    expect(blok).toContain('.ik-cizgi:focus-visible .ik-cizgi-tutamak::before { outline: 2px solid var(--accent); outline-offset: 3px }');
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.ik-cizgi, \.ik-cizgi \*, \.ik-cizgi::before, \.ik-cizgi::after, \.ik-cizgi \*::before, \.ik-cizgi \*::after \{ transition: none !important; animation: none !important \} \}/);
  });
});

describe('D2-3 horizontal pixel floor on every input route', () => {
  it.each([1180, 1280, 1920, 780])('%i px: saved ratio, drag, keys, double tap and resize', w => {
    const k = kur({ w, h: 600, kayitli: '0.7' });
    k.bAc('yan');
    const low = oranSikistir(0, w), high = oranSikistir(1, w);
    expect(ikiKitapOrani()).toBe(high);
    k.surukle(w * high, -100);
    expect(ikiKitapOrani()).toBe(low);
    for (let i = 0; i < 12; i++) k.pencere.tus('ArrowRight', k.cizgi);
    expect(ikiKitapOrani()).toBe(high);
    k.kutular();
    k.pd(w * high); k.pu(w * high); k.ileri(100);
    k.pd(w * high); k.pu(w * high);
    expect(ikiKitapOrani()).toBe(0.5);
    k.surukle(w / 2, w + 100);
    // The fake rectangles resize independently, like the browser's CSS boxes.
    k.belge.reader.kutu = { left: 0, top: 0, width: 400, height: 600 };
    k.belge.readerB.kutu = { left: 400, top: 0, width: 400, height: 600 };
    k.yonetici.resize();
    expect(ikiKitapOrani()).toBe(oranSikistir(high, 800));
    expect(ikiKitapOrani() * 800).toBeGreaterThanOrEqual(PANEL_MIN_PX);
    expect((1 - ikiKitapOrani()) * 800).toBeGreaterThanOrEqual(PANEL_MIN_PX);
    k.birak();
  });
});
