import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonDegistir } from './jsonDegistir';
import { SahteDrive, SahteKilitler } from './sahteDrive';
import { KILIT_ONEKI, yazimDinle, yazimMetni, yazimSirasi, yazimSirasiYap, type YazimDurumu } from './yazimSirasi';

// D2-1 P1 (KARAR 3): one write queue per Drive file id; Web Locks across tabs, else this tab's chain.

const ertele = () => {
  let ac!: () => void;
  const p = new Promise<void>(r => { ac = r; });
  return { p, ac };
};

function dinle() {
  const duyulan: YazimDurumu[] = [];
  const birak = yazimDinle(d => duyulan.push(d));
  return { duyulan, birak };
}

let birakilacak: (() => void)[] = [];
afterEach(() => { for (const b of birakilacak) b(); birakilacak = []; vi.useRealTimers(); vi.unstubAllGlobals(); });
const dinleyici = () => { const d = dinle(); birakilacak.push(d.birak); return d.duyulan; };

describe('yazimSirasi: this tab (no Web Locks)', () => {
  const sira = () => yazimSirasiYap({ kilitler: null });

  it('jobs of one file run one after another, in order; other files do not wait', async () => {
    const s = sira();
    const iz: string[] = [];
    const uzun = ertele();
    const a = s('f1', async () => { iz.push('a+'); await uzun.p; iz.push('a-'); return 'A'; });
    const b = s('f1', async () => { iz.push('b'); return 'B'; });
    const c = s('f2', async () => { iz.push('c'); return 'C'; });
    await c;
    expect(iz).toEqual(['a+', 'c']);   // b waits for a; c (another file) does not
    uzun.ac();
    expect(await a).toBe('A');
    expect(await b).toBe('B');
    expect(iz).toEqual(['a+', 'c', 'a-', 'b']);
  });

  it('an idle file\'s job starts at once (no tick: today\'s timing)', () => {
    const is = vi.fn(async () => 1);
    void sira()('f', is);
    expect(is).toHaveBeenCalledTimes(1);
  });

  it('an error goes back to its caller only; the next job still runs', async () => {
    const s = sira();
    const hata = new Error('drive');
    const a = s('f', () => Promise.reject(hata));
    const b = s('f', async () => 'sonra');
    await expect(a).rejects.toBe(hata);
    expect(await b).toBe('sonra');
    // a job that throws before its first await, too
    const c = s('f', () => { throw hata; });
    await expect(c).rejects.toBe(hata);
    expect(await s('f', async () => 'yine')).toBe('yine');
  });

  it('tells sirada (only when it waits), basladi with the wait, bitti with result and time; sira = sekme', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const duyulan = dinleyici();
    const s = sira();
    const uzun = ertele();
    const a = s('f', async () => { await uzun.p; return true; }, { ad: 'pg/kitap.json', sonuc: w => w ? 'yazildi' : 'degismedi', deneme: () => 2 });
    const b = s('f', async () => false, { sonuc: w => w ? 'yazildi' : 'degismedi' });
    vi.setSystemTime(1250);
    uzun.ac();
    await a; await b;
    expect(duyulan.map(d => `${d.asama}:${d.sonuc ?? ''}`)).toEqual(['basladi:', 'sirada:', 'bitti:yazildi', 'basladi:', 'bitti:degismedi']);
    expect(duyulan[0]).toEqual({ dosya: 'f', ad: 'pg/kitap.json', sira: 'sekme', asama: 'basladi', bekleme: 0, zaman: 1000 });
    expect(duyulan[2]).toMatchObject({ sure: 250, deneme: 2 });
    expect(duyulan[3]).toMatchObject({ bekleme: 250, sira: 'sekme' });
  });

  it('a failed job: bitti with hata (default) or what hataSonucu says, and the message', async () => {
    const duyulan = dinleyici();
    const s = sira();
    await expect(s('f', () => Promise.reject(new TypeError('Failed to fetch')), { hataSonucu: e => e instanceof TypeError ? 'cevrimdisi' : undefined })).rejects.toThrow();
    await expect(s('f', () => Promise.reject(new Error('403')))).rejects.toThrow();
    const bitti = duyulan.filter(d => d.asama === 'bitti');
    expect(bitti.map(d => [d.sonuc, d.hata])).toEqual([['cevrimdisi', 'Failed to fetch'], ['hata', '403']]);
  });
});

describe('yazimSirasi: Web Locks', () => {
  it('lock "defter-yazim:<file id>"; two tabs of one file run one after another; sira = sekmeler; sirada only for the one that waits', async () => {
    const duyulan = dinleyici();
    const kilitler = new SahteKilitler();
    const s1 = yazimSirasiYap({ kilitler: kilitler.sekme('s1') });
    const s2 = yazimSirasiYap({ kilitler: kilitler.sekme('s2') });
    const iz: string[] = [];
    const uzun = ertele();
    const a = s1('kitap-1', async () => { iz.push('s1+'); await uzun.p; iz.push('s1-'); });
    await vi.waitFor(() => expect(iz).toEqual(['s1+']));
    const b = s2('kitap-1', async () => { iz.push('s2'); });
    await new Promise(r => setTimeout(r, 5));
    expect(iz).toEqual(['s1+']);   // the other tab waits for the lock
    expect(kilitler.tutuyor(KILIT_ONEKI + 'kitap-1')).toBe('s1');
    uzun.ac();
    await a; await b;
    expect(iz).toEqual(['s1+', 's1-', 's2']);
    expect(kilitler.verilen).toEqual(['s1:defter-yazim:kitap-1', 's2:defter-yazim:kitap-1']);
    expect(duyulan.every(d => d.sira === 'sekmeler')).toBe(true);
    expect(duyulan.filter(d => d.asama === 'sirada')).toHaveLength(1);
  });

  it('a closed tab gives its lock back: the other tab goes on', async () => {
    const kilitler = new SahteKilitler();
    const t1 = kilitler.sekme('s1');
    const s1 = yazimSirasiYap({ kilitler: t1 });
    const s2 = yazimSirasiYap({ kilitler: kilitler.sekme('s2') });
    void s1('f', () => new Promise(() => {}));   // never ends (the page closes during the write)
    await vi.waitFor(() => expect(kilitler.tutuyor(KILIT_ONEKI + 'f')).toBe('s1'));
    const b = s2('f', async () => 'yazildi');
    t1.kapat();
    expect(await b).toBe('yazildi');
  });

  it('an error releases the lock: the next job runs', async () => {
    const kilitler = new SahteKilitler();
    const s = yazimSirasiYap({ kilitler: kilitler.sekme('s1') });
    const hata = new Error('x');
    const a = s('f', () => Promise.reject(hata));
    const b = s('f', async () => 2);
    await expect(a).rejects.toBe(hata);
    expect(await b).toBe(2);
  });

  it('the lock request itself fails before the job: this tab\'s chain runs it', async () => {
    const bozuk = { request: () => { throw new DOMException('no', 'SecurityError'); } };
    const s = yazimSirasiYap({ kilitler: bozuk as never });
    const duyulan = dinleyici();
    expect(await s('f', async () => 'yine de')).toBe('yine de');
    expect(duyulan.find(d => d.asama === 'basladi')?.sira).toBe('sekme');
  });

  it('the app\'s yazimSirasi: navigator.locks when there is one (looked up at every call), else this tab', async () => {
    const request = vi.fn((_ad: string, a: unknown, b?: (l: unknown) => Promise<unknown>) => (typeof a === 'function' ? a : b!)({}));
    vi.stubGlobal('navigator', { locks: { request } });
    expect(await yazimSirasi('dosya-9', async () => 'ok')).toBe('ok');
    expect(request).toHaveBeenCalledWith('defter-yazim:dosya-9', { ifAvailable: true }, expect.any(Function));
    vi.stubGlobal('navigator', {});
    const duyulan = dinleyici();
    expect(await yazimSirasi('dosya-9', async () => 'ok2')).toBe('ok2');
    expect(request).toHaveBeenCalledTimes(1);
    expect(duyulan.find(d => d.asama === 'basladi')?.sira).toBe('sekme');
  });
});

describe('jsonDegistir in the queue', () => {
  const kitap = () => ({ surum: 2, baslik: 'PG', uniteler: [{ baslik: 'U1', konular: [] }], x: 1 });

  it('two changes of one file at the same time: one after another, both in the file (no lost change)', async () => {
    vi.useFakeTimers();
    const d = new SahteDrive({ gecikme: 100 }).ekle('k', kitap());
    const s = yazimSirasiYap({ kilitler: null });
    const cakisma = () => new Error('cakisma');
    const a = jsonDegistir(d.jsonDrive(), 'k', j => ({ json: { ...(j as object), a: 1 }, degisti: true }), cakisma, { sira: s });
    const b = jsonDegistir(d.jsonDrive(), 'k', j => ({ json: { ...(j as object), b: 2 }, degisti: true }), cakisma, { sira: s });
    await vi.runAllTimersAsync();
    expect(await a).toBe(true);
    expect(await b).toBe(true);
    expect(d.icerik('k')).toMatchObject({ a: 1, b: 2, x: 1 });
    // b started only after a's write
    const yazmaA = d.cagrilar('write')[0];
    expect(d.gunluk.indexOf(yazmaA)).toBe(3);
  });

  it('changed elsewhere → a second try (told as deneme 2); every try → cakisma, its error, nothing written', async () => {
    const duyulan = dinleyici();
    const d = new SahteDrive().ekle('k', kitap());
    d.araya({ islem: 'read', dosya: 'k' }, j => { j.baskasi = true; });
    const s = yazimSirasiYap({ kilitler: null });
    expect(await jsonDegistir(d.jsonDrive(), 'k', j => ({ json: { ...(j as object), a: 1 }, degisti: true }), () => new Error('c'), { sira: s, ad: 'pg/kitap.json' })).toBe(true);
    expect(d.icerik('k')).toMatchObject({ a: 1, baskasi: true });
    expect(duyulan.filter(x => x.asama !== 'sirada').map(x => `${x.asama}:${x.deneme ?? ''}:${x.sonuc ?? ''}`)).toEqual(['basladi::', 'deneme:2:', 'bitti:2:yazildi']);
    expect(duyulan.find(x => x.asama === 'deneme')?.ad).toBe('pg/kitap.json');

    duyulan.length = 0;
    d.araya({ islem: 'read', dosya: 'k' }, j => { j.bir = 1; });
    d.araya({ islem: 'read', dosya: 'k', kacinci: 2 }, j => { j.iki = 2; });
    const hata = new Error('IcindekilerCakisma');
    const bizimYazma = () => d.cagrilar('write').filter(c => c.cihaz === 'bu').length;
    const once = bizimYazma();
    await expect(jsonDegistir(d.jsonDrive(), 'k', j => ({ json: { ...(j as object), b: 1 }, degisti: true }), () => hata, { sira: s })).rejects.toBe(hata);
    expect(bizimYazma()).toBe(once);   // no write of ours
    expect(d.icerik('k')).not.toHaveProperty('b');
    const bitti = duyulan.find(x => x.asama === 'bitti')!;
    expect([bitti.sonuc, bitti.deneme, bitti.hata]).toEqual(['cakisma', 2, 'IcindekilerCakisma']);
    expect(yazimMetni(bitti)).toBe('k başka bir cihazda ya da sekmede değişti; son hali okunup tekrar denendi ama yazılamadı. Biraz sonra tekrar dene.');
  });

  it('no change → nothing written, bitti degismedi', async () => {
    const duyulan = dinleyici();
    const d = new SahteDrive().ekle('k', kitap());
    expect(await jsonDegistir(d.jsonDrive(), 'k', j => ({ json: j, degisti: false }), () => new Error('c'), { sira: yazimSirasiYap({ kilitler: null }) })).toBe(false);
    expect(d.cagrilar('write')).toEqual([]);
    expect(duyulan.at(-1)?.sonuc).toBe('degismedi');
  });

  it('yazimMetni: the waiting step has the D2-0 text; other steps none', () => {
    expect(yazimMetni({ dosya: 'f', asama: 'sirada', zaman: 0 })).toBe("Drive'a yazım sırada bekliyor…");
    expect(yazimMetni({ dosya: 'f', asama: 'bitti', sonuc: 'yazildi', zaman: 0 })).toBeUndefined();
  });
});
