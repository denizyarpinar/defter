import { t } from '../dil';
import type { ReadingPatch } from '../model/okumaYamasi';

// KARAR 12 (D2-1 P1): the reading state's patches (ribbon, topic status, last opened) also wait ON THE DEVICE until
// Drive has them: offline, a page closed during a write, a session that ran out (V6, V7, V13). One book also gains.
// - Rows, oldest first: { no, dosya: kitap.json's id, kitap: the book's id, yama: one change }. ReadingSaver adds one
//   row per change, writes all rows of a file together with its memory patch (in the file's write queue) and then
//   deletes exactly the rows it read. A row added meanwhile (this or another tab) stays for the next write.
// - A row is sent only while the book's kitap.json id is still the same (another account / another library on this
//   device: its rows stay, untouched).
// - Drive's format does not change: the rows are only ReadingPatch, applied as before (model/okumaYamasi.ts).
// - IndexedDB "defter-okuma", store "yamalar": its own database, like the pen's "defter-kalem" (4.8a). The other
//   databases and their versions are not touched; a new store in one of them would need its version raised by its
//   owner, and two modules opening one database with different versions block each other.
// - Without IndexedDB (private tab, quota, old browser) nothing rejects: ok = false, the patches stay in memory only
//   (as before KARAR 12) and `okumaKuyrugu.depoYok` is told once.

export interface OkumaSatiri {
  no?: number;              // given by the store (oldest first)
  dosya: string;            // kitap.json's Drive id
  kitap: string;            // the book's id (its folder)
  yama: ReadingPatch;
  zaman: string;            // ISO time of the change
}

export interface OkumaKuyrugu {
  readonly ok: boolean;     // false: the last use failed (nothing is kept on the device)
  ekle(s: OkumaSatiri): Promise<void>;
  oku(dosya?: string): Promise<OkumaSatiri[]>;   // all rows (or one file's), oldest first
  sil(nolar: number[]): Promise<void>;
  yolTasi(dosya: string, eski: string, yeni: string): Promise<void>;   // a topic moved (task 6.6): its rows follow
}

// ---- what is told (shown in a later stage: the toast / the "Yazım" tab) ----

export type OkumaKuyruguAsama = 'bekliyor' | 'yaziliyor' | 'yazildi' | 'depoYok';
export interface OkumaKuyruguDurumu {
  asama: OkumaKuyruguAsama;
  n?: number;               // 'bekliyor': books with rows waiting on the device
  zaman: number;
}

type Dinleyici = (d: OkumaKuyruguDurumu) => void;
const dinleyiciler = new Set<Dinleyici>();

export function okumaKuyruguDinle(f: Dinleyici): () => void {
  dinleyiciler.add(f);
  return () => { dinleyiciler.delete(f); };
}

export function okumaKuyruguBildir(d: OkumaKuyruguDurumu): void {
  for (const f of [...dinleyiciler]) {
    try { f(d); } catch (e) { console.warn('okumaKuyrugu listener failed', e); }
  }
}

export function okumaKuyruguMetni(d: OkumaKuyruguDurumu): string {
  switch (d.asama) {
    case 'bekliyor': return t('okumaKuyrugu.bekliyor', { n: d.n ?? 1 });
    case 'yaziliyor': return t('okumaKuyrugu.yaziliyor');
    case 'yazildi': return t('okumaKuyrugu.yazildi');
    case 'depoYok': return t('okumaKuyrugu.depoYok');
  }
}

// ---- a topic moved: its key in a patch (ReadingSaver.yolTasi did this on the memory patch, task 6.6) ----

// true: the patch changed (in place)
export function yamaYolTasi(p: ReadingPatch, eski: string, yeni: string): boolean {
  let degisti = false;
  if (p.konular?.[eski]) { p.konular[yeni] = p.konular[eski]; delete p.konular[eski]; degisti = true; }
  if (p.kurdele && 'konu' in p.kurdele && p.kurdele.konu === eski) { p.kurdele.konu = yeni; degisti = true; }
  return degisti;
}

// ---- in memory (the tests; the same rules as the IndexedDB one) ----

export class BellekOkumaKuyrugu implements OkumaKuyrugu {
  ok = true;
  private satirlar: OkumaSatiri[] = [];
  private sonNo = 0;

  async ekle(s: OkumaSatiri): Promise<void> {
    this.satirlar.push({ ...structuredClone(s), no: ++this.sonNo });
  }

  async oku(dosya?: string): Promise<OkumaSatiri[]> {
    return structuredClone(this.satirlar.filter(s => dosya === undefined || s.dosya === dosya));
  }

  async sil(nolar: number[]): Promise<void> {
    const sil = new Set(nolar);
    this.satirlar = this.satirlar.filter(s => !sil.has(s.no!));
  }

  async yolTasi(dosya: string, eski: string, yeni: string): Promise<void> {
    for (const s of this.satirlar) if (s.dosya === dosya) yamaYolTasi(s.yama, eski, yeni);
  }
}

// ---- IndexedDB ----

const DB_ADI = 'defter-okuma';
const STORE = 'yamalar';

const tamam = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error);
});

const sirali = (l: OkumaSatiri[]) => [...l].sort((a, b) => (a.no ?? 0) - (b.no ?? 0));

export class IdbOkumaKuyrugu implements OkumaKuyrugu {
  ok = true;
  private db: Promise<IDBDatabase> | null = null;
  private bildirildi = false;
  private readonly ad: string;

  constructor(ad = DB_ADI) {
    this.ad = ad;
  }

  private ac(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available');
      const r = indexedDB.open(this.ad, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'no', autoIncrement: true }); };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); this.db = null; };   // a newer page wants a newer version
        resolve(db);
      };
      r.onerror = () => reject(r.error);
    });
    this.db.catch(() => { this.db = null; });
    return this.db;
  }

  // One transaction; `fn` makes its requests (and sets the value); a failure gives `yedek` and ok = false.
  private async islem<T>(mode: IDBTransactionMode, yedek: T, fn: (s: IDBObjectStore, deger: (v: T) => void) => void): Promise<T> {
    try {
      const tx = (await this.ac()).transaction(STORE, mode);
      let sonuc = yedek;
      fn(tx.objectStore(STORE), v => { sonuc = v; });
      await tamam(tx);
      this.ok = true;
      return sonuc;
    } catch (e) {
      this.ok = false;
      if (!this.bildirildi) {
        this.bildirildi = true;
        if (typeof indexedDB !== 'undefined') console.warn('Reading state: the device store failed (IndexedDB).', e);
        okumaKuyruguBildir({ asama: 'depoYok', zaman: Date.now() });
      }
      return yedek;
    }
  }

  async ekle(s: OkumaSatiri): Promise<void> {
    const { no: _no, ...satir } = s;
    await this.islem('readwrite', undefined, st => { st.add(satir); });
  }

  async oku(dosya?: string): Promise<OkumaSatiri[]> {
    const hepsi = await this.islem<OkumaSatiri[]>('readonly', [], (st, deger) => {
      const r = st.getAll();
      r.onsuccess = () => deger(r.result as OkumaSatiri[]);
    });
    return sirali(hepsi.filter(s => dosya === undefined || s.dosya === dosya));
  }

  async sil(nolar: number[]): Promise<void> {
    if (!nolar.length) return;
    await this.islem('readwrite', undefined, st => { for (const no of nolar) st.delete(no); });
  }

  async yolTasi(dosya: string, eski: string, yeni: string): Promise<void> {
    await this.islem('readwrite', undefined, st => {
      const r = st.getAll();
      r.onsuccess = () => {
        for (const s of r.result as OkumaSatiri[]) if (s.dosya === dosya && yamaYolTasi(s.yama, eski, yeni)) st.put(s);
      };
    });
  }
}

let tek: IdbOkumaKuyrugu | null = null;

// The page's one device store (ReadingSaver's default)
export const okumaKuyrugu = (): OkumaKuyrugu => tek ??= new IdbOkumaKuyrugu();
