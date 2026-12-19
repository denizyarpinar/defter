import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriveError } from './drive';
import { ReadingSaver, type ReadingDrive } from './okumaKaydi';
import { BellekOkumaKuyrugu, okumaKuyruguDinle, type OkumaKuyrugu, type OkumaKuyruguDurumu } from './okumaKuyrugu';
import type { SaveUi } from './save';
import { yazimDinle, yazimSirasiYap, type YazimDurumu, type YazimSirasiFn } from './yazimSirasi';

// A fake Drive with one kitap.json; every call is logged.
function fakeDrive(content: Record<string, unknown>) {
  const file = { content: structuredClone(content), modifiedTime: 't1' };
  const log: string[] = [];
  let version = 1;
  const hooks = { onSecondTimeCheck: null as null | (() => void), failWrite: null as unknown };
  let timeChecks = 0;
  const drive: ReadingDrive = {
    async modifiedTime() {
      log.push('modifiedTime');
      if (++timeChecks === 2 && hooks.onSecondTimeCheck) hooks.onSecondTimeCheck();
      return file.modifiedTime;
    },
    async read() { log.push('read'); return structuredClone(file.content); },
    async write(_id, json) {
      log.push('write');
      if (hooks.failWrite) { const e = hooks.failWrite; hooks.failWrite = null; throw e; }
      file.content = structuredClone(json) as Record<string, unknown>;
      file.modifiedTime = 't' + ++version;
    }
  };
  // another device writes kitap.json
  const otherDevice = (change: (c: any) => void) => { change(file.content); file.modifiedTime = 't' + ++version; };
  return { drive, file, log, hooks, otherDevice };
}

const ui = () => ({ saving: vi.fn(), saved: vi.fn(), failed: vi.fn<SaveUi['failed']>() });

const book = () => ({
  surum: 2, baslik: 'PG', kapak: { renk: '#123456', stil: 'kumas' }, bilinmeyen: 42, sonAcilis: null, kurdele: null,
  uniteler: [{ baslik: 'U1', konular: [{ baslik: 'K1', klasor: 'U1/K1', durum: 'okunmadi' }, { baslik: 'K2', klasor: 'U1/K2', durum: 'okunmadi' }] }]
});

const opts = { delay: 5000, retry: 30000 };

describe('ReadingSaver', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('waits 5 s after the last change, then writes once with PATCH on the same file', async () => {
    const d = fakeDrive(book());
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), opts);
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' } } });
    await vi.advanceTimersByTimeAsync(3000);
    s.change('pg', { kurdele: { konu: 'U1/K1', materyal: 'ozet', dosya: 'ozet.pdf', sayfa: 2 } });
    await vi.advanceTimersByTimeAsync(4999);
    expect(d.log).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await s.flush();
    expect(d.log.filter(x => x === 'write')).toHaveLength(1);
    expect(d.file.content.bilinmeyen).toBe(42);
    expect(d.file.content.kapak).toEqual({ renk: '#123456', stil: 'kumas' });
    expect((d.file.content.uniteler as any)[0].konular[0].durum).toBe('okunuyor');
    expect(d.file.content.kurdele).toEqual({ konu: 'U1/K1', materyal: 'ozet', dosya: 'ozet.pdf', sayfa: 2 });
    expect(s.hasUnsaved).toBe(false);
  });

  it('nothing changed → no write', async () => {
    const d = fakeDrive(book());
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), opts);
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunmadi' } } });
    await s.flush();
    expect(d.log).toEqual(['modifiedTime', 'read']);
  });

  it('no kitap.json (no file id) → nothing is read or written', async () => {
    const d = fakeDrive(book());
    const s = new ReadingSaver(() => undefined, d.drive, ui(), opts);
    s.change('pg', { sonAcilis: '2026-10-15T10:00:00.000Z' });
    await s.flush();
    expect(d.log).toEqual([]);
    expect(s.hasUnsaved).toBe(false);
  });

  it('another device wrote between read and write → reads again and keeps its change', async () => {
    const d = fakeDrive(book());
    d.hooks.onSecondTimeCheck = () => d.otherDevice(c => { c.uniteler[0].konular[1].durum = 'calisildi'; });
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), opts);
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } });
    await s.flush();
    expect(d.log).toEqual(['modifiedTime', 'read', 'modifiedTime', 'modifiedTime', 'read', 'modifiedTime', 'write']);
    const k = (d.file.content.uniteler as any)[0].konular;
    expect(k[0].durum).toBe('okundu');
    expect(k[1].durum).toBe('calisildi');   // the other device's change is still there
  });

  it('keeps conflicting twice → no write, stays waiting, tried again later', async () => {
    const d = fakeDrive(book());
    let n = 0;
    const real = d.drive.modifiedTime;
    d.drive.modifiedTime = async (...a) => { n++; if (n === 2 || n === 4) d.otherDevice(() => {}); return real(...a); };
    const u = ui();
    const s = new ReadingSaver(() => 'file-1', d.drive, u, opts);
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } });
    await s.flush();
    expect(d.log).not.toContain('write');
    expect(u.failed).toHaveBeenCalledTimes(1);
    expect(s.hasUnsaved).toBe(true);
    await vi.advanceTimersByTimeAsync(30000);
    await s.flush();
    expect(d.log).toContain('write');
    expect((d.file.content.uniteler as any)[0].konular[0].durum).toBe('okundu');
    expect(u.saved).toHaveBeenCalled();
  });

  it('offline: the change waits and is written when it works again, with newer changes', async () => {
    const d = fakeDrive(book());
    d.hooks.failWrite = new TypeError('Failed to fetch');
    const u = ui();
    const s = new ReadingSaver(() => 'file-1', d.drive, u, opts);
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' } } });
    await s.flush();
    expect(u.failed).toHaveBeenCalledTimes(1);
    expect(u.failed.mock.calls[0][0]).toMatch(/internet/);
    s.change('pg', { konular: { 'U1/K2': { baslik: 'K2', durum: 'okunuyor' } } });
    await s.flush();
    const k = (d.file.content.uniteler as any)[0].konular;
    expect(k.map((t: any) => t.durum)).toEqual(['okunuyor', 'okunuyor']);
    expect(s.hasUnsaved).toBe(false);
  });

  it('403: no automatic retry (only the button)', async () => {
    const d = fakeDrive(book());
    d.hooks.failWrite = new DriveError(403, 'pg/kitap.json kaydedilirken');
    const u = ui();
    const s = new ReadingSaver(() => 'file-1', d.drive, u, opts);
    s.change('pg', { sonAcilis: '2026-10-15T10:00:00.000Z' });
    await s.flush();
    const writes = () => d.log.filter(x => x === 'write').length;
    expect(writes()).toBe(1);
    await vi.advanceTimersByTimeAsync(120000);
    expect(writes()).toBe(1);
    u.failed.mock.calls[0][1]();   // "Tekrar dene"
    await s.flush();
    expect(writes()).toBe(2);
  });

  it('a file that is not a JSON object is never written over', async () => {
    const d = fakeDrive(book());
    d.drive.read = async () => 'bozuk';
    const u = ui();
    const s = new ReadingSaver(() => 'file-1', d.drive, u, opts);
    s.change('pg', { sonAcilis: '2026-10-15T10:00:00.000Z' });
    await s.flush();
    expect(d.log).not.toContain('write');
    expect(u.failed.mock.calls[0][0]).toMatch(/bozuk/);
  });
});

// D2-1 P1: the write queue (KARAR 3) and the patches on the device (KARAR 12)
describe('ReadingSaver: write queue + device store', () => {
  let birak: (() => void)[] = [];
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { for (const b of birak) b(); birak = []; vi.useRealTimers(); });
  const kuyrukDuyulan = () => { const l: OkumaKuyruguDurumu[] = []; birak.push(okumaKuyruguDinle(x => l.push(x))); return l; };
  const yazimDuyulan = () => { const l: YazimDurumu[] = []; birak.push(yazimDinle(x => l.push(x))); return l; };
  const sekme = () => yazimSirasiYap({ kilitler: null });
  const durum = (d: { file: { content: Record<string, unknown> } }, i: number) => (d.file.content.uniteler as any)[0].konular[i].durum;

  it('every change is kept on the device; once written its rows are gone', async () => {
    const d = fakeDrive(book());
    const kuyruk = new BellekOkumaKuyrugu();
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk, sira: sekme() });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' } } });
    s.change('pg', { sonAcilis: '2026-12-18T10:00:00.000Z' });
    await vi.advanceTimersByTimeAsync(0);
    expect((await kuyruk.oku()).map(r => [r.dosya, r.kitap])).toEqual([['file-1', 'pg'], ['file-1', 'pg']]);
    await s.flush();
    expect(durum(d, 0)).toBe('okunuyor');
    expect(d.file.content.sonAcilis).toBe('2026-12-18T10:00:00.000Z');
    expect(await kuyruk.oku()).toEqual([]);
  });

  it('offline: the rows stay on the device and "bekliyor" is told with the number of books', async () => {
    const d = fakeDrive(book());
    d.hooks.failWrite = new TypeError('Failed to fetch');
    const kuyruk = new BellekOkumaKuyrugu();
    const duyulan = kuyrukDuyulan();
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk, sira: sekme() });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } });
    await s.flush();
    expect(await kuyruk.oku()).toHaveLength(1);
    expect(duyulan.map(x => [x.asama, x.n])).toEqual([['bekliyor', 1]]);
    expect(s.hasUnsaved).toBe(true);   // and in memory, as before
    s.dispose();
  });

  it('the next start: an earlier session\'s rows are written after the delay (no memory patch); bekliyor → yaziliyor → yazildi', async () => {
    const d = fakeDrive(book());
    const kuyruk = new BellekOkumaKuyrugu();
    await kuyruk.ekle({ dosya: 'file-1', kitap: 'pg', yama: { konular: { 'U1/K2': { baslik: 'K2', durum: 'calisildi' } } }, zaman: 'z' });
    const duyulan = kuyrukDuyulan();
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk, sira: sekme() });
    await vi.advanceTimersByTimeAsync(4999);
    expect(d.log).toEqual([]);
    expect(duyulan.map(x => x.asama)).toEqual(['bekliyor']);
    await vi.advanceTimersByTimeAsync(1);
    await s.flush();
    expect(durum(d, 1)).toBe('calisildi');
    expect(await kuyruk.oku()).toEqual([]);
    expect(duyulan.map(x => x.asama)).toEqual(['bekliyor', 'yaziliyor', 'yazildi']);
    expect(s.hasUnsaved).toBe(false);
  });

  it('rows of another account / library (the book\'s kitap.json id is not the same) are never sent nor deleted', async () => {
    const d = fakeDrive(book());
    const kuyruk = new BellekOkumaKuyrugu();
    await kuyruk.ekle({ dosya: 'baska-hesap-id', kitap: 'pg', yama: { sonAcilis: 'x' }, zaman: 'z' });
    await kuyruk.ekle({ dosya: 'file-9', kitap: 'silinen-kitap', yama: { sonAcilis: 'y' }, zaman: 'z' });
    const s = new ReadingSaver(id => id === 'pg' ? 'file-1' : undefined, d.drive, ui(), { ...opts, kuyruk, sira: sekme() });
    await vi.advanceTimersByTimeAsync(10000);
    await s.flush();
    expect(d.log).toEqual([]);
    expect(await kuyruk.oku()).toHaveLength(2);
  });

  it('a change made during the write: its row stays for the next write (only the rows read are deleted)', async () => {
    const d = fakeDrive(book());
    const kuyruk = new BellekOkumaKuyrugu();
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk, sira: sekme() });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' } } });
    const realWrite = d.drive.write;
    d.drive.write = async (...a) => { s.change('pg', { konular: { 'U1/K2': { baslik: 'K2', durum: 'okunuyor' } } }); await vi.advanceTimersByTimeAsync(0); return realWrite(...a); };
    await s.flush();
    d.drive.write = realWrite;
    expect((await kuyruk.oku()).map(r => Object.keys(r.yama.konular ?? {}))).toEqual([['U1/K2']]);
    await s.flush();
    expect([durum(d, 0), durum(d, 1)]).toEqual(['okunuyor', 'okunuyor']);
    expect(await kuyruk.oku()).toEqual([]);
  });

  it('yolTasi: the rows on the device follow the moved topic too', async () => {
    const d = fakeDrive(book());
    d.hooks.failWrite = new TypeError('Failed to fetch');
    const kuyruk = new BellekOkumaKuyrugu();
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk, sira: sekme() });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } });
    await s.flush();                      // offline: on the device
    expect(await kuyruk.oku()).toHaveLength(1);
    d.otherDevice(c => { c.uniteler[0].konular[0].klasor = 'U2/K1'; });   // the topic moved meanwhile (task 6.6) …
    s.yolTasi('pg', 'U1/K1', 'U2/K1');                                     // … and the reader was told
    s.dispose();
    const s2 = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk, sira: sekme() });   // the next start
    await vi.advanceTimersByTimeAsync(5000);
    await s2.flush();
    expect(durum(d, 0)).toBe('okundu');
  });

  it('every write goes through the queue with kitap.json\'s id and name; results told', async () => {
    const d = fakeDrive(book());
    const duyulan = yazimDuyulan();
    const sira = vi.fn(sekme());
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk: null, sira: sira as YazimSirasiFn });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' } } });
    await s.flush();
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' } } });
    await s.flush();
    expect(sira).toHaveBeenCalledTimes(2);
    expect(sira.mock.calls[0][0]).toBe('file-1');
    const bitti = duyulan.filter(x => x.asama === 'bitti');
    expect(bitti.map(x => [x.ad, x.sonuc, x.deneme])).toEqual([['pg/kitap.json', 'yazildi', 1], ['pg/kitap.json', 'degismedi', 1]]);
    d.hooks.failWrite = new TypeError('Failed to fetch');
    s.change('pg', { sonAcilis: 'z' });
    await s.flush();
    expect(duyulan.filter(x => x.asama === 'bitti').at(-1)?.sonuc).toBe('cevrimdisi');
    s.dispose();
  });

  it('kuyruk: null → memory only, exactly as before KARAR 12', async () => {
    const d = fakeDrive(book());
    const s = new ReadingSaver(() => 'file-1', d.drive, ui(), { ...opts, kuyruk: null, sira: sekme() });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } });
    await s.flush();
    expect(d.log).toEqual(['modifiedTime', 'read', 'modifiedTime', 'write']);
    expect(durum(d, 0)).toBe('okundu');
  });

  it('a device store that fails (depoYok) never stops the write from memory', async () => {
    const d = fakeDrive(book());
    const bozuk: OkumaKuyrugu = {
      ok: false,
      ekle: async () => {}, oku: async () => [], sil: async () => {}, yolTasi: async () => {}
    };
    const u = ui();
    const s = new ReadingSaver(() => 'file-1', d.drive, u, { ...opts, kuyruk: bozuk, sira: sekme() });
    s.change('pg', { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } });
    await s.flush();
    expect(durum(d, 0)).toBe('okundu');
    expect(u.failed).not.toHaveBeenCalled();
  });
});
