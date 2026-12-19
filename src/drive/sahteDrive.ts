import type { JsonDrive } from './jsonDegistir';
import type { ReadingDrive } from './okumaKaydi';
import type { DosyaDurumu, PdfDrive, RevisionPage, UploadResult } from './pdfYazici';
import type { KilitYoneticisi } from './yazimSirasi';

// TEST HARNESS ONLY (D2-1 P1, the Drive scenarios V1-V16 of the two-books plan). Never imported by the app: the build
// has no trace of it (checked in the D2-1 P1 report). Only `import type` above, so loading it starts nothing.
// - A Drive in memory: JSON files (kitap.json, kitaplik.json) and binary files (PDF) with modifiedTime and
//   headRevisionId; every write is a new version with a new, later modifiedTime (virtual clock).
// - Every call takes `gecikme` ms (setTimeout: the tests use vi.useFakeTimers) and is logged with its device.
//   A read sees, and a write changes, the file as it is when the call arrives (after the delay).
// - Rules for one call (matched by operation / file / device; the nth matching call, default the next one):
//   hataVer (it fails), araya (another device writes right after it), kapi (it waits until opened).
// - cevrimdisi = true: every call fails like fetch offline (TypeError).
// - Adapters: readingDrive / jsonDrive / pdfDrive (the interfaces the app's writers take), one per device / tab.
// - SahteKilitler: Web Locks across simulated tabs (FIFO per name, ifAvailable); a closed tab gives its locks back.

export type SahteIslem = 'modifiedTime' | 'read' | 'write' | 'durum' | 'listRevisions' | 'headRevisionId' | 'keepRevision' | 'upload';

export interface SahteCagri {
  islem: SahteIslem;
  dosya: string;
  cihaz: string;
  basla: number;            // Date.now() when called
  bitis?: number;           // when it arrived (and was answered)
  sonuc?: 'tamam' | 'hata';
}

export interface SahteKosul {
  islem?: SahteIslem;
  dosya?: string;
  cihaz?: string;
  kacinci?: number;         // the nth matching call from now (default 1: the next one)
}

interface SahteDosya {
  json?: unknown;
  bayt?: Uint8Array;
  modifiedTime: string;
  headRevisionId: string;
  canEdit: boolean;
  trashed: boolean;
  revizyonlar: { id: string; keepForever?: boolean }[];
}

type KuralTuru = 'hata' | 'araya' | 'kapi';
interface Kural {
  tur: KuralTuru;
  kosul: SahteKosul;
  gorulen: number;
  hata?: () => unknown;
  degistir?: (json: any) => void;
  bekle?: Promise<void>;
}

export type SahteGecikme = number | ((islem: SahteIslem, dosya: string, cihaz: string) => number);

const T0 = Date.UTC(2026, 11, 18, 9, 0, 0);
const kopya = <T>(v: T): T => v === undefined ? v : structuredClone(v);

export class SahteDrive {
  readonly gunluk: SahteCagri[] = [];
  cevrimdisi = false;
  gecikme: SahteGecikme;
  private readonly dosyalar = new Map<string, SahteDosya>();
  private kurallar: Kural[] = [];
  private surum = 0;

  constructor(s: { gecikme?: SahteGecikme } = {}) {
    this.gecikme = s.gecikme ?? 0;
  }

  // ---- the files ----

  ekle(id: string, json: unknown): this {
    const v = this.yeniSurum();
    this.dosyalar.set(id, { json: kopya(json), ...v, canEdit: true, trashed: false, revizyonlar: [{ id: v.headRevisionId }] });
    return this;
  }

  ekleBayt(id: string, bayt: Uint8Array): this {
    const v = this.yeniSurum();
    this.dosyalar.set(id, { bayt: bayt.slice(), ...v, canEdit: true, trashed: false, revizyonlar: [{ id: v.headRevisionId }] });
    return this;
  }

  icerik(id: string): any { return kopya(this.dosya(id).json); }
  bayt(id: string): Uint8Array { return this.dosya(id).bayt!.slice(); }
  modifiedTime(id: string): string { return this.dosya(id).modifiedTime; }
  ayarla(id: string, s: { canEdit?: boolean; trashed?: boolean }): void { Object.assign(this.dosya(id), s); }

  // another device writes the JSON file now (a new version)
  baskaCihaz(id: string, degistir: (json: any) => void): void {
    const f = this.dosya(id);
    const json = kopya(f.json);
    degistir(json);
    this.yaz(f, { json });
    this.gunluk.push({ islem: 'write', dosya: id, cihaz: 'baska-cihaz', basla: Date.now(), bitis: Date.now(), sonuc: 'tamam' });
  }

  // ---- rules for one call ----

  hataVer(kosul: SahteKosul, hata: unknown | (() => unknown)): void {
    this.kurallar.push({ tur: 'hata', kosul, gorulen: 0, hata: typeof hata === 'function' ? hata as () => unknown : () => hata });
  }

  araya(kosul: SahteKosul, degistir: (json: any) => void): void {
    this.kurallar.push({ tur: 'araya', kosul, gorulen: 0, degistir });
  }

  // the matching call waits (before its delay) until ac(); never opened = a request that never arrives
  kapi(kosul: SahteKosul): { ac(): void } {
    let ac!: () => void;
    const bekle = new Promise<void>(r => { ac = r; });
    this.kurallar.push({ tur: 'kapi', kosul, gorulen: 0, bekle });
    return { ac };
  }

  cagrilar(islem?: SahteIslem, dosya?: string): SahteCagri[] {
    return this.gunluk.filter(c => (!islem || c.islem === islem) && (!dosya || c.dosya === dosya));
  }

  // ---- the adapters ----

  readingDrive(cihaz = 'bu'): ReadingDrive {
    return {
      modifiedTime: f => this.cagri('modifiedTime', f, cihaz, d => d.modifiedTime),
      read: f => this.cagri('read', f, cihaz, d => kopya(d.json)),
      write: (f, json) => this.cagri('write', f, cihaz, d => { this.yaz(d, { json: kopya(json) }); })
    };
  }

  jsonDrive(cihaz = 'bu'): JsonDrive {
    return {
      degisimZamani: id => this.cagri('modifiedTime', id, cihaz, d => d.modifiedTime),
      jsonOku: id => this.cagri('read', id, cihaz, d => kopya(d.json)),
      jsonYaz: (id, obj) => this.cagri('write', id, cihaz, d => { this.yaz(d, { json: kopya(obj) }); })
    };
  }

  pdfDrive(cihaz = 'bu'): PdfDrive {
    const yukle = (id: string, bytes: Uint8Array) => this.cagri('upload', id, cihaz, (d): UploadResult => {
      this.yaz(d, { bayt: bytes.slice() });
      return { id, modifiedTime: d.modifiedTime, headRevisionId: d.headRevisionId };
    });
    return {
      durum: id => this.cagri('durum', id, cihaz, (d): DosyaDurumu => ({ canEdit: d.canEdit, modifiedTime: d.modifiedTime, headRevisionId: d.headRevisionId, trashed: d.trashed })),
      listRevisions: id => this.cagri('listRevisions', id, cihaz, (d): RevisionPage => ({ revisions: d.revizyonlar.map(r => ({ ...r })) })),
      headRevisionId: id => this.cagri('headRevisionId', id, cihaz, d => d.headRevisionId),
      keepRevision: (id, rev) => this.cagri('keepRevision', id, cihaz, d => {
        const r = d.revizyonlar.find(x => x.id === rev);
        if (r) r.keepForever = true;
      }),
      modifiedTime: id => this.cagri('modifiedTime', id, cihaz, d => d.modifiedTime),
      uploadMedia: (id, bytes) => yukle(id, bytes),
      uploadResumable: (id, bytes) => yukle(id, bytes)
    };
  }

  // ---- inside ----

  private dosya(id: string): SahteDosya {
    const f = this.dosyalar.get(id);
    if (!f) throw new Error(`sahteDrive: no file ${id}`);
    return f;
  }

  private yeniSurum(): { modifiedTime: string; headRevisionId: string } {
    this.surum++;
    return { modifiedTime: new Date(T0 + this.surum * 1000).toISOString(), headRevisionId: `rev-${this.surum}` };
  }

  private yaz(f: SahteDosya, icerik: { json?: unknown; bayt?: Uint8Array }): void {
    const v = this.yeniSurum();
    if ('json' in icerik) f.json = icerik.json;
    if (icerik.bayt) f.bayt = icerik.bayt;
    f.modifiedTime = v.modifiedTime;
    f.headRevisionId = v.headRevisionId;
    f.revizyonlar.push({ id: v.headRevisionId });
  }

  // every rule of this kind that matches the call counts it; those at their nth call fire (and are gone)
  private eslesen(tur: KuralTuru, c: SahteCagri): Kural[] {
    const out: Kural[] = [];
    for (const k of this.kurallar) {
      if (k.tur !== tur) continue;
      const { islem, dosya, cihaz } = k.kosul;
      if ((islem && islem !== c.islem) || (dosya && dosya !== c.dosya) || (cihaz && cihaz !== c.cihaz)) continue;
      if (++k.gorulen === (k.kosul.kacinci ?? 1)) out.push(k);
    }
    this.kurallar = this.kurallar.filter(k => !out.includes(k));
    return out;
  }

  private async cagri<T>(islem: SahteIslem, dosya: string, cihaz: string, uygula: (d: SahteDosya) => T): Promise<T> {
    const c: SahteCagri = { islem, dosya, cihaz, basla: Date.now() };
    this.gunluk.push(c);
    const kapilar = this.eslesen('kapi', c);
    const [hata] = this.eslesen('hata', c);
    const araya = this.eslesen('araya', c);
    for (const k of kapilar) await k.bekle;
    const g = typeof this.gecikme === 'function' ? this.gecikme(islem, dosya, cihaz) : this.gecikme;
    if (g > 0) await new Promise(r => setTimeout(r, g));
    c.bitis = Date.now();
    try {
      if (this.cevrimdisi) throw new TypeError('Failed to fetch');
      if (hata) throw hata.hata!();
      const sonuc = uygula(this.dosya(dosya));
      c.sonuc = 'tamam';
      for (const k of araya) this.baskaCihaz(dosya, k.degistir!);
      return sonuc;
    } catch (e) {
      c.sonuc = 'hata';
      throw e;
    }
  }
}

// ---- Web Locks across simulated tabs ----

export interface SahteSekme extends KilitYoneticisi {
  readonly ad: string;
  kapat(): void;            // the tab closes: its locks are given back, its waiting requests are gone
}

interface Istek { sekme: string; ad: string; cb: (lock: unknown) => Promise<unknown>; coz: (v: unknown) => void; red: (e: unknown) => void }

export class SahteKilitler {
  readonly verilen: string[] = [];                     // "<tab>:<lock name>" in the order granted
  private readonly tutan = new Map<string, Istek>();   // lock name → the request holding it
  private readonly bekleyen = new Map<string, Istek[]>();
  private readonly kapali = new Set<string>();

  sekme(ad: string): SahteSekme {
    const self = this;
    function request<R>(name: string, a: { ifAvailable?: boolean } | ((lock: unknown) => Promise<R>), b?: (lock: unknown) => Promise<R>): Promise<R> {
      const secenek = typeof a === 'function' ? {} : a;
      const cb = (typeof a === 'function' ? a : b!) as (lock: unknown) => Promise<unknown>;
      return self.iste(ad, name, secenek, cb) as Promise<R>;
    }
    return { ad, request, kapat: () => this.kapat(ad) };
  }

  tutuyor(name: string): string | null { return this.tutan.get(name)?.sekme ?? null; }

  private iste(sekme: string, name: string, s: { ifAvailable?: boolean }, cb: (lock: unknown) => Promise<unknown>): Promise<unknown> {
    if (this.kapali.has(sekme)) return new Promise(() => {});   // a closed tab runs nothing
    if (s.ifAvailable && (this.tutan.has(name) || this.bekleyen.get(name)?.length)) return Promise.resolve().then(() => cb(null));
    return new Promise((coz, red) => {
      const list = this.bekleyen.get(name) ?? [];
      list.push({ sekme, ad: name, cb, coz, red });
      this.bekleyen.set(name, list);
      queueMicrotask(() => this.ver(name));
    });
  }

  private ver(name: string): void {
    if (this.tutan.has(name)) return;
    const r = this.bekleyen.get(name)?.shift();
    if (!r) return;
    this.tutan.set(name, r);
    this.verilen.push(`${r.sekme}:${name}`);
    const birak = () => { if (this.tutan.get(name) === r) { this.tutan.delete(name); this.ver(name); } };
    Promise.resolve().then(() => r.cb({ name, mode: 'exclusive' })).then(v => { birak(); r.coz(v); }, e => { birak(); r.red(e); });
  }

  private kapat(sekme: string): void {
    this.kapali.add(sekme);
    for (const [name, list] of this.bekleyen) this.bekleyen.set(name, list.filter(r => r.sekme !== sekme));
    for (const [name, r] of [...this.tutan]) if (r.sekme === sekme) { this.tutan.delete(name); this.ver(name); }
  }
}
