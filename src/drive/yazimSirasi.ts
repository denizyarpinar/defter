// Two books, slice 2: ONE write queue per Drive file id (KARAR 3; D2-0 contract, body: D2-1 P1).
// Every writer of kitap.json / kitaplik.json (ReadingSaver.writeOne, jsonDegistir and its users) runs its
// "read the latest → change → write" job through `yazimSirasi(fileId, job)`, so two writers of the same file never
// overlap (the lost change of KARAR R3). P1: Web Locks (`navigator.locks`, across tabs) when the browser has them,
// else a queue in this tab; D08 (read the latest, modifiedTime changed → again, at most 3) stays inside the job.
// Each step is told to the listeners as a `YazimDurumu` (the ?olcum=1 "Yazım" tab, D2-2 P6; okuyucuServis's
// `yazimDurumu` event).
// D2-0: today's behaviour. The job runs at once, with no queue and no lock; its result / error comes back unchanged;
// nothing is told (no call of yazimBildir). Nobody has to call it yet; a call changes nothing.

export type YazimSonucu =
  | 'yazildi'      // written
  | 'degismedi'    // the change changed nothing: nothing written
  | 'cakisma'      // changed elsewhere on every try (D08's last try): not written
  | 'hata'         // failed (network, Drive, a broken file)
  | 'cevrimdisi';  // offline: kept on the device, written when back online (KARAR 12)

export interface YazimDurumu {
  dosya: string;                         // the Drive file id
  ad?: string;                           // what it is, for the tab ("<book>/kitap.json", "kitaplik.json")
  asama: 'sirada' | 'basladi' | 'deneme' | 'bitti';   // waiting / the job started / one more try (D08) / done
  bekleme?: number;                      // ms waited in the queue before the job started
  deneme?: number;                       // the try (1 … 3)
  sonuc?: YazimSonucu;                   // with asama 'bitti'
  sure?: number;                         // ms the job took (with 'bitti')
  hata?: string;                         // the error's message (sonuc 'hata')
  sira?: 'sekmeler' | 'sekme';           // Web Locks across tabs, or this tab only
  zaman: number;                         // Date.now() of the step
}

export interface YazimSecenek {
  ad?: string;                           // the name for YazimDurumu.ad
}

// Runs `is` for the file `fileId` and gives back what it gives back. D2-0: at once (no queue).
export function yazimSirasi<T>(_fileId: string, is: () => Promise<T>, _secenek?: YazimSecenek): Promise<T> {
  return is();
}

type YazimDinleyici = (d: YazimDurumu) => void;
const dinleyiciler = new Set<YazimDinleyici>();

// Subscribe to the steps of every write; returns the unsubscribe.
export function yazimDinle(f: YazimDinleyici): () => void {
  dinleyiciler.add(f);
  return () => { dinleyiciler.delete(f); };
}

// Tell the listeners one step (the queue's body and jsonDegistir's tries, P1). A listener's error stays with it.
export function yazimBildir(d: YazimDurumu): void {
  for (const f of [...dinleyiciler]) {
    try { f(d); } catch (e) { console.warn('yazimDurumu dinleyicisi hata verdi', e); }
  }
}
