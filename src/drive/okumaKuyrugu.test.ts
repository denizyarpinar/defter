import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BellekOkumaKuyrugu, IdbOkumaKuyrugu, okumaKuyruguDinle, okumaKuyruguMetni, yamaYolTasi,
  type OkumaKuyruguDurumu, type OkumaSatiri
} from './okumaKuyrugu';

// D2-1 P1 (KARAR 12): the reading state's patches on the device.

const satir = (dosya: string, kitap: string, sayfa: number): OkumaSatiri => ({
  dosya, kitap, yama: { kurdele: { konu: 'U1/K1', materyal: 'orijinal', dosya: 'a.pdf', sayfa } }, zaman: '2026-12-18T10:00:00.000Z'
});

let birak: (() => void) | null = null;
afterEach(() => { birak?.(); birak = null; vi.restoreAllMocks(); });

describe('BellekOkumaKuyrugu (the rules of the device store)', () => {
  it('rows oldest first, numbered; one file\'s rows; deleted by number only', async () => {
    const k = new BellekOkumaKuyrugu();
    await k.ekle(satir('f1', 'pg', 1));
    await k.ekle(satir('f2', 'la', 7));
    await k.ekle(satir('f1', 'pg', 2));
    const f1 = await k.oku('f1');
    expect(f1.map(s => [s.no, (s.yama.kurdele as { sayfa: number }).sayfa])).toEqual([[1, 1], [3, 2]]);
    expect((await k.oku()).map(s => s.no)).toEqual([1, 2, 3]);
    await k.sil([1]);
    expect((await k.oku()).map(s => s.no)).toEqual([2, 3]);
    expect(k.ok).toBe(true);
  });

  it('a row is a copy: changing the given patch (or what was read) changes nothing kept', async () => {
    const k = new BellekOkumaKuyrugu();
    const s = satir('f1', 'pg', 1);
    await k.ekle(s);
    (s.yama.kurdele as { sayfa: number }).sayfa = 99;
    const [okunan] = await k.oku();
    (okunan.yama.kurdele as { sayfa: number }).sayfa = 50;
    expect(((await k.oku())[0].yama.kurdele as { sayfa: number }).sayfa).toBe(1);
  });

  it('yolTasi: a moved topic\'s key and ribbon follow in that file\'s rows only', async () => {
    const k = new BellekOkumaKuyrugu();
    await k.ekle({ dosya: 'f1', kitap: 'pg', yama: { konular: { 'U1/K1': { baslik: 'K1', durum: 'okundu' } } }, zaman: 'z' });
    await k.ekle(satir('f1', 'pg', 3));
    await k.ekle(satir('f2', 'la', 3));
    await k.yolTasi('f1', 'U1/K1', 'U2/K1');
    const [a, b, c] = await k.oku();
    expect(a.yama.konular).toEqual({ 'U2/K1': { baslik: 'K1', durum: 'okundu' } });
    expect((b.yama.kurdele as { konu: string }).konu).toBe('U2/K1');
    expect((c.yama.kurdele as { konu: string }).konu).toBe('U1/K1');
  });
});

describe('yamaYolTasi', () => {
  it('moves the topic key and a ribbon on it; says whether it changed', () => {
    const p = { konular: { 'U1/K1': { baslik: 'K1', durum: 'okunuyor' as const } }, kurdele: { konu: 'U1/K1', materyal: 'ozet', dosya: 'o.pdf', sayfa: 2 } };
    expect(yamaYolTasi(p, 'U1/K1', 'U3/K1')).toBe(true);
    expect(p).toEqual({ konular: { 'U3/K1': { baslik: 'K1', durum: 'okunuyor' } }, kurdele: { konu: 'U3/K1', materyal: 'ozet', dosya: 'o.pdf', sayfa: 2 } });
    expect(yamaYolTasi(p, 'U9/K9', 'U8/K8')).toBe(false);
    expect(yamaYolTasi({ sonAcilis: 'x' }, 'U1/K1', 'U2/K2')).toBe(false);
  });
});

describe('IdbOkumaKuyrugu without IndexedDB (Node; a private tab, an old browser)', () => {
  it('reads nothing, keeps nothing, never throws; ok = false; depoYok told once, no console noise', async () => {
    expect(typeof indexedDB).toBe('undefined');
    const duyulan: OkumaKuyruguDurumu[] = [];
    birak = okumaKuyruguDinle(d => duyulan.push(d));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const k = new IdbOkumaKuyrugu('defter-okuma-test');
    await k.ekle(satir('f1', 'pg', 1));
    expect(await k.oku()).toEqual([]);
    expect(await k.oku('f1')).toEqual([]);
    await k.sil([1]);
    await k.yolTasi('f1', 'a', 'b');
    expect(k.ok).toBe(false);
    expect(duyulan.map(d => d.asama)).toEqual(['depoYok']);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('what is told: the D2-0 texts (TR)', () => {
  it('bekliyor with the count, yaziliyor, yazildi, depoYok', () => {
    expect(okumaKuyruguMetni({ asama: 'bekliyor', n: 2, zaman: 0 })).toBe("2 okuma kaydı cihazda bekliyor; internet gelince Drive'a yazılır.");
    expect(okumaKuyruguMetni({ asama: 'bekliyor', zaman: 0 })).toBe("1 okuma kaydı cihazda bekliyor; internet gelince Drive'a yazılır.");
    expect(okumaKuyruguMetni({ asama: 'yaziliyor', zaman: 0 })).toBe("Cihazda bekleyen okuma kayıtları Drive'a yazılıyor…");
    expect(okumaKuyruguMetni({ asama: 'yazildi', zaman: 0 })).toBe("Cihazda bekleyen okuma kayıtları Drive'a yazıldı.");
    expect(okumaKuyruguMetni({ asama: 'depoYok', zaman: 0 })).toMatch(/^Okuma kaydı cihazda saklanamadı\./);
  });

  it('a listener\'s error stays with it; unsubscribe works', async () => {
    const { okumaKuyruguBildir } = await import('./okumaKuyrugu');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const iyi = vi.fn();
    const b1 = okumaKuyruguDinle(() => { throw new Error('x'); });
    const b2 = okumaKuyruguDinle(iyi);
    okumaKuyruguBildir({ asama: 'yazildi', zaman: 1 });
    expect(iyi).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    b1(); b2();
    okumaKuyruguBildir({ asama: 'yazildi', zaman: 2 });
    expect(iyi).toHaveBeenCalledTimes(1);
  });
});
