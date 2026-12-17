import { t } from '../dil';
import type { RoomScene } from '../scene';
import type { KitaplikGoruntusu } from '../scene/kitaplikGoruntusu';
import type { Boyut, Kutu, SirtAlani } from '../scene/sirtAlanlari';
import type { IkiKitapDuzeni } from '../okuma/ikiKitap';
import type { CanvasBudget } from '../okuma/canvasButcesi';

export const GECIS_MS = 250;
export const YENILEME_MS = 150;
// Free panel background around the single shelf (CSS px, each side).
export const KENAR = 12;
export type SelectionSource = 'sirt' | 'liste';
type Mode = 'genel' | 'raf' | 'yeni';
type SceneSource = Pick<RoomScene, 'kitaplikGoruntusu' | 'kitaplikDegisti'>;

export function panelKutusu(layout: IkiKitapDuzeni | null, screen: Boyut): Kutu | null {
  if (!layout || Math.min(screen.w, screen.h) < 600) return null;
  return layout === 'yan' ? { x: screen.w / 2, y: 0, w: screen.w / 2, h: screen.h }
    : { x: 0, y: screen.h / 2, w: screen.w, h: screen.h / 2 };
}

export function sirtDugmeleri(books: readonly SirtAlani[], shelf: number): SirtAlani[] {
  return books.filter(b => b.raf === shelf).sort((a, b) => a.kutu.x - b.kutu.x);
}

export function yiginDugmesi(pile: Kutu | null, image: Boyut, min = 44): Kutu | null {
  if (!pile) return null;
  const w = Math.min(image.w, Math.max(min, pile.w)), h = Math.min(image.h, Math.max(min, pile.h));
  return { x: Math.max(0, Math.min(image.w - w, pile.x + (pile.w - w) / 2)),
    y: Math.max(0, Math.min(image.h - h, pile.y + (pile.h - h) / 2)), w, h };
}

// Bookcase geometry, mirrored from src/scene (units.ts BX/BW/BD/BASE/SH/U, bookcase.ts 5 reference shelves,
// shelf board 8, name plate at shelf bottom - 5 and BD + 0.5; textures.ts PLATE_W/H; sirtAlanlari.ts
// rafKamerasi pay 1.04). This module may not import the scene at run time; the unit test pins every value.
export const KASA = { BX: 300, BW: 380, BD: 72, BASE: 26, SH: 88, REF: 5, TAHTA: 8, U: 0.01,
  LEVHA_W: 112, LEVHA_H: 18, LEVHA_D: 0.8, LEVHA_ALT: 5, LEVHA_ON: 0.5, PAY: 1.04 } as const;
export const rafAdimi = (n: number) => KASA.REF * KASA.SH / n;
export const rafTabani = (i: number, n: number) => KASA.BASE + (n - 1 - i) * rafAdimi(n);

type Kamera = KitaplikGoruntusu['kamera'];
export type BantKaynagi = Pick<KitaplikGoruntusu, 'kitaplar' | 'kamera' | 'w' | 'h' | 'pr'>;

// Plan coordinates (x right, y towards the viewer, z up) → capture CSS px, with the capture's own camera.
function izdus(k: Kamera, b: Boyut, pts: [number, number, number][]): Kutu {
  const v = k.position.clone(), xs: number[] = [], ys: number[] = [];
  for (const [x, y, z] of pts) {
    v.set(x * KASA.U, z * KASA.U, y * KASA.U).project(k);
    xs.push((v.x + 1) * b.w / 2); ys.push((1 - v.y) * b.h / 2);
  }
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export function levhaKutusu(k: Kamera, b: Boyut, i: number, n: number): Kutu {
  const cx = KASA.BX + KASA.BW / 2, cy = KASA.BD + KASA.LEVHA_ON, cz = rafTabani(i, n) - KASA.LEVHA_ALT, pts: [number, number, number][] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    pts.push([cx + x * KASA.LEVHA_W / 2, cy + y * KASA.LEVHA_D / 2, cz + z * KASA.LEVHA_H / 2]);
  }
  return izdus(k, b, pts);
}

// rafKamerasi puts the camera at the focused shelf's centre; its height gives the shelf count back.
export function rafSayisiKameradan(k: Kamera, raf: number): number {
  const r = KASA.REF * KASA.SH, y = k.position.y / KASA.U;
  return Math.round(r * (raf + .5) / (r + KASA.BASE - KASA.TAHTA / 2 - y));
}

const alan = (a: Kutu, b: Kutu | null) => !b ? 0 : Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const kesit = (a: Kutu, b: Kutu): Kutu | null => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
};
export interface RafBandi {
  bant: Kutu; sekil: [number, number][]; delik: Kutu; levha: Kutu; kesisim: number; tasma: number;
}
// Air above the focused shelf's tallest book; safety gap below the upper neighbour's boxes (CSS px).
export const BOSLUK = 4, EMNIYET = .5;

// The visible shape of one shelf in a capture (capture CSS px, rounded inwards to device pixels):
// top = the tallest own book (- BOSLUK), never above the upper neighbour's books (+ EMNIYET); under the upper neighbour's
// plate a notch keeps that plate out. Bottom = the own plate's bottom, never below the lower neighbour's books;
// where those books reach higher, the band stops above them and only the own plate hangs down as a tab (the
// opaque plate is in front of everything behind it). Horizontally: what the focused shelf camera shows.
// `kesisim` = visible area shared with any neighbouring book or plate box (must be 0); `tasma` = how far the
// own books/plate are cut (px); `delik` = the largest plain rectangle of the shape (zoom hole).
export function rafBandi(r: BantKaynagi, i: number, n: number): RafBandi {
  const pr = r.pr || 1, k = r.kamera, b = { w: r.w, h: r.h };
  const up = (v: number) => Math.ceil(v * pr - 1e-6) / pr, down = (v: number) => Math.floor(v * pr + 1e-6) / pr;
  const clampY = (v: number) => Math.max(0, Math.min(r.h, v));
  const plates = Array.from({ length: n }, (_, j) => levhaKutusu(k, b, j, n));
  const own = r.kitaplar.filter(x => x.raf === i), plate = plates[i], upper = i > 0 ? plates[i - 1] : null;
  const z0 = rafTabani(i, n), cx = KASA.BX + KASA.BW / 2, half = (KASA.BW - 28) * KASA.PAY / 2;
  const front = izdus(k, b, [[cx - half, KASA.BD, z0 + 30], [cx + half, KASA.BD, z0 + 30]]);
  const x0 = Math.max(0, up(front.x)), x1 = Math.min(r.w, down(front.x + front.w));
  let top = own.length ? Math.min(...own.map(x => x.kutu.y)) - BOSLUK : izdus(k, b, [[cx, KASA.BD, z0 + rafAdimi(n) - KASA.TAHTA]]).y;
  for (const u of r.kitaplar) if (u.raf === i - 1) top = Math.max(top, u.kutu.y + u.kutu.h + EMNIYET);
  const T = clampY(up(top));
  let T2 = T, notch: Kutu | null = null;
  if (upper && upper.y + upper.h + EMNIYET > T) {
    T2 = clampY(up(upper.y + upper.h + EMNIYET));
    const n0 = Math.max(x0, Math.floor(upper.x * pr) / pr), n1 = Math.min(x1, Math.ceil((upper.x + upper.w) * pr) / pr);
    notch = { x: n0, y: T, w: n1 - n0, h: T2 - T };
  }
  let bottom = plate.y + plate.h + 1;
  for (const d of r.kitaplar) if (d.raf === i + 1) bottom = Math.min(bottom, d.kutu.y);
  const B = Math.max(T2 + 1 / pr, clampY(down(bottom)));
  let B2 = B, tab: Kutu | null = null;
  const plateBottom = clampY(down(plate.y + plate.h));
  if (plateBottom > B && B >= plate.y) {
    B2 = plateBottom;
    const t0 = Math.max(x0, up(plate.x)), t1 = Math.min(x1, down(plate.x + plate.w));
    tab = { x: t0, y: B, w: t1 - t0, h: B2 - B };
  }
  const sekil: [number, number][] = [[x0, T]];
  if (notch) sekil.push([notch.x, T], [notch.x, T2], [notch.x + notch.w, T2], [notch.x + notch.w, T]);
  sekil.push([x1, T], [x1, B]);
  if (tab) sekil.push([tab.x + tab.w, B], [tab.x + tab.w, B2], [tab.x, B2], [tab.x, B]);
  sekil.push([x0, B]);
  const body = { x: x0, y: T, w: x1 - x0, h: B - T };
  let kesisim = 0;
  const visible = (box: Kutu) => {
    // Inside the tab only what is not behind the own (front-most) plate counts.
    const inTab = tab && kesit(box, tab);
    return alan(box, body) - alan(box, notch) + (inTab ? inTab.w * inTab.h - alan(inTab, plate) : 0);
  };
  for (const x of r.kitaplar) if (x.raf !== i) kesisim += visible(x.kutu);
  plates.forEach((p, j) => { if (j !== i) kesisim += visible(p); });
  let tasma = 0;
  for (const x of own) {
    tasma = Math.max(tasma, T - x.kutu.y, x.kutu.y + x.kutu.h - B);
    // Under the notch only the strip below the upper plate is really cut.
    if (notch && upper && alan(x.kutu, { ...notch, y: x.kutu.y, h: x.kutu.h }) > 0) tasma = Math.max(tasma, T2 - Math.max(x.kutu.y, upper.y + upper.h));
  }
  tasma = Math.max(tasma, plate.y + plate.h - B2, T - plate.y);
  return { bant: { x: x0, y: T, w: x1 - x0, h: B2 - T }, sekil, delik: { x: x0, y: T2, w: x1 - x0, h: B - T2 }, levha: plate,
    kesisim: Math.round(kesisim * 1e6) / 1e6, tasma: Math.max(0, tasma) };
}

// Capture height that holds the whole focused shelf (tallest own book + air, own plate). The shelf camera keeps
// its horizontal field of view, so a taller capture only adds rows above and below at the same scale.
export function rafCekimYuksekligi(r: BantKaynagi, i: number, n: number): number {
  const plate = levhaKutusu(r.kamera, r, i, n), own = r.kitaplar.filter(x => x.raf === i);
  const top = own.length ? Math.min(...own.map(x => x.ham.y)) - BOSLUK - 2 : plate.y;
  const need = 2 * Math.max(r.h / 2 - top, plate.y + plate.h + 2 - r.h / 2);
  return need > r.h ? Math.ceil(need) : r.h;
}

// Where the band sits in the image area: centred, KENAR px free at the sides; a wider band scrolls horizontally only.
export function bantYerlesimi(band: Boyut, image: Boyut, pr = 1): { yer: Kutu; genislik: number } {
  const x = Math.max(KENAR, (image.w - band.w) / 2), y = Math.max(0, Math.round((image.h - band.h) / 2 * pr) / pr);
  return { yer: { x, y, w: band.w, h: band.h }, genislik: Math.max(image.w, x + band.w + KENAR) };
}
// Final place of a band of the general frame: the single-shelf width, centred vertically.
export function ileriHedef(band: Kutu, image: Boyut): Kutu {
  const w = Math.max(1, image.w - 2 * KENAR), h = band.h * w / band.w;
  return { x: KENAR, y: (image.h - h) / 2, w, h };
}
// Uniform scale + translation that moves `from` onto `to` (width fitted, centres aligned vertically).
export function tekRafDonusumu(from: Kutu, to: Kutu) {
  const s = to.w / from.w;
  return { s, tx: to.x - from.x * s, ty: to.y + to.h / 2 - (from.y + from.h / 2) * s };
}

export interface Komsu { sira: number; ad: string }
export interface TekRaf {
  bant: Kutu; sekil: [number, number][]; delik: Kutu; yer: Kutu; genislik: number; yukseklik: number; sayi: number;
  ust: Komsu | null; alt: Komsu | null; kesisim: number; tasma: number;
}
export type Gecis =
  | { tur: 'ileri' | 'geri'; bant: Kutu; hedef: Kutu }
  | { tur: 'komsu'; yon: 1 | -1; yer: Kutu };

export interface PanelViewState {
  mode: Mode; shelf: number | null; result: KitaplikGoruntusu | null; error: boolean; tekRaf: TekRaf | null;
}
export interface PanelActions {
  close(): void; back(): void; shelf(index: number): void; arrivals(): void; select(id: string, source: SelectionSource): void;
}
// The core owns subscriptions, timers and canvas memory. This thin port keeps its tests DOM-free.
export interface PanelRenderer {
  mount(layout: IkiKitapDuzeni): void; unmount(): void; layout(layout: IkiKitapDuzeni): void;
  size(): Boyut; render(state: PanelViewState, actions: PanelActions): void;
  focus(shelf?: number): void; focusTrigger(): void; expanded(on: boolean): void;
  listenKeys(handler: (event: KeyboardEvent) => void): () => void;
  transition(gecis: Gecis, ms: number, done: () => void): () => void;
}
export interface PanelCoreOptions {
  duzen(): IkiKitapDuzeni | null; boyutDinle(f: () => void): () => void;
  sahne: SceneSource; butce: Pick<CanvasBudget, 'set' | 'delete'>;
  onSec(id: string, source: SelectionSource): void;
  renderer: PanelRenderer; reducedMotion(): boolean;
}

export class MiniKitaplikCore {
  private open = false;
  private mode: Mode = 'genel';
  private shelf: number | null = null;
  private layout: IkiKitapDuzeni | null = null;
  private image: Boyut = { w: 0, h: 0 };
  private result: KitaplikGoruntusu | null = null;
  private single: TekRaf | null = null;
  private names: string[] = [];
  private error = false;
  private frames = 0;
  private refresh: { olay: number; baslangic: number; bitis: number } | null = null;
  private eventTime = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stops: (() => void)[] = [];
  private stopTransition: (() => void) | null = null;
  private moving = false;
  private returnShelf: number | undefined;
  private readonly actions: PanelActions = {
    close: () => this.close(), back: () => this.back(), shelf: index => this.showShelf(index),
    arrivals: () => this.showArrivals(), select: (id, source) => this.select(id, source),
  };

  constructor(private readonly options: PanelCoreOptions) {}

  status() {
    const r = this.result, s = this.mode === 'raf' ? this.single : null;
    return { acik: this.open, mod: this.mode, raf: this.shelf, duzen: this.layout, resim: { ...this.image }, gecis: this.moving,
      cekim: r ? { w: r.w, h: r.h, pr: r.pr, mp: r.mp, yol: r.yol, sure: r.sure, bosKopya: r.bosKopya } : null,
      sirtSayisi: this.mode === 'raf' && r ? sirtDugmeleri(r.kitaplar, this.shelf!).length : 0,
      rafDugmeSayisi: this.mode === 'genel' && r ? r.raflar.length : 0,
      tekRaf: s ? { bant: { ...s.bant }, sekil: s.sekil.map(p => [...p]), delik: { ...s.delik }, yer: { ...s.yer }, rafSayisi: s.sayi, ust: s.ust?.sira ?? null, alt: s.alt?.sira ?? null,
        kesisim: s.kesisim, tasma: s.tasma } : null,
      yeniSayisi: r?.yeniGelenler.length ?? 0, kareSayisi: this.frames, sonYenileme: this.refresh ? { ...this.refresh } : null,
      aboneler: { sahne: this.stops.length > 0, boyut: this.stops.length > 1, tus: this.stops.length > 2 } };
  }

  toggle(): void { if (this.open) this.close(); else this.show(); }
  show(): void {
    if (this.open) return;
    const layout = this.options.duzen();
    if (!layout) return;
    this.open = true; this.layout = layout; this.mode = 'genel'; this.shelf = null; this.single = null; this.returnShelf = undefined;
    const v = this.options.renderer;
    v.mount(layout); v.expanded(true);
    this.stops = [this.options.sahne.kitaplikDegisti(this.changed), this.options.boyutDinle(this.resized), v.listenKeys(this.keydown)];
    this.capture(true);
  }

  close = (): void => {
    if (!this.open) return;
    this.open = false;
    this.cancelTimer(); this.cancelTransition();
    for (const stop of this.stops.splice(0)) stop();
    this.result?.birak(); this.result = null; this.single = null;
    this.options.butce.delete('kitaplik');
    const v = this.options.renderer;
    v.unmount(); v.expanded(false); v.focusTrigger();
  };

  private cancelTimer(): void { if (this.timer !== undefined) clearTimeout(this.timer); this.timer = undefined; }
  private cancelTransition(): void { this.stopTransition?.(); this.stopTransition = null; this.moving = false; }
  private paint(): void {
    this.options.renderer.render({ mode: this.mode, shelf: this.shelf, result: this.result, error: this.error,
      tekRaf: this.mode === 'raf' ? this.single : null }, this.actions);
  }
  private neighbour(sira: number, n: number, r: KitaplikGoruntusu): Komsu | null {
    if (sira < 0 || sira >= n) return null;
    return { sira, ad: r.raflar.find(s => s.sira === sira)?.ad ?? this.names[sira] ?? String(sira + 1) };
  }

  private capture(focus = false): void {
    if (!this.open) return;
    this.cancelTimer();
    if (this.mode !== 'raf') this.single = null;
    this.paint();
    const size = this.options.renderer.size();
    this.image = { w: Math.max(1, Math.floor(size.w)), h: Math.max(1, Math.floor(size.h)) };
    const start = performance.now(), event = this.eventTime || start;
    try {
      let next: KitaplikGoruntusu;
      try {
        if (this.mode === 'raf') {
          const w = Math.max(1, this.image.w - 2 * KENAR), i = this.shelf!;
          next = this.options.sahne.kitaplikGoruntusu({ w, h: this.image.h }, { raf: i });
          // Few, tall shelves: the plate can fall outside an image-high capture. Then once more, taller.
          const h = rafCekimYuksekligi(next, i, rafSayisiKameradan(next.kamera, i));
          if (h > next.h) next = this.options.sahne.kitaplikGoruntusu({ w, h }, { raf: i });
        } else next = this.options.sahne.kitaplikGoruntusu(this.image);
      } catch (e) {
        // The source validates the current shelf count before allocating/drawing. A removed last row falls back.
        if (!(this.mode === 'raf' && e instanceof RangeError && e.message === 'shelf index')) throw e;
        this.mode = 'genel'; this.shelf = null; this.single = null; focus = true;
        next = this.options.sahne.kitaplikGoruntusu(this.image);
      }
      this.result = next; this.error = false; this.frames++;
      if (this.mode === 'raf') {
        const i = this.shelf!, n = rafSayisiKameradan(next.kamera, i), band = rafBandi(next, i, n);
        for (const s of next.raflar) this.names[s.sira] = s.ad;
        this.single = { ...band, ...bantYerlesimi(band.bant, this.image, next.pr), yukseklik: this.image.h, sayi: n,
          ust: this.neighbour(i - 1, n, next), alt: this.neighbour(i + 1, n, next) };
      } else {
        this.names = [...next.raflar].sort((a, b) => a.sira - b.sira).map(s => s.ad);
      }
      this.options.butce.set('kitaplik', { page: -1, kind: 'ana', px: next.tuval.width * next.tuval.height,
        visible: true, taraf: 'kitaplik' }, this.close);
    } catch {
      // The shared capture canvas can have been resized even when drawing throws. Release it and its old entry.
      this.result?.birak(); this.result = null; this.single = null; this.error = true;
      this.options.butce.delete('kitaplik');
    }
    this.refresh = { olay: event, baslangic: start, bitis: performance.now() }; this.eventTime = 0;
    this.paint();
    if (focus) this.options.renderer.focus(this.mode === 'genel' ? this.returnShelf : undefined);
  }

  private changed = (): void => {
    if (!this.open) return;
    this.eventTime = performance.now(); this.cancelTimer();
    if (!this.moving) this.timer = setTimeout(() => { this.timer = undefined; this.capture(); }, YENILEME_MS);
  };
  private resized = (): void => {
    if (!this.open) return;
    const layout = this.options.duzen();
    if (!layout) { this.close(); return; }
    this.layout = layout; this.options.renderer.layout(layout); this.changed();
  };

  // general → one shelf (zoom), or one shelf → its upper/lower neighbour. Input is locked while moving.
  showShelf(index: number): void {
    if (!this.open || this.moving || !this.result || this.error) return;
    let gecis: Gecis;
    if (this.mode === 'genel') {
      if (!this.result.raflar.some(r => r.sira === index)) return;
      const band = rafBandi(this.result, index, this.result.raflar.length).delik;
      gecis = { tur: 'ileri', bant: band, hedef: ileriHedef(band, this.image) };
    } else if (this.mode === 'raf' && this.single && Math.abs(index - this.shelf!) === 1 && index >= 0 && index < this.single.sayi) {
      gecis = { tur: 'komsu', yon: index > this.shelf! ? 1 : -1, yer: this.single.yer };
    } else return;
    this.cancelTimer(); this.returnShelf = index;
    const finish = () => {
      if (!this.open || !this.moving) return;
      this.cancelTransition(); this.mode = 'raf'; this.shelf = index; this.capture(true);
    };
    this.moving = true;
    if (this.options.reducedMotion()) { finish(); return; }
    this.stopTransition = this.options.renderer.transition(gecis, GECIS_MS, finish);
  }
  showArrivals(): void {
    if (!this.open || this.moving) return;
    this.cancelTimer(); this.mode = 'yeni'; this.shelf = null; this.single = null; this.paint(); this.options.renderer.focus();
  }
  // one shelf → general: the general frame is captured first and zooms out from the shelf; elsewhere immediate.
  back(): void {
    if (!this.open) return;
    const from = this.mode === 'raf' && !this.moving && !this.options.reducedMotion() ? this.shelf : null;
    this.cancelTransition(); this.mode = 'genel'; this.shelf = null; this.single = null;
    if (from === null) { this.capture(true); return; }
    this.capture();
    const r = this.result;
    if (!this.open || this.mode !== 'genel' || !r || this.error || !r.raflar.some(s => s.sira === from)) { this.options.renderer.focus(this.returnShelf); return; }
    const band = rafBandi(r, from, r.raflar.length).delik;
    const done = () => {
      if (!this.open || !this.moving) return;
      this.cancelTransition();
      // A scene change during the zoom joins the frame after it; otherwise the captured frame is kept.
      if (this.eventTime) this.capture(true);
      else { this.paint(); this.options.renderer.focus(this.returnShelf); }
    };
    this.moving = true;
    this.stopTransition = this.options.renderer.transition({ tur: 'geri', bant: band, hedef: ileriHedef(band, this.image) }, GECIS_MS, done);
  }
  select(id: string, source: SelectionSource): void {
    if (!this.open || this.moving || !this.result) return;
    const allowed = source === 'sirt' ? this.mode === 'raf' && sirtDugmeleri(this.result.kitaplar, this.shelf!).some(b => b.id === id)
      : this.mode === 'yeni' && this.result.yeniGelenler.some(b => b.id === id);
    if (allowed) this.options.onSec(id, source);
  }
  keydown = (event: KeyboardEvent): void => {
    if (!this.open || event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation();
    if (this.mode !== 'genel' || this.moving) this.back(); else this.close();
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export type KomsuYonu = 'ust' | 'alt';
export interface KomsuDugmesi { button: HTMLButtonElement; ok: SVGSVGElement; ad: HTMLSpanElement; set(k: Komsu | null | undefined, show: boolean): void }
// ↑/↓ neighbour shelf button: a filled accent button with a bold inline SVG arrow (its own flex:none element, never
// cut) and the shelf name (ellipsis). Without a neighbour it stays in place but passive: disabled, arrow only.
export function komsuDugmesi(doc: Document, yon: KomsuYonu, action: (sira: number) => void): KomsuDugmesi {
  const b = doc.createElement('button'); b.type = 'button'; b.className = `rb ik-komsu ${yon === 'ust' ? 'ik-yukari' : 'ik-asagi'}`;
  const ok = doc.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of [['class', 'ik-ok'], ['viewBox', '0 0 20 20'], ['width', '20'], ['height', '20'], ['aria-hidden', 'true'], ['focusable', 'false']]) ok.setAttribute(k, v);
  const path = doc.createElementNS(SVG_NS, 'path');
  for (const [k, v] of [['d', yon === 'ust' ? 'M10 16.5V3.75M4 9.75l6-6 6 6' : 'M10 3.5v12.75M4 10.25l6 6 6-6'], ['fill', 'none'], ['stroke', 'currentColor'],
    ['stroke-width', '2.75'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) path.setAttribute(k, v);
  ok.append(path);
  const ad = doc.createElement('span'); ad.className = 'ik-komsu-ad';
  b.append(ok, ad);
  let current: Komsu | null = null;
  b.addEventListener('click', () => { if (!b.disabled && current) action(current.sira); });
  return { button: b, ok, ad, set(k, show) {
    b.hidden = !show; current = show && k ? k : null;
    const off = !current;
    b.disabled = off; b.classList.toggle('ik-pasif', off); ad.hidden = off;
    if (current) {
      b.removeAttribute('aria-disabled'); ad.textContent = current.ad; b.dataset.raf = String(current.sira);
      b.setAttribute('aria-label', t('iki.rafaGec', { ad: current.ad }));
    } else {
      b.setAttribute('aria-disabled', 'true'); ad.textContent = ''; delete b.dataset.raf;
      b.setAttribute('aria-label', t(yon === 'ust' ? 'iki.ustteRafYok' : 'iki.alttaRafYok'));
    }
  } };
}

export interface MiniKitaplikOptions extends Omit<PanelCoreOptions, 'renderer' | 'reducedMotion'> {
  belge: Document; kitapAdi(id: string): string; dugme(): HTMLElement | null;
}

// One reusable section; detached on close. No window/scene/reader runtime imports, and no DOM at module load.
function createRenderer(options: MiniKitaplikOptions): PanelRenderer {
  const doc = options.belge;
  const root = doc.createElement('section'); root.id = 'ikPanel';
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'false'); root.setAttribute('aria-labelledby', 'ikPanelBaslik');
  root.title = t('iki.panelEtiket');
  const header = doc.createElement('div'); header.className = 'ik-panel-top';
  const button = (text: string, cls: string, action: () => void) => {
    const b = doc.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.addEventListener('click', action); return b;
  };
  let actions: PanelActions, current: PanelViewState | undefined;
  const back = button('← ' + t('iki.tumRaflar'), 'rb ik-back', () => actions.back());
  const title = doc.createElement('h2'); title.id = 'ikPanelBaslik';
  const step = (key: KomsuYonu) => (sira: number) => { if (current?.tekRaf?.[key]?.sira === sira) actions.shelf(sira); };
  const up = komsuDugmesi(doc, 'ust', step('ust')), down = komsuDugmesi(doc, 'alt', step('alt'));
  // ↑ and ↓ side by side as one group (gap <= 6 px).
  const neighbours = doc.createElement('div'); neighbours.className = 'ik-komsular'; neighbours.append(up.button, down.button);
  const arrivals = button('', 'rb ik-arrivals', () => actions.arrivals());
  const close = button('×', 'rb ik-close', () => actions.close()); close.setAttribute('aria-label', t('genel.kapat'));
  header.append(back, title, neighbours, arrivals, close);
  const viewport = doc.createElement('div'); viewport.className = 'ik-panel-image';
  const plane = doc.createElement('div'); plane.className = 'ik-panel-plane';
  const hits = doc.createElement('div'); hits.className = 'ik-panel-hits';
  const list = doc.createElement('div'); list.className = 'ik-panel-list';
  const message = doc.createElement('p'); message.className = 'ik-panel-message'; message.setAttribute('role', 'status');
  viewport.append(plane, list, message); root.append(header, viewport);
  let oldResult: KitaplikGoruntusu | null = null, oldMode: Mode | null = null;
  const layout = (value: IkiKitapDuzeni) => { root.className = `ik-panel ik-${value}`; };
  const place = (e: HTMLElement, box: Kutu) => { Object.assign(e.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }); return e; };
  const hit = (box: Kutu, cls: string, label: string, action: () => void) => {
    const b = button('', cls, action); b.setAttribute('aria-label', label); return place(b, box);
  };
  const renderer: PanelRenderer = {
    mount(value) { layout(value); doc.getElementById('app')!.append(root); },
    unmount() { root.remove(); plane.replaceChildren(); hits.replaceChildren(); list.replaceChildren(); oldResult = null; oldMode = null; current = undefined; },
    layout, size: () => { const r = viewport.getBoundingClientRect(); return { w: r.width, h: r.height }; },
    render(state, callbacks) {
      actions = callbacks; current = state;
      const { result: r, mode, shelf, error, tekRaf: single } = state;
      back.hidden = mode === 'genel';
      title.textContent = mode === 'yeni' ? t('panel.yeniGelenler') : mode === 'raf' ? r?.raflar.find(s => s.sira === shelf)?.ad ?? t('iki.kitaplik') : t('iki.kitaplik');
      const shelfMode = mode === 'raf' && !!single;
      neighbours.hidden = !shelfMode; up.set(single?.ust, shelfMode); down.set(single?.alt, shelfMode);
      arrivals.hidden = mode !== 'genel' || !r?.yeniGelenler.length;
      arrivals.textContent = t('iki.yeniSayi', { n: r?.yeniGelenler.length ?? 0 });
      message.hidden = !error && !(mode === 'yeni' && !r?.yeniGelenler.length);
      message.textContent = error ? t('iki.cekimHata') : t('iki.yeniBos');
      plane.hidden = error || mode === 'yeni'; list.hidden = error || mode !== 'yeni';
      viewport.classList.toggle('ik-panel-scroll', mode === 'raf');
      if (r === oldResult && mode === oldMode) return; // preserve keyboard focus on a selection / pending refresh
      oldResult = r; oldMode = mode;
      plane.style.transform = ''; plane.style.transition = ''; plane.replaceChildren(); hits.replaceChildren(); list.replaceChildren();
      if (!r || error) return;
      r.tuval.style.width = `${r.w}px`; r.tuval.style.height = `${r.h}px`; r.tuval.style.left = r.tuval.style.top = '';
      if (mode === 'genel') {
        plane.style.width = `${r.w}px`; plane.style.height = `${r.h}px`;
        plane.append(r.tuval, hits);
        for (const s of [...r.raflar].sort((a, b) => a.sira - b.sira)) {
          const b = hit(s.kutu, 'ik-raf', t('iki.rafBuyut', { ad: s.ad }), () => actions.shelf(s.sira)); b.dataset.raf = String(s.sira); hits.append(b);
        }
        const pile = yiginDugmesi(r.yigin, { w: r.w, h: r.h });
        if (pile) hits.append(hit(pile, 'ik-yigin', t('iki.yeniSayi', { n: r.yeniGelenler.length }), () => actions.arrivals()));
      } else if (mode === 'raf' && single) {
        // Only the focused shelf's band of the capture is visible; outside it the panel background shows.
        const { bant, yer } = single, band = place(doc.createElement('div'), yer); band.className = 'ik-bant';
        band.style.clipPath = `polygon(${single.sekil.map(([x, y]) => `${x - bant.x}px ${y - bant.y}px`).join(', ')})`;
        r.tuval.style.left = `${-bant.x}px`; r.tuval.style.top = `${-bant.y}px`;
        band.append(r.tuval);
        plane.style.width = `${single.genislik}px`; plane.style.height = `${single.yukseklik}px`;
        plane.append(band, hits);
        for (const book of sirtDugmeleri(r.kitaplar, shelf!)) {
          const box = { x: yer.x + book.kutu.x - bant.x, y: yer.y + book.kutu.y - bant.y, w: book.kutu.w, h: book.kutu.h };
          const b = hit(box, 'ik-sirt', options.kitapAdi(book.id), () => actions.select(book.id, 'sirt')); b.dataset.id = book.id; hits.append(b);
        }
      } else if (mode === 'yeni') {
        for (const book of r.yeniGelenler) {
          const b = button(options.kitapAdi(book.id), 'ik-panel-row', () => actions.select(book.id, 'liste'));
          b.setAttribute('aria-label', options.kitapAdi(book.id));
          b.dataset.id = book.id; list.append(b);
        }
      }
      viewport.scrollLeft = 0;
    },
    focus(shelf) {
      const target = shelf === undefined ? null : hits.querySelector<HTMLButtonElement>(`.ik-raf[data-raf="${shelf}"]`);
      (target ?? (plane.hidden ? list.querySelector<HTMLButtonElement>('button') : hits.querySelector<HTMLButtonElement>('button')) ?? close).focus({ preventScroll: true });
    },
    focusTrigger() { options.dugme()?.focus({ preventScroll: true }); },
    expanded(on) { options.dugme()?.setAttribute('aria-expanded', String(on)); },
    listenKeys(handler) { doc.addEventListener('keydown', handler); return () => doc.removeEventListener('keydown', handler); },
    transition(g, ms, done) {
      // Input lock: no hit buttons, and the image area ignores pointers until the new frame is painted.
      hits.replaceChildren(); root.classList.add('ik-gecis');
      const cover = doc.createElement('div'); cover.className = 'ik-ortu';
      // The cover is fully opaque from about a fifth of the way until the end (forward) / until the last fifth (back).
      let start = '', end: string, from = '0', to = '1', ease = 'cubic-bezier(0, 1.1, 0, 1)';
      if (g.tur === 'komsu') {
        // Neighbour shelf: a short zoom towards the next shelf while the panel background covers everything.
        cover.classList.add('ik-ortu-tam'); viewport.append(cover);
        const s = 1.08, cx = g.yer.x + g.yer.w / 2, cy = g.yer.y + g.yer.h / 2;
        end = `translate(${cx * (1 - s)}px, ${cy * (1 - s) - g.yon * g.yer.h * .5}px) scale(${s})`;
      } else {
        // The band stays a hole in a cover of the panel background; the cover hides every neighbouring shelf.
        place(cover, g.bant); plane.append(cover);
        const { s, tx, ty } = tekRafDonusumu(g.bant, g.hedef), zoomed = `translate(${tx}px, ${ty}px) scale(${s})`;
        if (g.tur === 'ileri') end = zoomed;
        else { start = zoomed; end = ''; from = '1'; to = '0'; ease = 'cubic-bezier(1, 0, 1, -.1)'; }
      }
      plane.style.transition = cover.style.transition = '';
      plane.style.transform = start; cover.style.opacity = from;
      void plane.offsetWidth;
      plane.style.transition = `transform ${ms}ms ease-out`;
      cover.style.transition = `opacity ${ms}ms ${ease}`;
      plane.style.transform = end; cover.style.opacity = to;
      const ended = (e: TransitionEvent) => { if (e.target === plane && e.propertyName === 'transform') done(); };
      plane.addEventListener('transitionend', ended);
      const timer = setTimeout(done, ms + 50);
      return () => {
        clearTimeout(timer); plane.removeEventListener('transitionend', ended); cover.remove(); root.classList.remove('ik-gecis');
        plane.style.transition = ''; plane.style.transform = ''; oldMode = null;
      };
    },
  };
  return renderer;
}

export function miniKitaplik(options: MiniKitaplikOptions): MiniKitaplikCore {
  // Even on a locked phone there is no detached panel DOM until its first real opening.
  let view: PanelRenderer | undefined;
  const renderer: PanelRenderer = {
    mount: layout => { view ??= createRenderer(options); view.mount(layout); },
    unmount: () => view!.unmount(), layout: layout => view!.layout(layout), size: () => view!.size(),
    render: (state, actions) => view!.render(state, actions), focus: shelf => view!.focus(shelf),
    focusTrigger: () => view!.focusTrigger(), expanded: on => view!.expanded(on),
    listenKeys: handler => view!.listenKeys(handler), transition: (gecis, ms, done) => view!.transition(gecis, ms, done),
  };
  return new MiniKitaplikCore({ ...options, renderer,
    reducedMotion: () => options.belge.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false });
}
