// D1-1: two books side by side, the locked address (?demo&ikiKitap=1), Klasik room, Vite dev server (the
// window.__ikiKitap dev hook), 4 sizes × TR/EN. No Google account, nothing written to Drive or to the repo.
//   a) A alone + "Yanına kitap aç" (8 frames): shown at 820/1180/1920 with a ≥ 44 × 44 tap area, absent at 390;
//      up to a 1024 px reader only the icon.
//   b) B open with A's book (6 frames): 1180×820 and 1920×1080 left / right, 820×1180 top / bottom; at 390 the hook
//      says false. Halves ±1 px, each .o-scroll inside its own box, B's 8 buttons hidden (also after another
//      material and Ctrl+F in B), budget keys a: / b:, no console error.
//   c) B closed → A full screen: 0 px against the same size's a) frame.
// Usage: node scripts/iki-kitap-kontrol.mjs [output folder]   (port 5211, else A0_PORT=5210; exit 0 = all passed)
// The A0 helpers (SwiftShader flags, freePort, wait, the dev server, the process log) are imported, not copied.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

process.env.A0_PORT ??= '5211';
const A0 = await import('./okuyucu-tek-kitap-kareler.mjs');
const { ORIGIN, FLAGS, startPreview, launch, sha, json, openTopic, pixelDiff } = A0;

const OUT = resolve(process.argv[2] ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/4-dilim1/D1-1/kilitli-kareler');
const SIZES = ['390x844', '820x1180', '1180x820', '1920x1080'];
const LANGS = ['tr', 'en'];
const B_DUGMELER = ['oPenBtnB', 'oAraBtnB', 'oFotoB', 'oDosyaB', 'oOkuB', 'oSayfaEkleB', 'oCopB', 'oTocEditB'];

async function taze(browser, lang, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Europe/Berlin', locale: lang === 'tr' ? 'tr-TR' : 'en-US', serviceWorkers: 'block' });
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
        style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';
        document.head.append(style);
      }, { once: true });
    });
    await page.goto(`${ORIGIN}/?demo&ikiKitap=1&lang=${lang}`, { waitUntil: 'load' });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#reader:not([hidden])').waitFor();
    await page.waitForTimeout(800);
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

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await startPreview(true);
  const kayitlar = [], hatalarHepsi = [], basla = Date.now();
  let browser;
  try {
    browser = await launch();
    for (const size of SIZES) for (const lang of LANGS) {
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
          for (const [id, g] of Object.entries(o.gizli)) if (!g) sorun(`B'de ${id} görünüyor`);
          if (!butceAnahtarlari.length || butceAnahtarlari.some(x => !/^[ab]:/.test(x)) || !butceAnahtarlari.some(x => x.startsWith('a:')) || !butceAnahtarlari.some(x => x.startsWith('b:'))) sorun(`bütçe anahtarları ${butceAnahtarlari.join(',')}`);
          if (o.readerB !== 1) sorun(`#readerB sayısı ${o.readerB}`);
          if (!await page.locator('#oYanina').isHidden()) sorun('B açıkken A\'daki düğme görünüyor');
          // B: another material (the buttons stay hidden), Ctrl+F (no search), Ctrl + wheel (no zoom)
          const sekmeler = page.locator('#oTabsB [data-kind]:not([aria-selected="true"])');
          k.b.baskaMateryal = await sekmeler.count() > 0;
          if (k.b.baskaMateryal) { await sekmeler.first().click(); await page.waitForTimeout(1200); }
          const baslik = await page.locator('#oBookB').boundingBox();
          await page.mouse.click(baslik.x + 4, baslik.y + baslik.height / 2);   // touch B (focus)
          await page.keyboard.press('Control+f');
          const sb = await page.locator('#oScrollB').boundingBox();
          await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 3);
          await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
          await page.waitForTimeout(900);
          const sonra = await bOlcu(page, B_DUGMELER);
          k.b.sonra = { gizli: sonra.gizli, aAra: sonra.aAra, bAra: sonra.bAra, bZoom: sonra.bZoom, butceAnahtarlari: sonra.durum.butceAnahtarlari };
          for (const [id, g] of Object.entries(sonra.gizli)) if (!g) sorun(`materyal/kısayol sonrası B'de ${id} görünüyor`);
          if (sonra.aAra || sonra.bAra) sorun('Ctrl+F B odaktayken arama açtı');
          if (sonra.bZoom || sonra.durum.butceAnahtarlari.some(x => x.startsWith('b:detay'))) sorun('B yakınlaştı');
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
  } finally { await browser?.close(); await server.stop(); }
  const kareler = kayitlar.flatMap(k => [k.a?.sha256 && `a-${k.ad}.png`, k.b?.sha256 && `b-${k.ad}.png`, k.c?.sha256 && `c-${k.ad}.png`]).filter(Boolean);
  const gecti = kayitlar.length === SIZES.length * LANGS.length && kayitlar.every(k => !k.sorunlar.length);
  const ozet = {
    gecti, saniye: (Date.now() - basla) / 1000, sunucu: `vite dev ${ORIGIN}`, adres: '/?demo&ikiKitap=1&lang=tr|en', flags: FLAGS,
    a: kayitlar.filter(k => k.a?.sha256).length, b: kayitlar.filter(k => k.b?.sha256).length,
    red390: kayitlar.filter(k => k.boy === '390x844').map(k => ({ ad: k.ad, acildi: k.b?.acildi, durum: k.b?.durum })),
    c0px: kayitlar.filter(k => k.c).map(k => ({ ad: k.ad, degisenPiksel: k.c.degisenPiksel })),
    konsolHatasi: hatalarHepsi.length, engellenenDisIstek: [...new Set(kayitlar.flatMap(k => k.engellenenDisIstek ?? []))], kareler, kayitlar,
  };
  json(join(OUT, 'sonuc.json'), ozet);
  console.log(`Sonuç: a ${ozet.a}, b ${ozet.b}, c ${ozet.c0px.length}, konsol hatası ${ozet.konsolHatasi}, çıkış ${gecti ? 0 : 1}`);
  return gecti ? 0 : 1;
}

try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
