import { beforeAll, describe, expect, it, vi } from 'vitest';
import { transformWithOxc } from 'vite';
import { PDFDocument } from 'pdf-lib';
import readerSource from './OkuyucuTaraf.ts?raw';
import { anahtarGuncel, dosyaListesi, type DosyaDegisikligi } from './dosyaDegisti';
import { cizimKilidiYap } from './cizimKilidi';
import { DOSYA_DEGISTI_BEKLEME_MS, OkuyucuServis } from './okuyucuServis';
import { ozeteSayfaEkle } from '../defter/ozeteEkle';
import { FOLDER_MIME } from '../drive/drive';
import type { BookPage } from './kitapSayfalari';
import { copSonrasiSecim, dosyaCopHedefi, materyallerdenCikar } from '../kitap/dosyaCop';
import type { DosyaCopIstegi } from '../ui/copAkisi';
import { fileIdOf } from '../kalem/cizimModeli';
import { remainingDiff } from '../kalem/bekleyenFark';

const stroke = (id: string) => ({ id, arac: 'kalem' as const, renk: '#222222', kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30] });
const page = (n: number, id = 'P'): BookPage => ({ bolumIndex: 0, tur: 'pdf', dosyaId: id, modifiedTime: 't1', ad: `${id}.pdf`, pdfSayfa: n, mimeType: 'application/pdf' });
const event = (o: Partial<DosyaDegisikligi> = {}): DosyaDegisikligi => ({ id: 'P', eski: 't1', surum: 't2', tur: 'sayfaEkle', indeks: 1, adet: 1, toplam: 5, taraf: 'b', ...o });
let compiled: string, pdf: Uint8Array;
beforeAll(async () => {
  compiled = (await transformWithOxc(readerSource, 'OkuyucuTaraf.ts')).code;
  const d = await PDFDocument.create();
  for (let n = 0; n < 4; n++) d.addPage([200, 300]);
  pdf = await d.save();
});

// Execute production class fields, as the existing cizimKilidi/readerFolders
// tests do, with DOM/PDF rendering replaced by observable ports, not a copied flow.
function member(name: string) {
  const start = compiled.search(new RegExp(`^\\t${name} = `, 'm'));
  expect(start, name).toBeGreaterThanOrEqual(0);
  const tail = compiled.slice(start + 1);
  const end = tail.search(/\n\t(?:[A-Za-z_$][\w$]*\s*=|constructor\(|get |set |static |async |[A-Za-z_$][\w$]*\()|\n\}/);
  return compiled.slice(start, start + 1 + end);
}

function pair() {
  const service = new OkuyucuServis(), lock = cizimKilidiYap(), toast = vi.fn();
  service.saver = { changed: vi.fn(), flush: vi.fn(async () => {}), uploaded: vi.fn(async () => {}) } as unknown as OkuyucuServis['saver'];
  const rebase = vi.spyOn(service.penModel, 'rebase');
  const names = ['otekiDosyaDegisti', 'dosyaYazmaKilidi', 'dosyaCizilebilir', 'bayatCizimUyarisi', 'sayfaSurumuGeldi', 'dosyaGitti', 'dosyayiCopeAt', 'kilitAl', 'fileUploaded', 'pagesAdded', 'moveVersion',
    'sayfaIsiOrtami', 'sayfaEklemeOrtami', 'dosyaEklemeOrtami', 'fotoEkleyiciBaglami'];
  const deps = { dosyaListesi, anahtarGuncel, remainingDiff, cizimKilidi: lock, toast, dilT: (k: string) => k,
    fileKey: (p: BookPage) => `${p.dosyaId}@${p.modifiedTime}`, fileIdOf,
    putPdf: vi.fn(async () => {}), readDefterStrokes: vi.fn(async () => new Map()),
    pageCache: new Map(), topicCache: new Map(), agacGecersiz: vi.fn(),
    materyallerdenCikar, copSonrasiSecim, dosyaCopHedefi, bosKonuDurumu: () => ({ metin: 'empty' }),
    // the real PDF writer (ozeteEkle.ts) with a Drive in memory: P in kitaplar/book (its place check passes)
    ozeteSayfaEkle, drivePdfOlusturApi: driveInMemory, bekleyenFotoDepo: {}, isKaydet: vi.fn(), isSil: vi.fn() };
  const Side = new Function(...Object.keys(deps), `return class {\n${names.map(member).join('\n')}\n}`)(...Object.values(deps));
  const make = (ad: 'a' | 'b') => {
    const side = new Side();
    const file = { id: 'P', name: 'P.pdf', modifiedTime: 't1', mimeType: 'application/pdf' };
    Object.assign(side, { s: { ad }, servis: service, open: true, session: 1, mode: 'pdf', folder: 'book', current: 2, book: { id: 'book' },
      topic: { klasor: 'topic', kind: 'ozet', fileIndex: 0, solution: false, materials: { ozet: [{ file, cozum: null }], orijinal: [], uebungen: [], oedevler: [] } },
      pages: [1, 2, 3, 4].map(n => page(n)), ratios: [1.5, 1.5, 1.5, 1.5], mainCount: 4, prepared: null,
      pen: { cancel: vi.fn() }, mounted: new Map(), arama: { acik: true, kapat: vi.fn() },
      content: { newVersion: vi.fn(), ratios: vi.fn(async (p: BookPage[]) => p.map(() => 1.5)) },
      layout: { heights: [100, 100, 100, 100], tops: [0, 100, 200, 300] }, dom: { scroll: { scrollTop: 210 }, pno: { textContent: '' } },
      focusPage: () => side.current,
      releaseAll: vi.fn(), clearPages: () => { side.pages = []; }, renderBar: vi.fn(), renderTools: vi.fn(), showPageNumber: vi.fn(),
      showPages: (p: BookPage[], r: number[], at: number) => { side.pages = p; side.ratios = r; side.current = at; side.layout = { heights: r.map(() => 100), tops: r.map((_, n) => n * 100) }; },
      zoom: { reset: vi.fn() }, materyalsizMod: (s: unknown) => { side.bosDurum = s; }, setMessage: vi.fn(), photoStrip: vi.fn(),
      savedMark: () => null, showMaterial: vi.fn(async () => { side.pages = [page(1, 'Q')]; }),
      topicFolderId: async () => 'topic-folder',
      driveLocation: () => YER, bosSahte: null, isKaynagi: async () => ({ bosSayfa: { indeks: 1 } }), kalemBosMu: async () => {},
      yedekle: () => undefined, sayfaIsiYuzdesi: vi.fn(),
    });
    return side;
  };
  const a = make('a'), b = make('b');
  a.oteki = () => b; b.oteki = () => a;
  const off = { a: service.abone('dosyaDegisti', a.otekiDosyaDegisti), b: service.abone('dosyaDegisti', b.otekiDosyaDegisti) };
  return { a, b, service, lock, toast, rebase, off, deps };
}

const YER = { rootId: 'R', bookFolderIds: new Map([['book', 'C']]), bookFileIds: new Map() };
const driveInMemory = {
  klasorBilgisi: async (id: string) => ({
    P: { id: 'P', name: 'P.pdf', mimeType: 'application/pdf', parents: ['C'], trashed: false },
    C: { id: 'C', name: 'book', mimeType: FOLDER_MIME, parents: ['K'], trashed: false },
    K: { id: 'K', name: 'kitaplar', mimeType: FOLDER_MIME, parents: ['R'], trashed: false },
  } as Record<string, unknown>)[id],
};
const added = (o: Record<string, unknown> = {}) => ({ fileId: 'P', islemId: 'x', modifiedTime: 't2', headRevisionId: 'r', bytes: pdf, eskiSayfa: 4, yeniSayfa: 5, zatenVardi: false, indeks: 1, ...o });

// The pen queue (servis.uploader.sirada) holds the PDF step until the test lets it end or fail
function heldQueue(service: OkuyucuServis) {
  const q = { waiting: false, end: () => {}, fail: () => {} };
  service.uploader = { sirada: async () => {
    q.waiting = true;
    try { await new Promise<void>((ok, no) => { q.end = ok; q.fail = () => no(new Error('test write failure')); }); return added(); }
    finally { q.waiting = false; }
  } } as unknown as OkuyucuServis['uploader'];
  return q;
}

describe('dosyaDegisti: the actual other reader', () => {
  it.each([
    ['sayfaEkle', 1, 1, 5, 3], ['sayfaSil', 1, -1, 3, 1], ['geriKoy', 1, 1, 5, 3],
    ['yapistir', 1, 0, 4, 2], ['yapistirGeriAl', 1, 0, 4, 2], ['sonaEkle', 4, 2, 6, 2],
    ['sayfaEkle', 3, 1, 5, 2], ['sayfaSil', 3, -1, 3, 2],
  ] as const)('%s index %i: list, versions, ratios and own reading content', async (tur, indeks, adet, toplam, at) => {
    const { a, service, rebase } = pair();
    service.latestVersion.set('P', 't2');
    await service.yay('dosyaDegisti', event({ tur, indeks, adet, toplam }));
    expect(a.pages).toHaveLength(toplam);
    expect(a.pages.map((p: BookPage) => p.pdfSayfa)).toEqual(Array.from({ length: toplam }, (_, n) => n + 1));
    expect(a.pages.every((p: BookPage) => p.modifiedTime === 't2')).toBe(true);
    expect(a.topic.materials.ozet[0].file.modifiedTime).toBe('t2');
    expect(a.ratios).toHaveLength(toplam);
    expect(a.current).toBe(at);
    expect(a.dom.scroll.scrollTop).toBe(at * 100 + 10);
    expect(a.mainCount).toBe(toplam);
    expect(a.content.newVersion).toHaveBeenCalledWith('P', 't2');
    expect(a.arama.kapat).toHaveBeenCalledOnce();
    expect(rebase).not.toHaveBeenCalled(); // already moved once by the initiating side
  });

  it('updates another topic file without jumping to it; unrelated file pages keep their version', async () => {
    const { a, service } = pair();
    a.pages.push(page(1, 'Q')); a.current = 4;
    await service.yay('dosyaDegisti', event());
    expect(a.pages[a.current].dosyaId).toBe('Q');
    expect(a.pages[a.current].modifiedTime).toBe('t1');
  });

  it('repeated notification of the same PDF step does not shift the content twice', async () => {
    const { a, service } = pair();
    await service.yay('dosyaDegisti', event());
    const pages = a.pages;
    await service.yay('dosyaDegisti', event());
    expect(a.current).toBe(3); expect(a.pages).toBe(pages);
  });

  it('keeps the page read at completion when the reader navigates during asynchronous refresh', async () => {
    const { a, service } = pair();
    let finish!: () => void;
    a.content.ratios.mockImplementation(() => new Promise<number[]>(r => { finish = () => r([1, 1, 1, 1, 1]); }));
    const refresh = service.yay('dosyaDegisti', event());
    a.current = 3; a.dom.scroll.scrollTop = 310; // reader moved to original content 4 while sizes loaded
    finish(); await refresh;
    expect(a.current).toBe(4);
    expect(a.dom.scroll.scrollTop).toBe(410);
  });

  it('the producer rebases once and emits once, even if its own reader has closed', async () => {
    const { b, service, rebase } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    service.penFileNames.set('P@t1', 'P.pdf'); b.open = false;
    const heard = vi.fn(); service.abone('dosyaDegisti', heard);
    await b.sayfaSurumuGeldi({ fileId: 'P', modifiedTime: 't2', bytes: pdf, eskiSayfa: 4, yeniSayfa: 5, indeks: 1 }, { tur: 'ekle' });
    expect(rebase).toHaveBeenCalledOnce();
    expect(service.penModel.keyOf('P')).toBe('P@t2');
    expect(service.penFileNames.get('P@t2')).toBe('P.pdf');
    expect(heard).toHaveBeenCalledOnce();
    expect(heard.mock.calls[0][0]).toMatchObject(event());
  });

  it.each([
    ['ekle', 'sayfaEkle', 1], ['kaldir', 'sayfaSil', -1], ['sil', 'sayfaSil', -1],
    ['geriKoy', 'geriKoy', 1], ['yapistir', 'yapistir', 0], ['yapistirGeriAl', 'yapistirGeriAl', 0],
    [undefined, 'sonaEkle', 2],
  ] as const)('producer %s uses the one common event, tur=%s', async (tur, expected, delta) => {
    const { b, service } = pair(), heard = vi.fn();
    service.abone('dosyaDegisti', heard);
    await b.sayfaSurumuGeldi({ fileId: 'P', modifiedTime: 't2', bytes: pdf, eskiSayfa: 4, yeniSayfa: 4 + delta, indeks: 1 }, tur ? { tur } : undefined);
    expect(heard).toHaveBeenCalledOnce();
    expect(heard.mock.calls[0][0]).toMatchObject({ tur: expected, adet: delta, indeks: 1, taraf: 'b' });
  });

  it('4a: a write enqueued while the old version is current refuses pen/eraser and cancels both active gestures', async () => {
    const { a, b, lock, service } = pair();
    service.latestVersion.set('P', 't1');
    const release = b.dosyaYazmaKilidi('P');
    expect(a.pen.cancel).toHaveBeenCalledOnce(); expect(b.pen.cancel).toHaveBeenCalledOnce();
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(false);
    expect(lock.dosyaSerbest('Q')).toBe(true);
    release();
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(true); // failed write: old version remains valid
  });

  it('4a: lock remains held until delayed other-reader preparation completes', async () => {
    const { a, b, service, lock } = pair();
    let finish!: () => void;
    a.content.ratios.mockImplementation(() => new Promise<number[]>(resolve => { finish = () => resolve([1, 1, 1, 1, 1]); }));
    const release = b.dosyaYazmaKilidi('P');
    const publishing = service.yay('dosyaDegisti', event()).finally(release);
    expect(lock.dosyaSerbest('P')).toBe(false); expect(a.pages).toHaveLength(4);
    finish(); await publishing;
    expect(a.pages).toHaveLength(5); expect(lock.dosyaSerbest('P')).toBe(true);
  });

  it('4b: lost notification, no write lock: stale page N is REJECTED, never written/moved to new page N', async () => {
    const { service } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    service.surumIlerledi('P', 't2', ['t1']); // this session's page change (PDF changed), dosyaDegisti intentionally swallowed
    expect(service.penModel.add('P@t1', 2, stroke('stale'))).toBe(false);
    expect(service.penModel.strokes('P@t1', 2)).toHaveLength(0);
    expect(service.penModel.diff('P@t1').eklenen).toHaveLength(0);
    await service.penModel.ensure('P@t2', async () => pdf);
    expect(service.penModel.strokes('P@t2', 2)).toHaveLength(0);
    expect(service.penModel.add('P@t2', 3, stroke('correct'))).toBe(true);
    expect(service.penModel.strokes('P@t2', 3)[0].id).toBe('correct');
  });

  it('4b: stale eraser is rejected too', async () => {
    const { service } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    service.penModel.add('P@t1', 2, stroke('kept'));
    service.surumIlerledi('P', 't2');
    expect(service.penModel.eraseAt('P@t1', 2, [10, 10], [30, 30], 20)).toBe(0);
    expect(service.penModel.strokes('P@t1', 2)).toHaveLength(1);
  });

  it('failed refresh keeps old view keys and rejects stale drawing after the lock is released', async () => {
    const { a, service } = pair();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    a.content.ratios.mockRejectedValue(new Error('offline'));
    service.surumIlerledi('P', 't2', ['t1']);
    await service.yay('dosyaDegisti', event());
    expect(a.pages).toHaveLength(4); expect(a.pages[2].modifiedTime).toBe('t1');
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(false);
    warning.mockRestore();
  });

  it('single reader: own event has no UI effect; no subscribers is a no-op', async () => {
    const { a } = pair();
    const before = a.pages;
    await a.otekiDosyaDegisti(event({ taraf: 'a' }));
    expect(a.pages).toBe(before); expect(a.content.newVersion).not.toHaveBeenCalled();
    await expect(new OkuyucuServis().yay('dosyaDegisti', event())).resolves.toBeUndefined();
  });

  it('trash: the open other reader goes empty and its old key can no longer draw', async () => {
    const { a, service } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    await service.yay('dosyaDegisti', event({ tur: 'cop', toplam: undefined, adet: 0 }));
    expect(a.pages).toHaveLength(0); expect(a.topic.kind).toBeNull();
    expect(a.pen.cancel).toHaveBeenCalledOnce();
    expect(service.penModel.add('P@t1', 2, stroke('trashed'))).toBe(false);
  });

  it('actual trash request callback publishes once and moves both readers to safety', async () => {
    const { a, b, service } = pair();
    let request!: DosyaCopIstegi;
    service.dosyaCop = { acik: () => true, iste: d => { request = d; } };
    const heard = vi.fn(); service.abone('dosyaDegisti', heard);
    await b.dosyayiCopeAt();
    expect(request.kilitle).toBe(b.dosyaYazmaKilidi);
    await request.bitti(['P']);
    expect(heard).toHaveBeenCalledOnce(); expect(heard.mock.calls[0][0].tur).toBe('cop');
    expect(a.pages).toHaveLength(0); expect(b.pages).toHaveLength(0);
    expect(service.coptekiDosyalar.has('P')).toBe(true);
    expect(() => b.dosyaYazmaKilidi('P')).toThrow();
  });

  it('trash: next file is selected, or a list-only entry is removed without moving the open file', async () => {
    const p = pair();
    p.a.topic.materials.ozet.push({ file: { id: 'Q', name: 'Q.pdf' }, cozum: null });
    await p.service.yay('dosyaDegisti', event({ tur: 'cop' }));
    expect(p.a.showMaterial).toHaveBeenCalledOnce(); expect(p.a.pages[0].dosyaId).toBe('Q');
    const q = pair(); q.a.pages = [page(1, 'Q')];
    await q.service.yay('dosyaDegisti', event({ tur: 'cop' }));
    expect(q.a.topic.materials.ozet).toHaveLength(0); expect(q.a.pages[0].dosyaId).toBe('Q');
    expect(q.a.showMaterial).not.toHaveBeenCalled();
  });
});

describe('D2 senkron düzeltme: one reader stays as on main', () => {
  it('a page job (araya ekleme) does not move this reader blindly: its old key is refused until sayfaIsiSonrasi', async () => {
    const { b, service, off } = pair(); off.a();
    await service.penModel.ensure('P@t1', async () => pdf);
    await b.sayfaSurumuGeldi(added(), { tur: 'ekle' });
    expect(b.pages.every((p: BookPage) => p.modifiedTime === 't1')).toBe(true);
    expect(b.dosyaCizilebilir(b.pages[2])).toBe(false);
    expect(service.penModel.add('P@t1', 2, stroke('stale'))).toBe(false);
  });

  it('KALDI-2: pages at the end: a stroke drawn while the new bytes are cached is kept, on the same page of the new version', async () => {
    const { b, service, off, deps } = pair(); off.a();
    await service.penModel.ensure('P@t1', async () => pdf);
    let cached!: () => void;
    deps.putPdf.mockImplementationOnce(() => new Promise<void>(r => { cached = r; }));
    const step = b.pagesAdded(added({ eskiSayfa: 4, yeniSayfa: 6, indeks: undefined }));
    expect(b.dosyaCizilebilir(b.pages[2])).toBe(true);
    expect(service.penModel.add('P@t1', 2, stroke('meanwhile'))).toBe(true);
    cached(); await step;
    expect(service.penModel.strokes('P@t2', 2).map(s => s.id)).toEqual(['meanwhile']);
    expect(b.pages.every((p: BookPage) => p.modifiedTime === 't2')).toBe(true);
    expect(b.topic.materials.ozet[0].file.modifiedTime).toBe('t2');
  });

  it('KALDI-1: a version that came from Drive after this session wrote an older one stays writable', async () => {
    const { a, service } = pair();
    await service.penModel.ensure('P@t0', async () => pdf);
    // this session uploaded strokes: t1 is the version it wrote (the actual upload callback)
    await a.fileUploaded({ fileId: 'P', kaynakModifiedTime: 't0', modifiedTime: 't1', bytes: pdf, pages: new Map(), sent: { eklenen: [], silinenIdler: [] }, removed: [] });
    // another device wrote t2; the topic was listed again: the reader shows t2 and the model loads it
    a.pages = [1, 2, 3, 4].map(n => ({ ...page(n), modifiedTime: 't2' }));
    await service.penModel.ensure('P@t2', async () => pdf);
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(true);
    expect(service.penModel.add('P@t2', 2, stroke('fresh'))).toBe(true);
    expect(service.penModel.strokes('P@t2', 2).map(s => s.id)).toEqual(['fresh']);
  });

  it('KALDI-2: pages added at the end: before refreshList the pen writes, onto the same page of the new version', async () => {
    const { b, service } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    expect(service.penModel.add('P@t1', 1, stroke('before'))).toBe(true);
    // a photo at the end of the open file (sayfaEklemeOrtami.degisti); refreshList has not run yet
    await b.pagesAdded({ fileId: 'P', islemId: 'x', modifiedTime: 't2', headRevisionId: 'r', bytes: pdf, eskiSayfa: 4, yeniSayfa: 6, zatenVardi: false });
    const p = b.pages[2];
    expect(b.dosyaCizilebilir(p)).toBe(true);
    const key = `${p.dosyaId}@${p.modifiedTime}`;
    expect(service.penModel.add(key, p.pdfSayfa - 1, stroke('during'))).toBe(true);
    expect(service.penModel.keyOf('P')).toBe('P@t2');
    expect(service.penModel.strokes('P@t2', 2).map(s => s.id)).toEqual(['during']);
    expect(service.penModel.strokes('P@t2', 1).map(s => s.id)).toEqual(['before']);
  });
});

describe('D2 senkron düzeltme: test gaps (Sonnet bozma N1, N2, M2, M4b, N4, M9) and the lock timeout', () => {
  it('N1: the page job\'s real PDF step (sayfaIsiOrtami → ozeteSayfaEkle) locks the file in both readers from enqueue; released when it ends or fails', async () => {
    const { a, b, service } = pair();
    const q = heldQueue(service);
    const is = { tur: 'ekle', fileId: 'P', islemId: 'n1', dosyaAdi: 'P.pdf', konu: 'topic', kitapId: 'book' };
    const job = b.sayfaIsiOrtami(YER, {}).pdf(is);
    await vi.waitFor(() => expect(q.waiting).toBe(true));
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(false);
    expect(b.dosyaCizilebilir(b.pages[2])).toBe(false);
    expect(a.pen.cancel).toHaveBeenCalled(); expect(b.pen.cancel).toHaveBeenCalled();
    q.end(); await job;
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(true);
    const failing = b.sayfaIsiOrtami(YER, {}).pdf(is);
    await vi.waitFor(() => expect(q.waiting).toBe(true));
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(false);
    q.fail(); await expect(failing).rejects.toThrow('test write failure');
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(true); expect(b.dosyaCizilebilir(b.pages[2])).toBe(true);
  });

  it('N2: pages at the end (sayfaEklemeOrtami via Dosya ekle → ozeteSayfaEkle; photos get the same ortam) lock the OTHER reader only, until the write ends', async () => {
    const { a, b, service } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    const q = heldQueue(service);
    const job = b.dosyaEklemeOrtami(b.topic).ozeteEkle('P', pdf, 'n2');
    await vi.waitFor(() => expect(q.waiting).toBe(true));
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(false); expect(a.pen.cancel).toHaveBeenCalled();
    expect(b.dosyaCizilebilir(b.pages[2])).toBe(true); expect(b.pen.cancel).not.toHaveBeenCalled();
    expect(service.penModel.add('P@t1', 2, stroke('own'))).toBe(true); // as on one reader: the old pages keep their numbers
    q.fail(); await expect(job).rejects.toThrow('test write failure');
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(true);
    const release = b.fotoEkleyiciBaglami().ortam().kilitle('P');
    expect(a.dosyaCizilebilir(a.pages[2])).toBe(false); expect(b.dosyaCizilebilir(b.pages[2])).toBe(true);
    release(); expect(a.dosyaCizilebilir(a.pages[2])).toBe(true);
  });

  it('M2: undo and redo never touch a retired key', async () => {
    const { service } = pair();
    await service.penModel.ensure('P@t1', async () => pdf);
    service.penModel.add('P@t1', 2, stroke('u'));
    service.surumIlerledi('P', 't2');
    expect(service.penModel.canUndo()).toBe(false); expect(service.penModel.undo()).toBeNull();
    expect(service.penModel.strokes('P@t1', 2)).toHaveLength(1);
    const r = pair();
    await r.service.penModel.ensure('P@t1', async () => pdf);
    r.service.penModel.add('P@t1', 2, stroke('r'));
    expect(r.service.penModel.undo()).not.toBeNull();
    r.service.surumIlerledi('P', 't2');
    expect(r.service.penModel.canRedo()).toBe(false); expect(r.service.penModel.redo()).toBeNull();
    expect(r.service.penModel.strokes('P@t1', 2)).toHaveLength(0);
  });

  it('M4b: the page read is exactly at the insertion index: the other reader keeps the same content (it moves one on)', async () => {
    const { a, service } = pair();
    a.current = 1; a.dom.scroll.scrollTop = 110;
    await service.yay('dosyaDegisti', event({ indeks: 1, adet: 1, toplam: 5 }));
    expect(a.current).toBe(2); expect(a.dom.scroll.scrollTop).toBe(210);
    expect(dosyaListesi([1, 2, 3, 4].map(n => page(n)), event({ indeks: 2, adet: 2, toplam: 6 }), 2).at).toBe(4);
  });

  it('N4: the trashing reader marks the file trashed before anyone hears of it (one reader): no drawing, no page job', async () => {
    const { b, service, off } = pair(); off.a();
    await service.penModel.ensure('P@t1', async () => pdf);
    let request!: DosyaCopIstegi;
    service.dosyaCop = { acik: () => true, iste: d => { request = d; } };
    const seen: boolean[] = [];
    service.abone('dosyaDegisti', () => { seen.push(service.coptekiDosyalar.has('P'), service.penModel.add('P@t1', 2, stroke('x'))); });
    await b.dosyayiCopeAt();
    await request.bitti(['P']);
    expect(seen).toEqual([true, false]);
    expect(service.penModel.add('P@t1', 2, stroke('late'))).toBe(false);
    expect(() => b.dosyaYazmaKilidi('P')).toThrow();
  });

  it('M9: a page job retires the old key before its first await (the cache write): an old view cannot write meanwhile', async () => {
    const { b, service, off, deps } = pair(); off.a();
    await service.penModel.ensure('P@t1', async () => pdf);
    let cached!: () => void;
    deps.putPdf.mockImplementationOnce(() => new Promise<void>(r => { cached = r; }));
    const step = b.sayfaSurumuGeldi(added(), { tur: 'ekle' });
    expect(service.penModel.add('P@t1', 2, stroke('stale'))).toBe(false);
    expect(service.latestVersion.get('P')).toBe('t2');
    cached(); await step;
    expect(service.penModel.strokes('P@t2', 2)).toHaveLength(0);
  });

  it('4: the writer stops waiting after DOSYA_DEGISTI_BEKLEME_MS: the lock goes, the hung reader keeps its old view and 4b refuses it', async () => {
    vi.useFakeTimers();
    try {
      const { a, b, service, lock } = pair();
      await service.penModel.ensure('P@t1', async () => pdf);
      a.content.ratios.mockImplementation(() => new Promise<number[]>(() => {})); // pdf.js sizes never come back
      const release = b.dosyaYazmaKilidi('P');
      let done = false;
      const step = b.sayfaSurumuGeldi(added(), { tur: 'ekle' }).finally(() => { release(); done = true; });
      await vi.advanceTimersByTimeAsync(DOSYA_DEGISTI_BEKLEME_MS - 1);
      expect(done).toBe(false); expect(lock.dosyaSerbest('P')).toBe(false);
      await vi.advanceTimersByTimeAsync(1); await step;
      expect(lock.dosyaSerbest('P')).toBe(true);
      expect(a.pages).toHaveLength(4); expect(a.pages.every((p: BookPage) => p.modifiedTime === 't1')).toBe(true);
      expect(a.dosyaCizilebilir(a.pages[2])).toBe(false);
      expect(service.penModel.add('P@t1', 2, stroke('stale'))).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('4: a preparation that comes back after a newer change replaced its version is not shown', async () => {
    const { a, service } = pair();
    let finish!: () => void;
    a.content.ratios.mockImplementation(() => new Promise<number[]>(r => { finish = () => r([1, 1, 1, 1, 1]); }));
    const late = service.yay('dosyaDegisti', event());
    service.surumIlerledi('P', 't3', ['t2']);
    finish(); await late;
    expect(a.pages).toHaveLength(4); expect(a.pages[0].modifiedTime).toBe('t1');
  });
});

it('combined lists retain a solution anchor; deleted last page clamps to its preceding content', () => {
  const pages = [page(1), page(2), page(3), page(1, 'Q')];
  expect(dosyaListesi(pages, event({ toplam: 2, adet: -1, indeks: 2 }), 2).at).toBe(1);
  expect(dosyaListesi(pages, event({ toplam: 4 }), 3).at).toBe(4);
  const updated = dosyaListesi(pages, event({ toplam: 4 }), 1);
  expect(updated.pages[0]).not.toBe(pages[0]);
  expect(pages[0].modifiedTime).toBe('t1'); // only the receiving side gets the new page objects
});

it.each([false, true])('showPages: other reader open=%s; one-reader prepared cache identity is preserved', otherOpen => {
  const Side = new Function(`return class {\n${member('showPages')}\n}`)();
  const side = new Side(), pages = [page(1)];
  Object.assign(side, { oteki: () => ({ open: otherOpen }), penOn: false, mode: 'pdf', bookView: null,
    renderTools: vi.fn(), temizBaglami: { temiz: null }, setMessage: vi.fn(), enterMode: vi.fn(),
    arama: { listeDegisti: vi.fn() }, temizDegerlendir: vi.fn(),
  });
  side.showPages(pages, [1.5], 0, 'empty');
  expect(side.pages).toBe(pages); // existing prepared.pages === this.pages contract stays unchanged
});
