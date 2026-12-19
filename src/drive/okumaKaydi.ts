import { t } from '../dil';
import { applyPatch, mergePatch, type ReadingPatch } from '../model/okumaYamasi';
import { BrokenJson, DriveError, getModifiedTime, readJsonStrict, updateJson } from './drive';
import { okumaKuyrugu, okumaKuyruguBildir, yamaYolTasi, type OkumaKuyrugu, type OkumaSatiri } from './okumaKuyrugu';
import type { SaveUi } from './save';
import { yazimBildir, yazimSirasi, type YazimSirasiFn } from './yazimSirasi';

// Writes the reading state (ribbon, topic status, last opened) to kitap.json (task 3.5).
// - 5 s after the last change, or right away with flush() (reader closed, tab hidden, page closed).
// - Every write: read modifiedTime + the latest file, apply only our patch, nothing changed → no write.
//   modifiedTime changed meanwhile (another device wrote) → read again and try once more.
// - Always PATCH on the existing file id; a book without kitap.json is skipped (no file is ever created).
// - Failed / offline: the patch stays waiting and is tried again (online event, every 30 s).
// D2-1 P1:
// - Every write runs in kitap.json's write queue (drive/yazimSirasi.ts, KARAR 3): the contents' edit mode, the trash,
//   the page work … (jsonDegistir) and this never overlap on one file, also across tabs (Web Locks).
// - KARAR 12: each change is also kept on the device (drive/okumaKuyrugu.ts) until Drive has it. A write takes the
//   file's rows from the device + the memory patch, and deletes the rows it read once kitap.json has them. Rows of
//   an earlier session (offline, closed while writing, signed out) go 5 s after the start, or with the next write.

export interface ReadingDrive {
  modifiedTime(fileId: string, bookId: string): Promise<string>;
  read(fileId: string, bookId: string): Promise<unknown>;
  write(fileId: string, json: unknown, bookId: string, keepalive: boolean): Promise<void>;
}

export const driveReadingApi: ReadingDrive = {
  modifiedTime: (f, b) => getModifiedTime(f, `${b}/kitap.json okunurken`),
  read: (f, b) => readJsonStrict(f, t('okumaKaydi.okunurken', { kitap: b })),
  write: (f, json, b, keepalive) => updateJson(f, json, t('okumaKaydi.kaydedilirken', { kitap: b }), keepalive)
};

export class WriteConflict extends Error {
  constructor() { super(t('okumaKaydi.cakisma')); }
}

export interface ReadingSaverOptions {
  delay: number;
  retry: number;
  kuyruk?: OkumaKuyrugu | null;   // the device store (default: the page's IndexedDB one; null: memory only)
  sira?: YazimSirasiFn;           // the write queue (default: yazimSirasi; the tests give one per simulated tab)
}

export class ReadingSaver {
  private pending = new Map<string, ReadingPatch>();   // book id → changes not written yet
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();
  private writing = false;
  private failing = false;
  private depoIsi: Promise<void> = Promise.resolve();   // this saver's device writes, in order
  private cihazBekliyor = false;                         // rows were told waiting on the device
  private kapandi = false;
  private readonly onOnline = () => { if (this.pending.size || this.cihazBekliyor) void this.flush(); };
  private readonly fileIdOf: (bookId: string) => string | undefined;
  private readonly drive: ReadingDrive;
  private readonly ui: SaveUi;
  private readonly opts: ReadingSaverOptions;
  private readonly kuyruk: OkumaKuyrugu | null;
  private readonly sira: YazimSirasiFn;

  constructor(fileIdOf: (bookId: string) => string | undefined, drive: ReadingDrive, ui: SaveUi, opts: ReadingSaverOptions = { delay: 5000, retry: 30000 }) {
    this.fileIdOf = fileIdOf;
    this.drive = drive;
    this.ui = ui;
    this.opts = opts;
    this.kuyruk = opts.kuyruk === undefined ? okumaKuyrugu() : opts.kuyruk;
    this.sira = opts.sira ?? yazimSirasi;
    globalThis.addEventListener?.('online', this.onOnline);
    void this.cihazdakiler();
  }

  get hasUnsaved(): boolean {
    return this.pending.size > 0 || this.writing;
  }

  change(bookId: string, patch: ReadingPatch): void {
    const fileId = this.fileIdOf(bookId);
    if (!fileId) return;   // no kitap.json: nothing is written (and nothing created)
    const old = this.pending.get(bookId);
    this.pending.set(bookId, old ? mergePatch(old, patch) : patch);
    const satir: OkumaSatiri = { dosya: fileId, kitap: bookId, yama: structuredClone(patch), zaman: new Date().toISOString() };
    this.cihaza(k => k.ekle(satir));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.opts.delay);
  }

  // Write everything waiting now. Resolves when done; on failure the changes stay waiting.
  flush(keepalive = false): Promise<void> {
    clearTimeout(this.timer); this.timer = undefined;
    clearTimeout(this.retryTimer); this.retryTimer = undefined;
    this.queue = this.queue.then(() => this.writeAll(keepalive));
    return this.queue;
  }

  yolTasi(bookId: string, eski: string, yeni: string): void {
    const p = this.pending.get(bookId);
    if (p) yamaYolTasi(p, eski, yeni);
    const fileId = this.fileIdOf(bookId);
    if (fileId) this.cihaza(k => k.yolTasi(fileId, eski, yeni));
  }

  dispose(): void {
    this.kapandi = true;
    clearTimeout(this.timer);
    clearTimeout(this.retryTimer);
    globalThis.removeEventListener?.('online', this.onOnline);
  }

  // one device write after the earlier ones (a failing store never rejects: it says ok = false)
  private cihaza(is: (k: OkumaKuyrugu) => Promise<void>): void {
    const k = this.kuyruk;
    if (!k) return;
    this.depoIsi = this.depoIsi.then(() => is(k)).catch(() => {});
  }

  // book id → kitap.json id of the books with rows on the device (only while the id is still the same)
  private async cihazKitaplari(): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!this.kuyruk) return out;
    for (const s of await this.kuyruk.oku()) if (this.fileIdOf(s.kitap) === s.dosya) out.set(s.kitap, s.dosya);
    return out;
  }

  // the start: rows of an earlier session wait → told, and written after the usual delay
  private async cihazdakiler(): Promise<void> {
    const kitaplar = await this.cihazKitaplari();
    if (this.kapandi || !kitaplar.size) return;
    this.cihazBekliyor = true;
    okumaKuyruguBildir({ asama: 'bekliyor', n: kitaplar.size, zaman: Date.now() });
    this.timer ??= setTimeout(() => void this.flush(), this.opts.delay);
  }

  private async writeAll(keepalive: boolean): Promise<void> {
    await this.depoIsi;   // this saver's rows are on the device
    const cihazda = await this.cihazKitaplari();
    if (!this.pending.size && !cihazda.size) return;
    this.writing = true;
    const cihazdan = this.cihazBekliyor;
    if (cihazdan) okumaKuyruguBildir({ asama: 'yaziliyor', zaman: Date.now() });
    let failure: unknown = null;
    for (const id of new Set([...this.pending.keys(), ...cihazda.keys()])) {
      const patch = this.pending.get(id);
      const fileId = this.fileIdOf(id);
      this.pending.delete(id);
      if (!fileId) continue;
      try {
        await this.writeOne(id, fileId, patch, keepalive);
      } catch (e) {
        // newer changes made during the write go on top
        if (patch) {
          const newer = this.pending.get(id);
          this.pending.set(id, newer ? mergePatch(patch, newer) : patch);
        }
        failure = e;
      }
    }
    this.writing = false;
    if (failure) {
      this.failing = true;
      const msg = failure instanceof TypeError ? t('okumaKaydi.cevrimdisi')
        : failure instanceof Error ? failure.message : t('okumaKaydi.kaydedilemedi');
      this.ui.failed(msg, () => void this.flush());
      // no permission / file gone / broken file: trying again won't help, only the button
      const hopeless = failure instanceof BrokenJson || (failure instanceof DriveError && (failure.status === 403 || failure.status === 404));
      if (!hopeless) this.retryTimer = setTimeout(() => void this.flush(), this.opts.retry);
      // what is kept on the device now (told: "… waiting on this device")
      if (this.kuyruk?.ok) {
        const n = (await this.cihazKitaplari()).size;
        if (n) { this.cihazBekliyor = true; okumaKuyruguBildir({ asama: 'bekliyor', n, zaman: Date.now() }); }
      }
    } else {
      if (this.failing) {
        this.failing = false;
        this.ui.saved();   // the warning goes away
      }
      if (cihazdan) { this.cihazBekliyor = false; okumaKuyruguBildir({ asama: 'yazildi', zaman: Date.now() }); }
    }
  }

  // In kitap.json's write queue. true: written; false: the file already had these values.
  private writeOne(bookId: string, fileId: string, patch: ReadingPatch | undefined, keepalive: boolean): Promise<boolean> {
    let attempt = 0;
    const ad = `${bookId}/kitap.json`;
    return this.sira(fileId, async () => {
      const satirlar: OkumaSatiri[] = this.kuyruk ? await this.kuyruk.oku(fileId) : [];
      // the device's rows (oldest first, also an earlier session's), then this session's memory patch
      let yama = satirlar.reduce<ReadingPatch | undefined>((a, s) => a ? mergePatch(a, s.yama) : s.yama, undefined);
      if (patch) yama = yama ? mergePatch(yama, patch) : patch;
      if (!yama) return false;
      for (attempt = 0; ; attempt++) {
        if (attempt > 0) yazimBildir({ dosya: fileId, ad, asama: 'deneme', deneme: attempt + 1, zaman: Date.now() });
        const before = await this.drive.modifiedTime(fileId, bookId);
        const latest = await this.drive.read(fileId, bookId);
        if (typeof latest !== 'object' || latest === null || Array.isArray(latest)) throw new BrokenJson(`${bookId}/kitap.json okunurken`);
        const { json, changed } = applyPatch(latest, yama);
        if (!changed) { await this.cihazdanSil(satirlar); return false; }
        const now = await this.drive.modifiedTime(fileId, bookId);
        if (now !== before) {
          if (attempt === 0) continue;   // another device wrote meanwhile: read again, once
          throw new WriteConflict();
        }
        await this.drive.write(fileId, json, bookId, keepalive);
        await this.cihazdanSil(satirlar);
        return true;
      }
    }, {
      ad,
      sonuc: yazildi => yazildi ? 'yazildi' : 'degismedi',
      hataSonucu: e => e instanceof WriteConflict ? 'cakisma' : e instanceof TypeError ? 'cevrimdisi' : undefined,
      deneme: () => attempt + 1
    });
  }

  // kitap.json has them: exactly the rows that were read (a row added meanwhile stays)
  private async cihazdanSil(satirlar: OkumaSatiri[]): Promise<void> {
    if (this.kuyruk && satirlar.length) await this.kuyruk.sil(satirlar.map(s => s.no!));
  }
}
