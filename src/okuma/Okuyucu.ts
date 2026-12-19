import { viewSize } from '../ui/ekran';
import { OkuyucuTaraf } from './OkuyucuTaraf';
import { OkuyucuServis } from './okuyucuServis';
// D2-2 P6: B's Drive context (its toasts; both modules come through OkuyucuTaraf already)
import { toast } from '../ui/toast';
import { t } from '../dil';
import { OkuyucuYonetici } from './okuyucuYonetici';
// D1-1: after the reader, so the modules load in the order of before (IcindekilerKitabi comes through OkuyucuTaraf)
import { aBoyutu, ikiKitapAcik, ikiKitapKilidi, IkiKitapKabugu, kutu } from './ikiKitap';
// D2-0: slice 2's contract (B's limits from the flag; the line between the books; opening beside from the search)
import { B_KAPALI } from './ikiKitapBayrak';
import { ortaCizgiKur } from './ortaCizgi';
import { ikinciTaraftaAc as ikinciTarafaDevret, type IkinciTarafBaglami, type IkinciTarafHedefi } from './ikinciTaraftaAc';
import { IcindekilerKitabi, type ReaderContext } from '../ui/IcindekilerKitabi';
import type { Book } from '../model/types';
import { markOpened } from './okumaDurumu';
import type { DriveLocation } from '../drive/driveLibrary';
import type { RoomScene } from '../scene';
import type { MiniKitaplikCore, SelectionSource } from '../ui/miniKitaplik';

export type { SayfaIsiBaglami } from './OkuyucuTaraf';

const servis = new OkuyucuServis();
// Without ?ikiKitap=1 exactly as before. With it, A's size is its own box while B is open (ikiKitap.ts).
const kilit = ikiKitapKilidi();
const a = new OkuyucuTaraf(document, { ad: 'a', sonek: '', kalemTercihAnahtari: 'defter.kalem', boyut: kilit ? aBoyutu : viewSize, yanYana: kilit ? ikiKitapAcik : () => false, boyuttaYakiniKoru: kilit }, servis);
const yonetici = new OkuyucuYonetici({ a }, servis);
a.yonetici = yonetici;

// D2-2 P6 (K131, KARAR 2.10): with kapali.driveYaz off in B (ikiKitapBayrak.ts; locked address only) the facade's
// Drive hooks below reach B too: the page job, the file trash, the folder making and the contents context; a moved
// topic's path, a library reload and a sign-out. Off (today): only A, exactly as before.
const bYaz = kilit && !B_KAPALI.driveYaz;
let bTarafi: () => OkuyucuTaraf | null = () => null;   // B once built (ikiKitapKur)
let bKapat: () => boolean = () => false;               // B closed if it was open → true
const taraflar = (): OkuyucuTaraf[] => { const b = bYaz ? bTarafi() : null; return b ? [a, b] : [a]; };
type IcBaglam = Parameters<OkuyucuTaraf['setIcindekilerBaglami']>[0];
let icBaglamSon: IcBaglam | undefined;                 // main.ts's last context: B takes it when it is built
// D2-2 P6 (9e): measured in Chromium, an IndexedDB write that starts in pagehide / visibilitychange is lost when the
// tab goes to another address (12 / 12), one that starts in beforeunload is kept (12 / 12). The pen's device record
// waits 300 ms after the last stroke (PendingSaver), so those strokes are written already in beforeunload too (the
// pagehide flush stays for Safari, which may not fire beforeunload).
if (bYaz) globalThis.addEventListener?.('beforeunload', () => { void servis.saver?.flush(); });

// Two books, D1-1: only with ?ikiKitap=1. Without it nothing below runs (no element, class or listener).
let panel: MiniKitaplikCore | null = null;
type SelectedBook = { book: Book; folder: string; context?: ReaderContext };
let bindPanel: ((scene: Pick<RoomScene, 'kitaplikGoruntusu' | 'kitaplikDegisti'>, bookTitle: (id: string) => string, findBook: (id: string) => SelectedBook | null) => Promise<void>) | undefined;
export function ikiKitapSahneBagla(scene: Pick<RoomScene, 'kitaplikGoruntusu' | 'kitaplikDegisti'>, bookTitle: (id: string) => string, findBook: (id: string) => SelectedBook | null): void {
  if (!kilit) return;
  void bindPanel?.(scene, bookTitle, findBook);
}
export function ikiKitapPaneliKapat(): void { if (kilit) panel?.close(); }

// D2-0 binding point (b): a library-search result on the second side ('sag') or instead of A ('sol').
// The body is ikinciTaraftaAc.ts (D2-1 P3). Without ?ikiKitap=1: false at once (nothing is built).
let ikinciBaglam: IkinciTarafBaglami | null = null;
export function ikinciTaraftaAc(hedef: IkinciTarafHedefi): Promise<boolean> {
  return kilit && ikinciBaglam ? ikinciTarafaDevret(ikinciBaglam, hedef) : Promise.resolve(false);
}

function ikiKitapKur(yer: () => DriveLocation | null): void {
  let contents: IcindekilerKitabi;
  let selected: SelectedBook | null = null;
  const kabuk = new IkiKitapKabugu<OkuyucuTaraf>({
    belge: document, yonetici, yer, darKapat: bYaz,   // D2-2 (9a): a phone width closes B
    kur: kok => {
      const boyut = kutu(() => document.getElementById('readerB'));
      // D2-0 binding point (c): B's limits from the flag (ikiKitapBayrak.ts); with zoom on, B keeps its zoom on a resize like A
      const b = new OkuyucuTaraf(kok, { ad: 'b', sonek: 'B', kalemTercihAnahtari: 'defter.kalem.b', boyut, yanYana: () => true, kapali: B_KAPALI, boyuttaYakiniKoru: !B_KAPALI.yakinlasma }, servis);
      b.yonetici = yonetici;
      if (bYaz) bDriveBagla(b);
      contents = new IcindekilerKitabi(kok, { sonek: 'B', boyut });
      contents.initReader(kabuk.gizle, (unit, topic, resume) => {
        if (!selected || kabuk.gecis || !kabuk.acik) return;
        yonetici.odakla('b');
        void b.openOkuyucu(selected.book, selected.folder, unit, topic, kabuk.gizle, resume);
      }, () => {});
      kok.addEventListener('pointerdown', () => yonetici.odakla('b'), true);
      kok.querySelectorAll('.o-yer').forEach(button => button.addEventListener('click', kabuk.takas));
      return { taraf: b, kitap: contents };
    },
  });
  kabuk.bagla();
  // D2-0 binding point (a): the line between the two books (ortaCizgi.ts, D2-1 P2); today it adds nothing
  ortaCizgiKur(kabuk, yonetici);
  ikinciBaglam = { kabuk, a, yonetici, icindekiler: () => contents, secildi: s => { selected = s; }, paneliKapat: ikiKitapPaneliKapat };
  yonetici.ikinciyiKapat = () => { if (!kabuk.acik) return false; kabuk.gizle(); return true; };
  bTarafi = () => kabuk.b;
  bKapat = () => yonetici.ikinciyiKapat?.() ?? false;
  if (bYaz) eklemeHedefiCevapla(() => kabuk.acik ? kabuk.b : null);
  yonetici.anaKapanacak = kabuk.gizle;
  yonetici.bIcindekilerTus = e => {
    if (document.getElementById('ikPanel') || !kabuk.acik || kabuk.gecis) return;
    contents?.keydown(e);
  };
  let lastSelection: { id: string; kaynak: SelectionSource } | null = null;
  bindPanel = async (scene, bookTitle, findBook) => {
    const { miniKitaplik } = await import('../ui/miniKitaplik');
    if (panel) return;
    panel = miniKitaplik({ belge: document, duzen: kabuk.duzen, boyutDinle: yonetici.boyutDinle,
      butce: servis.budget, sahne: scene, kitapAdi: bookTitle, dugme: () => document.getElementById('oYanina'),
      onSec: (id, kaynak) => {
        if (kabuk.acik || kabuk.gecis || !a.isOkuyucuOpen()) return;
        const found = findBook(id);
        if (!found || kabuk.duzen() === null) return;
        lastSelection = { id, kaynak }; selected = found;
        panel?.close();
        if (!kabuk.goster(true)) return;
        markOpened(found.book);
        contents.openReader(found.book, found.context ?? { shelfName: null, daysSinceOpened: null, owner: null });
      },
    });
    document.getElementById('oYanina')?.addEventListener('click', () => { if (!kabuk.acik && a.isOkuyucuOpen()) panel?.toggle(); });
  };
  // development only (not in the build): open / close B without the panel of D1-3
  if (import.meta.env.DEV) {
    const rect = (id: string) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; };
    (window as unknown as Record<string, unknown>).__ikiKitap = {
      // no book given: A's open book and topic. Another book than A's comes with the panel (D1-3 / D1-4).
      ac: async (kitapId?: string, unit?: number, topic?: number): Promise<boolean> => {
        ikiKitapPaneliKapat();
        const book = a.book;
        if (kabuk.duzen() === null || !a.isOkuyucuOpen() || !book || (kitapId !== undefined && kitapId !== book.id)) return false;
        if (kabuk.acik) return true;
        const b = kabuk.goster();
        if (!b) return false;
        await b.openOkuyucu(book, a.folder, unit ?? a.current.unit, topic ?? a.current.topic, kabuk.gizle);
        if (!b.isOkuyucuOpen()) { kabuk.gizle(); return false; }
        return true;
      },
      kapat: () => { kabuk.gizle(); },
      // D2-2 P6: the two sides' open topic (the e2e checks a moved path on both)
      konular: () => ({ a: a.isOkuyucuOpen() ? a.topic?.klasor ?? null : null, b: kabuk.b?.isOkuyucuOpen() ? kabuk.b.topic?.klasor ?? null : null,
        kitap: a.book?.id ?? null, dosya: a.pages[0]?.dosyaId ?? null }),
      durum: () => ({ acik: kabuk.acik, gecis: kabuk.gecis, odak: yonetici.odak, duzen: kabuk.duzen(), aKutu: rect('reader'), bKutu: kabuk.acik ? rect('readerB') : null, butceAnahtarlari: servis.budget.keys,
        panel: { ...panel?.status(), sonSecim: lastSelection } }),
    };
  }
}

// ---- D2-2 P6: B's Drive context ----

// B is built: it takes the contents context main.ts gave last (the page job, file trash and folder making are in
// the shared service already, so B reads them by itself), and its photo toast names the second book.
function bDriveBagla(b: OkuyucuTaraf): void {
  if (icBaglamSon !== undefined) b.setIcindekilerBaglami(icBaglamSon);
  // the adding's result comes to B (okuyucuServis: the photo's owner side, V15); its toast says where it went
  const eklendi = b.afterAdding;
  b.afterAdding = (k, metin, r) => eklendi(k, `${t('iki.ekle.bKonusuna', { konu: k.konuBaslik })} · ${metin}`, r);
}

// The photo / file panel (lazy, no import of this module) asks where its adding goes while two books are open:
// the side whose panel it is (the one touched last, else the other open side) answers with its book and topic.
export const EKLEME_HEDEFI = 'defter-ekleme-hedefi';
export interface EklemeHedefiSorusu { konu: string; kitap?: string; hedefKonu?: string }
function eklemeHedefiCevapla(b: () => OkuyucuTaraf | null): void {
  document.addEventListener(EKLEME_HEDEFI, e => {
    const d = (e as CustomEvent<EklemeHedefiSorusu>).detail, ikinci = b();
    if (!d || !ikinci) return;
    const sira = yonetici.odak === 'b' ? [ikinci, a] : [a, ikinci];
    const x = sira.find(s => s.isOkuyucuOpen() && s.topic?.title === d.konu) ?? sira.find(s => s.isOkuyucuOpen());
    if (!x?.book || !x.topic) return;
    d.kitap = x.book.baslik;
    d.hedefKonu = x.topic.title;
  });
}

// The facade's hooks reach each side (the shared service's ones are set again on B for its bar).
export const setKlasorAcma: OkuyucuTaraf['setKlasorAcma'] = f => { for (const x of taraflar()) x.setKlasorAcma(f); };
export const setDosyaCop: OkuyucuTaraf['setDosyaCop'] = d => { for (const x of taraflar()) x.setDosyaCop(d); };
export const setSayfaIsi: OkuyucuTaraf['setSayfaIsi'] = b => { for (const x of taraflar()) x.setSayfaIsi(b); };
export const setIcindekilerBaglami = (b: IcBaglam): void => {
  icBaglamSon = b;
  for (const x of taraflar()) x.setIcindekilerBaglami(b);
};
// The book(s) left the desk / the library was reloaded: every side forgets its pages and folder ids.
export const forgetBook = (): void => { for (const x of taraflar()) x.forgetBook(); };
// A topic moved (V4): every side follows it (B's folder ids too: its next photo goes to the new place).
// true: the same topic was open on both sides (main.ts's toast says so).
export const okuyucuYolTasi = (kitapId: string, eski: string, yeni: string): boolean => {
  const acik = taraflar().filter(x => x.isOkuyucuOpen() && x.book?.id === kitapId && x.topic?.klasor === eski).length;
  for (const x of taraflar()) x.okuyucuYolTasi(kitapId, eski, yeni);
  return acik > 1;
};
export const konuSayfaIsiVar = async (kitapId: string, yol: string): Promise<boolean> => {
  for (const x of taraflar()) if (await x.konuSayfaIsiVar(kitapId, yol)) return true;
  return false;
};
// Sign-out (V13): B closes first (its strokes go to the device and reach Drive after the next sign-in), then every
// side forgets the account's records.
export const okuyucuOturumKapandi = (): void => {
  const kapandi = bYaz && bKapat();
  for (const x of taraflar()) x.okuyucuOturumKapandi();
  if (kapandi) toast(t('iki.oturumKapandi'));
};
// The session ran out (also in the middle of an upload, V13): B closes the same way; A stays as before.
export const okuyucuOturumDoldu = (): void => {
  if (bYaz && bKapat()) toast(t('iki.oturumKapandi'));
};
// V16: the file is on screen on both sides (the trash dialog tells the other side's waiting strokes).
export const dosyaIkiTaraftaAcik = (fileId: string): boolean =>
  taraflar().filter(x => x.isOkuyucuOpen() && x.pages.some(p => p.dosyaId === fileId)).length > 1;

export const bekleyenKalemIdleri = a.bekleyenKalemIdleri;
export const isOkuyucuOpen = a.isOkuyucuOpen;
export const okuyucuKonumu = a.okuyucuKonumu;
export const kalemKaydiCihazaYaz = a.kalemKaydiCihazaYaz;
export const kalemYuklemeSuruyor = a.kalemYuklemeSuruyor;
export const okuyucuAra = a.okuyucuAra;
// A thin wrapper: the same call to A; the place (yer) is kept for B (built later, with the same Drive location)
export const initOkuyucu = (yer: () => DriveLocation | null): void => {
  a.initOkuyucu(yer);
  if (kilit) ikiKitapKur(yer);
};
export const openOkuyucu = a.openOkuyucu;
export const openOkuyucuDuzenle = a.openOkuyucuDuzenle;
export const icindekilerDugmesi = a.icindekilerDugmesi;
export const fotoYuklemeSuruyor = a.fotoYuklemeSuruyor;
export const closeOkuyucu = a.closeOkuyucu;
export const sayfaEklemeOrtami = a.sayfaEklemeOrtami;
