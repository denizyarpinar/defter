// A0: read-only production-build characterization. No Google account or source changes.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_OUT = process.env.A0_LOG_OUT ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/3-bolme/A0';
const PORT = Number(process.env.A0_PORT ?? 5210);
// The two-reader check imports these helpers; allow its explicit port override.
// Direct A0 characterization keeps its original port guard.
if (![5210, 5211].includes(PORT) && !(process.argv[1]?.endsWith('iki-kitap-kontrol.mjs') && PORT === Number(process.env.D2_PORT))) throw new Error('A0 yalnız 5210 veya 5211 kullanabilir.');
export const ORIGIN = `http://localhost:${PORT}`;
// Kapı 1's four flags plus software compositing/grayscale text: opacity text otherwise
// varied by one channel level on 31 edge pixels although layout and glyphs were identical.
export const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-2d-canvas', '--disable-gpu-rasterization', '--disable-gpu-compositing', '--disable-lcd-text'];
// S9 DEV group (--dev): the same atlas package and made-up read pages as scripts/temiz-yazi-okuyucu-kontrol.mjs.
// The package is outside the repo and only read.
let DEV = false;
// Two books are on by default since 21 Dec (src/okuma/ikiKitap.ts kilitOku). The A0 baselines were taken without them,
// so the frames open with ?ikiKitap=0 (the off switch: the single-book reader of the baselines) unless --bayraksiz is
// given (the address as users get it; expected difference: only the two-books button). Importers get ?ikiKitap=0.
let ADRES_EKI = '&ikiKitap=0';
export const ATLAS_PAKET = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), '..', 'defter-test-dosyalari', 'atlas', '4-paket');
function temizAtlas() {
  if (!existsSync(join(ATLAS_PAKET, 'el-yazisi-atlas.json'))) return null;
  return { atlasJson: readFileSync(join(ATLAS_PAKET, 'el-yazisi-atlas.json'), 'utf8'), atlasPng: readFileSync(join(ATLAS_PAKET, 'el-yazisi-atlas.png')).toString('base64') };
}
const TEMIZ_SAYFA1 = { satirlar: [
  { girinti: 0, parcalar: [{ metin: 'Kuvvet ağırlık öğrenci Şekil üç İçerik', renk: 'kirmizi' }] },
  { girinti: 0, parcalar: [{ metin: 'Beispiele für Kräfte:', renk: 'mavi' }] },
  { girinti: 1, parcalar: [{ metin: 'Gewichtskraft', renk: 'mavi' }, { metin: '(ağırlık)', renk: 'siyah' }] },
  { girinti: 1, parcalar: [{ metin: 'Reibung', renk: 'mavi' }, { metin: 'Rebung', renk: 'mavi', ustuCizili: true }, { metin: '(sürtünme)', renk: 'siyah' }] },
  { girinti: 1, parcalar: [{ metin: 'Federkaft', duzeltme: 'Federkraft', renk: 'yesil' }, { metin: 'F = -D \\cdot s', renk: 'siyah', tur: 'formul' }] },
  { girinti: 0, parcalar: [{ metin: '\\vec{F} = m \\cdot \\vec{a}', renk: 'kirmizi', tur: 'formul' }, { metin: 'Newton 2.', renk: 'diger' }] },
  { girinti: 2, cizim: 'kutuya etki eden kuvvetler, oklarla' },
  { girinti: 0, parcalar: [{ metin: 'Uzun bir satır kelime kaydırmayı göstermek için yazılmıştır ve sayfanın sağ kenarına ulaşınca bir alt satıra geçer; kurşun kalemle.', renk: 'kursun' }] },
] };
const TEMIZ_SAYFA2 = { satirlar: [
  { girinti: 0, parcalar: [{ metin: 'Graphen', renk: 'kirmizi' }] },
  { girinti: 0, parcalar: [{ metin: 'Ein Graph G = (V, E) besteht aus Knoten und Kanten.', renk: 'mavi' }] },
  { girinti: 1, parcalar: [{ metin: 'Grad eines Knotens: deg(v)', renk: 'mavi' }] },
  { girinti: 1, parcalar: [{ metin: '\\sum_{v} deg(v) = 2 \\cdot |E|', renk: 'siyah', tur: 'formul' }] },
  { girinti: 0, parcalar: [{ metin: 'Düğüm derecelerinin toplamı kenar sayısının iki katıdır.', renk: 'yesil' }] },
] };
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const sha = b => createHash('sha256').update(b).digest('hex');
export const json = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2) + '\n'); };
function processLog(value) {
  mkdirSync(DEFAULT_OUT, { recursive: true });
  appendFileSync(join(DEFAULT_OUT, 'proses-gunlugu.jsonl'), JSON.stringify({ zaman: new Date().toISOString(), nodePid: process.pid, ...value }) + '\n');
}
export async function freePort(port) {
  for (const host of ['127.0.0.1', '::1']) {
    const free = await new Promise(resolve => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen({ port, host, exclusive: true }, () => s.close(() => resolve(true))); });
    if (!free) return false;
  }
  return true;
}
// dev=true: Vite development server (source, import.meta.env.DEV hooks such as defterTemizSahte) instead of dist.
export async function startPreview(dev = false) {
  if (!await freePort(PORT)) throw new Error(`${PORT} port dolu; mevcut sürece dokunulmadı.`);
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), ...(dev ? [] : ['preview']), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  processLog({ olay: dev ? 'dev-ac' : 'preview-ac', pid: child.pid, port: PORT });
  let ready = false, log = '';
  // Vite colours its banner when TERM allows it ("Local\x1b[22m:"); strip ANSI codes before matching.
  child.stdout.on('data', b => { log += b; if (log.replace(/\x1b\[[0-9;]*m/g, '').includes('Local:')) ready = true; });
  child.stderr.on('data', b => { log += b; });
  const stop = async () => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await new Promise(r => child.once('exit', r)); } processLog({ olay: 'preview-kapat', pid: child.pid, port: PORT }); };
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) break;
    try { if (ready && child.exitCode === null && (await fetch(ORIGIN)).ok) return { child, stop }; } catch { /* starting */ }
    await wait(100);
  }
  await stop(); throw new Error('vite preview başlamadı; önce npm.cmd run build. ' + log);
}
export const launch = async () => {
  const temp = join(DEFAULT_OUT, 'runtime'); mkdirSync(temp, { recursive: true });
  process.env.TEMP = temp; process.env.TMP = temp;
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: FLAGS });
  const cdp = await browser.newBrowserCDPSession();
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo'); await cdp.detach();
  const pids = processInfo.map(p => p.id);
  processLog({ olay: 'chrome-ac', pids });
  browser.on('disconnected', () => processLog({ olay: 'chrome-kapat', pids }));
  return browser;
};

export async function freshPage(browser, lang = 'tr', emptyTopic = false) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Europe/Berlin', locale: lang === 'tr' ? 'tr-TR' : 'en-US', serviceWorkers: 'block' });
  try {
    // Nothing external is downloaded, including GIS and remote fonts.
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      return u.origin === ORIGIN ? route.continue() : route.abort();
    });
    if (emptyTopic) {
      await context.route('**/ornek/index.json', async route => {
        const data = await (await route.fetch()).json();
        data.klasorler['programlamaya-giris']['A0-Bos-Konu'] = {};
        await route.fulfill({ json: data });
      });
      await context.route('**/ornek/kitaplar/programlamaya-giris/kitap.json', async route => {
        const data = await (await route.fetch()).json();
        data.uniteler[0].konular[0].klasor = 'A0-Bos-Konu';
        await route.fulfill({ json: data });
      });
    }
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.clock.setFixedTime(new Date('2026-12-05T11:00:00.000Z'));
    await page.addInitScript(() => {
      // Use the application's existing language-return entry to open the book by id.
      // It consumes this session-only key at boot; localStorage/IndexedDB stay fresh.
      if (!sessionStorage.getItem('defter-dil-donus')) sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
      const apply = () => {
        const style = document.createElement('style');
        style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';
        document.head.append(style);
      };
      document.addEventListener('DOMContentLoaded', apply, { once: true });
    });
    await page.goto(`${ORIGIN}/?demo${ADRES_EKI}&lang=${lang}`, { waitUntil: 'load' });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#reader:not([hidden])').waitFor();
    await page.waitForTimeout(800);
    return { context, page };
  } catch (e) { await context.close(); throw e; }
}
export async function openTopic(page) {
  // data-t is the topic index (not the translation key) in the desk table.
  if (!await page.locator('#spread [data-t]').count()) { await page.locator('#next').click(); await page.waitForTimeout(500); }
  await page.locator('#spread [data-t]').first().click();
  await page.locator('#okuyucu:not([hidden])').waitFor();
  await page.locator('#oMode [data-m="pdf"]').click();
  await page.locator('.o-page canvas').first().waitFor();
  await page.waitForTimeout(700);
  await jump(page, 1);
}
export async function settle(page) {
  await page.waitForFunction(() => !document.querySelector('#toast')?.classList.contains('show'));
  await page.waitForFunction(() => [...document.querySelectorAll('#okuyucu .o-page')].every(e => {
    const r = e.getBoundingClientRect();
    return r.width === 0 || r.height === 0 || r.bottom <= 110 || r.top >= innerHeight || e.classList.contains('ready');
  }));
  await page.mouse.move(0, 0);
  await page.evaluate(async () => { await document.fonts.ready; for (const a of document.getAnimations()) try { a.finish(); } catch { a.cancel(); } if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  // Require three identical full frames. This does not mask or crop any application pixels.
  let prev = '', same = 0;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(200);
    const b = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const h = sha(b); same = h === prev ? same + 1 : 0; prev = h;
    if (same >= 2) return b;
  }
  throw new Error('Ekran 6 saniyede kararlı hale gelmedi.');
}
export async function paintBarrier(page) {
  // Visibility leaves layout, reader state and storage intact; restoring it invalidates
  // the complete paint tree. The phone popover otherwise retained four AA edge pixels.
  await page.evaluate(async () => {
    const root = document.documentElement, previous = root.style.visibility;
    root.style.visibility = 'hidden';
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    root.style.visibility = previous;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}
export async function jump(page, n) {
  await page.locator('#oSlider').evaluate((el, n) => { el.value = String(n); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, n);
  await page.waitForTimeout(650);
}
export async function zoom200(page) {
  const before = await page.locator('.o-page').first().evaluate(e => e.getBoundingClientRect().width);
  await page.evaluate(() => {
    const area = document.querySelector('#oScroll').getBoundingClientRect();
    document.querySelector('#okuyucu').dispatchEvent(new WheelEvent('wheel', { deltaY: -Math.log(2) / .01, ctrlKey: true, clientX: area.left + area.width / 2, clientY: area.top + area.height / 3, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(1200);
  const after = await page.locator('.o-page').first().evaluate(e => e.getBoundingClientRect().width);
  if (Math.abs(after / before - 2) > .03) throw new Error(`Yakınlaştırma %200 olmadı: oran ${after / before}`);
}
async function state(page, s) {
  if ((s === 'S1' || s === 'S1b') && !await page.locator('#spread [data-u][data-t]').count()) {
    await page.locator('#next').click(); await page.waitForTimeout(500);
  }
  if (s === 'S1') return;
  if (s === 'S1b') {
    if (await page.locator('#next').isDisabled()) return 'Masadaki içindekiler tek sayfa.';
    await page.locator('#next').click(); return;
  }
  if (s === 'S8') {
    if (!await page.locator('#spread [data-t]').count()) { await page.locator('#next').click(); await page.waitForTimeout(500); }
    await page.locator('#spread [data-t]').first().click();
    await page.locator('#okuyucu:not([hidden])').waitFor();
    await page.locator('#oMsg:not([hidden])').waitFor(); return;
  }
  await openTopic(page);
  if (s === 'S3') {
    const count = Number(await page.locator('#oSlider').getAttribute('max'));
    if (count < 2) return 'Örnek PDF tek sayfa.';
    await jump(page, Math.ceil(count / 2));
  } else if (s === 'S4') {
    const button = page.locator('#oMode [data-m="kitap"]');
    if (!await button.isVisible() || await button.isDisabled()) return 'Bu boyda kitap modu kullanılamıyor.';
    await button.click(); await page.waitForTimeout(800);
    // The sample reader starts with a cover; go to the following spread.
    await jump(page, 2);
    const visible = await page.locator('#oSpread').evaluate(e => [...e.children].filter(x => x.getBoundingClientRect().width > 0).length);
    if (visible < 2) return 'Bu boyda kitap modu yalnız tek sayfa gösteriyor.';
  } else if (s === 'S5') {
    await page.locator('#oPenBtn').click();
    await page.locator('#oTools .o-durum-yuva .o-tipucu').waitFor(); // sample status, after real model load
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('show'));
    const color = page.locator('#oTools [data-pop="renk"]');
    if (!await color.isVisible()) return 'Bu boyda renkler çubukta doğrudan gösteriliyor; renk balonu düğmesi gizli.';
    await color.click();
  } else if (s === 'S5b') {
    // A1 addition: pen on, pen toolbar without a popover, one real pen stroke on the visible page.
    await page.locator('#oPenBtn').click();
    await page.locator('#oTools .o-durum-yuva .o-tipucu').waitFor(); // sample status, after real model load
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('show'));
    await page.evaluate(() => {
      const s = document.querySelector('#oScroll').getBoundingClientRect();
      const p = [...document.querySelectorAll('#okuyucu .o-page')].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > s.top + 180 && r.top < s.bottom - 180; });
      if (!p) throw new Error('Çizmek için görünür sayfa yok.');
      const r = p.getBoundingClientRect(), x = r.left + r.width * .3, y = Math.max(s.top, r.top) + 150;
      const el = document.elementFromPoint(x, y);
      for (let k = 0; k <= 13; k++) {
        const type = k === 0 ? 'pointerdown' : k === 13 ? 'pointerup' : 'pointermove';
        el.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', isPrimary: true, clientX: x + Math.min(k, 12) * 7, clientY: y + Math.min(k, 12) * 2, pressure: .5, buttons: k === 13 ? 0 : 1, bubbles: true, cancelable: true }));
      }
    });
    await page.locator('#oPages svg.o-cizim:not(.canli) path').first().waitFor();
    await page.waitForTimeout(650);
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('show'));
  } else if (s === 'S6') {
    await page.locator('#oAraBtn').click(); await page.locator('#oAraKutu').fill('logic');
    await page.waitForFunction(() => { const e = document.querySelector('#oAraSayac'); return /\d/.test(e.textContent) && !document.querySelector('#oAraSonraki').disabled; });
    await page.locator('#okuyucu svg.o-ara rect.gecerli').first().waitFor();
  } else if (s === 'S7') {
    await page.locator('#oTocBtn').click(); await page.locator('#oToc:not([hidden])').waitFor();
  } else if (s === 'S9') {
    if (!await page.evaluate(() => typeof window.defterTemizSahte === 'function')) {
      // Keep this text identical to temel-1 (a changed yok reason counts as a difference). DEV group: --dev.
      if (!DEV) return 'defterTemizSahte yalnız import.meta.env.DEV içinde; dist/preview paketinde yok (Okuyucu.ts:349–378).';
      // The dev hook is installed by a dynamic import after initOkuyucu; give it time.
      await page.waitForFunction(() => typeof window.defterTemizSahte === 'function', null, { timeout: 15000 });
    }
    if (!DEV) throw new Error('Temiz sahte kancası beklenmedik biçimde üretim paketinde bulundu; fixture tanımlanmalı.');
    const atlas = temizAtlas();
    if (!atlas) return `Atlas paketi yok (${ATLAS_PAKET}); S9 çekilemedi.`;
    await page.evaluate(async o => { await window.defterTemizSahte(o); }, { sayfalar: { 0: TEMIZ_SAYFA1, 1: TEMIZ_SAYFA2 }, fotograf: [0, 1], ...atlas });
    await page.locator('#okuyucu .o-page.o-temizsayfa').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
  } else if (s === 'S10') await zoom200(page);
}
export async function pixelDiff(a, b, sideBySide) {
  const [x, y] = await Promise.all([sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true })]);
  let changed = 0;
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) changed = -1;
  else for (let i = 0; i < x.data.length; i += 4) if (x.data.subarray(i, i + 4).some((v, k) => v !== y.data[i + k])) changed++;
  if (changed !== 0 && sideBySide) {
    const w = Math.max(x.info.width, y.info.width), h = Math.max(x.info.height, y.info.height);
    await sharp({ create: { width: w * 2, height: h, channels: 4, background: '#ffffff' } }).composite([{ input: a, left: 0, top: 0 }, { input: b, left: w, top: 0 }]).png().toFile(sideBySide);
  }
  return changed;
}
export async function main(args = process.argv.slice(2)) {
  const option = key => { const i = args.indexOf(key); return i < 0 ? undefined : args[i + 1]; };
  const baseline = option('--karsilastir'), out = option('--temel') ?? option('--cikti');
  if (!out || (!!baseline === !!option('--temel'))) throw new Error('Kullanım: --temel <klasör> VEYA --karsilastir <temel> --cikti <klasör> [--sadece S2,S5] [--boy 1180x820] [--dev (A0_PORT=5211, yalnız S9)] [--bayraksiz (?ikiKitap=0 olmadan)]');
  if (baseline && resolve(out) === resolve(baseline)) throw new Error('Temel üzerine karşılaştırma yazılamaz.');
  // --dev: S9 (Temiz yazı sahte) only exists in the Vite development server; a separate group on port 5211.
  DEV = args.includes('--dev');
  if (args.includes('--bayraksiz')) ADRES_EKI = '';
  if (DEV && PORT !== 5211) throw new Error('--dev yalnız A0_PORT=5211 ile çalışır (5210 dist/preview içindir).');
  const states = option('--sadece')?.split(',') ?? (DEV ? ['S9'] : ['S1', 'S1b', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10']);
  // S5b (A1) is a separate baseline (temel-s5b-1/2): only with --sadece S5b, so the default 88 records stay unchanged.
  const sizes = option('--boy') ? [option('--boy')] : ['390x844', '820x1180', '1180x820', '1920x1080'];
  if (states.some(s => !/^S(1b|5b|[1-9]|10)$/.test(s)) || sizes.some(s => !/^\d+x\d+$/.test(s))) throw new Error('Geçersiz durum veya boy.');
  mkdirSync(out, { recursive: true });
  const server = await startPreview(DEV); const browsers = [];
  const records = [], started = Date.now();
  const retries = [];
  const deskNext = new Map();
  let cleanHookAbsent = false;
  const cleanReason = 'defterTemizSahte yalnız import.meta.env.DEV içinde; dist/preview paketinde yok (Okuyucu.ts:349–378).';
  try {
    // Missing-state checks can reuse observations, never a screenshot context.
    // S1b goes last so S1 has already observed whether another contents page exists.
    const executionOrder = [...states.filter(s => s !== 'S1b'), ...states.filter(s => s === 'S1b')];
    const tasks = sizes.flatMap(size => ['tr', 'en'].flatMap(lang => executionOrder.map(s => ({ size, lang, s }))));
    let next = 0;
    const worker = async () => {
      // Separate browser processes keep the other worker's animation frames from being occluded.
      const browser = await launch(); browsers.push(browser);
      while (next < tasks.length) {
      const index = next++;
      const { size, lang, s } = tasks[index];
      const rec = { ad: `${size}-${lang}-${s}`, boy: size, dil: lang, durum: s };
      const observedAbsent = s === 'S9' && cleanHookAbsent ? cleanReason : s === 'S1b' && deskNext.get(`${size}-${lang}`) === false ? 'Masadaki içindekiler tek sayfa.' : null;
      if (observedAbsent) rec.yok = observedAbsent;
      else {
      for (let attempt = 0; attempt < 2; attempt++) {
      let context;
      try {
        const fresh = await freshPage(browser, lang, s === 'S8'); context = fresh.context;
        const page = fresh.page;
        const [width, height] = size.split('x').map(Number);
        await page.setViewportSize({ width, height }); await page.waitForTimeout(350);
        const absent = await state(page, s);
        if (s === 'S1') deskNext.set(`${size}-${lang}`, await page.locator('#next').isEnabled());
        if (absent) { rec.yok = absent; if (s === 'S9' && absent === cleanReason) cleanHookAbsent = true; }
        else {
          // Negative control changes only this isolated browser DOM, never a repository file.
          if (process.env.A0_NEGATIF === '1') await page.addStyleTag({ content: '#okuyucu .o-top{background:#ff00ff!important}' });
          if ((s === 'S5' && width < 600) || s === 'S5b') await paintBarrier(page); // S5b: the close button kept 4 AA edge pixels (2 levels) at wide sizes without it
          const bytes = await settle(page); writeFileSync(join(out, rec.ad + '.png'), bytes); rec.sha256 = sha(bytes);
        }
        delete rec.hata; break;
      } catch (e) { rec.hata = e.message; retries.push({ ad: rec.ad, deneme: attempt + 1, hata: e.message }); }
      finally { await context?.close(); }
      }
      }
      records[index] = rec; json(join(out, 'kareler.json'), records.filter(Boolean));
      console.log(`${rec.ad}: ${rec.sha256 ?? rec.yok ?? 'HATA: ' + rec.hata}`);
    } };
    await Promise.all([worker(), worker()]);
    json(join(out, 'yeniden-denemeler.json'), retries);
    json(join(out, 'kosu.json'), { chrome: browsers[0].version(), adres: `/?demo${ADRES_EKI}&lang=tr|en`, sunucu: DEV ? 'vite dev (kaynak, DEV kancaları)' : 'vite preview (dist)', flags: FLAGS, negatifKontrol: process.env.A0_NEGATIF === '1', sabitSaat: '2026-12-05T11:00:00Z', saniye: (Date.now() - started) / 1000, cekilen: records.filter(r => r.sha256).length, yok: records.filter(r => r.yok).length, hata: records.filter(r => r.hata).length });
  } finally { await Promise.allSettled(browsers.map(b => b.close())); await server.stop(); }
  const differences = [];
  if (baseline) {
    const refs = JSON.parse(readFileSync(join(baseline, 'kareler.json'), 'utf8'));
    for (const rec of records) {
      const ref = refs.find(r => r.ad === rec.ad);
      let pixels = null;
      if (ref?.sha256 && rec.sha256 && existsSync(join(baseline, rec.ad + '.png'))) pixels = await pixelDiff(join(baseline, rec.ad + '.png'), join(out, rec.ad + '.png'), join(out, rec.ad + '-yan-yana.png'));
      const ok = !rec.hata && !!ref && (pixels === 0 || (!!ref.yok && ref.yok === rec.yok));
      differences.push({ ad: rec.ad, degisenPiksel: pixels, ayni: ok, ...(ok ? {} : { neden: rec.hata ?? (!ref ? 'Temelde kayıt yok.' : 'Piksel veya yok durumu farklı.') }) });
    }
    // With no explicit filter, lost baseline states must fail too.
    const expected = refs.filter(r => sizes.includes(r.boy) && (option('--sadece') ? states.includes(r.durum) : true));
    for (const ref of expected) if (!records.some(r => r.ad === ref.ad)) differences.push({ ad: ref.ad, ayni: false, neden: 'Aday kare eksik.' });
    json(join(out, 'farklar.json'), differences);
  }
  const bad = records.some(r => r.hata) || differences.some(d => !d.ayni);
  console.log(`Sonuç: ${records.length} kayıt, ${differences.filter(d => !d.ayni).length} fark, çıkış ${bad ? 1 : 0}`);
  return bad ? 1 : 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
}
