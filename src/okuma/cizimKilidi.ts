// Two books, slice 2: one pen movement at a time (KARAR 4 / KARAR 2.8; D2-0 contract, body: D2-2 P5).
// While a stroke or an eraser drag goes on in one side, the other side's pen input is ignored: its pointerdown
// asks `al` and gets false. The lock is one per page (both readers share it): `cizimKilidi` below.
// D2-0: always free. `al` always says true and remembers nothing, `serbest` is always true, `sahibi` always null.

export type CizimTarafi = 'a' | 'b';

export interface CizimKilidi {
  // A stroke / eraser drag wants to start on this side with this pointer: true = it may draw.
  al(taraf: CizimTarafi, pointerId: number): boolean;
  // The movement ended or was cancelled (pointerup / pointercancel / pen off / the side closed).
  // No pointer: whatever the side holds.
  birak(taraf: CizimTarafi, pointerId?: number): void;
  // May this side's pen input start now (no other side in the middle of a movement)?
  serbest(taraf: CizimTarafi): boolean;
  // The side drawing now; null: nobody.
  readonly sahibi: CizimTarafi | null;
}

// A new lock (tests; P5 may keep the same factory for its body).
export function cizimKilidiYap(): CizimKilidi {
  return {
    al: () => true,
    birak: () => {},
    serbest: () => true,
    get sahibi() { return null; },
  };
}

// The page's one lock, for both sides.
export const cizimKilidi: CizimKilidi = cizimKilidiYap();
