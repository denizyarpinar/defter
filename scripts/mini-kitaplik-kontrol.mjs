// D1-3 (+ V2 single shelf), Klasik. Run with [output] [Deniz screenshots]; never writes to the D1-2 folders.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { PerspectiveCamera, Vector3 } from 'three';
process.env.A0_PORT ??= '5211';
const { ORIGIN, FLAGS, startPreview, launch, json, openTopic, settle, pixelDiff } = await import('./okuyucu-tek-kitap-kareler.mjs');
const DEFAULT = 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/4-dilim1/D1-3/V2';
const OUT = resolve(process.argv[2] ?? join(DEFAULT, 'panel-kareler'));
const DENIZ = resolve(process.argv[3] ?? join(DEFAULT, 'deniz'));
const FONT_HOST = /^https:\/\/fonts\.(googleapis|gstatic)\.com$/;
const records = [], errors = [], external = [], table = [];
const state = page => page.evaluate(() => window.__ikiKitap.durum().panel);
const assert = (on, text) => { if (!on) throw new Error(text); };
const rect = b => ({ x: b.x, y: b.y, w: b.width, h: b.height });
const sameBox = (a, b) => ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) <= 1);
const berlin = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' });
const r2 = v => Math.round(v * 100) / 100;
// WCAG contrast of two computed CSS colours (both opaque).
const channels = c => c.match(/[\d.]+/g).map(Number);
const luminance = c => { const [r, g, b] = channels(c).slice(0, 3).map(v => v / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const opaque = c => (channels(c)[3] ?? 1) === 1;

async function fresh(browser, w, h, lang = 'tr', lock = true, motion = 'reduce', { dsf = 1, fonts = false } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf,
    reducedMotion: motion, timezoneId: 'Europe/Berlin', locale: lang === 'tr' ? 'tr-TR' : 'en-US', serviceWorkers: 'block' });
  try {
    // Only the app origin; for Deniz's screenshots also Google Fonts (the real typeface). Everything else is blocked.
    await context.route('**/*', route => {
      const origin = new URL(route.request().url()).origin;
      return origin === ORIGIN || (fonts && FONT_HOST.test(origin)) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    let panelRequests = 0;
    page.on('request', r => { if (new URL(r.url()).pathname === '/src/ui/miniKitaplik.ts') panelRequests++; });
    page.on('console', m => {
      if (m.type() !== 'error') return;
      const location = m.location()?.url ?? '', e = { text: m.text(), location };
      if (location && new URL(location).origin !== ORIGIN && (/^Failed to load resource: net::ERR_FAILED$/.test(e.text)
        || (/^Failed to load resource: net::ERR_NETWORK_ACCESS_DENIED$/.test(e.text) && FONT_HOST.test(new URL(location).origin)))) external.push(e);
      else errors.push(e);
    });
    page.on('pageerror', e => errors.push({ text: String(e) }));
    page.on('requestfailed', r => { if (new URL(r.url()).origin === ORIGIN) errors.push({ text: `${r.failure()?.errorText} ${r.url()}` }); });
    page.setDefaultTimeout(30000);
    await page.clock.setFixedTime(new Date('2026-12-05T11:00:00Z'));
    await page.addInitScript(() => {
      sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        // Keep the panel's real transitions (plane + cover) available to measure. All unrelated animations stay deterministic.
        style.textContent = '*:not(.ik-panel-plane):not(.ik-ortu),*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';
        document.head.append(style);
      }, { once: true });
    });
    await page.goto(`${ORIGIN}/?demo${lock ? '&ikiKitap=1' : '&ikiKitap=0'}&lang=${lang}`, { waitUntil: 'load' });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
    await page.locator('#reader:not([hidden])').waitFor(); await page.evaluate(() => document.fonts.ready);
    if (lock) await page.waitForFunction(() => window.__ikiKitap?.durum().panel.acik === false);
    await openTopic(page);
    const fixture = await page.evaluate(async () => {
      const { loadLocalLibrary } = await import('/src/model/localSource.ts');
      const d = await loadLocalLibrary();
      return { shelves: d.library.raflar, books: Object.fromEntries([...d.books].map(([id, b]) => [id, b.baslik])) };
    });
    return { context, page, fixture, requests: () => panelRequests };
  } catch (e) { await context.close(); throw e; }
}
async function run(name, work) {
  const rec = { ad: name, baslangic: berlin() };
  try { await work(rec); rec.gecti = true; }
  catch (e) { rec.gecti = false; rec.hata = String(e.stack ?? e); }
  rec.bitis = berlin(); records.push(rec); json(join(OUT, 'sonuc.json'), { kayitlar: records, tablo: table });
  console.log(`${name}: ${rec.gecti ? 'tamam' : rec.hata}`);
}
const idle = page => page.waitForFunction(() => !window.__ikiKitap.durum().panel.gecis);
async function open(page) { await page.locator('#oYanina').click(); await page.locator('.ik-raf').first().waitFor(); }
async function close(page) { await page.locator('.ik-close').click(); await page.locator('#ikPanel').waitFor({ state: 'detached' }); }
async function back(page) { await page.locator('.ik-back').click(); await page.waitForFunction(() => window.__ikiKitap.durum().panel.mod === 'genel'); await idle(page); }
async function shelf(page, index) {
  await page.locator(`.ik-raf[data-raf="${index}"]`).click();
  await page.waitForFunction(i => { const p = window.__ikiKitap.durum().panel; return p.mod === 'raf' && p.raf === i && !p.gecis; }, index);
}
async function step(page, cls, index) {
  await page.locator(cls).click();
  await page.waitForFunction(i => { const p = window.__ikiKitap.durum().panel; return p.mod === 'raf' && p.raf === i && !p.gecis; }, index);
}
async function measure(page) {
  return page.evaluate(() => {
    const box = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const buttons = cls => [...document.querySelectorAll(cls)].map(e => ({ ...box(e), id: e.dataset.id, raf: e.dataset.raf, label: e.getAttribute('aria-label') ?? e.textContent.trim() }));
    const header = document.querySelector('.ik-panel-top'), image = document.querySelector('.ik-panel-image'), band = document.querySelector('.ik-bant');
    const control = e => {
      if (!e) return e;
      const s = getComputedStyle(e), ok = e.querySelector('svg.ik-ok'), ad = e.querySelector('.ik-komsu-ad');
      return { ...box(e), hidden: e.hidden || s.display === 'none', text: e.textContent, label: e.getAttribute('aria-label'),
        raf: e.dataset.raf, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, disabled: !!e.disabled, ariaDisabled: e.getAttribute('aria-disabled'),
        opacity: Number(s.opacity), color: s.color, bg: s.backgroundColor,
        ok: ok && { ...box(ok), cizgi: parseFloat(getComputedStyle(ok.querySelector('path')).strokeWidth), ilkOge: e.firstElementChild === ok, flex: getComputedStyle(ok).flexShrink },
        ad: ad && { text: ad.textContent, hidden: ad.hidden, scrollWidth: ad.scrollWidth, clientWidth: ad.clientWidth } };
    };
    return { ...window.__ikiKitap.durum().panel, panelCSS: box(document.getElementById('ikPanel')), resimCSS: box(image),
      raflar: buttons('.ik-raf'), sirtlar: buttons('.ik-sirt'), yeni: buttons('.ik-panel-row'), yigin: buttons('.ik-yigin'),
      header: { clientWidth: header.clientWidth, scrollWidth: header.scrollWidth, ...box(header) }, baslik: control(header.querySelector('h2')),
      geri: control(document.querySelector('.ik-back')), yukari: control(document.querySelector('.ik-yukari')), asagi: control(document.querySelector('.ik-asagi')),
      kapat: control(document.querySelector('.ik-close')), bantEl: band ? { ...box(band), clip: getComputedStyle(band).clipPath } : null,
      zemin: getComputedStyle(document.getElementById('ikPanel')).backgroundColor,
      scroll: { clientWidth: image.clientWidth, clientHeight: image.clientHeight, scrollWidth: image.scrollWidth, scrollHeight: image.scrollHeight,
        left: image.scrollLeft, overflow: getComputedStyle(image).overflowX, overflowY: getComputedStyle(image).overflowY },
      appClass: document.getElementById('app').className, a: box(document.getElementById('reader')) };
  });
}

// ---- independent geometry (Node three; constants from src/scene units.ts, bookcase.ts, textures.ts) ----
const U = .01, BX = 300, BW = 380, BD = 72, BASE = 26, PITCH5 = 5 * 88;
const P = (x, y, z) => new Vector3(x * U, z * U, y * U);
function sceneCamera(c) {
  const k = new PerspectiveCamera(c.kamera.fov, c.kamera.aspect, .1, 200);
  k.position.fromArray(c.kamera.pos); k.quaternion.fromArray(c.kamera.quat); k.updateMatrixWorld(true); k.updateProjectionMatrix();
  return k;
}
function plateBox(c, k, j, n) {
  const z0 = BASE + (n - 1 - j) * PITCH5 / n - 5, xs = [], ys = [];
  for (const x of [BX + BW / 2 - 56, BX + BW / 2 + 56]) for (const y of [BD + .1, BD + .9]) for (const z of [z0 - 9, z0 + 9]) {
    const p = P(x, y, z).project(k); xs.push((p.x + 1) * c.w / 2); ys.push((1 - p.y) * c.h / 2);
  }
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
const inside = (pts, x, y) => {
  let ok = false;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const [xa, ya] = pts[a], [xb, yb] = pts[b];
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) ok = !ok;
  }
  return ok;
};
// Re-captures the panel's exact frame through the DEV hook (same size and shelf → same camera, same pixels) and
// counts neighbouring book/plate box samples that fall inside the visible shape and are not behind the own plate.
async function independentOverlap(page, m, count) {
  const c = await page.evaluate(({ w, h, raf }) => {
    const r = window.__ikiKitapSahne.cek(w, h, { raf });
    return { w: r.w, h: r.h, kamera: r.kamera, kitaplar: r.kitaplar.map(k => ({ id: k.id, raf: k.raf, kutu: k.kutu })) };
  }, { w: m.cekim.w, h: m.cekim.h, raf: m.raf });
  assert(c.w === m.cekim.w && c.h === m.cekim.h, 'Bağımsız çekim boyu farklı');
  const k = sceneCamera(c), i = m.raf, own = plateBox(c, k, i, count), shape = m.tekRaf.sekil;
  const boxes = [...c.kitaplar.filter(b => b.raf !== i).map(b => ({ ad: b.id, ...b.kutu })),
    ...Array.from({ length: count }, (_, j) => j).filter(j => j !== i).map(j => ({ ad: `levha-${j}`, ...plateBox(c, k, j, count) }))];
  let samples = 0; const hit = new Set();
  for (const b of boxes) for (let y = b.y + .125; y < b.y + b.h; y += .25) for (let x = b.x + .125; x < b.x + b.w; x += .25) {
    samples++;
    if (inside(shape, x, y) && !(x >= own.x && x <= own.x + own.w && y >= own.y && y <= own.y + own.h)) hit.add(b.ad);
  }
  const ownBooks = c.kitaplar.filter(b => b.raf === i);
  return { kutu: boxes.length, ornek: samples, kesisenKutu: [...hit], kendiKitap: ownBooks.length,
    levhaBantta: own.y >= m.tekRaf.bant.y - 1.5 && own.y + own.h <= m.tekRaf.bant.y + m.tekRaf.bant.h + 1.5 };
}
// Screenshot pixels outside the visible shape (1.5 px away from its edges) inside the image area = panel background.
async function backgroundPixels(file, m) {
  const img = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const d = img.info.width / m.viewport.w, [zr, zg, zb] = m.zemin.match(/\d+/g).map(Number);
  const t = m.tekRaf, ox = m.resimCSS.x + t.yer.x - t.bant.x - m.scroll.left, oy = m.resimCSS.y + t.yer.y - t.bant.y;
  const shape = t.sekil.map(([x, y]) => [x + ox, y + oy]);
  const near = (x, y) => [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.5, 1.5], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5]].some(([a, b]) => inside(shape, x + a, y + b));
  let samples = 0, outside = 0, wrong = 0; const examples = [];
  // The 6 px wood divider of the side-by-side panel (#ikPanel.ik-yan::before) lies over the image's left edge.
  const left = m.resimCSS.x + (m.duzen === 'yan' ? 8 : 0);
  const x1 = m.resimCSS.x + m.scroll.clientWidth, y1 = m.resimCSS.y + m.scroll.clientHeight;
  for (let y = m.resimCSS.y + 1; y < y1 - 1; y += 2) for (let x = left + 1; x < x1 - 1; x += 2) {
    samples++;
    if (near(x, y)) continue;
    outside++;
    const px = Math.floor(x * d), py = Math.floor(y * d), o = (py * img.info.width + px) * 4, v = [img.data[o], img.data[o + 1], img.data[o + 2]];
    if (Math.abs(v[0] - zr) > 2 || Math.abs(v[1] - zg) > 2 || Math.abs(v[2] - zb) > 2) { wrong++; if (examples.length < 5) examples.push({ x, y, v }); }
  }
  return { ornek: samples, disarida: outside, zemindenFarkli: wrong, ornekler: examples, zemin: m.zemin };
}
function checkShelf(m, expected, titles, index, names, lang) {
  assert(m.sirtlar.length === expected.length, `Sırt sayısı ${m.sirtlar.length} / ${expected.length}`);
  assert(m.rafDugmeSayisi === 0, 'Raf modunda raf düğmesi');
  assert(m.sirtlar.every(b => b.w >= 43.99 && b.h >= 43.99), `44x44 altı: ${JSON.stringify(m.sirtlar)}`);
  assert(m.sirtlar.every(b => b.label === titles[b.id]), 'Sırt aria-label kitap adı değil');
  assert(m.sirtlar.every(b => expected.includes(b.id)), 'Komşu raf düğmesi var');
  assert(!m.cekim.bosKopya, 'Boş kopya');
  assert(m.tekRaf && m.tekRaf.kesisim === 0, `Komşu kesişimi ${m.tekRaf?.kesisim}`);
  assert(m.tekRaf.tasma <= 1.5, `Kendi rafı ${m.tekRaf.tasma}px kesik`);
  assert(m.scroll.overflowY === 'hidden' && m.scroll.scrollHeight <= m.scroll.clientHeight + 1, 'Dikey kayma var');
  assert(m.bantEl && m.bantEl.clip.startsWith('polygon'), 'Bant maskesi yok');
  const count = m.tekRaf.rafSayisi, tr = lang.startsWith('tr'), word = tr ? 'rafına geç' : 'Go to shelf';
  const passive = { ust: tr ? 'Üstte raf yok' : 'No shelf above', alt: tr ? 'Altta raf yok' : 'No shelf below' };
  assert(!m.geri.hidden && m.geri.w >= 43.99 && m.geri.h >= 43.99, '← Tüm raflar yok/küçük');
  const inHeader = b => b.x >= m.header.x - .5 && b.x + b.w <= m.header.x + m.header.w + .5 && b.y >= m.header.y - .5 && b.y + b.h <= m.header.y + m.header.h + .5;
  // Belirgin: ↑ and ↓ always visible in shelf mode (passive at the ends), bold SVG arrow fully inside its button.
  for (const [b, j, on, yon] of [[m.yukari, index - 1, index > 0, 'ust'], [m.asagi, index + 1, index < count - 1, 'alt']]) {
    const at = `raf ${index} ${yon}`;
    assert(!b.hidden && b.w >= 43.99 && b.h >= 43.99, `Komşu düğme görünmüyor/<44 (${at}): ${b.w}x${b.h}`);
    assert(inHeader(b), `Komşu düğme başlık dışında (${at})`);
    assert(b.ok && b.ok.ilkOge && b.ok.h >= 16 && b.ok.w >= 16 && b.ok.cizgi >= 2.5 && b.ok.flex === '0', `Ok küçük/ince (${at}): ${JSON.stringify(b.ok)}`);
    assert(b.ok.x >= b.x - .01 && b.ok.x + b.ok.w <= b.x + b.w + .01 && b.ok.y >= b.y - .01 && b.ok.y + b.ok.h <= b.y + b.h + .01, `Ok kesik (${at})`);
    if (!on) {
      assert(b.disabled && b.ariaDisabled === 'true' && Math.abs(b.opacity - .35) <= .05 && b.raf === undefined && b.label === passive[yon]
        && b.text.trim() === '' && b.ad.hidden, `Pasif düğme (${at}): ${JSON.stringify(b)}`);
      continue;
    }
    assert(!b.disabled && b.ariaDisabled === null && b.opacity === 1, `Etkin düğme pasif (${at})`);
    assert(opaque(b.bg) && contrast(b.color, b.bg) >= 4.5, `Kontrast (${at}) ${b.color} / ${b.bg}`);
    assert(Number(b.raf) === j && (!names || b.label.includes(names[j])) && b.label.includes(word), `Komşu etiket: ${b.label}`);
    assert(!names || b.ad.text === names[j], `Komşu adı: ${b.ad.text}`);
  }
  const gap = m.asagi.x - (m.yukari.x + m.yukari.w);
  assert(gap >= 0 && gap <= 6.01 && Math.abs(m.asagi.y - m.yukari.y) <= .5, `↑/↓ yan yana değil: ara ${gap}`);
  assert([m.yukari, m.asagi].every(b => b.bg !== m.geri.bg && b.bg !== m.kapat.bg), 'Komşu düğme × / Tüm raflar ile aynı zemin');
  assert(m.header.scrollWidth <= m.header.clientWidth, `Üst satır taşıyor ${m.header.scrollWidth}/${m.header.clientWidth}`);
  assert(inHeader(m.kapat) && m.kapat.w >= 43.99 && m.kapat.scrollWidth <= m.kapat.clientWidth, '× dışarıda/kesik');
  assert(inHeader(m.geri) && m.geri.scrollWidth <= m.geri.clientWidth, '← Tüm raflar kesik');
  assert(m.header.x >= -.5 && m.header.x + m.header.w <= m.panelCSS.x + m.panelCSS.w + .5, 'Başlık panel dışında');
}
// A passive end button: a real pointer tap and a DOM click change nothing; Tab skips it.
async function passiveProbe(page, cls, index) {
  const b = await page.locator(cls).boundingBox(), before = await state(page);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.evaluate(s => document.querySelector(s).click(), cls);
  await page.waitForTimeout(450);
  const after = await state(page);
  const probe = { dugme: cls, raf: index, once: { mod: before.mod, raf: before.raf, kare: before.kareSayisi }, sonra: { mod: after.mod, raf: after.raf, gecis: after.gecis, kare: after.kareSayisi } };
  assert(after.mod === 'raf' && after.raf === index && !after.gecis && after.kareSayisi === before.kareSayisi, `Pasif tıklama bir şey değiştirdi: ${JSON.stringify(probe)}`);
  await page.locator('.ik-back').focus(); probe.tab = [];
  for (let k = 0; k < 2; k++) { await page.keyboard.press('Tab'); probe.tab.push(await page.evaluate(() => document.activeElement.className.replace('rb ', ''))); }
  const other = cls === '.ik-yukari' ? 'ik-asagi' : 'ik-yukari';
  assert(probe.tab[0].includes(other) && probe.tab[1] === 'ik-close', `Pasif düğme Tab sırasında: ${probe.tab}`);
  return probe;
}
async function checkScroll(page, m) {
  if (m.scroll.scrollWidth <= m.scroll.clientWidth) return;
  assert(m.scroll.overflow === 'auto', 'Geniş raf yatay kaymıyor');
  const visible = await page.evaluate(() => {
    const image = document.querySelector('.ik-panel-image'); image.scrollLeft = image.scrollWidth;
    const b = document.querySelector('.ik-sirt:last-child').getBoundingClientRect(), r = image.getBoundingClientRect();
    return b.left >= r.left - 1 && b.right <= r.right + 1;
  });
  assert(visible, 'En sağdaki sırt kaydırınca görünmüyor');
  await page.locator('.ik-panel-image').evaluate(e => { e.scrollLeft = 0; });
}
async function screenshot(page, path) {
  await page.mouse.move(0, 0); await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.screenshot({ path, caret: 'hide' });
}
async function shelfRecord(page, m, file, fixture, size, lang) {
  const names = fixture.names ?? [], viewport = page.viewportSize();
  checkShelf(m, fixture.ids, fixture.books, m.raf, fixture.names, lang);
  await checkScroll(page, m);
  await screenshot(page, file);
  const pixels = await backgroundPixels(file, { ...m, viewport: { w: viewport.width, h: viewport.height } });
  assert(pixels.zemindenFarkli === 0 && pixels.disarida > 1000, `Bant dışı zemin olmayan piksel: ${JSON.stringify(pixels.ornekler)}`);
  const free = await independentOverlap(page, m, m.tekRaf.rafSayisi);
  assert(free.kesisenKutu.length === 0, `Bağımsız kesişim: ${free.kesisenKutu}`);
  assert(free.levhaBantta, 'Levha bantta değil');
  const thin = m.sirtlar.reduce((a, b) => (b.w < a.w ? b : a));
  const state2 = b => (b.disabled ? 'pasif' : 'etkin'), on = [m.yukari, m.asagi].filter(b => !b.disabled);
  table.push({ ustDurum: state2(m.yukari), altDurum: state2(m.asagi), ustDugme: `${r2(m.yukari.w)}x${r2(m.yukari.h)}`, altDugme: `${r2(m.asagi.w)}x${r2(m.asagi.h)}`,
    okPx: `${r2(m.yukari.ok.w)}x${r2(m.yukari.ok.h)} / ${r2(m.asagi.ok.w)}x${r2(m.asagi.ok.h)}`, cizgiPx: m.yukari.ok.cizgi,
    kontrast: on.length ? r2(Math.min(...on.map(b => contrast(b.color, b.bg)))) : null, pasifOpaklik: [m.yukari, m.asagi].filter(b => b.disabled).map(b => b.opacity),
    baslikTasmaPx: m.header.scrollWidth - m.header.clientWidth, baslikKesik: m.baslik.scrollWidth > m.baslik.clientWidth,
    adKesik: on.some(b => b.ad.scrollWidth > b.ad.clientWidth), okAra: r2(m.asagi.x - (m.yukari.x + m.yukari.w)), boy: size, dil: lang, raf: m.raf, ad: names[m.raf], rafSayisi: m.tekRaf.rafSayisi, cekim: `${m.cekim.w}x${m.cekim.h}@${r2(m.cekim.pr)}`,
    bantY: r2(m.tekRaf.yer.y), bantH: r2(m.tekRaf.yer.h), bantW: r2(m.tekRaf.yer.w), maskeKosesi: m.tekRaf.sekil.length,
    kesisim: m.tekRaf.kesisim, bagimsizKesisim: free.kesisenKutu.length, tasmaPx: r2(m.tekRaf.tasma),
    enInceSirt: `${r2(thin.w)}x${r2(thin.h)}`, sirt: m.sirtlar.length, ust: m.tekRaf.ust, alt: m.tekRaf.alt,
    zeminDisi: pixels.zemindenFarkli, zeminOrnek: pixels.disarida });
  return { pixels, free };
}

// Mid-transition probe: the app's own fallback timer (ms + 50 = 300) is held for the probe, every running animation
// is paused at 125 ms, then a real pointer click hits where a neighbouring shelf/spine was. Nothing may change.
async function midTransition(page, selector, probe, shot) {
  const mid = await page.evaluate(({ selector, probe }) => {
    const p = () => window.__ikiKitap.durum().panel, before = p(), orig = window.setTimeout, held = [];
    window.setTimeout = (f, d, ...a) => (d === 300 ? (held.push(f), -1) : orig(f, d, ...a));
    window.__mkTutulan = held;
    const t0 = performance.now();
    try { document.querySelector(selector).click(); } finally { window.setTimeout = orig; }
    const clickMs = performance.now() - t0;
    const animations = document.getAnimations();
    for (const a of animations) { a.pause(); a.currentTime = 125; }
    const plane = document.querySelector('.ik-panel-plane'), cover = document.querySelector('.ik-ortu');
    const el = document.elementFromPoint(probe.x, probe.y), now = p();
    return { once: { mod: before.mod, raf: before.raf }, orta: { mod: now.mod, raf: now.raf, gecis: now.gecis }, tutulanZamanlayici: held.length,
      tiklamaMs: Math.round(clickMs), animasyon: animations.length, sure: { plane: getComputedStyle(plane).transitionDuration, ortu: cover && getComputedStyle(cover).transitionDuration },
      ortuOpaklik: cover ? Number(getComputedStyle(cover).opacity) : null, ortuSinif: cover?.className ?? null,
      noktadaki: el ? { tag: el.tagName, id: el.id, cls: el.className } : null,
      dugme: document.querySelectorAll('.ik-sirt, .ik-raf').length, kilit: getComputedStyle(document.querySelector('.ik-panel-image')).pointerEvents };
  }, { selector, probe });
  if (shot) await page.screenshot({ path: shot, caret: 'hide' });
  const selectionBefore = (await page.evaluate(() => window.__ikiKitap.durum().panel.sonSecim)) ?? null;
  await page.mouse.click(probe.x, probe.y);
  for (const s of ['.ik-yukari', '.ik-asagi']) await page.evaluate(s => { const b = document.querySelector(s); if (b && !b.hidden) b.click(); }, s);
  const afterClick = await state(page);
  mid.tiklamaSonrasi = { mod: afterClick.mod, raf: afterClick.raf, gecis: afterClick.gecis, secimDegisti: JSON.stringify(afterClick.sonSecim ?? null) !== JSON.stringify(selectionBefore) };
  await page.evaluate(() => { for (const a of document.getAnimations()) a.play(); });
  await idle(page);
  // Held timers run late (the panel's fallback is a no-op by now; anything else still gets its call).
  await page.evaluate(() => { for (const f of window.__mkTutulan.splice(0)) f(); });
  const end = await state(page);
  mid.son = { mod: end.mod, raf: end.raf };
  const seconds = v => parseFloat(v);
  assert(mid.animasyon >= 2 && mid.tutulanZamanlayici >= 1, `Geçiş başlamadı: ${JSON.stringify(mid)}`);
  assert(seconds(mid.sure.plane) > 0 && seconds(mid.sure.plane) <= .3 && seconds(mid.sure.ortu) <= .3, `Geçiş süresi ${JSON.stringify(mid.sure)}`);
  assert(mid.ortuOpaklik >= .95, `Ara karede örtü opaklığı ${mid.ortuOpaklik}`);
  assert(mid.orta.gecis && mid.dugme === 0 && mid.kilit === 'none', 'Geçişte girdi kilidi yok');
  assert(!/ik-(raf|sirt|yigin)/.test(mid.noktadaki?.cls ?? ''), `Geçişte düğme bulundu: ${JSON.stringify(mid.noktadaki)}`);
  assert(mid.tiklamaSonrasi.mod === mid.orta.mod && mid.tiklamaSonrasi.raf === mid.orta.raf && mid.tiklamaSonrasi.gecis && !mid.tiklamaSonrasi.secimDegisti, 'Geçişte tıklama bir şey değiştirdi');
  return mid;
}
const center = b => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

async function main() {
  mkdirSync(OUT, { recursive: true }); mkdirSync(DENIZ, { recursive: true });
  const started = berlin(), server = await startPreview(true);
  let browser;
  try {
    browser = await launch();
    await run('kilitsiz-1180x820', async rec => {
      const t = await fresh(browser, 1180, 820, 'tr', false);
      try {
        rec.dugme = await t.page.locator('#oYanina').count(); rec.panel = await t.page.locator('#ikPanel').count(); rec.parcaIstek = t.requests();
        assert(rec.dugme === 0 && rec.panel === 0 && rec.parcaIstek === 0, 'Kilitsizde yeni kod/DOM');
      } finally { await t.context.close(); }
    });
    await run('telefon-390x844', async rec => {
      const t = await fresh(browser, 390, 844);
      try { rec.gizli = await t.page.locator('#oYanina').isHidden(); rec.panel = await t.page.locator('#ikPanel').count(); assert(rec.gizli && rec.panel === 0, 'Telefonda panel/düğme'); }
      finally { await t.context.close(); }
    });
    for (const [w, h] of [[1180, 820], [820, 1180], [1920, 1080]]) for (const lang of w === 1920 ? ['tr'] : ['tr', 'en']) {
      await run(`panel-${w}x${h}-${lang}`, async rec => {
        const t = await fresh(browser, w, h, lang), { page, fixture } = t;
        try {
          const before = await settle(page); writeFileSync(join(OUT, `a-${w}x${h}-${lang}.png`), before);
          const a = rect(await page.locator('#reader').boundingBox());
          await open(page); rec.genel = await measure(page);
          const m = rec.genel, wanted = w >= h ? { x: w / 2, y: 0, w: w / 2, h } : { x: 0, y: h / 2, w, h: h / 2 };
          assert(sameBox(m.panelCSS, wanted), `Panel kutusu ${JSON.stringify(m.panelCSS)}`);
          assert(sameBox(m.a, a), 'A yeniden boyutlandı'); assert(!m.appClass.includes('ik-'), '#app düzen sınıfı aldı');
          assert(await page.locator('#oYanina').getAttribute('aria-expanded') === 'true', 'aria-expanded değil');
          assert(m.raflar.length === fixture.shelves.length && m.sirtlar.length === 0, 'Genel düğme sayısı');
          assert(m.raflar.every(b => b.label.includes(fixture.shelves[Number(b.raf)].ad)), 'Raf etiketi');
          assert(m.raflar.every(b => b.h >= 43.99 && b.w >= 43.99), 'Genel raf düğmesi <44');
          assert(m.yukari.hidden && m.asagi.hidden, 'Genel modda komşu düğmesi');
          assert(m.header.scrollWidth <= m.header.clientWidth, 'Üst satır taşıyor'); assert(!m.cekim.bosKopya, 'Boş kopya');
          await screenshot(page, join(OUT, `b-${w}x${h}-${lang}.png`));
          const names = fixture.shelves.map(s => s.ad), size = `${w}x${h}`;
          if (w !== 1920) {
            rec.raflar = [];
            const busiest = fixture.shelves.reduce((best, s, i, all) => s.kitaplar.length > all[best].kitaplar.length ? i : best, 0);
            for (const i of fixture.shelves.keys()) {
              await shelf(page, i); const row = await measure(page);
              rec.raflar.push(await shelfRecord(page, row, join(OUT, `c-${size}-${lang}-raf${i}.png`), { ...fixture, names, ids: fixture.shelves[i].kitaplar }, size, lang));
              // Passive ends: the top shelf's ↑ and the bottom shelf's ↓.
              rec.pasif ??= [];
              if (i === 0) rec.pasif.push(await passiveProbe(page, '.ik-yukari', i));
              if (i === fixture.shelves.length - 1) rec.pasif.push(await passiveProbe(page, '.ik-asagi', i));
              // Neighbour buttons: one tap to the next shelf down (and back up), each a new single-shelf frame.
              if (i < fixture.shelves.length - 1) {
                await step(page, '.ik-asagi', i + 1); const down = await measure(page);
                rec.raflar.push(await shelfRecord(page, down, join(OUT, `d-${size}-${lang}-raf${i}-asagi.png`), { ...fixture, names, ids: fixture.shelves[i + 1].kitaplar }, size, lang));
                await step(page, '.ik-yukari', i); const up = await measure(page);
                checkShelf(up, fixture.shelves[i].kitaplar, fixture.books, i, names, lang);
              }
              await back(page);
            }
            if (lang === 'tr') {
              // Live refresh in shelf mode: still a single-shelf band; a new last shelf gives the ↓ button.
              const last = fixture.shelves.length - 1; await shelf(page, last);
              let old = (await state(page)).kareSayisi;
              await page.evaluate(() => window.__ikiKitapDeney.rafEkle());
              await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
              rec.canliRaf = await measure(page);
              assert(rec.canliRaf.mod === 'raf' && rec.canliRaf.raf === last && rec.canliRaf.tekRaf.alt === last + 1 && !rec.canliRaf.asagi.hidden && !rec.canliRaf.asagi.disabled, 'Raf eklenince ↓ etkin olmadı');
              // The in-memory library changed (its shelf order is the app's); names/ids come from the panel itself here.
              rec.canliRafAdlari = { ust: rec.canliRaf.yukari.text, alt: rec.canliRaf.asagi.text };
              await shelfRecord(page, rec.canliRaf, join(OUT, `e-${size}-canli-raf-ekle.png`), { ...fixture, names: null, ids: rec.canliRaf.sirtlar.map(b => b.id) }, size, lang);
              old = rec.canliRaf.kareSayisi;
              await page.evaluate(i => window.__ikiKitapDeney.rafSil(i), last + 1);
              await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
              const removed = await measure(page); assert(removed.mod === 'raf' && removed.tekRaf.alt === null && !removed.asagi.hidden && removed.asagi.disabled, 'Raf silinince ↓ pasif olmadı');
              await back(page);
              old = (await state(page)).kareSayisi;
              await page.evaluate(() => window.__ikiKitapDeney.rafEkle());
              await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
              await shelf(page, busiest); rec.altiRaf = await measure(page);
              await shelfRecord(page, rec.altiRaf, join(OUT, `c-${size}-6raf-kalabalik.png`), { ...fixture, names, ids: fixture.shelves[busiest].kitaplar }, size, `${lang}-6raf`);
              await back(page); old = (await state(page)).kareSayisi;
              await page.evaluate(i => window.__ikiKitapDeney.rafSil(i), fixture.shelves.length);
              await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
            }
          }
          await close(page); const after = await settle(page); writeFileSync(join(OUT, `k-${w}x${h}-${lang}.png`), after);
          rec.aPikselFarki = await pixelDiff(join(OUT, `a-${w}x${h}-${lang}.png`), join(OUT, `k-${w}x${h}-${lang}.png`), join(OUT, `k-${w}x${h}-${lang}-yan-yana.png`));
          assert(rec.aPikselFarki === 0, `Panel sonrası A ${rec.aPikselFarki}px farklı`);
          assert(await page.locator('#oYanina').getAttribute('aria-expanded') === 'false', 'Kapanış aria-expanded');
        } finally { await t.context.close(); }
      });
    }
    // Real transitions (no reduced motion): forward, neighbour and back, each probed in the middle.
    for (const [w, h] of [[1180, 820], [820, 1180]]) await run(`gecis-${w}x${h}`, async rec => {
      const t = await fresh(browser, w, h, 'tr', true, 'no-preference'), { page, fixture } = t;
      try {
        await open(page); const g = await measure(page), target = 2;
        const neighbour = g.raflar.find(r => Number(r.raf) === target + 1);
        rec.ileri = await midTransition(page, `.ik-raf[data-raf="${target}"]`, center(neighbour));
        assert(rec.ileri.once.mod === 'genel' && rec.ileri.orta.mod === 'genel' && rec.ileri.son.mod === 'raf' && rec.ileri.son.raf === target, 'İleri geçiş sonu');
        const s1 = await measure(page); checkShelf(s1, fixture.shelves[target].kitaplar, fixture.books, target, fixture.shelves.map(s => s.ad), 'tr');
        rec.komsu = await midTransition(page, '.ik-asagi', center(s1.sirtlar[0]));
        assert(rec.komsu.son.mod === 'raf' && rec.komsu.son.raf === target + 1 && rec.komsu.ortuSinif.includes('ik-ortu-tam'), 'Komşu geçiş sonu');
        const s2 = await measure(page); checkShelf(s2, fixture.shelves[target + 1].kitaplar, fixture.books, target + 1, fixture.shelves.map(s => s.ad), 'tr');
        assert(await page.locator('.ik-sirt').first().evaluate(e => e === document.activeElement), 'Komşu geçişten sonra odak ilk sırtta değil');
        rec.geri = await midTransition(page, '.ik-back', center(g.raflar.find(r => Number(r.raf) === 0)));
        assert(rec.geri.son.mod === 'genel' && rec.geri.orta.mod === 'genel', 'Geri geçiş sonu');
        assert(await page.locator(`.ik-raf[data-raf="${target + 1}"]`).evaluate(e => e === document.activeElement), 'Geri dönüşte raf odaklanmadı');
        // Esc during a forward zoom: back to general at once, nothing selected.
        await page.evaluate(() => document.querySelector('.ik-raf').click()); await page.keyboard.press('Escape');
        await idle(page); rec.escGecis = await state(page); assert(rec.escGecis.mod === 'genel', 'Geçişte Esc');
        for (const k of ['ileri', 'komsu', 'geri']) table.push({ boy: `${w}x${h}`, gecis: k, sureSn: rec[k].sure, ortaOpaklik: rec[k].ortuOpaklik,
          kilit: rec[k].kilit, noktadaki: rec[k].noktadaki?.id || rec[k].noktadaki?.cls, tiklamaSonrasiDegismedi: !rec[k].tiklamaSonrasi.secimDegisti && rec[k].tiklamaSonrasi.mod === rec[k].orta.mod });
      } finally { await t.context.close(); }
    });
    await run('gecis-reduce', async rec => {
      const t = await fresh(browser, 1180, 820, 'tr', true, 'reduce'), { page } = t;
      try {
        await open(page);
        const now = sel => page.evaluate(sel => {
          document.querySelector(sel).click();
          const p = window.__ikiKitap.durum().panel;
          return { mod: p.mod, raf: p.raf, gecis: p.gecis, ortu: !!document.querySelector('.ik-ortu'), sure: getComputedStyle(document.querySelector('.ik-panel-plane')).transitionDuration };
        }, sel);
        rec.ileri = await now('.ik-raf[data-raf="1"]'); rec.komsu = await now('.ik-asagi'); rec.geri = await now('.ik-back');
        assert(rec.ileri.mod === 'raf' && rec.ileri.raf === 1 && rec.komsu.raf === 2 && rec.geri.mod === 'genel', 'Reduce: anında değil');
        assert([rec.ileri, rec.komsu, rec.geri].every(x => !x.gecis && !x.ortu && parseFloat(x.sure) === 0), 'Reduce: 0 ms değil');
      } finally { await t.context.close(); }
    });
    await run('yeni-canli-klavye-bellek', async rec => {
      const t = await fresh(browser, 1180, 820), { page, fixture } = t;
      try {
        await open(page); const initial = await measure(page); rec.yigin = initial.yigin;
        assert(initial.yigin.length === 1 && initial.yigin[0].w >= 43.99 && initial.yigin[0].h >= 43.99, 'Yığın alanı <44');
        await page.locator('.ik-arrivals').click(); rec.yeni = await measure(page);
        assert(await page.locator('.ik-panel-row').first().evaluate(e => e === document.activeElement), 'İlk Yeni gelenler satırı odaklanmadı');
        assert(rec.yeni.mod === 'yeni' && rec.yeni.yeni.length === initial.yeniSayisi && rec.yeni.yeni.every(b => b.h >= 44), 'Yeni gelenler listesi');
        await screenshot(page, join(OUT, 'h-1180x820.png')); await back(page);
        await page.locator('.ik-yigin').click(); assert((await state(page)).mod === 'yeni', 'Yığın yeni modunu açmadı');
        const newId = await page.locator('.ik-panel-row').first().getAttribute('data-id');
        await page.locator('.ik-panel-row').first().click();
        rec.listeSecimi = await page.evaluate(() => window.__ikiKitap.durum());
        assert(rec.listeSecimi.panel.sonSecim.id === newId && rec.listeSecimi.panel.sonSecim.kaynak === 'liste' && rec.listeSecimi.acik && !rec.listeSecimi.panel.acik, 'Liste seçimi B açmadı');
        await page.locator('#rCloseB').click(); await open(page); await page.locator('.ik-arrivals').click();
        await back(page); rec.canli = [];
        let rows = fixture.shelves.length, arrivals = initial.yeniSayisi;
        for (const [name, arg] of [['rafa', undefined], ['raftan', newId], ['rafEkle', undefined], ['rafSil', rows], ['aksam', true], ['aksam', false]]) {
          const old = (await state(page)).kareSayisi;
          await page.evaluate(({ name, arg }) => window.__ikiKitapDeney[name](arg), { name, arg });
          await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
          const m = await state(page), r = m.sonYenileme;
          if (name === 'rafa') arrivals--; if (name === 'raftan') arrivals++; if (name === 'rafEkle') rows++; if (name === 'rafSil') rows--;
          const entry = { olay: name + (arg === undefined ? '' : `(${arg})`), baslangicMs: r.baslangic - r.olay, bitisMs: r.bitis - r.olay,
            kareArtisi: m.kareSayisi - old, raf: m.rafDugmeSayisi, yeni: m.yeniSayisi };
          rec.canli.push(entry); assert(entry.baslangicMs <= 200, `Yenileme başlangıcı ${entry.baslangicMs}ms`);
          assert(entry.kareArtisi === 1 && entry.raf === rows && entry.yeni === arrivals, 'Canlı sayılar/kare artışı');
        }
        // The same live refresh in shelf mode: one new frame, still the single-shelf band.
        await shelf(page, 1); { const old = (await state(page)).kareSayisi;
          await page.evaluate(() => window.__ikiKitapDeney.aksam(true));
          await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
          const m = await state(page), r = m.sonYenileme; rec.canliRafModu = { baslangicMs: r.baslangic - r.olay, kareArtisi: m.kareSayisi - old, mod: m.mod, kesisim: m.tekRaf?.kesisim };
          assert(rec.canliRafModu.baslangicMs <= 200 && m.mod === 'raf' && m.tekRaf.kesisim === 0, 'Raf modunda canlı yenilenme');
          await page.evaluate(() => window.__ikiKitapDeney.aksam(false)); await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, m.kareSayisi);
          await back(page); }
        await shelf(page, rows - 1); const old = (await state(page)).kareSayisi;
        await page.evaluate(i => window.__ikiKitapDeney.rafSil(i), rows - 1);
        await page.waitForFunction(n => window.__ikiKitap.durum().panel.kareSayisi > n, old);
        assert((await state(page)).mod === 'genel', 'Odak raf silinince genele dönmedi');
        await close(page);
        const pageBefore = await page.locator('#oScroll').evaluate(e => ({ scroll: e.scrollTop, text: document.getElementById('oBar')?.textContent }));
        await page.locator('#oYanina').focus(); await page.keyboard.press('Enter');
        assert(await page.locator('.ik-raf').first().evaluate(e => e === document.activeElement), 'İlk raf odaklanmadı');
        rec.tab = [];
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('Tab'); rec.tab.push(await page.evaluate(() => ({ tag: document.activeElement.tagName, id: document.activeElement.id,
            class: document.activeElement.className, label: document.activeElement.getAttribute('aria-label') })));
        }
        await page.locator('.ik-raf[data-raf="1"]').focus(); await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.__ikiKitap.durum().panel.mod === 'raf');
        assert(await page.locator('.ik-sirt').first().evaluate(e => e === document.activeElement), 'İlk sırt odaklanmadı');
        // Shelf mode Tab order: ← All shelves, ↑, ↓, (×), spines.
        await page.locator('.ik-back').focus(); rec.rafTab = [];
        for (let i = 0; i < 5; i++) { rec.rafTab.push(await page.evaluate(() => document.activeElement.className.replace('rb ', ''))); await page.keyboard.press('Tab'); }
        assert(rec.rafTab[0] === 'ik-back' && rec.rafTab[1].includes('ik-yukari') && rec.rafTab[2].includes('ik-asagi') && rec.rafTab.slice(3).some(c => c === 'ik-sirt'), `Raf Tab sırası ${rec.rafTab}`);
        await page.locator('.ik-asagi').focus(); await page.keyboard.press('Enter');
        await page.waitForFunction(() => window.__ikiKitap.durum().panel.raf === 2);
        assert(await page.locator('.ik-sirt').first().evaluate(e => e === document.activeElement), 'Enter ↓ sonrası odak ilk sırtta değil');
        await page.locator('.ik-yukari').focus(); await page.keyboard.press(' ');
        await page.waitForFunction(() => window.__ikiKitap.durum().panel.raf === 1);
        const id = await page.locator('.ik-sirt').first().getAttribute('data-id'); await page.locator('.ik-sirt').first().focus(); await page.keyboard.press('Enter');
        rec.secim = await page.evaluate(() => window.__ikiKitap.durum());
        assert(rec.secim.panel.sonSecim.id === id && rec.secim.panel.sonSecim.kaynak === 'sirt' && !rec.secim.panel.acik && rec.secim.acik, 'Seçim B açmadı/panel kapanmadı');
        await page.locator('#rCloseB').click(); await open(page); await shelf(page, 1);
        await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Escape'); assert((await state(page)).mod === 'genel', 'Esc genel');
        assert(await page.locator('.ik-raf[data-raf="1"]').evaluate(e => e === document.activeElement), 'Esc sonrası raf odağı');
        await page.keyboard.press('Escape');
        rec.esc = await page.evaluate(() => ({ panel: !!document.getElementById('ikPanel'), focus: document.activeElement.id, reader: !document.getElementById('reader').hidden }));
        assert(!rec.esc.panel && rec.esc.focus === 'oYanina' && rec.esc.reader, 'Esc A kapandı/odak yanlış');
        const pageAfter = await page.locator('#oScroll').evaluate(e => ({ scroll: e.scrollTop, text: document.getElementById('oBar')?.textContent }));
        rec.aSayfasiDegismedi = JSON.stringify(pageBefore) === JSON.stringify(pageAfter);
        assert(rec.aSayfasiDegismedi, 'A sayfası değişti');
        rec.bellek = [];
        for (let i = 0; i < 20; i++) {
          await open(page); assert((await page.evaluate(() => window.__ikiKitap.durum().butceAnahtarlari)).includes('kitaplik'), 'Açık bütçe kaydı eksik');
          if (i === 0) { await shelf(page, 0); assert((await page.evaluate(() => window.__ikiKitap.durum().butceAnahtarlari)).includes('kitaplik'), 'Raf modunda bütçe kaydı yok'); }
          await close(page);
          const m = await page.evaluate(() => ({ panel: window.__ikiKitap.durum().panel, keys: window.__ikiKitap.durum().butceAnahtarlari, scene: window.__ikiKitapSahne.durum() }));
          assert(!m.keys.includes('kitaplik') && m.scene.tuvalMp === 0 && Object.values(m.panel.aboneler).every(x => x === false), 'Kapanış sızıntısı');
          rec.bellek.push(m);
        }
        // The development B path also closes the panel before opening B.
        await open(page); assert(await page.evaluate(() => window.__ikiKitap.ac()), 'DEV B açılmadı');
        assert(await page.locator('#ikPanel').count() === 0, 'DEV B paneli kapatmadı'); await page.evaluate(() => window.__ikiKitap.kapat());
        // #rClose is beneath the existing full-screen #okuyucu, even without this panel. Invoke its real
        // click handler through the DOM to exercise the required library-return shutdown path.
        await open(page); await page.locator('#rClose').evaluate(e => e.click());
        await page.locator('#ikPanel').waitFor({ state: 'detached' });
        rec.aKapandi = await page.evaluate(() => ({ panel: !!document.getElementById('ikPanel'), keys: window.__ikiKitap.durum().butceAnahtarlari }));
        assert(!rec.aKapandi.panel && !rec.aKapandi.keys.includes('kitaplik'), 'A kapanırken panel kaldı');
      } finally { await t.context.close(); }
    });
    await run('boyut-telefon-kapanisi', async rec => {
      const t = await fresh(browser, 1180, 820), { page } = t;
      try {
        await open(page); await shelf(page, 4); await page.setViewportSize({ width: 820, height: 1180 });
        await page.waitForFunction(() => window.__ikiKitap.durum().panel.duzen === 'ust');
        await page.waitForFunction(() => window.__ikiKitap.durum().panel.resim.w > 800);
        rec.dik = await state(page); assert(rec.dik.mod === 'raf' && rec.dik.tekRaf.kesisim === 0, 'Döndürünce raf modu/bant');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator('#ikPanel').waitFor({ state: 'detached' }); rec.telefon = await state(page);
        assert(!rec.telefon.acik && Object.values(rec.telefon.aboneler).every(x => !x), 'Telefon kapanış');
      } finally { await t.context.close(); }
    });
    // Deniz (belirgin): TR, dsf 2, real typeface, motion on; final state after the real 250 ms zoom. New names only (4-6).
    await run('deniz-kareleri', async rec => {
      for (const [w, h, file, which] of [[820, 1180, '4-ipad-dik-orta-raf-oklar.png', 'orta'], [820, 1180, '5-ipad-dik-en-alt-raf.png', 'son'],
        [1180, 820, '6-ipad-yatay-orta-raf-oklar.png', 'orta']]) {
        const t = await fresh(browser, w, h, 'tr', true, 'no-preference', { dsf: 2, fonts: true }), { page, fixture } = t;
        try {
          await page.evaluate(() => document.fonts.ready);
          const last = fixture.shelves.length - 1, target = which === 'son' ? last : Math.floor(last / 2);
          await open(page); await shelf(page, target);
          await idle(page); await page.waitForTimeout(300);
          const m = await measure(page);
          if (which === 'son') assert(m.raf === last && fixture.shelves[last].ad === 'Yazılım' && !m.yukari.disabled && m.asagi.disabled && !m.asagi.hidden, `En alt raf: ${fixture.shelves[last].ad}`);
          else assert(m.raf === target && target > 0 && target < last && !m.yukari.disabled && !m.asagi.disabled, `Orta raf ${target}: ↑/↓ etkin değil`);
          assert(!m.geri.hidden, 'Deniz karesinde ← görünmüyor');
          rec[file] = { raf: target, ad: fixture.shelves[target].ad,
            font: await page.evaluate(() => ({ figtree: document.fonts.check('500 14px Figtree'), cormorant: document.fonts.check('600 20px "Cormorant Garamond"') })),
            ...(await shelfRecord(page, m, join(DENIZ, file), { ...fixture, names: fixture.shelves.map(s => s.ad), ids: fixture.shelves[target].kitaplar }, `${w}x${h}-dsf2`, 'tr')) };
          const meta = await sharp(join(DENIZ, file)).metadata();
          assert(meta.width === w * 2 && meta.height === h * 2, `Kare boyu ${meta.width}x${meta.height}`);
        } finally { await t.context.close(); }
      }
    });
  } finally { await browser?.close(); await server.stop(); }
  const result = { gecti: records.every(r => r.gecti) && !errors.length, baslangic: started, bitis: berlin(), flags: FLAGS,
    konsolHatasi: errors.length, hatalar: errors, engellenenDisIstek: external, tablo: table, kayitlar: records, arkaPlandaSurecKalmadi: true };
  json(join(OUT, 'sonuc.json'), result); console.log(`Sonuç: ${result.gecti ? 'GEÇTİ' : 'KALDI'}, konsol ${errors.length}`);
  return result.gecti ? 0 : 1;
}
try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
