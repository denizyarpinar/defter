import { drivePdfApi } from '../drive/pdfYazici';
import { yazimDinle, type YazimDurumu } from '../drive/yazimSirasi';
import { rememberedUser } from '../drive/auth';
import type { DriveLocation } from '../drive/driveLibrary';
import type { BekleyenFoto, YeniKayitGirdisi } from '../defter/bekleyenFotoKayit';
import { IdbPendingStore } from '../kalem/bekleyenDepo';
import type { PendingRecord } from '../kalem/bekleyenFark';
import { PendingSaver } from '../kalem/bekleyenKayit';
import { fileIdOf, PenModel, versionOf } from '../kalem/cizimModeli';
import { anahtarGuncel, type DosyaDegisikligi } from './dosyaDegisti';
import { cizimKilidi } from './cizimKilidi';
import { DriveUploader, type UploadDeps, type UploaderHooks, type UploadStatus } from '../kalem/pdfKayit';
import { FotoEkleyici, type FotoEkleyiciBaglam } from '../defter/fotoEkleme';
import type { BosSayfaBilgisi } from '../defter/bosSayfa';
import type { TemizTercih } from '../elYazisi/temizGorunum';
import type { TemizYazici } from '../elYazisi/temizSayfa';
import type { DriveOcrKaynak } from '../ocr/okuyucuOcrKaynak';
import type { DosyaCopIstegi } from '../ui/copAkisi';
import { setCanvasStats } from '../ui/tani';
import { CanvasBudget, deviceLimits } from './canvasButcesi';
import type { BookPage } from './kitapSayfalari';
import type { TopicMaterials } from './konuKesfi';
import type { SayfaIsiBaglami } from './Okuyucu';
import { getPdf } from './pdfOnbellek';
import type { TemizSahte } from './temizSahte';
import type { TemizBildirim, TemizYaziOkuyucu } from './temizYaziOkuyucu';

// Two books, step A2 (KARAR 1.1, "servis" rows): what every reader side shares, in ONE object: the pen model,
// the device records and the Drive queue, the canvas budget (one side yet; per side in step A4), the versions
// written, the page-job files, the photo adder, the summary-addition sets, the topic / page caches, main.ts's
// hooks, the handwriting record and clean-view loaders. Okuyucu.ts uses them through `okuyucuServis()`; it builds
// the service once, at the place the old module-level values were made, with its callbacks (kancalar).
// Behaviour is the same as before the move: the same objects, made in the same order, the same listeners.

export interface Prepared { pages: BookPage[]; ratios: number[] }

// The topic / page caches, one per page like the service (also servis.topicCache / servis.pageCache: the same maps).
// Module-level so that Okuyucu.ts names them as before (okuyucuKonuKlasoru.test.ts runs its functions with a stand-in).
export const topicCache = new Map<string, Promise<TopicMaterials | null>>();   // surum 2: folder|klasor → materials
export const pageCache = new Map<string, Prepared>();                          // surum 2: file id + version → its pages

// The reader's callbacks (today the one reader; step A4: the sides' manager)
export interface OkuyucuServisKancalari {
  dosyaVar?: (id: string) => boolean;
  araclariYenile?: () => void;
  pendingSnapshot: (fileId: string) => PendingRecord | null;    // PendingSaver: the file's record now
  kayitYazildi: (fileId: string, has: boolean) => void;          // PendingSaver: a record written / removed
  yukleme: UploaderHooks;                                         // DriveUploader: record, done, status
  foto: () => FotoEkleyiciBaglam;                                 // FotoEkleyici's context (made once, with the service)
  yer: () => DriveLocation | null;                                // where the Drive library is (initOkuyucu)
  ocrYenilendi: (fileId: string) => void;                         // a handwriting record on Drive differed from the device copy
  temiz: {                                                        // the clean view's reader (temizYaziBagla.ts)
    sahte: () => TemizSahte | null;
    boyut: (p: BookPage) => Promise<{ width: number; height: number }>;
    tercih: () => TemizTercih;
    degisti: (b: TemizBildirim) => void;
  };
}

// Events for the sides (step A4 subscribes; in A2 nobody does, so emitting does nothing)
export interface OkuyucuOlaylari {
  dosyaSurumu: { id: string; eski: string; yeni: string };   // an upload moved a file to a new version
  dosyaDegisti: DosyaDegisikligi;
  kalemDegisti: { id: string; taraf?: 'a' | 'b' };                // a file's strokes changed
  kayitDurumu: UploadStatus;                                  // the uploader's status
  // D2-0 (slice 2): one step of a kitap.json / kitaplik.json write through drive/yazimSirasi.ts (file, waiting in
  // the queue, try, result). Told by the queue's body (D2-1 P1), shown by ?olcum=1's "Yazım" tab (D2-2 P6).
  // Today nobody tells it, so nothing is emitted.
  yazimDurumu: YazimDurumu;
}
type Dinleyici<K extends keyof OkuyucuOlaylari> = (v: OkuyucuOlaylari[K]) => void | Promise<void>;

// D2 senkron: the longest a PDF writer waits for the other reader to show the new version (then it lets go)
export const DOSYA_DEGISTI_BEKLEME_MS = 15000;

export class OkuyucuServis {
  // Task 3.7: all page canvases together stay under the device's limit (canvasButcesi.ts)
  readonly budget = new CanvasBudget(deviceLimits(navigator.maxTouchPoints || 0), setCanvasStats);

  // Task 4.6: the pen model lives while the reader is open (also across tabs / topics)
  // D2 senkron (two books, the same file): the pen model refuses a key whose file is being written (4a, a lock
  // for every side), that this session replaced with a version whose pages moved (4b, eskiAnahtarlar) or that
  // went to the trash. A version opened from Drive is never refused for being "not the latest" (KALDI-1).
  readonly coptekiDosyalar = new Set<string>();
  readonly eskiAnahtarlar = new Set<string>();   // `id@modifiedTime` replaced by this session's own page change
  readonly penModel = new PenModel(undefined, key => cizimKilidi.dosyaSerbest(fileIdOf(key)) && anahtarGuncel(key, this.eskiAnahtarlar, this.coptekiDosyalar));

  // Task 4.8a: strokes not saved to Drive stay on the device (one net difference per file) and come back
  // when the file loads again (also in reading mode, also in the sample library).
  readonly pendingStore = new IdbPendingStore();
  readonly pendingIds = new Set<string>();   // file ids with a record on the device
  saver!: PendingSaver;
  readonly erasedFiles = new Set<string>();  // the files the eraser drag going on touched
  restoreTold = -1;                          // the session the "restored" toast was shown in
  storeWarned = false;

  // Task 4.8b: upload to Drive. When: pen off, another material / topic, reader closed, 30 s after the last
  // change, "Kaydet", a file with a record from before opens, back online. Never on pagehide (keepalive
  // limit): the record stays on the device.
  readonly uploadDeps: UploadDeps = {
    drive: drivePdfApi,
    bytes: async (id, mt, bilgi) => new Uint8Array(await getPdf(id, mt, bilgi)),   // same version cached → no download; bilgi: ?olcum=1
  };
  uploader!: DriveUploader;
  saveState: UploadStatus = { tur: 'bos' };
  lastSaveToast = '';

  // Task 5.8f: adding the photos (fotoEkleme.ts) with the pen's queue and caches (sayfaEklemeOrtami)
  photoAdder!: FotoEkleyici;

  // Task 6.EK-2: the summary addition band
  readonly ekEklendi = new Set<string>();   // islemIds added this session
  readonly ekSonra = new Set<string>();     // "Sonra" while this topic is open (asked again when it opens again)

  // Task 5.8g: the newest version of each file this session wrote or created (its bytes are in the PDF cache)
  readonly latestVersion = new Map<string, string>();

  // D2 senkron 4b: this session wrote version `yeni` of file `id` and its pages moved (a page job, pages at the
  // end): every version of it known now (the latest written one, `bilinen`: the readers' pages, the pen
  // model's keys) is retired, without an await, so no old view can write into it any more. Only `yeni` is current.
  surumIlerledi(id: string, yeni: string, bilinen: Iterable<string | null | undefined> = []): void {
    for (const v of [this.latestVersion.get(id), ...bilinen, ...this.penModel.fileKeys(id).map(versionOf)]) {
      if (v && v !== yeni) this.eskiAnahtarlar.add(`${id}@${v}`);
    }
    this.latestVersion.set(id, yeni);
  }

  // D2 senkron: the readers follow a file change (dosyaDegisti); the PDF writer waits for them, holding the
  // file's lock (4a), at most DOSYA_DEGISTI_BEKLEME_MS. A reader whose preparation never comes back (pdf.js
  // sizes hanging) stays on its old view; its keys are retired (4b), so it cannot write onto wrong pages.
  // A reader's error is told here: the writer and the other reader go on.
  async dosyaDegistiYay(v: DosyaDegisikligi): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sure = new Promise<boolean>(r => { timer = setTimeout(() => r(false), DOSYA_DEGISTI_BEKLEME_MS); });
    const yayin = this.yay('dosyaDegisti', v).then(() => true, e => { console.warn('Okuyucu dosya değişikliğini izleyemedi.', e); return true; });
    try { return await Promise.race([yayin, sure]); }
    finally { clearTimeout(timer); }
  }

  // Task 6.S-4: page jobs
  sayfaIsiBaglami: SayfaIsiBaglami | null = null;   // main.ts (setSayfaIsi)
  readonly sayfaIsiDosyalari = new Set<string>();   // files with a job going
  readonly bosBilgi = new Map<string, Promise<BosSayfaBilgisi>>();   // file key → can it be written, its blank pages (pdf-lib)
  surduruluyor = false;                             // the jobs left on the device are being finished

  // file key → its name (for the undo toast when the file is not open now)
  readonly penFileNames = new Map<string, string>();

  // The pages and their sizes stay in memory while the same book is on the desk (the module's two maps, below).
  readonly topicCache = topicCache;
  readonly pageCache = pageCache;

  // main.ts's hooks (setKlasorAcma, setDosyaCop)
  // Task 6.K6a: whether a missing Uebungen / Oedevler may be made (a signed-in Drive context and a root loaded)
  klasorAcma: () => { kokId: string } | null = () => null;
  // Task 6.K6b: whether the open file may go to the trash, and the dialog (ui/copAkisi.ts)
  dosyaCop: { acik: () => boolean; iste: (d: DosyaCopIstegi) => void } | null = null;

  // Task 6.4c-3: the read handwriting for the search (6.4c-4: for everyone in a Drive library; loaded on the first search)
  // 6.4e-2: also the clean view's matches; its memory stays when the reader closes (fingerprints per version, the
  // record KAYIT_OMRU_MS), it goes only on sign-out (okuyucuOturumKapandi)
  ocrKaynak: Promise<DriveOcrKaynak> | null = null;
  ocrKaynakHazir: DriveOcrKaynak | null = null;   // the loaded one (the ?olcum=1 line)
  // Task 6.4e-2: clean handwriting in front of the read photo pages (temizYaziOkuyucu.ts, loaded lazily in a Drive library)
  temiz: TemizYaziOkuyucu<TemizYazici> | null = null;
  temizYukleme: Promise<TemizYaziOkuyucu<TemizYazici> | null> | null = null;
  temizAtlasIzi: () => { nereden: string; ms: number } | null = () => null;   // task 6.4e-2b (?olcum=1)

  private readonly olaylar = new Map<keyof OkuyucuOlaylari, Set<Dinleyici<keyof OkuyucuOlaylari>>>();
  private bagli = false;

  private k!: OkuyucuServisKancalari;
  private readonly taraflar = new Map<'a' | 'b', OkuyucuServisKancalari>();
  private readonly fotoBaglamlari = new Map<'a' | 'b', FotoEkleyiciBaglam>();
  private readonly fotoSahipleri = new Map<string, 'a' | 'b'>();
  private fotoBaslatan: 'a' | 'b' = 'a';
  private fotoCalisan: 'a' | 'b' = 'a';
  private readonly temizTaraflari = new Map<string, Pick<OkuyucuServis, 'temiz' | 'temizYukleme' | 'temizAtlasIzi'>>();

  constructor(k?: OkuyucuServisKancalari) {
    if (k) this.kur(k);
  }

  private kur(k: OkuyucuServisKancalari): void {
    this.k = k;
    this.saver = new PendingSaver(this.pendingStore, k.pendingSnapshot, k.kayitYazildi);
    this.uploader = new DriveUploader(this.uploadDeps, k.yukleme);
    this.photoAdder = new FotoEkleyici(k.foto());
  }

  tarafKaydet(ad: 'a' | 'b', k: OkuyucuServisKancalari): void {
    this.taraflar.set(ad, k);
    this.fotoBaglamlari.set(ad, k.foto());
    if (this.k) return;
    const hepsi = () => [...this.taraflar.values()];
    const dosyaTarafi = (id: string) => hepsi().find(t => t.dosyaVar?.(id)) ?? k;
    this.kur({
      ...k,
      pendingSnapshot: id => hepsi().map(t => t.pendingSnapshot(id)).find(Boolean) ?? null,
      kayitYazildi: (id, has) => { for (const t of hepsi()) t.kayitYazildi(id, has); },
      yukleme: {
        record: id => dosyaTarafi(id).yukleme.record(id),
        done: u => dosyaTarafi(u.fileId).yukleme.done(u),
        status: (s, id) => {
          const sahibi = id ? dosyaTarafi(id) : k;
          sahibi.yukleme.status(s, id);
          for (const t of hepsi()) if (t !== sahibi) t.araclariYenile?.();
        },
      },
      foto: () => this.fotoKancalari(),
      ocrYenilendi: id => { for (const t of hepsi()) t.ocrYenilendi(id); },
    });
  }

  // Capture the creating/retrying side by operation id, before any asynchronous
  // work. The queue stays shared; completion keeps its origin even after focus moves.
  fotoBaslat(ad: 'a' | 'b', g: YeniKayitGirdisi, basildi?: number): Promise<BekleyenFoto> {
    const onceki = this.fotoBaslatan;
    this.fotoBaslatan = ad;
    try { return this.photoAdder.baslat(g, basildi); }
    finally { this.fotoBaslatan = onceki; }
  }

  fotoSirayaKoy(ad: 'a' | 'b', k: BekleyenFoto): boolean {
    this.fotoSahipleri.set(k.islemId, ad);
    return this.photoAdder.sirayaKoy(k);
  }

  private fotoKancalari(): FotoEkleyiciBaglam {
    const ilk = this.fotoBaglamlari.values().next().value!;
    const baglam = (ad: 'a' | 'b') => this.fotoBaglamlari.get(ad) ?? ilk;
    const sahip = (k: BekleyenFoto) => baglam(this.fotoSahipleri.get(k.islemId) ?? 'a');
    return {
      ...ilk,
      depo: {
        kaydet: k => { this.fotoSahipleri.set(k.islemId, this.fotoBaslatan); return ilk.depo.kaydet(k); },
        durumGuncelle: (id, f) => {
          this.fotoCalisan = this.fotoSahipleri.get(id) ?? 'a';
          return baglam(this.fotoCalisan).depo.durumGuncelle(id, f);
        },
        sil: id => baglam(this.fotoSahipleri.get(id) ?? 'a').depo.sil(id),
      },
      ortam: () => baglam(this.fotoCalisan).ortam(),
      ui: {
        durum: m => { for (const b of this.fotoBaglamlari.values()) b.ui.durum(m); },
        basari: (k, m, r) => sahip(k).ui.basari(k, m, r),
        hata: (k, m) => sahip(k).ui.hata(k, m),
      },
      bitti: (k, r) => {
        const b = sahip(k);
        this.fotoSahipleri.delete(k.islemId);
        return b.bitti?.(k, r);
      },
    };
  }

  tarafBirak(ad: 'a' | 'b'): void {
    this.taraflar.delete(ad);
    this.fotoBaglamlari.delete(ad);
    this.temizTaraflari.get(ad)?.temiz?.bosalt();
    this.temizTaraflari.delete(ad);
  }

  temizTarafi(ad: 'a' | 'b'): Pick<OkuyucuServis, 'temiz' | 'temizYukleme' | 'temizAtlasIzi'> {
    if (ad === 'a') return this;
    let t = this.temizTaraflari.get(ad);
    if (!t) {
      t = { temiz: null, temizYukleme: null, temizAtlasIzi: () => null };
      this.temizTaraflari.set(ad, t);
    }
    return t;
  }

  sonTarafKapandi(son: boolean): void {
    const dirty = this.penModel.dirtyFileIds();
    void this.saver.flush();
    void this.uploader.request(dirty);
    if (son) {
      this.penModel.clear();
      this.penFileNames.clear();
    }
  }

  readonly hesapAl = (): string | null => rememberedUser()?.email || null;

  readonly ocrKaynakAl = (): Promise<DriveOcrKaynak> => {
    if (!this.ocrKaynak) {
      this.ocrKaynak = import('../ocr/okuyucuOcrKaynak').then(m => this.ocrKaynakHazir = m.driveOcrKaynak(this.k.yer, { hesap: this.hesapAl, yenilendi: this.k.ocrYenilendi }));
      this.ocrKaynak.catch(e => { this.ocrKaynak = null; console.warn('El yazısı kayıtları yüklenemedi.', e); });
    }
    return this.ocrKaynak;
  };

  readonly temizAl = (ad: 'a' | 'b' = 'a'): Promise<TemizYaziOkuyucu<TemizYazici> | null> => {
    const taraf = this.temizTarafi(ad);
    const k = this.taraflar.get(ad) ?? this.k;
    taraf.temizYukleme ??= import('./temizYaziBagla').then(m => {
      const s = k.temiz.sahte();
      const t = m.temizYaziKur({
        kaynak: this.ocrKaynakAl,
        boyut: k.temiz.boyut,
        tercih: k.temiz.tercih(),
        degisti: k.temiz.degisti,
        atlas: { kok: () => k.yer()?.rootId ?? null, hesap: this.hesapAl },   // task 6.4e-2b
        ...(s ? { eslesmeler: s.eslesmeler, yazici: s.yazici } : {}),
      });
      taraf.temizAtlasIzi = () => m.atlasIzi;
      taraf.temiz = t;
      return t;
    }, e => { taraf.temizYukleme = null; console.warn('Temiz yazı yüklenemedi; sayfalar orijinal gösteriliyor.', e); return null; });
    return taraf.temizYukleme;
  };

  // The page-wide listeners, bound once (initOkuyucu). The page hides / closes: what changed is written at once
  // (no 300 ms wait); back online: the reader uploads (cevrimici), the page jobs left go on (sayfaIsleri).
  // D2-2b (from D2-2 P6 "9e"): measured in Chromium, an IndexedDB write that starts in pagehide / visibilitychange
  // is lost when the same tab goes to another address or reloads; one that starts in beforeunload is kept. So the
  // pen's device record is written in beforeunload too, one book or two (pagehide / hidden stay for Safari and for
  // leaving the app). A second flush on the same leave writes nothing (nothing changed since the first).
  dinleyicileriBagla(o: { cevrimici: () => void; sayfaIsleri: () => void }): void {
    if (this.bagli) return;
    this.bagli = true;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void this.saver.flush(); });
    addEventListener('pagehide', () => { void this.saver.flush(); });   // no upload here (task 4.8b)
    addEventListener('beforeunload', () => { void this.saver.flush(); });   // nor here; main.ts's warning is its own listener
    addEventListener('online', () => { o.cevrimici(); });
    addEventListener('online', () => { o.sayfaIsleri(); });
    // D2-0: the write queue's steps become the `yazimDurumu` event (no DOM listener; nothing tells a step yet)
    yazimDinle(d => this.yay('yazimDurumu', d));
  }

  abone<K extends keyof OkuyucuOlaylari>(ad: K, f: Dinleyici<K>): () => void {
    let set = this.olaylar.get(ad);
    if (!set) { set = new Set(); this.olaylar.set(ad, set); }
    set.add(f as Dinleyici<keyof OkuyucuOlaylari>);
    return () => { set.delete(f as Dinleyici<keyof OkuyucuOlaylari>); };
  }

  yay<K extends keyof OkuyucuOlaylari>(ad: K, v: OkuyucuOlaylari[K]): Promise<void> {
    const set = this.olaylar.get(ad);
    return Promise.all(set ? [...set].map(f => (f as Dinleyici<K>)(v)) : []).then(() => {});
  }
}

let tek: OkuyucuServis | null = null;

// The one service. The first call makes it (with the reader's callbacks); every later call gets the same object.
export function okuyucuServis(k?: OkuyucuServisKancalari): OkuyucuServis {
  if (tek) return tek;
  if (!k) throw new Error('okuyucuServis: ilk çağrı kancalarla yapılır.');   // dil-kontrol: yoksay
  tek = new OkuyucuServis(k);
  return tek;
}
