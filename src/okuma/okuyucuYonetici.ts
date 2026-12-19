import type { OkuyucuServis } from './okuyucuServis';

// D2-0 (slice 2, KARAR 6): a side's limits, feature by feature (was one `kisitli` flag in slice 1).
// true = the feature is off on that side. B takes its values from ikiKitapBayrak.ts (all true today = slice 1);
// A has none (nothing off). Each part writes its feature while the flag is still off and turns it on in its tests;
// the merging Claude turns the flag on.
export interface TarafKapali {
  kalem: boolean;       // the pen button, pen mode, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y (D2-2 P5)
  arama: boolean;       // the reader's search button and Ctrl/Cmd+F (D2-2 P5)
  yakinlasma: boolean;  // zoom: the side stays at 100 % (D2-1 P4)
  driveYaz: boolean;    // the Drive-writing buttons: photo, file, read handwriting, add page, trash, contents edit (D2-2 P6)
}

export interface TarafSecenek {
  ad: 'a' | 'b';
  sonek: '' | 'B';
  kalemTercihAnahtari: 'defter.kalem' | 'defter.kalem.b';
  boyut(): { w: number; h: number };
  yanYana(): boolean;
  // D2-0, B only (K131): what stays hidden / off; A: absent
  kapali?: Readonly<TarafKapali>;
  boyuttaYakiniKoru?: boolean;
}

export interface YonetilenTaraf {
  isOkuyucuOpen(): boolean;
  keydown(e: KeyboardEvent): void;
  resize(): void;
  kitapId?(): string | undefined;
}

// A popover's resize subscription: returns the unsubscribe function.
export type BoyutDinle = (f: () => void) => () => void;

// D2-2 (9d): the focused line between the books (.ik-cizgi, ortaCizgi.ts) owns the arrow keys of its axis, as a
// WAI-ARIA separator does (aria-orientation vertical: ← →, horizontal: ↑ ↓), when no modifier is held. The manager
// leaves those to it (no page turn); every other key, and the other axis, still reaches the reader.
function cizgininTusu(e: KeyboardEvent): boolean {
  const h = e.target as { className?: unknown; hidden?: boolean; getAttribute?(ad: string): string | null } | null;
  if (!h || typeof h.className !== 'string' || !h.className.split(/\s+/).includes('ik-cizgi') || h.hidden) return false;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  return h.getAttribute?.('aria-orientation') === 'horizontal'
    ? e.key === 'ArrowUp' || e.key === 'ArrowDown'
    : e.key === 'ArrowLeft' || e.key === 'ArrowRight';
}

// One keyboard/resize route. A is the fallback until a reader has been touched.
export class OkuyucuYonetici {
  odak: 'a' | 'b' | null = null;
  private bagli = false;
  ikinciyiKapat?: () => boolean;
  anaKapanacak?: () => void;
  bIcindekilerTus?: (e: KeyboardEvent) => void;

  kayitYazilsin = (ad: 'a' | 'b', kitapId: string): boolean => {
    const other = this.taraflar[ad === 'a' ? 'b' : 'a'];
    return !other?.isOkuyucuOpen() || other.kitapId?.() !== kitapId || (this.odak ?? 'a') === ad;
  };
  // Popovers subscribe in their original construction order. Their callbacks run
  // after the reader's resize handler, through the same single window listener.
  private readonly boyutDinleyicileri = new Set<() => void>();

  constructor(readonly taraflar: { a: YonetilenTaraf; b?: YonetilenTaraf }, private readonly servis: Pick<OkuyucuServis, 'sonTarafKapandi'>) {}

  get boyutAboneSayisi(): number { return this.boyutDinleyicileri.size; }

  boyutDinle: BoyutDinle = f => {
    this.boyutDinleyicileri.add(f);
    return () => { this.boyutDinleyicileri.delete(f); };
  };

  odakla = (ad: 'a' | 'b'): void => { if (this.taraflar[ad]) this.odak = ad; };
  private hedef = (): YonetilenTaraf => (this.odak && this.taraflar[this.odak]) || this.taraflar.a;
  keydown = (e: KeyboardEvent): void => {
    if (cizgininTusu(e)) return;   // D2-2 (9d): the line's own listener (after this one) moves it
    if (this.odak === 'b' && !this.taraflar.b?.isOkuyucuOpen() && this.bIcindekilerTus) this.bIcindekilerTus(e);
    else this.hedef().keydown(e);
  };
  // D1-1: the focused side, then the other side if its reader is open (side by side both change), then the
  // subscribers in registration order. With A only: as before.
  resize = (): void => {
    const h = this.hedef();
    h.resize();
    for (const t of [this.taraflar.a, this.taraflar.b]) if (t && t !== h && t.isOkuyucuOpen()) t.resize();
    for (const f of [...this.boyutDinleyicileri]) f();
  };

  // B opened / closed: the same path as a window resize (none comes, the window stayed the same)
  yerlesimDegisti = (): void => { this.resize(); };

  // Called after the closing side marks itself closed; the service keeps the
  // original flush → request → model → file names order in one place.
  kapandi = (): void => {
    this.servis.sonTarafKapandi(!Object.values(this.taraflar).some(t => t.isOkuyucuOpen()));
  };

  bagla = (): void => {
    if (this.bagli) return;
    this.bagli = true;
    window.addEventListener('keydown', this.keydown, true);
    window.addEventListener('resize', this.resize);
  };

  dispose = (): void => {
    this.boyutDinleyicileri.clear();
    if (!this.bagli) return;
    window.removeEventListener('keydown', this.keydown, true);
    window.removeEventListener('resize', this.resize);
    this.bagli = false;
  };
}
