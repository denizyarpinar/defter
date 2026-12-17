import type { OkuyucuServis } from './okuyucuServis';

export interface TarafSecenek {
  ad: 'a' | 'b';
  sonek: '' | 'B';
  kalemTercihAnahtari: 'defter.kalem' | 'defter.kalem.b';
  boyut(): { w: number; h: number };
  yanYana(): boolean;
  // D1-1, B only: pen, search, zoom and the Drive-writing buttons stay hidden / off (K131); A: absent
  kisitli?: boolean;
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
