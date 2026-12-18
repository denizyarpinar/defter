import { viewSize } from '../ui/ekran';
import { OkuyucuTaraf } from './OkuyucuTaraf';
import { OkuyucuServis } from './okuyucuServis';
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
    belge: document, yonetici, yer,
    kur: kok => {
      const boyut = kutu(() => document.getElementById('readerB'));
      // D2-0 binding point (c): B's limits from the flag (ikiKitapBayrak.ts); with zoom on, B keeps its zoom on a resize like A
      const b = new OkuyucuTaraf(kok, { ad: 'b', sonek: 'B', kalemTercihAnahtari: 'defter.kalem.b', boyut, yanYana: () => true, kapali: B_KAPALI, boyuttaYakiniKoru: !B_KAPALI.yakinlasma }, servis);
      b.yonetici = yonetici;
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
      durum: () => ({ acik: kabuk.acik, gecis: kabuk.gecis, odak: yonetici.odak, duzen: kabuk.duzen(), aKutu: rect('reader'), bKutu: kabuk.acik ? rect('readerB') : null, butceAnahtarlari: servis.budget.keys,
        panel: { ...panel?.status(), sonSecim: lastSelection } }),
    };
  }
}

export const setKlasorAcma = a.setKlasorAcma;
export const setDosyaCop = a.setDosyaCop;
export const setIcindekilerBaglami = a.setIcindekilerBaglami;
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
export const forgetBook = a.forgetBook;
export const openOkuyucu = a.openOkuyucu;
export const openOkuyucuDuzenle = a.openOkuyucuDuzenle;
export const icindekilerDugmesi = a.icindekilerDugmesi;
export const okuyucuOturumKapandi = a.okuyucuOturumKapandi;
export const fotoYuklemeSuruyor = a.fotoYuklemeSuruyor;
export const setSayfaIsi = a.setSayfaIsi;
export const closeOkuyucu = a.closeOkuyucu;
export const sayfaEklemeOrtami = a.sayfaEklemeOrtami;
export const okuyucuYolTasi = a.okuyucuYolTasi;
export const konuSayfaIsiVar = a.konuSayfaIsiVar;
