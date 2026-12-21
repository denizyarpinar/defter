import type { BookPage } from './kitapSayfalari';

export interface DosyaDegisikligi {
  id: string;
  eski?: string;
  surum: string;
  tur: 'sayfaEkle' | 'sayfaSil' | 'geriKoy' | 'yapistir' | 'yapistirGeriAl' | 'sonaEkle' | 'cop';
  indeks?: number; // zero based, in the PDF, not the combined reader list
  adet: number;   // signed page-count change; zero for paste/trash
  toplam?: number;
  taraf: 'a' | 'b';
}

// Rebuild the changed file, including insertions/removals in its middle. Keep the
// reader's own content anchor, never the initiating reader's destination.
export function dosyaListesi(pages: readonly BookPage[], v: DosyaDegisikligi, current: number): { pages: BookPage[]; at: number; delta: number } {
  const sample = pages.find(p => p.dosyaId === v.id && p.pdfSayfa);
  if (!sample || v.toplam === undefined) return { pages: [...pages], at: current, delta: 0 };
  const old = pages[current];
  let number = old?.pdfSayfa;
  if (old?.dosyaId === v.id && number && v.indeks !== undefined) {
    const index = number - 1;
    if (v.adet > 0 && index >= v.indeks) number += v.adet;
    if (v.adet < 0 && index >= v.indeks) number = Math.max(v.indeks + 1, number + v.adet);
    number = Math.max(1, Math.min(number, v.toplam));
  }
  const result: BookPage[] = [];
  let added = false, removed = 0;
  for (const p of pages) {
    if (p.dosyaId !== v.id) { result.push({ ...p }); continue; }
    removed++;
    if (added) continue;
    added = true;
    for (let n = 1; n <= v.toplam; n++) result.push({ ...sample, pdfSayfa: n, modifiedTime: v.surum });
  }
  const at = old ? result.findIndex(p => p.dosyaId === old.dosyaId && p.pdfSayfa === number && p.ad === old.ad) : -1;
  return { pages: result, at: at < 0 ? Math.min(current, Math.max(0, result.length - 1)) : at, delta: v.toplam - removed };
}

// 4b: a key (`id@modifiedTime`) is refused only when this session itself replaced that version with one whose
// pages moved (eskiler: OkuyucuServis.eskiAnahtarlar), or the file went to the trash. It does not rely on
// latestVersion being current: a version that came from Drive (another device, a new listing) was never
// replaced here, so it stays writable as on one reader. Versions are opaque: set membership, no date ordering.
export function anahtarGuncel(key: string, eskiler: ReadonlySet<string>, trashed: ReadonlySet<string>): boolean {
  return !eskiler.has(key) && !trashed.has(key.slice(0, key.lastIndexOf('@')));
}
