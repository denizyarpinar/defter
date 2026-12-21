import type { DriveLocation } from '../drive/driveLibrary';
import { htmlDoldur } from '../dil/html';
import { t } from '../dil';
import { viewSize } from '../ui/ekran';
import type { YonetilenTaraf } from './okuyucuYonetici';
import type { ZoomController } from './zoomKontrol';

// Two books side by side, slice 1 (D1-1): the lock, the layout and reader B's shell.
// Kept out of the reader's facade (Okuyucu.ts) so it can be tested without a browser.
// On by default (Klasik room, Deniz 21 Dec); ?ikiKitap=0 turns it off: then nothing here touches the DOM, no element,
// class or listener (the facade checks the lock).

export type IkiKitapDuzeni = 'yan' | 'ust';   // left / right, top / bottom
export interface Olcu { w: number; h: number }

// Short side under 600 px (a phone): no second book. Wide: left / right; tall: top / bottom.
// The split is A's share (ikiKitapOrani below, 50 / 50 until the line is moved); the layout doesn't change it.
export function ikiKitapDuzeni({ w, h }: Olcu): IkiKitapDuzeni | null {
  if (Math.min(w, h) < 600) return null;
  return w >= h ? 'yan' : 'ust';
}

// ---- D2-1 P2: the split between the two books (KARAR 5, 11) ----
// The ratio is A's share of the screen (0.3 – 0.7), whichever side A is on: ⇄ only swaps the places, the sizes
// stay (no relayout, as in slice 1). CSS reads it as --ik-oran on #app (styles.css; absent: 50 %).
// Kept on the device (localStorage, a plain number; no token), the same in both layouts (a rotation keeps it).
export const PANEL_MIN_PX = 392;
export const ORAN_MIN = 0.3;
export const ORAN_MAX = 0.7;
export const ORAN_ESIT = 0.5;
export const ORAN_ADIM = 0.05;
export const ORAN_ANAHTARI = 'defter.ikiKitap.oran';

// Any number into 30 % – 70 % (4 decimals, so 0.3 + 0.05 steps stay exact); not a number: 50 %.
export function oranSikistir(x: number, panelWidth?: number): number {
  // The line overlays the panels (no layout gap). Round the pixel floor inward,
  // so storing a four-decimal ratio can never make either panel smaller.
  const min = panelWidth && panelWidth > 0
    ? Math.min(ORAN_ESIT, Math.max(ORAN_MIN, Math.ceil(PANEL_MIN_PX / panelWidth * 1e4) / 1e4))
    : ORAN_MIN;
  if (!Number.isFinite(x)) return ORAN_ESIT;
  return Math.round(Math.min(ORAN_MAX, 1 - min, Math.max(min, x)) * 1e4) / 1e4;
}

// The first side on screen (left / top) from A's share, and back: the same function (⇄ puts A second).
export const ilkPay = (oran: number, takas: boolean): number => (takas ? Math.round((1 - oran) * 1e4) / 1e4 : oran);

// aria-valuenow / valuetext: the first and the second side on screen, whole percents.
export function cizgiDegeri(oran: number, takas: boolean): { ilk: number; ikinci: number } {
  const ilk = Math.round(ilkPay(oran, takas) * 100);
  return { ilk, ikinci: 100 - ilk };
}

type Depo = Pick<Storage, 'getItem' | 'setItem'>;
// A missing, broken or out-of-range value reads as 50 % / clamped; no storage (private window): 50 %.
export function oranOku(depo: () => Depo): number {
  try {
    const v = depo().getItem(ORAN_ANAHTARI);
    return v === null || v.trim() === '' ? ORAN_ESIT : oranSikistir(Number(v));
  } catch { return ORAN_ESIT; }
}
export function oranSakla(depo: () => Depo, oran: number): void {
  try { depo().setItem(ORAN_ANAHTARI, String(oranSikistir(oran))); } catch { /* private window: kept for this page only */ }
}

let oran = ORAN_ESIT;
export const ikiKitapOrani = (): number => oran;
export function ikiKitapOraniAyarla(x: number, panelWidth?: number): number { oran = oranSikistir(x, panelWidth); return oran; }

// Open unless ?ikiKitap=0 (the off switch); ?ikiKitap=1, an empty or any other value: open (old links keep working).
// Tema odaları main'e gelince bu kilit o odalarda kapalı başlamalı (düğmeler o odaların stiline göre kontrol edilmedi; Deniz 21 Ara)
export const kilitOku = (search: string): boolean => new URLSearchParams(search).get('ikiKitap') !== '0';

// The address is read once (like the other ?… switches); a later history change doesn't flip it.
let kilit: boolean | undefined;
export function ikiKitapKilidi(): boolean {
  kilit ??= typeof location !== 'undefined' && kilitOku(location.search);
  return kilit;
}

// Is B on screen? Reader A's sizes (its TarafSecenek and its contents book in reader.ts) follow it.
let bAcik = false;
export const ikiKitapAcik = (): boolean => bAcik;

export const kutu = (el: () => Element | null) => (): Olcu => {
  const r = el()?.getBoundingClientRect();
  return { w: r?.width ?? 0, h: r?.height ?? 0 };
};

// A's size: its own box while B is open, else viewSize() as before (iPad page zoom note, ui/ekran.ts).
export function aBoyutu(): Olcu {
  return bAcik ? kutu(() => document.getElementById('reader'))() : viewSize();
}

// B keeps these hidden whatever its own code sets (K131: Drive writers, pen, search; KARAR 2.2 / 2.4).
// The instance property shadows HTMLElement's hidden setter, so `el.hidden = false` changes nothing.
export function gizliTut(el: HTMLElement | null): void {
  if (!el) return;
  el.hidden = true;
  Object.defineProperty(el, 'hidden', { configurable: true, get: () => true, set: () => {} });
}

// B stays at 100 % (no sharp detail canvases in slice 1): the controller's three ways to a new zoom do nothing.
// The test (ikiKitap.test.ts) fails if zoomKontrol.ts renames them.
export function yakinlastirmayiKapat(zoom: ZoomController): void {
  const z = zoom as unknown as Record<'zoomTo' | 'zoomBookAt' | 'setPreview', () => void>;
  for (const ad of ['zoomTo', 'zoomBookAt', 'setPreview'] as const) {
    if (typeof z[ad] !== 'function') throw new Error(`ZoomController.${ad} missing`);
    z[ad] = () => {};
  }
}

// ---- B's shell ----

export interface KabukTarafi extends YonetilenTaraf {
  initOkuyucu(yer: () => DriveLocation | null): void;
  closeOkuyucu(): void;
}

export interface KabukYoneticisi {
  readonly taraflar: { b?: YonetilenTaraf };
  odakla(ad: 'a' | 'b'): void;
  yerlesimDegisti(): void;
  boyutDinle(f: () => void): () => void;
}

export interface KabukSecenek<T extends KabukTarafi> {
  belge: Document;
  yonetici: KabukYoneticisi;
  yer: () => DriveLocation | null;
  // B and its contents book on the cloned #readerB (built once)
  kur(kok: HTMLElement): { taraf: T; kitap: { readerShell(on: boolean): void; hideContents?(): void } };
  olcu?: () => Olcu;
  // D2-2 P6 (9a, behind kapali.driveYaz): a window that becomes too small for two books (a phone width) closes B
  // like its ×, so the screen is what opening there gives (no B, no line). Absent: B stays open (slice 1).
  darKapat?: boolean;
}

export class IkiKitapKabugu<T extends KabukTarafi> {
  b: T | null = null;
  kok: HTMLElement | null = null;
  private kitap: { readerShell(on: boolean): void; hideContents?(): void } | null = null;
  private transitionTimer: ReturnType<typeof setTimeout> | undefined;
  get gecis(): boolean { return this.app?.classList.contains('ik-acilis') ?? false; }
  private birak: (() => void) | null = null;

  constructor(private readonly s: KabukSecenek<T>) {}

  get acik(): boolean { return bAcik; }
  // D2-1 P2: what sinif() put on #app (the line follows it: shown only with B, 'yan' / 'ust'), and ⇄
  get yerlesim(): IkiKitapDuzeni | null {
    const c = this.app?.classList;
    return c?.contains('ik-yan') ? 'yan' : c?.contains('ik-ust') ? 'ust' : null;
  }
  get takasli(): boolean { return this.app?.classList.contains('ik-takas') ?? false; }
  private get app(): HTMLElement | null { return this.s.belge.getElementById('app'); }
  private get dugme(): HTMLElement | null { return this.s.belge.getElementById('oYanina'); }
  duzen = (): IkiKitapDuzeni | null => ikiKitapDuzeni((this.s.olcu ?? viewSize)());

  // Locked address only: "Yanına kitap aç" goes from its template right before A's pen button (hidden until
  // there is room), and follows the window through the manager's one resize listener.
  bagla(): void {
    if (this.birak) return;
    const sablon = this.s.belge.getElementById('ikiKitapDugmeSablon') as HTMLTemplateElement | null;
    const kalem = this.s.belge.getElementById('oPenBtn');
    if (sablon && kalem && !this.dugme) {
      const klon = sablon.content.cloneNode(true) as DocumentFragment;
      htmlDoldur(klon);   // the fragment: its querySelectorAll finds the button itself too
      const dugme = klon.firstElementChild;
      if (dugme) kalem.before(dugme);
    }
    this.birak = this.s.yonetici.boyutDinle(this.boyutDegisti);
    this.dugmeyiYenile();
  }

  dugmeyiYenile = (): void => {
    const d = this.dugme;
    if (d) d.hidden = this.duzen() === null || bAcik;
    const close = this.s.belge.getElementById('oClose');
    if (close) {
      close.textContent = bAcik ? t('iki.kapat') : '×';
      close.setAttribute('aria-label', t(bAcik ? 'iki.hepsiniKapat' : 'okuyucu.kapat'));
    }
  };

  // The window changed while B is open: B stays open (also on a phone width), only the layout follows.
  // D2-2 (9a): with darKapat a phone width closes B (its records go to the device, its upload goes on, as with ×);
  // A keeps its book and page, and a wider window later does not bring B back.
  boyutDegisti = (): void => {
    if (bAcik) {
      const d = this.duzen();
      if (d === null && this.s.darKapat) { this.gizle(); return; }
      this.sinif(d ?? this.yonuKendin());
    }
    this.dugmeyiYenile();
  };

  private yonuKendin(): IkiKitapDuzeni {
    const { w, h } = (this.s.olcu ?? viewSize)();
    return w >= h ? 'yan' : 'ust';
  }

  private sinif(d: IkiKitapDuzeni | null): void {
    const app = this.app;
    app?.classList.toggle('ik-yan', d === 'yan');
    app?.classList.toggle('ik-ust', d === 'ust');
  }

  // The template's markup is cloned once, right after the template (a sibling of #reader); later openings reuse it.
  hazirla(): T {
    if (this.b) return this.b;
    const sablon = this.s.belge.getElementById('okuyucuBSablon') as HTMLTemplateElement | null;
    if (!sablon) throw new Error('#okuyucuBSablon missing');
    const klon = sablon.content.cloneNode(true) as DocumentFragment;
    htmlDoldur(klon);
    sablon.after(klon);
    const kok = this.s.belge.getElementById('readerB');
    if (!kok) throw new Error('#readerB missing');
    this.kok = kok;
    const { taraf, kitap } = this.s.kur(kok);
    this.kitap = kitap;
    this.b = taraf;
    this.s.yonetici.taraflar.b = taraf;
    taraf.initOkuyucu(this.s.yer);
    return taraf;
  }

  // Shows B's half (B's reader is opened by the caller). null: no room for two books.
  goster(animate = false): T | null {
    const d = this.duzen();
    if (d === null) return null;
    const b = this.hazirla();
    if (bAcik) return b;
    bAcik = true;
    this.sinif(d);
    this.kok!.hidden = false;
    this.kitap!.readerShell(true);
    this.dugmeyiYenile();
    this.s.yonetici.yerlesimDegisti();
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.app?.classList.add('ik-acilis');
      this.transitionTimer = setTimeout(() => this.app?.classList.remove('ik-acilis'), 300);
    }
    this.s.yonetici.odakla('b');
    return b;
  }

  takas = (): void => { if (bAcik && !this.gecis) this.app?.classList.toggle('ik-takas'); };

  // B's reader closes (its × too: the reader's onClosed comes here), the half hides, A gets the whole screen.
  gizle = (): void => {
    if (!bAcik) return;
    bAcik = false;
    clearTimeout(this.transitionTimer);
    this.app?.classList.remove('ik-acilis', 'ik-takas');
    this.b?.closeOkuyucu();
    this.kitap?.hideContents?.();
    // at once, not readerShell(false)'s 320 ms timer: a quick reopen must not be hidden by it
    if (this.kok) { this.kok.classList.remove('show', 'kabuk'); this.kok.hidden = true; }
    this.sinif(null);
    this.s.yonetici.odakla('a');   // the keys go back to A
    this.dugmeyiYenile();
    this.s.yonetici.yerlesimDegisti();
  };
}

// Tests only: the module's state back to "never opened".
export function ikiKitapSifirla(): void { bAcik = false; kilit = undefined; oran = ORAN_ESIT; }
