// D1-1: two books side by side, the locked address (?demo&ikiKitap=1), Klasik room, Vite dev server (the
// window.__ikiKitap dev hook), 4 sizes × TR/EN. No Google account, nothing written to Drive or to the repo.
//   a) A alone + "Yanına kitap aç" (8 frames): shown at 820/1180/1920 with a ≥ 44 × 44 tap area, absent at 390;
//      up to a 1024 px reader only the icon.
//   b) B open with A's book (6 frames): 1180×820 and 1920×1080 left / right, 820×1180 top / bottom; at 390 the hook
//      says false. Halves ±1 px, each .o-scroll inside its own box, B's 8 buttons hidden (also after another
//      material and Ctrl+F in B), budget keys a: / b:, no console error.
//   c) B closed → A full screen: 0 px against the same size's a) frame.
//   d) D1-4 drawer: each side's contents drawer inside its own half (open, middle of opening / closing, ⇄), Chrome + WebKit.
// Usage: node scripts/iki-kitap-kontrol.mjs [output folder]   (port 5211, else A0_PORT=5210; exit 0 = all passed)
// The A0 helpers (SwiftShader flags, freePort, wait, the dev server, the process log) are imported, not copied.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

process.env.A0_PORT ??= '5211';
const A0 = await import('./okuyucu-tek-kitap-kareler.mjs');
const { ORIGIN, FLAGS, startPreview, launch, sha, json, openTopic, pixelDiff } = A0;
const { webkit } = await import('playwright-core');
// IKI_KITAP_SADECE=cekmece: only the D1-4 drawer check (both engines); the full run also does it last.
const SADECE_CEKMECE = process.env.IKI_KITAP_SADECE === 'cekmece';

const OUT = resolve(process.argv[2] ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/4-dilim1/D1-1/kilitli-kareler');
const DENIZ = process.argv[3] ? resolve(process.argv[3]) : null;
const d14Records = [];
const SIZES = ['390x844', '820x1180', '1180x820', '1920x1080'];
const LANGS = ['tr', 'en'];
const B_DUGMELER = ['oPenBtnB', 'oAraBtnB', 'oFotoB', 'oDosyaB', 'oOkuB', 'oSayfaEkleB', 'oCopB', 'oTocEditB'];

async function taze(browser, lang, width, height, { dsf = 1, motion = 'reduce', video } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dsf, reducedMotion: motion, ...(video ? { recordVideo: { dir: video, size: { width, height } } } : {}), timezoneId: 'Europe/Berlin', locale: lang === 'tr' ? 'tr-TR' : 'en-US', serviceWorkers: 'block' });
  const hatalar = [], engellenen = [];
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === ORIGIN ? route.continue() : route.abort());
    const page = await context.newPage();
    // a request to another origin is aborted by this script (as A0: no download, e.g. Google Fonts): its
    // "Failed to load resource" line is listed apart, not counted as the app's console error
    page.on('console', m => {
      if (m.type() !== 'error') return;
      const yer = m.location()?.url ?? '', h = { tur: 'console', metin: m.text(), yer };
      if (/^Failed to load resource: net::ERR_FAILED$/.test(m.text()) && yer && new URL(yer).origin !== ORIGIN) engellenen.push(h); else hatalar.push(h);
    });
    page.on('pageerror', e => hatalar.push({ tur: 'pageerror', metin: String(e) }));
    page.on('requestfailed', r => { if (new URL(r.url()).origin === ORIGIN) hatalar.push({ tur: 'istek', metin: `${r.failure()?.errorText} ${r.url()}` }); });
    page.setDefaultTimeout(30000);
    await page.clock.setFixedTime(new Date('2026-12-05T11:00:00.000Z'));
    await page.addInitScript(() => {
      // the language-return entry opens the sample book on the desk (as the A0 frames); storage stays fresh
      if (!sessionStorage.getItem('defter-dil-donus')) sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '*:not(#reader):not(#readerB),*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';
        document.head.append(style);
      }, { once: true });
    });
    await page.goto(`${ORIGIN}/?demo&ikiKitap=1&lang=${lang}`, { waitUntil: 'load' });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#reader:not([hidden])').waitFor();
    // Disabling CSS motion does not finish the desk book's JavaScript timers. In single-page mode
    // an early Next click is ignored while the cover is busy, leaving openTopic on the title forever.
    // A real page must exist and both cover/turn layers must be gone before topic navigation starts.
    await page.waitForFunction(() => {
      const spread = document.getElementById('spread');
      return !!spread?.querySelector('.slot .page') && !spread.querySelector('.leaf, .single-turn')
        && !spread.classList.contains('closed');
    });
    return { context, page, hatalar, engellenen };
  } catch (e) { await context.close(); throw e; }
}

// Like A0's settle, for both sides: every page inside its own list's view is drawn, then three equal frames.
async function sabitle(page) {
  await page.waitForFunction(() => !document.querySelector('#toast')?.classList.contains('show'));
  await page.waitForFunction(() => [...document.querySelectorAll('#okuyucu .o-page, #okuyucuB .o-page')].every(e => {
    const r = e.getBoundingClientRect(), s = e.closest('.o-scroll')?.getBoundingClientRect();
    if (!s || r.width === 0 || r.height === 0 || s.width === 0) return true;
    return r.bottom <= s.top || r.top >= s.bottom || e.classList.contains('ready');
  }), null, { timeout: 30000 });
  await page.mouse.move(0, 0);
  await page.evaluate(async () => { await document.fonts.ready; for (const a of document.getAnimations()) try { a.finish(); } catch { a.cancel(); } if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  let prev = '', same = 0;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(200);
    const b = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const h = sha(b); same = h === prev ? same + 1 : 0; prev = h;
    if (same >= 2) return b;
  }
  throw new Error('Ekran 6 saniyede kararlı hale gelmedi.');
}

const dugmeOlcu = page => page.evaluate(() => {
  const d = document.getElementById('oYanina');
  if (!d) return { var: false };
  const r = d.getBoundingClientRect(), a = getComputedStyle(d, '::after'), span = d.querySelector('span');
  const px = v => (v === 'auto' ? 0 : parseFloat(v));
  const kap = document.getElementById('reader').getBoundingClientRect().width;
  return {
    var: true, gorunur: !d.hidden && r.width > 0, x: r.x, y: r.y, w: r.width, h: r.height,
    dokunmaW: r.width - px(a.left) - px(a.right), dokunmaH: r.height - px(a.top) - px(a.bottom),
    yalnizIkon: !span || getComputedStyle(span).display === 'none', kutuGenislik: kap,
    kalemSolunda: d.nextElementSibling?.id === 'oPenBtn',
    metin: d.textContent.trim(), etiket: d.getAttribute('aria-label'), baslik: d.title,
  };
});

const bOlcu = (page, dugmeler) => page.evaluate(dugmeler => {
  const r = id => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  return {
    durum: window.__ikiKitap.durum(),
    aScroll: r('oScroll'), bScroll: r('oScrollB'), aKitap: r('oKitap'), bKitap: r('oKitapB'),
    gizli: Object.fromEntries(dugmeler.map(id => { const e = document.getElementById(id); return [id, !!e && e.hidden && e.hasAttribute('hidden') && e.getBoundingClientRect().width === 0]; })),
    sinif: document.getElementById('app').className, readerB: document.querySelectorAll('#readerB').length,
    aAra: !document.getElementById('oAra').hidden, bAra: !document.getElementById('oAraB')?.hidden,
    bZoom: document.getElementById('okuyucuB')?.classList.contains('zoomed') ?? false,
  };
}, dugmeler);

const icinde = (ic, dis) => !!ic && !!dis && ic.x >= dis.x - 0.5 && ic.y >= dis.y - 0.5 && ic.x + ic.w <= dis.x + dis.w + 0.5 && ic.y + ic.h <= dis.y + dis.h + 0.5;

// D1-4 real panel selection, both contents and topic toolbars, CSS motion, keyboard and closing.
const assert = (yes, message) => { if (!yes) throw new Error(message); };
const sameBox = (a, b) => ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) <= 1);
async function selectBook(page, id = 'lineer-cebir', source = 'sirt') {
  await page.waitForFunction(() => window.__ikiKitap?.durum().panel.acik === false);
  if (source === 'sirt') await page.evaluate(id => window.__ikiKitapDeney.rafa(id, 1), id);
  await page.locator('#oYanina').click();
  await page.locator('.ik-raf').first().waitFor();
  if (source === 'sirt') {
    await page.locator('.ik-raf[data-raf="1"]').click();
    await page.locator(`.ik-sirt[data-id="${id}"]`).waitFor();
    await page.waitForFunction(() => !window.__ikiKitap.durum().panel.gecis);
    // Synchronous double activation: the second event must not open another B.
    await page.locator(`.ik-sirt[data-id="${id}"]`).evaluate(e => { window.__d14ShelfTitle = document.querySelector('#ikPanel h2')?.textContent; e.click(); e.click(); });
  } else {
    await page.locator('.ik-arrivals').click();
    await page.locator(`.ik-panel-row[data-id="${id}"]`).click();
  }
  await page.waitForFunction(() => window.__ikiKitap.durum().acik);
}
async function toolbar(page, selector) {
  return page.locator(selector).evaluate(e => {
    const r = e.getBoundingClientRect();
    const buttons = [...e.querySelectorAll('.o-yer, #oCloseB, #rCloseB')].map(b => {
      const x = b.getBoundingClientRect(); return { label: b.getAttribute('aria-label'), w: x.width, h: x.height };
    });
    const children = [...e.children].filter(x => x.getBoundingClientRect().width > 0);
    return { buttons, overflow: Math.max(0, e.scrollWidth - e.clientWidth), outside: children.some(c => {
      const x = c.getBoundingClientRect(); return x.x < r.x - 1 || x.right > r.right + 1;
    }) };
  });
}
async function transitionFrames(page) {
  const dir = join(DENIZ, '3-gecis-kareler'); mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page), frames = [], start = Date.now();
  cdp.on('Page.screencastFrame', frame => {
    const file = `${String(frames.length + 1).padStart(4, '0')}.jpg`;
    writeFileSync(join(dir, file), Buffer.from(frame.data, 'base64'));
    frames.push({ file, ms: Date.now() - start, timestamp: frame.metadata.timestamp });
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1180, maxHeight: 820, everyNthFrame: 2 });
  const done = new Promise(resolve => setTimeout(async () => {
    await cdp.send('Page.stopScreencast').catch(() => {});
    json(join(dir, 'kareler.json'), { sureMs: Date.now() - start, frames }); resolve();
  }, 8000));
  return { done };
}
async function d14(browser) {
  for (const [w, h, lang, motion, dsf] of [[1180,820,'tr','no-preference',1], [820,1180,'tr','no-preference',1], [1920,1080,'tr','no-preference',1],
    [1180,820,'en','reduce',1], [820,1180,'en','reduce',1], [1180,820,'tr','reduce',1],
    ...(DENIZ ? [[1180,820,'tr','no-preference',2], [820,1180,'tr','no-preference',2]] : [])]) {
    const rec = { boy: `${w}x${h}`, dil: lang, motion, dsf, sorunlar: [] }; d14Records.push(rec);
    let t;
    try {
      t = await taze(browser, lang, w, h, { dsf, motion }); const { page } = t;
      await openTopic(page);
      const prefix = `d14-${w}x${h}-${lang}-${motion}-${dsf}`;
      const before = await sabitle(page); writeFileSync(join(OUT, `${prefix}-a.png`), before);
      const aState = await page.locator('#oScroll').evaluate(e => ({ top: e.scrollTop, zoom: document.querySelector('#okuyucu').classList.contains('zoomed') }));
      const capture = DENIZ && dsf === 2 && w === 1180 ? await transitionFrames(page) : null;
      await selectBook(page);
      rec.gecis = await page.locator('#readerB').evaluate(e => { const s = getComputedStyle(e); return { animasyonMs: parseFloat(s.animationDuration) * 1000, opaklikMs: parseFloat(s.transitionDuration) * 1000 }; });
      rec.gecisMs = Math.max(rec.gecis.animasyonMs, rec.gecis.opaklikMs);
      assert(rec.gecisMs <= 300 && (motion !== 'reduce' || rec.gecisMs === 0), 'Geçiş süresi');
      await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
      await page.locator('#spreadB [data-u][data-t]').first().waitFor();
      if (await page.locator('#spreadB .tp .shelf').count()) {
        rec.rafEtiketi = await page.locator('#spreadB .tp .shelf').textContent();
        assert(rec.rafEtiketi.includes(await page.evaluate(() => window.__d14ShelfTitle)), 'B kapağının raf adı');
      }
      rec.icindekiler = await toolbar(page, '#readerB > .r-top');
      assert(await page.locator('#ikPanel').count() === 0 && await page.locator('#readerB').count() === 1, 'Panel kapanışı / tek B');
      assert(await page.locator('#rBookB').textContent() !== await page.locator('#oBook').textContent(), 'Farklı kitap seçimi');
      await sabitle(page);
      if (DENIZ && dsf === 2 && w === 820) await page.screenshot({ path: join(DENIZ, '2-ipad-dik-b-icindekiler.png') });
      // Both controls also work on the contents screen.
      const contentsBox = await page.evaluate(() => window.__ikiKitap.durum());
      await page.locator('#readerB > .r-top .o-yer').click();
      rec.icindekilerTakas = await page.evaluate(() => window.__ikiKitap.durum());
      assert(sameBox(contentsBox.aKutu, rec.icindekilerTakas.bKutu) && sameBox(contentsBox.bKutu, rec.icindekilerTakas.aKutu), 'İçindekiler takası');
      await page.locator('#readerB > .r-top .o-yer').click();
      await page.locator('#spreadB [data-u][data-t]').first().click();
      await page.locator('#okuyucuB .o-page canvas').first().waitFor(); await sabitle(page);
      rec.konu = await toolbar(page, '#okuyucuB .o-top');
      rec.aUst = await toolbar(page, '#okuyucu .o-top');
      assert(rec.aUst.overflow === 0 && !rec.aUst.outside, `A üst satır taşması ${JSON.stringify(rec.aUst)}`);
      if (DENIZ && dsf === 2 && w === 1180) await page.screenshot({ path: join(DENIZ, '1-ipad-yatay-iki-konu.png') });
      await capture?.done;
      for (const bar of [rec.icindekiler, rec.konu]) assert(bar.buttons.length === 2 && bar.buttons.every(b => b.w >= 44 && b.h >= 44) && bar.overflow === 0 && !bar.outside, `Düğme / taşma ${JSON.stringify(bar)}`);
      await page.evaluate(() => { window.__d14Canvas = [...document.querySelectorAll('#okuyucu canvas, #okuyucuB canvas')]; });
      const original = await page.evaluate(() => window.__ikiKitap.durum());
      await page.locator('#okuyucuB .o-yer').click();
      rec.takas = await page.evaluate(() => ({ ...window.__ikiKitap.durum(), canvasAyni: window.__d14Canvas.length === document.querySelectorAll('#okuyucu canvas, #okuyucuB canvas').length && window.__d14Canvas.every((c,i) => c === [...document.querySelectorAll('#okuyucu canvas, #okuyucuB canvas')][i]) }));
      assert(sameBox(original.aKutu, rec.takas.bKutu) && sameBox(original.bKutu, rec.takas.aKutu) && rec.takas.canvasAyni, 'Konu takası / canvas kimliği');
      await page.locator('#okuyucuB .o-yer').click();
      assert(sameBox(original.aKutu, (await page.evaluate(() => window.__ikiKitap.durum())).aKutu), 'İkinci takas başa dönmedi');
      await page.locator('#oCloseB').click(); await page.waitForTimeout(600);
      const after = await sabitle(page); writeFileSync(join(OUT, `${prefix}-son.png`), after);
      rec.pikselFarki = await pixelDiff(join(OUT, `${prefix}-a.png`), join(OUT, `${prefix}-son.png`), join(OUT, `${prefix}-fark.png`));
      assert(rec.pikselFarki === 0, `A tam ekran ${rec.pikselFarki} px`);
      assert(JSON.stringify(aState) === JSON.stringify(await page.locator('#oScroll').evaluate(e => ({ top: e.scrollTop, zoom: document.querySelector('#okuyucu').classList.contains('zoomed') }))), 'A sayfa/yakınlık');
      assert(!(await page.evaluate(() => window.__ikiKitap.durum().butceAnahtarlari)).some(k => k.startsWith('b:')), 'B bütçesi kaldı');
      // Same book opens in contents, × there closes only B.
      await selectBook(page, 'programlamaya-giris'); await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
      await page.locator('#spreadB [data-u][data-t]').first().click();
      await page.locator('#okuyucuB .o-page canvas').first().waitFor(); await sabitle(page);
      const readPages = () => page.evaluate(() => ({ a: document.getElementById('oPno').textContent, b: document.getElementById('oPnoB').textContent }));
      const pagesBefore = await readPages();
      await page.locator('#oBookB').click(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
      rec.okB = await readPages(); assert(rec.okB.a === pagesBefore.a && rec.okB.b !== pagesBefore.b, 'Ok tuşu B odağı');
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
      await page.locator('#oBook').click(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
      rec.okA = await readPages(); assert(rec.okA.a !== pagesBefore.a && rec.okA.b === pagesBefore.b, 'Ok tuşu A odağı');
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
      await page.locator('#oCloseB').click(); assert(!await page.evaluate(() => window.__ikiKitap.durum().acik), 'Aynı kitap B ×');
      await selectBook(page); await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
      await page.locator('#rCloseB').click(); assert(!await page.evaluate(() => window.__ikiKitap.durum().acik), 'İçindekiler ×');
      await selectBook(page); await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
      await page.locator('#oTocBtn').click(); await page.keyboard.press('Escape');
      await page.locator('#oToc').waitFor({ state: 'hidden' });
      assert(await page.evaluate(() => window.__ikiKitap.durum().acik) && await page.locator('#oToc').isHidden(), 'Esc önce katman');
      await page.keyboard.press('Escape'); assert(!await page.evaluate(() => window.__ikiKitap.durum().acik) && await page.locator('#okuyucu').isVisible(), 'Esc sonra B');
      await selectBook(page); await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
      await page.locator('#oClose').click(); await page.waitForTimeout(400);
      assert(await page.locator('#okuyucu').isHidden() && await page.locator('#readerB').isHidden(), 'A Kapat');
      if (w === 1180 && lang === 'tr' && motion === 'reduce' && dsf === 1) {
        await openTopic(page);
        const scroll = await page.locator('#oScroll').boundingBox();
        await page.mouse.move(scroll.x + scroll.width / 2, scroll.y + scroll.height / 3);
        await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
        await page.waitForTimeout(600);
        const zoomState = () => page.evaluate(() => ({ zoomed: document.getElementById('okuyucu').classList.contains('zoomed'), width: document.getElementById('oPages').style.width, page: document.getElementById('oPno').textContent }));
        rec.yakinOnce = await zoomState(); assert(rec.yakinOnce.zoomed, 'A yakınlaştırma kurulamadı');
        await selectBook(page); await page.locator('#rCloseB').click(); await page.waitForTimeout(600);
        rec.yakinSonra = await zoomState(); assert(JSON.stringify(rec.yakinOnce) === JSON.stringify(rec.yakinSonra), 'B kapandıktan sonra A yakınlığı/sayfası');
      }
      rec.konsolHatasi = t.hatalar.length; assert(rec.konsolHatasi === 0, JSON.stringify(t.hatalar));
    } catch(e) { rec.sorunlar.push(e.stack ?? String(e)); }
    finally { await t?.context.close(); }
    json(join(OUT, 'd14-sonuc.json'), d14Records); console.log(`D1-4 ${rec.boy} ${lang} ${motion} dsf${dsf}: ${rec.sorunlar.join(' | ') || 'tamam'}`);
  }
}

// D1-4 drawer: each side's contents drawer stays inside its own half, open and at the middle frame of its
// opening / closing transition (paused there), before and after ⇄, in Chrome and WebKit (the iPad's engine).
// "Seen" = the drawer's box cut by every ancestor that clips; the other half's pixels must not change.
const cekmeceKayitlari = [];
const TARAF = {
  A: { pane: 'reader', btn: 'oTocBtn', toc: 'oToc', close: 'oTocClose', other: 'readerB' },
  B: { pane: 'readerB', btn: 'oTocBtnB', toc: 'oTocB', close: 'oTocCloseB', other: 'reader' },
};
const cekmeceOlcu = (page, ids) => page.evaluate(ids => {
  const kutu = r => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top });
  const toc = document.getElementById(ids.toc), r = toc.getBoundingClientRect();
  let g = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  for (let p = toc.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const q = p.getBoundingClientRect();
    g = { left: Math.max(g.left, q.left), top: Math.max(g.top, q.top), right: Math.min(g.right, q.right), bottom: Math.min(g.bottom, q.bottom) };
  }
  g = { left: Math.max(g.left, 0), top: Math.max(g.top, 0), right: Math.min(g.right, innerWidth), bottom: Math.min(g.bottom, innerHeight) };
  const bos = g.right <= g.left || g.bottom <= g.top;
  const pane = document.getElementById(ids.pane);
  return { kutu: kutu(r), gorunen: bos ? null : kutu(g), bolme: kutu(pane.getBoundingClientRect()), diger: kutu(document.getElementById(ids.other).getBoundingClientRect()),
    gizli: toc.hidden, transform: getComputedStyle(toc).transform, tasma: getComputedStyle(pane).overflowX };
}, ids);
// The drawer's own transform transition, paused at its middle (null: this engine started none, e.g. Chrome
// gives a just-shown element no opening transition).
async function ortaKare(page, id) {
  return page.evaluate(id => new Promise(res => {
    const t0 = performance.now();
    const bak = () => {
      const a = document.getElementById(id).getAnimations().find(x => x.transitionProperty === 'transform');
      if (a) { a.pause(); const d = a.effect.getTiming().duration; a.currentTime = d / 2; requestAnimationFrame(() => requestAnimationFrame(() => res({ sureMs: d, ortaMs: d / 2 }))); }
      else if (performance.now() - t0 > 150) res(null);
      else requestAnimationFrame(bak);
    };
    bak();
  }), id);
}
const bitir = (page, id) => page.evaluate(id => { for (const a of document.getElementById(id).getAnimations()) a.finish(); }, id);
async function cekmece(browsers) {
  const SON_DENIZ = { '1180x820': '3-ipad-yatay-b-icindekiler-cekmece.png', '820x1180': '4-ipad-dik-b-icindekiler-cekmece.png' };
  const durumlar = [];
  for (const [motor] of browsers) for (const [w, h] of [[1180, 820], [820, 1180], [640, 600]]) durumlar.push([motor, w, h, 1]);
  if (DENIZ) for (const boy of Object.keys(SON_DENIZ)) durumlar.push(['chrome', ...boy.split('x').map(Number), 2]);
  for (const [motor, w, h, dsf] of durumlar) {
    const browser = browsers.find(b => b[0] === motor)[1];
    const rec = { motor, boy: `${w}x${h}`, dsf, olcumler: [], sorunlar: [] }; cekmeceKayitlari.push(rec);
    let t;
    try {
      t = await taze(browser, 'tr', w, h, { dsf, motion: 'no-preference' }); const { page } = t;
      await openTopic(page);
      await selectBook(page); await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
      await page.locator('#spreadB [data-u][data-t]').first().click();
      await page.locator('#okuyucuB .o-page canvas').first().waitFor(); await sabitle(page);
      // only now (the way to B as in d14): drop taze's "no transitions" style, the drawer's own transition is measured
      await page.evaluate(() => [...document.querySelectorAll('style')].find(s => s.textContent.startsWith('*:not(#reader):not(#readerB)'))?.remove());
      for (const takas of [false, true]) {
        if (takas) { await page.locator('#okuyucuB .o-yer').click(); await page.waitForTimeout(400); await sabitle(page); }
        for (const taraf of ['B', 'A']) {
          const ids = TARAF[taraf], ad = `${motor}-${w}x${h}-dsf${dsf}${takas ? '-takas' : ''}-${taraf}`;
          const o = { ad, takas, taraf };
          const digerKutu = (await cekmeceOlcu(page, ids)).diger;
          const klip = { x: digerKutu.x, y: digerKutu.y, width: digerKutu.w, height: digerKutu.h };
          const digerOnce = await page.screenshot({ clip: klip, caret: 'hide' });
          const kontrol = async (adim, orta) => {
            const m = await cekmeceOlcu(page, ids); o[adim] = { ...m, orta };
            if (!m.gorunen || !icinde(m.gorunen, m.bolme)) rec.sorunlar.push(`${ad} ${adim}: görünen çekmece ${JSON.stringify(m.gorunen)} kendi bölmesi ${JSON.stringify(m.bolme)} dışında`);
            const digerSimdi = await page.screenshot({ clip: klip, caret: 'hide' });
            o[adim].digerFark = sha(digerOnce) === sha(digerSimdi) ? 0 : -1;
            if (o[adim].digerFark !== 0) {
              writeFileSync(join(OUT, `cekmece-${ad}-${adim}-diger-once.png`), digerOnce); writeFileSync(join(OUT, `cekmece-${ad}-${adim}-diger.png`), digerSimdi);
              o[adim].digerFark = await pixelDiff(join(OUT, `cekmece-${ad}-${adim}-diger-once.png`), join(OUT, `cekmece-${ad}-${adim}-diger.png`));
              rec.sorunlar.push(`${ad} ${adim}: öbür bölmede ${o[adim].digerFark} piksel değişti`);
            }
            return m;
          };
          await page.locator(`#${ids.btn}`).click();
          const acOrta = await ortaKare(page, ids.toc);
          if (acOrta) { await kontrol('acilisOrta', acOrta); await page.screenshot({ path: join(OUT, `cekmece-${ad}-acilis-orta.png`) }); }
          await bitir(page, ids.toc); await page.waitForTimeout(100);
          const acik = await kontrol('acik', null);
          if (acik.gizli || acik.transform !== 'none' || !icinde(acik.kutu, acik.bolme)) rec.sorunlar.push(`${ad} açık: kutu ${JSON.stringify(acik.kutu)} bölme ${JSON.stringify(acik.bolme)} ${acik.transform}`);
          await page.screenshot({ path: join(OUT, `cekmece-${ad}-acik.png`) });
          if (DENIZ && dsf === 2 && taraf === 'B' && !takas) await page.screenshot({ path: join(DENIZ, SON_DENIZ[`${w}x${h}`]) });
          await page.locator(`#${ids.close}`).click();
          const kapOrta = await ortaKare(page, ids.toc);
          if (!kapOrta) rec.sorunlar.push(`${ad}: kapanış geçişi bulunamadı`);
          else { await kontrol('kapanisOrta', kapOrta); await page.screenshot({ path: join(OUT, `cekmece-${ad}-kapanis-orta.png`) }); }
          await bitir(page, ids.toc);
          await page.locator(`#${ids.toc}`).waitFor({ state: 'hidden' });
          rec.olcumler.push(o);
        }
      }
      rec.konsolHatasi = t.hatalar.length; if (t.hatalar.length) rec.sorunlar.push(JSON.stringify(t.hatalar));
    } catch (e) { rec.sorunlar.push(e.stack ?? String(e)); }
    finally { await t?.context.close(); }
    json(join(OUT, 'cekmece-sonuc.json'), cekmeceKayitlari);
    console.log(`Çekmece ${motor} ${rec.boy} dsf${dsf}: ${rec.sorunlar.join(' | ') || 'tamam'}`);
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true }); if (DENIZ) mkdirSync(DENIZ, { recursive: true });
  const server = await startPreview(true);
  const kayitlar = [], hatalarHepsi = [], basla = Date.now();
  let browser, wk;
  try {
    browser = await launch();
    for (const size of SADECE_CEKMECE ? [] : SIZES) for (const lang of LANGS) {
      const [W, H] = size.split('x').map(Number);
      const ad = `${size}-${lang}`;
      const k = { ad, boy: size, dil: lang, sorunlar: [] };
      const sorun = m => k.sorunlar.push(m);
      let context;
      try {
        const t = await taze(browser, lang, W, H); context = t.context;
        const { page } = t;
        await openTopic(page);
        // a) A alone (+ the button)
        const aKare = await sabitle(page);
        writeFileSync(join(OUT, `a-${ad}.png`), aKare); k.a = { sha256: sha(aKare) };
        k.a.dugme = await dugmeOlcu(page);
        const d = k.a.dugme;
        if (W < 600) { if (d.var && d.gorunur) sorun('390: düğme görünmemeliydi'); }
        else {
          if (!d.gorunur) sorun('düğme görünmüyor');
          if (!(d.dokunmaW >= 44 && d.dokunmaH >= 44)) sorun(`dokunma alanı ${d.dokunmaW}×${d.dokunmaH} < 44`);
          if (!d.kalemSolunda) sorun('düğme Kalem\'in hemen solunda değil');
          if (d.yalnizIkon !== (d.kutuGenislik <= 1024)) sorun(`yalnız ikon ${d.yalnizIkon}, kutu ${d.kutuGenislik}`);
        }
        // b) B open (the dev hook, A's book and topic)
        const acildi = await page.evaluate(() => window.__ikiKitap.ac());
        k.b = { acildi };
        if (W < 600) {
          if (acildi !== false) sorun('390: kanca false dönmeliydi');
          k.b.durum = await page.evaluate(() => window.__ikiKitap.durum());
          if (k.b.durum.acik || await page.locator('#readerB').count()) sorun('390: B kurulmamalıydı');
        } else {
          if (acildi !== true) sorun('B açılmadı');
          await page.locator('#okuyucuB:not([hidden])').waitFor();
          await page.locator('#okuyucuB .o-page canvas').first().waitFor();
          await page.waitForTimeout(700);
          const bKare = await sabitle(page);
          writeFileSync(join(OUT, `b-${ad}.png`), bKare); k.b.sha256 = sha(bKare);
          const o = await bOlcu(page, B_DUGMELER);
          k.b.olcu = o;
          const { aKutu, bKutu, duzen, butceAnahtarlari } = o.durum;
          const yan = W >= H;
          if (duzen !== (yan ? 'yan' : 'ust')) sorun(`düzen ${duzen}`);
          const yarim = (yan ? W : H) / 2;
          if (yan) {
            if (Math.abs(aKutu.w - yarim) > 1 || Math.abs(bKutu.w - yarim) > 1 || Math.abs(bKutu.x - yarim) > 1 || aKutu.x !== 0 || aKutu.h !== H || bKutu.h !== H) sorun(`yarılar değil: ${JSON.stringify({ aKutu, bKutu })}`);
          } else if (Math.abs(aKutu.h - yarim) > 1 || Math.abs(bKutu.h - yarim) > 1 || Math.abs(bKutu.y - yarim) > 1 || aKutu.y !== 0 || aKutu.w !== W || bKutu.w !== W) sorun(`yarılar değil: ${JSON.stringify({ aKutu, bKutu })}`);
          if (!icinde(o.aScroll, aKutu) || o.aScroll.w <= 0) sorun(`A .o-scroll kutusunda değil ${JSON.stringify(o.aScroll)}`);
          if (!icinde(o.bScroll, bKutu) || o.bScroll.w <= 0) sorun(`B .o-scroll kutusunda değil ${JSON.stringify(o.bScroll)}`);
          // D2-2: a B button must be hidden only while the flag keeps its feature off (read in the page, as bYakinlasir)
          const bKapali = await page.evaluate(async () => ({ ...(await import('/src/okuma/ikiKitapBayrak.ts')).B_KAPALI }));
          const kapaliMi = id => id === 'oPenBtnB' ? bKapali.kalem : id === 'oAraBtnB' ? bKapali.arama : bKapali.driveYaz;
          for (const [id, g] of Object.entries(o.gizli)) if (kapaliMi(id) && !g) sorun(`B'de ${id} görünüyor`);
          if (!butceAnahtarlari.length || butceAnahtarlari.some(x => !/^[ab]:/.test(x)) || !butceAnahtarlari.some(x => x.startsWith('a:')) || !butceAnahtarlari.some(x => x.startsWith('b:'))) sorun(`bütçe anahtarları ${butceAnahtarlari.join(',')}`);
          if (o.readerB !== 1) sorun(`#readerB sayısı ${o.readerB}`);
          if (!await page.locator('#oYanina').isHidden()) sorun('B açıkken A\'daki düğme görünüyor');
          // B: another material (the buttons stay hidden), Ctrl+F (no search), Ctrl + wheel (zoom only as the flag says)
          const sekmeler = page.locator('#oTabsB [data-kind]:not([aria-selected="true"])');
          k.b.baskaMateryal = await sekmeler.count() > 0;
          if (k.b.baskaMateryal) { await sekmeler.first().click(); await page.waitForTimeout(1200); }
          const baslik = await page.locator('#oBookB').boundingBox();
          await page.mouse.click(baslik.x + 4, baslik.y + baslik.height / 2);   // touch B (focus)
          await page.keyboard.press('Control+f');
          const sb = await page.locator('#oScrollB').boundingBox();
          await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 3);
          // B's zoom flag as the served code has it (D2-1 turns it on): the same module the app imports, read in the
          // page, so the check follows ikiKitapBayrak.ts in whichever tree runs it (no copy of the value here).
          const bYakinlasir = await page.evaluate(async () => (await import('/src/okuma/ikiKitapBayrak.ts')).B_KAPALI.yakinlasma === false);
          const aOnce = await page.screenshot({ clip: { x: aKutu.x, y: aKutu.y, width: aKutu.w, height: aKutu.h }, animations: 'disabled', caret: 'hide' });
          await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
          await page.waitForTimeout(900);
          const sonra = await bOlcu(page, B_DUGMELER);
          const aSonra = await page.screenshot({ clip: { x: aKutu.x, y: aKutu.y, width: aKutu.w, height: aKutu.h }, animations: 'disabled', caret: 'hide' });
          const aZoom = await page.evaluate(() => document.getElementById('okuyucu')?.classList.contains('zoomed') ?? false);
          writeFileSync(join(OUT, `b-${ad}-a-once.png`), aOnce); writeFileSync(join(OUT, `b-${ad}-a-sonra.png`), aSonra);
          const aDegisen = await pixelDiff(join(OUT, `b-${ad}-a-once.png`), join(OUT, `b-${ad}-a-sonra.png`), join(OUT, `b-${ad}-a-yan-yana.png`));
          k.b.sonra = { gizli: sonra.gizli, aAra: sonra.aAra, bAra: sonra.bAra, bYakinlasir, bZoom: sonra.bZoom, aZoom, aDegisenPiksel: aDegisen, butceAnahtarlari: sonra.durum.butceAnahtarlari };
          for (const [id, g] of Object.entries(sonra.gizli)) if (kapaliMi(id) && !g) sorun(`materyal/kısayol sonrası B'de ${id} görünüyor`);
          if (sonra.aAra || (bKapali.arama && sonra.bAra)) sorun('Ctrl+F B odaktayken arama açtı');
          if (!bKapali.arama && !sonra.bAra) sorun('Ctrl+F B odaktayken B\'nin araması açılmadı (bayrak açık)');
          if (!bYakinlasir && (sonra.bZoom || sonra.durum.butceAnahtarlari.some(x => x.startsWith('b:detay')))) sorun('B yakınlaştı (bayrak kapalı)');
          if (bYakinlasir && !sonra.bZoom) sorun('B yakınlaşmadı (bayrak açık)');
          if (aZoom || aDegisen !== 0) sorun(`B'de Ctrl+tekerlek A'yı etkiledi: zoomed ${aZoom}, ${aDegisen} piksel`);
          // c) B closed → A full screen
          await page.evaluate(() => window.__ikiKitap.kapat());
          await page.waitForTimeout(600);
          const cKare = await sabitle(page);
          writeFileSync(join(OUT, `c-${ad}.png`), cKare);
          const cDurum = await page.evaluate(() => ({ ...window.__ikiKitap.durum(), sinif: document.getElementById('app').className, bGizli: document.getElementById('readerB').hidden, dugme: !document.getElementById('oYanina').hidden }));
          k.c = { sha256: sha(cKare), durum: cDurum, degisenPiksel: await pixelDiff(join(OUT, `a-${ad}.png`), join(OUT, `c-${ad}.png`), join(OUT, `c-${ad}-yan-yana.png`)) };
          if (k.c.degisenPiksel !== 0) sorun(`c) a) karesinden ${k.c.degisenPiksel} piksel farklı`);
          if (cDurum.acik || cDurum.sinif.includes('ik-') || !cDurum.bGizli || !cDurum.dugme || cDurum.butceAnahtarlari.some(x => x.startsWith('b:'))) sorun(`c) durum ${JSON.stringify(cDurum)}`);
        }
        k.konsolHatalari = t.hatalar;
        k.engellenenDisIstek = t.engellenen.map(h => h.yer);
        if (t.hatalar.length) sorun(`${t.hatalar.length} konsol hatası`);
        hatalarHepsi.push(...t.hatalar.map(h => ({ ad, ...h })));
      } catch (e) { sorun('HATA: ' + (e?.stack ?? e)); }
      finally { await context?.close(); }
      kayitlar.push(k);
      json(join(OUT, 'sonuc.json'), { kayitlar });
      console.log(`${ad}: ${k.sorunlar.length ? k.sorunlar.join(' | ') : 'tamam'}`);
    }
    if (!SADECE_CEKMECE) await d14(browser);
    wk = await webkit.launch({ headless: true });
    await cekmece([['chrome', browser], ['webkit', wk]]);
  } finally { await browser?.close(); await wk?.close(); await server.stop(); }
  const kareler = kayitlar.flatMap(k => [k.a?.sha256 && `a-${k.ad}.png`, k.b?.sha256 && `b-${k.ad}.png`, k.c?.sha256 && `c-${k.ad}.png`]).filter(Boolean);
  const gecti = kayitlar.length === (SADECE_CEKMECE ? 0 : SIZES.length * LANGS.length) && kayitlar.every(k => !k.sorunlar.length) && d14Records.every(k => !k.sorunlar.length)
    && cekmeceKayitlari.length >= 6 && cekmeceKayitlari.every(k => !k.sorunlar.length);
  const ozet = {
    gecti, d14: d14Records, cekmece: cekmeceKayitlari, saniye: (Date.now() - basla) / 1000, sunucu: `vite dev ${ORIGIN}`, adres: '/?demo&ikiKitap=1&lang=tr|en', flags: FLAGS,
    a: kayitlar.filter(k => k.a?.sha256).length, b: kayitlar.filter(k => k.b?.sha256).length,
    red390: kayitlar.filter(k => k.boy === '390x844').map(k => ({ ad: k.ad, acildi: k.b?.acildi, durum: k.b?.durum })),
    c0px: kayitlar.filter(k => k.c).map(k => ({ ad: k.ad, degisenPiksel: k.c.degisenPiksel })),
    konsolHatasi: hatalarHepsi.length, engellenenDisIstek: [...new Set(kayitlar.flatMap(k => k.engellenenDisIstek ?? []))], kareler, kayitlar,
  };
  json(join(OUT, 'sonuc.json'), ozet);
  console.log(`Sonuç: a ${ozet.a}, b ${ozet.b}, c ${ozet.c0px.length}, çekmece ${cekmeceKayitlari.filter(k => !k.sorunlar.length).length}/${cekmeceKayitlari.length}, konsol hatası ${ozet.konsolHatasi}, çıkış ${gecti ? 0 : 1}`);
  return gecti ? 0 : 1;
}

try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
