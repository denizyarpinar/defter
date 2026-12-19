import { t } from '../dil';

// Two books, slice 2: ONE write queue per Drive file id (KARAR 3; D2-0 contract, body: D2-1 P1).
// Every writer of kitap.json / kitaplik.json (ReadingSaver.writeOne, jsonDegistir and its users) runs its
// "read the latest → change → write" job through `yazimSirasi(fileId, job)`, so two writers of the same file never
// overlap (the lost change of KARAR R3).
// - Web Locks (`navigator.locks`, lock 'defter-yazim:<file id>') when the browser has them: the queue is across the
//   tabs / windows of this browser (V14). A closed tab gives its lock back by itself.
// - Else (or when the lock request itself fails before the job started) a promise chain per file in this tab; an idle
//   file's job starts at once (today's timing).
// - A job's error goes back to its caller only: the next job still runs.
// - D08 (read the latest, modifiedTime changed → again) stays inside the job (jsonDegistir, ReadingSaver.writeOne).
// Each step is told to the listeners as a `YazimDurumu` (the ?olcum=1 "Yazım" tab, D2-2 P6; okuyucuServis's
// `yazimDurumu` event): 'sirada' (it has to wait), 'basladi' (with the wait), 'deneme' (one more try, told by the job),
// 'bitti' (result and time).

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
  hata?: string;                         // the error's message (sonuc 'hata' / 'cakisma' / 'cevrimdisi')
  sira?: 'sekmeler' | 'sekme';           // Web Locks across tabs, or this tab only
  zaman: number;                         // Date.now() of the step
}

export interface YazimSecenek<T = unknown> {
  ad?: string;                                             // the name for YazimDurumu.ad
  sonuc?: (deger: T) => YazimSonucu;                       // a job that resolved (default 'yazildi')
  hataSonucu?: (hata: unknown) => YazimSonucu | undefined; // a job that failed (default / undefined: 'hata')
  deneme?: () => number | undefined;                       // the tries the job used (D08), read when it ends
}

export type YazimSirasiFn = <T>(fileId: string, is: () => Promise<T>, secenek?: YazimSecenek<T>) => Promise<T>;

// The part of the Web Locks API used here (navigator.locks; the tests give a fake, drive/sahteDrive.ts)
export interface KilitYoneticisi {
  request<R>(name: string, callback: (lock: unknown) => Promise<R>): Promise<R>;
  request<R>(name: string, options: { ifAvailable?: boolean }, callback: (lock: unknown) => Promise<R>): Promise<R>;
}

export interface YazimOrtami {
  // undefined: navigator.locks when the browser has it (looked up at every call); null: this tab only
  kilitler?: KilitYoneticisi | null | (() => KilitYoneticisi | null | undefined);
  saat?: () => number;                   // default Date.now
}

export const KILIT_ONEKI = 'defter-yazim:';

function tarayiciKilitleri(): KilitYoneticisi | null {
  const locks = (globalThis as { navigator?: { locks?: unknown } }).navigator?.locks as Partial<KilitYoneticisi> | undefined;
  return locks && typeof locks.request === 'function' ? locks as KilitYoneticisi : null;
}

const mesaj = (e: unknown) => e instanceof Error ? e.message : String(e);

// A queue of its own (one page; the tests make one per simulated tab). The app uses `yazimSirasi` below.
export function yazimSirasiYap(ortam: YazimOrtami = {}): YazimSirasiFn {
  const zincir = new Map<string, Promise<void>>();   // this tab: the last job of each file
  const saat = ortam.saat ?? (() => Date.now());
  const kilitBul = (): KilitYoneticisi | null => {
    const k = ortam.kilitler;
    if (k === undefined) return tarayiciKilitleri();
    return typeof k === 'function' ? k() ?? null : k;
  };

  return function sira<T>(fileId: string, is: () => Promise<T>, secenek: YazimSecenek<T> = {}): Promise<T> {
    const istendi = saat();
    const temel = (tur: 'sekmeler' | 'sekme') => ({ dosya: fileId, ...(secenek.ad ? { ad: secenek.ad } : {}), sira: tur });
    let basladiMi = false;

    const calistir = async (tur: 'sekmeler' | 'sekme'): Promise<T> => {
      basladiMi = true;
      const basla = saat();
      yazimBildir({ ...temel(tur), asama: 'basladi', bekleme: basla - istendi, zaman: basla });
      const bitti = (sonuc: YazimSonucu, hata?: unknown) => {
        const son = saat(), deneme = secenek.deneme?.();
        yazimBildir({
          ...temel(tur), asama: 'bitti', sonuc, sure: son - basla, zaman: son,
          ...(deneme ? { deneme } : {}), ...(hata !== undefined ? { hata: mesaj(hata) } : {})
        });
      };
      try {
        const deger = await is();
        bitti(secenek.sonuc?.(deger) ?? 'yazildi');
        return deger;
      } catch (e) {
        bitti(secenek.hataSonucu?.(e) ?? 'hata', e);
        throw e;
      }
    };

    // this tab only: after the file's last job, whatever that gave
    const zincirle = (): Promise<T> => {
      const onceki = zincir.get(fileId);
      let p: Promise<T>;
      if (!onceki) p = calistir('sekme');   // idle: at once
      else {
        yazimBildir({ ...temel('sekme'), asama: 'sirada', zaman: saat() });
        p = onceki.then(() => calistir('sekme'));
      }
      const kuyruk = p.then(() => {}, () => {});
      zincir.set(fileId, kuyruk);
      void kuyruk.then(() => { if (zincir.get(fileId) === kuyruk) zincir.delete(fileId); });
      return p;
    };

    const kilitler = kilitBul();
    if (!kilitler) return zincirle();
    const ad = KILIT_ONEKI + fileId;
    type Hemen = { var: true; deger: T } | { var: false };
    let p: Promise<T>;
    try {
      // free now → the job runs in this grant; taken (another job, maybe in another tab) → 'sirada', then in line
      p = kilitler.request<Hemen>(ad, { ifAvailable: true }, async lock => lock ? { var: true, deger: await calistir('sekmeler') } : { var: false })
        .then(r => {
          if (r.var) return r.deger;
          yazimBildir({ ...temel('sekmeler'), asama: 'sirada', zaman: saat() });
          return kilitler.request<T>(ad, () => calistir('sekmeler'));
        });
    } catch (e) {
      p = Promise.reject(e);
    }
    // the lock itself failed (e.g. SecurityError) before the job ran: this tab's queue
    return p.catch(e => { if (!basladiMi) return zincirle(); throw e; });
  };
}

const varsayilan = yazimSirasiYap();

// Runs `is` for the file `fileId` after the file's earlier jobs (this tab, and other tabs with Web Locks) and gives
// back what it gives back.
export function yazimSirasi<T>(fileId: string, is: () => Promise<T>, secenek?: YazimSecenek<T>): Promise<T> {
  return varsayilan(fileId, is, secenek);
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
    try { f(d); } catch (e) { console.warn('yazimDurumu listener failed', e); }
  }
}

// The user's text of a step, if it has one (shown in a later stage): waiting in line, or changed on every try.
export function yazimMetni(d: YazimDurumu): string | undefined {
  if (d.asama === 'sirada') return t('yazim.sirada');
  if (d.asama === 'bitti' && d.sonuc === 'cakisma') return t('yazim.cakisma', { dosya: d.ad ?? d.dosya });
  return undefined;
}
