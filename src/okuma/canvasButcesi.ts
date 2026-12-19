import { MAX_PIXELS } from './sanalListe';

// Canvas memory of the reader (task 3.7, no DOM, so it can be tested).
// iPad Safari limits one canvas (16 MP) and also all canvases together; over the limit pages
// stay blank or the tab reloads. On touch devices both limits are lower and the total is kept:
// off-screen pages are freed first, then the resolution of new canvases goes down (a bit blurry).
// On a desktop only the 16 MP per canvas of before applies.

export interface Limits { perCanvas: number; total: number }

export const DESKTOP_LIMITS: Limits = { perCanvas: MAX_PIXELS, total: Infinity };
export const TOUCH_LIMITS: Limits = { perCanvas: 8_000_000, total: 24_000_000 };

// iPadOS Safari calls itself a Mac, so ask for touch points instead of the name.
export const deviceLimits = (maxTouchPoints: number): Limits => maxTouchPoints > 1 ? TOUCH_LIMITS : DESKTOP_LIMITS;

// An off-screen page (one of the ±2 drawn ahead) gets a canvas only if this share of its size fits.
export const MIN_SHARE = 0.25;

export type CanvasKind = 'ana' | 'detay';   // the page itself / the sharp zoomed part over it

// Two books side by side (D1-1): every entry belongs to a side; keys carry it too ("a:ana3", "b:ana3").
// No side = 'a' (the single reader of before).
// The visible mini-library frame has its own share; A/B visibility updates must leave it alone.
export type CanvasSide = 'a' | 'b' | 'kitaplik';

export interface CanvasEntry { page: number; kind: CanvasKind; px: number; visible: boolean; taraf?: CanvasSide }

const sideOf = (e: CanvasEntry): CanvasSide => e.taraf ?? 'a';

// Which canvases to free so that `need` more pixels fit: only off-screen ones, zoom details before
// pages, and the farthest from the page the reader is on first. May free less than needed.
// D1-1: the distance counts only for the caller's side; the other side's off-screen ones are "farthest".
// D2-1 (KARAR 3): the order between the sides, step by step, the focused side's canvases last:
//   (a) the side NOT in focus: its off-screen sharp parts; (b) the focused side's off-screen sharp parts;
//   (c) the side not in focus: its off-screen pages, the farthest from ITS OWN focus page first; (d) the focused side's
//   off-screen pages, the farthest first; (e) only when the caller is the focused side: the other side's VISIBLE sharp
//   parts (that side shows its page canvas a bit blurry, still zoomed, until there is room again).
// A visible page canvas is never freed, on any side. No focus given = the order of before exactly (D1-1: the caller
// counts as in focus, the other side's off-screen ones are all "farthest", nothing visible is ever freed).
export interface FreeOptions {
  odak?: CanvasSide;                                // the side in focus (the one touched last); given = KARAR 3
  sayfalar?: Partial<Record<CanvasSide, number>>;   // each side's own focus page (the caller's is `focus`)
}

export function toFree(entries: [string, CanvasEntry][], need: number, focus: number, side: CanvasSide = 'a', o: FreeOptions = {}): string[] {
  if (need <= 0) return [];
  const karar3 = o.odak !== undefined;
  const odak = o.odak ?? side;
  const page = (s: CanvasSide) => s === side ? focus : karar3 ? o.sayfalar?.[s] : undefined;
  const far = (e: CanvasEntry) => { const f = page(sideOf(e)); return f === undefined ? Infinity : Math.abs(e.page - f); };
  const step = (e: CanvasEntry): number => {
    const odakta = sideOf(e) === odak;
    if (!e.visible) return (e.kind === 'detay' ? 0 : 2) + (odakta ? 1 : 0);   // (a)…(d)
    return karar3 && e.kind === 'detay' && !odakta && side === odak ? 4 : -1;   // (e) / never
  };
  const off = entries.map(([k, e]) => ({ k, e, s: step(e) })).filter(x => x.s >= 0)
    .sort((a, b) => a.s - b.s || (far(a.e) === far(b.e) ? 0 : far(b.e) > far(a.e) ? 1 : -1));
  const out: string[] = [];
  for (const { k, e } of off) {
    if (need <= 0) break;
    out.push(k);
    need -= e.px;
  }
  return out;
}

// What a new canvas may have, with `used` pixels already taken.
export function allowance(used: number, limits: Limits): number {
  return Math.max(0, Math.min(limits.perCanvas, limits.total - used));
}

// The visible zoomed pages share what is left, in proportion to what each would like.
export function shareBudget(available: number, wants: number[]): number[] {
  const sum = wants.reduce((a, b) => a + b, 0);
  if (sum <= available) return wants.slice();
  const k = Math.max(0, available) / sum;
  return wants.map(w => Math.floor(w * k));
}

// D2-1: what a reader side tells the budget (the ?olcum=1 "Bellek" tab and the sharp part coming back).
export interface BudgetSide {
  yakinlasmaAcik: boolean;     // zoom works on this side (A: always; B: !kapali.yakinlasma, the flag of ikiKitapBayrak.ts)
  acik(): boolean;             // the side's reader is open
  yakinlik(): number;          // its zoom (1 = 100 %)
  odak(): 'a' | 'b';           // the side in focus (the same for both: the reader manager's)
  netlestir(): void;           // there may be room again: draw the visible pages sharp (if zoomed)
}

export interface BellekTarafDurumu {
  taraf: CanvasSide;
  tuval: number; px: number;          // canvases (page + sharp parts) and their pixels
  gorunur: number;                    // of them on screen
  odakta: boolean;
  birakilan: { ana: number; detay: number };   // freed by the budget since the start / the last reset
  yakinlik: number | null;            // null: no reader / closed
  bekliyor: boolean;                  // its sharp part waits for room (blurry for now)
}

export interface BellekDurumu { tuval: number; px: number; tepe: number; tavan: number; tuvalTavani: number; taraflar: BellekTarafDurumu[] }

// The budget the reader uses (registered by its sides), for the ?olcum=1 box.
let izlenen: CanvasBudget | null = null;
export const izlenenButce = (): CanvasBudget | null => izlenen;

export class CanvasBudget {
  private items = new Map<string, CanvasEntry & { free: () => void }>();
  // D2-1: the sides' focus pages (the distance of KARAR 3c/3d), counters for the "Bellek" tab, sides waiting for room
  private odakSayfa: Partial<Record<CanvasSide, number>> = {};
  private taraflar = new Map<'a' | 'b', BudgetSide>();
  private bekleyen = new Set<CanvasSide>();
  private birakilan = new Map<CanvasSide, { ana: number; detay: number }>();
  private enCok = 0;

  constructor(public limits: Limits, private onChange: (count: number, px: number) => void = () => {}) {}

  get used(): number {
    let s = 0;
    for (const e of this.items.values()) s += e.px;
    return s;
  }

  // D2-1: side given → only that side's
  usedBy(kind: CanvasKind, side?: CanvasSide): number {
    let s = 0;
    for (const e of this.items.values()) if (e.kind === kind && (side === undefined || sideOf(e) === side)) s += e.px;
    return s;
  }

  get count(): number { return this.items.size; }

  // D1-1: what the budget holds now (copies; the dev hook's state, the tests)
  get keys(): string[] { return [...this.items.keys()]; }
  entries(): [string, CanvasEntry][] { return [...this.items].map(([k, { free: _f, ...e }]) => [k, e]); }

  // free(): called when the budget needs the room; it must release the canvas and call delete(key).
  set(key: string, e: CanvasEntry, free: () => void): void {
    this.items.set(key, { ...e, free });
    this.enCok = Math.max(this.enCok, this.used);
    this.changed();
  }

  // D2-1: a canvas of one side went away → a side whose sharp part waits for room (not the same side) tries again
  delete(key: string): void {
    const e = this.items.get(key);
    if (!this.items.delete(key)) return;
    this.changed();
    if (this.bekleyen.size) this.uyandir(sideOf(e!));
  }

  clear(): void {
    this.items.clear();
    this.changed();
  }

  // Only the side's own entries: its page numbers say nothing about the other side's.
  // D2-1: focus (optional) = the side's focus page, kept for the distance of the other side's room (KARAR 3c/3d).
  markVisible(side: CanvasSide, isVisible: (page: number) => boolean, focus?: number): void {
    if (focus !== undefined) this.odakSayfa[side] = focus;
    for (const e of this.items.values()) if (sideOf(e) === side) e.visible = isVisible(e.page);
  }

  // Free off-screen canvases until `need` more pixels fit under the total (the caller's side measures the distance;
  // D2-1: the order between the sides is KARAR 3's, the focus from the registered sides, else the caller).
  makeRoom(need: number, focus: number, side: CanvasSide = 'a'): void {
    this.odakSayfa[side] = focus;
    const over = this.used + need - this.limits.total;
    if (!(over > 0)) return;   // also NaN / -Infinity (no total on a desktop): nothing to free
    const secenek = this.ikiTaraf() ? { odak: this.odak(side), sayfalar: this.odakSayfa } : {};   // else the order of before
    for (const key of toFree(this.entries(), over, focus, side, secenek)) {
      const e = this.items.get(key);
      if (!e) continue;
      const s = sideOf(e), n = this.birakilan.get(s) ?? { ana: 0, detay: 0 };
      n[e.kind]++;
      this.birakilan.set(s, n);
      if (e.visible) this.bekleyen.add(s);   // (e): its sharp part comes back when there is room / it is touched
      e.free();
    }
  }

  // Pixels a new canvas for `page` may have (≤ want). Visible pages make room first; an off-screen
  // page gets nothing (0) when less than MIN_SHARE of what it wants is left.
  reserve(want: number, visible: boolean, focus: number, side: CanvasSide = 'a'): number {
    const w = Math.min(want, this.limits.perCanvas);
    if (visible) this.makeRoom(w, focus, side);
    const cap = Math.min(w, allowance(this.used, this.limits));
    if (!visible && cap < w * MIN_SHARE) return 0;
    return cap;
  }

  // ---- D2-1: two sides zoomed (KARAR 3.4) ----

  // KARAR 3 (focus first, step e, waiting for room) only with two sides AND zoom on in B (D2-1, karar 8): B registered,
  // its reader open and its own kapali.yakinlasma off (the flag; tests: bKapali). Otherwise the order of before exactly:
  // the unlocked address and one book (also on a touch device), the locked address with B closed or B at 100 %.
  ikiTaraf(): boolean {
    const a = this.taraflar.get('a'), b = this.taraflar.get('b');
    return !!a && !!b && b.acik() && b.yakinlasmaAcik && a.yakinlasmaAcik;
  }

  // The side in focus: what the registered sides say (two sides, KARAR 3); else the caller (the order of before).
  odak(side: CanvasSide): CanvasSide {
    if (!this.ikiTaraf()) return side;
    for (const t of this.taraflar.values()) return t.odak();
    return side;
  }

  // A reader side joins (its sharp parts come back through netlestir). Returns the leave function.
  tarafKaydet(side: 'a' | 'b', t: BudgetSide): () => void {
    this.taraflar.set(side, t);
    izlenen = this;
    return () => { if (this.taraflar.get(side) === t) { this.taraflar.delete(side); this.bekleyen.delete(side); } };
  }

  // The pixels the visible sharp parts of `side` may share: the total minus every page canvas and minus the other
  // sides' sharp parts (which the focused side may already have taken back with makeRoom, step e).
  detayPayi(side: CanvasSide): number {
    return this.limits.total - this.usedBy('ana') - (this.usedBy('detay') - this.usedBy('detay', side));
  }

  // Its sharp parts got less than they wanted (not the focused side): they are drawn again when another side frees room.
  bekle(side: CanvasSide): void { if (this.ikiTaraf() && this.odak(side) !== side) this.bekleyen.add(side); }
  bekliyor(side: CanvasSide): boolean { return this.bekleyen.has(side); }

  private uyandir(from: CanvasSide): void {
    for (const s of [...this.bekleyen]) {
      if (s === from) continue;
      const t = s === 'a' || s === 'b' ? this.taraflar.get(s) : undefined;
      if (!t) continue;
      this.bekleyen.delete(s);
      t.netlestir();
    }
  }

  // The ?olcum=1 "Bellek" tab: the total, the peak and each side
  durum(): BellekDurumu {
    const sides: CanvasSide[] = ['a', 'b'];
    for (const e of this.items.values()) if (!sides.includes(sideOf(e))) sides.push(sideOf(e));
    const taraflar = sides.filter(s => s === 'a' || this.taraflar.has(s as 'b') || [...this.items.values()].some(e => sideOf(e) === s)).map(s => {
      const es = [...this.items.values()].filter(e => sideOf(e) === s);
      const t = s === 'a' || s === 'b' ? this.taraflar.get(s) : undefined;
      return {
        taraf: s, tuval: es.length, px: es.reduce((x, e) => x + e.px, 0), gorunur: es.filter(e => e.visible).length,
        odakta: this.odakGoster() === s, birakilan: { ...(this.birakilan.get(s) ?? { ana: 0, detay: 0 }) },
        yakinlik: t?.acik() ? t.yakinlik() : null, bekliyor: this.bekleyen.has(s),
      };
    });
    return { tuval: this.items.size, px: this.used, tepe: this.enCok, tavan: this.limits.total, tuvalTavani: this.limits.perCanvas, taraflar };
  }

  // The "Bellek" tab's focus mark: the reader manager's focus (also when the order is the one of before)
  private odakGoster(): CanvasSide {
    for (const t of this.taraflar.values()) return t.odak();
    return 'a';
  }

  sayaclariSifirla(): void {
    this.birakilan.clear();
    this.enCok = this.used;
  }

  private changed(): void {
    this.onChange(this.items.size, this.used);
  }
}
