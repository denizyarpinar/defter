import { konuTasiAcik } from '../kitap/konuTasi';
import { tasiYolKilitli } from '../kitap/konuTasiKilit';
import { islerKesin } from './sayfaIsiDepo';
import { agacGecersiz } from '../arama/kitaplikAgaci';
import { listChildren, SessionExpired } from '../drive/drive';
import { drivePdfApi, type YuklemeDinleyici } from '../drive/pdfYazici';
import { penLayerSvg } from '../kalem/cizimKatmani';
import { isEmptyDiff, remainingDiff, type PendingRecord } from '../kalem/bekleyenFark';
import { fileIdOf, versionOf, type Place, type ViewOf } from '../kalem/cizimModeli';
import { inView, type StrokeView } from '../kalem/cizgi';
import { dil, t as dilT, type Anahtar } from '../dil';   // 6.5-3: t is a topic in this file
import { locative } from '../kalem/gecmis';
import { penLayerMode } from '../kalem/defterNotu';
import { PenToolbar, strokeStyle } from '../kalem/kalemCubugu';
import { PenInput } from '../kalem/kalemModu';
import type { PenViewport } from '../kalem/koordinat';
import type { UploadStatus, Uploaded } from '../kalem/pdfKayit';
import { OZET_ADI, type KonuEklemeOrtami, type KonuyaEklendi } from '../defter/konuyaEkle';
import { ekIsaretleri, ozeteSayfaEkle, SayfaEklemeAgHatasi, SayfaEklemeCakisma, SayfaYazmaYok, type EklenenSayfalar, type EkKaynak, type SilinenYedek } from '../defter/ozeteEkle';
import { bosSayfaBilgisi, sayfaIziAl, type BosSayfaBilgisi, type Desen, type Yon } from '../defter/bosSayfa';
import { KalemKaydiBekliyor, sayfaIsiCalistir, SayfaIsiYarim, yeniEklemeIsi, yeniGeriAlIsi, yeniGeriKoymaIsi, yeniSilmeIsi, yeniYapistirmaIsi, type SayfaIsi, type SayfaIsiOrtami } from '../defter/bosSayfaIsi';
import { bantNotlari } from '../defter/yapistir';
import { kurdeleGeriKoy, kurdeleGeriKoyYerinde, kurdeleKaydir, kurdeleKaydirYerinde, ocrGeriKoy, ocrKaydir, ocrSil, silinenKurdeleler, type TasinanKurdele } from '../kitap/sayfaKaydir';
import { jsonDegistir, type JsonDrive } from '../drive/jsonDegistir';
import { topicKey } from '../model/okumaYamasi';
import { SayfaEkleBalon, type BalonBilgisi } from '../ui/sayfaEkleBalon';
import { eklemeEngeli, eklemeHedefi, eklemeSonrasiOkunan, geriGetirGorunur, isSonrasiSayfa, kitapCiftiSonrasi, okunanTaraflar, sayfaEkleGorunur, silmeEngeli, silmeHedefi, silmeSonrasiOkunan, silOnay, varsayilanTaraf, yapistirGeriAlOnay, isSuruyorMetni, okumaSuruyorMetni, yapistirHedefleri, type GorunenSayfa, type OkunanSonrasi, type SilmeHedefi, type Taraf, type YapistirBilgisi, type YapistirHedefi } from '../ui/sayfaEkleDurumu';
import { isKaydet, isler, isleriTemizle, isSil } from './sayfaIsiDepo';
import { yedekAl, yedekBuda, yedekleriTemizle, yedekSil, yedekYaz } from './silinenSayfaDepo';
import { bekleyenFotoDepo } from '../defter/bekleyenFoto';
import type { BekleyenFoto, BekleyenJpeg } from '../defter/bekleyenFotoKayit';
import type { FotoEkleyiciBaglam } from '../defter/fotoEkleme';
import { hazirlikAl, hazirlikEkle, mb, olcumAcik, olcumAl, olcumBaslat, olcumBitir, type Olcum } from '../defter/sureOlcum';
import { bantKarari, ekBantDosyasi, ekAyriAcik, ekOzetAdi, ekSaltOkunur, siradakiEk, type EkKarari } from '../defter/ozetEkBandi';
import { seritDurumu } from '../defter/fotoEklemeMetin';
import { DOSYA_ACCEPT, dosyaTuru, ILK_BAYT_SAYISI, type DosyaTuruSonucu } from '../defter/dosyaTuru';
import type { HazirDosya } from '../defter/dosyaHazirla';
import type { DosyaPanelKaynak } from '../ui/dosyaPanel';
import type { SecimKarari } from '../defter/gorselListesi';
import type { TekDosyaYolu } from '../defter/dosyaPanelDurumu';
import type { AltKlasor, DosyaEklemeOrtami, DosyaEklendi, DosyaHedefi } from '../defter/konuyaDosyaEkle';
import type { DriveFile } from '../drive/drive';
import type { DriveLocation } from '../drive/driveLibrary';
import { PdfYazilamaz, readDefterStrokes } from '../kalem/pdfNotlari';
import { drivePdfOlusturApi } from '../drive/pdfOlustur';
import { FotoDurumKutusu } from '../ui/fotoDurum';
import type { Book, ChapterStatus, PageMark } from '../model/types';
import { bookUnits, usesUnits } from '../model/units';
import { esc } from '../ui/dom';
import { bosDurumMetni } from '../ui/icindekilerDurumu';
import { copDugmesiGorunur, copSonrasiSecim, dosyaCopHedefi, geriGelenSecim, materyallerdenCikar } from '../kitap/dosyaCop';
import { bosKonuDurumu, konuKurdelesi, kurdeleSecimi, okumaKaydiYazilsinMi, type BosKonuDurumu } from './bosKonu';
import { IcindekilerDuzenleyici, type IcindekilerBaglami } from '../ui/icindekilerDuzenle';
import { fpsCounter } from '../ui/fps';
import { gorunurAlaniDuzelt } from '../ui/gorunurAlan';
import { installOkuyucuKaydirma } from '../ui/okuyucuKaydirma';
import { ST } from '../ui/reader';
import { toast } from '../ui/toast';
import { elModuEnabled } from '../kalem/girdi';
import { errorText } from '../ui/hataKutusu';
import { shareBudget } from './canvasButcesi';
import { SingleFlight } from './cizimKuyrugu';
import { getPdf, putPdf } from './pdfOnbellek';
import { SourceResolver } from './kaynakCoz';
import { konuKesfet } from './konuAra';
import {
  acikIndeks, dosyaEklemeKarari, dosyaGosterHedefi, eklenenMateryal, GOSTER_OTOMATIK, gosterIndeksi, konuBirlestir, sayfaListesiniGenislet,
  yeniIndeks, yenilemeKarari, type EklemeSonucu, type EklenenDosya, type GosterHedefi
} from './eklemeYenileme';
import { visiblePages, yenidenDuzenGerekir } from './kitapDuzen';
import { BookView } from './kitapModu';
import { buildBookPages, buildSolutionPages, buildTopicPages, type BookPage } from './kitapSayfalari';
import { MATERIAL_LABEL, availableKinds, defaultKind, secimliTur, discoverTopic, ekleriAl, emptyMaterials, gercekOzet, type MaterialKind, type TopicMaterials } from './konuKesfi';
import type { EkSahte } from './ekSahte';
import { discoverSampleTopic, isSampleId } from './ornekKaynak';
import { autoTopicStatus, cycleStatus, markChapterPage, markTopicPage, type Resume } from './okumaDurumu';
import { MetinOnbellek } from './metinOnbellek';
import type { Dikdortgen } from './metinAra';
import { OkuyucuArama } from './okuyucuArama';
import { okuyucuDom } from './okuyucuDom';
import { pageCache, topicCache, type OkuyucuServis, type OkuyucuServisKancalari, type Prepared } from './okuyucuServis';
import { OkumaIzni, okumaGorunur } from '../ocr/okumaIzni';
import type { OcrKayit } from '../ocr/kayit/sema';
import { tercihOku, tercihYaz } from '../elYazisi/temizGorunum';
import type { Stil } from '../elYazisi/basici';
import { TemizDugme } from '../ui/temizDugme';
import { temizIzYaz } from './temizIz';
import type { TemizBildirim } from './temizYaziOkuyucu';
import type { TemizSahte } from './temizSahte';
import type { BosSayfaSahte, BosSayfaSahteDurum, SahteSecenek } from './bosSayfaSahte';
import { currentToken } from '../drive/auth';
import { PageContent, pageKind } from './sayfaIcerik';
import { PAD_TOP, canvasSize, currentPage, layoutPages, visibleRange, type Layout } from './sanalListe';
import { anchorPoint, covers, detailRect, pdfLeft, tapZone, visiblePart, type Rect } from './yakinlastirma';
import { ZoomController } from './zoomKontrol';
import { gizliTut, yakinlastirmayiKapat } from './ikiKitap';
import { cizimKilidi } from './cizimKilidi';
import { anahtarGuncel, dosyaListesi, type DosyaDegisikligi } from './dosyaDegisti';

// Full-screen reader. PDF mode (task 3.2): pages one under the other.
// Book mode (task 3.3, kitapModu.ts): two pages side by side, pages turn.
// surum 1: all pages of the book. surum 2 (task 3.2b): one material of one topic, chosen with tabs.
// Only the visible pages ±2 have a canvas / photo; the others are grey boxes of the right size.
// Task 3.4: contents panel, page slider, zoom (zoomKontrol.ts); zoomed pages get a sharp "detail" canvas.
// Task 3.5: the page on screen becomes the ribbon, topics get "okunuyor" / "okundu" (okumaDurumu.ts).
// Task 4.6: pen mode (kalemModu.ts): live drawing into an in-memory model per PDF file (cizimModeli.ts), not saved yet.
// Task 4.7: eraser and undo / redo (one history for the reader session, all files).
// Task 4.8b: the pending strokes are uploaded into the PDF on Drive (pdfKayit.ts).
// Task 4.9d: the ?kalemYaz=1 safety lock is gone (real Drive tests done in 4.8c); the sample library never uploads.

const PEN_LAYER = penLayerMode();   // task 4.5: ?cizimKontrol=1 / ?defterNot=goster
const MAX_WIDTH = 760;   // prototype #pdfView: min(760px, 100vw − 32px)
const SIDE = 16;

interface Mounted {
  release(): void;
  detail?(view: DOMRect | null, maxPx?: number, yukselt?: boolean): void;   // zoomed: draw the visible part sharp (≤ maxPx); null: free it; yukselt (D2-1): redraw a blurry one if it can be sharper now
  detailWant?(view: DOMRect): number;                     // pixels that sharp part would like
  wake?(): void;                                          // the page is on screen: draw it if it was freed
  // task 4.6, PDF pages: the page's box, its source, its viewport (once known) and its pen layer drawn again
  box?: HTMLElement;
  pdf?: BookPage;
  vp?: PenViewport;
  layer?(): void;
  ara?(): void;   // task 6.3c: the search highlight drawn again
  yenile?(stil?: boolean): void;   // task 6.4e-2: clean ↔ original changed for this page (stil: the style changed)
}

// surum 2: the open topic and what is shown of it
interface OpenTopic {
  title: string;
  klasor: string;         // the topic's folder, from the book's folder
  materials: TopicMaterials;
  kind: MaterialKind | null;   // task 6.K6a: null = no materials yet (the bar shows only Fotoğraf / Dosya ekle)
  fileIndex: number;      // Übungen / Ödevler: the chosen file
  solution: boolean;      // "Çözümü göster" is on
}   // task 6.5-1: the page read last in this topic

type Mode = 'kitap' | 'pdf';
const MODE_KEY = 'defter.okumaModu';

function loadMode(): Mode {
  try { return localStorage.getItem(MODE_KEY) === 'pdf' ? 'pdf' : 'kitap'; } catch { return 'kitap'; }
}

// ---- reading state (task 3.5) ----

// The material whose last page makes the topic "okundu": Özet, else Orijinal.
const readKind = (m: TopicMaterials): MaterialKind | null => m.ozet.length ? 'ozet' : m.orijinal.length ? 'orijinal' : null;

// ---- contents panel ----

const STATUS_ICON: Record<ChapterStatus, string> = { okunmadi: '•', okunuyor: '◐', okundu: '●', calisildi: '✓', tekrar: '↻' };

// Task 6.5-4a: with ?olcum=1 the real error follows the toast (the iPad has no console; the plain text stays without it)
const teshisli = (metin: string, e: unknown): string => olcumAcik() ? `${metin} (${errorText(e)})` : metin;

// ---- task 6.S-4: a blank page before / after the page on screen, and its removal ----
// Decisions: ui/sayfaEkleDurumu.ts; the job: defter/bosSayfaIsi.ts (PDF → kitap.json → .ocr.json); the PDF goes through
// ozeteSayfaEkle (the pen's queue, ekleVeYukle: tries, conflict, backup, progress). While a job goes the pen doesn't draw
// on that file (pageAt) and no ribbon is recorded in it (recordReading). The open list follows only at the end, in one
// step (pages, pen model, pdf.js document): until then the screen shows the old version as it was.

// main.ts: kitap.json's id, its writer, the book in memory and the writers that must go first (reading state, cover)
export interface SayfaIsiBaglami {
  kitapJsonId(kitapId: string): string | undefined;
  jsonDrive: JsonDrive;
  kitap(kitapId: string): Book | undefined;
  oncesi(): Promise<void>;
}

const ocrPaneliAcik = () => document.getElementById('reader-ocr-search')?.hidden === false;

const nesneMi = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const tekrarDenenebilir = (e: unknown) => e instanceof SayfaIsiYarim || e instanceof SayfaEklemeAgHatasi || e instanceof SayfaEklemeCakisma || e instanceof TypeError;

const IS_BITTI: Record<SayfaIsi['tur'], Anahtar> = {
  ekle: 'sayfaIsi.eklendi', kaldir: 'sayfaIsi.kaldirildi', yapistir: 'sayfaIsi.yapistirildi', yapistirGeriAl: 'sayfaIsi.yapistirGeriAlindi',
  sil: 'sayfaIsi.silindi', geriKoy: 'sayfaIsi.geriGetirildi'
};


interface Detail { canvas: HTMLCanvasElement; rect: Rect; pageW: number; job: { cancel(): void } | null }

const freeCanvas = (c: HTMLCanvasElement) => { c.width = c.height = 0; c.remove(); };

// ---- pen mode (task 4.6) ----

const fileKey = (p: BookPage) => `${p.dosyaId}@${p.modifiedTime}`;

const typing = (t: EventTarget | null) =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
  || (t instanceof HTMLElement && t.isContentEditable);
import type { OkuyucuYonetici, TarafSecenek } from './okuyucuYonetici';

export class OkuyucuTaraf {
  private readonly dinleyiciler = new AbortController();
sahteBaglam = (s: BosSayfaSahte): SayfaIsiBaglami => ({
  kitapJsonId: () => s.kitapJsonId, jsonDrive: s.jsonDrive, kitap: id => this.book?.id === id ? this.book : undefined, oncesi: async () => {}
});
  yonetici!: OkuyucuYonetici;
  private resizeTimer: number | undefined;
  private readonly birak: (() => void)[] = [];
  private get temizBaglami() { return this.servis.temizTarafi(this.s.ad); }
  keydown = (e: KeyboardEvent): void => {
    // task 5.8a / 5.10e: the panel has the keys; task 6.K6b: so has the trash dialog (Esc closes only it)
    // task 6.4e-3: so has the handwriting panel's correction box
    if (!this.open || document.getElementById('fotoPanel') || document.getElementById('dosyaPanel') || document.getElementById('copOnay') || document.getElementById('ocrDuzelt') || document.getElementById('ikPanel')) return;
    // task 6.3c: Ctrl/Cmd+F opens our search box (not the browser's)
    // D1-1 / D2-0: with kapali.arama (B today) the key does nothing there (the browser's box stays shut too)
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); if (!this.s.kapali?.arama && !this.konusuz && !this.bosDurum) this.arama.ac(); return; }
    // The editor's document capture handler cancels the drag; leave its panel open.
    if (e.key === 'Escape' && this.duzenleyici?.surukleniyor) return;
    if (e.key === 'Escape') { e.stopPropagation(); if (this.toolbar?.closePopover() || this.temizDugme?.balonKapat() || this.sayfaEkleBalon?.balonKapat()) return; if (this.tocOpen) this.closeToc(); else if (this.arama.acik) this.arama.kapat(); else if (!this.yonetici.ikinciyiKapat?.()) this.closeOkuyucu(); return; }
    // pen mode: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z and Ctrl+Y redo (not while typing somewhere)
    // D2-2 P5 (KARAR 1): with the pen on in either book, the key undoes the newest stroke, whichever side it is on
    if (!this.s.kapali?.kalem && (e.ctrlKey || e.metaKey) && !e.altKey && (this.penOn || this.otekiKalemde()) && !typing(e.target)) {
      const k = e.key.toLowerCase();
      if (k === 'z' || (k === 'y' && e.ctrlKey && !e.shiftKey)) {
        e.preventDefault();
        this.undoRedo(k === 'y' || e.shiftKey);
        return;
      }
    }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && this.mode === 'pdf' && this.s.yanYana() && !typing(e.target)) {
      e.preventDefault();
      if (!this.zoom.zoomed) this.goToPage(this.focusPage() + (e.key === 'ArrowRight' ? 1 : -1));
      return;
    }
    if (this.mode === 'kitap' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      && !(e.target instanceof HTMLSelectElement) && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      if (!this.zoom.zoomed && !this.pen.isDrawing()) this.bookView?.flip(e.key === 'ArrowRight' ? 1 : -1);   // zoomed: the page stays
    }
  };
  resize = (): void => {
    clearTimeout(this.resizeTimer);
    // task 6.S-2: book mode's new size is laid out by the ResizeObserver already (no second layout)
    this.resizeTimer = window.setTimeout(() => {
      if (this.open) this.showSelectedTab();
      if (this.open && this.pages.length && (this.mode !== 'kitap' || this.kitapAlanDegisti())) { if (!this.s.boyuttaYakiniKoru) this.zoom.reset(); this.dropDetails(); this.relayout(); }
    }, 150);
  };



// Two books, step A1: reader A's elements from the document, ids unchanged (okuyucuDom.ts; each read looks the element up)
dom: ReturnType<typeof okuyucuDom>;

// The pages and their sizes stay in memory while the same book is on the desk.
prepared: { book: Book; folderId: string; pages: BookPage[]; ratios: number[] } | null = null;   // surum 1
// surum 2: the topic and page caches (topicCache, pageCache) are the service module's (A2, okuyucuServis.ts)
resolver: { folderId: string; r: SourceResolver } | null = null;
topic: OpenTopic | null = null;
current = { unit: 0, topic: 0 };   // surum 2: the topic chosen last (also while it is loading)
mainCount = 0;                     // surum 2: pages of the material itself (the solution's come after)
sonOkunan: { kind: MaterialKind; dosya: string; sayfa: number } | null = null;
mode: Mode = loadMode();
bookView: BookView | null = null;
zoom!: ZoomController;
// D2-1 (KARAR 3.4): the next sharpen may redraw a sharp part at a higher resolution (room came back / touched)
keskinlestir = false;

open = false;
session = 0;               // increases on every open/close: late answers of an old one are ignored
book: Book | null = null;
folder = '';
pages: BookPage[] = [];
ratios: number[] = [];
content: PageContent | null = null;
metin: MetinOnbellek | null = null;   // task 6.3b: the pages' text, read on the first search
arama!: OkuyucuArama;                  // task 6.3c: the search bar
// task 6.4c-3: the read handwriting for the search (6.4c-4: for everyone in a Drive library; loaded on the first search)
// 6.4e-2: also the clean view's matches, loaded when a topic opens; its memory stays when the reader closes
// (fingerprints per version, the record KAYIT_OMRU_MS), it goes only on sign-out (okuyucuOturumKapandi)
// 6.4e-2b: the last records and the atlas also on the device per account (shown at once, Drive read behind)
// A2: the record loader (servis.ocrKaynakAl) is in the service
// Task 6.4e-2: clean handwriting in front of the read photo pages (temizYaziOkuyucu.ts, loaded lazily in a Drive
// library: servis.temizAl, A2); the button and its style popover (ui/temizDugme.ts); the choice per device (temizGorunum.ts)
temizSahte: TemizSahte | null = null;   // dev only (temizSahte.ts)
temizTercih = tercihOku(() => localStorage);
temizDugme!: TemizDugme;
temizT0 = 0;            // the list came on screen (performance.now); 0: measured / nothing to measure
temizEslesmeMs = 0;
temizOkunduZaman = 0;
// task 6.4c-4: may this account read handwriting (api/oku status, per token)? The reading buttons only then.
okumaIzni = new OkumaIzni({ token: currentToken });
okumaPaneli: Promise<import('../ocr/okuyucuPanel').OkumaPaneli> | null = null;
layout: Layout = layoutPages([], 0);
baseWidth = 0;             // PDF mode: page width at 100 %
width = 0;                 // … at the current zoom
pageLeft = 0;              // x of the pages inside the scroll content
boxes: HTMLElement[] = [];
mounted = new Map<number, Mounted>();
onClosed: () => void = () => {};
sliding = false;
tocOpen = false;

// Task 6.K5a: the contents' edit mode (a Drive library only: main.ts sets the context, null = the sample library)
icBaglam: IcindekilerBaglami | null = null;
icBirak: (() => void) | null = null;
duzenleyici!: IcindekilerDuzenleyici;
// Task 6.K5b-3: opened from the desk's "İçindekileri düzenle" with no topic open (also a book without topics):
// a text in the page area, the contents panel in edit mode; pen, search and Kitap/PDF hidden. A topic opens → off.
konusuz = false;
// Task 6.K6a: the open topic has no materials (topic.kind null): its buttons and text (bosKonu.ts)
bosDurum: BosKonuDurumu | null = null;
// Task 6.K6a: main.ts tells whether a missing Uebungen / Oedevler may be made (a signed-in Drive context and a root loaded)
setKlasorAcma = (f: () => { kokId: string } | null): void => { this.servis.klasorAcma = f; };
// Task 6.K6b: main.ts tells whether the open file may go to the trash (a root loaded, a signed-in Drive library)
// and runs the dialog (ui/copAkisi.ts)
setDosyaCop = (d: typeof this.servis.dosyaCop): void => { this.servis.dosyaCop = d; if (this.open) this.renderBar(); };

setIcindekilerBaglami = (b: IcindekilerBaglami | null): void => {
  this.icBirak?.();
  this.icBaglam = b;
  // task 6.K5a-2: the reader listens all the time (also outside the edit mode): every change of the queue
  // (a write done, "Tekrar dene", "Vazgeç") redraws the open panel the same way
  this.icBirak = b?.dinle(this.icindekilerDegisti) ?? null;
  this.duzenleyici?.kapat();
  if (this.tocOpen) this.renderToc();
};

icindekilerDegisti = (): void => {
  if (this.konusuz && this.book) this.setMessage(bosDurumMetni(this.book, !!this.icBaglam?.hasJson(this.book)));   // the first topic added: the text changes
  this.konumuBul();
  if (this.konuGittiyse()) return;
  this.adlarDegisti();
  if (this.tocOpen && this.book) this.renderToc(); else this.duzenleyici?.durumCiz();
};

// The open topic's place again (units / topics moved, e.g. back to Drive's order after "Vazgeç")
konumuBul = (): void => {
  const k = this.topic?.klasor;
  if (!this.book || !k || !usesUnits(this.book)) return;
  for (const [ui, u] of this.book.uniteler.entries()) {
    const ti = u.konular.findIndex(t => (t.klasor ?? '') === k);
    if (ti >= 0) { this.current = { unit: ui, topic: ti }; return; }
  }
};

// Task 6.K5b: the open topic went to the trash → the topic the context names instead (the next in its unit, else
// the one before, else another unit's; the contents panel stays as it is); none left → the reader closes (the book
// stays on the desk). true: the reader moved on / closed.
konuGittiyse = (): boolean => {
  const k = this.topic?.klasor;
  if (!this.open || !this.book || !k || !usesUnits(this.book)) return false;
  if (this.book.uniteler.some(u => u.konular.some(t => (t.klasor ?? '') === k))) return false;
  const yeni = this.icBaglam?.yonlendir(k);
  if (yeni === undefined) return false;   // not gone by the trash
  for (const [ui, u] of this.book.uniteler.entries()) {
    const ti = u.konular.findIndex(t => (t.klasor ?? '') === yeni);
    if (ti >= 0) {
      void this.openTopic(ui, ti);
      if (this.tocOpen) this.renderToc();
      return true;
    }
  }
  this.closeOkuyucu();
  return true;
};

// Task 6.K5b: files with pen strokes not in Drive yet (on the device, and in the open reader's memory)
bekleyenKalemIdleri = async (): Promise<string[]> => {
  return [...new Set([...await this.servis.pendingStore.listIds(), ...this.servis.penModel.dirtyFileIds()])];
};

// PDF pages are drawn one at a time (iPad memory), the one nearest the current page first.
queue = new Map<number, () => Promise<void>>();

// Task 3.7: all page canvases together stay under the device's limit (canvasButcesi.ts, servis.budget);
// at most one drawing per page at a time (a new one cancels the old one).
renders = new SingleFlight<number>();
drawing = false;

// Task 4.6: pen mode. The model (servis.penModel) lives while the reader is open (also across tabs / topics).
penOn = false;
pen!: PenInput;
toolbar!: PenToolbar;

// Task 4.8a / 4.8b: the device records (servis.pendingStore, servis.saver) and the Drive upload (servis.uploader)
// are in the service.

isOkuyucuOpen = () => this.open;

// Task 6.5-1: where the reader is, for the language change's reload (null: closed, or no topic open).
// Read only; the page is the one read last (recordReading), when it belongs to the material on screen.
okuyucuKonumu = (): { kitapId: string; unit: number; topic: number; materyal?: MaterialKind; dosya?: string; sayfa?: number; mod: Mode } | null => {
  if (!this.open || !this.book || this.konusuz) return null;
  const k = { kitapId: this.book.id, unit: this.current.unit, topic: this.current.topic, mod: this.mode };
  const kind = this.topic?.kind ?? undefined;
  if (!kind) return k;
  return this.sonOkunan?.kind === kind ? { ...k, materyal: kind, dosya: this.sonOkunan.dosya, sayfa: this.sonOkunan.sayfa } : { ...k, materyal: kind };
};

// Task 6.5-1: before the language change's reload: the pen's records to the device now (they go to Drive after the reload)
kalemKaydiCihazaYaz = (): Promise<void> => this.servis.saver.flush();

// Task 6.5-1: a pen upload going on, or strokes not on their way yet (the language button waits)
kalemYuklemeSuruyor = (): boolean => this.servis.uploader.busy || this.servis.penModel.dirtyFileIds().length > 0;

// Task 6.3c: search the open reader's material (6.3e: from the library search). Resolves with the number of matches.
okuyucuAra = (q: string, o: { ilkEslesmeyeGit?: boolean } = {}): Promise<number> => {
  return this.open ? this.arama.ara(q, o) : Promise.resolve(0);
};

// Task 5.8f: where the Drive library is (main.ts: writer() ? driveLoc : null); the box under the material bar
driveLocation: () => DriveLocation | null = () => null;
photoBox!: FotoDurumKutusu;

initOkuyucu = (yer: () => DriveLocation | null): void => {
  this.driveLocation = yer;
  this.dom.okuyucu.addEventListener('pointerdown', this.odakla, { signal: this.dinleyiciler.signal, capture: true, passive: true });
  this.photoBox = new FotoDurumKutusu(this.dom.bar);
  // D1-1 (K131) / D2-0: in B the pen, search and the Drive-writing buttons stay hidden, each by its kapali.* feature;
  // nothing of B's own sets them visible. The order of before: pen, search, photo, file, read, add page, trash, contents edit.
  const kapali = this.s.kapali;
  if (kapali) {
    const d = this.dom;
    const gizli = [kapali.kalem ? d.penBtn : null, kapali.arama ? d.araBtn : null, ...(kapali.driveYaz ? [d.foto, d.dosya, d.oku, d.sayfaEkle, d.cop, d.tocEdit] : [])];
    for (const b of gizli) gizliTut(b);
  }
  // task 4.8c, development only (not in the build): window.defterSurumler() lists the open PDF's revisions
  // (D1-1: A's only; B doesn't take the page's dev hooks over)
  if (import.meta.env.DEV && this.s.ad === 'a') {
    void import('../drive/surumler').then(m => m.installRevisionHelper(() => {
      if (!this.open || !this.pages.length) return null;
      const p = this.pages[this.focusPage()];
      return (p && pageKind(p) === 'pdf' ? p : this.pages.find(x => pageKind(x) === 'pdf'))?.dosyaId ?? null;
    }));
    // task 6.3b: window.defterMetinAra(q) searches the pages of the open reader
    void import('./metinAraDene').then(m => m.installMetinAra(() => this.open && this.metin && this.pages.length ? { pages: this.pages, metin: this.metin } : null));
    // task 6.4e-2: window.defterTemizSahte({...}) shows the clean view without Drive (screenshots)
    void import('./temizSahte').then(m => m.installTemizSahte(s => {
      this.temizSahte = s; this.temizBaglami.temiz = null; this.temizBaglami.temizYukleme = null;
      if (!s) { this.temizDugmesi(); this.temizYenile(); }
      this.temizDegerlendir();
    }));
    // task 6.S-4: window.defterBosSayfaSahte() gives the file on screen a writable copy in memory (screenshots)
    void import('./bosSayfaSahte').then(m => m.installBosSayfaSahte(o => this.bosSahteKur(m, o)));
    // task 6.EK-2: window.defterEkSahte({...}) shows the summary addition band in the sample library (screenshots)
    void import('./ekSahte').then(m => m.installEkSahte(o => {
      if (o !== undefined) {
        this.ekSahteAktif = o ? m.ekSahte(o) : null;
        this.ekDurum = null;
        if (o && o.ozetler && this.topic) {
          this.topic.materials = { ...this.topic.materials, ozet: o.ozetler.map(file => ({ file, cozum: null })) };
          this.renderBar();
        }
        if (this.open && this.topic) void this.ekBandi(this.topic);
      }
      return this.ekSahteAktif?.durum ?? null;
    }));
  }
  // task 6.4c-4: "El yazısını oku" opens the handwriting panel (lazy; the button only with okumaIzni)
  this.dom.oku.addEventListener('click', () => {
    this.okumaPaneli ??= import('../ocr/okuyucuPanel').then(m => m.installReaderOcr(() => {
      const p = this.pages[this.focusPage()], loc = this.driveLocation();
      if (!this.open || !this.content || !loc || !p?.dosyaId || !p.modifiedTime || pageKind(p) !== 'pdf' || isSampleId(p.dosyaId) || this.pen.isDrawing()) return null;
      return { file: p.dosyaId, version: p.modifiedTime, content: this.content, yer: loc, focus: this.focusPage(),
        pages: this.pages.map((page, index) => ({ page: { ...page }, index })).filter(x => x.page.dosyaId === p.dosyaId),
        go: (index: number) => this.goToMatch(index, null) };
    }, { okundu: this.temizOkundu, duzenlenebilir: () => this.okumaIzni.simdi(), duzeltildi: this.temizDuzeltildi }));
    this.okumaPaneli.then(p => p.ac(), e => { this.okumaPaneli = null; console.warn('El yazısı paneli yüklenemedi.', e); toast(dilT('okuyucu.okumaPaneliAcilamadi')); });
  }, { signal: this.dinleyiciler.signal });
  this.dom.close.addEventListener('click', this.closeOkuyucu, { signal: this.dinleyiciler.signal });
  installOkuyucuKaydirma(this.dom.okuyucu);   // task 6.K5b-4: the page itself never moves under the reader
  this.arama = new OkuyucuArama(this.dom, {
    pages: () => this.pages,
    metin: () => this.metin,
    focusPage: this.focusPage,
    git: this.goToMatch,
    katmanlariYenile: () => { for (const m of this.mounted.values()) m.ara?.(); },
    // task 6.4c-3/4: the read handwriting too (Drive library only; the module on the first search)
    elYazisi: (p: BookPage[], metinsiz: number[]) => {
      if (isSampleId(this.folder) || !this.driveLocation()) return Promise.resolve(null);
      return this.servis.ocrKaynakAl().then(k => k.ara(p, metinsiz), () => null);
    },
    okumaVar: () => this.okumaIzni.simdi(),
  });
  const scroller = this.dom.scroll;
  let raf = 0;
  scroller.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; this.update(); });
    this.zoom.settleLater();
  }, { signal: this.dinleyiciler.signal, passive: true });
  // capture + stop: Esc must close only the reader, not the book behind it
  // the page hides / closes: what changed is written at once (no 300 ms wait)
  // A2: bound once by the service (visibilitychange / pagehide: servis.saver.flush(), no upload on pagehide, task 4.8b;
  // online: the pen's upload, then the page jobs left, in this order as before)
  this.servis.dinleyicileriBagla({
    cevrimici: () => { if (this.open) this.uploadNow(); },
    sayfaIsleri: () => { void this.sayfaIsleriniSurdur(); },
  });
  void this.servis.pendingStore.listIds().then(ids => {
    for (const id of ids) this.servis.pendingIds.add(id);
    // the reader opened before the list came: its pages look again
    if (this.open && ids.length) for (const m of this.mounted.values()) m.layer?.();
  });

  this.yonetici.bagla();

  // surum 2: tabs, file chooser, solution (all stay on the same topic)
  this.dom.tabs.addEventListener('click', e => {
    const kind = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]')?.dataset.kind as MaterialKind | undefined;
    if (!this.topic || !kind || kind === this.topic.kind) return;
    this.topic.kind = kind; this.topic.fileIndex = 0; this.topic.solution = false;
    const mark = this.savedMark(this.topic);   // the material opens where the reader left it
    void this.showMaterial(mark && this.useMark(this.topic, mark));
  }, { signal: this.dinleyiciler.signal });
  const select = this.dom.file;
  select.addEventListener('change', () => {
    if (!this.topic) return;
    this.topic.fileIndex = Number(select.value); this.topic.solution = false;
    void this.showMaterial();
  }, { signal: this.dinleyiciler.signal });
  this.dom.sol.addEventListener('click', () => {
    if (!this.topic) return;
    this.topic.solution = !this.topic.solution;
    void this.showMaterial();
  }, { signal: this.dinleyiciler.signal });
  // Task 6.K6b: the open file to the trash (in a validated Drive context; hidden with the pen on)
  this.dom.cop.addEventListener('click', () => { void this.dosyayiCopeAt(); }, { signal: this.dinleyiciler.signal });
  // Task 5.8a: "Fotoğraf ekle" (draft, writes nothing). The picker opens inside the tap (iPad Safari),
  // the panel (a lazy import) after the photos are chosen.
  const fotoInput = this.dom.fotoInput;
  this.dom.foto.addEventListener('click', () => { if (this.topic) fotoInput.click(); }, { signal: this.dinleyiciler.signal });
  fotoInput.addEventListener('change', () => {
    const files = [...(fotoInput.files ?? [])];
    fotoInput.value = '';   // the same photo can be chosen again
    if (files.length) this.openPhotoPanel(files);
  }, { signal: this.dinleyiciler.signal });
  // Task 5.10e: "Dosya ekle" (5.10h: always shown, the ?dosyaEkle=1 lock removed). The picker opens inside the tap; the file is prepared
  // (dosyaHazirla) before the panel: a refused one only gets a toast.
  // Task 5.10g: several files can be chosen; images go to the panel as a list (one PDF).
  const dosyaBtn = this.dom.dosya, dosyaInput = this.dom.dosyaInput;
  dosyaInput.accept = DOSYA_ACCEPT;
  dosyaBtn.addEventListener('click', () => { if (this.topic) dosyaInput.click(); }, { signal: this.dinleyiciler.signal });
  dosyaInput.addEventListener('change', () => {
    const files = [...(dosyaInput.files ?? [])];
    dosyaInput.value = '';   // the same file can be chosen again
    if (files.length) void this.chooseFiles(files);
  }, { signal: this.dinleyiciler.signal });

  // Kitap / PDF; the choice is remembered
  this.dom.mode.addEventListener('click', e => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m as Mode | undefined;
    if (m) this.setMode(m);
  }, { signal: this.dinleyiciler.signal });
  this.renderMode();

  this.bookView = new BookView(this.dom.kitap, this.dom.spread, {
    count: () => this.pages.length,
    ratio: i => this.ratios[i],
    kind: i => pageKind(this.pages[i]),
    mount: (i, box, w, h) => this.mount(i, box, w, h),
    release: i => { this.mounted.get(i)?.release(); this.mounted.delete(i); this.queue.delete(i); },
    changed: () => { this.showPageNumber(); this.wakeVisible(); void this.drain(); },
  });
  this.kitapGozlem = new ResizeObserver(this.kitapDuzenIste);   // task 6.S-2

  // Zoom + book mode taps: a tap on the side turns the page, a swipe too (only at 100 %)
  const area = this.dom.kitap;
  // task 6.S-4b: the page being read in book mode = the side last touched (a tap, the pen); only read here
  area.addEventListener('pointerdown', e => {
    const s = (e.target as HTMLElement).closest<HTMLElement>('.o-sheet[data-i]');
    if (s) this.dokunulanSayfa = Number(s.dataset.i);
  }, { signal: this.dinleyiciler.signal, capture: true, passive: true });
  this.zoom = new ZoomController(this.dom.okuyucu, area, this.dom.zoom, scroller, this.dom.pages, {
    mode: () => this.mode,
    hasPages: () => this.open && this.pages.length > 0,
    pdfZoom: (_z, x, y) => this.applyPdfZoom(x, y),
    settled: this.sharpen,
    tap: x => {
      if (this.penOn) return false;   // pen mode: the page stays (slider, contents, arrow keys still turn it)
      const r = this.dom.spread.getBoundingClientRect();   // the open book (taps turn only at 100 %)
      const zone = tapZone(x, { left: r.left, width: r.width, pages: this.bookView?.single ? 1 : 2 });
      if (zone === 'middle') return false;
      this.bookView?.flip(zone === 'next' ? 1 : -1);
      return true;
    },
    swipe: dir => { if (!this.penOn || this.pen.penMode) this.bookView?.flip(dir); },
    penOwns: id => this.pen.owns(id),
    penIgnores: id => this.pen.ignores(id),
    penBlocksGestures: () => this.pen.blocksGestures(),
    fingerPan: () => this.penOn && this.pen.penMode && this.mode === 'pdf',
  });
  if (this.s.kapali?.yakinlasma) yakinlastirmayiKapat(this.zoom);   // D1-1 / D2-0: B stays at 100 % (no detail canvases)
  // D2-1 (KARAR 3.4): the side in the shared canvas budget: the focus for the order of freeing, the ?olcum=1 "Bellek"
  // tab, and its sharp parts coming back once another side frees room (only when zoomed). The new order works only
  // with B open and zoom on in B (budget.ikiTaraf); otherwise the order of before exactly.
  this.birak.push(this.servis.budget.tarafKaydet(this.s.ad, {
    yakinlasmaAcik: !this.s.kapali?.yakinlasma, acik: () => this.open, yakinlik: () => this.zoom.z, odak: () => this.yonetici?.odak ?? 'a',
    netlestir: () => { if (!this.zoom.zoomed) return; this.keskinlestir = true; this.zoom.settleLater(); },
  }));

  // Task 4.6: pen button, tool bar, live drawing
  this.toolbar = new PenToolbar(this.dom.tools, {
    elModu: () => this.pen.setElModu(!this.pen.elModu),
    close: () => this.setPen(false),
    undo: () => this.undoRedo(false),
    redo: () => this.undoRedo(true),
    save: () => this.uploadNow(),
    toolChanged: () => { this.pen.hideCursor(); this.showTool(); },
  }, this.yonetici.boyutDinle, this.s.kalemTercihAnahtari);
  this.dom.penBtn.addEventListener('click', () => this.setPen(!this.penOn), { signal: this.dinleyiciler.signal });
  // task 6.4e-2: Temiz yazı ↔ Orijinal, and its style
  this.temizDugme = new TemizDugme(this.dom, this.dom.bar, {
    degistir: () => this.temizTercihDegisti({ ...this.temizTercih, acik: !this.temizTercih.acik }),
    stil: (st: Stil) => this.temizTercihDegisti({ ...this.temizTercih, stil: st }),
  }, this.yonetici.boyutDinle);
  // task 6.S-4: a blank page before / after the page on screen
  this.sayfaEkleBalon = new SayfaEkleBalon(this.dom, {
    bilgi: this.sayfaBalonBilgisi,
    ekle: (y, d, t) => { void this.bosSayfaEkleBasla(y, d, t); },
    sil: h => { void this.sayfaSilBasla(h); },
    geriGetir: () => { if (this.sonSilinen) void this.silineniGeriGetir(this.sonSilinen.islemId); },
    yapistir: (h, d, hepsi) => { void this.yapistirBasla(h, d, hepsi); },
    geriAl: h => { void this.yapistirGeriAlBasla(h); },
  }, this.yonetici.boyutDinle);
  // (online → sayfaIsleriniSurdur: bound with the service's listeners above, A2)
  this.pen = new PenInput([scroller, area], {
    pageAtPoint: (x, y) => {
      for (const [i, m] of this.mounted) {
        if (!m.box || !m.vp || !m.pdf || !this.dosyaCizilebilir(m.pdf) || this.servis.penModel.state(fileKey(m.pdf)) !== 'hazir' || ekSaltOkunur(m.pdf.ad)) continue;
        const r = m.box.getBoundingClientRect();
        if (r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { box: m.box, page: { index: i, viewport: m.vp } };
      }
      return null;
    },
    pageAt: box => {
      for (const [i, m] of this.mounted) {
        if (m.box === box && m.vp && m.pdf && this.dosyaCizilebilir(m.pdf) && this.servis.penModel.state(fileKey(m.pdf)) === 'hazir' && !ekSaltOkunur(m.pdf.ad)) return { index: i, viewport: m.vp };
      }
      return null;
    },
    tool: () => this.toolbar.tool,
    style: () => strokeStyle(this.toolbar.prefs),
    add: (pg, s) => {
      const p = this.pages[pg.index];
      if (!p?.pdfSayfa || !this.dosyaCizilebilir(p)) return;
      if (!this.servis.penModel.add(fileKey(p), p.pdfSayfa - 1, inView(s, this.sayfaGorunumu(pg.index)))) { this.bayatCizimUyarisi(); return; }
      this.changed(p.dosyaId!);
      this.mounted.get(pg.index)?.layer?.();
      this.renderTools();
    },
    erase: (pg, from, to, r) => {
      const p = this.pages[pg.index];
      if (!p?.pdfSayfa || !this.dosyaCizilebilir(p)) return;
      if (this.servis.penModel.eraseAt(fileKey(p), p.pdfSayfa - 1, from, to, r, this.sayfaGorunumu(pg.index))) { this.servis.erasedFiles.add(p.dosyaId!); this.relayer(fileKey(p), p.pdfSayfa - 1); this.otekiyeBildir(p.dosyaId!); }
    },
    eraseEnd: () => {
      this.servis.penModel.eraseEnd();
      for (const id of this.servis.erasedFiles) this.changed(id);
      this.servis.erasedFiles.clear();
      this.renderTools();
    },
    eraseCancel: () => {
      this.servis.erasedFiles.clear();
      const geri = this.servis.penModel.eraseCancel();
      for (const c of geri) this.relayer(c.key, c.page);
      for (const key of new Set(geri.map(c => c.key))) this.otekiyeBildir(fileIdOf(key));
      this.renderTools();
    },
    penSeen: () => { this.parmakSinifi(); this.renderTools(); },
    elModuDegisti: () => { this.parmakSinifi(); this.renderTools(); },
    fingerPan: () => this.mode === 'pdf',
    scroller,
    // D2-2 P5 (KARAR 4): one movement at a time across the two books
    kilit: { al: this.kilitAl, birak: id => cizimKilidi.birak(this.s.ad, id) },
    kilitli: this.otekiCiziyor,
  });

  // Page slider: the bubble shows where you'd land, the reader follows while dragging
  const slider = this.dom.slider;
  let jump = 0;
  slider.addEventListener('input', () => {
    this.sliding = true;
    this.showBubble();
    if (!jump) jump = requestAnimationFrame(() => { jump = 0; this.goToPage(Number(slider.value) - 1); });
  }, { signal: this.dinleyiciler.signal });
  const endSlide = () => {
    if (!this.sliding) return;
    // a jump still waiting for its frame goes now (fast flick, keyboard), before the value is set back
    if (jump) { cancelAnimationFrame(jump); jump = 0; this.goToPage(Number(slider.value) - 1); }
    this.sliding = false;
    this.dom.bubble.hidden = true;
    this.showPageNumber();
  };
  slider.addEventListener('change', endSlide, { signal: this.dinleyiciler.signal });
  slider.addEventListener('pointerup', endSlide, { signal: this.dinleyiciler.signal });
  slider.addEventListener('blur', endSlide, { signal: this.dinleyiciler.signal });

  // Contents: units → topics
  this.dom.tocBtn.addEventListener('click', () => { if (this.tocOpen) this.closeToc(); else this.openToc(); }, { signal: this.dinleyiciler.signal });
  this.dom.tocClose.addEventListener('click', this.closeToc, { signal: this.dinleyiciler.signal });
  this.dom.scrim.addEventListener('click', this.closeToc, { signal: this.dinleyiciler.signal });
  this.duzenleyici = new IcindekilerDuzenleyici({
    liste: this.dom.tocList, durum: this.dom.tocDurum, baglam: () => this.icBaglam, yerDegisti: this.konumuKoru, yeniden: this.adlarDegisti
  });
  this.dom.tocEdit.addEventListener('click', () => {
    if (!this.book) return;
    if (this.duzenleyici.acik) { this.duzenleyici.kapat(); this.renderToc(); return; }
    const k = this.duzenleyici.dugme(this.book, true);
    if (!k.acik) { if (k.not) this.duzenleyici.not(k.not); return; }
    this.duzenleyici.ac(this.book);
    this.tocEditDugmesi();
  }, { signal: this.dinleyiciler.signal });
  this.dom.tocList.addEventListener('click', e => {
    if (this.duzenleyici.acik) return;   // the edit mode has its own taps
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-u]');
    if (!b || !this.book) return;
    // the status icon: next status, the panel stays open
    if ((e.target as HTMLElement).closest('[data-st]')) { cycleStatus(this.book, Number(b.dataset.u), Number(b.dataset.t)); this.renderToc(); return; }
    this.chooseTopic(Number(b.dataset.u), Number(b.dataset.t));
  }, { signal: this.dinleyiciler.signal });
};

setMode = (m: Mode): void => {
  if (m === this.mode) return;
  const cur = this.pages.length ? this.focusPage() : 0;
  this.zoom.reset();
  this.mode = m;
  try { localStorage.setItem(MODE_KEY, m); } catch { /* private window: not remembered */ }
  this.renderMode();
  if (!this.open || !this.pages.length) { this.showView(); return; }
  this.releaseAll();
  this.enterMode(cur);
};

renderMode = (): void => {
  this.dom.mode.querySelectorAll<HTMLElement>('[data-m]').forEach(b => {
    b.classList.toggle('on', b.dataset.m === this.mode);
    b.setAttribute('aria-pressed', String(b.dataset.m === this.mode));
  });
};

// Only the view of the current mode is shown.
showView = (): void => {
  this.dom.scroll.hidden = this.mode !== 'pdf';
  this.dom.kitap.hidden = this.mode !== 'kitap';
  // task 6.H1: book mode keeps the pen bar's room while the pen is off (styles.css), so the book never moves
  this.dom.okuyucu.classList.toggle('mod-kitap', this.mode === 'kitap');
};

// Build the current mode's view of `pages`, starting at page `start` (book mode: the spread's ofset, 6.S-4b).
enterMode = (start: number, ofset: 0 | 1 = 0): void => {
  this.showView();
  if (this.mode === 'pdf') {
    this.bookView?.clear();
    this.build();
    this.dom.scroll.scrollTop = this.layout.tops[start] - PAD_TOP;
    this.update();
  } else {
    this.dom.pages.replaceChildren();
    this.dom.pages.style.height = '0';
    this.boxes = [];
    this.bookView?.show(start, this.book?.kapak.renk ?? '#24476b', ofset);
  }
};

// The page the reader is on (PDF: the one crossing the top third; book: the left / only page; 6.S-4b: the
// spread may start at -1, an empty paper: then the right page).
focusPage = (): number => {
  if (this.mode === 'kitap') return this.bookView?.gorunen()[0] ?? 0;
  const s = this.dom.scroll;
  return currentPage(this.layout, s.scrollTop, s.clientHeight);
};

showPageNumber = (): void => {
  if (!this.open || !this.pages.length) return;
  const cur = this.focusPage(), n = this.pages.length;
  // surum 1: the chapter of the current page; surum 2: the topic's title stays
  if (!this.topic) this.dom.chap.textContent = this.book!.bolumler[this.pages[cur].bolumIndex]?.baslik ?? '';
  const v = this.mode === 'kitap' && this.bookView ? this.bookView.gorunen() : [cur];
  this.dom.pno.textContent = v.length > 1 ? `${v[0] + 1}–${v[1] + 1} / ${n}` : `${cur + 1} / ${n}`;
  this.dom.foot.hidden = n < 2;
  const slider = this.dom.slider;
  slider.max = String(n);
  if (!this.sliding) slider.value = String(cur + 1);
  this.recordReading(cur, v);
};

// cur: the page the reader is on; shown: the pages on screen (book mode: one or two).
recordReading = (cur: number, shown: number[]): void => {
  const b = this.book, p = this.pages[cur];
  if (!b || !p || !this.yonetici.kayitYazilsin(this.s.ad, b.id)) return;
  // PDF mode: a page counts as seen when it is the current one, the last one also when the list is at its end
  const s = this.dom.scroll;
  const atEnd = this.mode === 'pdf' && s.scrollTop + s.clientHeight >= s.scrollHeight - 2;
  const seen = (i: number) => shown.includes(i) || (atEnd && i === this.pages.length - 1);
  if (this.topic) {
    if (!okumaKaydiYazilsinMi(this.topic.kind)) return;   // task 6.K6a: no material, nothing written
    if (p.dosyaId && this.servis.sayfaIsiDosyalari.has(p.dosyaId)) return;   // task 6.S-4: its page numbers are changing
    if (p.ad && p.pdfSayfa) {
      markTopicPage(b, this.current.unit, this.current.topic, this.topic.kind, { dosya: p.ad, sayfa: p.pdfSayfa });
      if (this.topic.kind) this.sonOkunan = { kind: this.topic.kind, dosya: p.ad, sayfa: p.pdfSayfa };
    }
    if (this.topic.kind === readKind(this.topic.materials) && this.mainCount && seen(this.mainCount - 1)) autoTopicStatus(b, this.current.unit, this.current.topic, 'bitti');
  } else if (!usesUnits(b)) {
    const bolum = p.bolumIndex;
    markChapterPage(b, bolum, cur - this.pages.findIndex(q => q.bolumIndex === bolum) + 1);
    autoTopicStatus(b, 0, bolum, 'girildi');
    // the last page of a chapter on screen: that chapter is read
    this.pages.forEach((q, i) => { if (seen(i) && this.pages[i + 1]?.bolumIndex !== q.bolumIndex) autoTopicStatus(b, 0, q.bolumIndex, 'bitti'); });
  }
};

// ---- page slider ----

pageTitle = (i: number): string => {
  if (this.topic) return this.topic.title;
  return this.book?.bolumler[this.pages[i]?.bolumIndex]?.baslik ?? '';
};

showBubble = (): void => {
  const slider = this.dom.slider, b = this.dom.bubble;
  const i = Number(slider.value) - 1, n = this.pages.length;
  const title = this.pageTitle(i);
  b.textContent = title ? `s. ${i + 1} · ${title}` : `s. ${i + 1}`;
  b.hidden = false;
  // above the thumb (≈ 22 px wide), but not off the screen
  const w = slider.clientWidth, half = b.offsetWidth / 2;
  const x = 11 + (n > 1 ? i / (n - 1) : 0) * (w - 22);
  b.style.left = Math.max(half - 12, Math.min(w - half + 12, x)) + 'px';
};

// Jump to page i (slider, contents): back to 100 % first.
goToPage = (i: number): void => {
  if (!this.open || !this.pages.length || this.pen.isDrawing()) return;
  i = Math.max(0, Math.min(this.pages.length - 1, i));
  this.resetZoom();
  if (this.mode === 'pdf') {
    this.dom.scroll.scrollTop = this.layout.tops[i] - PAD_TOP;
    this.update();
  } else this.bookView?.goTo(i);
};

// Task 6.3c: show a search match (k: its box, fractions of the page). PDF mode: the match near the middle
// of the screen (zoomed: sideways too, the zoom stays). Book mode: its spread (back to 100 % first).
goToMatch = (i: number, k: Dikdortgen | null): void => {
  if (!this.open || !this.pages.length || this.pen.isDrawing() || i < 0 || i >= this.pages.length) return;
  if (this.mode === 'pdf') {
    const s = this.dom.scroll, h = this.layout.heights[i];
    s.scrollTop = k ? this.layout.tops[i] + (k.y + k.h / 2) * h - s.clientHeight / 2 : this.layout.tops[i] - PAD_TOP;
    if (k && this.zoom.zoomed) s.scrollLeft = this.pageLeft + (k.x + k.w / 2) * this.width - s.clientWidth / 2;
    this.update();
  } else if (!this.isVisible(i)) {
    this.resetZoom();
    this.bookView?.goTo(i);
  }
};

openToc = (): void => {
  if (!this.book) return;
  this.renderToc();
  this.dom.toc.hidden = this.dom.scrim.hidden = false;
  this.tocOpen = true;
  this.dom.tocBtn.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => {
    this.dom.okuyucu.classList.add('toc-open');
    this.dom.toc.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'center' });
  });
};

closeToc = (): void => {
  if (!this.tocOpen) return;
  this.tocOpen = false;
  if (this.duzenleyici.acik) { this.duzenleyici.kapat(); this.tocEditDugmesi(); }
  this.dom.okuyucu.classList.remove('toc-open');
  this.dom.tocBtn.setAttribute('aria-expanded', 'false');
  setTimeout(() => { if (!this.tocOpen) this.dom.toc.hidden = this.dom.scrim.hidden = true; }, 260);
};

// surum 2: the topic chosen last; surum 1: the chapter of the page on screen.
currentTopic = (): { unit: number; topic: number } => {
  if (!this.book || usesUnits(this.book) || !this.pages.length) return this.current;
  return { unit: 0, topic: this.pages[this.focusPage()].bolumIndex };
};

// Task 6.K5a: "Düzenle" / "Bitti" (grey with a note when the book can't be edited; hidden in the sample library)
tocEditDugmesi = (): void => {
  const btn = this.dom.tocEdit;
  const k = this.book ? this.duzenleyici.dugme(this.book, true) : null;
  btn.hidden = !k?.goster;
  btn.classList.toggle('gri', !!k && !k.acik);
  btn.setAttribute('aria-disabled', String(!!k && !k.acik));
  if (k?.not) btn.title = k.not; else btn.removeAttribute('title');
  btn.textContent = dilT(this.duzenleyici.acik ? 'okuyucu.bitti' : 'okuyucu.duzenle');
  btn.setAttribute('aria-pressed', String(this.duzenleyici.acik));
};

// Units / topics moved: the open topic keeps its place in the reader (its unit / topic index)
konumuKoru = (fn: () => void): void => {
  const b = this.book;
  const t = b?.uniteler[this.current.unit]?.konular[this.current.topic];
  fn();
  if (!b || !t) return;
  for (const [ui, u] of b.uniteler.entries()) {
    const ti = u.konular.indexOf(t);
    if (ti >= 0) { this.current = { unit: ui, topic: ti }; return; }
  }
};

// A name changed: the open topic's title in the top bar
adlarDegisti = (): void => {
  const t = this.book?.uniteler[this.current.unit]?.konular[this.current.topic];
  if (this.topic && t && this.topic.klasor === (t.klasor ?? '') && this.topic.title !== t.baslik) {
    this.topic.title = t.baslik;
    this.dom.chap.textContent = t.baslik;
  }
};

renderToc = (): void => {
  this.tocEditDugmesi();
  if (this.duzenleyici.acik) { this.duzenleyici.ciz(); return; }
  this.duzenleyici.durumCiz();
  const b = this.book!, cur = this.currentTopic(), v1 = !usesUnits(b);
  const html = bookUnits(b).map((u, ui) => `<section><h3>${esc(u.baslik)}</h3><ol>${u.konular.map((t, ti) => {
    const [cls, label] = ST[t.durum];
    const on = cur.unit === ui && cur.topic === ti;
    const empty = v1 && !t.kaynaklar?.length;
    return `<li><button type="button" data-u="${ui}" data-t="${ti}"${on ? ' aria-current="true"' : ''}${empty ? ' class="empty"' : ''}>`
      + `<span class="o-tst st ${cls}" data-st title="${dilT('okuyucu.durumIpucu', { durum: label })}" aria-label="${label}">${STATUS_ICON[t.durum]}</span><span>${esc(t.baslik)}</span></button></li>`;
  }).join('')}</ol></section>`).join('');
  this.dom.tocList.innerHTML = html || `<p class="o-msg">${dilT('masa.konuYok')}</p>`;
};

chooseTopic = (unit: number, ti: number): void => {
  const b = this.book!;
  if (usesUnits(b)) { this.closeToc(); void this.openTopic(unit, ti); return; }
  // surum 1: every chapter is in the same page list
  if (!bookUnits(b)[unit]?.konular[ti]?.kaynaklar?.length) { toast(dilT('okuyucu.kaynakYok')); return; }
  const i = this.pages.findIndex(p => p.bolumIndex === ti);
  if (i < 0) return;   // pages are still loading
  this.closeToc();
  this.goToPage(i);
};

// The book left the desk (or the library was reloaded): forget its pages.
forgetBook = (): void => {
  this.prepared = null;
  topicCache.clear();
  pageCache.clear();
  this.resolver = null;
};

// unit / topicIndex: as in bookUnits (surum 1: unit 0 "Genel", topic = chapter).
// resume: "Kaldığın yerden devam" (the ribbon's material, file and page).
openOkuyucu = async (b: Book, folderId: string, unit: number, topicIndex: number, closed: () => void, resume?: Resume): Promise<void> => {
  if (this.open) return;
  if (konuTasiAcik()) {
    const selected = usesUnits(b) ? b.uniteler[unit]?.konular[topicIndex] : bookUnits(b)[unit]?.konular[topicIndex];
    this.open = true; // reserve the reader while journal recovery awaits Drive
    try { await this.icBaglam?.toparla?.(b); }
    catch (e) { this.open = false; toast(e instanceof Error ? e.message : dilT('tasi.depo')); return; }
    this.open = false;
    for (const [ui, u] of bookUnits(b).entries()) {
      const ti = u.konular.findIndex(k => k === selected || (selected && k.klasor === selected.klasor));
      if (ti >= 0) { unit = ui; topicIndex = ti; break; }
    }
  }
  const t = bookUnits(b)[unit]?.konular[topicIndex];
  if (!t) return;
  const v2 = usesUnits(b);
  if (!v2 && !t.kaynaklar?.length) { toast(dilT('okuyucu.kaynakYok')); return; }
  this.open = true;
  const my = ++this.session;
  this.book = b; this.folder = folderId; this.onClosed = closed;
  void this.sayfaIsleriniSurdur();   // task 6.S-4: a job left half done (its PDF step worked)
  void yedekBuda();             // task 6.S-4d: deleted pages' backups older than 7 days / beyond the newest 5
  this.current = { unit, topic: topicIndex };
  this.content = new PageContent();
  this.metin = new MetinOnbellek(this.content);
  this.topic = null;
  this.zoom.reset();

  this.dom.book.textContent = b.baslik;
  this.dom.chap.textContent = t.baslik;
  this.dom.pno.textContent = '';
  this.clearPages();
  this.renderBar();
  this.setMessage(dilT(v2 ? 'okuyucu.konuAciliyor' : 'okuyucu.sayfalarHazirlaniyor'));
  const el = this.dom.okuyucu;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  gorunurAlaniDuzelt('okuyucu açıldı');   // task 6.K5b-4: a page moved before (not while the keyboard is open) · dil-kontrol: yoksay
  this.startFps();
  this.kitapGozle(true);

  if (v2) { await this.openTopic(unit, topicIndex, resume); return; }
  autoTopicStatus(b, 0, topicIndex, 'girildi');

  try {
    if (!this.prepared || this.prepared.book !== b || this.prepared.folderId !== folderId) {
      const p = await buildBookPages(b, folderId);
      if (my !== this.session) return;
      const r = await this.content.ratios(p);
      if (my !== this.session) return;
      this.prepared = { book: b, folderId, pages: p, ratios: r };
    }
  } catch (e) {
    if (my === this.session) this.loadFailed(e);
    return;
  }

  const first = this.prepared.pages.findIndex(p => p.bolumIndex === topicIndex);
  // resume: page `sayfa` of the chapter (if the chapter still has that many)
  const at = resume && first >= 0 && this.prepared.pages[first + resume.sayfa - 1]?.bolumIndex === topicIndex ? first + resume.sayfa - 1 : first;
  this.showPages(this.prepared.pages, this.prepared.ratios, Math.max(0, at), dilT('okuyucu.kitaptaSayfaYok'));
};

// Task 6.K5b-3: the desk's "İçindekileri düzenle": the reader without a topic, the contents panel in edit mode.
// A topic tapped in the panel (after "Bitti") opens as usual (chooseTopic → openTopic).
openOkuyucuDuzenle = (b: Book, folderId: string, closed: () => void): void => {
  if (this.open) return;
  this.open = true;
  ++this.session;
  this.book = b; this.folder = folderId; this.onClosed = closed;
  this.current = { unit: -1, topic: -1 };   // no topic marked in the panel
  this.content = new PageContent();
  this.metin = new MetinOnbellek(this.content);
  this.topic = null;
  this.zoom.reset();
  this.dom.book.textContent = b.baslik;
  this.dom.chap.textContent = dilT('okuyucu.icindekiler');
  this.clearPages();
  this.renderBar();
  this.konusuzMod(true);
  this.setMessage(bosDurumMetni(b, !!this.icBaglam?.hasJson(b)));
  const el = this.dom.okuyucu;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  gorunurAlaniDuzelt('okuyucu açıldı');   // dil-kontrol: yoksay
  this.startFps();
  this.kitapGozle(true);
  this.openToc();
  if (this.duzenleyici.dugme(b, true).acik) { this.duzenleyici.ac(b); this.tocEditDugmesi(); }
};

konusuzMod = (on: boolean): void => {
  this.konusuz = on;
  this.dom.okuyucu.classList.toggle('o-konusuz', on);
};

// Task 6.K6a: a topic without materials (pen, search and Kitap/PDF hidden in CSS); null: off
materyalsizMod = (d: BosKonuDurumu | null): void => {
  this.bosDurum = d;
  this.dom.okuyucu.classList.toggle('o-materyalsiz', !!d);
};

// Task 6.K5b-3: the desk's contents page shows "İçindekileri düzenle" by the same rule as the panel's "Düzenle"
icindekilerDugmesi = (b: Book): ReturnType<IcindekilerDuzenleyici['dugme']> => {
  return this.duzenleyici.dugme(b, true);
};

loadFailed = (e: unknown): void => {
  this.closeOkuyucu();
  if (e instanceof SessionExpired) return;
  console.error(e);
  toast(e instanceof TypeError || !(e instanceof Error)
    ? dilT('okuyucu.sayfalarYuklenemedi')
    : e.message);
};

// ---- surum 2: topic materials ----

discover = (folderId: string, klasor: string): Promise<TopicMaterials | null> => {
  const key = `${folderId}|${klasor}`;
  let p = topicCache.get(key);
  if (!p) {
    if (isSampleId(folderId)) p = discoverSampleTopic(folderId, klasor);   // sample library: no Drive
    else {
      if (this.resolver?.folderId !== folderId) this.resolver = { folderId, r: new SourceResolver(folderId) };
      p = discoverTopic(this.resolver.r, klasor);
    }
    p.catch(() => topicCache.delete(key));   // don't remember a failed request
    topicCache.set(key, p);
  }
  return p;
};

// Open a topic (first open, or from the contents) with its default material,
// or with the ribbon's material and page (resume).
openTopic = async (unit: number, topicIndex: number, resume?: Resume): Promise<void> => {
  const t = this.book ? bookUnits(this.book)[unit]?.konular[topicIndex] : undefined;
  if (!t || !this.book) return;
  const my = ++this.session;
  this.current = { unit, topic: topicIndex };
  this.sonOkunan = null;
  this.konusuzMod(false);
  this.materyalsizMod(null);
  this.topic = null;
  this.photoBox.seritGoster(null);
  this.photoBox.ekSeritGoster(null);   // task 6.EK-2
  this.servis.ekSonra.clear();
  this.zoom.reset();
  this.releaseAll();
  this.clearPages();
  this.renderBar();
  this.dom.chap.textContent = t.baslik;
  this.setMessage(dilT('okuyucu.konuAciliyor'));
  try {
    // task 6.6-3c: a path that isn't there → the context looks for the Konu-NN once (konuAra.ts)
    const b = this.book, bul = this.icBaglam?.konuBul, f = this.folder;
    const k = await konuKesfet(t.klasor ?? '', {
      kesfet: x => this.discover(f, x),
      bul: bul && !isSampleId(f) ? x => bul(b, x) : undefined,
      unut: x => { topicCache.delete(`${f}|${x}`); if (this.resolver?.folderId === f) this.resolver = null; }
    });
    if (my !== this.session) return;
    const m = k.m;
    if (k.klasor !== (t.klasor ?? '')) t.klasor = k.klasor;   // memory only path change (it couldn't go into its unit)
    for (const [ui, u] of bookUnits(b).entries()) {
      const ti = u.konular.indexOf(t);
      if (ti >= 0) { this.current = { unit: unit = ui, topic: topicIndex = ti }; break; }   // 6.6-3c: where it is now
    }
    const kind = m ? resume?.materyal && m[resume.materyal].length ? resume.materyal : defaultKind(m) : null;
    this.topic = { title: t.baslik, klasor: t.klasor ?? '', materials: m ?? emptyMaterials(), kind, fileIndex: 0, solution: false };
    if (!kind) {
      // task 6.K6a: no materials (or no folder): the bar with Fotoğraf / Dosya ekle; nothing of the reading state written
      const klasorYokMetni = m ? undefined : dilT('okuyucu.konuKlasoruYok', { klasor: t.klasor ?? '' });
      this.materyalsizMod(bosKonuDurumu({ klasorVar: !!m && !!t.klasor?.trim(), klasorYokMetni }));
      this.renderBar();
      this.setMessage(this.bosDurum!.metin);
      if (m) void this.photoStrip(this.topic);
      return;
    }
    autoTopicStatus(this.book, unit, topicIndex, 'girildi');   // task 6.K6a: only once there is a material
    void this.photoStrip(this.topic);
  } catch (e) {
    if (my === this.session) this.loadFailed(e);
    return;
  }
  const mark = resume?.dosya && resume.materyal === this.topic.kind ? { dosya: resume.dosya, sayfa: resume.sayfa } : this.savedMark(this.topic);
  await this.showMaterial(mark && this.useMark(this.topic, mark));
};

// The ribbon of the open topic's current material.
savedMark = (t: OpenTopic): PageMark | null => {
  return konuKurdelesi(this.book?.uniteler[this.current.unit]?.konular[this.current.topic]?.kurdeleler, t.kind);
};

// Übungen / Ödevler: the mark chooses the file (and the solution, if it was in it). null: its file is gone.
useMark = (t: OpenTopic, mark: PageMark): PageMark | null => {
  const r = kurdeleSecimi(t.materials, t.kind, mark);
  if (r.fileIndex !== undefined) { t.fileIndex = r.fileIndex; t.solution = !!r.solution; }
  return r.mark;
};

// The chosen material of the open topic (+ its solution below it, when "Çözümü göster" is on).
// start: open at this page (a ribbon); otherwise at the start (or at the solution).
// kitapTaraf (6.S-4b): book mode, two pages: `start` is the page read, kept on that side of the spread
showMaterial = async (start?: PageMark | null, kitapTaraf?: Taraf): Promise<void> => {
  if (!this.topic || !this.content || this.topic.kind === null) return;
  const t = this.topic, kind = this.topic.kind, my = ++this.session;
  this.ekBakilanOturum = -1;
  this.materyalsizMod(null);
  this.photoBox.ekSeritGoster(null);   // task 6.EK-2: checked again once the list's first page is drawn
  this.uploadNow();   // task 4.8b: another material / topic
  this.mainCount = 0;
  this.zoom.reset();
  this.releaseAll();
  this.clearPages();
  this.renderBar();
  this.setMessage(dilT('okuyucu.sayfalarHazirlaniyor'));

  const material = t.kind !== null && secimliTur(t.kind, t.materials) ? t.materials[t.kind][t.fileIndex] : null;
  const files = material ? [material.file] : t.materials[kind].map(m => m.file);
  const cozum = t.solution ? material?.cozum ?? null : null;
  const key = (list: { id: string; modifiedTime: string }[]) => list.map(f => `${f.id}@${f.modifiedTime}`).join(',');
  const at = (list: BookPage[], def: number) => {
    const i = start ? list.findIndex(p => p.ad === start.dosya && p.pdfSayfa === start.sayfa) : -1;
    return i >= 0 ? i : def;
  };
  const taraf = (list: BookPage[]) => kitapTaraf && start && list.some(p => p.ad === start.dosya && p.pdfSayfa === start.sayfa) ? kitapTaraf : undefined;
  try {
    const main = await this.cached(key(files), () => buildTopicPages(t.materials, kind, t.fileIndex), my);
    if (my !== this.session) return;
    this.mainCount = main.pages.length;
    if (!cozum) { this.showPages(main.pages, main.ratios, at(main.pages, 0), dilT('okuyucu.materyaldeSayfaYok'), taraf(main.pages)); return; }
    const sol = await this.cached(key([cozum]), () => buildSolutionPages(cozum), my);
    if (my !== this.session) return;
    const all = [...main.pages, ...sol.pages];
    this.showPages(all, [...main.ratios, ...sol.ratios], at(all, main.pages.length), dilT('okuyucu.materyaldeSayfaYok'), taraf(all));
  } catch (e) {
    if (my === this.session) this.loadFailed(e);
  }
};

// Pages + sizes, remembered only when they were made for the current view (a closed reader gives A4 sizes).
cached = async (key: string, build: () => Promise<BookPage[]>, my: number): Promise<Prepared> => {
  const hit = pageCache.get(key);
  if (hit) return hit;
  const pages = await build();
  if (my !== this.session || !this.content) return { pages: [], ratios: [] };
  const ratios = await this.content.ratios(pages);
  const result = { pages, ratios };
  if (my === this.session) pageCache.set(key, result);
  return result;
};

// Tabs (only the materials that exist), file chooser and solution button.
// Task 5.10g: on a narrow bar the tabs scroll in their strip; the open one is kept in sight
showSelectedTab = (): void => {
  const tabs = this.dom.tabs, sel = tabs.querySelector<HTMLElement>('[aria-selected="true"]');
  if (!sel || tabs.scrollWidth <= tabs.clientWidth) return;
  const t = tabs.getBoundingClientRect(), r = sel.getBoundingClientRect();
  if (r.left < t.left) tabs.scrollLeft += r.left - t.left;
  else if (r.right > t.right) tabs.scrollLeft += r.right - t.right;
};

// Task 6.4c-4: "El yazısını oku" with acik: true only (asked once per token; never in the sample library)
okuDugmesi = (): void => {
  const t = this.topic, drive = !isSampleId(this.folder) && !!this.driveLocation();
  const goster = () => {
    this.dom.oku.hidden = !okumaGorunur({ ornek: !drive, acik: this.okumaIzni.simdi(), pdfVar: !!this.topic && this.topic.kind !== null, kalemAcik: this.penOn });
    if (this.dom.oku.hidden) void this.okumaPaneli?.then(p => p.kapat(), () => {});
  };
  goster();
  if (t && drive && !this.okumaIzni.simdi()) void this.okumaIzni.acik().then(a => { if (a && this.open && this.topic === t) goster(); });
};

// ---- task 6.4e-2: clean handwriting (temizYaziOkuyucu.ts) ----

temizDrive = () => !!this.temizSahte || (!isSampleId(this.folder) && !!this.driveLocation());

// (the loader, temizAl, is in the service since A2: servis.temizAl; its callbacks are this reader's, see `servis`)

// The list on screen (a topic, a material, pages added) or a page read: its read pages are looked up behind the
// drawing (the pages are drawn as always; the answer redraws only the pages that change, temizGeldi)
temizDegerlendir = (): void => {
  if (!this.open || !this.topic || !this.pages.length || !this.temizDrive()) { this.temizDugmesi(); return; }
  this.temizT0 = performance.now();
  const list = this.pages;
  void this.servis.temizAl(this.s.ad).then(t => t?.degerlendir(list));
};

temizGeldi = (b: TemizBildirim): void => {
  if (!this.open) return;
  this.temizEslesmeMs = b.eslesme ?? b.sure;
  if (!b.eslesen || !this.temizBaglami.temiz?.etkin) this.temizT0 = 0;
  this.temizDugmesi();
  this.temizYenile();
  this.renderTools();   // task 6.4e-4: undo / redo follow the views the pages show
};

temizYenile = (stil = false): void => {
  if (!this.open) return;
  for (const m of this.mounted.values()) m.yenile?.(stil);
};

temizDugmesi = (): void => {
  if (!this.temizDugme) return;
  const t = this.temizBaglami.temiz;
  this.temizDugme.goster({
    gorunur: this.open && !!this.topic && !!t && t.gorunur(this.temizDrive()),
    basili: !!t?.etkin, sayac: t?.sayac() ?? { okunmus: 0, fotograf: 0 }, stil: this.temizTercih.stil,
  });
};

temizTercihDegisti = (t: typeof this.temizTercih): void => {
  const stil = t.stil !== this.temizTercih.stil;
  this.temizTercih = t;
  tercihYaz(() => localStorage, t);   // not saved (private window): it still holds for this page
  this.temizT0 = 0;
  if (this.temizBaglami.temiz) this.temizBaglami.temiz.tercih = { ...t };
  this.temizDugmesi();
  this.temizYenile(stil);
  this.renderTools();   // task 6.4e-4
};

// Task 6.4e-4: the view a page of the list shows now (a read page in clean handwriting: temiz). Its pen layer
// shows that view's strokes, a new stroke on it gets that view, the eraser and undo take only those.
sayfaGorunumu = (i: number): StrokeView => {
  return this.temizBaglami.temiz?.sayfa(this.pages, i) ? 'temiz' : 'orijinal';
};

// … of a file's page (a file not open now: the original)
yerGorunumu = (c: Place): StrokeView => {
  const i = this.pages.findIndex(p => p.pdfSayfa === c.page + 1 && pageKind(p) === 'pdf' && fileKey(p) === c.key);
  return i >= 0 ? this.sayfaGorunumu(i) : 'orijinal';
};

// "El yazısını oku" saved a page, "Temiz yazıya çevir" ended: the file's record is read again and the open list
// looked at again (300 ms together), so the page turns clean without reopening
temizOkundu = (fileId: string): void => {
  void this.servis.ocrKaynak?.then(k => k.unut(fileId), () => {});
  clearTimeout(this.temizOkunduZaman);
  this.temizOkunduZaman = window.setTimeout(() => { if (this.open && this.pages.some(p => p.dosyaId === fileId)) this.temizDegerlendir(); }, 300);
};

// Task 6.4e-3: a hand correction written: the record into memory and the device copy (not unut: that would
// delete the copy and wait for Drive), then the clean view looks again at once
temizDuzeltildi = async (fileId: string, kayit: OcrKayit): Promise<void> => {
  const k = await this.servis.ocrKaynakAl();
  await k.guncelle(fileId, kayit);
  clearTimeout(this.temizOkunduZaman);
  if (this.open && this.pages.some(p => p.dosyaId === fileId)) this.temizDegerlendir();
};

// Task 6.4e-2b: the record on Drive differed from the one shown at once (the device copy): the list looked at again
temizKayitYenilendi = (fileId: string): void => {
  clearTimeout(this.temizOkunduZaman);
  this.temizOkunduZaman = window.setTimeout(() => { if (this.open && this.pages.some(p => p.dosyaId === fileId)) this.temizDegerlendir(); }, 300);
};

// The first clean page on screen after the list came: the time (?olcum=1 box, console in dev / ?olcum=1)
// 6.4e-2b: with the parts: the record (memory / device / Drive) and the atlas of the session (device / Drive)
temizOlc = (): void => {
  if (!this.temizT0 || !this.temizBaglami.temiz) return;
  const ms = Math.round(performance.now() - this.temizT0), s = this.temizBaglami.temiz.sayac();
  this.temizT0 = 0;
  const k = this.servis.ocrKaynakHazir?.kayitIzi(), a = this.temizBaglami.temizAtlasIzi();
  const ad = { bellek: 'bellek', cihaz: 'cihaz', drive: 'Drive' } as Record<string, string>;
  const iz = `açılış → temiz ${ms} ms · eşleşme ${this.temizEslesmeMs} ms`   // dil-kontrol: yoksay
    + (k ? ` · kayıt ${k.ms} (${ad[k.kaynak]})` : '') + (a ? ` · atlas ${a.ms} (${ad[a.nereden]})` : '')   // dil-kontrol: yoksay
    + ` · ${s.okunmus}/${s.fotograf}`;
  temizIzYaz(iz);
  if (import.meta.env.DEV || olcumAcik()) console.info(`[temiz yazı] ${iz}`);
};

// Sign-out (main.ts): the records, fingerprints and the atlas are asked again for the next account
okuyucuOturumKapandi = (): void => {
  const k = this.servis.ocrKaynak;
  this.servis.ocrKaynak = null;
  this.servis.ocrKaynakHazir = null;
  void k?.then(x => x.temizle(), () => {});
  this.temizBaglami.temiz?.oturumDegisti();
  if (this.temizBaglami.temizYukleme) void import('./temizYaziBagla').then(m => m.atlasBellekTemizle());
  void import('./temizDepo').then(m => m.depoTemizle());   // task 6.4e-2b: the device copies of records and atlas
  this.servis.bosBilgi.clear();
  void isleriTemizle();   // task 6.S-4: another account must not run them
  void yedekleriTemizle();   // task 6.S-4d: nor see its deleted pages
  this.sonSilinen = null;
};

renderBar = (): void => {
  const bar = this.dom.bar;
  bar.hidden = !this.topic;
  if (!this.topic) return;
  const t = this.topic;
  // task 6.K6a: a topic without materials: the add buttons by bosKonu.ts (grey without a folder)
  for (const [alan, d] of [['foto', this.bosDurum?.foto], ['dosya', this.bosDurum?.dosya]] as const) {
    const btn = this.dom[alan];
    btn.disabled = t.kind === null && !!d && !d.aktif;
    btn.title = (btn.disabled && d?.not) || dilT(alan === 'foto' ? 'okuyucu.fotoEkle' : 'okuyucu.dosyaEkle');
  }
  this.dom.tabs.replaceChildren(...availableKinds(t.materials).map(k => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'o-tab';
    b.dataset.kind = k;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(k === t.kind));
    b.title = MATERIAL_LABEL[k];
    b.setAttribute('aria-label', MATERIAL_LABEL[k]);
    const full = document.createElement('span');
    full.className = 'o-tab-tam';
    full.setAttribute('aria-hidden', 'true');
    full.textContent = MATERIAL_LABEL[k];
    const short = document.createElement('span');
    short.className = 'o-tab-kisa';
    short.setAttribute('aria-hidden', 'true');
    short.textContent = dilT(`okuyucu.sekmeKisa.${k}`);
    b.append(full, short);
    return b;
  }));
  this.showSelectedTab();
  this.okuDugmesi();
  this.temizDugmesi();   // task 6.4e-2
  this.sayfaEkleDugmesi();   // task 6.S-4
  this.dom.cop.hidden = !copDugmesiGorunur({
    kilitAcik: !!this.servis.dosyaCop?.acik(), drive: !isSampleId(this.folder) && !!this.driveLocation(),
    surum2: !!this.book && usesUnits(this.book) && this.book.hasJson && this.book.surum >= 2, materyal: t.kind !== null, kalem: this.penOn
  });
  const list = t.kind !== null && secimliTur(t.kind, t.materials) ? t.materials[t.kind] : null;
  this.dom.files.hidden = !list;
  if (!list) return;
  const select = this.dom.file;
  select.replaceChildren(...list.map((m, i) => new Option(m.file.name.replace(/\.pdf$/i, ''), String(i))));
  select.value = String(t.fileIndex);
  const sol = this.dom.sol;
  sol.hidden = !list[t.fileIndex]?.cozum;
  // task 5.10g: narrow bar: only "Çözüm" (CSS shows .o-kisa instead of .o-uzun); the full text for screen readers.
  // 6.5-3: two whole texts (no slicing: "Show solution" doesn't start with "Solution")
  const solText = dilT(t.solution ? 'okuyucu.cozumGizle' : 'okuyucu.cozumGoster');
  const uzun = document.createElement('span'), kisa = document.createElement('span');
  uzun.className = 'o-uzun';
  uzun.textContent = solText;
  kisa.className = 'o-kisa';
  kisa.textContent = dilT('materyal.cozum');
  sol.replaceChildren(kisa, uzun);
  sol.setAttribute('aria-label', solText);
  sol.title = solText;
  sol.setAttribute('aria-pressed', String(t.solution));
};

// Task 5.8a: the photo panel, with what the reader already knows about the topic (no Drive request).
openPhotoPanel = (files: File[]): void => {
  const t = this.topic;
  if (!t || !this.open) return;
  const onScreen = t.kind === 'ozet' ? this.pages[this.focusPage()]?.dosyaId ?? null : null;
  const ctx = {
    konuAdi: t.title,
    ozetDosyalari: t.materials.ozet.map(m => m.file),
    acikDosyaId: onScreen,
    sayfaSayisi: this.knownPageCount,
    ornek: isSampleId(this.folder),
    temizYazi: !isSampleId(this.folder) && this.okumaIzni.simdi(),   // task 6.4c-2 (6.4c-4: only with api/oku acik)
    // task 5.8f: saved on the device first (a failure rejects: the panel stays open), then to Drive
    ekle: async (jpegler: BekleyenJpeg[], hedef: DriveFile | null) => {
      const basildi = olcumAcik() ? performance.now() : undefined;   // task 6.2e-1: "Ekle" pressed
      const b = this.book;
      if (!this.driveLocation() || !b) throw new SayfaYazmaYok();
      const konuKlasorId = await this.topicFolderId(t);
      await this.servis.fotoBaslat(this.s.ad, { kitapAdi: b.id, konuKlasorId, konuBaslik: t.title, hedefFileId: hedef?.id, hedefAd: hedef?.name ?? OZET_ADI, jpegler }, basildi);
    }
  };
  import('../ui/fotoPanel').then(m => m.acFotoPanel(ctx, files)).catch(e => { console.warn(e); toast(teshisli(dilT('okuyucu.fotoPaneliAcilamadi'), e)); });
};

// Task 5.10g: what the chosen files are (first bytes) → images: the panel's list; one other file:
// dosyaHazirla's way (5.10e, unchanged); a mix / several PDFs: a toast
chooseFiles = async (files: File[]): Promise<void> => {
  const t = this.topic;
  if (!t || !this.open) return;
  let karar: SecimKarari;
  let ilk: DosyaTuruSonucu;
  try {
    const [{ secimKarari }, turler] = await Promise.all([
      import('../defter/gorselListesi'),
      Promise.all(files.map(async f => ({ ad: f.name, tur: dosyaTuru(f.name, f.type, new Uint8Array(await f.slice(0, ILK_BAYT_SAYISI).arrayBuffer())) }))),
    ]);
    karar = secimKarari(turler);
    ilk = turler[0].tur;
  } catch (e) {
    console.warn('Dosya okunamadı.', e);
    toast(teshisli(dilT('okuyucu.dosyaOkunamadi'), e));
    return;
  }
  if (this.topic !== t || !this.open) return;
  if (karar.tur === 'ret') toast(karar.metin);
  else if (karar.tur === 'gorseller') this.openFilePanel(t, { tur: 'gorseller', dosyalar: files });
  else void this.prepareFile(files[0], ilk);
};

// Task 5.10e: the chosen file → PDF bytes (dosyaHazirla, lazy) → the panel; refused: a toast.
// Task 6.1c: Word / PowerPoint in the Drive library → the panel at once, it converts (no lock since 6.1e).
prepareFile = async (file: File, tur: DosyaTuruSonucu): Promise<void> => {
  const t = this.topic;
  if (!t || !this.open) return;
  if (tur.tur === 'ofis') {
    let yol: TekDosyaYolu;
    try {
      const { tekDosyaYolu } = await import('../defter/dosyaPanelDurumu');
      yol = tekDosyaYolu(tur, { drive: !!this.driveLocation() && !isSampleId(this.folder), bayt: file.size });
    } catch (e) {
      console.warn(e);
      toast(teshisli(dilT('okuyucu.dosyaHazirlanamadi'), e));
      return;
    }
    if (this.topic !== t || !this.open) return;
    if (yol.yol === 'ret') { toast(yol.metin); return; }
    if (yol.yol === 'ofis') { this.openFilePanel(t, { tur: 'ofis', dosya: file, alt: yol.alt }); return; }
  }
  this.photoBox.durum(dilT('okuyucu.dosyaHazirlaniyor'));
  let hazir: HazirDosya;
  try {
    const t0 = olcumAcik() ? performance.now() : null;   // task 6.2e-1
    const m = await import('../defter/dosyaHazirla');
    try {
      hazir = await m.dosyaHazirla(file);
      if (t0 !== null) hazirlikEkle({ ad: `dosya hazırla ${file.name}`, ms: performance.now() - t0, grup: 'hazirlik', ek: { giris: mb(file.size), cikis: mb(hazir.bytes.byteLength), tur: hazir.kaynak } });   // dil-kontrol: yoksay
    } catch (e) {
      if (e instanceof m.DosyaHazirlanamadi) { toast(e.message); return; }
      throw e;
    }
  } catch (e) {
    console.warn('Dosya hazırlanamadı.', e);
    toast(teshisli(dilT('okuyucu.dosyaHazirlanamadi'), e));
    return;
  } finally {
    this.photoBox.durum(null);
  }
  if (this.topic !== t || !this.open) return;
  this.openFilePanel(t, { tur: 'pdf', hazir });
};

// The file panel, with what the reader knows about the topic. The new PDF's bytes go into the cache, the
// topics are listed again (konuDegisti: only topicCache.clear()); the open reader follows in afterFileAdded (5.10f).
openFilePanel = (t: OpenTopic, kaynak: DosyaPanelKaynak): void => {
  if (document.getElementById('dosyaPanel')) return;   // one panel at a time (acDosyaPanel checks it too)
  const kapanis = new AbortController();
  this.filePanelClose = kapanis;
  const ctx = {
    konuAdi: t.title,
    materials: t.materials,
    acikSekme: t.kind,
    odakDosyaId: this.pages.length ? this.pages[this.focusPage()]?.dosyaId ?? null : null,   // task 6.S-3: which summary file
    ornek: isSampleId(this.folder),
    klasorAcabilir: !isSampleId(this.folder) && !!this.driveLocation() && !!this.servis.klasorAcma(),
    klasorler: async () => {
      if (isSampleId(this.folder) || !this.driveLocation()) return null;
      try {
        const [{ altKlasorBul }, kok] = await Promise.all([import('../defter/konuyaDosyaEkle'), this.topicFolderId(t).then(listChildren)]);
        return { Uebungen: !!altKlasorBul(kok, 'Uebungen'), Oedevler: !!altKlasorBul(kok, 'Oedevler') };
      } catch (e) {
        console.warn('Konu klasörü listelenemedi.', e);
        return null;
      }
    },
    ekle: async (hedef: DosyaHedefi, ad: string, islemId: string, bytes: Uint8Array, yukleme?: YuklemeDinleyici) => {
      // task 6.2e-1: ?olcum=1 → measured until the toast (afterFileAdded)
      const om = olcumAcik() ? olcumBaslat(islemId, 'Dosya ekle') : undefined;
      if (om) { om.bilgi.ad = ad; om.bilgi.boyut = mb(bytes.byteLength); om.adimlar.push(...hazirlikAl()); this.fileMeasureId = islemId; }
      try {
        const [{ konuyaDosyaEkle }, konu] = await Promise.all([import('../defter/konuyaDosyaEkle'), this.topicFolderId(t)]);
        return await konuyaDosyaEkle({ konu, hedef, ad, bytes, islemId }, this.dosyaEklemeOrtami(t, om), { ...(om && { olcum: om }), ...(yukleme && { yukleme }) });
      } catch (e) {
        if (om) { om.bilgi.hata = e instanceof Error ? e.message.slice(0, 80) : 'hata'; olcumBitir(islemId); }
        throw e;
      }
    },
    bitti: (r: DosyaEklendi, hedef: DosyaHedefi) => { agacGecersiz(); void this.afterFileAdded(t, hedef, r); },
    // task 6.1c: the temporary Google file goes into the topic folder; a new islemId for every try
    cevir: async (dosya: File, signal: AbortSignal) => {
      const [{ ofisuPdfeCevir }, klasorId] = await Promise.all([import('../drive/ofisCevir'), this.topicFolderId(t)]);
      const r = await ofisuPdfeCevir({ dosya, ad: dosya.name, klasorId, islemId: crypto.randomUUID(), signal }, this.driveLocation());
      return r.bytes;
    },
    kapanis: kapanis.signal,
  };
  import('../ui/dosyaPanel').then(m => m.acDosyaPanel(ctx, kaynak)).catch(e => { console.warn(e); toast(teshisli(dilT('okuyucu.dosyaPaneliAcilamadi'), e)); });
};

// The adding's Drive side for a topic: the "Dosya ekle" panel and the summary addition band (6.EK-2) use the same.
// om: ?olcum=1 only
dosyaEklemeOrtami = (t: OpenTopic, om?: Olcum): DosyaEklemeOrtami => {
  return {
    yer: this.driveLocation(), olusturDrive: drivePdfOlusturApi, yeniDosya: this.sayfaEklemeOrtami().yeniDosya, konuDegisti: this.sayfaEklemeOrtami().konuDegisti,
    altKlasorAc: (konuId, klasor, islemId) => this.altKlasoruAc(t, konuId, klasor, islemId),
    // task 6.S-3: pages at the end of a summary: the photos' way (the pen's queue, caches, the open reader's version)
    ozeteEkle: (fileId, pdf, islemId, y) => ozeteSayfaEkle(fileId, { pdf },
      { yer: this.driveLocation(), dosyaDrive: drivePdfOlusturApi, ...this.sayfaEklemeOrtami() }, { islemId, yukleme: y, ...(om && { olcum: om }) }),
  };
};

// Task 6.K6a: the topic's missing Uebungen / Oedevler (drive/altKlasorAc.ts, lazy); the lock asked again at "Ekle"
altKlasoruAc = async (t: OpenTopic, konuId: string, klasor: AltKlasor, islemId: string): Promise<string> => {
  const m = await import('../drive/altKlasorAc');
  const kilit = isSampleId(this.folder) || !this.driveLocation() ? null : this.servis.klasorAcma();
  return m.altKlasorAc(await m.driveAltKlasorApi(), { konuId, konuYolu: t.klasor, kitapKlasorId: this.folder, kokId: kilit?.kokId ?? '', klasor, islemId }, { kilitAcik: !!kilit });
};

// Task 6.1c: closing the reader cancels a conversion in the file panel (and closes it)
filePanelClose: AbortController | null = null;
// Task 6.2e-1: the measured "Dosya ekle" (?olcum=1), ended at its toast
fileMeasureId: string | null = null;

// Task 5.8f: adding the photos (fotoEkleme.ts) with the pen's queue and caches (sayfaEklemeOrtami).
// The result is a toast; an error a card under the material bar (or a toast when the reader is closed).
// A2: the adder is servis.photoAdder; this is its context (asked once, when the service is made)
fotoEkleyiciBaglami = (): FotoEkleyiciBaglam => {
  return {
    depo: bekleyenFotoDepo,
    ortam: () => ({ yer: this.driveLocation(), dosyaDrive: drivePdfOlusturApi, olusturDrive: drivePdfOlusturApi, ...this.sayfaEklemeOrtami() }),
    ui: {
      durum: m => this.photoBox?.durum(m),
      basari: (k, m, r) => { agacGecersiz(); this.photoBox?.kartKaldir(k.islemId); void this.afterAdding(k, m, r); },
      hata: (k, m) => {
        if (this.open && this.photoBox) this.photoBox.kartGoster(k.islemId, m, () => this.servis.fotoSirayaKoy(this.s.ad, k));
        else toast(m);
      },
    },
    // task 6.4c-2: "Temiz yazıya çevir" photos are read once they are on Drive (lazy, never undoes the adding;
    // 6.4c-4: only while api/oku says acik)
    bitti: (k, r) => {
      if (!k.jpegler.some(j => j.temizYazi)) return;
      // task 6.4e-2: read → the open reader shows them in clean handwriting at once
      return this.okumaIzni.acik().then(a => a ? import('../ocr/fotoOkumaBagla').then(m => m.fotoOku(k, r, this.driveLocation()))
        .then(x => { this.temizOkundu(r.fileId); return x; }) : undefined);
    },
  };
};

// Task 6.2e-2: photos still going to Drive (main.ts: the beforeunload warning)
fotoYuklemeSuruyor = (): boolean => this.servis.photoAdder.calisanlar().size > 0;

// The open topic's folder id. A completed background fix can have cleared the resolver since opening.
topicFolderId = async (t: OpenTopic): Promise<string> => {
  let id: string | null;
  try {
    if (this.resolver?.folderId !== this.folder) this.resolver = { folderId: this.folder, r: new SourceResolver(this.folder) };
    id = await this.resolver.r.resolveFolder(t.klasor);
  } catch (e) {
    throw e instanceof TypeError ? new Error(dilT('okuyucu.konuKlasorunaUlasilamadi')) : e;
  }
  if (!id) throw new Error(dilT('okuyucu.konuKlasoruDriveYok', { klasor: t.klasor }));
  return id;
};

// A topic opened: its photos waiting on the device → the strip. Only where adding is possible.
photoStrip = async (t: OpenTopic): Promise<void> => {
  if (!this.open || isSampleId(this.folder) || !this.driveLocation() || !t.klasor.trim()) return;
  let ks;
  try {
    ks = await bekleyenFotoDepo.konuIcin(await this.topicFolderId(t));
  } catch (e) {
    console.warn('Bekleyen fotoğraflara bakılamadı.', e);
    return;
  }
  if (this.topic !== t || !this.open) return;
  const d = seritDurumu(ks, this.servis.photoAdder.calisanlar(), this.photoBox.kartliIdler());
  this.photoBox.seritGoster(d.goster ? {
    metin: d.metin,
    simdi: () => { this.photoBox.seritGoster(null); for (const k of d.kayitlar) this.servis.fotoSirayaKoy(this.s.ad, k); },
    sonra: () => this.photoBox.seritGoster(null),
  } : null);
};

// ---- task 6.EK-2: the summary addition band (decisions: defter/ozetEkBandi.ts) ----
// Another tool's ozet-ek*.pdf: its pages go at the end of the summary with a fixed islemId ("Dosya ekle" → Özet's
// way, 6.S-3). "Added?" = the summary's /DefterEkId marks, so every device knows; the addition is never written to.

// (servis.ekEklendi: islemIds added this session; servis.ekSonra: "Sonra" while this topic is open, A2)
ekDurum: { t: OpenTopic; islemId: string; yuzde: number | null; hata: string | null; calisiyor: boolean; ayri: boolean } | null = null;
ekSahteAktif: EkSahte | null = null;   // dev only (ekSahte.ts)
ekBakilanOturum = -1;                 // the list (session) the band was checked for

// Every PDF page on screen is an addition (K3: the Özet tab shows it when there is no summary)
ekGosteriliyor = (): boolean => {
  const pdfler = this.pages.filter(p => pageKind(p) === 'pdf');
  return pdfler.length > 0 && pdfler.every(p => ekSaltOkunur(p.ad));
};

// K1: after the list's first page is drawn (never slows the opening), once per list
ilkSayfaCizildi = (): void => {
  if (this.ekBakilanOturum === this.session || !this.topic) return;
  this.ekBakilanOturum = this.session;
  void this.ekBandi(this.topic);
};

// Which addition the band offers now (the first by name not hidden). pdf-lib only when pdfLibYuklensinMi; the
// summary's bytes come from the cache (the list on screen has them).
ekBandi = async (t: OpenTopic): Promise<void> => {
  const s = this.ekSahteAktif;
  const my = this.session;
  const acikDosya = ekBantDosyasi(t.materials, t.fileIndex, ekAyriAcik());
  const gecerli = () => this.open && this.topic === t && this.session === my && t.kind === 'ozet'
    && !!acikDosya && t.materials.ozet[t.fileIndex]?.file.id === acikDosya.id
    && this.pages.some(p => p.dosyaId === acikDosya.id);
  const ozet = s?.ozetVarMi === false ? [] : gercekOzet(t.materials).map(m => m.file);
  const ekler = s ? s.ekler : ekleriAl(t.materials);
  const drive = !!s || (!isSampleId(this.folder) && !!this.driveLocation());
  if (!gecerli() || !(ekler.length > 0 && drive && (ozet.length > 0 || ekAyriAcik()))) {
    if (this.topic === t) this.photoBox.ekSeritGoster(null);
    return;
  }
  try {
    const { ozetHedefi } = await import('../defter/dosyaPanelDurumu');
    const hedef = ozetHedefi(t.materials, ekAyriAcik() ? acikDosya?.id ?? null : this.pages[this.focusPage()]?.dosyaId ?? null, null) ?? (ekAyriAcik() ? ekler[0] : null);
    if (!hedef) { this.photoBox.ekSeritGoster(null); return; }
    let isaretler: Set<string> | 'yazilamaz', neden: string | null = null;
    try {
      isaretler = !ozet.length ? new Set() : s ? s.isaretler() : await this.ozetIsaretleri(ozet, hedef);
    } catch (e) {
      if (!(e instanceof PdfYazilamaz)) throw e;
      isaretler = 'yazilamaz';
      neden = e.message;
    }
    if (s && isaretler === 'yazilamaz') neden = s.yazilamazNeden;
    const dosyalar = ekAyriAcik() ? s ? s.dosyalar : await this.ekKayitDosyalari(t) : [];
    if (!gecerli()) return;
    const k = siradakiEk(bantKarari({
      ayri: ekAyriAcik(), dosyalar, ekler, ozetVarMi: ozet.length > 0, yazmaVar: drive, ornek: !s && isSampleId(this.folder), isaretler,
      sonraDenilenler: new Set([...this.servis.ekSonra, ...this.servis.ekEklendi]),
    }));
    if (k) this.ekSeridiCiz(t, k, hedef, neden);
    else this.photoBox.ekSeritGoster(null);
  } catch (e) {
    if (e instanceof SessionExpired) return;
    console.warn('Özet ekleri: özetin işaretlerine bakılamadı.', e);
    if (gecerli()) this.photoBox.ekSeritGoster(null);
  }
};

// Read fresh root and additional summaries: properties survive across devices.
ekKayitDosyalari = async (t: OpenTopic): Promise<DriveFile[]> => {
  const root = await listChildren(await this.topicFolderId(t));
  const { altKlasorBul } = await import('../defter/konuyaDosyaEkle');
  const summaries = altKlasorBul(root, 'Ozetler');
  return [...root, ...(summaries ? await listChildren(summaries.id) : [])];
};

// The marks of all the topic's summary files (brifing + sorular: an addition put into either counts). The target
// can't be written → PdfYazilamaz; another file that can't be read only adds no marks.
ozetIsaretleri = async (dosyalar: readonly DriveFile[], hedef: DriveFile): Promise<Set<string>> => {
  const out = new Set<string>();
  for (const f of dosyalar) {
    try {
      for (const x of await ekIsaretleri(new Uint8Array(await getPdf(f.id, f.modifiedTime)))) out.add(x);
    } catch (e) {
      if (f.id === hedef.id || e instanceof SessionExpired) throw e;
      console.warn(`Özet ekleri: ${f.name} okunamadı.`, e);
    }
  }
  return out;
};

ekSeridiCiz = (t: OpenTopic, k: EkKarari, hedef: DriveFile, neden: string | null): void => {
  const d = this.ekDurum?.t === t && this.ekDurum.islemId === k.islemId ? this.ekDurum : null;
  this.photoBox.ekSeritGoster({
    metin: dilT(k.durum === 'guncellendi' ? 'ek.guncellendi' : 'ek.yeni', { ad: k.file.name })
      + (ekAyriAcik() && gercekOzet(t.materials).length > 1 ? dilT('ek.acikOzet', { hedef: hedef.name }) : ''),
    neden: k.durum === 'yazilamaz' ? neden : null,
    hata: d?.hata ?? null,
    ekleniyor: d?.calisiyor ? (d.yuzde != null ? dilT('dosya.ekleniyorYuzde', { yuzde: d.yuzde }) : dilT('dosya.ekleniyor')) : null,
    ekleMetni: d?.hata ? dilT('genel.tekrarDene') : ekAyriAcik() && k.durum !== 'ozetYok' ? dilT('ek.ayniEkle') : dilT('ek.ekle'),
    ayri: ekAyriAcik() && k.durum !== 'ozetYok' && !d?.hata ? () => { void this.ekEkle(t, k, hedef, neden, true); } : null,
    ekle: k.durum === 'yazilamaz' && !(d?.hata && d.ayri) ? null : () => { void this.ekEkle(t, k, hedef, neden, d?.hata ? d.ayri : false); },
    sonra: () => {
      this.servis.ekSonra.add(k.islemId);
      if (this.ekDurum?.islemId === k.islemId) this.ekDurum = null;
      void this.ekBandi(t);
    },
  });
};

// "Ekle": the addition's pages at the end of the summary ("Dosya ekle" → Özet's way, the same ortam). Done → the band
// goes on to the next addition and the reader follows (afterFileAdded); an error stays on the band with "Tekrar dene"
// (the same islemId: no page twice).
ekEkle = async (t: OpenTopic, k: EkKarari, hedef: DriveFile, neden: string | null, ayri = false): Promise<void> => {
  if (this.ekDurum?.calisiyor) return;
  const d: NonNullable<typeof this.ekDurum> = { t, islemId: k.islemId, yuzde: null, hata: null, calisiyor: true, ayri };
  this.ekDurum = d;
  const ciz = () => { if (this.ekDurum === d && this.open && this.topic === t && t.kind === 'ozet') this.ekSeridiCiz(t, k, hedef, neden); };
  ciz();
  const yukleme: YuklemeDinleyici = { ilerleme: (g, tum) => { d.yuzde = tum > 0 ? Math.min(100, Math.round(g / tum * 100)) : null; ciz(); } };
  const s = this.ekSahteAktif;
  try {
    let r: DosyaEklendi | null = null;
    const target: DosyaHedefi = k.durum === 'ozetYok' ? 'ozet' : ayri ? 'yeniOzet' : { ozetSonu: hedef };
    if (s) {
      s.durum.hedefId = typeof target === 'object' && 'ozetSonu' in target ? target.ozetSonu.id : undefined;
      await s.ekle(k.islemId, yukleme);
      if (s.yeniOzet) r = { kind: 'yeni', fileId: s.yeniOzet.id, ad: s.yeniOzet.name, bytes: new Uint8Array() };
    }
    else {
      const [{ konuyaDosyaEkle }, konu, bytes] = await Promise.all([import('../defter/konuyaDosyaEkle'), this.topicFolderId(t), getPdf(k.file.id, k.file.modifiedTime)]);
      const files = ayri ? await this.ekKayitDosyalari(t) : [];
      const ad = ayri ? files.find(f => f.appProperties?.defterIslem === k.islemId)?.name
        ?? ekOzetAdi(k.file.name, files.filter(f => f.klasorId !== konu && /\.pdf$/i.test(f.name)).map(f => f.name)) : k.file.name;
      r = await konuyaDosyaEkle({ konu, hedef: target, ad, bytes: new Uint8Array(bytes), islemId: k.islemId }, this.dosyaEklemeOrtami(t), { yukleme });
    }
    this.servis.ekEklendi.add(k.islemId);
    if (this.ekDurum === d) this.ekDurum = null;
    if (ekAyriAcik() && this.open && this.topic === t) this.photoBox.ekSeritGoster(null);
    if (r) { agacGecersiz(); await this.afterFileAdded(t, target, r, target === 'yeniOzet' || target === 'ozet'); }
    else toast((await import('../defter/dosyaPanelDurumu')).eklendiMetni(k.file.name));   // the fake: no pages, no refresh
    if (this.open && this.topic === t) void this.ekBandi(t);
  } catch (e) {
    if (e instanceof SessionExpired) { if (this.ekDurum === d) this.ekDurum = null; return; }
    console.warn('Özet eki eklenemedi.', e);
    d.calisiyor = false;
    d.yuzde = null;
    try { d.hata = (await import('../defter/dosyaPanelDurumu')).hataMetni(e); } catch { d.hata = e instanceof Error ? e.message : String(e); }
    if (this.ekDurum === d && this.open && this.topic === t) void this.ekBandi(t);
  }
};

// ---- task 5.8g: the open reader after an adding (decisions: eklemeYenileme.ts) ----

// The newest version of each file this session wrote or created (its bytes are in the PDF cache): servis.latestVersion (A2)

// The adding worked: toast (+ "Göster"); the open topic's page list or tabs follow at once.
// Reader closed / another topic open: only the toast.
afterAdding = async (k: BekleyenFoto, metin: string, r: KonuyaEklendi): Promise<void> => {
  const t = this.topic;
  let same = false;
  if (t && this.open) {
    try { same = await this.topicFolderId(t) === k.konuKlasorId; } catch { same = false; }
  }
  this.pagesShown(t, same, r, metin, k.islemId);
};

// Pages went at the end of a file (photos 5.8g, "Dosya ekle" → Özet 6.S-3): the list on screen grows, the reader
// stays where it is; the toast's "Göster" goes to the first new page. t: the topic open when the adding started.
pagesShown = (t: OpenTopic | null, same: boolean, r: EklemeSonucu, metin: string, olcumId: string): void => {
  const live = !!t && this.open && this.topic === t;
  const karar = yenilemeKarari(r, {
    acik: live, ayniKonu: same,
    odakDosyaId: live && this.pages.length ? this.pages[this.focusPage()]?.dosyaId ?? null : null,
    konuOzetIdleri: t ? t.materials.ozet.map(m => m.file.id) : [],
  });
  let ready: Promise<void> = Promise.resolve();
  if (karar.yenile === 'liste') ready = this.refreshList(t!, r.fileId, r.yeniSayfa);
  else if (karar.yenile === 'konu') ready = this.refreshTopic(t!);
  ready = ready.catch(e => {
    if (e instanceof SessionExpired) return;
    console.warn('Okuyucu yeni sayfalarla yenilenemedi; konuyu kapatıp açınca görünür.', e);
  });
  this.measureToast(olcumId, ready);
  const g = karar.goster;
  if (!g) { toast(metin); return; }
  const go = () => { void ready.then(() => this.showAdded(t!, g)); };
  if (GOSTER_OTOMATIK) { toast(metin); go(); } else toast(metin, { etiket: dilT('okuyucu.goster'), calistir: go });
};

// The file on screen got pages at the end: the list grows, the reader stays where it is.
// Runs in the pen's queue (after the file's pending strokes, never next to an upload of the same file).
// The pen may stay on: the list changes between two strokes, the model moves to the new version
// (unsaved strokes stay; the old pages keep their numbers, so the strokes stay on their pages).
refreshList = (t: OpenTopic, fileId: string, total: number): Promise<void> => {
  const still = () => this.open && this.topic === t && !!this.content;
  return this.servis.uploader.sirada(fileId, async () => {
    const newMt = this.servis.latestVersion.get(fileId);
    const shown = this.pages.find(p => p.dosyaId === fileId && pageKind(p) === 'pdf');
    if (!still() || !newMt || !shown?.modifiedTime) return;
    const oldMt = shown.modifiedTime, c = this.content!;
    const oldKey = `${fileId}@${oldMt}`, newKey = `${fileId}@${newMt}`;
    if (oldMt !== newMt) {
      // the pen model, when loaded: the strokes in the new version (from the cache, no download)
      if (this.servis.penModel.state(oldKey) === 'yukleniyor') await this.servis.penModel.ensure(oldKey, () => Promise.reject(new Error('—')));
      const inFile = this.servis.penModel.state(oldKey) === 'hazir' ? await readDefterStrokes(new Uint8Array(await getPdf(fileId, newMt))) : null;
      if (!still() || this.pages.find(p => p.dosyaId === fileId)?.modifiedTime !== oldMt) return;
      // one step, no await: the model, the pages and the caches move together (the pdf.js document: pagesAdded)
      if (inFile) this.servis.penModel.rebase(oldKey, newKey, inFile, this.servis.penModel.diff(oldKey));
      this.moveVersion(fileId, oldMt, newMt);
      for (const list of Object.values(t.materials)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === fileId) f.modifiedTime = newMt;
      if (inFile) {
        for (const m of this.mounted.values()) if (m.pdf && fileKey(m.pdf) === newKey) m.layer?.();
        this.servis.saver.changed(fileId);   // the device's record follows the new version
        void this.servis.saver.flush();
      }
    }
    // the new pages and their sizes
    const make = (pdfSayfa: number, o: BookPage): BookPage => ({ ...o, pdfSayfa });
    const plan = sayfaListesiniGenislet(this.pages, fileId, total, make);
    if (!plan) { this.showPageNumber(); return; }
    const extra = await c.ratios(plan.pages.slice(plan.ekYeri, plan.ekYeri + plan.eklenen));
    // a stroke / eraser drag going on: wait for it (the pages' places may change)
    while (still() && this.pen.isDrawing()) await new Promise(r => setTimeout(r, 100));
    if (!still()) return;
    const g = sayfaListesiniGenislet(this.pages, fileId, total, make);
    if (!g || g.ekYeri !== plan.ekYeri || g.eklenen !== extra.length) return;   // the list changed meanwhile
    this.applyGrowth(g.pages, g.ekYeri, extra, g.sonaMi);
    if (!t.solution && t.kind === 'ozet') pageCache.set(t.materials.ozet.slice(t.fileIndex, t.fileIndex + 1).map(m => `${m.file.id}@${m.file.modifiedTime}`).join(','), { pages: [...this.pages], ratios: [...this.ratios] });
  });
};

// The new list on screen. At the end: the boxes / canvases there stay, only new ones come.
// In the middle (brifing + sorular): built again at the same page and the same spot of it.
applyGrowth = (next: BookPage[], at: number, extra: number[], atEnd: boolean): void => {
  const g = { ekYeri: at, eklenen: extra.length };
  const oldCount = this.pages.length, cur = this.focusPage();
  const lastShown = this.isVisible(oldCount - 1);
  const s = this.dom.scroll;
  const into = this.mode === 'pdf' && this.layout.heights[cur] ? (s.scrollTop - this.layout.tops[cur]) / this.layout.heights[cur] : 0;
  this.pages = next;
  this.ratios.splice(at, 0, ...extra);
  if (this.mainCount && at <= this.mainCount) this.mainCount += extra.length;
  if (this.mode === 'pdf') {
    if (atEnd) {
      const added = this.pages.slice(at).map(this.pageBox);
      this.boxes.push(...added);
      this.dom.pages.append(...added);
      this.setPdfGeometry();
    } else {
      this.releaseAll();
      this.build();
      const i = yeniIndeks(cur, g);
      s.scrollTop = this.layout.tops[i] + into * this.layout.heights[i];
    }
    this.update();
  } else if (atEnd && !lastShown) {
    this.showPageNumber();
  } else {
    // the spread on screen changes (its empty side gets a page, or pages moved)
    this.releaseAll();
    this.bookView?.show(yeniIndeks(cur, g), this.book?.kapak.renk ?? '#24476b', this.bookView.ofset);   // 6.S-4b: the spreads don't move
  }
  this.arama.listeDegisti(old => yeniIndeks(old, g));   // task 6.3c: the current match stays where its page went
  this.temizDegerlendir();   // task 6.4e-2: the new pages (a new version of the file)
};

// A new file in the topic (a new summary, task 5.10f: any material): its folders are listed again, the tabs
// and file lists show it at once. The tab and file on screen stay (by id); the pages on screen stay as they are.
refreshTopic = async (t: OpenTopic): Promise<void> => {
  topicCache.delete(`${this.folder}|${t.klasor}`);
  const m = import.meta.env.DEV && this.ekSahteAktif?.yeniOzet && this.ekSahteAktif.durum.eklenen.length
    ? { ...t.materials, ozet: [{ file: this.ekSahteAktif.yeniOzet, cozum: null }] }
    : await this.discover(this.folder, t.klasor);
  if (!m || !this.open || this.topic !== t) return;
  const list = (x: TopicMaterials) => t.kind !== null && (secimliTur(t.kind, x) || t.kind === 'ozet') ? x[t.kind] : null;
  const next = konuBirlestir(t.materials, m);
  const old = list(t.materials), now = list(next);
  if (old && now) t.fileIndex = acikIndeks(old, now, t.fileIndex);
  t.materials = next;
  // task 6.K6a: the topic had no materials: the first one opens at once (the bar as usual again)
  const ilk = t.kind === null ? defaultKind(next) : null;
  if (ilk && this.book) {
    t.kind = ilk; t.fileIndex = 0; t.solution = false;
    autoTopicStatus(this.book, this.current.unit, this.current.topic, 'girildi');
    await this.showMaterial();
    return;
  }
  this.renderBar();
};

// "Göster": the first new page. In the list now → there; else the Özet tab opens at that page.
showAdded = (t: OpenTopic, g: GosterHedefi): void => {
  if (!this.open || this.topic !== t) return;
  const i = gosterIndeksi(this.pages, g);
  if (i >= 0) { this.goToPage(i); return; }
  if (!t.materials.ozet.some(m => m.file.id === g.fileId)) { toast(dilT('okuyucu.yeniSayfalarYok')); return; }
  // the file's newest version (its bytes are in the cache)
  const mt = this.servis.latestVersion.get(g.fileId);
  if (mt) for (const m of t.materials.ozet) if (m.file.id === g.fileId) m.file.modifiedTime = mt;
  t.kind = 'ozet'; t.fileIndex = t.materials.ozet.findIndex(m => m.file.id === g.fileId); t.solution = false;
  void this.showMaterial({ dosya: g.ad, sayfa: g.sayfa });
};

// ---- task 6.K6b: the open file to the trash (ui/copAkisi.ts; decisions: kitap/dosyaCop.ts) ----

dosyayiCopeAt = async (): Promise<void> => {
  const t = this.topic, b = this.book, d = this.servis.dosyaCop;
  if (!t || !b || !this.open || this.penOn || !d?.acik()) return;
  const odak = this.focusPage();
  const h = dosyaCopHedefi(t, this.pages[odak]?.dosyaId ?? null, odak, this.mainCount);
  if (!h) return;
  let konuKlasorId: string;
  try {
    konuKlasorId = await this.topicFolderId(t);
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e));
    return;
  }
  if (this.topic !== t || !this.open) return;
  d.iste({
    kitap: b, konu: t.klasor, konuKlasorId, hedef: h,
    kalemYukleniyor: id => this.servis.uploader.bekliyorMu(id),
    kilitle: this.dosyaYazmaKilidi,
    bitti: async giden => {
      for (const id of giden) this.servis.coptekiDosyalar.add(id);
      for (const id of giden) {
        await this.servis.dosyaDegistiYay({ id, surum: this.servis.latestVersion.get(id) ?? '', tur: 'cop', adet: 0, taraf: this.s.ad });
      }
      await this.dosyaGitti(t, giden);
    },
    geriGeldi: gelen => { for (const id of gelen) this.servis.coptekiDosyalar.delete(id); void this.dosyaGeldi(t, b, gelen); }
  });
};

// The file went: the same kind's next file (else another kind); nothing left → the empty topic (6.K6a).
// The list follows without a request (Drive may still list a file just trashed); the next open lists again.
dosyaGitti = async (t: OpenTopic, giden: readonly string[]): Promise<void> => {
  agacGecersiz();   // the search tree knew the file
  topicCache.delete(`${this.folder}|${t.klasor}`);
  if (!this.open || this.topic !== t) return;
  const eski = t.kind;
  t.materials = materyallerdenCikar(t.materials, giden);
  const s = copSonrasiSecim(t.kind, t.fileIndex, t.materials);
  if (!s) {
    ++this.session;   // a page still loading is not shown
    t.kind = null; t.fileIndex = 0; t.solution = false;
    this.mainCount = 0;
    if (this.arama.acik) this.arama.kapat();
    this.zoom.reset();
    this.releaseAll();
    this.clearPages();
    this.dom.pno.textContent = '';
    this.materyalsizMod(bosKonuDurumu({ klasorVar: true }));
    this.renderBar();
    this.setMessage(this.bosDurum!.metin);
    void this.photoStrip(t);
    return;
  }
  t.kind = s.kind; t.fileIndex = s.fileIndex; t.solution = false;
  const mark = s.kind !== eski ? this.savedMark(t) : null;   // another kind opens at its ribbon
  await this.showMaterial(mark && this.useMark(t, mark));
};

// "Geri al" done: the topic is listed again and the file that came back opens; its pen record goes now
dosyaGeldi = async (t: OpenTopic, b: Book, gelen: readonly string[]): Promise<void> => {
  agacGecersiz();
  topicCache.delete(`${this.folder}|${t.klasor}`);
  void this.servis.uploader.request(gelen);
  if (!this.open || this.topic !== t || this.book !== b) return;
  let m: TopicMaterials | null;
  try {
    m = await this.discover(this.folder, t.klasor);
  } catch (e) {
    if (!(e instanceof SessionExpired)) console.warn('Konu yeniden listelenemedi; konuyu kapatıp açınca görünür.', e);
    return;
  }
  if (!m || !this.open || this.topic !== t) return;
  t.materials = m;
  const s = geriGelenSecim(m, gelen);
  if (!s) { this.renderBar(); return; }
  const bosKonu = t.kind === null;
  t.kind = s.kind; t.fileIndex = s.fileIndex; t.solution = s.solution;
  if (bosKonu) autoTopicStatus(b, this.current.unit, this.current.topic, 'girildi');
  await this.showMaterial();
};
setSayfaIsi = (b: SayfaIsiBaglami | null): void => { this.servis.sayfaIsiBaglami = b; if (this.open) this.renderBar(); };

// (servis.sayfaIsiDosyalari: files with a job going, A2)
sayfaIsiYuzde: string | null = null;
sayfaEkleBalon!: SayfaEkleBalon;
dokunulanSayfa: number | null = null;   // task 6.S-4b: book mode, the page last touched (list index)
kitapSonrasi: (OkunanSonrasi & { islemId: string }) | null = null;   // 6.S-4b: where the page read goes after the job
sonSilinen: { islemId: string; fileId: string } | null = null;   // 6.S-4d: this session's last deleted page (its backup is done)
// (servis.bosBilgi: file key → can it be written, its blank pages (pdf-lib), A2)

sayfaEkleDugmesi = (): void => {
  const t = this.topic;
  this.sayfaEkleBalon?.goster(!!t && sayfaEkleGorunur({
    drive: (!isSampleId(this.folder) && !!this.driveLocation() && !!this.servis.sayfaIsiBaglami) || !!this.bosSahte,
    surum2: !!this.book && usesUnits(this.book) && this.book.hasJson && this.book.surum >= 2, materyal: t.kind !== null
  }), this.sayfaIsiYuzde);
};

gorunenSayfalar = (): GorunenSayfa[] => {
  if (!this.pages.length) return [];
  const list = this.mode === 'kitap' ? visiblePages(this.bookView?.idx ?? 0, this.bookView?.single ?? true, this.pages.length) : [this.focusPage()];
  return list.map(i => {
    const p = this.pages[i];
    return { liste: i, dosyaId: p.dosyaId ?? null, ...(pageKind(p) === 'pdf' && p.pdfSayfa ? { pdfSayfa: p.pdfSayfa } : {}), ...(p.ad ? { ad: p.ad } : {}) };
  });
};

bosBilgiAl = (p: BookPage): Promise<BosSayfaBilgisi> => {
  // task 6.EK-2: an addition: no blank page, no paste, no page deleted (grey with the reason, as a file the pen can't write)
  if (ekSaltOkunur(p.ad)) return Promise.resolve({ yazilabilir: false, mesaj: dilT('ek.saltOkunur') });
  const key = fileKey(p);
  let b = this.servis.bosBilgi.get(key);
  if (!b) {
    const yeni = getPdf(p.dosyaId!, p.modifiedTime!).then(x => bosSayfaBilgisi(new Uint8Array(x)));
    this.servis.bosBilgi.set(key, yeni);
    yeni.catch(() => { if (this.servis.bosBilgi.get(key) === yeni) this.servis.bosBilgi.delete(key); });
    b = yeni;
  }
  return b;
};

// The popover opens: the files on screen are checked once per version (the pen's check + the blank pages)
sayfaBalonBilgisi = async (): Promise<BalonBilgisi> => {
  const g = this.gorunenSayfalar();
  const bilgiler = new Map<string, BosSayfaBilgisi>();
  for (const x of g) {
    const p = this.pages[x.liste];
    if (x.pdfSayfa && p.dosyaId && p.modifiedTime && !bilgiler.has(p.dosyaId)) bilgiler.set(p.dosyaId, await this.bosBilgiAl(p));
  }
  const yazamaz = [...bilgiler.values()].find(b => !b.yazilabilir);
  const engel = eklemeEngeli({
    isSuruyor: this.servis.sayfaIsiDosyalari.size > 0, kalemYazamaz: yazamaz && !yazamaz.yazilabilir ? yazamaz.mesaj : null,
    okumaSuruyor: ocrPaneliAcik(), hedefYok: !eklemeHedefi(g, 'once') && !eklemeHedefi(g, 'sonra')
  });
  const ikiSayfa = this.mode === 'kitap' && g.length > 1;   // 6.S-4b: the page read can be chosen
  // 6.S-4d: "Bu sayfayı sil" per side (the page read), grey with its reason
  const sil: BalonBilgisi['sil'] = {};
  for (const taraf of ikiSayfa ? ['sol', 'sag'] as const : ['sol'] as const) {
    const h = silmeHedefi(g, taraf), b = h && bilgiler.get(h.dosyaId);
    if (!h || !b) continue;
    sil[taraf] = { hedef: h, engel: silmeEngeli({
      isSuruyor: this.servis.sayfaIsiDosyalari.size > 0, kalemYazamaz: b.yazilabilir ? null : b.mesaj, okumaSuruyor: ocrPaneliAcik(),
      sonSayfa: b.yazilabilir && b.sayfa < 2, hedefYok: false
    }) };
  }
  const geriGetir = this.sonSilinen && geriGetirGorunur(this.sonSilinen.fileId, this.pages.map(p => p.dosyaId ?? null))
    ? { engel: this.servis.sayfaIsiDosyalari.size ? isSuruyorMetni() : ocrPaneliAcik() ? okumaSuruyorMetni() : null } : null;
  // 6.S-4c: a file the pen can't write still shows "Deftere yapıştır" (grey, engel) for its landscape pages on screen
  const yapistirBilgi = (id: string): YapistirBilgisi | null => {
    const b = bilgiler.get(id);
    if (!b) return null;
    if (b.yazilabilir) return b;
    return { yatay: new Set(g.filter(x => x.dosyaId === id && x.pdfSayfa && (this.ratios[x.liste] ?? 2) <= 1).map(x => x.pdfSayfa! - 1)), yapistirilmis: new Map() };
  };
  return { engel, taraflar: ikiSayfa ? okunanTaraflar(g) : {}, varsayilan: varsayilanTaraf(g, this.dokunulanSayfa), yapistir: yapistirHedefleri(g, yapistirBilgi), sil, geriGetir };
};

bosSayfaEkleBasla = async (yon: Yon, desen: Desen, taraf: Taraf): Promise<void> => {
  const t = this.topic, b = this.book;
  if (!t || !b || !this.open || this.servis.sayfaIsiDosyalari.size || ocrPaneliAcik()) return;
  const g = this.gorunenSayfalar(), h = eklemeHedefi(g, yon, taraf);
  if (!h) return;
  const p = this.pages[h.liste], islemId = crypto.randomUUID();
  this.kitapSonrasi = this.mode === 'kitap' && g.length > 1 ? { islemId, ...eklemeSonrasiOkunan({ ...h, ad: p.ad ?? h.ad }) } : null;
  // the neighbour's fingerprint in the version on screen: its anchor when Drive has a newer one
  let komsuIzi: string | undefined;
  try { komsuIzi = await sayfaIziAl(new Uint8Array(await getPdf(p.dosyaId!, p.modifiedTime!)), h.komsu); } catch (e) { console.warn('Sayfa ekle: komşu sayfanın izi alınamadı.', e); }
  const is = yeniEklemeIsi({
    islemId, fileId: h.dosyaId, dosyaAdi: p.ad ?? h.ad, klasorId: p.klasorId ?? null, kitapId: b.id,
    konu: topicKey(t.klasor, t.title), ekle: { komsu: h.komsu, yon, desen, ...(komsuIzi ? { komsuIzi } : {}) }
  });
  await this.sayfaIsiYurut(is, t);
};

// Task 6.S-4d: any page out, confirmed; the page beside it stays on its side (6.S-4b). Its backup goes to the device
// before the upload; "Geri al" (toast, popover) puts it back.
sayfaSilBasla = async (h: SilmeHedefi): Promise<void> => {
  const t = this.topic, b = this.book;
  if (!t || !b || !this.open || this.servis.sayfaIsiDosyalari.size || ocrPaneliAcik()) return;
  if (!confirm(silOnay(h.liste + 1))) return;
  const p = this.pages[h.liste], islemId = crypto.randomUUID();
  const g = this.gorunenSayfalar(), i = g.findIndex(x => x.liste === h.liste);
  const k = this.mode === 'kitap' ? silmeSonrasiOkunan(g, h) : null;
  this.kitapSonrasi = k ? { islemId, ...k } : null;
  let iz: string | undefined;   // the page's anchor when Drive has a newer version
  try { iz = await sayfaIziAl(new Uint8Array(await getPdf(p.dosyaId!, p.modifiedTime!)), h.indeks); } catch (e) { console.warn('Sayfa sil: sayfanın izi alınamadı.', e); }
  const taraf = this.mode === 'kitap' && g.length > 1 && i >= 0 ? (i === 0 ? 'sol' : 'sag') : undefined;
  const is = yeniSilmeIsi({
    islemId, fileId: h.dosyaId, dosyaAdi: p.ad ?? h.ad, klasorId: p.klasorId ?? null, kitapId: b.id, konu: topicKey(t.klasor, t.title),
    sil: { indeks: h.indeks, ...(iz ? { iz } : {}), ...(taraf ? { taraf } : {}) }
  });
  await this.sayfaIsiYurut(is, t);
};

// "Geri al" of a removal (toast or popover): the page from the device's backup, back where it was
silineniGeriGetir = async (islemId: string): Promise<void> => {
  const y = await yedekAl(islemId);
  if (!y || !y.tamam) { toast(dilT('okuyucu.yedekYok')); return; }
  if (this.servis.sayfaIsiDosyalari.size) { toast(isSuruyorMetni()); return; }
  if (ocrPaneliAcik()) { toast(okumaSuruyorMetni()); return; }
  const t = this.topic && this.open && this.pages.some(p => p.dosyaId === y.fileId) ? this.topic : null;
  this.kitapSonrasi = t && y.taraf ? { islemId, dosya: y.dosyaAdi, sayfa: y.indeks + 1, taraf: y.taraf } : null;
  const is = yeniGeriKoymaIsi({
    islemId, fileId: y.fileId, dosyaAdi: y.dosyaAdi, klasorId: y.klasorId, kitapId: y.kitapId, konu: y.konu,
    geriKoy: { indeks: y.indeks, komsuIz: y.komsuIz, komsuYon: y.komsuYon }
  });
  await this.sayfaIsiYurut(is, t);
};

// Task 6.S-4c: "Deftere yapıştır" — the page read (or all landscape pages of its file) gets bands above and below
// (defter/yapistir.ts): one PDF step, the page count stays. The page read stays on screen, on its side.
yapistirSonrasi = (h: YapistirHedefi, islemId: string): void => {
  const g = this.gorunenSayfalar(), i = g.findIndex(x => x.liste === h.liste);
  this.kitapSonrasi = this.mode === 'kitap' && g.length > 1 && i >= 0 ? { islemId, dosya: this.pages[h.liste]?.ad ?? h.ad, sayfa: h.indeks + 1, taraf: i === 0 ? 'sol' : 'sag' } : null;
};

yapistirBasla = async (h: YapistirHedefi & { tur: 'yapistir' }, desen: Desen, hepsi: boolean): Promise<void> => {
  const t = this.topic, b = this.book;
  if (!t || !b || !this.open || this.servis.sayfaIsiDosyalari.size || ocrPaneliAcik()) return;
  const p = this.pages[h.liste], islemId = crypto.randomUUID();
  this.yapistirSonrasi(h, islemId);
  let iz: string | undefined;   // the page's anchor when Drive has a newer version
  if (!hepsi) try { iz = await sayfaIziAl(new Uint8Array(await getPdf(p.dosyaId!, p.modifiedTime!)), h.indeks); } catch (e) { console.warn('Deftere yapıştır: sayfanın izi alınamadı.', e); }
  const is = yeniYapistirmaIsi({
    islemId, fileId: h.dosyaId, dosyaAdi: p.ad ?? h.ad, klasorId: p.klasorId ?? null, kitapId: b.id, konu: topicKey(t.klasor, t.title),
    yapistir: { indeksler: hepsi ? 'yataylar' : [h.indeks], ...(iz ? { izler: [iz] } : {}), desen }
  });
  await this.sayfaIsiYurut(is, t);
};

yapistirGeriAlBasla = async (h: YapistirHedefi & { tur: 'geriAl' }): Promise<void> => {
  const t = this.topic, b = this.book;
  if (!t || !b || !this.open || this.servis.sayfaIsiDosyalari.size) return;
  const p = this.pages[h.liste];
  // pen writing in the bands goes with the bands: asked first (the file on screen; newer ones → BantNotuVar)
  let notlar: string[] = [];
  try { notlar = await bantNotlari(new Uint8Array(await getPdf(p.dosyaId!, p.modifiedTime!)), h.indeks); } catch (e) { console.warn('Deftere yapıştır: bantlardaki notlara bakılamadı.', e); }
  const key = fileKey(p);
  if (!notlar.length && this.servis.penModel.isDirty(key)) notlar = ['?'];   // strokes not saved yet: ask to be safe
  if (notlar.length && !confirm(yapistirGeriAlOnay())) return;
  this.yapistirSonrasi(h, h.kayit.islemId);
  const is = yeniGeriAlIsi({
    islemId: h.kayit.islemId, fileId: h.dosyaId, dosyaAdi: p.ad ?? h.ad, klasorId: p.klasorId ?? null, kitapId: b.id, konu: topicKey(t.klasor, t.title),
    yapistirGeriAl: { indeks: h.indeks, iz: h.kayit.iz, notlariSil: notlar.length > 0 }
  });
  await this.sayfaIsiYurut(is, t);
};

sayfaIsiYuzdesi = (y: string | null): void => {
  this.sayfaIsiYuzde = y;
  this.sayfaEkleDugmesi();
};

// In the pen's queue, after the file's strokes: none may be left (their page numbers would move)
kalemBosMu = async (fileId: string): Promise<void> => {
  await this.servis.saver.flush();
  const key = this.servis.penModel.keyOf(fileId), rec = await this.servis.pendingStore.get(fileId);
  if ((key && this.servis.penModel.isDirty(key)) || (rec && !isEmptyDiff(rec))) throw new KalemKaydiBekliyor();
};

isKaynagi = async (is: SayfaIsi): Promise<EkKaynak> => {
  if (is.tur === 'ekle') return { bosSayfa: is.ekle! };
  if (is.tur === 'yapistir') return { yapistir: is.yapistir! };
  if (is.tur === 'yapistirGeriAl') return { yapistirGeriAl: is.yapistirGeriAl! };
  if (is.tur === 'sil') {
    // a backup of this removal on the device: an earlier try made it (its upload may have arrived)
    const y = await yedekAl(is.islemId);
    return { sayfaSil: { indeks: is.sil!.indeks, ...(is.sil!.iz ? { iz: is.sil!.iz } : {}), ...(y ? { yedekVar: true, oncekiSayfa: y.eskiSayfa } : {}) } };
  }
  if (is.tur === 'geriKoy') {
    const y = await yedekAl(is.islemId);
    if (!y) throw new Error(dilT('okuyucu.yedekYok'));
    return { sayfaGeriKoy: { sayfaBytes: y.sayfaBytes, indeks: is.geriKoy!.indeks, komsuIz: is.geriKoy!.komsuIz, komsuYon: is.geriKoy!.komsuYon } };
  }
  throw new Error(dilT('okuyucu.isPdfAdimiYok'));   // 6.S-4's 'kaldir': only its later steps are left
};

// 6.S-4d: the deleted page's backup, before the upload (its failure stops the deleting)
yedekle = (is: SayfaIsi) => is.tur !== 'sil' ? undefined : async (y: SilinenYedek) => {
  await yedekYaz({
    islemId: is.islemId, fileId: is.fileId, dosyaAdi: is.dosyaAdi, kitapId: is.kitapId, konu: is.konu, klasorId: is.klasorId,
    indeks: y.indeks, komsuIz: y.komsuIz, komsuYon: y.komsuYon, sayfaBytes: y.sayfaBytes, eskiSayfa: y.eskiSayfa, ayniIzVar: y.ayniIzVar,
    ...(is.sil?.taraf ? { taraf: is.sil.taraf } : {}), tamam: false, zaman: new Date().toISOString()
  });
};

// A record of the backup changes (done, the ribbons that were on the page); a failure only warns
yedekGuncelle = async (islemId: string, f: (y: NonNullable<Awaited<ReturnType<typeof yedekAl>>>) => void): Promise<void> => {
  try {
    const y = await yedekAl(islemId);
    if (!y) return;
    f(y);
    await yedekYaz(y);
  } catch (e) { console.warn('Sayfa yedeği güncellenemedi.', e); }
};

sayfaIsiOrtami = (loc: DriveLocation, ctx: SayfaIsiBaglami): SayfaIsiOrtami => {
  return {
    pdf: async is => {
      const s = await ozeteSayfaEkle(is.fileId, await this.isKaynagi(is), {
        yer: loc, deps: this.servis.uploadDeps, dosyaDrive: this.bosSahte?.dosyaDrive ?? drivePdfOlusturApi, sirada: (id, job) => this.servis.uploader.sirada(id, job),
        kilitle: this.dosyaYazmaKilidi, degisti: s => this.sayfaSurumuGeldi(s, is)
      }, {
        islemId: is.islemId, kuyrukOncesi: () => this.kalemBosMu(is.fileId), yedekle: this.yedekle(is),
        yukleme: { basladi: () => this.sayfaIsiYuzdesi('%0'), ilerleme: (g, n) => this.sayfaIsiYuzdesi(`%${n ? Math.round(100 * g / n) : 0}`) }
      });
      if (is.tur === 'sil') {   // 6.S-4d: the page is gone: its backup can be put back now
        await this.yedekGuncelle(is.islemId, y => { y.tamam = true; });
        this.sonSilinen = { islemId: is.islemId, fileId: is.fileId };
        void yedekBuda();
      }
      return s;
    },
    kitapJson: async (is, h) => {
      const id = ctx.kitapJsonId(is.kitapId);
      if (!id) throw new Error(dilT('okuyucu.kitapJsonYok'));
      const kb = ctx.kitap(is.kitapId);   // the book in memory (the same object the reader uses)
      const yer = { konu: h.konu, dosya: h.dosya, indeks: h.indeks };
      const cakisma = () => new Error(dilT('okuyucu.kitapJsonDegisti'));
      if (is.tur === 'sil') {   // 6.S-4d: the ribbons on the page are kept for "Geri al"
        let tasinan: TasinanKurdele | undefined;
        await jsonDegistir(ctx.jsonDrive, id, latest => { tasinan = nesneMi(latest) ? silinenKurdeleler(latest, yer) : undefined; return kurdeleKaydir(latest, h); }, cakisma);
        if (tasinan && (tasinan.kitap || tasinan.materyaller.length)) await this.yedekGuncelle(is.islemId, y => { y.kurdeleler = tasinan; });
        if (kb) kurdeleKaydirYerinde(kb, h);
        return;
      }
      if (is.tur === 'geriKoy') {
        const kurdeleler = (await yedekAl(is.islemId))?.kurdeleler;
        const yerinde = !is.sonaEklendi && h.indeks === is.geriKoy?.indeks;
        await jsonDegistir(ctx.jsonDrive, id, latest => kurdeleGeriKoy(latest, yer, kurdeleler, yerinde), cakisma);
        if (kb) kurdeleGeriKoyYerinde(kb, yer, kurdeleler, yerinde);
        return;
      }
      await jsonDegistir(ctx.jsonDrive, id, latest => kurdeleKaydir(latest, h), cakisma);
      if (kb) kurdeleKaydirYerinde(kb, h);
    },
    ocr: async (is, indeks, delta) => {
      const { driveOcrApi, kaydirmaYaz } = await import('../ocr/kayit/kayitDrive');
      const klasorId = is.klasorId ?? (await (this.bosSahte?.dosyaDrive ?? drivePdfOlusturApi).klasorBilgisi(is.fileId)).parents[0];
      if (!klasorId) throw new Error(dilT('okuyucu.pdfKlasoruYok'));
      is.klasorId = klasorId;
      // 6.S-4d: a deleted page's entries wait in `silinenler` for "Geri al"
      const degistir = is.tur === 'sil' ? (k: OcrKayit) => ocrSil(k, { islemId: is.islemId, indeks, ...(is.sil?.iz ? { iz: is.sil.iz } : {}), ayniIzVar: !!is.ayniIzVar }).kayit
        : is.tur === 'geriKoy' ? (k: OcrKayit) => ocrGeriKoy(k, { islemId: is.islemId, indeks }).kayit
        : (k: OcrKayit) => ocrKaydir(k, indeks, delta, is.kaldir?.iz).kayit;
      const r = await kaydirmaYaz(this.bosSahte?.ocrDrive ?? driveOcrApi(loc), { id: is.fileId, ad: is.dosyaAdi, klasorId }, degistir);
      if (r) await this.servis.ocrKaynak?.then(k => k.guncelle(is.fileId, r.kayit), () => {});
    },
    kaydet: isKaydet,
    sil: isSil,
  };
};

// The PDF step worked: the new bytes into the cache; what was made from the old version and isn't on screen goes.
// A page job (is): the list on screen and the pdf.js document move at the end (sayfaIsiSonrasi). Pages added at
// the end (no is): the old pages keep their numbers, so this reader's pages move to the new key here, with the
// model, and the pen keeps working until refreshList adds the new pages (D2 senkron düzeltme, KALDI-2).
sayfaSurumuGeldi = async (s: EklenenSayfalar, is?: SayfaIsi): Promise<void> => {
  const id = s.fileId, newKey = `${id}@${s.modifiedTime}`;
  const shown = this.pages.find(p => p.dosyaId === id && p.modifiedTime)?.modifiedTime;
  const eski = shown ?? this.servis.latestVersion.get(id);
  const bilinen = () => [eski, ...[this, this.oteki()].flatMap(side => side?.pages.filter(p => p.dosyaId === id).map(p => p.modifiedTime) ?? [])];
  // 4b: a page job renumbers the pages: every old key retires before any await (no window for an old view).
  if (is) this.servis.surumIlerledi(id, s.modifiedTime, bilinen());
  await putPdf(id, s.modifiedTime, s.bytes);
  // The model belongs to the service: exactly one rebase, before notifying the other reader.
  if (eski && this.servis.penModel.state(`${id}@${eski}`) === 'yukleniyor') await this.servis.penModel.ensure(`${id}@${eski}`, () => Promise.reject(new Error('—')));
  // the key this reader draws on (another device's older version may still be in the model too)
  const oldKey = eski && this.servis.penModel.state(`${id}@${eski}`) === 'hazir' ? `${id}@${eski}` : this.servis.penModel.keyOf(id);
  const strokes = oldKey && oldKey !== newKey ? await readDefterStrokes(s.bytes) : null;
  // From here one step without an await: the version, the model and (pages at the end) this reader's pages.
  if (!is) this.servis.surumIlerledi(id, s.modifiedTime, bilinen());
  if (oldKey && strokes) {
    this.servis.penModel.rebase(oldKey, newKey, strokes,
      is ? { eklenen: [], silinenIdler: [] } : this.servis.penModel.diff(oldKey));
    if (is) this.servis.penModel.gecmisiTemizle();
    this.servis.saver.changed(id);
    void this.servis.saver.flush();
  }
  if (!is && shown && shown !== s.modifiedTime) {
    this.moveVersion(id, shown, s.modifiedTime);
    const t = this.topic;
    if (t) for (const list of Object.values(t.materials)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === id) f.modifiedTime = s.modifiedTime;
    for (const m of this.mounted.values()) if (m.pdf && fileKey(m.pdf) === newKey) m.layer?.();
  }
  const previousKey = oldKey ?? (eski ? `${s.fileId}@${eski}` : null);
  if (previousKey) {
    const name = this.servis.penFileNames.get(previousKey);
    if (name !== undefined) { this.servis.penFileNames.delete(previousKey); this.servis.penFileNames.set(`${s.fileId}@${s.modifiedTime}`, name); }
  }
  this.metin?.unut(s.fileId);
  void this.servis.ocrKaynak?.then(k => k.unut(s.fileId), () => {});
  for (const k of [...this.servis.bosBilgi.keys()]) if (fileIdOf(k) === s.fileId) this.servis.bosBilgi.delete(k);
  const has = (p: BookPage) => p.dosyaId === s.fileId;
  for (const [k, v] of [...pageCache]) if (v.pages.some(has)) pageCache.delete(k);
  if (this.prepared?.pages.some(has)) this.prepared = null;
  for (const t of topicCache.values()) {
    t.then(m => {
      if (m) for (const list of Object.values(m)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === s.fileId) f.modifiedTime = s.modifiedTime;
    }, () => {});
  }
  agacGecersiz();
  const tur: DosyaDegisikligi['tur'] = !is ? 'sonaEkle' : is.tur === 'ekle' ? 'sayfaEkle' : is.tur === 'sil' || is.tur === 'kaldir' ? 'sayfaSil' : is.tur;
  await this.servis.dosyaDegistiYay({
    id: s.fileId, eski, surum: s.modifiedTime, tur, taraf: this.s.ad,
    indeks: s.indeks ?? is?.sil?.indeks ?? is?.kaldir?.indeks ?? s.eskiSayfa,
    adet: s.yeniSayfa - s.eskiSayfa, toplam: s.yeniSayfa,
  });
};

// The open reader on the new version, at the new page (ekle) / the page before the removed one (kaldir)
sayfaIsiSonrasi = async (t: OpenTopic | null, is: SayfaIsi): Promise<void> => {
  this.sayfaEkleBalon.balonKapat();
  const mt = this.servis.latestVersion.get(is.fileId);
  if (!mt || !this.open || !t || this.topic !== t || !this.content || is.indeks === undefined) return;
  const eski = this.pages.find(p => p.dosyaId === is.fileId && p.modifiedTime)?.modifiedTime;
  if (eski && eski !== mt) {
    const oldKey = `${is.fileId}@${eski}`, newKey = `${is.fileId}@${mt}`;
    if (this.servis.penModel.state(oldKey) === 'hazir') {
      const inFile = await readDefterStrokes(new Uint8Array(await getPdf(is.fileId, mt)));
      if (!this.open || this.topic !== t) return;
      this.servis.penModel.rebase(oldKey, newKey, inFile, { eklenen: [], silinenIdler: [] });
    }
    const name = this.servis.penFileNames.get(oldKey);
    if (name !== undefined) { this.servis.penFileNames.delete(oldKey); this.servis.penFileNames.set(newKey, name); }
  }
  this.servis.penModel.gecmisiTemizle();   // undo / redo pointed at the old page numbers
  this.renderTools();
  this.content.newVersion(is.fileId, mt);
  for (const list of Object.values(t.materials)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === is.fileId) f.modifiedTime = mt;
  if (this.arama.acik) this.arama.kapat();   // its matches are on the old page numbers
  // 6.S-4b: book mode, two pages: the page read stays on screen, the blank page (or the removed one's neighbour) beside it
  const k = this.kitapSonrasi?.islemId === is.islemId && this.mode === 'kitap' && this.bookView && !this.bookView.single ? this.kitapSonrasi : null;
  if (k) await this.showMaterial({ dosya: k.dosya, sayfa: is.tur === 'geriKoy' ? is.indeks + 1 : k.sayfa }, k.taraf);
  else await this.showMaterial({ dosya: is.dosyaAdi, sayfa: isSonrasiSayfa(is.tur, is.indeks) });
};

// The job is done: its toast (6.S-4d: "Geri al" for 10 s after deleting; the backup goes after putting back)
isBitti = (is: SayfaIsi): void => {
  if (is.tur === 'sil') { toast(dilT(IS_BITTI.sil), { etiket: dilT('genel.geriAl'), calistir: () => { void this.silineniGeriGetir(is.islemId); } }, 10000, true); return; }
  if (is.tur === 'geriKoy') {
    void yedekSil(is.islemId);
    if (this.sonSilinen?.islemId === is.islemId) this.sonSilinen = null;
    toast(dilT(is.sonaEklendi ? 'sayfaIsi.sonaEklendi' : IS_BITTI.geriKoy));
    return;
  }
  toast(dilT(IS_BITTI[is.tur]));
};

isHataMetni = (is: SayfaIsi, e: unknown): string => {
  if (is.tur.startsWith('yapistir') && e instanceof SayfaEklemeAgHatasi) return dilT('sayfaIsi.hata.yapistirAg');
  if (is.tur.startsWith('yapistir') && e instanceof SayfaEklemeCakisma) return dilT('sayfaIsi.hata.yapistirCakisma');
  if (is.tur === 'kaldir' && e instanceof SayfaEklemeAgHatasi) return dilT('sayfaIsi.hata.kaldirAg');
  if (is.tur === 'sil' && e instanceof SayfaEklemeAgHatasi) return dilT('sayfaIsi.hata.silAg');
  if (is.tur === 'sil' && e instanceof SayfaEklemeCakisma) return dilT('sayfaIsi.hata.silCakisma');
  if (is.tur === 'geriKoy' && e instanceof SayfaEklemeAgHatasi) return dilT('sayfaIsi.hata.geriKoyAg');
  if (is.tur === 'geriKoy' && e instanceof SayfaEklemeCakisma) return dilT('sayfaIsi.hata.geriKoyCakisma');
  if (is.tur === 'kaldir' && e instanceof SayfaEklemeCakisma) return dilT('sayfaIsi.hata.kaldirCakisma');
  return e instanceof Error && e.message ? e.message : dilT('genel.bilinmeyenHata');
};

sayfaIsiYurut = async (is: SayfaIsi, t: OpenTopic | null): Promise<void> => {
  const loc = this.bosSahte?.loc ?? this.driveLocation(), ctx = this.bosSahte ? this.sahteBaglam(this.bosSahte) : this.servis.sayfaIsiBaglami;
  if (tasiYolKilitli(is.konu)) { toast(dilT('tasi.suruyor')); return; }
  if (!loc || !ctx || this.servis.sayfaIsiDosyalari.has(is.fileId)) return;
  if (this.servis.coptekiDosyalar.has(is.fileId)) { this.bayatCizimUyarisi(); return; }
  this.servis.sayfaIsiDosyalari.add(is.fileId);
  this.sayfaIsiYuzdesi('…');
  this.uploadNow([is.fileId]);   // the file's strokes go first (the queue); kalemBosMu checks they went
  try {
    await ctx.oncesi();       // reading state / cover with the old page numbers go first
    await sayfaIsiCalistir(is, this.sayfaIsiOrtami(loc, ctx));
    this.isBitti(is);
    await this.sayfaIsiSonrasi(t, is);
  } catch (e) {
    if (e instanceof SessionExpired) return;
    console.warn('Sayfa işi:', e);
    if (e instanceof SayfaIsiYarim) await this.sayfaIsiSonrasi(t, is).catch(x => console.warn(x));   // the PDF changed: show it
    const tekrar = tekrarDenenebilir(e);
    toast(this.isHataMetni(is, e), tekrar ? { etiket: dilT('genel.tekrarDene'), calistir: () => { void this.sayfaIsiYurut(is, this.topic === t ? t : null); } } : undefined);
  } finally {
    this.servis.sayfaIsiDosyalari.delete(is.fileId);
    this.sayfaIsiYuzdesi(null);
  }
};

// ---- dev only (bosSayfaSahte.ts): the file on screen as a writable copy in memory ----
bosSahte: BosSayfaSahte | null = null;

bosSahteKur = async (m: typeof import('./bosSayfaSahte'), o: SahteSecenek | false): Promise<BosSayfaSahteDurum | null> => {
  if (o === false) {
    this.bosSahte = null;
    this.servis.uploadDeps.drive = drivePdfApi;
    if (this.open) { this.renderBar(); this.renderTools(); }
    return null;
  }
  if (this.bosSahte) return this.bosSahte.durum;
  const t = this.topic, b = this.book, p = this.pages[this.focusPage()];
  if (!this.open || !t || !b || !p?.dosyaId || !p.modifiedTime || pageKind(p) !== 'pdf') throw new Error('Önce bir konunun PDF materyalini aç.');   // dil-kontrol: yoksay
  const bytes = new Uint8Array(await getPdf(p.dosyaId, p.modifiedTime));
  const s = m.bosSayfaSahte(bytes, b.id, p.ad ?? 'ozet.pdf', o);
  await putPdf(m.SAHTE_ID, 't1', bytes);
  this.bosSahte = s;
  this.servis.uploadDeps.drive = s.pdfDrive;
  const eski = p.dosyaId;
  for (const list of Object.values(t.materials)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === eski) { f.id = m.SAHTE_ID; f.modifiedTime = 't1'; }
  await this.showMaterial();
  this.renderTools();
  return s.durum;
};

// Jobs left on the device with their PDF step done: the rest now (the reader opening, back online; servis.surduruluyor, A2)
sayfaIsleriniSurdur = async (): Promise<void> => {
  const loc = this.driveLocation(), ctx = this.servis.sayfaIsiBaglami;
  if (!loc || !ctx || this.servis.surduruluyor || isSampleId(this.folder)) return;
  this.servis.surduruluyor = true;
  try {
    const liste = (await isler()).filter(is => is.adimlar.pdf && !this.servis.sayfaIsiDosyalari.has(is.fileId) && !tasiYolKilitli(is.konu));
    if (liste.length) await ctx.oncesi();
    for (const is of liste) {
      try { await sayfaIsiCalistir(is, this.sayfaIsiOrtami(loc, ctx)); } catch (e) { console.warn('Yarım kalan sayfa işi yine tamamlanamadı; sonra tekrar denenecek.', e); }
    }
  } catch (e) {
    console.warn('Yarım kalan sayfa işlerine bakılamadı.', e);
  } finally {
    this.servis.surduruluyor = false;
  }
};

// ---- task 5.10f: the open reader after "Dosya ekle" (decisions: eklemeYenileme.ts) ----

// The file was added: toast (+ "Göster"); the open topic's tabs and lists follow at once.
// Reader closed / another topic open: only the toast.
afterFileAdded = async (t: OpenTopic, hedef: DosyaHedefi, r: DosyaEklendi, autoOpen = false): Promise<void> => {
  if (r.kind === 'sonaEklendi') { await this.afterPagesAdded(t, r); return; }
  let metin = `Eklendi: ${r.ad}`;
  try { metin = (await import('../defter/dosyaPanelDurumu')).eklendiMetni(r.ad, r.uyari); } catch (e) { console.warn(e); }
  const e = eklenenMateryal(hedef, r, t.materials);
  const bosKonu = t.kind === null;   // task 6.K6a: the topic's first file: it opens at once (refreshTopic), no "Göster"
  const karar = dosyaEklemeKarari(e, { acik: this.open, ayniKonu: this.topic === t });
  const olcumId = this.fileMeasureId;
  this.fileMeasureId = null;
  if (!karar.yenile) { if (olcumId) this.measureToast(olcumId, Promise.resolve()); toast(metin); return; }
  const ready = this.refreshTopic(t).catch(err => {
    if (err instanceof SessionExpired) return;
    console.warn('Okuyucu yeni dosyayla yenilenemedi; konuyu kapatıp açınca görünür.', err);
  });
  if (olcumId) this.measureToast(olcumId, ready);
  if (!karar.goster || bosKonu) { toast(metin); return; }
  const go = () => { void ready.then(() => this.showAddedFile(t, e, autoOpen && ekAyriAcik())); };
  if (GOSTER_OTOMATIK || autoOpen) { toast(metin); go(); } else toast(metin, { etiket: dilT('okuyucu.goster'), calistir: go });
};

// Task 6.S-3: a file's pages went at the end of a summary: the photos' refresh (pagesShown)
afterPagesAdded = async (t: OpenTopic, r: DosyaEklendi): Promise<void> => {
  const eski = r.eskiSayfa ?? 0, yeni = r.yeniSayfa ?? 0;
  let metin = `Eklendi: ${r.ad}`;
  try { metin = (await import('../defter/dosyaPanelDurumu')).sonaEklendiMetni(yeni - eski, r.ad); } catch (e) { console.warn(e); }
  const olcumId = this.fileMeasureId ?? '';
  this.fileMeasureId = null;
  this.pagesShown(t, this.open && this.topic === t, { tur: 'eklendi', fileId: r.fileId, ad: r.ad, eskiSayfa: eski, yeniSayfa: yeni }, metin, olcumId);
};

// Task 6.2e-1 (?olcum=1): the toast comes now (what the user waited for); the reader's refresh is timed
// after it, then the measurement ends (console + the box). No measurement for this id: nothing.
measureToast = (islemId: string, ready: Promise<void>): void => {
  const om = olcumAl(islemId);
  if (!om) return;
  om.isaret('toast');
  const r0 = om.zaman();
  void ready.then(() => { om.adim('okuyucu yenileme (toast\'tan sonra)', om.zaman() - r0, 'diger'); olcumBitir(islemId); });
};

// "Göster": the new file's tab and file (a solution: its X with "Çözümü göster" on, at the solution's first page)
showAddedFile = (t: OpenTopic, e: EklenenDosya, checkFile = false): void => {
  if (!this.open || this.topic !== t) return;
  const h = dosyaGosterHedefi(e, t.materials);
  if (!h) { toast(dilT('okuyucu.eklenenDosyaYok')); return; }
  // EK-3b: refreshTopic can replace index 0's addition with a different PDF.
  if (t.kind === h.kind && t.fileIndex === h.fileIndex && t.solution === h.solution && this.pages.length
    && (!checkFile || this.pages.some(p => p.dosyaId === e.fileId))) {
    this.goToPage(h.solution ? this.mainCount : 0);
    return;
  }
  t.kind = h.kind; t.fileIndex = h.fileIndex; t.solution = h.solution;
  void this.showMaterial();
};

// Pages of a summary file in its current version, when the reader has made its pages already.
knownPageCount = (fileId: string): number | undefined => {
  const file = this.topic?.materials.ozet.find(m => m.file.id === fileId)?.file;
  if (!file) return undefined;
  const version = `${file.id}@${file.modifiedTime}`;
  for (const [key, prep] of pageCache) {
    if (key.split(',').includes(version)) return prep.pages.filter(p => p.dosyaId === fileId).length;
  }
  return undefined;
};

// ---- showing a page list ----

clearPages = (): void => {
  this.pages = []; this.ratios = []; this.boxes = [];
  this.layout = layoutPages([], 0);
  this.dom.pages.replaceChildren();
  this.dom.pages.style.height = '0';
  this.bookView?.clear();
  this.dom.pno.textContent = '';
  this.dom.foot.hidden = true;
  this.arama?.bosalt();   // task 6.3c: the query stays for the next list
};

// kitapTaraf (6.S-4b): book mode, two pages: page scrollTo stays on that side (the spread may start one page later)
showPages = (p: BookPage[], r: number[], scrollTo: number, emptyText: string, kitapTaraf?: Taraf): void => {
  this.pages = p;
  this.ratios = [...r];
  this.dokunulanSayfa = null;
  // task 6.EK-2: an addition is read only: the pen goes off (its strokes so far go to their own file, uploadNow)
  if (this.penOn && this.ekGosteriliyor()) this.setPen(false);
  this.renderTools();
  this.temizBaglami.temiz?.bosalt();   // task 6.4e-2: drawn as the original until this list's read pages are known
  if (!this.pages.length) { this.setMessage(emptyText); this.temizDugmesi(); return; }
  this.setMessage(null);
  if (kitapTaraf && this.mode === 'kitap' && this.bookView && !this.bookView.single) {
    const c = kitapCiftiSonrasi({ okunanIndeks: scrollTo, taraf: kitapTaraf, sayfaSayisi: this.pages.length });
    this.enterMode(c.ciftBaslangic, c.ofset);
  } else this.enterMode(scrollTo);
  this.arama.listeDegisti();   // task 6.3c: the same query in the new list
  this.temizDegerlendir();
};

kitapId = (): string | undefined => this.book?.id;

closeOkuyucu = (): void => {
  if (!this.open) return;
  if (this.s.ad === 'a') this.yonetici.anaKapanacak?.();
  this.open = false;
  this.session++;
  cancelAnimationFrame(this.fpsRaf); this.fpsRaf = 0;
  this.kitapGozle(false);   // task 6.S-2
  this.setPen(false);
  this.yonetici.kapandi();
  this.renderTools();
  this.closeToc();
  this.arama.kapat();   // task 6.3c
  this.photoBox.temizle();   // task 5.8f: the uploads go on; their records stay on the device
  this.filePanelClose?.abort();   // task 6.1c
  this.filePanelClose = null;
  this.releaseAll();
  this.zoom.reset();
  void this.content?.close();
  this.content = null;
  this.metin?.kapat();
  this.metin = null;
  // task 6.4c-3 / 6.4e-2: ocrKaynak keeps its memory (the same topic opened again: no new Drive request)
  void this.okumaPaneli?.then(p => p.kapat(), () => {});   // task 6.4c-4
  this.dom.oku.hidden = true;
  this.temizBaglami.temiz?.bosalt();   // task 6.4e-2
  this.temizT0 = 0;
  clearTimeout(this.temizOkunduZaman);
  this.temizDugme.balonKapat();
  this.dom.temizGrup.hidden = true;
  this.topic = null;
  this.konusuzMod(false);
  this.materyalsizMod(null);
  const el = this.dom.okuyucu;
  el.classList.remove('show');
  setTimeout(() => {
    if (this.open) return;
    el.hidden = true;
    this.dom.pages.replaceChildren();
    this.bookView?.clear();
    this.boxes = [];
  }, 300);
  this.pages = []; this.ratios = []; this.book = null;
  this.dom.foot.hidden = true;
  this.onClosed();
};

// ?fps=1 (task 3.6): the reader is DOM, not the paused 3D loop, so it ticks the counter itself.
// Every animation frame counts: the number shows whether scrolling / drawing blocks the page.
fpsRaf = 0;
startFps = (): void => {
  const fps = fpsCounter();
  if (!fps || this.fpsRaf) return;
  const tick = (now: number) => { fps.tick(now); this.fpsRaf = requestAnimationFrame(tick); };
  this.fpsRaf = requestAnimationFrame(tick);
};

setMessage = (text: string | null): void => {
  const m = this.dom.msg;
  m.hidden = text === null;
  m.textContent = text ?? '';
};

// ---- layout ----

measureWidth = (): number => {
  return Math.max(120, Math.min(MAX_WIDTH, this.dom.scroll.clientWidth - 2 * SIDE));
};

build = (): void => {
  this.baseWidth = this.measureWidth();
  this.boxes = this.pages.map(this.pageBox);
  this.dom.pages.replaceChildren(...this.boxes);
  this.setPdfGeometry();
};

pageBox = (p: BookPage): HTMLElement => {
  const box = document.createElement('div');
  box.className = 'o-page';
  box.dataset.kind = pageKind(p);
  return box;
};

// PDF mode: page width = 100 % width × zoom; wider than the screen → the list scrolls sideways too.
setPdfGeometry = (): void => {
  this.width = Math.round(this.baseWidth * this.zoom.z);
  this.layout = layoutPages(this.ratios, this.width);
  const g = pdfLeft(this.dom.scroll.clientWidth, this.width, SIDE);
  this.pageLeft = g.left;
  const holder = this.dom.pages;
  holder.style.width = g.holder + 'px';
  holder.style.height = this.layout.total + 'px';
  this.boxes.forEach(this.place);
};

place = (box: HTMLElement, i: number): void => {
  box.style.top = this.layout.tops[i] + 'px';
  box.style.height = this.layout.heights[i] + 'px';
  box.style.left = this.pageLeft + 'px';
  box.style.width = this.width + 'px';
};

// ---- task 6.S-2: the book area's size ----
// The page slider appears after the first layout (and the area gets shorter), the window turns, …: when #oKitap's
// size really changes, the book is laid out again once (the next frame; several changes in a frame = one layout),
// the same way as a window resize. Not while a stroke is being drawn: then after the finger / pen goes up.

kitapGozlem: ResizeObserver | null = null;
kitapRaf = 0;
kitapBekle: (() => void) | null = null;   // waiting for pointerup

kitapAlanDegisti = (): boolean => {
  const a = this.dom.kitap;
  return this.mode === 'kitap' && !!this.bookView && yenidenDuzenGerekir(this.bookView.olcu, { w: a.clientWidth, h: a.clientHeight });
};

kitapDuzenIste = (): void => {
  if (this.kitapRaf || this.kitapBekle || !this.open || !this.kitapAlanDegisti()) return;
  this.kitapRaf = requestAnimationFrame(() => {
    this.kitapRaf = 0;
    if (!this.open || !this.pages.length || !this.kitapAlanDegisti()) return;
    if (this.pen.isDrawing()) {
      const sonra = () => { this.kitapBekleBirak(); this.kitapDuzenIste(); };
      this.kitapBekle = sonra;
      addEventListener('pointerup', sonra, true);
      addEventListener('pointercancel', sonra, true);
      return;
    }
    if (!this.s.boyuttaYakiniKoru) this.zoom.reset();
    this.dropDetails(); this.relayout();   // as the window resize; the pen stays on
  });
};

kitapBekleBirak = (): void => {
  if (!this.kitapBekle) return;
  removeEventListener('pointerup', this.kitapBekle, true);
  removeEventListener('pointercancel', this.kitapBekle, true);
  this.kitapBekle = null;
};

// Watched only while the reader is open.
kitapGozle = (on: boolean): void => {
  this.kitapGozlem?.disconnect();
  cancelAnimationFrame(this.kitapRaf); this.kitapRaf = 0;
  this.kitapBekleBirak();
  if (on) this.kitapGozlem?.observe(this.dom.kitap);
};

// New width (rotation) or a page got its real size: stay on the same spot of the same page.
relayout = (): void => {
  if (this.mode === 'kitap') { this.releaseAll(); this.bookView?.layout(); return; }
  const s = this.dom.scroll;
  const cur = currentPage(this.layout, s.scrollTop, s.clientHeight);
  const into = (s.scrollTop - this.layout.tops[cur]) / Math.max(1, this.layout.heights[cur]);
  const newBase = this.measureWidth();
  const sizeChanged = newBase !== this.baseWidth;
  this.baseWidth = newBase;
  this.setPdfGeometry();
  if (sizeChanged) this.releaseAll();   // canvases were drawn for the old width
  s.scrollTop = this.layout.tops[cur] + into * this.layout.heights[cur];
  this.update();
};

// ---- zoom ----

// Back to 100 % (jump to another page). PDF mode lays the pages out at their normal width again.
resetZoom = (): void => {
  if (!this.zoom.zoomed) return;
  this.zoom.reset();
  this.dropDetails();
  if (this.mode === 'pdf' && this.boxes.length) this.relayout();
};

// PDF mode, zoom changed (zoom.z): wider pages, the point under the finger stays where it is.
// The canvases stay (drawn at 100 %, stretched by CSS) until sharpen() draws the visible part.
applyPdfZoom = (cx: number, cy: number): void => {
  if (this.mode !== 'pdf' || !this.boxes.length) return;
  const s = this.dom.scroll, r = s.getBoundingClientRect();
  const ox = cx - r.left, oy = cy - r.top;
  const from = { layout: this.layout, left: this.pageLeft, width: this.width };
  const p = { x: s.scrollLeft + ox, y: s.scrollTop + oy };
  this.setPdfGeometry();
  const q = anchorPoint(from, { layout: this.layout, left: this.pageLeft, width: this.width }, p);
  s.scrollLeft = q.x - ox;
  s.scrollTop = q.y - oy;
  this.update();
};

// The gesture is over: zoomed → visible PDF pages get a sharp canvas; 100 % → those are freed.
sharpen = (): void => {
  if (!this.open) return;
  const yukselt = this.keskinlestir;
  this.keskinlestir = false;
  const view = this.zoom.zoomed ? (this.mode === 'pdf' ? this.dom.scroll : this.dom.kitap).getBoundingClientRect() : null;
  if (!view) { for (const m of this.mounted.values()) m.detail?.(null); return; }
  // task 3.7: the visible pages (two in book mode) share what the budget has left for sharp parts
  const butce = this.servis.budget;
  butce.markVisible(this.s.ad, this.isVisible, this.focusPage());
  for (const [i, m] of this.mounted) if (!this.isVisible(i)) m.detail?.(null);
  const list = [...this.mounted].filter(([i, m]) => m.detail && this.isVisible(i));
  const wants = list.map(([, m]) => m.detailWant?.(view) ?? 0);
  // room for the new sharp parts: off-screen pages go first (only as much as needed)
  // D2-1 (KARAR 3.4): only this side's sharp parts are replaced; the other side's stay (both sides stay zoomed). The
  // focused side may take the other side's visible sharp parts back (step e); the other one waits for room.
  butce.makeRoom(wants.reduce((a, b) => a + b, 0) - butce.usedBy('detay', this.s.ad), this.focusPage(), this.s.ad);
  const caps = shareBudget(butce.detayPayi(this.s.ad), wants);
  if (caps.some((c, k) => c < wants[k])) butce.bekle(this.s.ad);
  list.forEach(([, m], k) => m.detail!(view, caps[k] || undefined, yukselt));
};

// Task 3.7: is page i on screen now (book mode: the open spread; PDF mode: inside the list's view)?
isVisible = (i: number): boolean => {
  if (this.mode === 'kitap') return visiblePages(this.bookView?.idx ?? 0, this.bookView?.single ?? true, this.pages.length).includes(i);
  const s = this.dom.scroll;
  const [a, b] = visibleRange(this.layout, s.scrollTop, s.clientHeight, 0);
  return i >= a && i <= b;
};

// Pages that came on screen get their canvas back if the budget had taken it.
wakeVisible = (): void => {
  this.servis.budget.markVisible(this.s.ad, this.isVisible);
  for (const [i, m] of this.mounted) if (this.isVisible(i)) m.wake?.();
  this.loadVisibleFiles();
};

dropDetails = (): void => {
  for (const m of this.mounted.values()) m.detail?.(null);
};

// ---- virtual list ----

update = (): void => {
  if (!this.open || !this.pages.length || this.mode !== 'pdf') return;
  const s = this.dom.scroll;
  const [first, last] = visibleRange(this.layout, s.scrollTop, s.clientHeight);
  for (const [i, m] of this.mounted) if (i < first || i > last) { m.release(); this.mounted.delete(i); this.queue.delete(i); }
  // the canvas is drawn at 100 % size; zoom makes it sharp separately
  for (let i = first; i <= last; i++) if (!this.mounted.has(i)) this.mount(i, this.boxes[i], this.width / this.zoom.z, this.layout.heights[i] / this.zoom.z);
  this.wakeVisible();
  this.showPageNumber();
  void this.drain();
};

releaseAll = (): void => {
  this.pen?.cancel();   // a stroke on a page that goes away
  for (const m of this.mounted.values()) m.release();
  this.mounted.clear();
  this.queue.clear();
  this.renders.cancelAll();
};

// Draws page i into box, shown at w × h CSS px (a box of the PDF list, or the fitted page of book mode).
mount = (i: number, box: HTMLElement, w: number, h: number): void => {
  const p = this.pages[i];
  switch (pageKind(p)) {
    case 'pdf': return this.mountPdf(i, p, box, w, h);
    case 'image': return this.mountImage(i, p, box);
    case 'link': return this.mountCard(i, box, this.linkCard(p.link ?? ''));
    case 'missing': return this.mountCard(i, box,
      `<p class="o-big">${dilT('okuyucu.kart.dosyaYok', { ad: esc(p.eksik || dilT('okuyucu.adsiz')) })}</p><p>${dilT('okuyucu.kart.dosyaYokNe')}</p>`);
    case 'unsupported': return this.mountCard(i, box,
      `<p class="o-big">${dilT('okuyucu.kart.turYok', { ad: esc(p.ad ?? '') })}</p><p>${dilT('okuyucu.kart.turYokNe')}</p>`);
  }
};

mountCard = (i: number, box: HTMLElement, html: string): void => {
  const card = document.createElement('div');
  card.className = 'o-card';
  card.innerHTML = html;
  box.append(card);
  box.classList.add('ready');
  this.mounted.set(i, { release: () => { card.remove(); box.classList.remove('ready'); } });
};

linkCard = (url: string): string => {
  const safe = /^https?:\/\//i.test(url.trim());
  if (!safe) return `<p class="o-big">${dilT('okuyucu.kart.baglantiAcilamiyor')}</p><p>${dilT('okuyucu.kart.baglantiAdres', { url: esc(url) })}</p>`;
  return `<p class="o-label">${dilT('okuyucu.kart.baglanti')}</p><p class="o-url">${esc(url)}</p>
    <a class="o-open" href="${esc(url.trim())}" target="_blank" rel="noopener noreferrer">${dilT('okuyucu.kart.baglantiAc')}</a>`;
};

// A PDF page: its canvas at 100 % (drawn in turn, nearest first) and, zoomed, a sharp "detail" canvas.
// Task 3.7: every canvas is in the budget. An off-screen page may "sleep" (no canvas, grey box)
// when the budget needs the room; it wakes up when it comes on screen.
// Task 6.4e-2: a read photo page may be drawn in clean handwriting instead (temiz.ciz, the same canvas, the same
// budget, the same sharp zoom path). yenile(): clean ↔ original changed; the canvas on screen stays until the new
// one is drawn (no grey box in between).
mountPdf = (i: number, p: BookPage, box: HTMLElement, cssW: number, cssH: number): void => {
  const key = `${this.s.ad}:ana${i}`, dKey = `${this.s.ad}:detay${i}`, pKey = `${this.s.ad}:detay${i}+`;   // D1-1: per side
  let canvas: HTMLCanvasElement | null = null;
  let job: { cancel(): void } | null = null;
  let gone = false;
  // zoomed: a second canvas over the page with only the visible part, drawn at the zoomed size
  let shown: Detail | null = null, pending: Detail | null = null;
  let cizilenTemiz = false;                     // task 6.4e-2: the canvas on screen is the clean page
  let eski: HTMLCanvasElement | null = null;    // … the one before it, until the new one is drawn
  // task 6.S-2b: the page's canvases (main + sharp part) in one box, under the pen and search layers; in book mode
  // the box is multiplied with the paper as one (the sharp part over the main canvas is not multiplied twice)
  const baski = document.createElement('div');
  baski.className = 'o-baski';
  box.prepend(baski);
  const eskiBirak = () => { if (eski) { freeCanvas(eski); eski = null; } };
  const dropPending = () => { if (pending) { pending.job?.cancel(); freeCanvas(pending.canvas); pending = null; this.servis.budget.delete(pKey); } };
  const dropDetail = () => { dropPending(); if (shown) { freeCanvas(shown.canvas); shown = null; this.servis.budget.delete(dKey); } };
  // no canvas, but still mounted (the budget took the room; wake() draws it again)
  const sleep = () => {
    dropDetail();
    job?.cancel(); job = null;
    this.queue.delete(i);
    if (canvas) freeCanvas(canvas);   // Safari frees the canvas memory only like this
    canvas = null;
    eskiBirak();
    cizilenTemiz = false;
    box.classList.remove('o-temizsayfa');
    this.servis.budget.delete(key);
    box.classList.remove('ready');
  };
  // Task 4.5: Defter's strokes, an SVG layer over the canvases (no pixels: it stays while the page sleeps)
  let penLayer: Element[] = [];
  const dropLayer = () => { for (const e of penLayer) e.remove(); penLayer = []; };
  // task 6.3c: the search highlight (an SVG over the canvases, under the pen layer)
  const araKatman = this.arama.katman(i, box);
  const release = () => { gone = true; sleep(); dropLayer(); araKatman.kaldir(); baski.remove(); };
  const mine = () => !gone && this.mounted.get(i)?.release === release;

  const draw = () => {
    const want = canvasSize(cssW, cssH, devicePixelRatio, this.servis.budget.limits.perCanvas);
    const visible = this.isVisible(i);
    this.servis.budget.markVisible(this.s.ad, this.isVisible);
    const cap = this.servis.budget.reserve(want.w * want.h, visible, this.focusPage(), this.s.ad);
    if (!cap) return;   // off screen and no room: stays grey until it is visible
    const { w, h } = cap < want.w * want.h ? canvasSize(cssW, cssH, devicePixelRatio, cap) : want;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    canvas = c;
    this.servis.budget.set(key, { page: i, kind: 'ana', px: w * h, visible, taraf: this.s.ad }, sleep);
    this.queue.set(i, async () => {
      if (!this.content || canvas !== c) return;
      const t = this.temizBaglami.temiz?.ciz(this.pages, i, p, c) ?? null;   // task 6.4e-2
      const d = this.renders.start(i, t ?? this.content.drawPdf(p, c));
      job = d;
      try {
        await d.promise;
        if (mine() && canvas === c && !d.cancelled()) {
          eskiBirak();
          baski.prepend(c); box.classList.add('ready');
          this.ilkSayfaCizildi();   // task 6.EK-2
          cizilenTemiz = !!t;
          box.classList.toggle('o-temizsayfa', cizilenTemiz);   // a mark only (checks); 6.4e-4: the pen layer is never hidden
          if (t) this.temizOlc();
          if (this.zoom.zoomed) this.zoom.settleLater();   // drawn while zoomed: make it sharp too
        }
      } catch (e) {
        if (e instanceof SessionExpired) { this.closeOkuyucu(); return; }
        console.warn(`Sayfa ${i + 1} çizilemedi.`, e);
        if (mine()) {
          release(); this.mounted.delete(i);
          this.mountCard(i, box, `<p class="o-big">${dilT('okuyucu.kart.cizilemedi')}</p><p>${dilT('okuyucu.kart.yenileDene')}</p>`);
        }
      } finally {
        this.renders.done(i, d);
        if (job === d) job = null;
      }
    });
  };
  const wake = () => { if (mine() && !canvas) draw(); };
  // task 6.4e-2: the clean view changed (the button, a read page, the style for a clean page)
  const yenile = (stil = false) => {
    if (!mine()) return;
    layer();   // task 6.4e-4: at once, the strokes of the view the page shows now (before its canvas is drawn)
    const ister = !!this.temizBaglami.temiz?.sayfa(this.pages, i);
    if (ister === cizilenTemiz && !(stil && ister)) return;
    if (!canvas) return;   // asleep or not drawn yet: wake() / the queue draws the right one
    dropDetail();
    job?.cancel(); job = null;
    this.queue.delete(i);
    this.servis.budget.delete(key);
    if (canvas.parentElement === baski) { eskiBirak(); eski = canvas; } else freeCanvas(canvas);   // on screen: stays until the new one
    canvas = null;
    draw();
    if (!canvas) { eskiBirak(); box.classList.remove('ready'); }   // no room (off screen): grey until visible
    void this.drain();
  };

  // pixels the sharp part would like (for sharing the budget between the visible pages)
  const detailWant = (view: DOMRect) => {
    const b = box.getBoundingClientRect();
    const vis = visiblePart(b, view);
    if (!vis || !box.classList.contains('ready') || eski) return 0;
    const r = detailRect(vis, b.width, b.height, devicePixelRatio, this.servis.budget.limits.perCanvas);
    return r.pw * r.ph;
  };
  const detail = (view: DOMRect | null, maxPx = this.servis.budget.limits.perCanvas, yukselt = false) => {
    if (!mine()) return;
    const b = box.getBoundingClientRect();
    const vis = view && visiblePart(b, view);
    if (!vis || !this.content || !box.classList.contains('ready')) { dropDetail(); return; }
    // task 6.4e-2: the page is being drawn again (clean ↔ original): the sharp part waits for it (one drawing per
    // page: starting it now would cancel that redraw, the old canvas and its class would stay); it comes after it
    if (eski) return;
    const have = pending ?? shown;
    if (have && Math.abs(have.pageW - b.width) < 2 && covers(have.rect, vis)) {
      // D2-1 (KARAR 3.4): drawn blurry for want of room; room came back / the side was touched → sharper if it can be
      if (!yukselt) return;
      const yeni = detailRect(vis, b.width, b.height, devicePixelRatio, Math.min(maxPx, this.servis.budget.limits.perCanvas));
      if (yeni.pw / (yeni.w * b.width) < 1.25 * have.canvas.width / (have.rect.w * have.pageW)) return;
    }
    dropPending();
    // D2-1: with two sides zoomed (budget.ikiTaraf) the total never goes over: at most what fits once the old sharp part
    // is gone. One book / B at 100 %: no such limit, exactly as before.
    const sigar = this.servis.budget.ikiTaraf() ? this.servis.budget.limits.total - this.servis.budget.used + (shown ? shown.canvas.width * shown.canvas.height : 0) : Infinity;
    const r = detailRect(vis, b.width, b.height, devicePixelRatio, Math.min(maxPx, this.servis.budget.limits.perCanvas, sigar));
    if (r.pw * r.ph > sigar) { this.servis.budget.bekle(this.s.ad); return; }   // no room at all: the page canvas (stretched) stays
    // the old sharp part and the new one together would be over the budget: drop the old one first
    if (shown && this.servis.budget.used + r.pw * r.ph > this.servis.budget.limits.total) { freeCanvas(shown.canvas); shown = null; this.servis.budget.delete(dKey); }
    const c = document.createElement('canvas');
    c.className = 'o-detail';
    c.width = r.pw; c.height = r.ph;
    Object.assign(c.style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
    const d = this.renders.start(i, this.temizBaglami.temiz?.ciz(this.pages, i, p, c, r) ?? this.content.drawPdf(p, c, r));   // task 6.4e-2: clean too
    const it: Detail = { canvas: c, rect: r, pageW: b.width, job: d };
    pending = it;
    this.servis.budget.set(pKey, { page: i, kind: 'detay', px: r.pw * r.ph, visible: true, taraf: this.s.ad }, dropDetail);
    d.promise.then(() => {
      if (pending !== it || d.cancelled()) { freeCanvas(c); return; }
      pending = null; it.job = null;
      this.servis.budget.delete(pKey);
      baski.append(c);
      if (shown) freeCanvas(shown.canvas);
      shown = it;
      this.servis.budget.set(dKey, { page: i, kind: 'detay', px: r.pw * r.ph, visible: true, taraf: this.s.ad }, dropDetail);
    }, e => {
      if (pending === it) { pending = null; this.servis.budget.delete(pKey); }
      freeCanvas(c);
      if (!(e instanceof SessionExpired)) console.warn(`Sayfa ${i + 1} keskin çizilemedi.`, e);
    }).finally(() => this.renders.done(i, d));
  };
  // The pen layer: from the pen model once the file's strokes are loaded (task 4.6, also after the
  // pen is turned off: unsaved strokes stay on screen), else from pdf.js getAnnotations (task 4.5).
  // Task 4.7c: a file with Defter notes gets its model loaded in reading mode too (pressure).
  let layerGen = 0;
  const showLayer = (g: number, svg: string, vp: PenViewport) => {
    if (g !== layerGen || !mine()) return;
    m.vp = vp;
    dropLayer();
    if (!svg) return;
    box.insertAdjacentHTML('beforeend', svg);
    penLayer = [...box.querySelectorAll(':scope > svg.o-cizim:not(.canli)')];
  };
  const failed = (e: unknown) => {
    // the page is shown without its strokes (warned in sayfaIcerik)
    if (e instanceof SessionExpired && mine()) this.closeOkuyucu();
  };
  const layer = () => {
    if (!this.content || !mine()) return;
    const g = ++layerGen, key = fileKey(p);
    if (this.servis.penModel.state(key) === 'hazir') {
      const svg = (vp: PenViewport) => penLayerSvg(this.servis.penModel.inks(key, p.pdfSayfa! - 1, this.sayfaGorunumu(i)), vp, 'normal');
      // viewport known: at once, so a finished stroke doesn't blink between the live path and the layer
      if (m.vp) showLayer(g, svg(m.vp), m.vp);
      else this.content.viewport(p).then(vp => showLayer(g, svg(vp), vp), failed);
    } else if (PEN_LAYER !== 'kapali') {
      // task 4.8a: strokes waiting on the device → the file's model (pdf-lib), even without Defter notes
      if (PEN_LAYER === 'normal' && this.servis.pendingIds.has(p.dosyaId!)) this.loadFile(p, true);
      this.content.defterNotes(p).then(n => {
        // task 6.4e-4: the view's notes (here by the Hidden flag; the model reads the key)
        const temizMi = this.sayfaGorunumu(i) === 'temiz';
        showLayer(g, penLayerSvg(n.inks.filter(k => !!k.temiz === temizMi), n.viewport, PEN_LAYER), n.viewport);
        // task 4.7c: Defter notes here → the file's strokes with their pressure (pdf-lib, loaded only now)
        if (n.inks.length && PEN_LAYER === 'normal' && mine()) this.loadFile(p, true);
      }, failed);
    }
  };
  const m: Mounted = { release, detail, detailWant, wake, box, pdf: p, layer, ara: araKatman.ciz, yenile };
  this.mounted.set(i, m);
  draw();
  layer();
  araKatman.ciz();
};

mountImage = (i: number, p: BookPage, box: HTMLElement): void => {
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  let url: string | null = null, gone = false;
  this.mounted.set(i, {
    release: () => {
      gone = true;
      img.removeAttribute('src'); img.remove();
      if (url) URL.revokeObjectURL(url);
      box.classList.remove('ready');
    }
  });
  const my = this.session;
  this.content!.image(p).then(blob => {
    if (gone || my !== this.session) return;
    url = URL.createObjectURL(blob);
    img.onload = () => {
      if (gone) return;
      box.append(img); box.classList.add('ready');
      // Drive didn't know the size, or the photo's turn differs: fix the box
      const r = img.naturalHeight / img.naturalWidth;
      if (r && Math.abs(r - this.ratios[i]) > 0.01) {
        this.ratios[i] = r;
        if (this.prepared?.pages === this.pages) this.prepared.ratios[i] = r;
        if (this.mode === 'pdf') this.relayout(); else this.bookView?.refit(i);
      }
    };
    img.onerror = () => {
      if (gone) return;
      this.mounted.get(i)?.release(); this.mounted.delete(i);
      this.mountCard(i, box, `<p class="o-big">${dilT('okuyucu.kart.resimYok')}</p><p>${dilT('okuyucu.kart.resimTur')}</p>`);
    };
    img.src = url;
  }).catch(e => {
    if (gone || my !== this.session) return;
    if (e instanceof SessionExpired) { this.closeOkuyucu(); return; }
    console.warn(`Resim ${i + 1} indirilemedi.`, e);
    this.mounted.get(i)?.release(); this.mounted.delete(i);
    this.mountCard(i, box, `<p class="o-big">${dilT('okuyucu.kart.resimIndirilemedi')}</p><p>${dilT('okuyucu.kart.internetYenile')}</p>`);
  });
};

drain = async (): Promise<void> => {
  if (this.drawing) return;
  this.drawing = true;
  try {
    while (this.open && this.queue.size) {
      const cur = this.focusPage();
      let best = -1;
      for (const i of this.queue.keys()) if (best < 0 || Math.abs(i - cur) < Math.abs(best - cur)) best = i;
      const job = this.queue.get(best)!;
      this.queue.delete(best);
      await job();
    }
  } finally {
    this.drawing = false;
  }
};

parmakSinifi = (): void => {
  this.dom.okuyucu.classList.toggle('kalem-parmak', this.penOn && !this.pen.penMode);
};

setPen = (on: boolean): void => {
  if (on === this.penOn || (on && this.s.kapali?.kalem)) return;   // D1-1 / D2-0: no pen with kapali.kalem (B today)
  if (on && !this.pages.some(p => pageKind(p) === 'pdf')) { toast(dilT('okuyucu.kalemPdfYok')); return; }
  if (on && this.ekGosteriliyor()) { toast(dilT('ek.saltOkunur')); return; }   // task 6.EK-2
  const listTop = this.dom.scroll.getBoundingClientRect().top;
  this.penOn = on;
  this.pen.active = on;
  if (!on) { this.pen.cancel(); this.pen.hideCursor(); this.toolbar.closePopover(); }
  if (!on && this.open) this.uploadNow();   // task 4.8b: pen off
  const el = this.dom.okuyucu;
  el.classList.toggle('kalem', on);
  // no Apple Pencil seen yet: one finger draws, so the list must not scroll under it
  this.parmakSinifi();
  this.showTool();
  const btn = this.dom.penBtn;
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', String(on));
  this.dom.tools.hidden = !on;
  if (on) {
    this.servis.penModel.retryFailed();
    this.loadVisibleFiles();
    toast(this.ayniDosyaAcik() ? `${dilT('okuyucu.kalemAcik')} ${dilT('iki.kalem.ayniDosya')}` : dilT('okuyucu.kalemAcik'));
  }
  this.renderTools();
  // Task 6.H1: the page being read stays where it is on screen. Book mode: the bar's room is always kept
  // (nothing to do). PDF mode: the bar takes room from the list, so the list scrolls by as much.
  if (this.open && this.pages.length && this.mode === 'pdf') {
    this.relayout();
    const s = this.dom.scroll;
    s.scrollTop += s.getBoundingClientRect().top - listTop;
  }
};

renderTools = (): void => {
  const dirty = this.servis.penModel.dirty;
  const kilit = isSampleId(this.folder) && !this.bosSahte ? 'ornek' : 'acik';
  this.toolbar?.set({ elModu: this.pen?.penSeen && elModuEnabled() ? this.pen.elModu : null, preparing: this.penOn && this.servis.penModel.loading, dirty, onDevice: this.servis.pendingStore.ok, canUndo: this.servis.penModel.canUndo(this.kalemGorunumu()), canRedo: this.servis.penModel.canRedo(this.kalemGorunumu()), kayit: { kilit, durum: this.servis.saveState } });
  // reading mode (no tool bar): a dot on the pen button
  const btn: HTMLButtonElement | null = this.dom.penBtn;
  if (btn) {
    const salt = this.ekGosteriliyor();   // task 6.EK-2: grey with its reason
    btn.disabled = salt;
    btn.classList.toggle('bekleyen', dirty);
    btn.title = salt ? dilT('ek.saltOkunur') : dirty ? dilT(this.servis.pendingStore.ok ? 'okuyucu.kalemBekleyenCihazda' : 'okuyucu.kalemBekleyen') : dilT('okuyucu.kalem');
  }
};

// Task 4.8a: the file's record now (bekleyenKayit.ts); null: its strokes aren't loaded
pendingSnapshot = (fileId: string): PendingRecord | null => {
  const key = this.servis.penModel.keyOf(fileId);
  if (!key) return null;
  const prev = this.servis.penModel.restored(key);
  const rec: PendingRecord = {
    fileId, kaynakModifiedTime: versionOf(key), dosyaAdi: this.servis.penFileNames.get(key) ?? prev?.dosyaAdi ?? '',
    ...this.servis.penModel.diff(key), guncelleme: new Date().toISOString()
  };
  if (prev?.baskaSurum) rec.baskaSurum = prev.baskaSurum;
  return rec;
};

// A file's strokes changed: on the device in 300 ms, to Drive 30 s after the last change
changed = (fileId: string): void => {
  this.servis.saver.changed(fileId);
  this.servis.uploader.soon(fileId);
  this.servis.yay('kalemDegisti', { id: fileId, taraf: this.s.ad });
};

// Task 4.8b: upload these files (default: the loaded ones with unsaved strokes) now
uploadNow = (fileIds: string[] = this.servis.penModel.dirtyFileIds()): void => {
  if (fileIds.length) void this.servis.uploader.request(fileIds);
};

// The record to upload: from the model when it has the file (freshest), else the device's
uploadSource = async (fileId: string): Promise<PendingRecord | null> => {
  const snap = this.pendingSnapshot(fileId);
  if (snap) return snap;
  await this.servis.saver.flush();
  return this.servis.pendingStore.get(fileId);
};

// The upload worked. The cache gets the new bytes; then, without an await in between, everything in
// memory moves to the new version: the pages (their key → the model's key), the caches, the model
// (rebase: what was drawn / erased during the upload stays unsaved). The pdf.js document that is open
// is NOT reloaded: only Defter's notes changed, and the canvas doesn't draw those (noView); the pen layer
// draws them from the model. Reloading would redraw every canvas (blinking, iPad memory) for nothing.
fileUploaded = async (u: Uploaded): Promise<void> => {
  await putPdf(u.fileId, u.modifiedTime, u.bytes);
  this.servis.latestVersion.set(u.fileId, u.modifiedTime);
  const id = u.fileId, oldKey = `${id}@${u.kaynakModifiedTime}`, newKey = `${id}@${u.modifiedTime}`;
  this.servis.yay('dosyaSurumu', { id, eski: u.kaynakModifiedTime, yeni: u.modifiedTime });
  if (this.servis.penModel.state(oldKey) === 'hazir') {
    this.servis.penModel.rebase(oldKey, newKey, u.pages, remainingDiff(u.sent, this.servis.penModel.diff(oldKey), u.removed));
    for (const m of this.mounted.values()) if (m.pdf && fileKey(m.pdf) === newKey) m.layer?.();
    this.servis.saver.changed(id);
    void this.servis.saver.flush();   // the record follows the model now (nothing left: it goes)
  } else {
    void this.servis.saver.uploaded(id, u.modifiedTime, u.sent, u.removed);
  }
  this.renderTools();
};

// The file id's version oldMt → newMt everywhere in memory (pages, page cache, topic cache, file names)
moveVersion = (id: string, oldMt: string, newMt: string): void => {
  if (oldMt === newMt) return;
  this.metin?.unut(id);   // task 6.3b: read again on the next search
  void this.servis.ocrKaynak?.then(k => k.unut(id), () => {});   // task 6.4c-3
  const move = (f: { modifiedTime?: string } | null) => { if (f?.modifiedTime === oldMt) f.modifiedTime = newMt; };
  const movePage = (p: BookPage) => { if (p.dosyaId === id) move(p); };
  this.pages.forEach(movePage);
  this.prepared?.pages.forEach(movePage);
  const from = `${id}@${oldMt}`, to = `${id}@${newMt}`;
  for (const [k, v] of [...pageCache]) {
    v.pages.forEach(movePage);
    const nk = k.split(',').map(x => x === from ? to : x).join(',');
    if (nk !== k) { pageCache.delete(k); pageCache.set(nk, v); }
  }
  for (const t of topicCache.values()) {
    t.then(m => {
      if (m) for (const list of Object.values(m)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === id) move(f);
    }, () => {});
  }
  const name = this.servis.penFileNames.get(from);
  if (name !== undefined) { this.servis.penFileNames.delete(from); this.servis.penFileNames.set(to, name); }
};

// Task 5.6: adding pages at the end of a file (ozeteEkle.ts) goes through the pen's queue and cache.
// Task 5.7: a new ozet.pdf (konuyaEkle.ts): its bytes into the cache, the topics are listed again.
sayfaEklemeOrtami = (): Pick<KonuEklemeOrtami, 'deps' | 'sirada' | 'kilitle' | 'degisti' | 'yeniDosya' | 'konuDegisti'> => {
  return {
    deps: this.servis.uploadDeps, sirada: (id, job) => this.servis.uploader.sirada(id, job), degisti: this.pagesAdded,
    kilitle: id => this.dosyaYazmaKilidi(id, true),   // pages at the end: this reader may go on drawing
    yeniDosya: async f => { await putPdf(f.id, f.modifiedTime, f.bytes); this.servis.latestVersion.set(f.id, f.modifiedTime); },
    // a topic folder got a new file: every topic is listed again when it opens (a cheap listing).
    // An open reader on that topic lists it again after the adding (task 5.8g, refreshTopic).
    konuDegisti: () => topicCache.clear(),
  };
};

// Pages were added at the end of a file: its new bytes go into the cache (the old version goes), the page
// lists made from the old version are forgotten (the page count changed), the topics' file entries
// follow the new version: the file opens with its new pages next time. The page list on screen grows in
// afterAdding (task 5.8g, refreshList); the pen record is fine: the old pages keep their numbers.
pagesAdded = async (s: EklenenSayfalar): Promise<void> => {
  await this.sayfaSurumuGeldi(s);
  this.content?.newVersion(s.fileId, s.modifiedTime);
};

// Cancel a gesture already in flight before any PDF write is enqueued. The file
// lock is distinct from the pointer lock: its holder cannot be stolen as "idle".
// kendisiYazar (pages added at the end): only the other reader waits; this one draws on as on one reader.
dosyaYazmaKilidi = (id: string, kendisiYazar = false): (() => void) => {
  if (this.servis.coptekiDosyalar.has(id)) throw new Error(dilT('iki.kalem.dosyaYenileniyor'));
  const birak = cizimKilidi.dosyaKilitle(id, kendisiYazar ? this.s.ad : undefined);
  for (const side of kendisiYazar ? [this.oteki()] : [this, this.oteki()]) {
    if (side?.pages.some(p => p.dosyaId === id)) side.pen?.cancel();
  }
  return birak;
};

bayatCizimUyarisi = (): void => {
  const now = performance.now();
  if (now - this.kilitUyarisi < 3000) return;
  this.kilitUyarisi = now;
  toast(dilT('iki.kalem.dosyaYenileniyor'));
};

dosyaCizilebilir = (p: BookPage): boolean => {
  if (!p.dosyaId || !cizimKilidi.dosyaSerbest(p.dosyaId, this.s.ad) || this.servis.sayfaIsiDosyalari.has(p.dosyaId)) return false;
  if (!anahtarGuncel(fileKey(p), this.servis.eskiAnahtarlar, this.servis.coptekiDosyalar)) { this.bayatCizimUyarisi(); return false; }
  return true;
};

otekiDosyaDegisti = async (v: DosyaDegisikligi): Promise<void> => {
  if (v.taraf === this.s.ad) return;
  this.metin?.unut(v.id);
  if (this.prepared?.pages.some(p => p.dosyaId === v.id)) this.prepared = null;
  const t = this.topic;
  if (v.tur === 'cop') {
    this.servis.coptekiDosyalar.add(v.id);
    if (t) {
      const shown = this.pages.some(p => p.dosyaId === v.id);
      if (shown) { this.pen?.cancel(); await this.dosyaGitti(t, [v.id]); }
      else { t.materials = materyallerdenCikar(t.materials, [v.id]); this.renderBar(); }
    }
    return;
  }
  if (t) for (const list of Object.values(t.materials)) for (const it of list) for (const f of [it.file, it.cozum]) if (f?.id === v.id) f.modifiedTime = v.surum;
  if (!this.open || !this.content || !this.pages.some(p => p.dosyaId === v.id)) return;
  const filePages = this.pages.filter(p => p.dosyaId === v.id);
  if (filePages.length === v.toplam && filePages.every(p => p.modifiedTime === v.surum)) return; // a retry of an already shown PDF step
  // Nothing in the visible list is mutated before the async preparation succeeds.
  const pages = this.pages, content = this.content, session = this.session;
  const plan = dosyaListesi(pages, v, this.focusPage());
  this.pen?.cancel();
  if (this.arama.acik) this.arama.kapat();
  content.newVersion(v.id, v.surum);
  try {
    const ratios = await content.ratios(plan.pages);
    if (!this.open || this.content !== content || this.session !== session || this.pages !== pages) return;
    // came back after the writer stopped waiting, and a newer change replaced this version: the newer one shows
    if (this.servis.eskiAnahtarlar.has(`${v.id}@${v.surum}`)) return;
    // Navigation is allowed while sizes load. Preserve the content read NOW,
    // rather than pulling the reader back to where preparation started.
    const cur = this.focusPage();
    const at = dosyaListesi(pages, v, cur).at;
    const into = this.mode === 'pdf' && this.layout.heights[cur] ? (this.dom.scroll.scrollTop - this.layout.tops[cur]) / this.layout.heights[cur] : 0;
    const first = pages.findIndex(p => p.dosyaId === v.id);
    if (this.mainCount && first < this.mainCount) this.mainCount += plan.delta;
    this.releaseAll();
    this.showPages(plan.pages, ratios, at, dilT('okuyucu.materyaldeSayfaYok'));
    if (this.mode === 'pdf') this.dom.scroll.scrollTop = this.layout.tops[at] + into * this.layout.heights[at];
    this.showPageNumber();
    this.renderBar();
    if (this.tocOpen) this.renderToc();
  } catch (e) {
    // Keep the old keys. Even after the write lock is released, the model rejects
    // them against latestVersion, rather than copying their old page indices.
    console.warn('Öteki okuyucu yenilenemedi.', e);
    this.bayatCizimUyarisi();
  }
};

// The uploader's status → tool bar; errors and "offline" told once as a toast, success when the reader is closed
uploadStatus = (s: UploadStatus): void => {
  this.servis.saveState = s;
  if (s.tur === 'hata' || s.tur === 'cevrimdisi') {
    const text = s.tur === 'hata' ? s.mesaj : dilT('okuyucu.kalemCevrimdisi');
    if (text !== this.servis.lastSaveToast) { this.servis.lastSaveToast = text; toast(text); }
  } else if (s.tur === 'kaydedildi') {
    this.servis.lastSaveToast = '';
    if (!this.open) toast(dilT('okuyucu.kalemKaydedildi'));
  }
  this.renderTools();
  this.servis.yay('kayitDurumu', s);   // A2: no subscriber yet
};

// The device's store failed: told once (the strokes stay in memory while the reader is open)
warnStore = (): void => {
  if (this.servis.storeWarned) return;
  this.servis.storeWarned = true;
  toast(dilT('okuyucu.kalemCihazYok'));
  this.renderTools();
};

// The pen layers of the mounted pages showing this file's page (pdfPage: 0-based) are drawn again
relayer = (key: string, pdfPage: number): void => {
  for (const [i, m] of this.mounted) if (m.pdf && fileKey(m.pdf) === key && this.pages[i].pdfSayfa === pdfPage + 1) m.layer?.();
};

// Task 4.7: undo (redo = false) / redo. A stroke being drawn (or an eraser drag) is dropped first.
// The page isn't turned to: when the change is not on screen, a toast says where it was.
// D2-2 P5 (KARAR 1): the history is the one model's, so the newest stroke goes whichever book it was drawn in; the
// other book's movement is dropped first too, its pages are drawn again (kalemDegisti), and when the change shows
// only there, the toast says so.
undoRedo = (redo: boolean): void => {
  if (!this.open) return;
  const o = this.ikiKalem() ? this.oteki() : null;
  this.pen.cancel();
  o?.pen.cancel();
  const gorunum = this.kalemGorunumu();
  const c = redo ? this.servis.penModel.redo(gorunum) : this.servis.penModel.undo(gorunum);
  this.renderTools();
  if (!c) return;
  for (const key of new Set(c.places.map(p => p.key))) this.changed(fileIdOf(key));
  for (const p of c.places) this.relayer(p.key, p.page);
  if (c.places.length && !c.places.some(this.onScreen)) {
    toast(o && c.places.some(o.onScreen) ? dilT(redo ? 'iki.kalem.yineleOteki' : 'iki.kalem.geriAlOteki') : this.whereText(c.places[0], redo));
  }
};

// ---- D2-2 P5: the pen in both books (KARAR 1, 4). Everything here works only with the pen on in both sides'
// flags (B: kapali.kalem false); otherwise exactly as with one reader. ----

// The other side (A ↔ B) once it is built; null with one reader
oteki = (): OkuyucuTaraf | null => {
  const o = this.yonetici?.taraflar[this.s.ad === 'a' ? 'b' : 'a'] as OkuyucuTaraf | undefined;
  return o && o !== this ? o : null;
};

// Both books are open and both may draw
ikiKalem = (): boolean => {
  const o = this.oteki();
  return !!o && o.open && !this.s.kapali?.kalem && !o.s.kapali?.kalem;
};

// The other book's pen is on (its Ctrl+Z works here too)
otekiKalemde = (): boolean => this.ikiKalem() && !!this.oteki()?.penOn;

// The view of a stroke's page: the side showing it decides (this side first), a page shown nowhere: the original
kalemGorunumu = (): ViewOf => {
  const o = this.ikiKalem() ? this.oteki() : null;
  if (!o) return this.yerGorunumu;
  return c => this.pages.some(p => p.pdfSayfa === c.page + 1 && pageKind(p) === 'pdf' && fileKey(p) === c.key) ? this.yerGorunumu(c) : o.yerGorunumu(c);
};

// A stroke's file changed here without going to the device (an eraser drag on its way, a drag given back, a file's
// strokes loaded): the other book draws its pages of that file again now (its kalemDegisti listener)
otekiyeBildir = (fileId: string): void => {
  if (this.ikiKalem()) this.servis.yay('kalemDegisti', { id: fileId, taraf: this.s.ad });
};

// The other side told that a file's strokes changed: its pages here are drawn again, the bar follows
otekiKalemDegisti = (v: { id: string; taraf?: 'a' | 'b' }): void => {
  if (v.taraf === this.s.ad) return;
  for (const m of this.mounted.values()) if (m.pdf?.dosyaId === v.id) m.layer?.();
  this.renderTools();
};

// KARAR 4: this side's movement may start unless the other side is drawing now. A lock the other side keeps
// while it draws nothing (an end that never came) is taken over.
kilitAl = (pointerId: number): boolean => {
  if (cizimKilidi.al(this.s.ad, pointerId)) return true;
  if (this.oteki()?.pen?.isDrawing()) return false;
  const tutan = cizimKilidi.sahibi;
  if (tutan) cizimKilidi.birak(tutan);
  return cizimKilidi.al(this.s.ad, pointerId);
};

// A movement was refused here: told once in a while (not at every touch of the hand)
kilitUyarisi = 0;
otekiCiziyor = (): void => {
  const simdi = performance.now();
  if (simdi - this.kilitUyarisi < 3000) return;
  this.kilitUyarisi = simdi;
  toast(dilT('iki.kalem.otekiCiziyor'));
};

// The other book shows one of this side's PDF files: notes show in both (said when the pen goes on)
ayniDosyaAcik = (): boolean => {
  const o = this.ikiKalem() ? this.oteki() : null;
  if (!o) return false;
  const burada = new Set(this.pages.filter(p => pageKind(p) === 'pdf' && p.dosyaId).map(p => p.dosyaId));
  return o.pages.some(p => pageKind(p) === 'pdf' && !!p.dosyaId && burada.has(p.dosyaId));
};

// Task 4.7b: the tool on #okuyucu (the cursor over the pages, styles.css)
showTool = (): void => {
  const el = this.dom.okuyucu, t = this.toolbar.tool;
  for (const k of ['kalem', 'fosforlu', 'silgi'] as const) el.classList.toggle(`arac-${k}`, this.penOn && t === k);
};

onScreen = (c: Place): boolean => {
  return [...this.mounted.keys()].some(i => {
    const p = this.pages[i];
    return this.isVisible(i) && !!p.pdfSayfa && fileKey(p) === c.key && p.pdfSayfa === c.page + 1;
  });
};

// "Sayfa 12'de geri alındı.": the reader's page number; a file not open now: its PDF page and its name.
// 6.5-3: {sayfa} is the number with the Turkish locative (12'de) in Turkish, the plain number in English
whereText = (c: Place, redo: boolean): string => {
  const i = this.pages.findIndex(p => p.pdfSayfa === c.page + 1 && pageKind(p) === 'pdf' && fileKey(p) === c.key);
  const n = i >= 0 ? i + 1 : c.page + 1, name = i >= 0 ? undefined : this.servis.penFileNames.get(c.key);
  const d = { sayfa: dil() === 'tr' ? locative(n) : String(n), ad: name ?? '' };
  if (name) return dilT(redo ? 'okuyucu.yinelendiDosya' : 'okuyucu.geriAlindiDosya', d);
  return dilT(redo ? 'okuyucu.yinelendi' : 'okuyucu.geriAlindi', d);
};

// Pen mode: the files of the pages on screen get their strokes loaded (once per file);
// until then, and if it fails, the pen doesn't draw on that file's pages.
loadVisibleFiles = (): void => {
  if (!this.penOn) return;
  for (const [i, m] of this.mounted) if (m.pdf && this.isVisible(i)) this.loadFile(m.pdf);
};

// file key → its name (for the undo toast when the file is not open now): servis.penFileNames (A2)

// quiet (task 4.7c): reading mode, the file has Defter notes; it is read for the Apple Pencil's
// pressure (only pdf-lib gives it), its layer then draws from the model. A failure there is not
// told (the page keeps the pdf.js strokes) until the pen is turned on.
loadFile = (p: BookPage, quiet = false): void => {
  const key = fileKey(p);
  if (p.ad) this.servis.penFileNames.set(key, p.ad);
  if (this.servis.penModel.state(key)) {
    if (!quiet) this.tellError(p, key);   // it failed in reading mode: told now, once
    return;
  }
  const my = this.session;
  void this.servis.penModel.ensure(key, async () => new Uint8Array(await getPdf(p.dosyaId!, p.modifiedTime!)), () => this.servis.pendingStore.get(p.dosyaId!)).then(() => {
    if (!this.open || my !== this.session) return;
    if (this.servis.penModel.state(key) === 'hata') {
      if (!quiet || this.penOn) this.tellError(p, key);
    } else {
      for (const m of this.mounted.values()) if (m.pdf && fileKey(m.pdf) === key) m.layer?.();
      this.otekiyeBildir(p.dosyaId!);   // D2-2 P5: the other book draws this file from the model too (the same notes)
      // task 4.8a: a pending record was applied
      const r = this.servis.penModel.restored(key);
      if (r) {
        if (this.servis.restoreTold !== this.session) { this.servis.restoreTold = this.session; toast(dilT('okuyucu.kalemGeriYuklendi')); }
        // made against another version: written again (now against this one, marked baskaSurum)
        if (r.kaynakModifiedTime !== p.modifiedTime) this.servis.saver.changed(p.dosyaId!);
        this.uploadNow([p.dosyaId!]);   // task 4.8b: left from before → tried once now
      }
    }
    this.renderTools();
  });
  this.renderTools();
};

// The file's error, once (takeError)
tellError = (p: BookPage, key: string): void => {
  const err = this.servis.penModel.takeError(key);
  if (err instanceof SessionExpired) { this.closeOkuyucu(); return; }
  if (!err) return;
  console.warn(`Kalem: "${p.ad}" okunamadı.`, err);
  const name = p.ad ?? 'PDF';
  toast(err instanceof PdfYazilamaz
    ? dilT('okuyucu.kalemCalismiyor', { ad: name, neden: err.message })
    : dilT('okuyucu.kalemAcilamadi', { ad: name }));
};

// Moving a topic keeps the already mounted PDF, material and page untouched.
okuyucuYolTasi = (kitapId: string, eski: string, yeni: string): void => {
  topicCache.clear(); this.resolver = null;
  if (this.book?.id === kitapId && this.topic?.klasor === eski) { this.topic.klasor = yeni; this.konumuBul(); }
};
konuSayfaIsiVar = async (kitapId: string, yol: string): Promise<boolean> => {
  if (this.book?.id === kitapId && this.topic?.klasor === yol && this.servis.sayfaIsiDosyalari.size) return true;
  return (await islerKesin()).some(is => is.kitapId === kitapId && is.konu === yol);
};
  private odakla = (): void => {
    this.yonetici.odakla(this.s.ad);
    if (this.s.yanYana() && this.open) this.showPageNumber();
    // D2-1 (KARAR 3.4): touched while zoomed and blurry for want of room → its sharp parts come first now
    if (this.servis.budget.bekliyor(this.s.ad) && this.zoom?.zoomed) { this.keskinlestir = true; this.zoom.settleLater(); }
  };

  constructor(kok: Document | HTMLElement, readonly s: TarafSecenek, private readonly servis: OkuyucuServis) {
    this.dom = okuyucuDom(kok, s.sonek);
    this.servis.tarafKaydet(s.ad, this.servisKancalari());
    this.birak.push(
      servis.abone('dosyaSurumu', v => this.moveVersion(v.id, v.eski, v.yeni)),
      servis.abone('kalemDegisti', this.otekiKalemDegisti),
      servis.abone('dosyaDegisti', this.otekiDosyaDegisti),
    );
  }

  dispose = (): void => {
    this.closeOkuyucu();
    this.dinleyiciler.abort();
    clearTimeout(this.resizeTimer);
    this.icBirak?.();
    this.kitapGozle(false);
    this.dom.okuyucu.removeEventListener('pointerdown', this.odakla, true);
    this.toolbar?.dispose();
    this.temizDugme?.dispose();
    this.sayfaEkleBalon?.dispose();
    this.pen?.dispose();
    for (const f of this.birak.splice(0)) f();
    this.servis.tarafBirak(this.s.ad);
  };

  servisKancalari = (): OkuyucuServisKancalari => ({
  dosyaVar: id => this.pages.some(p => p.dosyaId === id),
  araclariYenile: this.renderTools,
  pendingSnapshot: this.pendingSnapshot,
  kayitYazildi: (id, has) => {
    if (!this.servis.pendingStore.ok) { this.warnStore(); return; }
    if (has) this.servis.pendingIds.add(id); else this.servis.pendingIds.delete(id);
    this.renderTools();
  },
  yukleme: { record: this.uploadSource, done: this.fileUploaded, status: this.uploadStatus },
  foto: this.fotoEkleyiciBaglami,
  yer: () => this.driveLocation(),
  ocrYenilendi: this.temizKayitYenilendi,
  temiz: {
    sahte: () => this.temizSahte,
    boyut: p => { if (!this.content) throw new Error('Okuyucu kapalı.'); return this.content.viewport(p); },   // dil-kontrol: yoksay
    tercih: () => this.temizTercih,
    degisti: this.temizGeldi,
  },
});
}
