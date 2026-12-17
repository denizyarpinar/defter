import { t } from '../dil';
import { gunOnce } from '../dil/bicim';
import type { Book, ChapterStatus, SourceType } from '../model/types';
import { bookUnits, topicCount, usesUnits } from '../model/units';
import { cycleStatus, resumeOf, type Resume } from '../okuma/okumaDurumu';
import { icindekilerDugmesi, isOkuyucuOpen } from '../okuma/Okuyucu';
import { isDark } from '../scene/units';
import { esc } from './dom';
import { kitapligindan } from './sahip';
import { measureContents } from './icindekilerOlcum';
import type { ContentsPage } from './icindekilerSayfalama';

// Open book on the desk (2D overlay): title + measured contents pages.
// PDF pages belong to the separate full-screen reader, never to this page list.
const PAGE_AR = 1.4142;   // A4, same as a PDF page
const ICON: Record<SourceType, string> = {
  pdf: '<svg viewBox="0 0 16 16"><path d="M4 1h6l3 3v11H4z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10 1v3h3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  defter: '<svg viewBox="0 0 16 16"><rect x="3" y="1.5" width="10" height="13" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 5h5M5.5 8h5M5.5 11h3" stroke="currentColor" stroke-width="1.2"/></svg>',
  claude: '<svg viewBox="0 0 16 16"><path d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  link: '<svg viewBox="0 0 16 16"><path d="M6.5 9.5l3-3M7 4.5l1.5-1.5a2.8 2.8 0 0 1 4 4L11 8.5M9 11.5L7.5 13a2.8 2.8 0 0 1-4-4L5 7.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>'
};
const SRC_LABEL: Record<SourceType, string> = { pdf: 'PDF', get defter() { return t('kaynak.defter'); }, claude: 'Claude', link: 'Link' };
// Labels are read in the chosen language when shown; the full-screen reader uses this too.
export const ST: Record<ChapterStatus, [cls: string, label: string]> = {
  get okunmadi(): [string, string] { return ['todo', t('durum.okunmadi')]; },
  get okunuyor(): [string, string] { return ['reading', t('durum.okunuyor')]; },
  get okundu(): [string, string] { return ['read', t('durum.okundu')]; },
  get calisildi(): [string, string] { return ['done', t('durum.calisildi')]; },
  get tekrar(): [string, string] { return ['review', t('durum.tekrar')]; }
};
export interface ReaderContext {
  shelfName: string | null;     // null = "Yeni gelenler"
  daysSinceOpened: number | null;
  owner: string | null;         // null = sample library
}
function el(tag: string, cls: string, parent?: HTMLElement, html?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}
function lastOpenedText(d: number | null): string {
  if (d === null) return t('masa.ilkKez');
  return gunOnce(d);
}
function coverFace(b: Book): HTMLElement {
  const f = el('div', 'coverface');
  f.style.setProperty('--bookc', b.kapak.renk);
  const leather = b.kapak.stil === 'deri';
  f.style.color = leather ? '#e6c77f' : (isDark(b.kapak.renk) ? '#f6ecd8' : '#2a231d');
  f.innerHTML = `<div class="cs">${esc(b.ders)}</div><div class="rule"></div><div class="ct">${esc(b.baslik)}</div><div class="rule"></div><div class="cs">${esc(b.kod)}</div>`;
  return f;
}

export interface IcindekilerSecenek {
  sonek: '' | 'B';
  boyut(): { w: number; h: number };
}

// The desk book's state is per instance. Construction is DOM-free; listeners still bind in initReader.
export class IcindekilerKitabi {
  constructor(private readonly kok: Document | HTMLElement, private readonly s: IcindekilerSecenek) {}

  private $<T extends HTMLElement>(selector: string): T {
    if (selector.startsWith('#')) {
      const id = selector.slice(1) + this.s.sonek;
      if (this.kok.nodeType !== 9 && (this.kok as HTMLElement).id === id) return this.kok as T;
      return this.kok.querySelector<T>('#' + id)!;
    }
    return this.$('#reader').querySelector<T>(selector)!;
  }
  private book: Book | null = null;
  private okuyucuAcik = (): boolean => this.s.sonek === 'B' ? !this.$('#okuyucu').hidden : isOkuyucuOpen();
  keydown = (e: KeyboardEvent): void => {
    if (!this.book || this.okuyucuAcik()) return;
    if (e.key === 'Escape') { e.stopPropagation(); this.onClose(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault(); this.flipTo(this.idx + (e.key === 'ArrowRight' ? 1 : -1) * this.pageStep());
    }
  };

  hideContents(): void {
    ++this.layoutTicket; cancelAnimationFrame(this.layoutFrame); this.stopMotion();
    this.book = null; this.opening = false; this.swipe = null;
    this.$('#spread').replaceChildren();
  }

  private ctx: ReaderContext = { shelfName: null, daysSinceOpened: null, owner: null };

  private idx = 0;

  private pw = 0;

  private single = false;

  private busy = false;

  private onClose: () => void = () => {};

  private onChapter: (unit: number, topic: number, resume?: Resume) => void = () => {};

  private onEdit: () => void = () => {};

  private contents: ContentsPage[] = [[]];

  private anchor: string | null = null;

  private layoutTicket = 0;

  private layoutFrame = 0;

  private turnTimer = 0;

  private opening = false;

  private measuredSize = '';

  private swipe: { x: number; y: number } | null = null;

  private motionTimers = new Set<number>();

  private pageCount = () => 1 + this.contents.length;

  private pageStep = () => this.single ? 1 : 2;

  private spreadStart = (i: number) => this.single ? i : i - i % 2;

  private readonly unlisten: (() => void)[] = [];
  private readonly deferredTimers = new Set<number>();
  private readonly animationFrames = new Set<number>();

  private listen<E extends Event>(target: EventTarget, name: string, listener: (event: E) => void): void {
    const handler = listener as EventListener;
    target.addEventListener(name, handler);
    this.unlisten.push(() => target.removeEventListener(name, handler));
  }

  // chapter indices match bookUnits; edit opens the full-screen contents editor without a topic.
  initReader(close: () => void, chapter: (unit: number, topic: number, resume?: Resume) => void, edit: () => void): void {
    this.onClose = close;
    this.onChapter = chapter;
    this.onEdit = edit;
    this.listen(this.$('#rClose'), 'click', this.s.sonek === 'B' ? this.onClose : this.closeReader);
    this.listen(this.$('#prev'), 'click', () => this.flipTo(this.idx - this.pageStep()));
    this.listen(this.$('#next'), 'click', () => this.flipTo(this.idx + this.pageStep()));
    if (this.s.sonek !== 'B') this.listen<KeyboardEvent>(window, 'keydown', e => {
      if (!this.book || isOkuyucuOpen()) return;   // the full-screen reader is on top
      if (e.key === 'Escape') this.closeReader();
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.flipTo(this.idx + (e.key === 'ArrowRight' ? 1 : -1) * this.pageStep());
      }
    });
    this.listen(window, 'resize', this.requestLayout);
    this.listen(window, 'orientationchange', this.requestLayout);
    this.listen(document.fonts, 'loadingdone', this.requestLayout);
    const resize = new ResizeObserver(() => {
      if (this.book && this.layoutSize() !== this.measuredSize) this.requestLayout();
    });
    for (const selector of ['#reader', '.r-top', '.r-bottom']) resize.observe(this.$(selector));
    this.unlisten.push(() => resize.disconnect());
    // Swipe left/right to turn the page (as in the prototype).
    this.listen<PointerEvent>(this.$('#spreadWrap'), 'pointerdown', e => { this.swipe = { x: e.clientX, y: e.clientY }; });
    this.listen<PointerEvent>(window, 'pointerup', e => {
      if (!this.swipe || !this.book || this.okuyucuAcik()) { this.swipe = null; return; }
      const dx = e.clientX - this.swipe.x, dy = e.clientY - this.swipe.y;
      this.swipe = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) this.flipTo(this.idx + (dx < 0 ? 1 : -1) * this.pageStep());
    });
  }

  dispose(): void {
    this.unlisten.splice(0).forEach(remove => remove());
    ++this.layoutTicket;
    cancelAnimationFrame(this.layoutFrame);
    this.animationFrames.forEach(cancelAnimationFrame);
    this.animationFrames.clear();
    clearTimeout(this.turnTimer);
    this.motionTimers.forEach(clearTimeout);
    this.motionTimers.clear();
    this.deferredTimers.forEach(clearTimeout);
    this.deferredTimers.clear();
    this.book = null;
    this.swipe = null;
    this.opening = false;
    this.busy = false;
  }

  // These callbacks used to be untracked. Keep their scheduling, but allow dispose to cancel them.
  private defer(fn: () => void): void {
    const timer = window.setTimeout(() => { this.deferredTimers.delete(timer); fn(); }, 320);
    this.deferredTimers.add(timer);
  }

  private animate(fn: () => void): void {
    const frame = requestAnimationFrame(() => { this.animationFrames.delete(frame); fn(); });
    this.animationFrames.add(frame);
  }

  isReaderOpen = () => this.book !== null;

  refreshReader(): void {
    this.requestLayout();
  }

  private layoutSize(): string {
    const { w, h } = this.s.boyut();
    return `${w}:${h}:${this.$('.r-top').offsetHeight}:${this.$('.r-bottom').offsetHeight}`;
  }

  private requestLayout = (): void => {
    if (!this.book) return;
    const ticket = ++this.layoutTicket;
    cancelAnimationFrame(this.layoutFrame);
    void document.fonts.ready.then(() => {
      if (!this.book || ticket !== this.layoutTicket) return;
      this.layoutFrame = requestAnimationFrame(() => {
        if (!this.book || ticket !== this.layoutTicket) return;
        this.renderAll();
        if (this.opening) { this.opening = false; this.animateCover(this.book); }
      });
    });
  };

  private later(fn: () => void, ms: number): void {
    const timer = window.setTimeout(() => { this.motionTimers.delete(timer); fn(); }, ms);
    this.motionTimers.add(timer);
  }

  private stopMotion(): void {
    clearTimeout(this.turnTimer);
    this.motionTimers.forEach(clearTimeout);
    this.motionTimers.clear();
    this.busy = false;
    const spread = this.$('#spread');
    spread.querySelectorAll('.leaf, .single-turn').forEach(e => e.remove());
    spread.classList.remove('closed');
    spread.style.transition = 'none';
    spread.style.transform = '';
    void spread.offsetWidth; // cancel an interrupted cover translation without another animation
    spread.style.transition = '';
  }

  private measure(): void {
    const r = this.$('#reader');
    const topH = r.querySelector<HTMLElement>('.r-top')!.offsetHeight;
    const botH = r.querySelector<HTMLElement>('.r-bottom')!.offsetHeight;
    const { w: vw, h: vh } = this.s.boyut();   // not innerWidth: wrong on a browser-zoomed iPad
    const avH = vh - topH - botH - 34;
    this.single = vw < 760;
    const w = this.single ? Math.min(vw - 40, avH / PAGE_AR) : Math.min((vw - 60) / 2, avH / PAGE_AR);
    this.pw = Math.max(140, Math.floor(w));
    const spread = this.$('#spread');
    spread.style.width = (this.single ? this.pw : this.pw * 2) + 'px';
    spread.style.height = Math.round(this.pw * PAGE_AR) + 'px';
    spread.classList.toggle('single', this.single);
    spread.style.setProperty('--bookc', this.book!.kapak.renk);
    this.measuredSize = this.layoutSize();
  }

  private slot(side: 'l' | 'r'): HTMLElement {
    const spread = this.$('#spread');
    let s = spread.querySelector<HTMLElement>('.slot.' + side);
    if (!s) s = el('div', 'slot ' + side, spread);
    s.style.width = this.pw + 'px';
    s.style.left = (side === 'r' && !this.single ? this.pw : 0) + 'px';
    return s;
  }

  private fill(side: 'l' | 'r', i: number): void {
    const s = this.slot(side);
    s.replaceChildren(this.renderPage(i, side));
  }

  private renderAll(): void {
    this.stopMotion();
    this.$('#reader').classList.add('show');
    this.measure();
    const units = bookUnits(this.book!);
    const all: ContentsPage = units.map((u, unit) => ({ unit, start: 0, end: u.konular.length, continued: false }));
    // The probes share the real page's containing width (cqw fonts and padding included).
    const probe = el('div', 'toc-measure', this.$('#reader'));
    probe.setAttribute('aria-hidden', 'true');
    probe.inert = true;
    probe.style.width = this.pw + 'px';
    probe.style.height = Math.round(this.pw * PAGE_AR) + 'px';
    try {
      const first = this.renderPage(1, 'r', all);
      const next = this.renderPage(2, 'l', all.map(p => ({ ...p, continued: true })));
      probe.append(first, next);
      this.contents = measureContents(first, next);
    } finally {
      probe.remove();
    }
    if (this.anchor) {
      const page = this.contents.findIndex(parts => parts.some(p =>
        units[p.unit].konular.slice(p.start, p.end).some((_, t) => this.topicAnchor(p.unit, p.start + t) === this.anchor)));
      if (page >= 0) this.idx = page + 1;
    }
    this.idx = this.spreadStart(Math.max(0, Math.min(this.idx, this.pageCount() - 1)));
    this.drawSlots();
  }

  private topicAnchor(unit: number, topic: number): string {
    const t = bookUnits(this.book!)[unit]?.konular[topic];
    return t?.klasor || `${unit}:${topic}:${t?.baslik ?? ''}`;
  }

  private drawSlots(): void {
    this.$('#spread').querySelectorAll('.slot').forEach(s => s.remove());
    if (this.single) this.fill('l', this.idx);
    else { this.fill('l', this.idx); this.fill('r', this.idx + 1); }
    this.updateChrome();
  }

  private updateChrome(): void {
    const n = this.pageCount(), b = this.book!;
    const a = this.idx + 1, z = Math.min(n, this.idx + (this.single ? 1 : 2));
    this.$('#pno').textContent = this.single || a === z ? t('masa.sayfaNo', { a, n }) : t('masa.sayfaAraligi', { a, z, n });
    const size = usesUnits(b)
      ? `${t('masa.uniteSayisi', { n: b.uniteler.length })} · ${t('masa.konuSayisi', { n: topicCount(b) })}`
      : t('masa.bolumSayisi', { n: b.bolumler.length });
    this.$('#rChap').textContent = [b.ders, size].filter(Boolean).join(' · ');
    (this.$('#prev') as HTMLButtonElement).disabled = this.idx === 0;
    (this.$('#next') as HTMLButtonElement).disabled = this.idx + (this.single ? 1 : 2) >= n;
    // Keep the existing footer height/book size when a single spread needs no controls.
    this.$('.r-bottom').classList.toggle('no-turn', !this.single && n <= 2);
    const first = this.idx > 0 ? this.contents[this.idx - 1]?.find(p => p.end > p.start) : undefined;
    this.anchor = first ? this.topicAnchor(first.unit, first.start) : null;
  }

  private contentsHtml(parts: ContentsPage, continuation: boolean): string {
    const b = this.book!;
    const resume = resumeOf(b);
    const duzenle = this.s.sonek !== 'B' && icindekilerDugmesi(b).goster
      ? `<button type="button" class="tocedit" data-duzenle><span aria-hidden="true">✎</span> ${t('masa.icindekileriDuzenle')}</button>` : '';
    let html = continuation
      ? `<div class="tochead continued"><h2>${t('masa.icindekilerDevam')}</h2></div>`
      : `<div class="src">${t('masa.kitapIcindekiler')}</div><div class="tochead"><h2>${t('okuyucu.icindekiler')}</h2>${duzenle}</div>`;
    if (!continuation && resume) html += `<button class="resume" data-ribbon><span class="rib" aria-hidden="true"></span><span>${t('masa.devamEt', { yer: `<b>${esc(resume.label)}</b>` })}</span></button>`;
    const units = bookUnits(b);
    if (!units.some(u => u.konular.length)) {
      return html + `<p class="empty">${b.hasJson ? t('masa.konuYok') : t('masa.jsonYok')}</p>`;
    }
    for (const part of parts) {
      const u = units[part.unit];
      html += `<h3 class="unit">${part.continued ? t('masa.devami', { ad: esc(u.baslik) }) : esc(u.baslik)}</h3><ol>`;
      for (let ti = part.start; ti < part.end; ti++) {
        const k = u.konular[ti];
        const kinds = [...new Set((k.kaynaklar ?? []).map(s => s.tur))];
        const [cls, label] = ST[k.durum];
        html += `<li><button data-u="${part.unit}" data-t="${ti}"><span class="num">${ti + 1}</span><span><span class="tt">${esc(k.baslik)}</span>
          <span class="icons">${kinds.map(s => `<span class="ic">${ICON[s]}${SRC_LABEL[s]}</span>`).join('')}<span class="st ${cls}" data-st title="${t('masa.durumIpucu')}">${label}</span></span></span></button></li>`;
      }
      html += '</ol>';
    }
    return html + `<div class="legend">${t('masa.lejant')}</div>`;
  }

  private renderPage(i: number, side: 'l' | 'r', measuredParts?: ContentsPage): HTMLElement {
    const b = this.book!;
    const kind = i === 0 ? 'title' : 'toc';
    const resume = resumeOf(b);
    const p = el('div', `page ${kind === 'title' ? 'tp' : 'toc'} ${side === 'r' ? 'rightp' : 'leftp'}`);
    if (!measuredParts && i >= this.pageCount()) {
      p.classList.add('blank');
      p.setAttribute('aria-hidden', 'true');
      return p; // the unnumbered back of an odd final page
    }
    p.dataset.page = String(i + 1);
    const inn = el('div', 'in', p);
    el('div', 'folio', p, String(i + 1));
    if (kind === 'title') {
      const total = b.bolumler.reduce((a, c) => a + c.kaynaklar.length, 0);
      const size = usesUnits(b)
        ? `<dt>${t('masa.unite')}</dt><dd>${b.uniteler.length}</dd><dt>${t('masa.konu')}</dt><dd>${topicCount(b)}</dd>`
        : `<dt>${t('masa.bolum')}</dt><dd>${b.bolumler.length}</dd><dt>${t('masa.kaynak')}</dt><dd>${t('masa.dosyaSayisi', { n: total })}</dd>`;
      inn.innerHTML = `<div class="shelf">${this.ctx.shelfName ? t('masa.raf', { ad: esc(this.ctx.shelfName) }) : t('panel.yeniGelenler')}</div>
        <h1>${esc(b.baslik)}</h1>
        <dl class="meta"><dt>${t('masa.ders')}</dt><dd>${esc(b.ders || '—')}</dd>${size}
        <dt>${t('masa.sonAcilis')}</dt><dd>${lastOpenedText(this.ctx.daysSinceOpened)}</dd></dl>
        ${resume ? `<button class="go" data-ribbon>${t('masa.kaldiginYer', { yer: esc(resume.label) })} →</button>` : ''}
        <div class="exl">${esc(kitapligindan(this.ctx.owner))}</div>`;
    } else {
      inn.innerHTML = this.contentsHtml(measuredParts ?? this.contents[i - 1], i > 1);
    }
    if (measuredParts) return p; // invisible measurement copies have no behaviour
    p.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      const ch = t.closest<HTMLElement>('[data-t]');
      if (t.closest('[data-duzenle]')) this.onEdit();
      else if (ch && this.s.sonek !== 'B' && t.closest('[data-st]')) {
        cycleStatus(b, Number(ch.dataset.u), Number(ch.dataset.t));
        this.requestLayout(); // the new label may wrap and change its row height
      } else if (ch) this.onChapter(Number(ch.dataset.u), Number(ch.dataset.t));
      else if (t.closest('[data-ribbon]') && resume) this.onChapter(resume.unit, resume.topic, resume);
    });
    return p;
  }

  openReader(b: Book, c: ReaderContext): void {
    this.stopMotion();
    this.book = b; this.ctx = c; this.idx = this.s.sonek === 'B' ? 1 : 0; this.anchor = null;
    this.opening = this.s.sonek !== 'B'; this.busy = this.opening;
    this.contents = [[]];
    const reader = this.$('#reader');
    reader.classList.remove('kabuk');
    this.$('#rBook').textContent = b.baslik;
    this.updateChrome(); // the subtitle must have its final height before measuring the page
    reader.hidden = false;
    this.requestLayout();
  }

  private animateCover(b: Book): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.busy = true;
    const spread = this.$('#spread');
    if (this.single) { this.coverOpenSingle(b); return; }
    // closed cover on the right half, then it swings open
    const L = spread.querySelector<HTMLElement>('.slot.l')!;
    L.style.opacity = '0';
    spread.classList.add('closed'); spread.style.transition = 'none';
    spread.style.transform = `translateX(${-this.pw / 2}px)`;
    const leaf = el('div', 'leaf fw slow', spread); leaf.style.left = this.pw + 'px'; leaf.style.width = this.pw + 'px';
    el('div', 'lf front', leaf).appendChild(coverFace(b));
    el('div', 'lf back', leaf).appendChild(this.renderPage(0, 'l'));
    void spread.offsetWidth; spread.style.transition = '';
    this.later(() => {
      spread.classList.remove('closed');
      spread.style.transform = 'translateX(0)';
      leaf.classList.add('go');
      this.later(() => { L.style.opacity = '1'; }, 520);
      this.later(() => { leaf.remove(); this.busy = false; }, 1120);
    }, 260);
  }

  private coverOpenSingle(b: Book): void {
    const c = el('div', 'slot single-turn', this.$('#spread'));
    c.style.width = this.pw + 'px'; c.style.left = '0'; c.style.zIndex = '6';
    c.appendChild(coverFace(b));
    this.later(() => { c.classList.add('out-l'); this.later(() => { c.remove(); this.busy = false; }, 520); }, 450);
  }

  private flipTo(target: number): void {
    if (!this.book || this.busy || this.okuyucuAcik()) return;
    target = this.spreadStart(Math.max(0, Math.min(target, this.pageCount() - 1)));
    if (target === this.idx) return;
    this.busy = true;
    const dir = target > this.idx ? 1 : -1;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.idx = target; this.drawSlots(); this.busy = false; return;
    }
    if (!this.single) {
      const cur = this.idx;
      const leaf = el('div', `leaf ${dir > 0 ? 'fw' : 'bw'}`, this.$('#spread'));
      leaf.style.left = (dir > 0 ? this.pw : 0) + 'px';
      leaf.style.width = this.pw + 'px';
      el('div', 'lf front', leaf).append(this.renderPage(dir > 0 ? cur + 1 : cur, dir > 0 ? 'r' : 'l'));
      el('div', 'lf back', leaf).append(this.renderPage(dir > 0 ? target : target + 1, dir > 0 ? 'l' : 'r'));
      if (dir > 0) this.fill('r', target + 1);
      else this.fill('l', target);
      this.idx = target; this.updateChrome();
      this.animate(() => { if (leaf.isConnected) leaf.classList.add('go'); });
      this.turnTimer = window.setTimeout(() => { leaf.remove(); this.drawSlots(); this.busy = false; }, 840);
      return;
    }
    const old = this.$('#spread').querySelector<HTMLElement>('.slot.l')!;
    old.classList.add('single-turn'); old.classList.remove('l'); old.style.zIndex = '6';
    this.fill('l', target); this.idx = target; this.updateChrome();
    this.animate(() => old.classList.add(dir > 0 ? 'out-l' : 'out-r'));
    this.turnTimer = window.setTimeout(() => { old.remove(); this.busy = false; }, 520);
  }

  readerShell(on: boolean): void {
    if (this.book) return;   // a book is on the desk: #reader is shown anyway
    const reader = this.$('#reader');
    if (on) {
      reader.classList.add('kabuk');
      reader.hidden = false;
      this.animate(() => reader.classList.add('show'));
      return;
    }
    reader.classList.remove('show');
    this.defer(() => {
      if (this.book || reader.classList.contains('show')) return;
      reader.hidden = true;
      reader.classList.remove('kabuk');
    });
  }

  closeReader = (): void => {
    if (!this.book) return;
    ++this.layoutTicket;
    cancelAnimationFrame(this.layoutFrame);
    this.stopMotion();
    this.opening = false;
    this.book = null;
    const reader = this.$('#reader');
    reader.classList.remove('show');
    this.defer(() => {
      if (this.book) return;
      reader.hidden = true;
      this.$('#spread').replaceChildren();
      this.onClose();
    });
  };

  readerYolTasi(kitapId: string, eski: string, yeni: string): void {
    if (this.book?.id === kitapId && this.anchor === eski) this.anchor = yeni;
  }
}
