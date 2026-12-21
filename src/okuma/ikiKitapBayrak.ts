import type { TarafKapali } from './okuyucuYonetici';

// Two books, slice 2 (D2-0, KARAR 6): the ONE place where reader B's limits are set. Only the merging Claude
// changes a value here, as the last step of a stage's merge: D2-1 → `yakinlasma: false`; D2-2 → `driveYaz`,
// `kalem`, `arama: false`. The parts never touch this file; they write their feature behind the flag and turn it
// on in their own tests with `bKapali({ ozellik: false })`.
// Since the D2-2 merge nothing is off in B: pen, search, zoom and the Drive-writing buttons work as in A.
// Turning a feature off again = `true` here (B hides that button / key, as slice 1's `kisitli: true` did).
// The single-book reader never reads it: A has no `kapali`, Okuyucu.ts uses `driveYaz` only behind the lock
// (on by default, off with ?ikiKitap=0), and the two-sided pen paths need an open B (OkuyucuTaraf `ikiKalem`).

export const B_KAPALI: Readonly<TarafKapali> = Object.freeze({
  kalem: false,
  arama: false,
  yakinlasma: false,
  driveYaz: false,
});

// B's limits: the flag, or (tests) the flag with some features turned on / off. Always a new frozen object.
export function bKapali(degis: Partial<TarafKapali> = {}): Readonly<TarafKapali> {
  return Object.freeze({ ...B_KAPALI, ...degis });
}
