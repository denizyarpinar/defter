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
import { yazimDinle, yazimSirasiYap, type YazimDurumu, type YazimSirasiFn } from '../drive/yazimSirasi';
import { icindekilerUygula } from '../kitap/icindekiler';
import { kitapPlani } from '../kitap/kitapPlani';
import { parseLibrary } from '../model/parse';
import type { ReadingPatch } from '../model/okumaYamasi';
import type { Book } from '../model/types';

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

// The rest of the table belongs to D2-2 (P5 pen, P6 B's Drive context); P1 only made sahteDrive usable for them.
describe('V1-V16: P5/P6 satırları', () => {
  it.todo('V1 aynı PDF iki tarafta, iki tarafta çizim, 30 sn sonra yükleme → tek yükleme, bütün çizgiler dosyada, iki görüntü aynı (P5/P6)');
  it.todo('V2 A çizerken B aynı dosyaya sayfa ekler → önce çizgiler sonra sayfalar, sürüm iki tarafta, çizgi kaybı 0 (P5/P6)');
  it.todo('V4 B\'de konu taşı / çöp, A\'da aynı konu açık ve bekleyen çizgi var → kayıt cihazda, yol iki tarafta taşınır (P6)');
  it.todo('V5 B kapanırken yükleme sürüyor → yükleme biter, durum A\'da, A\'nın kirli dosyası modelde (P5/P6)');
  it.todo('V6 kalem tarafı: iki taraf kapanır, yükleme sürerken sayfa kapanır → kalem kaydı cihazda, sonraki açılışta (P5/P6; okuma kaydı tarafı yukarıda)');
  it.todo('V7 kalem tarafı: çevrimdışı iki tarafta çizim, sekme yeniden yüklenir → çevrimiçi olunca Drive\'a (P5/P6; okuma kaydı tarafı yukarıda)');
  it.todo('V8 başka cihaz arada PDF\'i değiştirir → 3 deneme, öteki cihazın çizgileri kalır (P5/P6; pdfKayit testi genişler)');
  it.todo('V10 aynı kitap iki tarafta, iki tarafta sayfa değişir → kurdele yalnız son dokunulan taraftan (birim var: okuyucuYonetici kayitYazilsin; e2e P6)');
  it.todo('V11 geri al iki tarafta → son çizgi doğru tarafta kaybolur, Drive\'a da yansır (P5/P6)');
  it.todo('V12 A\'da çizgi sürerken B\'ye dokunuş → B\'de çizgi başlamaz, A\'nın çizgisi bozulmaz (P5/P6)');
  it.todo('V13 oturum kapanınca B de kapanır (P6; okuma kaydı tarafı yukarıda)');
  it.todo('V15 B\'nin konusuna foto, A yüklerken → foto B\'nin konusuna, bildirim B\'de (P6)');
  it.todo('V16 B\'de dosya çöpe, A\'da aynı dosya bekleyen kayıtla açık → uyarı, kayıt cihazda, Geri al ile döner (P6)');
});
