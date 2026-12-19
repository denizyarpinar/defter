import type { TarafKapali } from './okuyucuYonetici';

// Two books, slice 2 (D2-0, KARAR 6): the ONE place where reader B's limits are set. Only the merging Claude
// changes a value here, as the last step of a stage's merge: D2-1 → `yakinlasma: false`; D2-2 → `driveYaz`,
// `kalem`, `arama: false`. The parts never touch this file; they write their feature behind the flag and turn it
// on in their own tests with `bKapali({ ozellik: false })`.
// Today everything is off in B, exactly as slice 1's `kisitli: true` (pen, search, zoom, Drive-writing buttons).

export const B_KAPALI: Readonly<TarafKapali> = Object.freeze({
  kalem: true,
  arama: true,
  yakinlasma: false,
  driveYaz: true,
});

// B's limits: the flag, or (tests) the flag with some features turned on / off. Always a new frozen object.
export function bKapali(degis: Partial<TarafKapali> = {}): Readonly<TarafKapali> {
  return Object.freeze({ ...B_KAPALI, ...degis });
}
