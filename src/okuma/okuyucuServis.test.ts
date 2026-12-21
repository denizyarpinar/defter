import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OkuyucuServisKancalari } from './okuyucuServis';
import { PDFDocument } from 'pdf-lib';
import type { Stroke } from '../kalem/cizgi';

// Two books, step A2: the shared reader service (okuyucuServis.ts). Node, no DOM: the page-wide listeners
// are counted on stubbed `document` / `addEventListener`.

type Kayit = { hedef: 'document' | 'window'; tur: string; f: (e?: unknown) => void };

function sahteSayfa() {
  const kayitlar: Kayit[] = [];
  const doc = { visibilityState: 'visible', addEventListener: (tur: string, f: () => void) => { kayitlar.push({ hedef: 'document', tur, f }); } };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('addEventListener', (tur: string, f: () => void) => { kayitlar.push({ hedef: 'window', tur, f }); });
  return { kayitlar, doc };
}

function kancalar(o: Partial<OkuyucuServisKancalari> = {}): OkuyucuServisKancalari {
  return {
    pendingSnapshot: () => null,
    kayitYazildi: () => {},
    yukleme: { record: async () => null, done: () => {}, status: () => {} },
    foto: () => ({ depo: { kaydet: async () => {}, durumGuncelle: async () => {}, sil: async () => {} }, ortam: () => { throw new Error('yok'); }, ui: { durum: () => {}, basari: () => {}, hata: () => {} } }) as unknown as ReturnType<OkuyucuServisKancalari['foto']>,
    yer: () => null,
    ocrYenilendi: () => {},
    temiz: { sahte: () => null, boyut: async () => ({ width: 1, height: 1 }), tercih: () => ({ acik: true, stil: 'tukenmez' }), degisti: () => {} },
    ...o,
  };
}

// a fresh module each time: the service is one per module (per page)
async function yeniModul() {
  vi.resetModules();
  return import('./okuyucuServis');
}

const cizgi = (id: string): Stroke => ({ id, arac: 'kalem', renk: '#222222', kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30] });

afterEach(() => { vi.unstubAllGlobals(); });

describe('okuyucuServis (A2: one shared service)', () => {
  it('is one object: the first call makes it, every later call gets the same one', async () => {
    const m = await yeniModul();
    expect(() => m.okuyucuServis()).toThrow();   // not made yet: the first call needs the callbacks
    const foto = vi.fn(kancalar().foto);
    const a = m.okuyucuServis(kancalar({ foto }));
    const b = m.okuyucuServis();
    const c = m.okuyucuServis(kancalar());   // other callbacks: still the first service
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(a).toBeInstanceOf(m.OkuyucuServis);
    expect(foto).toHaveBeenCalledTimes(1);   // the photo adder's context is asked once
  });

  it('shares the pen model, the queues, the budget and the caches (two reads = the same objects)', async () => {
    const m = await yeniModul();
    const a = m.okuyucuServis(kancalar()), b = m.okuyucuServis();
    for (const k of ['penModel', 'pendingStore', 'saver', 'uploader', 'budget', 'photoAdder', 'topicCache', 'pageCache',
      'latestVersion', 'sayfaIsiDosyalari', 'bosBilgi', 'penFileNames', 'ekEklendi', 'ekSonra', 'pendingIds', 'erasedFiles'] as const) {
      expect(b[k]).toBe(a[k]);
    }
    // a stroke drawn through one access is there through the other (one model, one undo history)
    const key = 'dosya@v1';
    const pdf = await PDFDocument.create();
    pdf.addPage([200, 200]);
    const bytes = await pdf.save();
    await a.penModel.ensure(key, async () => bytes);
    expect(b.penModel.state(key)).toBe('hazir');
    a.penModel.add(key, 0, cizgi('s1'));
    expect(b.penModel.strokes(key, 0).map(s => s.id)).toEqual(['s1']);
    expect(b.penModel.canUndo()).toBe(true);
    expect(b.penModel.dirtyFileIds()).toEqual(['dosya']);
  });

  it('starts as the old module-level values did', async () => {
    const m = await yeniModul();
    const s = m.okuyucuServis(kancalar());
    expect(s.restoreTold).toBe(-1);
    expect(s.storeWarned).toBe(false);
    expect(s.saveState).toEqual({ tur: 'bos' });
    expect(s.lastSaveToast).toBe('');
    expect(s.surduruluyor).toBe(false);
    expect(s.sayfaIsiBaglami).toBeNull();
    expect(s.dosyaCop).toBeNull();
    expect(s.klasorAcma()).toBeNull();
    expect(s.ocrKaynak).toBeNull();
    expect(s.ocrKaynakHazir).toBeNull();
    expect(s.temiz).toBeNull();
    expect(s.temizYukleme).toBeNull();
    expect(s.temizAtlasIzi()).toBeNull();
    expect(s.pendingIds.size + s.erasedFiles.size + s.topicCache.size + s.pageCache.size + s.latestVersion.size).toBe(0);
  });

  it('binds the page-wide listeners once, in the old order (pagehide / hidden / beforeunload: device records; online: upload, then page jobs)', async () => {
    const { kayitlar, doc } = sahteSayfa();
    const m = await yeniModul();
    const s = m.okuyucuServis(kancalar());
    // the uploader's own "online" (pdfKayit.ts) comes with the service, as before with the module
    expect(kayitlar.map(k => `${k.hedef}:${k.tur}`)).toEqual(['window:online']);
    const sira: string[] = [];
    const o = { cevrimici: () => sira.push('cevrimici'), sayfaIsleri: () => sira.push('sayfaIsleri') };
    s.dinleyicileriBagla(o);
    s.dinleyicileriBagla(o);   // a second call binds nothing
    // D2-2b: beforeunload right after pagehide (one listener for the page, one book or two)
    expect(kayitlar.map(k => `${k.hedef}:${k.tur}`)).toEqual(['window:online', 'document:visibilitychange', 'window:pagehide', 'window:beforeunload', 'window:online', 'window:online']);

    const flush = vi.spyOn(s.saver, 'flush');
    const bul = (h: string, t: string) => kayitlar.filter(k => k.hedef === h && k.tur === t);
    bul('document', 'visibilitychange')[0].f();
    expect(flush).toHaveBeenCalledTimes(0);   // still visible
    doc.visibilityState = 'hidden';
    bul('document', 'visibilitychange')[0].f();
    expect(flush).toHaveBeenCalledTimes(1);
    bul('window', 'pagehide')[0].f();
    expect(flush).toHaveBeenCalledTimes(2);
    bul('window', 'beforeunload')[0].f();
    expect(flush).toHaveBeenCalledTimes(3);
    const request = vi.spyOn(s.uploader, 'request');
    for (const k of bul('window', 'online')) k.f();
    expect(sira).toEqual(['cevrimici', 'sayfaIsleri']);
    expect(request).not.toHaveBeenCalled();   // pagehide / beforeunload / online never upload by themselves (nothing waiting)
  });

  // D2-2b: measured in Chromium (D2-2 P6 "9e"), an IndexedDB write that starts in pagehide / visibilitychange is lost
  // when the same tab goes to another address or reloads; one that starts in beforeunload is kept. So the pen's
  // pending record (300 ms after the last stroke) is written in beforeunload too, with one book as with two.
  it.each([
    ['one book', ['a.pdf']],
    ['two books (A\'s and B\'s file, one saver)', ['a.pdf', 'b.pdf']],
  ] as const)('beforeunload writes the pending pen record at once (no 300 ms wait); a second flush writes nothing more · %s', async (_ad, dosyalar) => {
    vi.useFakeTimers();
    try {
      const { kayitlar, doc } = sahteSayfa();
      const m = await yeniModul();
      const kayit = (fileId: string) => ({ fileId, kaynakModifiedTime: 'v1', dosyaAdi: fileId, eklenen: [{ sayfa: 0, stroke: cizgi('s-' + fileId) }], silinenIdler: [], guncelleme: 'sabit' });
      const yazildi = vi.fn();
      const s = m.okuyucuServis(kancalar({ pendingSnapshot: kayit, kayitYazildi: yazildi }));
      const put = vi.spyOn(s.pendingStore, 'put').mockResolvedValue();
      const del = vi.spyOn(s.pendingStore, 'delete').mockResolvedValue();
      s.dinleyicileriBagla({ cevrimici: () => {}, sayfaIsleri: () => {} });
      const bul = (h: string, t: string) => kayitlar.filter(k => k.hedef === h && k.tur === t);
      expect(bul('window', 'beforeunload')).toHaveLength(1);

      for (const d of dosyalar) s.saver.changed(d);
      await vi.advanceTimersByTimeAsync(50);    // the tab leaves 50 ms after the last stroke
      expect(put).not.toHaveBeenCalled();
      bul('window', 'beforeunload')[0].f();
      // the store's put is called within the event's own task (before any timer), not 300 ms later
      await Promise.resolve(); await Promise.resolve();
      expect(put).toHaveBeenCalled();
      await s.saver.idle();
      expect(put.mock.calls.map(c => c[0].fileId)).toEqual([...dosyalar]);
      expect(put.mock.calls[0][0]).toEqual(kayit(dosyalar[0]));

      // pagehide / hidden follow on the same leave, and beforeunload may come twice: nothing is written again
      bul('window', 'beforeunload')[0].f();
      bul('window', 'pagehide')[0].f();
      doc.visibilityState = 'hidden';
      bul('document', 'visibilitychange')[0].f();
      await vi.advanceTimersByTimeAsync(1000);  // the 300 ms timer was cleared by the first flush
      await s.saver.idle();
      expect(put).toHaveBeenCalledTimes(dosyalar.length);
      expect(del).not.toHaveBeenCalled();
      expect(yazildi.mock.calls).toEqual(dosyalar.map(d => [d, true]));
    } finally { vi.useRealTimers(); }
  });

  it('wires the device records to the reader\'s callbacks (snapshot, written)', async () => {
    const m = await yeniModul();
    const yazildi = vi.fn();
    const snapshot = vi.fn((fileId: string) => ({ fileId, kaynakModifiedTime: 'v1', dosyaAdi: 'a.pdf', eklenen: [], silinenIdler: [], guncelleme: 'sabit' }));
    const s = m.okuyucuServis(kancalar({ pendingSnapshot: snapshot, kayitYazildi: yazildi }));
    s.saver.changed('a');
    await s.saver.flush();
    expect(snapshot).toHaveBeenCalledWith('a');
    expect(yazildi).toHaveBeenCalledWith('a', false);   // an empty difference: the record goes
  });

  it('events: nothing happens without a subscriber; a subscriber gets them until it leaves', async () => {
    const m = await yeniModul();
    const s = m.okuyucuServis(kancalar());
    expect(() => s.yay('kalemDegisti', { id: 'a' })).not.toThrow();
    const f = vi.fn();
    const birak = s.abone('dosyaSurumu', f);
    s.yay('dosyaSurumu', { id: 'a', eski: 'v1', yeni: 'v2' });
    s.yay('dosyaDegisti', { id: 'a', surum: 'v2', tur: 'sonaEkle', adet: 1, taraf: 'a' });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith({ id: 'a', eski: 'v1', yeni: 'v2' });
    birak();
    s.yay('dosyaSurumu', { id: 'a', eski: 'v2', yeni: 'v3' });
    expect(f).toHaveBeenCalledTimes(1);
  });
});
