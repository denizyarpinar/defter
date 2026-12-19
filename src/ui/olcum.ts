import { ekranMetni, olcumDinle, type Olcum } from '../defter/sureOlcum';
import { kapsamDurumu } from '../drive/auth';
import { sonKok, sonYarimlar } from '../drive/driveLibrary';
import { darZorlaUrl, kisaScope, sahipZorlaYok } from '../drive/kapsam';
import { kalemOlcer, kalemOlcumJson, ozet, toplam } from '../kalem/kalemOlcum';
import { alanDurumu } from './gorunurAlan';
import { copIzi } from './copAkisi';
import { icindekilerIzi } from './icindekilerBaglami';
import { temizIzi } from '../okuma/temizIz';
import { installDokunmaOlcum, type DokunmaKaydedici } from './dokunmaOlcum';
import { dokunmaMetni, dokunmaSatirlari, SON_DOKUNUS } from './dokunmaOzet';
import { installAuthGunlugu } from './authGunluguKutu';
import { t } from '../dil';
import { izlenenButce, type BellekDurumu } from '../okuma/canvasButcesi';
import { yazimDinle, type YazimDurumu, type YazimSonucu } from '../drive/yazimSirasi';
import { okumaKuyruguDinle, okumaKuyruguMetni } from '../drive/okumaKuyrugu';

// Task 5.10g-ek: ?olcum=1 — a small box in the corner with the numbers of the page's position
// (iPad Safari: the screen stayed moved up after the keyboard / photo picker). Only for diagnosis.
// Task 5.10g-ek2: bottom left (at the top it was cut by Safari's bar); the key numbers in the first line.
// Task 6.2e-1: a second box, bottom right: the last time measurement (sureOlcum.ts), "Kopyala" and ×
// (the iPad has no console). It appears only when a measurement ends.
// Task 6.K1: the first lines: active permission (tam/dar), owner, test switches and the token's scope list.
// Task 6.K2b: the library's root (name, source; several roots: how many and the id in use).
// Task 6.H2: the last pen stroke in one line; a third box (bottom right) with the last stroke, the last 50
// together, Kopyala (all 50 as JSON, raw events included) and Sıfırla.
// Task 6.K5a-2: the contents' write queue: listeners, waiting changes, the last events.
// Task 6.4e-2: the clean view: the time from the list on screen to clean handwriting.
// Task 6.S-1a: the pen box has two tabs, Kalem and Dokunma (the touch log: one line per touch, dokunmaOlcum.ts).
// It appears with the first touch; Kopyala / Sıfırla work on the open tab.
// D2-1 (KARAR 3): a third tab, Bellek: the canvas budget (MP / limit, peak) and each side (focused, visible, released,
// zoom); Kopyala gives it as JSON, Sıfırla resets the released counts and the peak. Refreshed every second while open.
// D2-2 P6: a fourth tab, Yazım: every kitap.json / kitaplik.json write through drive/yazimSirasi.ts (its file, the
// wait in the queue, the tries, the result and time, which queue), newest first; the device's reading-record queue in
// the first line. Kopyala gives it as JSON, Sıfırla empties it. Recorded from the start (no box needed), drawn while
// the tab is open. The box's buttons use the language's words (9c); a Bellek line breaks only between its parts (9b).

const n = (x: number | undefined | null) => x == null ? '–' : String(Math.round(x * 10) / 10);

export function installOlcum(): void {
  installAuthGunlugu();
  const kutu = document.createElement('pre');
  kutu.id = 'olcum';
  kutu.setAttribute('aria-hidden', 'true');
  Object.assign(kutu.style, {
    position: 'fixed', left: '4px', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 4px)', zIndex: '10001', margin: '0', padding: '4px 6px',
    font: '10px/1.3 ui-monospace, Menlo, monospace', color: '#fff', background: 'rgba(0, 0, 0, .55)', borderRadius: '4px',
    pointerEvents: 'none', whiteSpace: 'pre', maxWidth: '60vw', overflow: 'hidden'
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.append(kutu);
  let olay = 'açılış', sayac = 0;

  const yaz = () => {
    const de = document.documentElement, vv = window.visualViewport;
    const rect = (sel: string) => {
      const e = document.querySelector<HTMLElement>(sel);
      if (!e || e.hidden) return 'gizli';
      const r = e.getBoundingClientRect();
      return `top ${n(r.top)} h ${n(r.height)}`;
    };
    const app = document.querySelector('#app');
    const cs = app ? getComputedStyle(app) : null;
    const ae = document.activeElement as HTMLElement | null;
    const k = kapsamDurumu();
    const evet = (b: boolean | null) => b === null ? '–' : b ? 'evet' : 'hayır';
    kutu.textContent = [
      `kapsam: ${k.aktif ?? '–'} · sahip: ${evet(k.sahip)} · eski izinler: ${evet(k.dahilEt)}`
        + (darZorlaUrl(location.search) ? ' · ?kapsam=dar' : '') + (sahipZorlaYok(location.search) ? ' · ?sahip=0' : ''),
      `scope: ${k.scopes.map(kisaScope).join(', ') || '–'}`,
      `kök: ${kokSatiri()}`,
      `yarım kitap: ${yarimSatiri()}`,
      `içindekiler: ${icindekilerIzi()}`,
      `çöp: ${copIzi()}`,
      `temiz yazı: ${temizIzi()}`,
      vv ? `vv offsetTop ${n(vv.offsetTop)} · pageTop ${n(vv.pageTop)} · scrollY ${n(scrollY)}` : `vv yok · scrollY ${n(scrollY)}`,
      `olay: ${olay} (#${sayac})`,
      `html.scrollTop ${n(de.scrollTop)} · body.scrollTop ${n(document.body.scrollTop)}`,
      `innerHeight ${n(innerHeight)} · html.clientHeight ${n(de.clientHeight)}`,
      vv ? `vv h ${n(vv.height)} · scale ${n(vv.scale)}` : 'vv yok',
      `#reader ${rect('#reader')}`,
      `#okuyucu ${rect('#okuyucu')}`,
      `#app top ${cs?.top ?? '–'} h ${cs?.height ?? '–'}`,
      `dvh: ${CSS.supports('height', '100dvh') ? 'var' : 'yok'} · 100vh=${n(vhPx())}px`,
      `klavye ${alanDurumu.klavyeAcik ? 'açık' : 'kapalı'} · en büyük vv h ${n(alanDurumu.enBuyukH)}`,
      `ad kutusu: ${adKutusu()}`,
      `düzeltme ${alanDurumu.duzeltme} · sıfırlama ${alanDurumu.sifirlama} · son: ${alanDurumu.sonOlay}`,
      `odak: ${ae ? ae.tagName.toLowerCase() + (ae.id ? '#' + ae.id : '') : '–'}`,
      `kalem: ${ozet(kalemOlcer?.son())}`,
    ].join('\n');
  };
  const olaydan = (ad: string) => () => { olay = ad; sayac++; yaz(); setTimeout(yaz, 450); setTimeout(yaz, 900); };
  const vv = window.visualViewport;
  vv?.addEventListener('resize', olaydan('vv resize'));
  vv?.addEventListener('scroll', olaydan('vv scroll'));
  addEventListener('resize', olaydan('resize'));
  addEventListener('pageshow', olaydan('pageshow'));
  addEventListener('scroll', olaydan('scroll'));
  document.addEventListener('focusin', olaydan('focusin'));
  document.addEventListener('focusout', olaydan('focusout'));
  document.addEventListener('change', e => { if ((e.target as HTMLInputElement | null)?.type === 'file') olaydan('dosya seçildi')(); }, true);
  setInterval(yaz, 1000);   // also what changes without an event
  setInterval(() => { if (kalemKutu?.sekme === 'bellek' && !kalemKutu.kucuk) kalemKutusuGoster(); }, 1000);   // D2-1
  yaz();
  olcumDinle(sonOlcumGoster);
  kalemOlcer?.dinle(() => { kalemKutusuGoster(); yaz(); });
  dokunma = installDokunmaOlcum(kalemKutusuGoster);
  // D2-2 P6: the writes and the reading-record queue, kept from now on; the open Yazım tab follows them
  const yazimCiz = () => { if (kalemKutu?.sekme === 'yazim' && !kalemKutu.kucuk) kalemKutusuGoster(); };
  yazimDinle(d => { yazimGunlugu.ekle(d); yazimCiz(); });
  okumaKuyruguDinle(d => { yazimGunlugu.okumaKuyrugu = okumaKuyruguMetni(d); yazimCiz(); });
}

let dokunma: DokunmaKaydedici | null = null;

type Sekme = 'kalem' | 'dokunma' | 'bellek' | 'yazim';
let kalemKutu: { kok: HTMLDivElement; metin: HTMLPreElement; not: HTMLSpanElement; kucuk: boolean; sekme: Sekme; sekmeler: Record<Sekme, HTMLButtonElement> } | null = null;

// Bottom right, above the page slider (at the top it covered "Kalemi kapat"); "–" folds it to its bar
function kalemKutusuGoster(): void {
  const o = kalemOlcer;
  if (!o) return;
  const d = dokunma;
  if (!kalemKutu) {
    const kok = document.createElement('div');
    kok.id = 'olcumKalem';
    Object.assign(kok.style, {
      position: 'fixed', right: '4px', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 60px)', zIndex: '10001',
      width: 'min(420px, calc(100vw - 8px))', boxSizing: 'border-box',
      font: '11px/1.35 ui-monospace, Menlo, monospace', color: '#fff', background: 'rgba(0, 0, 0, .82)', borderRadius: '6px', padding: '6px'
    } satisfies Partial<CSSStyleDeclaration>);
    const bar = document.createElement('div');
    // D2-1: may wrap on a narrow screen (three tabs); where it fits it looks as before
    Object.assign(bar.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' } satisfies Partial<CSSStyleDeclaration>);
    // 9c: the words of the chosen language (the box's own keys added at the D2-2 merge)
    const kalemSekme = olcumDugmesi(t('okuyucu.kalem'), t('okuyucu.kalem'));
    const dokunmaSekme = olcumDugmesi(t('olcum.dokunma'), t('olcum.dokunmaGunlugu'));
    const bellekSekme = olcumDugmesi(t('olcum.bellek.baslik'), t('olcum.bellek.baslik'));
    const yazimSekme = olcumDugmesi(t('olcum.yazim.baslik'), t('olcum.yazim.baslik'));
    const not = document.createElement('span');
    Object.assign(not.style, { opacity: '.85', flex: '1', textAlign: 'right' } satisfies Partial<CSSStyleDeclaration>);
    const kopyala = olcumDugmesi(t('olcum.kopyala'), t('olcum.kopyala'));
    const sifirla = olcumDugmesi(t('sayfaZoom.sifirla'), t('sayfaZoom.sifirla'));
    const katla = olcumDugmesi('–', t('olcum.kucult'));
    const metin = document.createElement('pre');
    Object.assign(metin.style, { margin: '4px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '30vh', overflow: 'auto', userSelect: 'text', webkitUserSelect: 'text' } satisfies Partial<CSSStyleDeclaration>);
    bar.append(kalemSekme, dokunmaSekme, bellekSekme, yazimSekme, not, kopyala, sifirla, katla);
    kok.append(bar, metin);
    // the reader under it never sees these taps (no stroke, no page turn)
    for (const t of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'wheel']) {
      kok.addEventListener(t, e => e.stopPropagation());
    }
    const k = { kok, metin, not, kucuk: false as boolean, sekme: 'dokunma' as Sekme, sekmeler: { kalem: kalemSekme, dokunma: dokunmaSekme, bellek: bellekSekme, yazim: yazimSekme } };
    kalemKutu = k;
    kalemSekme.onclick = () => { k.sekme = 'kalem'; not.textContent = ''; kalemKutusuGoster(); };
    dokunmaSekme.onclick = () => { k.sekme = 'dokunma'; not.textContent = ''; kalemKutusuGoster(); };
    bellekSekme.onclick = () => { k.sekme = 'bellek'; not.textContent = ''; kalemKutusuGoster(); };
    yazimSekme.onclick = () => { k.sekme = 'yazim'; not.textContent = ''; kalemKutusuGoster(); };
    kopyala.onclick = () => void kopyalaMetin(metin, not, k.sekme === 'kalem' ? kalemOlcumJson(o.kayitlar()) : k.sekme === 'bellek' ? bellekJson(izlenenButce()?.durum() ?? null)
      : k.sekme === 'yazim' ? yazimGunlugu.json() : dokunmaMetni(d?.olaylar() ?? []));
    sifirla.onclick = () => {
      if (k.sekme === 'kalem') o.sifirla(); else if (k.sekme === 'bellek') izlenenButce()?.sayaclariSifirla(); else if (k.sekme === 'yazim') yazimGunlugu.sifirla(); else d?.sifirla();
      not.textContent = t('olcum.sifirlandi');
      kalemKutusuGoster();
    };
    katla.onclick = () => { k.kucuk = !k.kucuk; katla.textContent = k.kucuk ? '+' : '–'; metin.hidden = k.kucuk; };
    document.body.append(kok);
  }
  const k = kalemKutu;
  for (const s of ['kalem', 'dokunma', 'bellek', 'yazim'] as const) k.sekmeler[s].style.opacity = k.sekme === s ? '1' : '.5';
  if (k.sekme === 'bellek') {
    parcaliYaz(k.metin, bellekMetni(izlenenButce()?.durum() ?? null));
  } else if (k.sekme === 'yazim') {
    parcaliYaz(k.metin, yazimGunlugu.metin());
  } else if (k.sekme === 'kalem') {
    const ks = o.kayitlar();
    k.metin.textContent = ks.length ? `son: ${ozet(ks[ks.length - 1])}\n${toplam(ks)}` : t('olcum.kalem.bos');
  } else {
    const satirlar = dokunmaSatirlari(d?.olaylar() ?? []);
    k.metin.textContent = satirlar.length ? `${t('olcum.dokunma.son', { n: SON_DOKUNUS })}\n${satirlar.join('\n')}` : t('olcum.dokunma.bos');
  }
}

// D2-1: the Bellek tab's text (keys of D2-0, t()); MP with one decimal, the limit ∞ on a desktop (no total)
const mp = (px: number) => Number.isFinite(px) ? String(Math.round(px / 100_000) / 10) : '∞';

export function bellekMetni(d: BellekDurumu | null): string {
  if (!d) return `${t('olcum.bellek.tuval')}: –`;
  const satirlar = [`${t('olcum.bellek.tuval')}: ${d.tuval} · ${t('olcum.bellek.toplam', { mp: mp(d.px), tavan: mp(d.tavan) })} · ↑ ${mp(d.tepe)} MP`];
  for (const s of d.taraflar) {
    const ad = s.taraf === 'kitaplik' ? t('iki.kitaplik') : s.taraf.toUpperCase();
    satirlar.push([
      `${t('olcum.bellek.taraf')} ${ad}${s.odakta ? ` (${t('olcum.bellek.odakta')})` : ''}`,
      `${t('olcum.bellek.tuval')} ${s.tuval} · ${mp(s.px)} MP`,
      `${t('olcum.bellek.gorunur')} ${s.gorunur}`,
      `${t('olcum.bellek.birakilan')} ${s.birakilan.ana + s.birakilan.detay}${s.bekliyor ? ' …' : ''}`,
      `${t('olcum.bellek.yakinlik')} ${s.yakinlik == null ? '–' : `${Math.round(s.yakinlik * 100)} %`}`,
    ].join(' · '));
  }
  return satirlar.join('\n');
}

// Kopyala on the Bellek tab: the whole state (Infinity → null in JSON: no total on a desktop)
export function bellekJson(d: BellekDurumu | null): string {
  return JSON.stringify(d, null, 1);
}

// 9b: the text stays the same, but each " · " part of a line is kept on one line ("Yakınlık 200 %" never breaks
// before its "%"); a narrow box breaks only between the parts.
function parcaliYaz(pre: HTMLPreElement, metin: string): void {
  if (pre.textContent === metin && pre.firstElementChild) return;
  const parca = (x: string) => { const s = document.createElement('span'); s.style.whiteSpace = 'nowrap'; s.textContent = x; return s; };
  pre.replaceChildren(...metin.split('\n').flatMap((satir, i) => [
    ...(i ? [document.createTextNode('\n')] : []),
    ...satir.split(' · ').flatMap((x, j) => j ? [document.createTextNode(' · '), parca(x)] : [parca(x)]),
  ]));
}

// ---- D2-2 P6: the Yazım tab ----

// One write job, from its steps (drive/yazimSirasi.ts YazimDurumu). A file's jobs never overlap in one tab, so a
// step belongs to that file's oldest job not done yet ('basladi': the oldest still waiting).
export interface YazimKaydi {
  no: number;
  dosya: string;                         // the Drive file id
  ad?: string;                           // "<book>/kitap.json", "kitaplik.json"
  sira?: 'sekmeler' | 'sekme';
  istendi: number;                       // Date.now() the job was asked for
  sirada: boolean;                       // it had to wait in the queue
  basladi: boolean;
  bekleme?: number;                      // ms in the queue
  deneme: number;                        // tries so far (D08: up to 3)
  sonuc?: YazimSonucu;
  sure?: number;                         // ms the job took
  hata?: string;
}

const YAZIM_EN_COK = 50;

export class YazimGunlugu {
  kayitlar: YazimKaydi[] = [];
  okumaKuyrugu: string | null = null;    // the reading-record queue's last state (okumaKuyrugu.ts), its own words
  private no = 0;

  ekle(d: YazimDurumu): void {
    const acik = this.kayitlar.filter(k => k.dosya === d.dosya && !k.sonuc);
    let k: YazimKaydi | undefined;
    if (d.asama === 'sirada') k = undefined;
    else if (d.asama === 'basladi') k = acik.find(x => !x.basladi);
    else k = acik.find(x => x.basladi) ?? acik[0];
    if (!k) {
      k = { no: ++this.no, dosya: d.dosya, istendi: d.zaman, sirada: d.asama === 'sirada', basladi: false, deneme: 0 };
      this.kayitlar.push(k);
      if (this.kayitlar.length > YAZIM_EN_COK) this.kayitlar.splice(0, this.kayitlar.length - YAZIM_EN_COK);
    }
    if (d.ad) k.ad = d.ad;
    if (d.sira) k.sira = d.sira;
    if (d.asama === 'basladi') {
      k.basladi = true;
      k.bekleme = d.bekleme ?? 0;
      k.istendi = d.zaman - k.bekleme;
      k.deneme = Math.max(k.deneme, 1);
    } else if (d.asama === 'deneme') {
      k.basladi = true;
      k.deneme = d.deneme ?? k.deneme + 1;
    } else if (d.asama === 'bitti') {
      k.basladi = true;
      k.sonuc = d.sonuc ?? 'hata';
      k.deneme = d.deneme ?? Math.max(k.deneme, 1);
      if (d.sure !== undefined) k.sure = d.sure;
      if (d.hata) k.hata = d.hata;
    }
  }

  sifirla(): void { this.kayitlar = []; this.okumaKuyrugu = null; }

  // newest first; a job still waiting / going shows that instead of a result
  metin(): string {
    const ms = (x: number | undefined) => x === undefined ? '–' : `${Math.round(x)} ms`;
    const satirlar = [`${t('olcum.yazim.baslik')}: ${this.kayitlar.length}${this.okumaKuyrugu ? ` · ${this.okumaKuyrugu}` : ''}`];
    if (!this.kayitlar.length) satirlar.push(t('olcum.yazim.bos'));
    for (const k of [...this.kayitlar].reverse()) {
      const sonuc = k.sonuc ? t(`olcum.yazim.sonuc.${k.sonuc}`) : k.basladi ? '…' : t('olcum.yazim.sirada');
      satirlar.push([
        `#${k.no} ${t('olcum.yazim.dosya')} ${k.ad ?? k.dosya}`,
        `${t('olcum.yazim.bekleme')} ${k.basladi ? ms(k.bekleme) : t('olcum.yazim.sirada')}`,
        `${t('olcum.yazim.deneme')} ${k.deneme || '–'}`,
        `${t('olcum.yazim.sonuc')} ${sonuc}`,
        `${t('olcum.yazim.sure')} ${ms(k.sure)}`,
        ...(k.sira ? [t(k.sira === 'sekmeler' ? 'olcum.yazim.siraSekmeler' : 'olcum.yazim.siraSekme')] : []),
        ...(k.hata ? [k.hata] : []),
      ].join(' · '));
    }
    return satirlar.join('\n');
  }

  // Kopyala: every job as it is (no token: file ids and names only)
  json(): string {
    return JSON.stringify({ okumaKuyrugu: this.okumaKuyrugu, kayitlar: this.kayitlar }, null, 1);
  }
}

export const yazimGunlugu = new YazimGunlugu();

function olcumDugmesi(yazi: string, etiket: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = yazi;
  b.setAttribute('aria-label', etiket);
  Object.assign(b.style, { font: 'inherit', color: '#000', background: '#fff', border: '0', borderRadius: '4px', padding: '4px 10px', minHeight: '32px' } satisfies Partial<CSSStyleDeclaration>);
  return b;
}

let sonKutu: { kok: HTMLDivElement; metin: HTMLPreElement; not: HTMLSpanElement } | null = null;

function sonOlcumKutusu(): NonNullable<typeof sonKutu> {
  if (sonKutu) return sonKutu;
  const kok = document.createElement('div');
  kok.id = 'olcumSon';
  Object.assign(kok.style, {
    position: 'fixed', right: '4px', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 4px)', zIndex: '10001',
    width: 'min(560px, calc(100vw - 8px))', maxHeight: '60vh', display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
    font: '11px/1.35 ui-monospace, Menlo, monospace', color: '#fff', background: 'rgba(0, 0, 0, .82)', borderRadius: '6px', padding: '6px'
  } satisfies Partial<CSSStyleDeclaration>);
  const bar = document.createElement('div');
  Object.assign(bar.style, { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' } satisfies Partial<CSSStyleDeclaration>);
  const baslik = document.createElement('strong');
  baslik.textContent = t('olcum.sonOlcum');
  baslik.style.flex = '1';
  const not = document.createElement('span');
  not.style.opacity = '.85';
  const kopyala = olcumDugmesi(t('olcum.kopyala'), t('olcum.kopyala'));
  const kapat = olcumDugmesi('×', t('genel.kapat'));
  const metin = document.createElement('pre');
  Object.assign(metin.style, { margin: '0', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text', webkitUserSelect: 'text' } satisfies Partial<CSSStyleDeclaration>);
  bar.append(baslik, not, kopyala, kapat);
  kok.append(bar, metin);
  // the reader under it never sees these taps (it must not close or turn a page)
  for (const t of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'wheel']) {
    kok.addEventListener(t, e => e.stopPropagation());
  }
  kopyala.onclick = () => void kopyalaMetin(metin, not);
  kapat.onclick = () => { kok.hidden = true; };
  document.body.append(kok);
  sonKutu = { kok, metin, not };
  return sonKutu;
}

function sonOlcumGoster(o: Olcum): void {
  const k = sonOlcumKutusu();
  k.metin.textContent = ekranMetni(o);
  k.not.textContent = '';
  k.kok.hidden = false;
  // a narrow screen: above the numbers box (bottom left) instead of over it
  const eski = document.getElementById('olcum')?.getBoundingClientRect();
  const yeni = k.kok.getBoundingClientRect();
  const ust = eski && eski.right > yeni.left ? Math.ceil(eski.height) + 8 : 0;
  k.kok.style.bottom = `calc(env(safe-area-inset-bottom, 0px) + ${4 + ust}px)`;
  k.kok.style.maxHeight = `min(60vh, calc(100% - ${ust + 16}px))`;
}

// navigator.clipboard; no clipboard or it refuses → the text is selected, to copy by hand.
// yazi: what to copy when it isn't the box's text (then it is put into the box to be selected).
async function kopyalaMetin(metin: HTMLPreElement, not: HTMLSpanElement, yazi = metin.textContent ?? ''): Promise<void> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('pano yok');
    await navigator.clipboard.writeText(yazi);
    not.textContent = t('olcum.kopyalandi');
  } catch {
    metin.hidden = false;
    if (metin.textContent !== yazi) metin.textContent = yazi;
    const r = document.createRange();
    r.selectNodeContents(metin);
    const s = getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
    not.textContent = t('olcum.kopyalanamadi');
  }
}

function kokSatiri(): string {
  const k = sonKok();
  if (!k) return '–';
  if (k.tur === 'yok') return 'yok';
  if (k.tur === 'cokKok') return `${k.kok.name} (defterKok) · ${k.kokler.length} kök · id ${k.kok.id}`
    + (k.eksik.length ? ` · eksik: ${k.eksik.join(', ')}` : '');
  return `${k.kok.name} (${k.kaynak})` + (k.tur === 'yarim' ? ` · yarım, eksik: ${k.eksik.join(', ')}` : '');
}

// the half made book folders the library skipped (6.K4b-2)
function yarimSatiri(): string {
  const y = sonYarimlar();
  if (!y) return '–';
  return [String(y.length), ...y.map(k => `${k.ad} (${k.neden}, id ${k.id})`)].join(' · ');
}

// the file panel's name box: its real font size (iOS zooms into fields under 16px) and where it is
function adKutusu(): string {
  const e = document.querySelector<HTMLInputElement>('#dosyaPanel .dp-ad input');
  if (!e) return 'yok';
  const r = e.getBoundingClientRect();
  return `font ${getComputedStyle(e).fontSize} · top ${n(r.top)}${document.activeElement === e ? ' · odakta' : ''}`;
}

let vhOlcer: HTMLDivElement | null = null;
function vhPx(): number {
  if (!vhOlcer) {
    vhOlcer = document.createElement('div');
    vhOlcer.style.cssText = 'position:fixed;left:-10px;top:0;width:1px;height:100vh;visibility:hidden;pointer-events:none';
    document.body.append(vhOlcer);
  }
  return vhOlcer.getBoundingClientRect().height;
}
