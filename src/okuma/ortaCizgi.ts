import type { IkiKitapDuzeni } from './ikiKitap';
import type { BoyutDinle } from './okuyucuYonetici';

// Two books, slice 2: the line between the two books (D2-0 binding point (a); body: D2-1 P2).
// Okuyucu.ts calls ortaCizgiKur(kabuk, yonetici) once, in ikiKitapKur (locked address only), right after the shell
// is bound. It gets the real objects (IkiKitapKabugu, OkuyucuYonetici); the two interfaces below are only what the
// body is expected to need, so P2 may widen them in this file with any member those objects already have.
// P2 (KARAR 5, 11): drag (live only the CSS size, one resize on release), limits 30 % – 70 %, double tap 50 %,
// ←/→ (top / bottom: ↑/↓) 5 % steps, role="separator" (dil: iki.cizgi.*), the ratio kept on the device and across
// a rotation; the mini library panel follows the ratio. B shown / hidden reaches it through boyutDinle (the shell
// calls yonetici.yerlesimDegisti → resize → the subscribers).
// D2-0: an empty body. No element, class, style or listener is added; the returned function does nothing.

export interface OrtaCizgiKabugu {
  readonly acik: boolean;                 // B on screen
  readonly gecis: boolean;                // B's opening animation running
  readonly kok: HTMLElement | null;       // #readerB (null until B is first built)
  duzen(): IkiKitapDuzeni | null;         // 'yan' left / right, 'ust' top / bottom, null: no room (phone)
}

export interface OrtaCizgiYoneticisi {
  boyutDinle: BoyutDinle;                 // the one resize route (also B shown / hidden)
  yerlesimDegisti(): void;                // after a ratio change on release: one relayout of both sides
}

// Returns the undo (Okuyucu.ts keeps the line for the page's life; tests call it).
export function ortaCizgiKur(_kabuk: OrtaCizgiKabugu, _yonetici: OrtaCizgiYoneticisi): () => void {
  return () => {};
}
