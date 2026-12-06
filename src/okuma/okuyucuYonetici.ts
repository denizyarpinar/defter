import type { OkuyucuServis } from './okuyucuServis';

export interface TarafSecenek {
  ad: 'a' | 'b';
  sonek: '' | 'B';
  kalemTercihAnahtari: 'defter.kalem' | 'defter.kalem.b';
  boyut(): { w: number; h: number };
  yanYana(): boolean;
}

export interface YonetilenTaraf {
  isOkuyucuOpen(): boolean;
  keydown(e: KeyboardEvent): void;
  resize(): void;
}

// Popovers subscribe in their original construction order. Their callbacks run
// after the reader's resize handler, through the same single window listener.
const boyutDinleyicileri = new Set<() => void>();
export function okuyucuBoyutDinle(f: () => void): () => void {
  boyutDinleyicileri.add(f);
  return () => { boyutDinleyicileri.delete(f); };
}

// One keyboard/resize route. A is the fallback until a reader has been touched.
export class OkuyucuYonetici {
  odak: 'a' | 'b' | null = null;
  private bagli = false;

  constructor(readonly taraflar: { a: YonetilenTaraf; b?: YonetilenTaraf }, private readonly servis: Pick<OkuyucuServis, 'sonTarafKapandi'>) {}

  odakla = (ad: 'a' | 'b'): void => { if (this.taraflar[ad]) this.odak = ad; };
  private hedef = (): YonetilenTaraf => (this.odak && this.taraflar[this.odak]) || this.taraflar.a;
  keydown = (e: KeyboardEvent): void => { this.hedef().keydown(e); };
  resize = (): void => {
    this.hedef().resize();
    for (const f of [...boyutDinleyicileri]) f();
  };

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
    if (!this.bagli) return;
    window.removeEventListener('keydown', this.keydown, true);
    window.removeEventListener('resize', this.resize);
    this.bagli = false;
  };
}
