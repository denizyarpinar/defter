// D2-1 P2: the line between the two books (src/okuma/ortaCizgi.ts) in a real browser. Smoke e2e, 14 cases.
// The locked address /?demo&ikiKitap=1&lang=tr (Vite dev server: the window.__ikiKitap / __ortaCizgi dev hooks),
// Klasik room, 1180×820 and 820×1180. No Google account, nothing written to Drive or to the repo.
//   D1  1180: 50 / 50 at first; separator attributes, ≥ 44 px to tap
//   D2  drag to 30 % (and past it): while dragging only CSS (no resize, the same canvases, the same inner sizes);
//       on release one resize; halves ±1 px
//   D3  drag to 70 % (past it)      D4  drag back to 50 %        D5  double click → 50 %, one resize
//   D6  keys ← → 5 %, limits, no page turn, value text          D7  reload: the ratio stays (device)
//   D8  rotation 1180×820 → 820×1180 → back: the same ratio, the same pages
//   D9  820×1180, touch, book mode: drag 30 / 70 / 50 (inner sizes kept while dragging)
//   D10 820×1180 double tap → 50 %   D11 ⇄ at 30 %: A keeps its size on the other side, no resize
//   D12 the mini library panel follows the ratio   D13 reduced motion: no transition / animation on the line
//   D14 with ?ikiKitap=0 (the off switch; two books are on by default): no line, no --ik-oran (also with a stored ratio), A full width
// Usage: node scripts/orta-cizgi-kontrol.mjs [output folder]   (port 5222; exit 0 = all passed)
// Self-contained on purpose: the A0 helpers accept only ports 5210 / 5211.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.D2_PORT ?? 5222);
// Read the production constant, keeping the browser expectations tied to it.
const PANEL_MIN_PX = Number(readFileSync(join(ROOT, 'src/okuma/ikiKitap.ts'), 'utf8').match(/PANEL_MIN_PX = (\d+)/)[1]);
const MIN = Math.max(.3, Math.ceil(PANEL_MIN_PX / 1180 * 1e4) / 1e4), MAX = Math.round((1 - MIN) * 1e4) / 1e4;
const ORIGIN = `http://localhost:${PORT}`;
const OUT = resolve(process.argv[2] ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/5-dilim2/D2-1/P2-cizgi/orta-cizgi-kontrol');
// as A0 / iki-kitap-kontrol: software rendering, the same pixels on every machine
const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization', '--disable-gpu-compositing', '--disable-lcd-text'];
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
const yakin = (a, b, tol = 1) => Math.abs(a - b) <= tol;
async function durum(ad, fn) {
  const kayit = { ad, sorunlar: [] }; durumlar.push(kayit);
  const sorun = m => kayit.sorunlar.push(m);
  const t0 = Date.now();
  try { await fn(kayit, sorun); } catch (e) { sorun('HATA: ' + (e?.stack ?? e)); }
  kayit.saniye = (Date.now() - t0) / 1000;
  console.log(`${ad}: ${kayit.sorunlar.length ? kayit.sorunlar.join(' | ') : 'tamam'}`);
  json(join(OUT, 'sonuc.json'), { durumlar });
}

async function sayfaAc(browser, { w, h, motion = 'no-preference', touch = false, kilit = true, oncedenOran } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: motion, hasTouch: touch, isMobile: false,
    timezoneId: 'Europe/Berlin', locale: 'tr-TR', serviceWorkers: 'block' });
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
  await page.addInitScript(oran => {
    // the language-return entry opens the sample book on the desk (as A0 / iki-kitap-kontrol)
    if (!sessionStorage.getItem('defter-dil-donus')) sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
    if (oran !== undefined && !sessionStorage.getItem('oranKonuldu')) { localStorage.setItem('defter.ikiKitap.oran', oran); sessionStorage.setItem('oranKonuldu', '1'); }
  }, oncedenOran);
  const yukle = async () => {
    await page.goto(`${ORIGIN}/?demo${kilit ? '&ikiKitap=1' : '&ikiKitap=0'}&lang=tr`, { waitUntil: 'load' });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#reader:not([hidden])').waitFor();
    await page.waitForTimeout(600);
  };
  await yukle();
  return { context, page, hatalar, yukle };
}

// A topic in A (pdf: page numbers; or book mode), then B with A's book and topic (the dev hook)
async function ikiKitapAc(page, { pdf = true } = {}) {
  if (!await page.locator('#spread [data-t]').count()) { await page.locator('#next').click(); await page.waitForTimeout(500); }
  await page.locator('#spread [data-t]').first().click();
  await page.locator('#okuyucu:not([hidden])').waitFor();
  if (pdf) { await page.locator('#oMode [data-m="pdf"]').click(); await page.locator('#okuyucu .o-page canvas').first().waitFor(); }
  else await page.locator('#okuyucu canvas').first().waitFor();
  await page.waitForTimeout(700);
  if (await page.evaluate(() => window.__ikiKitap.ac()) !== true) throw new Error('B açılmadı');
  await page.locator('#okuyucuB:not([hidden])').waitFor();
  await page.locator('#okuyucuB canvas').first().waitFor();
  await page.waitForFunction(() => !window.__ikiKitap.durum().gecis);
  await page.waitForTimeout(900);
}

const olc = page => page.evaluate(() => {
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const c = document.querySelector('.ik-cizgi');
  const ic = id => { const e = document.getElementById(id); return e ? { w: e.clientWidth, h: e.clientHeight } : null; };
  return {
    cizgi: window.__ortaCizgi?.durum() ?? null,
    a: r(document.getElementById('reader')), b: r(document.getElementById('readerB')),
    ayirac: r(c), tutamak: r(c?.querySelector('.ik-cizgi-tutamak')), serit: r(c?.querySelector('.ik-cizgi-serit')),
    attrs: c ? Object.fromEntries([...c.attributes].map(a => [a.name, a.value])) : null, tabIndex: c?.tabIndex,
    oran: document.getElementById('app').style.getPropertyValue('--ik-oran'),
    sinif: document.getElementById('app').className,
    sayfa: { a: document.getElementById('oPno')?.textContent ?? '', b: document.getElementById('oPnoB')?.textContent ?? '' },
    ic: { a: ic('oScroll'), b: ic('oScrollB'), aKitap: ic('oKitap'), bKitap: ic('oKitapB') },
    depo: localStorage.getItem('defter.ikiKitap.oran'),
  };
});
// the canvases on both sides: kept to compare their identity and drawn size
const tuvalIz = page => page.evaluate(() => {
  window.__tuvaller = [...document.querySelectorAll('#okuyucu canvas, #okuyucuB canvas')];
  return window.__tuvaller.map(c => `${c.width}x${c.height}`);
});
const tuvalAyni = page => page.evaluate(() => {
  const simdi = [...document.querySelectorAll('#okuyucu canvas, #okuyucuB canvas')];
  return simdi.length === window.__tuvaller.length && simdi.every((c, i) => c === window.__tuvaller[i]) && simdi.map(c => `${c.width}x${c.height}`);
});
const tutamakMerkez = o => ({ x: o.tutamak.x + o.tutamak.w / 2, y: o.tutamak.y + o.tutamak.h / 2 });

// A mouse drag from the grip to `hedef` (px along the drag axis); `ara` runs while the button is still down.
async function fareSurukle(page, hedef, { ara } = {}) {
  const o = await olc(page), m = tutamakMerkez(o), yan = o.cizgi.yerlesim === 'yan';
  await page.mouse.move(m.x, m.y);
  await page.mouse.down();
  const son = yan ? { x: hedef, y: m.y } : { x: m.x, y: hedef };
  await page.mouse.move((m.x + son.x) / 2, (m.y + son.y) / 2, { steps: 6 });
  await page.mouse.move(son.x, son.y, { steps: 6 });
  const araSonuc = ara ? await ara() : undefined;
  await page.mouse.up();
  return araSonuc;
}
// The same with a finger (Chrome's touch events become pointer events of type touch).
async function dokunSurukle(page, cdp, hedef, { ara } = {}) {
  const o = await olc(page), m = tutamakMerkez(o), yan = o.cizgi.yerlesim === 'yan';
  const nokta = (x, y) => ({ type: 'touchMove', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: m.x, y: m.y }] });
  for (let i = 1; i <= 12; i++) {
    const p = (yan ? m.x : m.y) + ((hedef - (yan ? m.x : m.y)) * i) / 12;
    await cdp.send('Input.dispatchTouchEvent', yan ? nokta(p, m.y) : nokta(m.x, p));
    await wait(16);
  }
  const araSonuc = ara ? await ara() : undefined;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return araSonuc;
}

// halves for a ratio (A's share) at this size, ±1 px; takas: A second
function yarilar(o, oran, W, H, sorun, etiket) {
  const yan = W >= H, g = yan ? W : H, aBoy = oran * g, bBoy = g - aBoy;
  const tk = o.sinif.includes('ik-takas');
  const aBas = tk ? bBoy : 0, bBas = tk ? 0 : aBoy;
  const ok = yan
    ? yakin(o.a.w, aBoy) && yakin(o.b.w, bBoy) && yakin(o.a.x, aBas) && yakin(o.b.x, bBas) && o.a.h === H && o.b.h === H
    : yakin(o.a.h, aBoy) && yakin(o.b.h, bBoy) && yakin(o.a.y, aBas) && yakin(o.b.y, bBas) && o.a.w === W && o.b.w === W;
  if (!ok) sorun(`${etiket}: yarılar %${Math.round(oran * 100)} değil ${JSON.stringify({ a: o.a, b: o.b, sinif: o.sinif })}`);
  // the line's middle on the boundary
  const sinir = yan ? (tk ? bBoy : aBoy) : (tk ? bBoy : aBoy);
  const orta = yan ? o.ayirac.x + o.ayirac.w / 2 : o.ayirac.y + o.ayirac.h / 2;
  if (!yakin(orta, sinir)) sorun(`${etiket}: çizgi sınırda değil (${orta} / ${sinir})`);
  return ok;
}

// While the button / finger is down: no resize, the same canvases, the inner sizes kept (nothing laid out)
async function surerkenKontrol(page, once, sorun, etiket, kare) {
  await page.waitForTimeout(450);   // past the reader's 150 ms resize timer and a few frames for a ResizeObserver
  const o = await olc(page), ayni = await tuvalAyni(page);
  if (!o.cizgi.surukleniyor) sorun(`${etiket}: sürükleme görünmüyor`);
  if (o.cizgi.boyutSayisi !== once.cizgi.boyutSayisi) sorun(`${etiket}: sürerken ${o.cizgi.boyutSayisi - once.cizgi.boyutSayisi} resize`);
  if (!ayni) sorun(`${etiket}: sürerken tuval değişti / yeniden çizildi`);
  if (JSON.stringify(o.ic) !== JSON.stringify(once.ic)) sorun(`${etiket}: sürerken iç boyut değişti ${JSON.stringify({ once: once.ic, simdi: o.ic })}`);
  if (JSON.stringify([o.a, o.b]) !== JSON.stringify([once.a, once.b])) sorun(`${etiket}: sürerken kutular değişti (yalnız kırpma beklenir)`);
  if (o.oran === once.oran) sorun(`${etiket}: sürerken --ik-oran değişmedi`);
  if (kare) await page.screenshot({ path: join(OUT, kare) });
  return { boyutSayisi: o.cizgi.boyutSayisi - once.cizgi.boyutSayisi, tuvalAyni: !!ayni, oran: o.oran };
}
async function biraktiktan(page, once, sorun, etiket) {
  await page.waitForTimeout(1000);
  const o = await olc(page);
  const fark = o.cizgi.boyutSayisi - once.cizgi.boyutSayisi;
  if (fark !== 1) sorun(`${etiket}: bırakınca ${fark} resize (1 beklenir)`);
  if (o.sinif.includes('ik-suruk')) sorun(`${etiket}: ik-suruk kaldı`);
  return { o, fark };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await startDev();
  let browser;
  const basla = Date.now();
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: FLAGS });

    // ---- 1180×820, mouse, pdf mode: D1 – D7 ----
    {
      const W = 1180, H = 820;
      const t = await sayfaAc(browser, { w: W, h: H });
      const { page } = t;
      await ikiKitapAc(page);
      await durum('D1 1180 başlangıç 50/50 + ayırıcı', async (k, sorun) => {
        const o = await olc(page); k.olcu = o;
        yarilar(o, 0.5, W, H, sorun, 'D1');
        const a = o.attrs ?? {};
        if (!o.cizgi?.gorunur || o.cizgi.yerlesim !== 'yan') sorun(`çizgi görünmüyor ${JSON.stringify(o.cizgi)}`);
        if (a.role !== 'separator' || a['aria-orientation'] !== 'vertical' || a['aria-valuenow'] !== '50' || a['aria-valuemin'] !== String(Math.round(MIN * 100)) || a['aria-valuemax'] !== String(Math.round(MAX * 100))) sorun(`aria ${JSON.stringify(a)}`);
        if (a['aria-label'] !== 'Kitaplar arası bölme' || a['aria-valuetext'] !== 'Sol %50, sağ %50' || !a.title?.includes('← →') || a['aria-description'] !== a.title) sorun(`etiket / metin ${JSON.stringify(a)}`);
        if (o.tabIndex !== 0) sorun(`tabindex ${o.tabIndex}`);
        if (!(o.tutamak.w >= 44 && o.tutamak.h >= 44) || o.ayirac.w < 44) sorun(`dokunma alanı ${JSON.stringify({ tutamak: o.tutamak, ayirac: o.ayirac })}`);
        // the grip is what a press at its middle hits
        const m = tutamakMerkez(o);
        const hedef = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className, m);
        if (hedef !== 'ik-cizgi-tutamak') sorun(`ortadaki nokta tutamağa değil: ${hedef}`);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(OUT, 'D1-1180-50.png') });
      });

      await durum('D2 1180 sürükle → %30 (öte sürükleme sınırda durur)', async (k, sorun) => {
        const once = await olc(page); k.tuvalOnce = await tuvalIz(page);
        k.surerken = await fareSurukle(page, 40, { ara: async () => {
          const s = await surerkenKontrol(page, once, sorun, 'D2', 'D2-1180-surerken.png');
          if (s.oran !== String(MIN)) sorun(`sınırda durmadı: --ik-oran ${s.oran}`);
          return s;
        } });
        const { o } = await biraktiktan(page, once, sorun, 'D2'); k.olcu = o;
        yarilar(o, MIN, W, H, sorun, 'D2');
        if (o.depo !== String(MIN)) sorun(`cihaza yazılmadı: ${o.depo}`);
        if (Math.abs(o.ic.a.w - o.a.w) > 30) sorun(`A bırakınca yeniden düzenlenmedi ${JSON.stringify(o.ic)}`);
        if (o.attrs['aria-valuenow'] !== '33' || o.attrs['aria-valuetext'] !== 'Sol %33, sağ %67') sorun(`aria ${JSON.stringify(o.attrs)}`);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(OUT, 'D2-1180-30.png') });
      });

      await durum('D3 1180 sürükle → %70 (öte sürükleme sınırda durur)', async (k, sorun) => {
        const once = await olc(page); await tuvalIz(page);
        k.surerken = await fareSurukle(page, W - 20, { ara: () => surerkenKontrol(page, once, sorun, 'D3') });
        const { o } = await biraktiktan(page, once, sorun, 'D3'); k.olcu = o;
        yarilar(o, MAX, W, H, sorun, 'D3');
        if (o.depo !== String(MAX)) sorun(`cihaz ${o.depo}`);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(OUT, 'D3-1180-70.png') });
      });

      await durum('D4 1180 sürükle → %50', async (k, sorun) => {
        const once = await olc(page); await tuvalIz(page);
        k.surerken = await fareSurukle(page, W / 2, { ara: () => surerkenKontrol(page, once, sorun, 'D4') });
        const { o } = await biraktiktan(page, once, sorun, 'D4'); k.olcu = o;
        yarilar(o, 0.5, W, H, sorun, 'D4');
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(OUT, 'D4-1180-50.png') });
      });

      await durum('D5 1180 çift tık → %50, tek resize', async (k, sorun) => {
        await fareSurukle(page, MAX * W); await page.waitForTimeout(900);
        const once = await olc(page);
        if (once.oran !== String(MAX)) sorun(`hazırlık %70 olmadı: ${once.oran}`);
        const m = tutamakMerkez(once);
        await page.mouse.dblclick(m.x, m.y);
        const { o } = await biraktiktan(page, once, sorun, 'D5'); k.olcu = o;
        yarilar(o, 0.5, W, H, sorun, 'D5');
        if (o.depo !== '0.5') sorun(`cihaz ${o.depo}`);
        // a single click changes nothing
        const tek = await olc(page); await page.mouse.click(tutamakMerkez(tek).x, tutamakMerkez(tek).y); await page.waitForTimeout(600);
        const sonra = await olc(page);
        if (sonra.cizgi.boyutSayisi !== tek.cizgi.boyutSayisi || sonra.oran !== tek.oran) sorun('tek tık bir şey değiştirdi');
      });

      await durum('D6 1180 klavye ← → %5, sınırlar, sayfa çevirmez', async (k, sorun) => {
        await page.locator('.ik-cizgi').focus();
        const once = await olc(page);
        await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(700);
        const iki = await olc(page); k.ikiSol = iki;
        yarilar(iki, 0.4, W, H, sorun, 'D6 ←←');
        if (iki.attrs['aria-valuenow'] !== '40' || iki.attrs['aria-valuetext'] !== 'Sol %40, sağ %60') sorun(`aria ${JSON.stringify(iki.attrs)}`);
        if (iki.cizgi.boyutSayisi - once.cizgi.boyutSayisi !== 2) sorun(`iki adımda ${iki.cizgi.boyutSayisi - once.cizgi.boyutSayisi} resize`);
        if (JSON.stringify(iki.sayfa) !== JSON.stringify(once.sayfa)) sorun(`ok tuşu sayfa çevirdi ${JSON.stringify([once.sayfa, iki.sayfa])}`);
        await page.screenshot({ path: join(OUT, 'D6-1180-klavye-40.png') });
        for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(700);
        const son = await olc(page); k.olcu = son;
        yarilar(son, MAX, W, H, sorun, 'D6 →×10');
        if (son.cizgi.boyutSayisi - iki.cizgi.boyutSayisi !== 6) sorun(`40→70: ${son.cizgi.boyutSayisi - iki.cizgi.boyutSayisi} resize (6 beklenir)`);
        if (JSON.stringify(son.sayfa) !== JSON.stringify(once.sayfa)) sorun('ok tuşu sayfa çevirdi (→)');
        await page.keyboard.press('ArrowUp');   // not this layout's axis
        if ((await olc(page)).oran !== String(MAX)) sorun('↑ yan düzende oranı değiştirdi');
        await page.evaluate(() => document.activeElement?.blur());
      });

      await durum('D7 yenile → oran cihazda kalır (%70)', async (k, sorun) => {
        await t.yukle();
        await ikiKitapAc(page);
        const o = await olc(page); k.olcu = o;
        if (o.depo !== String(MAX) || o.oran !== String(MAX)) sorun(`depo ${o.depo}, --ik-oran ${o.oran}`);
        yarilar(o, MAX, W, H, sorun, 'D7');
        await page.screenshot({ path: join(OUT, 'D7-1180-yenile-70.png') });
      });
      k_hatalar(t, '1180');
      await t.context.close();
    }

    // ---- 1180×820 → 820×1180 rotation, ⇄, the panel: D8, D11, D12 ----
    {
      const t = await sayfaAc(browser, { w: 1180, h: 820 });
      const { page } = t;
      await ikiKitapAc(page);
      await durum('D8 döndür 1180×820 → 820×1180 → geri: aynı oran, aynı sayfa', async (k, sorun) => {
        await fareSurukle(page, 354); await page.waitForTimeout(900);
        // B on another page than A
        await page.locator('#oSliderB').evaluate(el => { el.value = String(Math.min(3, Number(el.max))); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }).catch(() => {});
        await page.waitForTimeout(900);
        const once = await olc(page); k.once = once;
        yarilar(once, MIN, 1180, 820, sorun, 'D8 önce');
        await page.setViewportSize({ width: 820, height: 1180 });
        await page.waitForTimeout(1500);
        const dik = await olc(page); k.dik = dik;
        if (!dik.sinif.includes('ik-ust') || dik.attrs['aria-orientation'] !== 'horizontal' || dik.attrs['aria-valuetext'] !== 'Üst %33, alt %67') sorun(`dikte düzen ${dik.sinif} ${JSON.stringify(dik.attrs)}`);
        yarilar(dik, MIN, 820, 1180, sorun, 'D8 dik');
        if (dik.oran !== String(MIN) || dik.depo !== String(MIN)) sorun(`oran ${dik.oran} / ${dik.depo}`);
        if (JSON.stringify(dik.sayfa) !== JSON.stringify(once.sayfa)) sorun(`döndürünce sayfa değişti ${JSON.stringify([once.sayfa, dik.sayfa])}`);
        await page.screenshot({ path: join(OUT, 'D8-donmus-820-30.png') });
        await page.setViewportSize({ width: 1180, height: 820 });
        await page.waitForTimeout(1500);
        const geri = await olc(page); k.geri = geri;
        yarilar(geri, MIN, 1180, 820, sorun, 'D8 geri');
        if (JSON.stringify(geri.sayfa) !== JSON.stringify(once.sayfa)) sorun(`geri döndürünce sayfa değişti ${JSON.stringify([once.sayfa, geri.sayfa])}`);
      });

      await durum('D11 ⇄ %30: A diğer tarafta aynı boyda, resize yok', async (k, sorun) => {
        const once = await olc(page); await tuvalIz(page);
        await page.locator('#okuyucuB .o-yer').click();
        await page.waitForTimeout(600);
        const o = await olc(page); k.olcu = o;
        if (!o.sinif.includes('ik-takas')) sorun('takas sınıfı yok');
        yarilar(o, MIN, 1180, 820, sorun, 'D11');
        if (o.cizgi.boyutSayisi !== once.cizgi.boyutSayisi) sorun(`takasta ${o.cizgi.boyutSayisi - once.cizgi.boyutSayisi} resize`);
        if (!await tuvalAyni(page)) sorun('takasta tuval değişti');
        if (o.attrs['aria-valuenow'] !== '67' || o.attrs['aria-valuetext'] !== 'Sol %67, sağ %33') sorun(`aria ${JSON.stringify(o.attrs)}`);
        await page.screenshot({ path: join(OUT, 'D11-1180-takas-30.png') });
        await page.locator('#okuyucuB .o-yer').click(); await page.waitForTimeout(400);
        yarilar(await olc(page), MIN, 1180, 820, sorun, 'D11 geri');
      });

      await durum('D12 mini kitaplık paneli oranı izler', async (k, sorun) => {
        await page.evaluate(() => window.__ikiKitap.kapat()); await page.waitForTimeout(600);
        const kapali = await olc(page);
        if (kapali.ayirac !== null && kapali.ayirac.w > 0) sorun(`B kapalıyken çizgi görünüyor ${JSON.stringify(kapali.ayirac)}`);
        await page.locator('#oYanina').click();
        await page.locator('#ikPanel').waitFor();
        await page.waitForTimeout(800);
        const p = await page.locator('#ikPanel').evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
        k.panel = p;
        if (!yakin(p.x, MIN * 1180) || !yakin(p.w, (1 - MIN) * 1180) || p.h !== 820) sorun(`panel %30'a göre değil ${JSON.stringify(p)}`);
        await page.screenshot({ path: join(OUT, 'D12-1180-panel-30.png') });
        await page.setViewportSize({ width: 820, height: 1180 }); await page.waitForTimeout(1200);
        const pd = await page.locator('#ikPanel').evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }).catch(() => null);
        k.panelDik = pd;
        if (pd && (!yakin(pd.y, MIN * 1180) || !yakin(pd.h, (1 - MIN) * 1180))) sorun(`dikte panel %30'a göre değil ${JSON.stringify(pd)}`);
      });
      k_hatalar(t, 'döndürme');
      await t.context.close();
    }

    // ---- 820×1180, touch, book mode: D9, D10 ----
    {
      const W = 820, H = 1180;
      const t = await sayfaAc(browser, { w: W, h: H, touch: true });
      const { page } = t;
      await ikiKitapAc(page, { pdf: false });
      const cdp = await page.context().newCDPSession(page);
      await durum('D9 820×1180 dokunarak sürükle 30 / 70 / 50 (kitap modu)', async (k, sorun) => {
        k.adimlar = [];
        for (const [oran, hedef] of [[0.3, 100], [0.7, 1150], [0.5, 590]]) {
          const once = await olc(page); await tuvalIz(page);
          const s = await dokunSurukle(page, cdp, hedef, { ara: () => surerkenKontrol(page, once, sorun, `D9 %${oran * 100}`, oran === 0.3 ? 'D9-820-surerken.png' : undefined) });
          const { o, fark } = await biraktiktan(page, once, sorun, `D9 %${oran * 100}`);
          yarilar(o, oran, W, H, sorun, `D9 %${oran * 100}`);
          if (o.attrs['aria-orientation'] !== 'horizontal') sorun('yön horizontal değil');
          k.adimlar.push({ oran, surerken: s, birakinca: fark, a: o.a, b: o.b, ic: o.ic });
          await page.screenshot({ path: join(OUT, `D9-820-${oran * 100}.png`) });
        }
      });
      await durum('D10 820×1180 çift dokunuş → %50', async (k, sorun) => {
        await dokunSurukle(page, cdp, 826); await page.waitForTimeout(900);
        const once = await olc(page);
        yarilar(once, 0.7, W, H, sorun, 'D10 hazırlık');
        const m = tutamakMerkez(once);
        await page.touchscreen.tap(m.x, m.y); await page.waitForTimeout(120); await page.touchscreen.tap(m.x, m.y);
        const { o } = await biraktiktan(page, once, sorun, 'D10'); k.olcu = o;
        yarilar(o, 0.5, W, H, sorun, 'D10');
        await page.screenshot({ path: join(OUT, 'D10-820-cift-dokunus-50.png') });
      });
      await cdp.detach();
      k_hatalar(t, '820');
      await t.context.close();
    }

    // ---- reduced motion: D13 ----
    await durum('D13 azaltılmış hareket: çizgide geçiş / animasyon yok', async (k, sorun) => {
      const stil = page => page.evaluate(() => {
        const c = document.querySelector('.ik-cizgi'), g = c.querySelector('.ik-cizgi-tutamak');
        const s = (e, p) => { const x = getComputedStyle(e, p); return { gecis: x.transitionDuration, animasyon: x.animationName + ' ' + x.animationDuration }; };
        return { cizgi: s(c), tutamak: s(g), tutamakOnce: s(g, '::before'), acilis: document.getElementById('app').classList.contains('ik-acilis') };
      });
      for (const motion of ['reduce', 'no-preference']) {
        const t = await sayfaAc(browser, { w: 1180, h: 820, motion });
        await ikiKitapAc(t.page);
        const s = await stil(t.page); k[motion] = s;
        const sifir = v => v.split(',').every(x => parseFloat(x) === 0);
        if (motion === 'reduce') {
          for (const [ad, v] of Object.entries(s)) if (ad !== 'acilis' && (!sifir(v.gecis) || !v.animasyon.startsWith('none'))) sorun(`reduce: ${ad} ${JSON.stringify(v)}`);
          // a drag in reduced motion: still exact
          const once = await olc(t.page);
          await fareSurukle(t.page, 354);
          const { o } = await biraktiktan(t.page, once, sorun, 'D13 reduce');
          yarilar(o, MIN, 1180, 820, sorun, 'D13 reduce');
        } else if (sifir(s.tutamakOnce.gecis)) sorun(`no-preference: tutamak geçişi bekleniyordu ${JSON.stringify(s.tutamakOnce)}`);
        k_hatalar(t, `D13 ${motion}`);
        await t.context.close();
      }
    });

    // ---- the lock off (?ikiKitap=0): D14 ----
    await durum('D14 kilitsiz adres (?ikiKitap=0): çizgi yok, --ik-oran yok (kayıtlı oran olsa da)', async (k, sorun) => {
      const t = await sayfaAc(browser, { w: 1180, h: 820, kilit: false, oncedenOran: '0.3' });
      const { page } = t;
      if (!await page.locator('#spread [data-t]').count()) { await page.locator('#next').click(); await page.waitForTimeout(500); }
      await page.locator('#spread [data-t]').first().click();
      await page.locator('#okuyucu:not([hidden])').waitFor();
      await page.locator('#oMode [data-m="pdf"]').click();
      await page.locator('#okuyucu .o-page canvas').first().waitFor();
      await page.waitForTimeout(800);
      const o = await page.evaluate(() => ({
        cizgi: document.querySelectorAll('.ik-cizgi').length, kanca: typeof window.__ortaCizgi, oran: document.getElementById('app').getAttribute('style'),
        sinif: document.getElementById('app').className, depo: localStorage.getItem('defter.ikiKitap.oran'),
        a: (r => ({ x: r.x, w: r.width, h: r.height }))(document.getElementById('reader').getBoundingClientRect()),
      }));
      k.olcu = o;
      if (o.depo !== '0.3') sorun('hazırlık: kayıtlı oran yok');
      if (o.cizgi !== 0 || o.kanca !== 'undefined' || (o.oran ?? '').includes('--ik-') || /\bik-/.test(o.sinif)) sorun(`kilitsizde iz var ${JSON.stringify(o)}`);
      if (o.a.x !== 0 || o.a.w !== 1180 || o.a.h !== 820) sorun(`A tam ekran değil ${JSON.stringify(o.a)}`);
      await page.screenshot({ path: join(OUT, 'D14-kilitsiz-1180.png') });
      k_hatalar(t, 'kilitsiz');
      await t.context.close();
    });
  } finally {
    await browser?.close();
    await server.stop();
  }
  const gecti = durumlar.length === 14 && durumlar.every(d => !d.sorunlar.length) && hatalarHepsi.length === 0;
  json(join(OUT, 'sonuc.json'), { gecti, saniye: (Date.now() - basla) / 1000, adres: `${ORIGIN}/?demo&ikiKitap=1&lang=tr`, konsolHatasi: hatalarHepsi, durumlar });
  console.log(`Sonuç: ${durumlar.filter(d => !d.sorunlar.length).length}/${durumlar.length} durum geçti, konsol hatası ${hatalarHepsi.length}, çıkış ${gecti ? 0 : 1}`);
  return gecti ? 0 : 1;
}

// the console errors of a page go to the summary (any = failed)
function k_hatalar(t, ad) { hatalarHepsi = hatalarHepsi.concat(t.hatalar.map(h => ({ sayfa: ad, ...h }))); }

try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
