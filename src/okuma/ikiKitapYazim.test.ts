import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dilTercihiYaz } from '../drive/dilTercihi';
import { FOLDER_MIME, SessionExpired } from '../drive/drive';
import type { DriveLocation } from '../drive/driveLibrary';
import { IcindekilerCakisma } from '../drive/icindekilerYaz';
import { jsonDegistir } from '../drive/jsonDegistir';
import { kitapOlustur, yeniKitapIslemi, type KitapOlusturDrive } from '../drive/kitapOlustur';
import { ReadingSaver } from '../drive/okumaKaydi';
import { BellekOkumaKuyrugu, okumaKuyruguDinle, type OkumaKuyruguDurumu } from '../drive/okumaKuyrugu';
import { SahteDrive, SahteKilitler, type SahteCagri } from '../drive/sahteDrive';
import { DriveSaver, type SaveUi } from '../drive/save';
import { yazimBildir, yazimDinle, yazimSirasiYap, type YazimDurumu, type YazimSirasiFn } from '../drive/yazimSirasi';
import { icindekilerUygula } from '../kitap/icindekiler';
import { kitapPlani } from '../kitap/kitapPlani';
import { parseLibrary } from '../model/parse';
import type { ReadingPatch } from '../model/okumaYamasi';
import type { Book } from '../model/types';
// D2-2 P6: the pen's data path, the service's two sides, the façade and the Yazım tab
import { PDFDocument } from 'pdf-lib';
import { yedekBelleginiSifirla } from '../drive/pdfYazici';
import type { BekleyenFoto } from '../defter/bekleyenFotoKayit';
import type { KonuyaEklendi } from '../defter/konuyaEkle';
import type { PendingStore } from '../kalem/bekleyenDepo';
import type { PendingRecord } from '../kalem/bekleyenFark';
import type { PageStrokes, Stroke } from '../kalem/cizgi';
import { DriveUploader, type UploadDeps, type Uploaded, type UploaderHooks } from '../kalem/pdfKayit';
import { t } from '../dil';
import { YazimGunlugu } from '../ui/olcum';
import { OkuyucuServis, type OkuyucuServisKancalari } from './okuyucuServis';
import { OkuyucuYonetici } from './okuyucuYonetici';
import mainKaynak from '../main.ts?raw';

// DriveSaver (save.ts) calls drive.ts's readJson / updateJson itself: here they go to the sahteDrive tab set in `yonlendir`
const yonlendir = vi.hoisted(() => ({ drive: null as null | { jsonOku(id: string): Promise<unknown>; jsonYaz(id: string, obj: unknown): Promise<void> } }));
vi.mock('../drive/drive', async orig => ({
  ...(await orig<typeof import('../drive/drive')>()),
  readJson: (id: string) => yonlendir.drive!.jsonOku(id),
  updateJson: (id: string, obj: unknown) => yonlendir.drive!.jsonYaz(id, obj),
  createJson: () => Promise.reject(new Error('createJson beklenmedi'))
}));

// Two books, slice 2 · the Drive scenarios of the plan (PLAN.md "Drive: veri kaybı senaryoları", V1-V16) as unit tests
// with drive/sahteDrive.ts. D2-1 P1 owns the kitap.json / kitaplik.json side: V3, V6 and V7 (reading state), V9, V13
// (reading state), V14. The pen / PDF and B's Drive buttons are P5 / P6 (D2-2): their rows stay as it.todo below so
// the table is whole. "A" and "B" are the two sides of one tab; "sekme" is a browser tab, "sayfa" one page load.

const KITAP_JSON = 'kitap-1';
const kitap = () => ({
  surum: 2, baslik: 'Programlamaya Giriş', kapak: { renk: '#123456', stil: 'kumas' }, sonAcilis: null, kurdele: null,
  uniteler: [{ baslik: 'U1', klasor: 'U1', konular: [
    { baslik: 'K1', klasor: 'U1/K1', durum: 'okunmadi' },
    { baslik: 'K2', klasor: 'U1/K2', durum: 'okunmadi' }
  ] }]
});

// A's reading state: the topic is read, the ribbon on page 12
const OKUMA: ReadingPatch = { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } }, kurdele: { konu: 'U1/K1', materyal: 'orijinal', dosya: 'a.pdf', sayfa: 12 } };
const okumaVar = (j: any) => j.uniteler[0].konular[0].durum === 'okundu' && j.kurdele?.sayfa === 12;
// B's contents edit: a topic renamed (the edit mode's path: jsonaYaz in icindekilerYaz.ts = jsonDegistir + icindekilerUygula)
const icindekilerVar = (j: any) => j.uniteler[0].konular[1].baslik === 'K2 (yeni ad)';
const icindekilerDuzenle = (d: SahteDrive, cihaz: string, sira?: YazimSirasiFn) =>
  jsonDegistir(d.jsonDrive(cihaz), KITAP_JSON, latest => icindekilerUygula(latest, { tur: 'konuAdi', konu: 'U1/K2', baslik: 'K2 (yeni ad)' }), () => new IcindekilerCakisma(), sira ? { sira } : {});

const ui = () => ({ saving: vi.fn(), saved: vi.fn(), failed: vi.fn<SaveUi['failed']>() });
const OPTS = { delay: 5000, retry: 30000 };
// today's way (D2-0): no queue, only "read the time → write"
const sirasiz: YazimSirasiFn = (_id, is) => is();

let birak: (() => void)[] = [];
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { for (const b of birak) b(); birak = []; vi.useRealTimers(); });
const kuyrukDuyulan = () => { const l: OkumaKuyruguDurumu[] = []; birak.push(okumaKuyruguDinle(x => l.push(x))); return l; };
const yazimDuyulan = () => { const l: YazimDurumu[] = []; birak.push(yazimDinle(x => l.push(x))); return l; };

describe('V3 · aynı kitap: A okuma kaydı + B içindekiler düzenleme aynı anda', () => {
  it('NEGATİF (sırasız, bugünkü "zamanı oku → yaz"): iki yazıcı da "yazıldı" der, ama değişikliklerden biri KAYBOLUR', async () => {
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAP_JSON, kitap());
    const u = ui();
    const a = new ReadingSaver(() => KITAP_JSON, d.readingDrive('A'), u, { ...OPTS, kuyruk: null, sira: sirasiz });
    a.change('pg', OKUMA);
    const okuma = a.flush();
    const icindekiler = icindekilerDuzenle(d, 'B', sirasiz);
    await vi.runAllTimersAsync();
    await okuma;
    expect(await icindekiler).toBe(true);        // B: written
    expect(u.failed).not.toHaveBeenCalled();     // A: written, no warning
    expect(a.hasUnsaved).toBe(false);
    // both checked modifiedTime before either write arrived → both wrote; the later one wrote over the other
    expect(d.cagrilar('write').map(c => c.cihaz).sort()).toEqual(['A', 'B']);
    const j = d.icerik(KITAP_JSON);
    expect([okumaVar(j), icindekilerVar(j)].filter(Boolean)).toHaveLength(1);   // exactly one change is lost, silently
    a.dispose();
  });

  it.each([
    ['uygulamanın yazimSirasi (navigator.locks: Node\'da da var)', undefined],
    ['Web Locks yok: sekme içi sıra', yazimSirasiYap({ kilitler: null })]
  ] as const)('POZİTİF (yazimSirasi): aynı senaryoda iki değişiklik de kitap.json\'da · %s', async (_ad, sira) => {
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAP_JSON, kitap());
    const u = ui();
    const duyulan = yazimDuyulan();
    const a = new ReadingSaver(() => KITAP_JSON, d.readingDrive('A'), u, { ...OPTS, kuyruk: null, ...(sira ? { sira } : {}) });
    a.change('pg', OKUMA);
    const okuma = a.flush();
    const icindekiler = icindekilerDuzenle(d, 'B', sira);
    await vi.runAllTimersAsync();
    await okuma;
    expect(await icindekiler).toBe(true);
    expect(u.failed).not.toHaveBeenCalled();
    const j = d.icerik(KITAP_JSON);
    expect(okumaVar(j)).toBe(true);
    expect(icindekilerVar(j)).toBe(true);
    // one after another: the second job's first call comes after the first job's write
    const g = d.gunluk.map(c => `${c.cihaz}:${c.islem}`);
    expect(g.slice(0, 4).every(x => x.startsWith(g[0].split(':')[0]))).toBe(true);
    expect(duyulan.filter(x => x.asama === 'sirada')).toHaveLength(1);
    expect(duyulan.filter(x => x.asama === 'bitti').map(x => x.sonuc)).toEqual(['yazildi', 'yazildi']);
    a.dispose();
  });
});

describe('V6 · iki taraf kapanır, yükleme sürerken sayfa kapanır (okuma kaydı tarafı)', () => {
  it('kayıt cihazda kalır; sayfa kapanınca kilit bırakılır; sonraki açılışta tamamlanır', async () => {
    const d = new SahteDrive({ gecikme: 50 }).ekle(KITAP_JSON, kitap());
    const cihaz = new BellekOkumaKuyrugu();      // the device's IndexedDB (survives the page)
    const kilitler = new SahteKilitler();        // the browser's Web Locks
    const duyulan = kuyrukDuyulan();
    d.kapi({ islem: 'write', cihaz: 'sayfa1' });  // the write never arrives: the page closes first

    const sekme1 = kilitler.sekme('sayfa1');
    const s1 = new ReadingSaver(() => KITAP_JSON, d.readingDrive('sayfa1'), ui(), { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: sekme1 }) });
    s1.change('pg', OKUMA);
    void s1.flush();
    await vi.advanceTimersByTimeAsync(500);
    expect(kilitler.tutuyor('defter-yazim:' + KITAP_JSON)).toBe('sayfa1');
    expect(d.cagrilar('write')).toHaveLength(1);   // sent, never arrived
    // the page closes (both sides closed, then the tab): Web Locks give the lock back, timers stop
    sekme1.kapat();
    s1.dispose();
    expect(await cihaz.oku(KITAP_JSON)).toHaveLength(1);
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(false);

    // the next opening
    const s2 = new ReadingSaver(() => KITAP_JSON, d.readingDrive('sayfa2'), ui(), { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: kilitler.sekme('sayfa2') }) });
    await vi.advanceTimersByTimeAsync(5000 + 500);
    await s2.flush();
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(true);
    expect(await cihaz.oku()).toEqual([]);
    expect(duyulan.map(x => x.asama)).toEqual(['bekliyor', 'yaziliyor', 'yazildi']);
    s2.dispose();
  });
});

describe('V7 · çevrimdışı okuma kaydı, sekme yeniden yüklenir (karar 12)', () => {
  it('çevrimdışı iki kitapta okuma kaydı → cihazda bekler ("2 okuma kaydı"); yeniden yüklenince çevrimiçi olunca hepsi Drive\'a', async () => {
    const d = new SahteDrive().ekle(KITAP_JSON, kitap()).ekle('kitap-2', kitap());
    const cihaz = new BellekOkumaKuyrugu();
    const duyulan = kuyrukDuyulan();
    const idler: Record<string, string> = { pg: KITAP_JSON, la: 'kitap-2' };
    d.cevrimdisi = true;
    const u1 = ui();
    const s1 = new ReadingSaver(id => idler[id], d.readingDrive('sayfa1'), u1, { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: null }) });
    s1.change('pg', OKUMA);
    s1.change('la', { konular: { 'U1/K2': { baslik: 'K2', durum: 'okunuyor' } } });
    await s1.flush();
    expect(u1.failed.mock.calls[0][0]).toMatch(/internet/);
    expect(duyulan.map(x => [x.asama, x.n])).toEqual([['bekliyor', 2]]);
    s1.dispose();                                   // the tab is reloaded (the memory is gone)

    d.cevrimdisi = false;                           // back online
    const s2 = new ReadingSaver(id => idler[id], d.readingDrive('sayfa2'), ui(), { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: null }) });
    await vi.advanceTimersByTimeAsync(5000);
    await s2.flush();
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(true);
    expect(d.icerik('kitap-2').uniteler[0].konular[1].durum).toBe('okunuyor');
    expect(await cihaz.oku()).toEqual([]);
    expect(duyulan.map(x => [x.asama, x.n])).toEqual([['bekliyor', 2], ['bekliyor', 2], ['yaziliyor', undefined], ['yazildi', undefined]]);
    s2.dispose();
  });

  it('aynı oturumda: çevrimiçi olunca (yeniden deneme) bekleyen kayıt gider, cihazdan silinir', async () => {
    const d = new SahteDrive().ekle(KITAP_JSON, kitap());
    const cihaz = new BellekOkumaKuyrugu();
    d.cevrimdisi = true;
    const u = ui();
    const s = new ReadingSaver(() => KITAP_JSON, d.readingDrive(), u, { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: null }) });
    s.change('pg', OKUMA);
    await s.flush();
    expect(await cihaz.oku()).toHaveLength(1);
    d.cevrimdisi = false;
    await vi.advanceTimersByTimeAsync(30000);       // the retry
    await s.flush();
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(true);
    expect(await cihaz.oku()).toEqual([]);
    expect(u.saved).toHaveBeenCalled();
    s.dispose();
  });
});

describe('V9 · başka cihaz arada kitap.json\'u değiştirir', () => {
  it('D08: yeniden okur, zaman değiştiyse tekrar; A, B ve öteki cihazın değişikliği birlikte', async () => {
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAP_JSON, kitap());
    // right after A's first read, another device writes kitap.json (its cover)
    d.araya({ islem: 'read', dosya: KITAP_JSON, cihaz: 'A' }, j => { j.kapak.renk = '#ff0000'; });
    const sira = yazimSirasiYap({ kilitler: null });
    const duyulan = yazimDuyulan();
    const u = ui();
    const a = new ReadingSaver(() => KITAP_JSON, d.readingDrive('A'), u, { ...OPTS, kuyruk: null, sira });
    a.change('pg', OKUMA);
    const okuma = a.flush();
    await vi.advanceTimersByTimeAsync(0);
    const icindekiler = icindekilerDuzenle(d, 'B', sira);
    await vi.runAllTimersAsync();
    await okuma;
    expect(await icindekiler).toBe(true);
    const j = d.icerik(KITAP_JSON);
    expect([okumaVar(j), icindekilerVar(j), j.kapak.renk]).toEqual([true, true, '#ff0000']);
    expect(u.failed).not.toHaveBeenCalled();
    const okumaBitti = duyulan.find(x => x.asama === 'bitti' && x.ad === 'pg/kitap.json');
    expect([okumaBitti?.sonuc, okumaBitti?.deneme]).toEqual(['yazildi', 2]);
  });

  it('her denemede değişirse: yazılmaz (çakışma), kayıt cihazda kalır, sonraki denemede yazılır', async () => {
    const d = new SahteDrive().ekle(KITAP_JSON, kitap());
    d.araya({ islem: 'read', dosya: KITAP_JSON, cihaz: 'A' }, j => { j.x = 1; });
    d.araya({ islem: 'read', dosya: KITAP_JSON, cihaz: 'A', kacinci: 2 }, j => { j.y = 2; });
    const cihaz = new BellekOkumaKuyrugu();
    const duyulan = yazimDuyulan();
    const u = ui();
    const a = new ReadingSaver(() => KITAP_JSON, d.readingDrive('A'), u, { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: null }) });
    a.change('pg', OKUMA);
    await a.flush();
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(false);
    expect(duyulan.find(x => x.asama === 'bitti')?.sonuc).toBe('cakisma');
    expect(u.failed).toHaveBeenCalledTimes(1);
    expect(await cihaz.oku()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30000);
    await a.flush();
    expect(d.icerik(KITAP_JSON)).toMatchObject({ x: 1, y: 2 });
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(true);
    expect(await cihaz.oku()).toEqual([]);
    a.dispose();
  });
});

describe('V13 · oturum süresi yazım ortasında dolar (okuma kaydı tarafı)', () => {
  it('kayıt cihazda kalır; çıkış (dispose) sonrası girişte yeni okuyucu kaydı Drive\'a yazar', async () => {
    const d = new SahteDrive().ekle(KITAP_JSON, kitap());
    d.hataVer({ islem: 'write', dosya: KITAP_JSON }, () => new SessionExpired());
    const cihaz = new BellekOkumaKuyrugu();
    const u = ui();
    const s1 = new ReadingSaver(() => KITAP_JSON, d.readingDrive('oturum1'), u, { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: null }) });
    s1.change('pg', OKUMA);
    await s1.flush();
    expect(u.failed.mock.calls[0][0]).toBe(new SessionExpired().message);
    expect(await cihaz.oku()).toHaveLength(1);
    s1.dispose();                                   // signed out: main.ts useData(empty) → reading.dispose()
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(false);

    const s2 = new ReadingSaver(() => KITAP_JSON, d.readingDrive('oturum2'), ui(), { ...OPTS, kuyruk: cihaz, sira: yazimSirasiYap({ kilitler: null }) });   // signed in again
    await vi.advanceTimersByTimeAsync(5000);
    await s2.flush();
    expect(okumaVar(d.icerik(KITAP_JSON))).toBe(true);
    expect(await cihaz.oku()).toEqual([]);
    s2.dispose();
  });
});

describe('V14 · Defter iki sekmede açık', () => {
  it('Web Locks (sahte): kitap.json yazımı sekmeler arası sırada; iki değişiklik de dosyada; bekleyen sekme "sirada" der', async () => {
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAP_JSON, kitap());
    const kilitler = new SahteKilitler();
    const duyulan = yazimDuyulan();
    const sekme1 = yazimSirasiYap({ kilitler: kilitler.sekme('sekme1') });
    const sekme2 = yazimSirasiYap({ kilitler: kilitler.sekme('sekme2') });
    const a = new ReadingSaver(() => KITAP_JSON, d.readingDrive('sekme1'), ui(), { ...OPTS, kuyruk: null, sira: sekme1 });
    a.change('pg', OKUMA);
    const okuma = a.flush();
    await vi.advanceTimersByTimeAsync(0);
    const icindekiler = icindekilerDuzenle(d, 'sekme2', sekme2);
    await vi.runAllTimersAsync();
    await okuma;
    expect(await icindekiler).toBe(true);
    const j = d.icerik(KITAP_JSON);
    expect([okumaVar(j), icindekilerVar(j)]).toEqual([true, true]);
    expect(kilitler.verilen).toEqual(['sekme1:defter-yazim:kitap-1', 'sekme2:defter-yazim:kitap-1']);
    const sirada = duyulan.filter(x => x.asama === 'sirada');
    expect(sirada.map(x => x.sira)).toEqual(['sekmeler']);
    // sekme2 waited for sekme1's whole job (4 calls × 100 ms)
    expect(duyulan.find(x => x.asama === 'basladi' && x.bekleme! > 0)?.bekleme).toBe(400);
    a.dispose();
  });

  it('kitaplik.json da aynı sırada (iki sekmede dil + kitap çöpü gibi iki jsonDegistir yazıcısı)', async () => {
    const d = new SahteDrive({ gecikme: 100 }).ekle('kitaplik', { surum: 1, raflar: [{ id: 'r', kitaplar: ['a', 'b'] }] });
    const kilitler = new SahteKilitler();
    const s1 = yazimSirasiYap({ kilitler: kilitler.sekme('sekme1') });
    const s2 = yazimSirasiYap({ kilitler: kilitler.sekme('sekme2') });
    const c = () => new Error('cakisma');
    const dil = jsonDegistir(d.jsonDrive('sekme1'), 'kitaplik', j => ({ json: { ...(j as object), ayarlar: { dil: 'tr' } }, degisti: true }), c, { sira: s1 });
    const cop = jsonDegistir(d.jsonDrive('sekme2'), 'kitaplik', (j: any) => ({ json: { ...j, raflar: [{ id: 'r', kitaplar: ['a'] }] }, degisti: true }), c, { sira: s2 });
    await vi.runAllTimersAsync();
    expect([await dil, await cop]).toEqual([true, true]);
    expect(d.icerik('kitaplik')).toEqual({ surum: 1, ayarlar: { dil: 'tr' }, raflar: [{ id: 'r', kitaplar: ['a'] }] });
  });

  it('navigator.locks yoksa: her sekme kendi sırasında; öteki sekme arada yazarsa bugünkü zaman kontrolü yakalar (yeniden okur, ikisi de kalır)', async () => {
    // sekme2 is faster: its write arrives between sekme1's read and sekme1's second modifiedTime
    const d = new SahteDrive({ gecikme: (_i, _f, cihaz) => cihaz === 'sekme2' ? 50 : 100 }).ekle(KITAP_JSON, kitap());
    const duyulan = yazimDuyulan();
    const sekme1 = yazimSirasiYap({ kilitler: null });
    const sekme2 = yazimSirasiYap({ kilitler: null });
    const icindekiler = icindekilerDuzenle(d, 'sekme1', sekme1);
    const a = new ReadingSaver(() => KITAP_JSON, d.readingDrive('sekme2'), ui(), { ...OPTS, kuyruk: null, sira: sekme2 });
    a.change('pg', OKUMA);
    const okuma = a.flush();
    await vi.runAllTimersAsync();
    await okuma;
    expect(await icindekiler).toBe(true);
    const j = d.icerik(KITAP_JSON);
    expect([okumaVar(j), icindekilerVar(j)]).toEqual([true, true]);
    expect(duyulan.filter(x => x.asama === 'sirada')).toEqual([]);   // no queue across the tabs …
    expect(duyulan.every(x => x.sira === undefined || x.sira === 'sekme')).toBe(true);
    expect(duyulan.filter(x => x.asama === 'deneme').map(x => x.deneme)).toEqual([2]);   // … the time check made sekme1 read again
    a.dispose();
  });
});

describe('sahteDrive düzeneği (P5/P6 da kullanır)', () => {
  it('her yazım yeni ve daha geç bir modifiedTime; gecikme sanal zamanda; günlükte cihaz', async () => {
    const d = new SahteDrive({ gecikme: 250 }).ekle('f', { a: 1 });
    const t0 = d.modifiedTime('f');
    const r = d.jsonDrive('X');
    const okunan = r.jsonOku('f');
    await vi.advanceTimersByTimeAsync(249);
    expect(d.gunluk[0].bitis).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await okunan).toEqual({ a: 1 });
    const yaz = r.jsonYaz('f', { a: 2 });
    await vi.advanceTimersByTimeAsync(250);
    await yaz;
    expect(d.modifiedTime('f') > t0).toBe(true);
    expect(d.icerik('f')).toEqual({ a: 2 });
    expect(d.gunluk.map(c => [c.cihaz, c.islem, c.sonuc])).toEqual([['X', 'read', 'tamam'], ['X', 'write', 'tamam']]);
  });

  it('çevrimdışı: TypeError (fetch gibi); hataVer n\'inci eşleşen çağrıda bir kez; kapı açılınca devam', async () => {
    const d = new SahteDrive().ekle('f', { a: 1 });
    const r = d.readingDrive();
    d.cevrimdisi = true;
    await expect(r.modifiedTime('f', 'pg')).rejects.toBeInstanceOf(TypeError);
    d.cevrimdisi = false;
    d.hataVer({ islem: 'read', kacinci: 2 }, new Error('ikinci'));
    await expect(r.read('f', 'pg')).resolves.toEqual({ a: 1 });
    await expect(r.read('f', 'pg')).rejects.toThrow('ikinci');
    await expect(r.read('f', 'pg')).resolves.toEqual({ a: 1 });
    const k = d.kapi({ islem: 'write' });
    let bitti = false;
    const w = r.write('f', { a: 3 }, 'pg', false).then(() => { bitti = true; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(bitti).toBe(false);
    k.ac();
    await w;
    expect(d.icerik('f')).toEqual({ a: 3 });
  });

  it('pdfDrive: durum, revizyonlar, keepForever, yükleme yeni sürüm (P5/P6 için)', async () => {
    const d = new SahteDrive().ekleBayt('pdf', new Uint8Array([1, 2, 3]));
    const p = d.pdfDrive();
    const once = await p.durum('pdf');
    expect(once).toMatchObject({ canEdit: true, trashed: false });
    await p.keepRevision('pdf', once.headRevisionId);
    expect((await p.listRevisions('pdf')).revisions).toEqual([{ id: once.headRevisionId, keepForever: true }]);
    const r = await p.uploadMedia('pdf', new Uint8Array([9]));
    expect(r.headRevisionId).not.toBe(once.headRevisionId);
    expect(await p.modifiedTime('pdf')).toBe(r.modifiedTime);
    expect([...d.bayt('pdf')]).toEqual([9]);
  });
});

// KARAR 3 "BÜTÜN yazıcılar": DriveSaver (kapak, raflar/oda) and the book wizard's shelf entry (kitapOlustur rafaKaydet)
// go through the same per-file queue as jsonDegistir and ReadingSaver. Timing (latency 100 ms, all from the same tab):
// B (jsonDegistir) modifiedTime 0-100, read 100-200, modifiedTime 200-300, write 300-400; A (DriveSaver) starts at 250.
// Without the queue A reads at 350 (before B's write) and writes at 450 over it: B's change is lost (DriveSaver has
// no modifiedTime check). With the queue A starts after B's write and keeps both.
describe('KARAR 3 · DriveSaver ve kitap sihirbazının raf kaydı da aynı sırada', () => {
  const kayitUi = () => ({ saving: vi.fn(), saved: vi.fn(), failed: vi.fn<SaveUi['failed']>(), warn: vi.fn() });
  const KITAPLIK = 'lib';
  const kitaplik = () => ({ surum: 1, raflar: [{ id: 'r1', ad: 'Raf 1', kitaplar: ['a'] }, { id: 'raf-2', ad: 'Raf 2', kitaplar: [] }], oda: { duvar: '#fff' }, ayarlar: { dil: 'tr' }, bilinmeyen: 7 });
  const kayitci = () => {
    const loc: DriveLocation = { rootId: 'kok', libraryFileId: KITAPLIK, bookFolderIds: new Map([['pg', 'klasor-pg']]), bookFileIds: new Map([['pg', KITAP_JSON]]) };
    const library = parseLibrary({ surum: 1, raflar: [{ id: 'r1', ad: 'Raf 1', kitaplar: ['a', 'pg'] }, { id: 'raf-2', ad: 'Raf 2', kitaplar: [] }], oda: { duvar: '#eee' } });
    const book = { id: 'pg', kapak: { renk: '#abcdef', stil: 'deri', extra: {} } } as unknown as Book;
    const u = kayitUi();
    return { saver: new DriveSaver(loc, { library, books: new Map([['pg', book]]) }, u), u };
  };
  // one device's calls on the file are all done before the other's begin (no overlap)
  const sirayla = (cagrilar: SahteCagri[]) => {
    const cihazlar = [...new Set(cagrilar.map(c => c.cihaz))];
    const [ilk, ikinci] = cihazlar.map(x => cagrilar.filter(c => c.cihaz === x));
    return cihazlar.length === 2 && Math.max(...ilk.map(c => c.bitis!)) <= Math.min(...ikinci.map(c => c.basla));
  };
  const MODLAR = [['navigator.locks (Node\'da da var)', false], ['Web Locks yok: sekme içi sıra', true]] as const;
  beforeEach(() => { vi.stubGlobal('window', globalThis); });
  afterEach(() => { yonlendir.drive = null; vi.unstubAllGlobals(); });

  it.each(MODLAR)('kitap.json: DriveSaver kapak + İçindekiler (jsonDegistir) aynı anda → ikisi de kalır · %s', async (_ad, kilitsiz) => {
    if (kilitsiz) vi.stubGlobal('navigator', { locks: undefined });
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAP_JSON, kitap());
    yonlendir.drive = d.jsonDrive('A');
    const { saver, u } = kayitci();
    const icindekiler = icindekilerDuzenle(d, 'B');
    await vi.advanceTimersByTimeAsync(250);
    saver.coverChanged('pg');
    const kapak = saver.bekleyenleriYaz();
    await vi.runAllTimersAsync();
    await kapak;
    expect(await icindekiler).toBe(true);
    expect(u.failed).not.toHaveBeenCalled();
    expect(saver.hasUnsaved).toBe(false);
    const j = d.icerik(KITAP_JSON) as any;
    expect(j.kapak).toEqual({ renk: '#abcdef', stil: 'deri' });
    expect(icindekilerVar(j)).toBe(true);
    expect(sirayla(d.cagrilar(undefined, KITAP_JSON))).toBe(true);
  });

  it.each(MODLAR)('kitaplik.json: DriveSaver raflar/oda + dil tercihi (jsonDegistir) aynı anda → ikisi de kalır · %s', async (_ad, kilitsiz) => {
    if (kilitsiz) vi.stubGlobal('navigator', { locks: undefined });
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAPLIK, kitaplik());
    yonlendir.drive = d.jsonDrive('A');
    const { saver, u } = kayitci();
    const dil = dilTercihiYaz(d.jsonDrive('B'), KITAPLIK, 'en');
    await vi.advanceTimersByTimeAsync(250);
    saver.libraryChanged();
    const raf = saver.bekleyenleriYaz();
    await vi.runAllTimersAsync();
    await raf;
    expect(await dil).toBe(true);
    expect(u.failed).not.toHaveBeenCalled();
    const j = d.icerik(KITAPLIK) as any;
    expect(j.raflar[0].kitaplar).toEqual(['a', 'pg']);   // A's shelf
    expect(j.ayarlar.dil).toBe('en');                     // B's language
    expect(j.bilinmeyen).toBe(7);
    expect(sirayla(d.cagrilar(undefined, KITAPLIK))).toBe(true);
  });

  it.each(MODLAR)('kitaplik.json: yeni kitabın raf kaydı (kitapOlustur) + dil tercihi aynı anda → ikisi de kalır · %s', async (_ad, kilitsiz) => {
    if (kilitsiz) vi.stubGlobal('navigator', { locks: undefined });
    const d = new SahteDrive({ gecikme: 100 }).ekle(KITAPLIK, kitaplik());
    const js = d.jsonDrive('A');
    // the wizard's folders and kitap.json: at once, in memory (only kitaplik.json is on sahteDrive)
    const drive: KitapOlusturDrive = {
      adlaAra: async () => [],
      defterKokAra: async () => [{ id: 'kok', name: 'Defter Library' }],
      kokCocuklari: async id => id === 'kok' ? [{ id: 'kitaplar', name: 'kitaplar', mimeType: FOLDER_MIME }, { id: KITAPLIK, name: 'kitaplik.json', mimeType: 'application/json' }] : [],
      yeniId: async () => 'tek-id',
      yeniIdler: async n => Array.from({ length: n }, (_, i) => 'id' + (i + 1)),
      olustur: async meta => ({ id: meta.id! }),
      islemleAra: async () => [],
      cocukAra: async () => [],
      ogeBilgisi: async id => ({ id, name: id }),
      oge: async () => null,
      islemAra: async () => [],
      jsonOku: id => js.jsonOku(id),
      degisimZamani: id => js.degisimZamani(id),
      jsonYaz: (id, obj) => js.jsonYaz(id, obj)
    };
    const plan = kitapPlani({ kitapAdi: 'Mathe 2', rafId: 'raf-2', renk: '#24476b', mevcutIdler: [], uniteler: [{ ad: 'Logik', konular: ['Aussagenlogik'] }] });
    const olustur = kitapOlustur(drive, yeniKitapIslemi('islem-1', plan), { kilitAcik: true, kokKaynagi: 'defterKok', kokId: 'kok', yazabilir: () => true, bekleMs: 0 });
    const dil = dilTercihiYaz(d.jsonDrive('B'), KITAPLIK, 'en');
    await vi.runAllTimersAsync();
    expect(await olustur).toMatchObject({ kitapId: 'mathe-2', rafa: 'raf-2' });
    expect(await dil).toBe(true);
    const j = d.icerik(KITAPLIK) as any;
    expect(j.raflar[1].kitaplar).toEqual(['mathe-2']);
    expect(j.ayarlar.dil).toBe('en');
    expect(sirayla(d.cagrilar(undefined, KITAPLIK))).toBe(true);
  });
});

// ======================================================================================================================
// D2-2 P6 · B's Drive context: the rows V4, V5, V6 (pen), V13, V15, V16 and the façade's routing (Okuyucu.ts).
// The pen's data path is the real DriveUploader (kalem/pdfKayit.ts) on sahteDrive's pdfDrive; "the device" is a
// PendingStore in memory that outlives a "page". The façade runs with stand-in sides (OkuyucuTaraf is P5's file).
// ======================================================================================================================

// the device's pen records (IndexedDB "defter-kalem"): survives a page close
class CihazDepo implements PendingStore {
  ok = true;
  readonly kayitlar = new Map<string, PendingRecord>();
  async get(id: string) { const r = this.kayitlar.get(id); return r ? structuredClone(r) : null; }
  async put(r: PendingRecord) { this.kayitlar.set(r.fileId, structuredClone(r)); }
  async delete(id: string) { this.kayitlar.delete(id); }
  async listIds() { return [...this.kayitlar.keys()]; }
}
// the PDF's Defter strokes as JSON bytes (the real pdf-lib reader/writer has its own tests)
const kodla = (p: PageStrokes) => new TextEncoder().encode(JSON.stringify([...p]));
const coz = async (b: Uint8Array): Promise<PageStrokes> => new Map(JSON.parse(new TextDecoder().decode(b)));
const yazPdf = async (b: Uint8Array, degisen: PageStrokes) => { const p = await coz(b); for (const [i, l] of degisen) p.set(i, l); return kodla(p); };
const kalemCizgi = (id: string): Stroke => ({ id, arac: 'kalem', renk: '#222222', kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30] });
const PDF = 'pdf-1';
const kayit = (d: SahteDrive, id = PDF, cizgi = 's1'): PendingRecord =>
  ({ fileId: id, kaynakModifiedTime: d.modifiedTime(id), dosyaAdi: 'blatt1.pdf', eklenen: [{ sayfa: 0, stroke: kalemCizgi(cizgi) }], silinenIdler: [], guncelleme: 't' });
const dosyadakiCizgiler = async (d: SahteDrive, id = PDF) => [...(await coz(d.bayt(id))).values()].flat().map(s => s.id);
const pdfDeps = (d: SahteDrive, cihaz: string): UploadDeps => ({ drive: d.pdfDrive(cihaz), bytes: async id => d.bayt(id), read: coz, write: yazPdf });
// one page's uploader; done = the record goes (OkuyucuTaraf.fileUploaded rebases it; nothing was drawn meanwhile here)
function yukleyici(d: SahteDrive, cihaz: string, depo: CihazDepo) {
  const durum = vi.fn<UploaderHooks['status']>();
  const u = new DriveUploader(pdfDeps(d, cihaz), { record: id => depo.get(id), done: x => depo.delete(x.fileId), status: durum });
  birak.push(() => u.dispose());
  return { u, durum };
}

describe('V4 / V16 · B\'de konu ya da dosya çöpe, A\'da aynı dosya bekleyen kayıtla açık (kalem kaydı)', () => {
  beforeEach(() => { yedekBelleginiSifirla(); });

  it('çöpteki dosyaya yükleme sessizce atlanır, kayıt cihazda kalır; Geri al → aynı dosya id\'sine yüklenir', async () => {
    const d = new SahteDrive().ekleBayt(PDF, kodla(new Map()));
    const depo = new CihazDepo();
    await depo.put(kayit(d));                               // A's strokes, not in Drive yet
    const { u, durum } = yukleyici(d, 'A', depo);
    d.ayarla(PDF, { trashed: true });                       // B: the topic (and so its files) to the trash
    await u.request([PDF]);
    expect(d.cagrilar('upload')).toHaveLength(0);           // never into a file in the trash
    expect(await depo.listIds()).toEqual([PDF]);            // the record stays on the device
    expect(durum.mock.calls.map(c => c[0].tur)).not.toContain('hata');
    d.ayarla(PDF, { trashed: false });                      // "Geri al"
    await u.request([PDF]);
    expect(d.cagrilar('upload').map(c => c.dosya)).toEqual([PDF]);   // the same file id
    expect(await dosyadakiCizgiler(d)).toEqual(['s1']);
    expect(await depo.listIds()).toEqual([]);
    expect(durum).toHaveBeenLastCalledWith({ tur: 'kaydedildi' }, PDF);
  });

  it('konu taşınınca dosya id\'leri değişmez: bekleyen kayıt taşıma sonrası aynı dosyaya gider', async () => {
    const d = new SahteDrive().ekleBayt(PDF, kodla(new Map()));
    const depo = new CihazDepo();
    await depo.put(kayit(d));
    // the move itself is Drive folders + kitap.json (konuTasiYaz); the PDF's id and content stay
    const { u } = yukleyici(d, 'A', depo);
    await u.request(await depo.listIds());
    expect(d.cagrilar('upload').map(c => c.dosya)).toEqual([PDF]);
    expect(await dosyadakiCizgiler(d)).toEqual(['s1']);
  });

  it('V16 uyarısı: çöp penceresi öteki kitabın bekleyen kaydını sayar ve "öteki kitapta da açık" der; tek kitapta söylemez', async () => {
    const toastlar: string[] = [];
    vi.doMock('../ui/toast', () => ({ toast: (m: string) => { toastlar.push(m); }, toastUzat: () => {} }));
    const ac = vi.fn();
    vi.doMock('../ui/copOnay', () => ({ copOnayAc: ac }));
    vi.resetModules();
    try {
      const { copAkisiKur } = await import('../ui/copAkisi');
      const { t: tt } = await import('../dil');             // the fresh modules' language (as the dialog's)
      const g = (oteki?: (id: string) => boolean) => copAkisiKur({
        kilitAcik: () => true, kokKaynagi: () => null, yazabilir: () => true,
        loc: () => ({ rootId: 'kok', bookFolderIds: new Map(), bookFileIds: new Map() }) as unknown as DriveLocation,
        icApi: {} as never, kitapApi: {} as never, dosyaApi: {} as never, baglanti: () => null,
        bekleyenKalem: async () => [PDF],                   // the shared pen queue: A's record is in it
        ...(oteki ? { otekiTaraftaAcik: oteki } : {}),
        bekleyenFoto: async () => [], oncesi: async () => {}, mesgul: () => null, kitaplikYenile: async () => {}, girisYap: async () => {},
      });
      const istek = {
        kitap: { id: 'pg', surum: 2 } as unknown as Book, konu: 'U1/K1', konuKlasorId: 'k1',
        hedef: { materyal: 'uebungen' as const, dosya: { id: PDF, name: 'blatt1.pdf' } as never, cozum: null, sadeceCozum: false, etiket: 'Übung · blatt1.pdf' },
        kalemYukleniyor: () => false, bitti: vi.fn(), geriGeldi: vi.fn(),
      };
      // the same file open on both sides (B asks; A has the waiting strokes)
      g(id => id === PDF).dosyaCopIste(istek);
      const oz = await ac.mock.calls[0][0].onizle();
      expect(oz).toMatchObject({ dosya: 1, bekleyen: 1 });   // the dialog's warning step (copOnayDurumu: bekleyen > 0)
      expect(toastlar).toEqual([tt('iki.cop.otekiBekleyen', { n: 1 })]);
      // one book only (or the flag off: main.ts gives the hook, Okuyucu.ts answers false): the old dialog only
      toastlar.length = 0;
      g(() => false).dosyaCopIste(istek);
      expect(await ac.mock.calls[1][0].onizle()).toMatchObject({ bekleyen: 1 });
      g().dosyaCopIste(istek);
      expect(await ac.mock.calls[2][0].onizle()).toMatchObject({ bekleyen: 1 });
      expect(toastlar).toEqual([]);
    } finally {
      vi.doUnmock('../ui/toast'); vi.doUnmock('../ui/copOnay'); vi.resetModules();
    }
  });
});

// the service's side callbacks (as okuyucuServis.test.ts)
function servisKancalari(o: Partial<OkuyucuServisKancalari> = {}): OkuyucuServisKancalari {
  return {
    pendingSnapshot: () => null, kayitYazildi: () => {},
    yukleme: { record: async () => null, done: () => {}, status: () => {} },
    foto: () => ({ depo: { kaydet: async () => {}, durumGuncelle: async () => null, sil: async () => {} }, ortam: () => ({}) as never, ui: { durum: () => {}, basari: () => {}, hata: () => {} } }),
    yer: () => null, ocrYenilendi: () => {},
    temiz: { sahte: () => null, boyut: async () => ({ width: 1, height: 1 }), tercih: () => ({ acik: true, stil: 'tukenmez' }) as never, degisti: () => {} },
    ...o,
  };
}

describe('V5 · B kapanırken yükleme sürüyor', () => {
  beforeEach(() => { yedekBelleginiSifirla(); });

  it('yükleme biter, durumu A\'da görünür; A\'nın kirli dosyası modelde kalır', async () => {
    const d = new SahteDrive().ekleBayt('pdf-b', kodla(new Map()));
    const depo = new CihazDepo();
    await depo.put(kayit(d, 'pdf-b', 'b1'));               // B's strokes on its file
    const s = new OkuyucuServis();
    let bDosyalari = ['pdf-b'];
    const aDurum = vi.fn<UploaderHooks['status']>(), bDurum = vi.fn<UploaderHooks['status']>();
    const aBitti = vi.fn((x: Uploaded) => depo.delete(x.fileId)), bBitti = vi.fn((x: Uploaded) => depo.delete(x.fileId));
    s.tarafKaydet('a', servisKancalari({ dosyaVar: id => id === 'pdf-a', yukleme: { record: id => depo.get(id), done: aBitti, status: aDurum } }));
    s.tarafKaydet('b', servisKancalari({ dosyaVar: id => bDosyalari.includes(id), yukleme: { record: id => depo.get(id), done: bBitti, status: bDurum } }));
    Object.assign(s.uploadDeps, pdfDeps(d, 'A'));
    birak.push(() => s.uploader.dispose());
    // A has strokes of its own in the model (not uploaded yet)
    const pdf = await PDFDocument.create(); pdf.addPage([200, 200]);
    const baytlar = await pdf.save();
    await s.penModel.ensure('pdf-a@v1', async () => baytlar);
    s.penModel.add('pdf-a@v1', 0, kalemCizgi('a1'));

    const kapi = d.kapi({ islem: 'upload', dosya: 'pdf-b' });   // the upload is on its way
    const yukleme = s.uploader.request(['pdf-b']);
    await vi.advanceTimersByTimeAsync(0);
    expect(bDurum).toHaveBeenCalledWith({ tur: 'kaydediliyor' }, 'pdf-b');
    // B closes (its pages go; the manager tells the service: one side is still open)
    const a = { open: true, isOkuyucuOpen() { return this.open; }, keydown: vi.fn(), resize: vi.fn() };
    const b = { open: false, isOkuyucuOpen() { return this.open; }, keydown: vi.fn(), resize: vi.fn() };
    bDosyalari = [];
    new OkuyucuYonetici({ a, b }, s).kapandi();
    bDurum.mockClear();
    kapi.ac();
    await yukleme;
    await s.uploader.idle();
    expect(await dosyadakiCizgiler(d, 'pdf-b')).toEqual(['b1']);   // the upload finished
    expect(aBitti).toHaveBeenCalledWith(expect.objectContaining({ fileId: 'pdf-b' }));
    expect(aDurum).toHaveBeenCalledWith({ tur: 'kaydedildi' }, 'pdf-b');   // its status on A
    expect(bDurum).not.toHaveBeenCalled();
    expect(bBitti).not.toHaveBeenCalled();
    expect(await depo.listIds()).toEqual([]);
    expect(s.penModel.dirtyFileIds()).toEqual(['pdf-a']);   // A's dirty file stays in the model
    expect(s.penModel.strokes('pdf-a@v1', 0).map(x => x.id)).toEqual(['a1']);
  });
});

describe('V6 kalem tarafı · iki taraf kapanır, yükleme sürerken sayfa kapanır', () => {
  beforeEach(() => { yedekBelleginiSifirla(); });

  it('kalem kaydı cihazda kalır; sonraki açılışta aynı dosyaya yüklenir, çizgi kaybı 0', async () => {
    const d = new SahteDrive().ekleBayt(PDF, kodla(new Map([[0, [kalemCizgi('eski')]]])));
    const depo = new CihazDepo();
    await depo.put(kayit(d));
    d.kapi({ islem: 'upload', cihaz: 'sayfa1' });          // never arrives: the page closes first
    const s1 = yukleyici(d, 'sayfa1', depo);
    void s1.u.request([PDF]);
    await vi.advanceTimersByTimeAsync(0);
    s1.u.dispose();                                         // the page is gone (its promise never settles)
    expect(await dosyadakiCizgiler(d)).toEqual(['eski']);  // nothing reached Drive
    expect(await depo.listIds()).toEqual([PDF]);            // the record is on the device
    const s2 = yukleyici(d, 'sayfa2', depo);                // the next opening asks for the device's records
    await s2.u.request(await depo.listIds());
    expect((await dosyadakiCizgiler(d)).sort()).toEqual(['eski', 's1']);
    expect(await depo.listIds()).toEqual([]);
    expect(s2.durum).toHaveBeenLastCalledWith({ tur: 'kaydedildi' }, PDF);
  });
});

describe('V13 kalem tarafı · oturum yükleme sırasında biter', () => {
  beforeEach(() => { yedekBelleginiSifirla(); });

  it('yükleme durur, kayıt cihazda kalır, hata gösterilmez; giriş yapılınca aynı dosyaya gider', async () => {
    const d = new SahteDrive().ekleBayt(PDF, kodla(new Map()));
    const depo = new CihazDepo();
    await depo.put(kayit(d));
    await depo.put(kayit(d.ekleBayt('pdf-2', kodla(new Map())), 'pdf-2', 's2'));
    d.hataVer({ islem: 'durum', dosya: PDF }, () => new SessionExpired());
    const { u, durum } = yukleyici(d, 'A', depo);
    await u.request([PDF, 'pdf-2']);
    expect(d.cagrilar('upload')).toHaveLength(0);           // stopped: pdf-2 not tried either
    expect((await depo.listIds()).sort()).toEqual([PDF, 'pdf-2']);
    expect(durum).toHaveBeenLastCalledWith({ tur: 'bos' }, PDF);   // no error text: the sign-in box says it
    await u.request(await depo.listIds());                  // signed in again (main.ts → the reader asks again)
    expect(d.cagrilar('upload').map(c => c.dosya).sort()).toEqual([PDF, 'pdf-2']);
    expect(await depo.listIds()).toEqual([]);
  });
});

describe('V15 · B\'nin konusuna foto, A yüklerken', () => {
  it('foto B\'nin konusuna gider, sonucu ve bildirimi B\'de; A\'nın eklemesi A\'da', async () => {
    const s = new OkuyucuServis();
    const kayitlar = new Map<string, BekleyenFoto>();
    const depo = {
      kaydet: async (k: BekleyenFoto) => { kayitlar.set(k.islemId, structuredClone(k)); },
      durumGuncelle: async (id: string, f: (k: BekleyenFoto) => BekleyenFoto) => { const k = kayitlar.get(id); if (!k) return null; const y = f(k); kayitlar.set(id, y); return y; },
      sil: async (id: string) => { kayitlar.delete(id); },
    };
    const gidenler: string[] = [];
    let aKapi!: () => void;
    const aBekle = new Promise<void>(r => { aKapi = r; });
    const ekle = async (konu: string, _j: unknown, _o: unknown, sec: { islemId?: string }) => {
      if (konu === 'konu-a') await aBekle;                 // A's upload is slow
      gidenler.push(konu);
      return { tur: 'eklendi', fileId: `ozet-${konu}`, ad: 'ozet.pdf', eskiSayfa: 2, yeniSayfa: 3, zatenVardi: false, islemId: sec.islemId! } as KonuyaEklendi;
    };
    const ui = (ad: string, l: string[]) => ({ durum: () => {}, basari: (k: BekleyenFoto) => { l.push(`${ad}:${k.konuKlasorId}`); }, hata: (k: BekleyenFoto) => { l.push(`${ad}-hata:${k.konuKlasorId}`); } });
    const sonuc: string[] = [];
    const bitti: string[] = [];
    s.tarafKaydet('a', servisKancalari({ foto: () => ({ depo, ortam: () => ({}) as never, ui: ui('a', sonuc), ekle: ekle as never, bitti: k => { bitti.push(`a:${k.konuKlasorId}`); } }) }));
    s.tarafKaydet('b', servisKancalari({ foto: () => ({ depo, ortam: () => ({}) as never, ui: ui('b', sonuc), bitti: k => { bitti.push(`b:${k.konuKlasorId}`); } }) }));
    const jpeg = { bytes: new Uint8Array([1, 2, 3]), width: 10, height: 20 };
    const girdi = (konu: string) => ({ kitapAdi: 'Kitap', konuKlasorId: konu, konuBaslik: konu, hedefAd: 'ozet.pdf', jpegler: [jpeg] }) as never;
    await s.fotoBaslat('a', girdi('konu-a'));               // A: uploading
    await s.fotoBaslat('b', girdi('konu-b'));               // B: its own topic, while A's goes on
    await vi.advanceTimersByTimeAsync(0);
    aKapi();
    await s.photoAdder.bekle();
    await vi.advanceTimersByTimeAsync(0);
    expect(gidenler).toEqual(['konu-a', 'konu-b']);         // each to its own topic (one queue)
    expect(sonuc).toEqual(['a:konu-a', 'b:konu-b']);        // the notice on the side that added it
    expect(bitti).toEqual(['a:konu-a', 'b:konu-b']);
    expect(kayitlar.size).toBe(0);
  });
});

// ---- the façade (Okuyucu.ts) with stand-in sides: which side each hook reaches ----

type SahteTarafT = {
  s: { ad: 'a' | 'b' }; open: boolean; yonetici: unknown;
  book: { id: string; baslik: string } | null; topic: { klasor: string; title: string } | null; pages: { dosyaId: string }[];
  cagri: string[]; eklenen: string[]; afterAdding: (k: { konuBaslik: string }, metin: string, r: unknown) => Promise<void>;
};
type SahteKabukT = { b: SahteTarafT | null; acik: boolean; s: { darKapat?: boolean }; goster(): SahteTarafT };
const cephe = vi.hoisted(() => ({ kilit: true, driveYaz: true, taraflar: [] as unknown[], toastlar: [] as string[], kabuk: null as unknown, servis: null as null | { saver: { flush: () => void } }, pencere: [] as [string, () => void][] }));

async function cepheYukle(o: { kilit?: boolean; driveYaz?: boolean } = {}) {
  cephe.kilit = o.kilit ?? true; cephe.driveYaz = o.driveYaz ?? true; cephe.taraflar = []; cephe.toastlar = []; cephe.kabuk = null; cephe.pencere = [];
  class SahteTaraf {
    open = false; yonetici: unknown = null; book: SahteTarafT['book'] = null; topic: SahteTarafT['topic'] = null;
    pages: { dosyaId: string }[] = []; cagri: string[] = []; current = { unit: 0, topic: 0 }; folder = 'f';
    eklenen: string[] = [];
    constructor(_kok: unknown, readonly s: { ad: 'a' | 'b' }) { cephe.taraflar.push(this); }
    isOkuyucuOpen = () => this.open;
    setKlasorAcma = () => { this.cagri.push('klasorAcma'); };
    setDosyaCop = () => { this.cagri.push('dosyaCop'); };
    setSayfaIsi = () => { this.cagri.push('sayfaIsi'); };
    setIcindekilerBaglami = (b: unknown) => { this.cagri.push(`icBaglam:${b === null ? 'null' : 'var'}`); };
    forgetBook = () => { this.cagri.push('forgetBook'); };
    okuyucuOturumKapandi = () => { this.cagri.push(`oturumKapandi:${this.open ? 'acik' : 'kapali'}`); };
    okuyucuYolTasi = (kitapId: string, eski: string, yeni: string) => {
      this.cagri.push('yolTasi');
      if (this.book?.id === kitapId && this.topic?.klasor === eski) this.topic.klasor = yeni;
    };
    konuSayfaIsiVar = async (kitapId: string, yol: string) => this.book?.id === kitapId && this.topic?.klasor === yol && this.cagri.includes('isVar');
    afterAdding = async (_k: { konuBaslik: string }, metin: string) => { this.eklenen.push(metin); };
    closeOkuyucu = () => { if (!this.open) return; this.open = false; this.cagri.push('kapandi'); };
    initOkuyucu = () => {}; keydown = vi.fn(); resize = vi.fn();
  }
  class SahteKabuk {
    b: SahteTaraf | null = null; acik = false; gecis = false;
    constructor(readonly s: { kur(kok: unknown): { taraf: SahteTaraf }; darKapat?: boolean }) { cephe.kabuk = this; }
    bagla() {}
    duzen = () => 'yan';
    goster = () => { if (!this.b) this.b = this.s.kur({ addEventListener: () => {}, querySelectorAll: () => [] }).taraf; this.acik = true; this.b.open = true; return this.b; };
    gizle = () => { if (!this.acik) return; this.acik = false; this.b?.closeOkuyucu(); };
    takas = () => {};
  }
  vi.doMock('./OkuyucuTaraf', () => ({ OkuyucuTaraf: SahteTaraf }));
  vi.doMock('./okuyucuServis', () => ({ OkuyucuServis: class { sonTarafKapandi = vi.fn(); budget = {}; saver = { flush: vi.fn() }; constructor() { cephe.servis = this; } } }));
  vi.doMock('../ui/toast', () => ({ toast: (m: string) => { cephe.toastlar.push(m); } }));
  vi.doMock('./ikiKitap', () => ({ aBoyutu: () => ({}), ikiKitapAcik: () => false, ikiKitapKilidi: () => cephe.kilit, IkiKitapKabugu: SahteKabuk, kutu: () => () => ({}) }));
  vi.doMock('./ikiKitapBayrak', async orig => {
    const m = await orig<typeof import('./ikiKitapBayrak')>();
    // D2-2 merge: the merged flag is driveYaz off; "flag closed" (cephe.driveYaz) is now built explicitly
    return { ...m, B_KAPALI: m.bKapali({ driveYaz: cephe.driveYaz }) };
  });
  vi.doMock('./ortaCizgi', () => ({ ortaCizgiKur: () => () => {} }));
  vi.doMock('./ikinciTaraftaAc', () => ({ ikinciTaraftaAc: async () => false }));
  vi.doMock('../ui/IcindekilerKitabi', () => ({ IcindekilerKitabi: class { initReader() {} openReader() {} keydown() {} } }));
  vi.doMock('./okumaDurumu', () => ({ markOpened: () => {} }));
  vi.doMock('../ui/ekran', () => ({ viewSize: () => ({ w: 1180, h: 820 }) }));
  const belge = Object.assign(new EventTarget(), { getElementById: () => null });
  vi.stubGlobal('document', belge);
  vi.stubGlobal('window', {});
  vi.stubGlobal('addEventListener', (tur: string, f: () => void) => { cephe.pencere.push([tur, f]); });
  vi.resetModules();
  const m = await import('./Okuyucu');
  const { t: tt } = await import('../dil');                 // the fresh modules' language (the façade's toasts)
  m.initOkuyucu(() => null);
  const a = cephe.taraflar[0] as SahteTarafT;
  const kabuk = cephe.kabuk as SahteKabukT;
  // A has the topic open; B opens the same book and topic (or another)
  const ac = (x: SahteTarafT, kitap = 'pg', klasor = 'U1/K1') => {
    x.open = true; x.book = { id: kitap, baslik: kitap === 'pg' ? 'Programlamaya Giriş' : 'Mathe' };
    x.topic = { klasor, title: klasor.split('/')[1] }; x.pages = [{ dosyaId: PDF }];
  };
  ac(a);
  const bAc = (kitap?: string, klasor?: string) => { const b = kabuk.goster(); ac(b, kitap, klasor); return b; };
  return { m, a, kabuk, bAc, belge, tt };
}
const MODULLER = ['./OkuyucuTaraf', './okuyucuServis', '../ui/toast', './ikiKitap', './ikiKitapBayrak', './ortaCizgi', './ikinciTaraftaAc', '../ui/IcindekilerKitabi', './okumaDurumu', '../ui/ekran'];

describe('D2-2 P6 · cephe (Okuyucu.ts): B\'nin Drive bağlamı kapali.driveYaz arkasında', () => {
  afterEach(() => { for (const x of MODULLER) vi.doUnmock(x); vi.unstubAllGlobals(); vi.resetModules(); });

  it('bayrak kapalı (bugün): her kanca yalnız A\'ya; oturum kapanınca B açık kalır (bugünkü gibi); dar ekran kapatma yok', async () => {
    const { m, a, kabuk, bAc } = await cepheYukle({ driveYaz: true });
    const b = bAc();
    m.setKlasorAcma(() => null); m.setDosyaCop(null); m.setSayfaIsi(null); m.setIcindekilerBaglami(null); m.forgetBook();
    expect(m.okuyucuYolTasi('pg', 'U1/K1', 'U2/K1')).toBe(false);
    m.okuyucuOturumKapandi(); m.okuyucuOturumDoldu();
    expect(a.cagri).toEqual(['klasorAcma', 'dosyaCop', 'sayfaIsi', 'icBaglam:null', 'forgetBook', 'yolTasi', 'oturumKapandi:acik']);
    expect(b.cagri).toEqual([]);
    expect([a.topic!.klasor, b.topic!.klasor]).toEqual(['U2/K1', 'U1/K1']);
    expect([kabuk.acik, b.open]).toEqual([true, true]);
    expect(cephe.toastlar).toEqual([]);
    expect(m.dosyaIkiTaraftaAcik(PDF)).toBe(false);
    expect(kabuk.s.darKapat).toBe(false);
    await b.afterAdding({ konuBaslik: 'K1' }, 'eklendi', null);   // not wrapped
    expect(b.eklenen).toEqual(['eklendi']);
  });

  it('?ikiKitap=0 (kapalı): B hiç kurulmaz, kancalar yalnız A\'ya (bugünkü yol)', async () => {
    const { m, a, kabuk } = await cepheYukle({ kilit: false, driveYaz: false });
    expect(kabuk).toBeNull();
    m.setSayfaIsi(null); m.okuyucuOturumKapandi(); m.okuyucuOturumDoldu();
    expect(a.cagri).toEqual(['sayfaIsi', 'oturumKapandi:acik']);
    expect(cephe.taraflar).toHaveLength(1);
    expect(cephe.toastlar).toEqual([]);
  });

  it('bayrak açık: sayfa işi, dosya çöpü, klasör açma, içindekiler bağlamı ve kitabı unutma iki tarafa; B sonradan kurulunca son bağlamı alır', async () => {
    const { m, a, kabuk, bAc } = await cepheYukle({ driveYaz: false });
    expect(kabuk.s.darKapat).toBe(true);
    m.setIcindekilerBaglami({ dinle: () => () => {} } as never);   // before B exists
    const b = bAc();
    expect(b.cagri).toEqual(['icBaglam:var']);              // B took it when it was built
    m.setKlasorAcma(() => null); m.setDosyaCop(null); m.setSayfaIsi(null); m.setIcindekilerBaglami(null); m.forgetBook();
    const ortak = ['klasorAcma', 'dosyaCop', 'sayfaIsi', 'icBaglam:null', 'forgetBook'];
    expect(a.cagri).toEqual(['icBaglam:var', ...ortak]);
    expect(b.cagri).toEqual(['icBaglam:var', ...ortak]);
  });

  it('V4: B\'de konu taşınınca A\'da açık aynı konunun yolu da taşınır (true → main.ts "öteki kitapta da"); başka kitap/konu taşınmaz', async () => {
    const { m, a, bAc } = await cepheYukle({ driveYaz: false });
    const b = bAc();
    expect(m.okuyucuYolTasi('pg', 'U1/K1', 'U3/K1')).toBe(true);
    expect([a.topic!.klasor, b.topic!.klasor]).toEqual(['U3/K1', 'U3/K1']);
    expect(m.okuyucuYolTasi('pg', 'U3/K1', 'U4/K1')).toBe(true);
    b.book = { id: 'mathe', baslik: 'Mathe' }; b.topic = { klasor: 'U4/K1', title: 'K1' };
    expect(m.okuyucuYolTasi('pg', 'U4/K1', 'U5/K1')).toBe(false);   // only A has it
    expect([a.topic!.klasor, b.topic!.klasor]).toEqual(['U5/K1', 'U4/K1']);
    expect(b.cagri.filter(x => x === 'yolTasi')).toHaveLength(3);   // B forgets its folder ids each time
    // moving a topic is refused while a page job runs on it, on either side
    b.cagri.push('isVar');
    expect(await m.konuSayfaIsiVar('mathe', 'U4/K1')).toBe(true);
    expect(await m.konuSayfaIsiVar('pg', 'U5/K1')).toBe(false);
  });

  it('V13: oturum kapanınca B kapanır (önce), iki taraf da hesabın kayıtlarını unutur, bildirim bir kez; oturum dolunca da B kapanır, A kalır', async () => {
    const { m, a, kabuk, bAc, tt } = await cepheYukle({ driveYaz: false });
    const b = bAc();
    m.okuyucuOturumKapandi();
    expect(b.cagri).toEqual(['kapandi', 'oturumKapandi:kapali']);   // closed first: its strokes went to the device
    expect(a.cagri).toEqual(['oturumKapandi:acik']);
    expect(kabuk.acik).toBe(false);
    expect(cephe.toastlar).toEqual([tt('iki.oturumKapandi')]);
    m.okuyucuOturumKapandi();                               // B already closed: no second notice
    expect(cephe.toastlar).toHaveLength(1);
    bAc();
    m.okuyucuOturumDoldu();                                 // the session ran out (also mid-upload)
    expect([kabuk.acik, a.open]).toEqual([false, true]);
    expect(cephe.toastlar).toEqual([tt('iki.oturumKapandi'), tt('iki.oturumKapandi')]);
    m.okuyucuOturumDoldu();
    expect(cephe.toastlar).toHaveLength(2);
  });

  it('V15 / V16 yardımcıları: ekleme hedefi odaktaki tarafın kitabı; B\'nin foto bildirimi ikinci kitabı söyler; aynı dosya iki tarafta', async () => {
    const { m, a, bAc, belge, tt } = await cepheYukle({ driveYaz: false });
    const sor = (konu: string) => { const d: { konu: string; kitap?: string; hedefKonu?: string } = { konu }; belge.dispatchEvent(new CustomEvent(m.EKLEME_HEDEFI, { detail: d })); return d; };
    expect(sor('K1').kitap).toBeUndefined();                // B closed: no line (one book)
    const b = bAc('mathe', 'U2/K7');
    const yonetici = a.yonetici as { odakla(x: string): void };
    yonetici.odakla('b');
    expect(sor('K7')).toMatchObject({ kitap: 'Mathe', hedefKonu: 'K7' });
    yonetici.odakla('a');
    expect(sor('K1')).toMatchObject({ kitap: 'Programlamaya Giriş', hedefKonu: 'K1' });
    expect(sor('K7')).toMatchObject({ kitap: 'Mathe' });    // the topic's name decides when it is only on B
    await b.afterAdding({ konuBaslik: 'K7' }, 'ozet.pdf\'e eklendi', null);
    expect(b.eklenen).toEqual([`${tt('iki.ekle.bKonusuna', { konu: 'K7' })} · ozet.pdf'e eklendi`]);
    expect(m.dosyaIkiTaraftaAcik(PDF)).toBe(true);          // both show pdf-1
    b.pages = [{ dosyaId: 'pdf-9' }];
    expect(m.dosyaIkiTaraftaAcik(PDF)).toBe(false);
  });

  // D2-2b: the beforeunload flush moved to the service (okuyucuServis.ts dinleyicileriBagla, with pagehide /
  // visibilitychange), for one book too; the façade binds none any more (no second listener, flag or not).
  // The write itself is tested in okuyucuServis.test.ts ("beforeunload writes the pending pen record").
  it.each([
    ['tek kitap (?ikiKitap=0)', { kilit: false, driveYaz: false }],
    ['iki kitap, bayrak kapalı', { driveYaz: true }],
    ['iki kitap, bayrak açık', { driveYaz: false }],
  ] as const)('9e (D2-2b): cephe beforeunload dinleyicisi bağlamaz; kalem boşaltması servisin · %s', async (_ad, o) => {
    await cepheYukle(o);
    expect(cephe.pencere.filter(([tur]) => tur === 'beforeunload')).toHaveLength(0);
    expect(cephe.servis!.saver.flush).not.toHaveBeenCalled();
  });

  it('main.ts bağları: oturum dolunca B kapanır, taşıma bildirimi "öteki kitapta da", çöp akışı öteki tarafı sorar', () => {
    expect(mainKaynak).toMatch(/setSessionExpiredHandler\(\(\) => \{\r?\n  okuyucuOturumDoldu\(\);/);
    expect(mainKaynak).toMatch(/tasiOtekiDe = okuyucuYolTasi\(is\.kitapId, is\.eskiYol, is\.yeniYol\);/);
    expect(mainKaynak).toMatch(/toast\(t\(tasiOtekiDe \? 'iki\.tasi\.otekiDe' : 'tasi\.bitti'\)/);
    expect(mainKaynak).toMatch(/otekiTaraftaAcik: dosyaIkiTaraftaAcik,/);
  });
});

describe('D2-2 P6 · ?olcum=1 "Yazım" sekmesi (YazimGunlugu)', () => {
  it('her yazımın dosyası, sıra beklemesi, deneme sayısı, sonucu; aynı dosyanın iki işi ayrı satır; Kopyala JSON, Sıfırla boşaltır', async () => {
    const g = new YazimGunlugu();
    birak.push(yazimDinle(d => g.ekle(d)));
    const sira = yazimSirasiYap({ kilitler: null });
    let ac!: () => void;
    const ilk = sira('kj', () => new Promise<string>(r => { ac = () => r('ok'); }), { ad: 'pg/kitap.json' });
    let deneme = 0;
    const ikinci = sira('kj', async () => { deneme = 2; yazimBildir({ dosya: 'kj', ad: 'pg/kitap.json', asama: 'deneme', deneme: 2, zaman: Date.now() }); return 'ok'; }, { ad: 'pg/kitap.json', deneme: () => deneme });
    const ucuncu = sira('raf', () => Promise.reject(new TypeError('Failed to fetch')), { ad: 'kitaplik.json', hataSonucu: () => 'cevrimdisi' }).catch(() => 'x');
    await vi.advanceTimersByTimeAsync(250);
    ac();
    await Promise.all([ilk, ikinci, ucuncu]);
    expect(g.kayitlar.map(k => [k.ad, k.sirada, k.deneme, k.sonuc, k.sira])).toEqual([
      ['pg/kitap.json', false, 1, 'yazildi', 'sekme'],
      ['pg/kitap.json', true, 2, 'yazildi', 'sekme'],
      ['kitaplik.json', false, 1, 'cevrimdisi', 'sekme'],
    ]);
    expect(g.kayitlar[1].bekleme).toBe(250);                // waited for the first
    expect(g.kayitlar[0].sure).toBe(250);
    expect(g.kayitlar[2].hata).toBe('Failed to fetch');
    const metin = g.metin().split('\n');
    expect(metin[0]).toBe(`${t('olcum.yazim.baslik')}: 3`);
    expect(metin[1]).toContain(`${t('olcum.yazim.dosya')} kitaplik.json`);   // newest first
    expect(metin[1]).toContain(`${t('olcum.yazim.sonuc')} ${t('olcum.yazim.sonuc.cevrimdisi')}`);
    expect(metin[2]).toContain(`${t('olcum.yazim.bekleme')} 250 ms · ${t('olcum.yazim.deneme')} 2`);
    expect(JSON.parse(g.json()).kayitlar).toHaveLength(3);
    g.sifirla();
    expect(g.metin().split('\n')).toEqual([`${t('olcum.yazim.baslik')}: 0`, t('olcum.yazim.bos')]);
  });

  it('bekleyen iş "sırada", süren iş "…" görünür; en fazla 50 satır tutulur', () => {
    const g = new YazimGunlugu();
    g.ekle({ dosya: 'a', asama: 'basladi', bekleme: 0, zaman: 1, sira: 'sekmeler' });
    g.ekle({ dosya: 'a', asama: 'sirada', zaman: 2, sira: 'sekmeler' });
    const [, sirada, suren] = g.metin().split('\n');
    expect(sirada).toContain(`${t('olcum.yazim.sonuc')} ${t('olcum.yazim.sirada')}`);
    expect(suren).toContain(`${t('olcum.yazim.sonuc')} …`);
    expect(suren).toContain(t('olcum.yazim.siraSekmeler'));
    for (let i = 0; i < 60; i++) g.ekle({ dosya: `f${i}`, asama: 'bitti', sonuc: 'yazildi', zaman: i });
    expect(g.kayitlar).toHaveLength(50);
    expect(g.kayitlar.at(-1)!.dosya).toBe('f59');
  });
});

// The rest of the table belongs to D2-2 (P5 pen, P6 B's Drive context); P1 only made sahteDrive usable for them.
// D2-2 P6 filled V4, V5, V6 (pen), V13 and V15, V16 above; P5's V1, V2, V5, V11, V12 are in cizimKilidi.test.ts.
describe('V1-V16: P5/P6 satırları', () => {
  it.todo('V7 kalem tarafı: çevrimdışı iki tarafta çizim, sekme yeniden yüklenir → çevrimiçi olunca Drive\'a (P5/P6; okuma kaydı tarafı yukarıda)');
  it.todo('V8 başka cihaz arada PDF\'i değiştirir → 3 deneme, öteki cihazın çizgileri kalır (P5/P6; pdfKayit testi genişler)');
  it.todo('V10 aynı kitap iki tarafta, iki tarafta sayfa değişir → kurdele yalnız son dokunulan taraftan (birim var: okuyucuYonetici kayitYazilsin; e2e P6)');
});
