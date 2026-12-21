// Two books on by default (Klasik room, Deniz 21 Dec): the lock table of src/okuma/ikiKitap.ts kilitOku in a real
// browser. Vite dev server (the window.__ikiKitap dev hook), the sample book, 1180×820. No Google account, nothing
// written to Drive or to the repo.
//   open  (no flag TR/EN, ?ikiKitap=1, ?ikiKitap=, ?ikiKitap=abc, ?oda=eski): "Yanına kitap aç" shown in A's toolbar,
//         its click opens the mini library panel, B opens beside A (#app.ik-yan), the line moves 50 → 45 → 50 by keys
//   off   (?ikiKitap=0, the off switch): no two-book element, class, style or dev hook; A full screen, × as before
// Usage: node scripts/iki-kitap-varsayilan-kontrol.mjs [output folder]   (D2_PORT, default 5291; exit 0 = all passed)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.D2_PORT ?? 5291);
const ORIGIN = `http://localhost:${PORT}`;
const OUT = resolve(process.argv[2] ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/6-kilit-klasik/varsayilan-kontrol');
const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization', '--disable-gpu-compositing', '--disable-lcd-text'];
const wait = ms => new Promise(r => setTimeout(r, ms));
const json = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); };

// [name, query after ?demo, language, expected lock]
const TABLO = [
  ['bayraksiz-tr', '', 'tr', true],
  ['bayraksiz-en', '', 'en', true],
  ['ikiKitap=1', '&ikiKitap=1', 'tr', true],
  ['ikiKitap=(bos)', '&ikiKitap=', 'tr', true],
  ['ikiKitap=abc', '&ikiKitap=abc', 'tr', true],
  ['ikiKitap=0', '&ikiKitap=0', 'tr', false],
  ['oda=eski (bayraksiz)', '&oda=eski', 'tr', true],
];

async function freePort(port) {
  for (const host of ['127.0.0.1', '::1']) {
    const free = await new Promise(res => { const s = net.createServer(); s.once('error', () => res(false)); s.listen({ port, host, exclusive: true }, () => s.close(() => res(true))); });
    if (!free) return false;
  }
  return true;
}
async function startDev() {
  if (!await freePort(PORT)) throw new Error(`${PORT} port dolu; mevcut sürece dokunulmadı.`);
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let ready = false, log = '';
  child.stdout.on('data', b => { log += b; if (log.replace(/\x1b\[[0-9;]*m/g, '').includes('Local:')) ready = true; });
  child.stderr.on('data', b => { log += b; });
  const stop = async () => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await new Promise(r => child.once('exit', r)); } };
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) break;
    try { if (ready && (await fetch(ORIGIN)).ok) return { stop }; } catch { /* starting */ }
    await wait(100);
  }
  await stop(); throw new Error('vite dev başlamadı. ' + log);
}

async function sayfaAc(browser, sorgu, lang) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
    timezoneId: 'Europe/Berlin', locale: lang === 'en' ? 'en-US' : 'tr-TR', serviceWorkers: 'block' });
  const hatalar = [];
  await context.route('**/*', route => new URL(route.request().url()).origin === ORIGIN ? route.continue() : route.abort());
  const page = await context.newPage();
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const yer = m.location()?.url ?? '';
    // a request to another origin is aborted by this script (no download); not the app's error
    if (/^Failed to load resource: net::ERR_FAILED$/.test(m.text()) && yer && new URL(yer).origin !== ORIGIN) return;
    hatalar.push({ tur: 'console', metin: m.text(), yer });
  });
  page.on('pageerror', e => hatalar.push({ tur: 'pageerror', metin: String(e) }));
  page.setDefaultTimeout(30000);
  await page.addInitScript(() => {
    // the language-return entry opens the sample book on the desk (as A0 / iki-kitap-kontrol)
    if (!sessionStorage.getItem('defter-dil-donus')) sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
  });
  const adres = `${ORIGIN}/?demo${sorgu}&lang=${lang}`;
  await page.goto(adres, { waitUntil: 'load' });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#reader:not([hidden])').waitFor();
  await page.waitForTimeout(600);
  // a topic in A, PDF mode (as orta-cizgi-kontrol)
  if (!await page.locator('#spread [data-t]').count()) { await page.locator('#next').click(); await page.waitForTimeout(500); }
  await page.locator('#spread [data-t]').first().click();
  await page.locator('#okuyucu:not([hidden])').waitFor();
  await page.locator('#oMode [data-m="pdf"]').click();
  await page.locator('#okuyucu .o-page canvas').first().waitFor();
  await page.waitForTimeout(700);
  return { context, page, hatalar, adres };
}

const iz = page => page.evaluate(() => {
  const app = document.getElementById('app'), r = document.getElementById('reader').getBoundingClientRect();
  const d = document.getElementById('oYanina');
  return {
    dugme: document.querySelectorAll('#oYanina').length, dugmeGorunur: !!d && !d.hidden && d.getBoundingClientRect().width > 0,
    readerB: document.querySelectorAll('#readerB, #okuyucuB').length, cizgi: document.querySelectorAll('.ik-cizgi').length,
    kancalar: ['__ikiKitap', '__ortaCizgi', '__ikiKitapDeney'].filter(k => typeof window[k] !== 'undefined'),
    sinif: app.className, stil: app.getAttribute('style') ?? '', a: { x: r.x, w: r.width, h: r.height },
    kapat: document.getElementById('oClose')?.textContent ?? null,
  };
});

async function main() {
  mkdirSync(OUT, { recursive: true });
  const basla = Date.now();
  const server = await startDev();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: FLAGS });
  const satirlar = [];
  let hatalarHepsi = [];
  try {
    for (const [ad, sorgu, lang, beklenen] of TABLO) {
      const satir = { ad, adres: `/?demo${sorgu}&lang=${lang}`, beklenen: beklenen ? 'açık' : 'kapalı', sorunlar: [] };
      satirlar.push(satir);
      const sorun = m => satir.sorunlar.push(m);
      let t;
      try {
        t = await sayfaAc(browser, sorgu, lang);
        const { page } = t;
        const once = await iz(page); satir.once = once;
        if (beklenen) {
          if (once.dugme !== 1 || !once.dugmeGorunur) sorun(`"Yanına kitap aç" görünmüyor ${JSON.stringify(once)}`);
          if (!once.kancalar.includes('__ikiKitap')) sorun('__ikiKitap kancası yok');
          // the button's own click: the mini library panel opens (the real way to a second book)
          await page.locator('#oYanina').click();
          await page.waitForFunction(() => window.__ikiKitap?.durum().panel.acik === true, null, { timeout: 15000 }).catch(() => sorun('düğme paneli açmadı'));
          satir.panelAcildi = await page.evaluate(() => window.__ikiKitap?.durum().panel.acik ?? null);
          // B with A's book (the dev hook closes the panel first)
          if (await page.evaluate(() => window.__ikiKitap.ac()) !== true) sorun('B açılmadı');
          await page.locator('#okuyucuB:not([hidden])').waitFor();
          await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
          await page.waitForTimeout(600);
          const acik = await page.evaluate(() => ({ durum: window.__ikiKitap.durum(), sinif: document.getElementById('app').className,
            cizgi: document.querySelector('.ik-cizgi')?.getAttribute('aria-valuenow') ?? null }));
          satir.bAcik = { acik: acik.durum.acik, duzen: acik.durum.duzen, aKutu: acik.durum.aKutu, bKutu: acik.durum.bKutu, sinif: acik.sinif, cizgi: acik.cizgi };
          if (!acik.durum.acik || !/\bik-yan\b/.test(acik.sinif)) sorun(`B yanda değil ${JSON.stringify(satir.bAcik)}`);
          if (acik.cizgi !== '50') sorun(`çizgi 50 değil: ${acik.cizgi}`);
          // the line works: ← 45 %, → back to 50 %
          await page.locator('.ik-cizgi').focus();
          await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(200);
          const sol = await page.locator('.ik-cizgi').getAttribute('aria-valuenow');
          await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
          const sag = await page.locator('.ik-cizgi').getAttribute('aria-valuenow');
          satir.cizgiTus = [acik.cizgi, sol, sag];
          if (sol !== '45' || sag !== '50') sorun(`çizgi tuşla oynamadı ${JSON.stringify(satir.cizgiTus)}`);
          await page.screenshot({ path: join(OUT, `${ad.replace(/[^\w=-]+/g, '_')}-B-acik.png`) });
          satir.sonuc = satir.sorunlar.length ? 'HATA' : 'açık';
        } else {
          if (once.dugme || once.readerB || once.cizgi || once.kancalar.length || /\bik-/.test(once.sinif) || once.stil.includes('--ik-'))
            sorun(`kapalıda iki kitap izi var ${JSON.stringify(once)}`);
          if (once.a.x !== 0 || once.a.w !== 1180 || once.a.h !== 820) sorun(`A tam ekran değil ${JSON.stringify(once.a)}`);
          if (once.kapat !== '×') sorun(`kapat düğmesi değişmiş: ${once.kapat}`);
          await page.screenshot({ path: join(OUT, `${ad.replace(/[^\w=-]+/g, '_')}-tek.png`) });
          satir.sonuc = satir.sorunlar.length ? 'HATA' : 'kapalı';
        }
      } catch (e) { sorun('HATA: ' + (e?.stack ?? e)); satir.sonuc = 'HATA'; }
      finally {
        if (t) { satir.konsolHatasi = t.hatalar; hatalarHepsi = hatalarHepsi.concat(t.hatalar.map(h => ({ sayfa: ad, ...h }))); await t.context.close(); }
      }
      console.log(`${ad.padEnd(22)} beklenen ${satir.beklenen.padEnd(6)} → ${satir.sonuc}${satir.sorunlar.length ? '  ' + satir.sorunlar.join(' | ') : ''}`);
      json(join(OUT, 'sonuc.json'), { satirlar });
    }
  } finally {
    await browser.close();
    await server.stop();
  }
  const gecti = satirlar.length === TABLO.length && satirlar.every(s => !s.sorunlar.length) && hatalarHepsi.length === 0;
  json(join(OUT, 'sonuc.json'), { gecti, saniye: (Date.now() - basla) / 1000, sunucu: `vite dev ${ORIGIN}`, konsolHatasi: hatalarHepsi, satirlar });
  console.log(`Sonuç: ${satirlar.filter(s => !s.sorunlar.length).length}/${satirlar.length} satır geçti, konsol hatası ${hatalarHepsi.length}, çıkış ${gecti ? 0 : 1}`);
  return gecti ? 0 : 1;
}

try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
