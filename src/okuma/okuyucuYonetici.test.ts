import { afterEach, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { PenToolbar } from '../kalem/kalemCubugu';
import { OkuyucuServis, type OkuyucuServisKancalari } from './okuyucuServis';
import { OkuyucuYonetici, type TarafKapali, type YonetilenTaraf } from './okuyucuYonetici';
import { B_KAPALI, bKapali } from './ikiKitapBayrak';
import { yazimBildir, type YazimDurumu } from '../drive/yazimSirasi';
import { TemizDugme } from '../ui/temizDugme';
import { SayfaEkleBalon } from '../ui/sayfaEkleBalon';

afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('./temizYaziBagla'); });

const taraf = (open = true): YonetilenTaraf & { open: boolean } => ({
  open, isOkuyucuOpen() { return this.open; }, keydown: vi.fn(), resize: vi.fn(),
});

it('D1-4: arrows route only to the last touched side; contents B also receives its keys', () => {
  const a = taraf(), b = taraf();
  const m = new OkuyucuYonetici({ a, b }, { sonTarafKapandi: vi.fn() });
  const e = { key: 'ArrowRight' } as KeyboardEvent;
  m.odakla('b'); m.keydown(e);
  expect(b.keydown).toHaveBeenCalledExactlyOnceWith(e); expect(a.keydown).not.toHaveBeenCalled();
  m.odakla('a'); m.keydown(e); expect(a.keydown).toHaveBeenCalledExactlyOnceWith(e);
  b.open = false; m.bIcindekilerTus = vi.fn(); m.odakla('b'); m.keydown(e);
  expect(m.bIcindekilerTus).toHaveBeenCalledExactlyOnceWith(e);
});

// D2-2 (9d): the line between the books (ortaCizgi.ts) keeps its axis keys; the manager turns no page for them
it("9d: a key on the focused line (.ik-cizgi) of its own axis stays with the line; the other axis, modifiers, other keys and a hidden line go on", () => {
  const a = taraf(), b = taraf();
  const m = new OkuyucuYonetici({ a, b }, { sonTarafKapandi: vi.fn() });
  const cizgi = (yon: string | null, ek: { className?: string; hidden?: boolean } = {}) => ({ className: 'ik-cizgi', hidden: false, ...ek, getAttribute: (n: string) => n === 'aria-orientation' ? yon : null });
  const tus = (key: string, target: unknown, ek: Partial<KeyboardEvent> = {}) => ({ key, target, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...ek }) as KeyboardEvent;
  const dikey = cizgi('vertical'), yatay = cizgi('horizontal');
  for (const e of [tus('ArrowLeft', dikey), tus('ArrowRight', dikey), tus('ArrowUp', yatay), tus('ArrowDown', yatay), tus('ArrowLeft', cizgi(null))]) m.keydown(e);
  expect(a.keydown).not.toHaveBeenCalled();
  const gecen = [tus('ArrowUp', dikey), tus('ArrowLeft', yatay), tus('ArrowLeft', dikey, { shiftKey: true }), tus('ArrowRight', dikey, { ctrlKey: true }),
    tus('Escape', dikey), tus('PageDown', dikey), tus('ArrowLeft', cizgi('vertical', { hidden: true })), tus('ArrowLeft', { className: 'o-page', getAttribute: () => null }),
    tus('ArrowLeft', cizgi('vertical', { className: 'ik-cizgi-serit' })), tus('ArrowLeft', null)];
  for (const e of gecen) m.keydown(e);
  expect(a.keydown).toHaveBeenCalledTimes(gecen.length);
  expect(b.keydown).not.toHaveBeenCalled();
});

it('D1-4 K120d: same book writes only from the last touched side; different books both write', () => {
  const a = { ...taraf(), kitapId: () => 'same' }, b = { ...taraf(), kitapId: () => 'same' };
  const m = new OkuyucuYonetici({ a, b }, { sonTarafKapandi: vi.fn() });
  expect(m.kayitYazilsin('a', 'same')).toBe(true); expect(m.kayitYazilsin('b', 'same')).toBe(false);
  m.odakla('b'); expect(m.kayitYazilsin('a', 'same')).toBe(false); expect(m.kayitYazilsin('b', 'same')).toBe(true);
  expect(m.kayitYazilsin('a', 'different')).toBe(true);
  b.open = false; expect(m.kayitYazilsin('a', 'same')).toBe(true);
});

async function kirliServis() {
  const s = new OkuyucuServis();
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  await s.penModel.ensure('dosya@v1', async () => pdf.save());
  s.penModel.add('dosya@v1', 0, { id: 's1', arac: 'kalem', renk: '#222222', kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30] });
  s.penFileNames.set('dosya@v1', 'ders.pdf');
  const sira: string[] = [];
  const flush = vi.fn(() => { sira.push('flush'); expect(s.penModel.canUndo()).toBe(true); return Promise.resolve(); });
  const request = vi.fn((ids: string[]) => { sira.push('request'); expect(ids).toEqual(['dosya']); return Promise.resolve(); });
  s.saver = { flush } as unknown as OkuyucuServis['saver'];
  s.uploader = { request } as unknown as OkuyucuServis['uploader'];
  const clear = s.penModel.clear.bind(s.penModel);
  vi.spyOn(s.penModel, 'clear').mockImplementation(() => { sira.push('model.clear'); clear(); });
  const namesClear = s.penFileNames.clear.bind(s.penFileNames);
  vi.spyOn(s.penFileNames, 'clear').mockImplementation(() => { sira.push('names.clear'); namesClear(); });
  return { s, sira, flush, request };
}

it('one side closes: flush and request precede clearing the model, undo history and names', async () => {
  const { s, sira } = await kirliServis();
  const a = taraf();
  const manager = new OkuyucuYonetici({ a }, s);
  a.open = false;
  manager.kapandi();
  expect(sira).toEqual(['flush', 'request', 'model.clear', 'names.clear']);
  expect(s.penModel.dirtyFileIds()).toEqual([]);
  expect(s.penModel.canUndo()).toBe(false);
  expect(s.penFileNames.size).toBe(0);
});

it('two registered fake sides: the first close keeps strokes/undo and uploads; the last clears them', async () => {
  const { s, sira, request } = await kirliServis();
  const a = taraf(), b = taraf();
  const manager = new OkuyucuYonetici({ a, b }, s);
  b.open = false;
  manager.kapandi();
  expect(sira).toEqual(['flush', 'request']);
  expect(s.penModel.strokes('dosya@v1', 0).map(s => s.id)).toEqual(['s1']);
  expect(s.penModel.canUndo()).toBe(true);
  expect(s.penFileNames.get('dosya@v1')).toBe('ders.pdf');
  expect(request).toHaveBeenCalledWith(['dosya']);
  a.open = false;
  manager.kapandi();
  expect(sira).toEqual(['flush', 'request', 'flush', 'request', 'model.clear', 'names.clear']);
  expect(s.penModel.canUndo()).toBe(false);
  expect(s.penModel.dirtyFileIds()).toEqual([]);
  expect(s.penFileNames.size).toBe(0);
});

it('forwards the original keyboard event to A without focus, then only to the last touched side', () => {
  const a = taraf(), b = taraf();
  const manager = new OkuyucuYonetici({ a, b }, { sonTarafKapandi: vi.fn() });
  const e = { key: 'Escape' } as KeyboardEvent;
  manager.keydown(e);
  expect(a.keydown).toHaveBeenCalledExactlyOnceWith(e);
  expect(b.keydown).not.toHaveBeenCalled();
  manager.odakla('b');
  manager.keydown(e);
  expect(b.keydown).toHaveBeenCalledExactlyOnceWith(e);
  expect(a.keydown).toHaveBeenCalledTimes(1);
  manager.resize();   // D1-1: the focused side first, then the other open side
  expect(b.resize).toHaveBeenCalledTimes(1);
  expect(a.resize).toHaveBeenCalledTimes(1);
  expect(vi.mocked(b.resize).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(a.resize).mock.invocationCallOrder[0]);
});

it('binds keyboard capture and resize once and removes the identical handlers on dispose', () => {
  const win = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', win);
  const manager = new OkuyucuYonetici({ a: taraf() }, { sonTarafKapandi: vi.fn() });
  manager.bagla(); manager.bagla();
  expect(win.addEventListener.mock.calls).toEqual([['keydown', manager.keydown, true], ['resize', manager.resize]]);
  manager.dispose(); manager.dispose();
  expect(win.removeEventListener.mock.calls).toEqual(win.addEventListener.mock.calls);
});

it.each([undefined, 'defter.kalem.b'])('PenToolbar reads and writes its preference key (%s)', key => {
  const events = new Map<string, (e: unknown) => void>();
  const element = () => ({ innerHTML: '', hidden: false, setAttribute() {}, after() {}, remove() {}, querySelectorAll: () => [],
    addEventListener: (name: string, fn: (e: unknown) => void) => events.set(name, fn) });
  const getItem = vi.fn(() => null), setItem = vi.fn();
  vi.stubGlobal('localStorage', { getItem, setItem });
  vi.stubGlobal('document', { createElement: element });
  vi.stubGlobal('addEventListener', vi.fn());
  const bar = new PenToolbar(element() as unknown as HTMLElement,
    { close() {}, undo() {}, redo() {}, toolChanged() {}, save() {}, elModu() {} }, () => () => {}, key);
  expect(getItem).toHaveBeenCalledWith(key ?? 'defter.kalem');
  events.get('click')!({ target: { closest: () => ({ dataset: { renk: '#e02020' } }) } });
  expect(setItem).toHaveBeenCalledWith(key ?? 'defter.kalem', JSON.stringify(bar.prefs));
  bar.dispose();
});

function kancalar(): OkuyucuServisKancalari {
  return {
    pendingSnapshot: id => ({ fileId: id, kaynakModifiedTime: 'v1', dosyaAdi: 'a.pdf', eklenen: [], silinenIdler: [], guncelleme: 'fixed' }),
    kayitYazildi: vi.fn(),
    yukleme: { record: async () => null, done: () => {}, status: () => {} },
    foto: () => ({ depo: { kaydet: async () => {}, durumGuncelle: async () => null, sil: async () => {} },
      ortam: () => { throw new Error('test'); }, ui: { durum() {}, basari() {}, hata() {} } }),
    yer: () => null, ocrYenilendi: vi.fn(),
    temiz: { sahte: () => null, boyut: vi.fn(async () => ({ width: 10, height: 20 })),
      tercih: () => ({ acik: true, stil: 'tukenmez' }), degisti: vi.fn() },
  };
}

it('a shared device write notifies both registered sides, and no longer notifies a disposed side', async () => {
  vi.stubGlobal('addEventListener', vi.fn());
  const s = new OkuyucuServis(), a = kancalar(), b = kancalar();
  s.tarafKaydet('a', a); s.tarafKaydet('b', b);
  vi.spyOn(s.pendingStore, 'delete').mockResolvedValue();
  s.saver.changed('dosya'); await s.saver.flush();
  expect(a.kayitYazildi).toHaveBeenCalledExactlyOnceWith('dosya', false);
  expect(b.kayitYazildi).toHaveBeenCalledExactlyOnceWith('dosya', false);
  s.tarafBirak('b');
  s.saver.changed('dosya'); await s.saver.flush();
  expect(a.kayitYazildi).toHaveBeenCalledTimes(2);
  expect(b.kayitYazildi).toHaveBeenCalledTimes(1);
});

it('clean readers keep each side\'s viewport/preference/change callbacks while sharing the source loader', async () => {
  vi.stubGlobal('addEventListener', vi.fn());
  const kur = vi.fn(() => ({ bosalt: vi.fn() }));
  vi.doMock('./temizYaziBagla', () => ({ temizYaziKur: kur, atlasIzi: null }));
  const s = new OkuyucuServis(), a = kancalar(), b = kancalar();
  b.temiz.tercih = () => ({ acik: false, stil: 'yumusak' });
  s.tarafKaydet('a', a); s.tarafKaydet('b', b);
  const ca = await s.temizAl('a'), cb = await s.temizAl('b');
  expect(ca).not.toBe(cb);
  expect(kur.mock.calls).toHaveLength(2);
  const args = kur.mock.calls as unknown as [Record<string, unknown>][];
  expect(args[0][0]).toMatchObject({ kaynak: s.ocrKaynakAl, boyut: a.temiz.boyut, degisti: a.temiz.degisti, tercih: a.temiz.tercih() });
  expect(args[1][0]).toMatchObject({ kaynak: s.ocrKaynakAl, boyut: b.temiz.boyut, degisti: b.temiz.degisti, tercih: b.temiz.tercih() });
  expect(await s.temizAl('a')).toBe(ca);
  expect(await s.temizAl('b')).toBe(cb);
  expect(kur).toHaveBeenCalledTimes(2);
  s.tarafBirak('b');
  expect(cb?.bosalt).toHaveBeenCalledTimes(1);
});

// D1-0: the popovers' resize subscriptions belong to the manager instance
function sahteDom() {
  const element = () => ({ innerHTML: '', hidden: false, className: '', id: '', setAttribute() {}, after() {}, remove() {},
    querySelectorAll: () => [], addEventListener() {} });
  vi.stubGlobal('document', { createElement: element });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  return element;
}
function yardimcilar(element: () => object, m: OkuyucuYonetici) {
  const el = () => element() as unknown as HTMLButtonElement;
  const pen = new PenToolbar(el(), { close() {}, undo() {}, redo() {}, toolChanged() {}, save() {}, elModu() {} }, m.boyutDinle);
  const temiz = new TemizDugme({ temizGrup: el(), temiz: el(), temizStil: el(), balonIdleri: { temiz: 't', sayfaEkle: 's' } } as never,
    el(), { degistir() {}, stil() {} }, m.boyutDinle);
  const sayfa = new SayfaEkleBalon({ sayfaEkle: el(), balonIdleri: { temiz: 't', sayfaEkle: 's' } } as never, {
    bilgi: async () => ({}) as never, ekle() {}, sil() {}, geriGetir() {}, yapistir() {}, geriAl() {} }, m.boyutDinle);
  return { pen, temiz, sayfa, dispose: () => { pen.dispose(); temiz.dispose(); sayfa.dispose(); } };
}

it("D1-0 a: a second side's three popover subscriptions come and go 50 times without leaking", () => {
  const element = sahteDom();
  const m = new OkuyucuYonetici({ a: taraf(), b: taraf() }, { sonTarafKapandi: vi.fn() });
  yardimcilar(element, m);
  expect(m.boyutAboneSayisi).toBe(3);
  for (let i = 0; i < 50; i++) {
    const b = yardimcilar(element, m);
    expect(m.boyutAboneSayisi).toBe(6);
    b.dispose();
    expect(m.boyutAboneSayisi).toBe(3);
  }
});

it('D1-0 b: dispose clears every subscription and removes the window keydown/resize listeners', () => {
  const element = sahteDom();
  const win = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', win);
  const m = new OkuyucuYonetici({ a: taraf() }, { sonTarafKapandi: vi.fn() });
  m.bagla();
  const h = yardimcilar(element, m);
  const f = vi.fn();
  m.boyutDinle(f);
  expect(m.boyutAboneSayisi).toBe(4);
  m.dispose();
  expect(m.boyutAboneSayisi).toBe(0);
  expect(win.removeEventListener.mock.calls).toEqual([['keydown', m.keydown, true], ['resize', m.resize]]);
  m.resize();
  expect(f).not.toHaveBeenCalled();
  h.dispose();   // a helper disposed after its manager: harmless
  expect(m.boyutAboneSayisi).toBe(0);
});

it('D1-0 c: resize runs the focused side first, then the subscribers in registration order', () => {
  const element = sahteDom();
  const sira: string[] = [];
  const a = taraf();
  a.resize = vi.fn(() => { sira.push('taraf'); });
  const m = new OkuyucuYonetici({ a }, { sonTarafKapandi: vi.fn() });
  const pen = vi.spyOn(PenToolbar.prototype as unknown as { closePopover(): void }, 'closePopover').mockImplementation(() => { sira.push('kalem'); });
  const temiz = vi.spyOn(TemizDugme.prototype, 'balonKapat').mockImplementation(() => { sira.push('temiz'); return false; });
  const sayfa = vi.spyOn(SayfaEkleBalon.prototype, 'balonKapat').mockImplementation(() => { sira.push('sayfa'); return false; });
  yardimcilar(element, m);
  const ek = () => { sira.push('ek'); };
  const birak = m.boyutDinle(ek);
  m.resize();
  expect(sira).toEqual(['taraf', 'kalem', 'temiz', 'sayfa', 'ek']);
  birak(); sira.length = 0;
  m.resize();
  expect(sira).toEqual(['taraf', 'kalem', 'temiz', 'sayfa']);
  pen.mockRestore(); temiz.mockRestore(); sayfa.mockRestore();
});

it('D1-0 d: two manager instances keep their subscribers apart', () => {
  const m1 = new OkuyucuYonetici({ a: taraf() }, { sonTarafKapandi: vi.fn() });
  const m2 = new OkuyucuYonetici({ a: taraf() }, { sonTarafKapandi: vi.fn() });
  const f1 = vi.fn(), f2 = vi.fn();
  m1.boyutDinle(f1);
  const birak2 = m2.boyutDinle(f2);
  expect([m1.boyutAboneSayisi, m2.boyutAboneSayisi]).toEqual([1, 1]);
  m1.resize();
  expect(f1).toHaveBeenCalledTimes(1);
  expect(f2).not.toHaveBeenCalled();
  m2.boyutDinle(f1);   // the same callback in the other manager
  birak2();
  m2.dispose();
  expect([m1.boyutAboneSayisi, m2.boyutAboneSayisi]).toEqual([1, 0]);
  m1.resize();
  expect(f1).toHaveBeenCalledTimes(2);
  expect(f2).not.toHaveBeenCalled();
});

// D1-1: side by side both sides change size
function sirali(sira: string[], ad: string, open = true) {
  const t = taraf(open);
  t.resize = vi.fn(() => { sira.push(ad); });
  return t;
}

it('D1-1 a: with B open, resize runs the focused side, then the other open side, then the subscribers', () => {
  const sira: string[] = [];
  const a = sirali(sira, 'a'), b = sirali(sira, 'b');
  const m = new OkuyucuYonetici({ a, b }, { sonTarafKapandi: vi.fn() });
  m.boyutDinle(() => { sira.push('abone1'); });
  m.boyutDinle(() => { sira.push('abone2'); });
  m.resize();
  expect(sira).toEqual(['a', 'b', 'abone1', 'abone2']);
  sira.length = 0;
  m.odakla('b');
  m.resize();
  expect(sira).toEqual(['b', 'a', 'abone1', 'abone2']);
});

it('D1-1 b: without B the order is the one of before (A, then the subscribers)', () => {
  const sira: string[] = [];
  const m = new OkuyucuYonetici({ a: sirali(sira, 'a') }, { sonTarafKapandi: vi.fn() });
  m.boyutDinle(() => { sira.push('abone'); });
  m.odakla('b');   // no B: ignored
  m.resize();
  expect(sira).toEqual(['a', 'abone']);
});

it('D1-1 c: yerlesimDegisti (B opened / closed, no window resize) reaches both sides and the subscribers', () => {
  const sira: string[] = [];
  const m = new OkuyucuYonetici({ a: sirali(sira, 'a'), b: sirali(sira, 'b') }, { sonTarafKapandi: vi.fn() });
  m.boyutDinle(() => { sira.push('abone'); });
  m.yerlesimDegisti();
  expect(sira).toEqual(['a', 'b', 'abone']);
});

it('D1-1 d: a closed other side gets no resize; the focused side always does (as before)', () => {
  const sira: string[] = [];
  const a = sirali(sira, 'a'), b = sirali(sira, 'b', false);
  const m = new OkuyucuYonetici({ a, b }, { sonTarafKapandi: vi.fn() });
  m.resize();
  m.yerlesimDegisti();
  expect(sira).toEqual(['a', 'a']);
  sira.length = 0;
  m.odakla('b');
  a.open = false;
  m.resize();
  expect(sira).toEqual(['b']);
});

// ---- D2-0: B's limits feature by feature (TarafKapali), the flag, the write-queue event ----

it('D2-0 KARAR 6 / D2-2 merge: the flag turns everything on in B (D2-1 zoom, D2-2 pen, search, Drive); frozen, one place', () => {
  const hepsi: TarafKapali = { kalem: false, arama: false, yakinlasma: false, driveYaz: false };
  expect(B_KAPALI).toEqual(hepsi);
  expect(Object.keys(B_KAPALI).sort()).toEqual(['arama', 'driveYaz', 'kalem', 'yakinlasma']);
  expect(Object.isFrozen(B_KAPALI)).toBe(true);
  expect(() => { (B_KAPALI as TarafKapali).kalem = true; }).toThrow();
  expect(B_KAPALI.kalem).toBe(false);
});

it('D2-0: bKapali() is the flag; a part turns one feature on in its test without touching the flag', () => {
  expect(bKapali()).toEqual(B_KAPALI);
  expect(bKapali()).not.toBe(B_KAPALI);
  expect(Object.isFrozen(bKapali())).toBe(true);
  expect(bKapali({ kalem: true })).toEqual({ kalem: true, arama: false, yakinlasma: false, driveYaz: false });
  expect(bKapali({ kalem: true, arama: true })).toEqual({ kalem: true, arama: true, yakinlasma: false, driveYaz: false });
  expect(B_KAPALI).toEqual({ kalem: false, arama: false, yakinlasma: false, driveYaz: false });
});

it('D2-0: the write queue\'s steps reach the service as `yazimDurumu` once its page listeners are bound (nobody tells one yet)', () => {
  const kayit: string[] = [];
  vi.stubGlobal('document', { addEventListener: (t: string) => kayit.push(`document:${t}`), visibilityState: 'visible' });
  vi.stubGlobal('addEventListener', (t: string) => kayit.push(`window:${t}`));
  const s = new OkuyucuServis();
  const duyulan = vi.fn();
  s.abone('yazimDurumu', duyulan);
  const d: YazimDurumu = { dosya: 'kitapJson', ad: 'k/kitap.json', asama: 'bitti', deneme: 1, sonuc: 'yazildi', sure: 12, zaman: 5 };
  yazimBildir(d);
  expect(duyulan).not.toHaveBeenCalled();   // not bound yet
  const o = { cevrimici: vi.fn(), sayfaIsleri: vi.fn() };
  s.dinleyicileriBagla(o);
  s.dinleyicileriBagla(o);   // once
  // the same DOM listeners as before: no new one for the queue
  expect(kayit).toEqual(['document:visibilitychange', 'window:pagehide', 'window:beforeunload', 'window:online', 'window:online']);   // D2-2b: beforeunload too
  yazimBildir(d);
  expect(duyulan).toHaveBeenCalledExactlyOnceWith(d);
});
