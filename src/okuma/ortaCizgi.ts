import { t } from '../dil';
import { ORAN_ADIM, ORAN_ESIT, cizgiDegeri, ikiKitapOrani, ikiKitapOraniAyarla, ilkPay, oranOku, oranSakla, oranSikistir, type IkiKitapDuzeni } from './ikiKitap';
import type { BoyutDinle } from './okuyucuYonetici';

// Two books, slice 2: the line between the two books (D2-0 binding point (a); body: D2-1 P2, KARAR 5 and 11).
// Okuyucu.ts calls ortaCizgiKur(kabuk, yonetici) once, in ikiKitapKur (locked address only), right after the shell
// is bound. Without ?ikiKitap=1 it is never called: no element, class, style or listener.
// - One element on #app (.ik-cizgi, role="separator", tabindex 0), shown only while B is: B shown / hidden and the
//   window reach it through boyutDinle (the shell calls yonetici.yerlesimDegisti → resize → the subscribers).
// - The ratio is A's share (ikiKitap.ts), --ik-oran on #app; styles.css places both halves, the line and the
//   mini library panel (#ikPanel) from it. Read from the device once here, so B and the panel open with it.
// - Drag (pointer capture; mouse, touch, pen): while it lasts only --ik-oran changes. The halves keep the boxes
//   they had (#app.ik-suruk with --ik-oran0 / --ik-g; styles.css clips them to the new split), so no page is laid
//   out or drawn again, not even by book mode's ResizeObserver. On release: one yonetici.yerlesimDegisti (one resize).
// - Double tap / double click: 50 %. Keys while the line has the focus: ← → (top / bottom: ↑ ↓) 5 %, one resize
//   a step. Limits 30 % - 70 %, plus the horizontal pixel floor (a drag past them stops there).

export interface OrtaCizgiKabugu {
  readonly acik: boolean;                 // B on screen
  readonly gecis: boolean;                // B's opening animation running
  readonly kok: HTMLElement | null;       // #readerB (null until B is first built)
  duzen(): IkiKitapDuzeni | null;         // 'yan' left / right, 'ust' top / bottom, null: no room (phone)
  // D2-1 P2 (IkiKitapKabugu has them): the layout class sinif() put on #app (null: B hidden), and ⇄
  readonly yerlesim?: IkiKitapDuzeni | null;
  readonly takasli?: boolean;
}

export interface OrtaCizgiYoneticisi {
  boyutDinle: BoyutDinle;                 // the one resize route (also B shown / hidden)
  yerlesimDegisti(): void;                // after a ratio change on release: one relayout of both sides
  // D2-1 P2 (OkuyucuYonetici has it): the manager's window keydown listener (capture); see the keys below
  keydown?: (e: KeyboardEvent) => void;
}

// Tests only (the defaults are the page's own).
export interface OrtaCizgiSecenek {
  belge?: Document;
  pencere?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  depo?: () => Pick<Storage, 'getItem' | 'setItem'>;
  simdi?: () => number;
  gozlemci?: typeof MutationObserver;
}

const TIK_MS = 300;       // the pill's "click" on a double tap (styles.css ik-hap-tik)

const CIFT_MS = 350;      // two taps within this are a double tap
const CIFT_PX = 24;       // … and this close to each other
const OYNAMA_PX = 4;      // below this a press is a tap, not a drag

interface Surukleme { id: number; bas: number; boy: number; p0: number; oran0: number; oynadi: boolean }

export function ortaCizgiKur(kabuk: OrtaCizgiKabugu, yonetici: OrtaCizgiYoneticisi, s: OrtaCizgiSecenek = {}): () => void {
  const belge = s.belge ?? document;
  const pencere = s.pencere ?? window;
  const depo = s.depo ?? (() => localStorage);
  const simdi = s.simdi ?? (() => performance.now());
  const Gozlemci = s.gozlemci ?? (typeof MutationObserver === 'undefined' ? undefined : MutationObserver);
  const app = belge.getElementById('app');
  if (!app) return () => {};

  const kok = belge.createElement('div');
  kok.className = 'ik-cizgi';
  kok.hidden = true;
  kok.tabIndex = 0;
  kok.setAttribute('role', 'separator');
  kok.setAttribute('aria-label', t('iki.cizgi.etiket'));
  kok.setAttribute('aria-valuemin', '30');
  kok.setAttribute('aria-valuemax', '70');
  // a thin strip along the line and a grip in its middle (≥ 44 px to tap); the element itself lets presses through.
  // The grip is drawn as a pill (its ::before); the box inside it carries only the pill's ‹ › (styles.css)
  const serit = belge.createElement('span'); serit.className = 'ik-cizgi-serit';
  const tutamak = belge.createElement('span'); tutamak.className = 'ik-cizgi-tutamak';
  const hap = belge.createElement('span'); hap.className = 'ik-cizgi-hap';
  serit.setAttribute('aria-hidden', 'true'); tutamak.setAttribute('aria-hidden', 'true'); hap.setAttribute('aria-hidden', 'true');
  tutamak.append(hap);
  kok.append(serit, tutamak);
  app.append(kok);

  let suruk: Surukleme | null = null;
  let sonDokunus: { t: number; x: number; y: number } | null = null;
  let boyutSayisi = 0;   // resizes seen (every yonetici.resize reaches its subscribers): the dev hook's count
  let tikSaati: ReturnType<typeof setTimeout> | undefined;
  // data-tik="1" for a moment on a double tap: the pill's short "click"
  const tikla = (): void => {
    clearTimeout(tikSaati);
    kok.setAttribute('data-tik', '1');
    tikSaati = setTimeout(() => kok.setAttribute('data-tik', '0'), TIK_MS);
  };

  const yerlesim = (): IkiKitapDuzeni | null => (kabuk.acik ? (kabuk.yerlesim !== undefined ? kabuk.yerlesim : kabuk.duzen()) : null);
  const takas = (): boolean => kabuk.takasli ?? false;

  // Only horizontal two-book layout gets the pixel floor; portrait keeps 30-70 %.
  // Read the combined boxes, including on resize, rather than a stale drag size.
  const panelWidth = (): number | undefined => {
    if ((yerlesim() ?? kabuk.duzen()) !== 'yan') return undefined;
    return alan(true).boy || undefined;
  };
  const sikistir = (x: number): number => oranSikistir(x, panelWidth());

  // CSS and the separator's values only; nothing is laid out here.
  const uygula = (x: number): void => {
    const o = ikiKitapOraniAyarla(x, panelWidth());
    kok.setAttribute('aria-valuemin', String(Math.round(sikistir(0) * 100)));
    kok.setAttribute('aria-valuemax', String(Math.round(sikistir(1) * 100)));
    app.style.setProperty('--ik-oran', String(o));
    const { ilk, ikinci } = cizgiDegeri(o, takas());
    kok.setAttribute('aria-valuenow', String(ilk));
    kok.setAttribute('aria-valuetext', yerlesim() === 'ust' ? t('iki.cizgi.degerUst', { ust: ilk, alt: ikinci }) : t('iki.cizgi.degerYan', { sol: ilk, sag: ikinci }));
  };

  // A new ratio, not while dragging: kept on the device and one relayout (none if it stayed the same).
  const degistir = (x: number): void => {
    const o = sikistir(x);
    if (o === ikiKitapOrani()) return;
    uygula(o);
    oranSakla(depo, o);
    yonetici.yerlesimDegisti();
  };

  const surukBitir = (birakildi: boolean): Surukleme | null => {
    const s0 = suruk;
    if (!s0) return null;
    suruk = null;
    app.classList.remove('ik-suruk');
    app.style.removeProperty('--ik-oran0');
    app.style.removeProperty('--ik-g');
    try { if (kok.hasPointerCapture?.(s0.id)) kok.releasePointerCapture(s0.id); } catch { /* already released */ }
    // the halves take their boxes for the new ratio here (class gone), then the one relayout measures them
    if (birakildi && s0.oynadi && ikiKitapOrani() !== s0.oran0) { oranSakla(depo, ikiKitapOrani()); yonetici.yerlesimDegisti(); }
    return s0;
  };

  // A resize is under way (B closed, a rotation …): a drag ends where it is, with no relayout of its own.
  const surukKes = (): void => {
    const s0 = surukBitir(false);
    if (s0?.oynadi && ikiKitapOrani() !== s0.oran0) oranSakla(depo, ikiKitapOrani());
  };

  const yenile = (): void => {
    const d = yerlesim();
    const gorunur = d !== null;
    if (suruk && !gorunur) surukKes();
    if (kok.hidden === gorunur) kok.hidden = !gorunur;
    if (!gorunur) { sonDokunus = null; if (belge.activeElement === kok) kok.blur(); return; }
    kok.setAttribute('aria-orientation', d === 'yan' ? 'vertical' : 'horizontal');
    const ipucu = t(d === 'yan' ? 'iki.cizgi.ipucuYan' : 'iki.cizgi.ipucuUst');
    kok.title = ipucu;
    kok.setAttribute('aria-description', ipucu);
    uygula(ikiKitapOrani());   // ⇄ and the layout change the value text, not the ratio
  };

  const boyut = (): void => {
    boyutSayisi++;
    if (suruk) surukKes();   // this resize lays the pages out once, for the new boxes
    yenile();
  };

  // The two halves together, in the drag's direction (the line moves inside them).
  const alan = (yan: boolean): { bas: number; boy: number } => {
    const kutular = [belge.getElementById('reader'), kabuk.kok].map(e => e?.getBoundingClientRect())
      .filter((r): r is DOMRect => !!r && r.width > 0 && r.height > 0);
    if (!kutular.length) return { bas: 0, boy: 0 };
    const bas = Math.min(...kutular.map(r => (yan ? r.left : r.top)));
    const son = Math.max(...kutular.map(r => (yan ? r.right : r.bottom)));
    return { bas, boy: son - bas };
  };

  const bas = (e: PointerEvent): void => {
    const d = yerlesim();
    if (!d || suruk || kabuk.gecis || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const yan = d === 'yan', a = alan(yan);
    if (a.boy <= 0) return;
    e.preventDefault();
    try { kok.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    suruk = { id: e.pointerId, bas: a.bas, boy: a.boy, p0: yan ? e.clientX : e.clientY, oran0: ikiKitapOrani(), oynadi: false };
    app.style.setProperty('--ik-oran0', String(suruk.oran0));
    app.style.setProperty('--ik-g', `${a.boy}px`);
    app.classList.add('ik-suruk');
  };

  const hareket = (e: PointerEvent): void => {
    if (!suruk || e.pointerId !== suruk.id) return;
    const p = yerlesim() === 'ust' ? e.clientY : e.clientX;
    if (!suruk.oynadi && Math.abs(p - suruk.p0) < OYNAMA_PX) return;
    suruk.oynadi = true;
    sonDokunus = null;
    uygula(ilkPay((p - suruk.bas) / suruk.boy, takas()));   // only --ik-oran: the boxes stay
  };

  const birak = (e: PointerEvent): void => {
    if (!suruk || e.pointerId !== suruk.id) return;
    const tamam = e.type === 'pointerup';
    if (!tamam && suruk.oynadi) uygula(suruk.oran0);   // cancelled (system gesture, lost capture): back where it was
    const s0 = surukBitir(tamam);
    if (!s0 || s0.oynadi || !tamam) return;
    // a tap: the second one soon and near enough is a double tap (a double click too: both are pointer events)
    const an = simdi(), onceki = sonDokunus;
    if (onceki && an - onceki.t <= CIFT_MS && Math.hypot(e.clientX - onceki.x, e.clientY - onceki.y) <= CIFT_PX) {
      sonDokunus = null;
      degistir(ORAN_ESIT);
      tikla();
    } else sonDokunus = { t: an, x: e.clientX, y: e.clientY };
  };

  // no focus from a press (the arrow keys stay the reader's after a drag); Tab still reaches the line
  const fareBas = (e: MouseEvent): void => { e.preventDefault(); };

  // Keys. The manager's window keydown (capture) runs first (a.initOkuyucu, before ikiKitapKur); since D2-2 (9d) it
  // leaves this element's axis keys alone (okuyucuYonetici.ts: the event's target is .ik-cizgi), so ours, added after
  // it, moves the line and nothing turns a page. No listener is moved or added again.
  const tus = (e: KeyboardEvent): void => {
    if (e.target !== kok || kok.hidden || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const d = yerlesim();
    const ileri = d === 'ust' ? 'ArrowDown' : 'ArrowRight', geri = d === 'ust' ? 'ArrowUp' : 'ArrowLeft';
    if (!d || (e.key !== ileri && e.key !== geri)) return;
    e.preventDefault();
    e.stopImmediatePropagation();   // no page turn, no other handler
    if (suruk) return;
    const tk = takas();
    degistir(ilkPay(ilkPay(ikiKitapOrani(), tk) + (e.key === ileri ? ORAN_ADIM : -ORAN_ADIM), tk));
  };
  pencere.addEventListener('keydown', tus, true);

  kok.addEventListener('pointerdown', bas);
  kok.addEventListener('pointermove', hareket);
  kok.addEventListener('pointerup', birak);
  kok.addEventListener('pointercancel', birak);
  kok.addEventListener('lostpointercapture', birak as EventListener);
  kok.addEventListener('mousedown', fareBas);
  const boyutBirak = yonetici.boyutDinle(boyut);
  // ⇄ only toggles a class on #app (no resize comes): the value text follows it here
  let sonTakas = takas();
  const takasGozu = Gozlemci ? new Gozlemci(() => { if (takas() !== sonTakas) { sonTakas = takas(); if (!kok.hidden) uygula(ikiKitapOrani()); } }) : null;
  takasGozu?.observe(app, { attributes: true, attributeFilter: ['class'] });

  uygula(oranOku(depo));
  yenile();

  // development only (not in the build): the e2e reads the ratio and how many resizes came
  const gelistirme = import.meta.env.DEV ? (globalThis as unknown as Record<string, unknown>) : null;
  if (gelistirme) {
    gelistirme.__ortaCizgi = {
      durum: () => ({ oran: ikiKitapOrani(), gorunur: !kok.hidden, yerlesim: yerlesim(), takas: takas(), surukleniyor: !!suruk, boyutSayisi }),
    };
  }

  return () => {
    surukBitir(false);
    clearTimeout(tikSaati);
    boyutBirak();
    takasGozu?.disconnect();
    pencere.removeEventListener('keydown', tus, true);
    kok.removeEventListener('pointerdown', bas);
    kok.removeEventListener('pointermove', hareket);
    kok.removeEventListener('pointerup', birak);
    kok.removeEventListener('pointercancel', birak);
    kok.removeEventListener('lostpointercapture', birak as EventListener);
    kok.removeEventListener('mousedown', fareBas);
    kok.remove();
    app.style.removeProperty('--ik-oran');
    if (gelistirme) delete gelistirme.__ortaCizgi;
  };
}
