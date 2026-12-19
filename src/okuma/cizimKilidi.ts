// Two books, slice 2: one pen movement at a time (KARAR 4 / KARAR 2.8; D2-0 contract, body: D2-2 P5).
// While a stroke or an eraser drag goes on in one side, the other side's pen input is ignored: its pointerdown
// asks `al` and gets false. The lock is one per page (both readers share it): `cizimKilidi` below.
// D2-2 P5: the lock remembers the side drawing and the pointer of its movement. The same side may always take it
// again (a new movement, even if an old one never told its end): only the OTHER side is refused. It is given back
// when the movement ends or is cancelled (kalemModu.ts: pointerup / pointercancel / cancel / dispose); a side that
// is refused while the holder draws nothing any more takes it over (OkuyucuTaraf.ts, kilitAl). With one reader
// (no B, or B's pen off) nobody else asks: always yes, as before.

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

// A new lock (tests make their own; the page uses the one below).
export function cizimKilidiYap(): CizimKilidi {
  let sahibi: CizimTarafi | null = null;
  let isaretci: number | null = null;   // the pointer of the movement holding it
  return {
    al(taraf, pointerId) {
      if (sahibi !== null && sahibi !== taraf) return false;
      sahibi = taraf;
      isaretci = pointerId;
      return true;
    },
    birak(taraf, pointerId) {
      // another side's end, or an old movement's late end (the side took it again with another pointer): nothing
      if (sahibi !== taraf || (pointerId !== undefined && pointerId !== isaretci)) return;
      sahibi = null;
      isaretci = null;
    },
    serbest: taraf => sahibi === null || sahibi === taraf,
    get sahibi() { return sahibi; },
  };
}

// The page's one lock, for both sides.
export const cizimKilidi: CizimKilidi = cizimKilidiYap();
