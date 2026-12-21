// D2-2 P6: B's Drive context, the ?olcum=1 "Yazım" tab and the five small fixes of D2-1 in a real browser. Smoke e2e,
// 14 cases: the browser side of the V rows in src/okuma/ikiKitapYazim.test.ts. The locked address
// /?demo&ikiKitap=1&lang=tr (Vite dev server: the window.__ikiKitap dev hook), the sample library: nothing is uploaded
// (no Google account, nothing written to Drive or to the repo); only the queue, the status and the screen.
// Since the D2-2 merge the repo's flag (ikiKitapBayrak.ts) is open: "bayrak açık" = the file as it is; "bayrak kapalı"
// = this script rewrites the served module for its own page only (route): B as before D2-2 (pen, search, Drive off).
//   S1  bayrak kapalı: B's Drive buttons hidden; a session running out leaves B open (as today)
//   S2  bayrak açık: B's Drive buttons as A's; the façade's hooks reach B
//   S3  V13 oturum doldu: B closes, the notice once, A stays on its page
//   S4  V13 oturum kapandı (sign-out path of the façade): B closes first, the notice, A stays
//   S5  V4  a topic moved while open on both sides: both paths follow; "öteki kitapta da" → true
//   S6  V15 a photo chosen in B: the panel says "Eklenecek yer: <B's book> › <B's topic>"
//   S7  V16 the same file on both sides (dosyaIkiTaraftaAcik); B on another file → false
//   S8  Yazım tab: two writes of one file through yazimSirasi + one failing → file, wait, tries, result; Kopyala = JSON
//   S9  9a bayrak açık: 820 → 390 closes B and the line (as opening at 390); 390 → 820: A on its page, B closed
//   S10 9a bayrak kapalı: 820 → 390 leaves B open (as today)
//   S11 9b the Bellek box at 390: no part breaks inside ("%" never alone on a line)
//   S12 9c lang=en: the box's buttons in English (keys that exist)
//   S13 9d keys on the focused line: ← moves it 5 %, no page turn in A or B; other keys still reach the reader
//   S14 9e IndexedDB / Web Locks timing, and rows written right before / in pagehide counted after reopening
// Usage: node scripts/iki-kitap-drive-kontrol.mjs [output folder]   (port 5226; exit 0 = all passed)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.D2_PORT ?? 5226);
const ORIGIN = `http://localhost:${PORT}`;
const OUT = resolve(process.argv[2] ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/5-dilim2/D2-2/P6-dbag/drive-kontrol');
const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization', '--disable-gpu-compositing', '--disable-lcd-text'];
const DURUM_SAYISI = 14;
const wait = ms => new Promise(r => setTimeout(r, ms));
const json = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); };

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
    try { if (ready && (await fetch(ORIGIN)).ok) return { child, stop }; } catch { /* starting */ }
    await wait(100);
  }
  await stop(); throw new Error('vite dev başlamadı. ' + log);
}

const durumlar = [];
let hatalarHepsi = [];
async function durum(ad, fn) {
  const kayit = { ad, sorunlar: [] }; durumlar.push(kayit);
  const sorun = m => kayit.sorunlar.push(m);
  const t0 = Date.now();
  try { await fn(kayit, sorun); } catch (e) { sorun('HATA: ' + (e?.stack ?? e)); }
  kayit.saniye = (Date.now() - t0) / 1000;
  console.log(`${ad}: ${kayit.sorunlar.length ? kayit.sorunlar.join(' | ') : 'tamam'}`);
  json(join(OUT, 'sonuc.json'), { durumlar });
}
function k_hatalar(t, ad) { hatalarHepsi = hatalarHepsi.concat(t.hatalar.map(h => ({ sayfa: ad, ...h }))); }

// bayrak: true = the tree's flag as it is (D2-2 merge: everything on in B). false = B as before D2-2 for this page
// only (pen, search, Drive off: the served module rewritten); an unlocked page always gets the tree's flag.
async function sayfaAc(browser, { w = 1180, h = 820, bayrak = false, lang = 'tr', olcum = false, kilit = true } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: false, isMobile: false,
    timezoneId: 'Europe/Berlin', locale: lang === 'en' ? 'en-US' : 'tr-TR', serviceWorkers: 'block' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  const hatalar = [];
  let bayrakDegisti = 0;
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin !== ORIGIN) return route.abort();
    if (kilit && !bayrak && u.pathname === '/src/okuma/ikiKitapBayrak.ts') {
      const r = await route.fetch();
      const metin = await r.text();
      const yeni = metin.replace(/^(\s*)(kalem|arama|driveYaz):\s*false\b/gm, '$1$2: true');
      if (yeni !== metin) bayrakDegisti++;
      return route.fulfill({ response: r, body: yeni });
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const yer = m.location()?.url ?? '';
    if (/^Failed to load resource: net::ERR_FAILED$/.test(m.text()) && yer && new URL(yer).origin !== ORIGIN) return;
    hatalar.push({ tur: 'console', metin: m.text(), yer });
  });
  page.on('pageerror', e => hatalar.push({ tur: 'pageerror', metin: String(e) }));
  page.setDefaultTimeout(30000);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('defter-dil-donus')) sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
  });
  const adres = `${ORIGIN}/?demo${kilit ? '&ikiKitap=1' : '&ikiKitap=0'}${olcum ? '&olcum=1' : ''}&lang=${lang}`;
  await page.goto(adres, { waitUntil: 'load' });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#reader:not([hidden])').waitFor();
  await page.waitForTimeout(600);
  const bayrakOkunan = await page.evaluate(async () => (await import('/src/okuma/ikiKitapBayrak.ts')).B_KAPALI.driveYaz);
  return { context, page, hatalar, adres, bayrakOkunan, bayrakDegisti: () => bayrakDegisti };
}

async function konuAc(page) {
  // a topic on the open page (a phone shows one page of the spread: only a visible one is clicked)
  const konu = page.locator('#spread [data-t]:visible').first();
  for (let i = 0; i < 3 && !await konu.isVisible(); i++) {
    await page.waitForTimeout(1500);
    if (!await konu.isVisible()) { await page.locator('#next').click(); await page.waitForTimeout(800); }
  }
  await konu.click();
  await page.locator('#okuyucu:not([hidden])').waitFor();
  await page.locator('#oMode [data-m="pdf"]').click();
  await page.locator('#okuyucu .o-page canvas').first().waitFor();
  await page.waitForTimeout(700);
}
async function bAc(page) {
  if (await page.evaluate(() => window.__ikiKitap.ac()) !== true) throw new Error('B açılmadı');
  await page.locator('#okuyucuB:not([hidden])').waitFor();
  await page.locator('#okuyucuB canvas').first().waitFor();
  await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
  await page.waitForTimeout(700);
}
const gorunur = (page, id) => page.evaluate(i => { const e = document.getElementById(i); if (!e) return null; const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && getComputedStyle(e).display !== 'none' && r.width > 0 && r.height > 0; }, id);
const toastMetni = page => page.evaluate(() => { const t = document.getElementById('toast'); return t?.classList.contains('show') ? t.firstChild?.textContent ?? t.textContent : null; });
const toastBekle = async page => { await page.waitForFunction(() => !document.getElementById('toast')?.classList.contains('show'), null, { timeout: 15000 }).catch(() => {}); };
const bAcik = page => page.evaluate(() => !document.getElementById('okuyucuB')?.closest('[hidden]') && !!document.getElementById('readerB') && !document.getElementById('readerB').hidden && /\bik-(yan|ust)\b/.test(document.getElementById('app').className));
const ekran = page => page.evaluate(() => ({
  sinif: document.getElementById('app').className,
  bAcik: !!document.getElementById('readerB') && !document.getElementById('readerB').hidden,
  cizgi: (() => { const c = document.querySelector('.ik-cizgi'); if (!c) return 'yok'; const r = c.getBoundingClientRect(); return c.hidden || r.width === 0 || r.height === 0 ? 'gizli' : 'gorunur'; })(),
  dugme: (() => { const d = document.getElementById('oYanina'); return d ? !d.hidden : null; })(),
  aAcik: !document.getElementById('okuyucu').hidden,
  aSayfa: document.getElementById('oPno')?.textContent ?? '',
  a: (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(document.getElementById('reader').getBoundingClientRect()),
}));
const facade = (page, ad, ...arg) => page.evaluate(async ([ad, arg]) => { const m = await import('/src/okuma/Okuyucu.ts'); return m[ad](...arg); }, [ad, arg]);
const DRIVE_DUGMELERI = ['oFoto', 'oDosya', 'oCop', 'oSayfaEkle'];

async function main() {
  const basla = Date.now();
  mkdirSync(OUT, { recursive: true });
  const server = await startDev();
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: FLAGS });

    await durum('S1 bayrak kapalı: B\'nin Drive düğmeleri gizli; oturum dolunca B açık kalır (bugünkü gibi)', async (k, sorun) => {
      const t = await sayfaAc(browser);
      const { page } = t;
      if (t.bayrakOkunan !== true || t.bayrakDegisti() < 1) sorun(`bayrak kapalı değil: ${t.bayrakOkunan}`);
      await konuAc(page); await bAc(page);
      const b = {}; for (const id of DRIVE_DUGMELERI) b[id] = await gorunur(page, id + 'B');
      k.bDugmeleri = b;
      if (Object.values(b).some(Boolean)) sorun(`bayrak kapalıyken B'de Drive düğmesi görünüyor ${JSON.stringify(b)}`);
      await toastBekle(page);
      await facade(page, 'okuyucuOturumDoldu');
      await page.waitForTimeout(300);
      if (!await bAcik(page)) sorun('bayrak kapalıyken oturum dolunca B kapandı');
      if (await toastMetni(page)) sorun(`bayrak kapalıyken bildirim çıktı: ${await toastMetni(page)}`);
      if (await facade(page, 'dosyaIkiTaraftaAcik', 'x') !== false) sorun('dosyaIkiTaraftaAcik bayrak kapalıyken true');
      k_hatalar(t, 'S1'); await t.context.close();
    });

    await durum('S2 bayrak açık: B\'nin Drive düğmeleri A\'nınkiyle aynı; kancalar B\'ye de', async (k, sorun) => {
      const t = await sayfaAc(browser, { bayrak: true });
      const { page } = t;
      if (t.bayrakOkunan !== false || t.bayrakDegisti() !== 0) sorun(`ağaçtaki bayrak açık değil: ${t.bayrakOkunan}`);
      await konuAc(page); await bAc(page);
      const a = {}, b = {};
      for (const id of DRIVE_DUGMELERI) { a[id] = await gorunur(page, id); b[id] = await gorunur(page, id + 'B'); }
      k.aDugmeleri = a; k.bDugmeleri = b;
      if (JSON.stringify(a) !== JSON.stringify(b)) sorun(`A ve B'nin Drive düğmeleri farklı A=${JSON.stringify(a)} B=${JSON.stringify(b)}`);
      // the sample library: the reader's own rules hide what needs Drive, on both sides alike
      await page.screenshot({ path: join(OUT, 'S2-bayrak-acik-1180.png') });
      k_hatalar(t, 'S2'); await t.context.close();
    });

    await durum('S3 V13 oturum doldu: B kapanır, bildirim bir kez, A sayfasında kalır', async (k, sorun) => {
      const t = await sayfaAc(browser, { bayrak: true });
      const { page } = t;
      await konuAc(page); await bAc(page);
      await toastBekle(page);
      const once = await ekran(page);
      await facade(page, 'okuyucuOturumDoldu');
      await page.waitForTimeout(400);
      const sonra = await ekran(page);
      k.once = once; k.sonra = sonra; k.toast = await toastMetni(page);
      if (sonra.bAcik || /\bik-/.test(sonra.sinif)) sorun(`B açık kaldı ${JSON.stringify(sonra)}`);
      if (!sonra.aAcik || sonra.aSayfa !== once.aSayfa) sorun(`A değişti ${once.aSayfa} → ${sonra.aSayfa}`);
      const beklenen = await page.evaluate(async () => (await import('/src/dil/index.ts')).t('iki.oturumKapandi'));
      if (k.toast !== beklenen) sorun(`bildirim: ${k.toast}`);
      await page.screenshot({ path: join(OUT, 'S3-oturum-doldu.png') });
      await toastBekle(page);
      await facade(page, 'okuyucuOturumDoldu');
      await page.waitForTimeout(300);
      if (await toastMetni(page)) sorun('B kapalıyken ikinci bildirim');
      k_hatalar(t, 'S3'); await t.context.close();
    });

    await durum('S4 V13 oturum kapandı (çıkış yolu): önce B kapanır, bildirim, A açık', async (k, sorun) => {
      const t = await sayfaAc(browser, { bayrak: true });
      const { page } = t;
      await konuAc(page); await bAc(page);
      await toastBekle(page);
      await facade(page, 'okuyucuOturumKapandi');
      await page.waitForTimeout(400);
      const s = await ekran(page);
      k.sonra = s; k.toast = await toastMetni(page);
      if (s.bAcik) sorun('B açık kaldı');
      if (!s.aAcik) sorun('A kapandı (çıkışta A\'yı main.ts useData kapatır, cephe değil)');
      if (!k.toast) sorun('bildirim yok');
      k_hatalar(t, 'S4'); await t.context.close();
    });

    await durum('S5 V4 konu iki tarafta açıkken taşınır: iki yol da taşınır, sonuç true; geri taşınır', async (k, sorun) => {
      const t = await sayfaAc(browser, { bayrak: true });
      const { page } = t;
      await konuAc(page); await bAc(page);
      const once = await page.evaluate(() => window.__ikiKitap.konular());
      k.once = once;
      if (!once.a || once.a !== once.b) { sorun(`iki tarafta aynı konu yok ${JSON.stringify(once)}`); return; }
      const kitapId = once.kitap;
      const r = await facade(page, 'okuyucuYolTasi', kitapId, once.a, once.a + '-tasindi');
      const sonra = await page.evaluate(() => window.__ikiKitap.konular());
      k.sonuc = r; k.sonra = sonra;
      if (r !== true || sonra.a !== once.a + '-tasindi' || sonra.b !== once.a + '-tasindi') sorun(`yol iki tarafta taşınmadı ${JSON.stringify({ r, sonra })}`);
      const geri = await facade(page, 'okuyucuYolTasi', kitapId, once.a + '-tasindi', once.a);
      const son = await page.evaluate(() => window.__ikiKitap.konular());
      if (geri !== true || son.a !== once.a || son.b !== once.a) sorun(`geri taşınmadı ${JSON.stringify(son)}`);
      k_hatalar(t, 'S5'); await t.context.close();
    });

    await durum('S6 V15 B\'de foto seçilir: panel "Eklenecek yer: <B\'nin kitabı> › <B\'nin konusu>" der', async (k, sorun) => {
      const t = await sayfaAc(browser, { bayrak: true });
      const { page } = t;
      await konuAc(page); await bAc(page);
      await page.locator('#readerB').click({ position: { x: 40, y: 200 } });   // B is touched last
      await page.waitForTimeout(300);
      const secildi = await page.evaluate(async () => {
        const input = document.getElementById('oFotoInputB');
        if (!input) return false;
        const c = document.createElement('canvas'); c.width = 64; c.height = 48;
        const x = c.getContext('2d'); x.fillStyle = '#356'; x.fillRect(0, 0, 64, 48);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
        const dt = new DataTransfer(); dt.items.add(new File([blob], 'foto.jpg', { type: 'image/jpeg' }));
        input.files = dt.files; input.dispatchEvent(new Event('change'));
        return true;
      });
      if (!secildi) { sorun('#oFotoInputB yok'); return; }
      await page.locator('#fotoPanel').waitFor({ timeout: 15000 });
      await page.waitForTimeout(400);
      const o = await page.evaluate(() => ({
        hedef: document.querySelector('#fotoPanel .ik-ekle-hedef')?.textContent ?? null,
        hedefGizli: document.querySelector('#fotoPanel .ik-ekle-hedef')?.hidden ?? null,
        baslik: document.getElementById('fpBaslik')?.textContent ?? '',
        konu: window.__ikiKitap.konular().b,
      }));
      k.olcu = o;
      const beklenen = await page.evaluate(async () => {
        const { t } = await import('/src/dil/index.ts');
        return t('iki.ekle.hedef', { kitap: '§K', konu: '§T' });
      });
      const kalip = new RegExp('^' + beklenen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('§K', '.+').replace('§T', '.+') + '$');
      if (!o.hedef || o.hedefGizli || !kalip.test(o.hedef)) sorun(`hedef satırı yok / yanlış ${JSON.stringify(o)}`);
      await page.screenshot({ path: join(OUT, 'S6-foto-paneli-B.png') });
      await page.keyboard.press('Escape');
      k_hatalar(t, 'S6'); await t.context.close();
    });

    await durum('S7 V16 aynı dosya iki tarafta: dosyaIkiTaraftaAcik true; bayrak kapalıyken false', async (k, sorun) => {
      const t = await sayfaAc(browser, { bayrak: true });
      const { page } = t;
      await konuAc(page); await bAc(page);
      // the file on A's screen: the PDF of the open topic (both sides opened the same topic)
      const id = await page.evaluate(() => window.__ikiKitap.konular().dosya);
      k.dosya = id;
      if (!id) { sorun('dosya id bulunamadı'); return; }
      k.iki = await facade(page, 'dosyaIkiTaraftaAcik', id);
      k.baska = await facade(page, 'dosyaIkiTaraftaAcik', 'olmayan-dosya');
      if (k.iki !== true || k.baska !== false) sorun(`dosyaIkiTaraftaAcik ${k.iki}/${k.baska}`);
      k_hatalar(t, 'S7'); await t.context.close();
    });

    await durum('S8 Yazım sekmesi: dosya, sıra bekleme, deneme, sonuç; Kopyala JSON verir', async (k, sorun) => {
      const t = await sayfaAc(browser, { olcum: true });
      const { page } = t;
      await konuAc(page);
      await page.mouse.click(600, 300);                     // the box appears with the first touch
      await page.locator('#olcumKalem').waitFor();
      const yazim = await page.evaluate(async () => (await import('/src/dil/index.ts')).t('olcum.yazim.baslik'));
      await page.locator('#olcumKalem button', { hasText: yazim }).click();
      await page.evaluate(async () => {
        const { yazimSirasi } = await import('/src/drive/yazimSirasi.ts');
        let ac; const bekle = new Promise(r => { ac = r; });
        const a = yazimSirasi('e2e-kitap-json', () => bekle, { ad: 'e2e/kitap.json' });
        const b = yazimSirasi('e2e-kitap-json', async () => 'ok', { ad: 'e2e/kitap.json' });
        const c = yazimSirasi('e2e-kitaplik', () => Promise.reject(new Error('Drive meşgul')), { ad: 'kitaplik.json' }).catch(() => {});
        setTimeout(ac, 300);
        await Promise.all([a, b, c]);
      });
      await page.waitForTimeout(300);
      const metin = await page.locator('#olcumKalem pre').innerText();
      k.metin = metin;
      const tt = await page.evaluate(async () => { const { t } = await import('/src/dil/index.ts'); return { dosya: t('olcum.yazim.dosya'), bekleme: t('olcum.yazim.bekleme'), deneme: t('olcum.yazim.deneme'), yazildi: t('olcum.yazim.sonuc.yazildi'), hata: t('olcum.yazim.sonuc.hata') }; });
      const satirlar = metin.split('\n');
      if (!/: 3\b/.test(satirlar[0])) sorun(`kayıt sayısı 3 değil: ${satirlar[0]}`);
      if (!satirlar.some(s => s.includes('e2e/kitap.json') && s.includes(tt.yazildi) && new RegExp(`${tt.bekleme} (2\\d\\d|3\\d\\d) ms`).test(s))) sorun('bekleyen ikinci iş (≈300 ms) görünmüyor');
      if (!satirlar.some(s => s.includes('kitaplik.json') && s.includes(tt.hata) && s.includes('Drive meşgul'))) sorun('hata satırı yok');
      if (!satirlar.every((s, i) => i === 0 || s.includes(tt.deneme))) sorun('deneme sütunu eksik');
      const kopya = await page.evaluate(async () => (await import('/src/dil/index.ts')).t('olcum.kopyala'));
      await page.locator('#olcumKalem button', { hasText: kopya }).click();
      await page.waitForTimeout(300);
      const pano = await page.evaluate(() => navigator.clipboard.readText()).catch(e => 'HATA ' + e);
      try { const j = JSON.parse(pano); k.pano = j.kayitlar.length; if (j.kayitlar.length !== 3) sorun(`Kopyala ${j.kayitlar.length} kayıt`); }
      catch { sorun(`Kopyala JSON değil: ${String(pano).slice(0, 80)}`); }
      await page.screenshot({ path: join(OUT, 'S8-yazim-sekmesi.png') });
      k_hatalar(t, 'S8'); await t.context.close();
    });

    const darDene = async (bayrak, k, sorun, ad) => {
      const t = await sayfaAc(browser, { w: 820, h: 1180, bayrak });
      const { page } = t;
      await konuAc(page); await bAc(page);
      const once = await ekran(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(1200);
      const dar = await ekran(page);
      await page.screenshot({ path: join(OUT, `${ad}-390.png`) });
      await page.setViewportSize({ width: 820, height: 1180 });
      await page.waitForTimeout(1200);
      const genis = await ekran(page);
      k.once = once; k.dar = dar; k.genis = genis;
      k_hatalar(t, ad); await t.context.close();
      return { once, dar, genis };
    };

    await durum('S9 9a bayrak açık: 820 → 390 B ve çizgi kapanır (390\'da açılışla aynı); 390 → 820 A sayfasında, B kapalı', async (k, sorun) => {
      const { once, dar, genis } = await darDene(true, k, sorun, 'S9');
      if (!once.bAcik) sorun('hazırlık: B açılmadı');
      // opening at 390 from scratch
      const t = await sayfaAc(browser, { w: 390, h: 844, bayrak: true });
      await konuAc(t.page);
      const ilk = await ekran(t.page);
      k.ilk = ilk;
      await t.page.screenshot({ path: join(OUT, 'S9-390-bastan.png') });
      k_hatalar(t, 'S9-bastan'); await t.context.close();
      const ozet = e => ({ sinif: e.sinif.split(/\s+/).filter(c => c.startsWith('ik-')).join(' '), bAcik: e.bAcik, cizgi: e.cizgi === 'yok' ? 'gizli' : e.cizgi, dugme: e.dugme, a: { x: e.a.x, w: e.a.w } });
      if (JSON.stringify(ozet(dar)) !== JSON.stringify(ozet(ilk))) sorun(`390'a küçülünce açılıştan farklı dar=${JSON.stringify(ozet(dar))} ilk=${JSON.stringify(ozet(ilk))}`);
      if (dar.aSayfa !== once.aSayfa || !dar.aAcik) sorun(`A'nın sayfası değişti ${once.aSayfa} → ${dar.aSayfa}`);
      if (genis.bAcik || !genis.aAcik || genis.aSayfa !== once.aSayfa || genis.a.w !== 820 || genis.dugme !== true) sorun(`820'ye dönüş bozuk ${JSON.stringify(genis)}`);
    });

    await durum('S10 9a bayrak kapalı: 820 → 390 B açık kalır (bugünkü gibi)', async (k, sorun) => {
      const { once, dar } = await darDene(false, k, sorun, 'S10');
      if (!once.bAcik) sorun('hazırlık: B açılmadı');
      if (!dar.bAcik) sorun('bayrak kapalıyken dar ekranda B kapandı (davranış değişti)');
    });

    await durum('S11 9b Bellek kutusu 390\'da: parçalar bölünmez, "%" satır başında yalnız kalmaz', async (k, sorun) => {
      const t = await sayfaAc(browser, { w: 390, h: 844, olcum: true });
      const { page } = t;
      await konuAc(page);
      await page.mouse.click(200, 300);
      await page.locator('#olcumKalem').waitFor();
      const bellek = await page.evaluate(async () => (await import('/src/dil/index.ts')).t('olcum.bellek.baslik'));
      await page.locator('#olcumKalem button', { hasText: bellek }).click();
      await page.waitForTimeout(1300);
      const o = await page.evaluate(() => {
        const pre = document.querySelector('#olcumKalem pre');
        const spans = [...pre.querySelectorAll('span')];
        const bolunen = spans.filter(s => s.getClientRects().length > 1).map(s => s.textContent);
        const yuzde = spans.filter(s => s.textContent.includes('%')).map(s => ({ m: s.textContent, satir: s.getClientRects().length }));
        // the box's text lines as drawn: none is only "%"
        const r = document.createRange(); r.selectNodeContents(pre);
        return { parca: spans.length, bolunen, yuzde, metin: pre.textContent, genislik: pre.getBoundingClientRect().width };
      });
      k.olcu = o;
      if (!o.parca) sorun('Bellek metni parçalara ayrılmamış');
      if (o.bolunen.length) sorun(`bölünen parça: ${JSON.stringify(o.bolunen)}`);
      if (o.yuzde.some(y => y.satir !== 1)) sorun(`yüzde iki satırda ${JSON.stringify(o.yuzde)}`);
      await page.screenshot({ path: join(OUT, 'S11-bellek-390.png') });
      k_hatalar(t, 'S11'); await t.context.close();
    });

    await durum('S12 9c lang=en: ölçüm kutusunun düğmeleri İngilizce', async (k, sorun) => {
      const t = await sayfaAc(browser, { olcum: true, lang: 'en' });
      const { page } = t;
      await konuAc(page);
      await page.mouse.click(600, 300);
      await page.locator('#olcumKalem').waitFor();
      const dugmeler = await page.locator('#olcumKalem button').allInnerTexts();
      k.dugmeler = dugmeler;
      const tr = ['Kalem', 'Kopyala', 'Sıfırla', 'Yazım', 'Bellek'];
      const kalan = dugmeler.filter(d => tr.includes(d.trim()));
      if (kalan.length) sorun(`Türkçe kalan düğme: ${kalan.join(', ')}`);
      for (const en of ['Pen', 'Copy', 'Reset']) if (!dugmeler.map(d => d.trim()).includes(en)) sorun(`"${en}" yok`);
      await page.screenshot({ path: join(OUT, 'S12-olcum-en.png') });
      k_hatalar(t, 'S12'); await t.context.close();
    });

    await durum('S13 9d odaktaki çizgide ← çizgiyi %5 taşır, sayfa çevrilmez; başka tuş okuyucuya gider', async (k, sorun) => {
      const t = await sayfaAc(browser);
      const { page } = t;
      await konuAc(page); await bAc(page);
      const sayfa = () => page.evaluate(() => ({ a: document.getElementById('oPno')?.textContent ?? '', b: document.getElementById('oPnoB')?.textContent ?? '', oran: window.__ortaCizgi?.durum()?.oran ?? null }));
      await page.locator('.ik-cizgi').focus();
      const once = await sayfa();
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(500);
      const sonra = await sayfa();
      k.once = once; k.sonra = sonra;
      if (sonra.a !== once.a || sonra.b !== once.b) sorun(`sayfa çevrildi ${JSON.stringify({ once, sonra })}`);
      if (!(typeof once.oran === 'number' && typeof sonra.oran === 'number' && Math.abs(once.oran - sonra.oran - 0.05) < 0.011)) sorun(`oran %5 değişmedi ${once.oran} → ${sonra.oran}`);
      // Escape on the line still reaches the reader (a layer / B closes as before)
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
      k.escSonra = await bAcik(page);
      if (k.escSonra) sorun('Escape okuyucuya gitmedi (B açık)');
      await page.evaluate(() => localStorage.removeItem('defter.ikiKitap.oran'));
      k_hatalar(t, 'S13'); await t.context.close();
    });

    await durum('S14 9e IndexedDB / Web Locks süresi; pagehide öncesi / içinde yazılan satırlar yeniden açılışta sayılır', async (k, sorun) => {
      const t = await sayfaAc(browser, { kilit: false });
      const { page } = t;
      const N = 30, DENEME = 12;
      k.sure = await page.evaluate(async n => {
        const { IdbOkumaKuyrugu } = await import('/src/drive/okumaKuyrugu.ts');
        const q = new IdbOkumaKuyrugu('defter-e2e-olcum');
        const satir = i => ({ dosya: 'e2e', kitap: 'e2e', yama: { kurdele: { konu: 'U/K', materyal: 'orijinal', dosya: 'a.pdf', sayfa: i } }, zaman: new Date().toISOString() });
        await q.ekle(satir(-1));
        const idb = [], kilit = [];
        for (let i = 0; i < n; i++) { const t0 = performance.now(); await q.ekle(satir(i)); idb.push(performance.now() - t0); }
        for (let i = 0; i < n; i++) { const t0 = performance.now(); await navigator.locks.request('defter-yazim:e2e-olcum', async () => {}); kilit.push(performance.now() - t0); }
        const hepsi = await q.oku('e2e'); await q.sil(hepsi.map(s => s.no));
        const ozet = a => { const s = [...a].sort((x, y) => x - y); return { ort: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), medyan: +s[Math.floor(s.length / 2)].toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), enCok: +s.at(-1).toFixed(2) }; };
        return { idbEkle: ozet(idb), kilitAl: ozet(kilit) };
      }, N);
      // rows: (1) added just before leaving (not awaited), (2) added in pagehide, (3) pen record put in pagehide
      const sonuc = { onceGitti: 0, pagehideGitti: 0, kalemGitti: 0, deneme: DENEME };
      for (let i = 0; i < DENEME; i++) {
        await page.evaluate(async i => {
          const { IdbOkumaKuyrugu } = await import('/src/drive/okumaKuyrugu.ts');
          const { IdbPendingStore } = await import('/src/kalem/bekleyenDepo.ts');
          const q = new IdbOkumaKuyrugu('defter-e2e-olcum');
          const kalem = new IdbPendingStore();
          await q.oku(); await kalem.listIds();             // both databases open (as in the app)
          const satir = tur => ({ dosya: 'e2e', kitap: tur, yama: { kurdele: { konu: 'U/K', materyal: 'orijinal', dosya: 'a.pdf', sayfa: i } }, zaman: new Date().toISOString() });
          addEventListener('pagehide', () => {
            void q.ekle(satir('pagehide-' + i));
            void kalem.put({ fileId: 'e2e-olcum-' + i, kaynakModifiedTime: 'v', dosyaAdi: 'e2e.pdf', eklenen: [], silinenIdler: [], guncelleme: new Date().toISOString() });
          });
          void q.ekle(satir('once-' + i));
        }, i);
        await page.goto(`${ORIGIN}/favicon.svg`, { waitUntil: 'load' }).catch(() => page.goto(`${ORIGIN}/manifest.webmanifest`, { waitUntil: 'load' }));
        await page.goto(`${ORIGIN}/?demo&ikiKitap=0&lang=tr`, { waitUntil: 'domcontentloaded' });
      }
      const sayim = await page.evaluate(async () => {
        const { IdbOkumaKuyrugu } = await import('/src/drive/okumaKuyrugu.ts');
        const { IdbPendingStore } = await import('/src/kalem/bekleyenDepo.ts');
        const q = new IdbOkumaKuyrugu('defter-e2e-olcum');
        const kalem = new IdbPendingStore();
        const satirlar = await q.oku('e2e');
        const idler = (await kalem.listIds()).filter(x => x.startsWith('e2e-olcum-'));
        await q.sil(satirlar.map(s => s.no)); for (const id of idler) await kalem.delete(id);
        return { once: satirlar.filter(s => s.kitap.startsWith('once-')).length, pagehide: satirlar.filter(s => s.kitap.startsWith('pagehide-')).length, kalem: idler.length };
      });
      sonuc.onceGitti = DENEME - sayim.once; sonuc.pagehideGitti = DENEME - sayim.pagehide; sonuc.kalemGitti = DENEME - sayim.kalem;
      k.kayip = sonuc; k.sayim = sayim;
      // measured and reported (RAPOR); the case fails only if a row added before leaving is lost
      if (sonuc.onceGitti) sorun(`ayrılmadan önce eklenen ${sonuc.onceGitti}/${DENEME} satır kayboldu`);
      k_hatalar(t, 'S14'); await t.context.close();
    });
  } finally {
    await browser?.close();
    await server.stop();
  }
  const gecti = durumlar.length === DURUM_SAYISI && durumlar.every(d => !d.sorunlar.length) && hatalarHepsi.length === 0;
  json(join(OUT, 'sonuc.json'), { gecti, saniye: (Date.now() - basla) / 1000, adres: `${ORIGIN}/?demo&ikiKitap=1&lang=tr`, konsolHatasi: hatalarHepsi, durumlar });
  console.log(`Sonuç: ${durumlar.filter(d => !d.sorunlar.length).length}/${durumlar.length} durum geçti, konsol hatası ${hatalarHepsi.length}, çıkış ${gecti ? 0 : 1}`);
  return gecti ? 0 : 1;
}

try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
