// D2-2 P5: the pen in both books and B's own reader search, 15 cases (smoke). No Google account, nothing written
// to Drive or to the repo: the sample book (?demo&ikiKitap=1), Vite dev server on 5225, Chrome headless.
// Since the D2-2 merge the flag (src/okuma/ikiKitapBayrak.ts) is open in the tree: the first cases run with the file
// as it is (read back in the page, as iki-kitap-kontrol.mjs reads B_KAPALI there). The last cases get B as before
// D2-2: this script serves the module with `kalem`, `arama`, `driveYaz` true for that page only.
//   V1  same PDF in A and B: a stroke drawn in A is in B's page at once (same task, before the next frame), and back
//   V11 Ctrl+Z with the focus in A undoes the newest stroke, which B drew (KARAR 1); again: A's; Ctrl+Y brings it back
//   V12 a pen on B while A's stroke goes on: nothing starts in B, A's stroke is whole; after A lifts, B draws (KARAR 4)
//   #6  both tool bars show the same save status; #7 B's pen is blue; #8 Ctrl+F with the focus in B opens B's search
// Usage: node scripts/iki-kitap-kalem-kontrol.mjs [output folder]   (exit 0 = all 15 passed)
// Owns / releases the shared browser queue (ortak.md): mkdir lock, sahip.txt, render lock, 45 min at most.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CIKTI = 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/5-dilim2';
const OUT = resolve(process.argv[2] ?? join(CIKTI, 'D2-2/P5-kalem/duman'));
const LOCK = process.env.D2_LOCK ?? join(CIKTI, 'D2-1/tarayici-kilidi');
const RENDER = 'C:/Users/yarpi/Projeler/ajan-ofisi/pano/veri/render-kilidi.txt';
const PORT = Number(process.env.D2_PORT ?? 5225);
const ORIGIN = `http://localhost:${PORT}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const records = [], errors = [];
let server, browser, owned = false;
mkdirSync(OUT, { recursive: true });
const free = port => new Promise(resolve => {
  const s = net.createServer(); s.once('error', () => resolve(false));
  s.listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => resolve(true)));
});

async function queue() {
  const deadline = Date.now() + 45 * 60_000;
  while (Date.now() < deadline) {
    if (!existsSync(RENDER)) {
      try { mkdirSync(LOCK); owned = true; }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    if (owned) {
      writeFileSync(join(LOCK, 'sahip.txt'), `P5-kalem ${new Date().toISOString()} iki-kitap-kalem-kontrol ${PORT}\n`);
      if (!existsSync(RENDER)) {
        const ports = spawnSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true }).stdout;
        writeFileSync(join(OUT, 'port-kontrol.txt'), ports.split('\n').filter(l => new RegExp(`:${PORT}\\s`).test(l)).join('\n') || `${PORT} kaydı yok\n`);
        assert(await free(PORT), `${PORT} dolu`);
        return;
      }
      rmSync(LOCK, { recursive: true, force: true }); owned = false;
    }
    console.log('Tarayıcı kuyruğu bekleniyor (60 sn).'); await wait(60_000);
  }
  throw new Error('Tarayıcı kuyruğu 45 dakika dolu kaldı; başka kilit silinmedi.');
}

async function fresh(bayrakAcik) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'tr-TR' });
  const page = await context.newPage(); page.setDefaultTimeout(25_000);
  page.on('pageerror', e => errors.push(`${bayrakAcik ? 'acik' : 'kapali'}: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location().url;
    if (/Failed to load resource/.test(m.text()) && url && new URL(url).origin !== ORIGIN) return;
    errors.push(`${bayrakAcik ? 'acik' : 'kapali'}: ${m.text()}`);
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    if (!bayrakAcik && url.pathname === '/src/okuma/ikiKitapBayrak.ts') {
      const response = await route.fetch();
      const body = (await response.text()).replace(/^(\s*)(kalem|arama|driveYaz):\s*false\b/gm, '$1$2: true');
      return route.fulfill({ response, body });
    }
    return route.continue();
  });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('defter-dil-donus')) sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' }));
  });
  await page.goto(`${ORIGIN}/?demo&ikiKitap=1&lang=tr`);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60_000 });
  await page.locator('#reader:not([hidden])').waitFor();
  return { page, context };
}

// A's first topic in PDF mode, then B with the same book and topic (the dev hook), B in PDF mode too
async function ikiTaraf(page) {
  if (!await page.locator('#spread [data-t]').count()) { await page.locator('#next').click(); await page.waitForTimeout(500); }
  await page.locator('#spread [data-t]').first().click();
  await page.locator('#okuyucu:not([hidden])').waitFor();
  await page.locator('#oMode [data-m="pdf"]').click();
  await page.locator('#okuyucu .o-page.ready canvas').first().waitFor();
  assert(await page.evaluate(() => window.__ikiKitap.ac()) === true, 'B açılmadı');
  await page.locator('#okuyucuB:not([hidden])').waitFor();
  await page.locator('#oModeB [data-m="pdf"]').click();
  await page.locator('#okuyucuB .o-page.ready canvas').first().waitFor();
  await page.waitForTimeout(800);
}

// In the page: the side's first drawn page in view; its strokes (layer elements) and colours
const SAYFA = `(kok) => {
  const sc = document.querySelector(kok + ' .o-scroll').getBoundingClientRect();
  return [...document.querySelectorAll(kok + ' .o-page.ready')].find(e => { const r = e.getBoundingClientRect(); return r.top < sc.bottom - 40 && r.bottom > sc.top + 40 && r.width > 0; });
}`;
const durum = page => page.evaluate(SAYFA_JS => {
  const sayfa = eval(SAYFA_JS);
  const say = kok => { const s = sayfa(kok); const l = s ? [...s.querySelectorAll(':scope > svg.o-cizim:not(.canli) > *')] : []; const renk = x => (x.getAttribute('fill') === 'none' ? x.getAttribute('stroke') : x.getAttribute('fill') ?? x.getAttribute('stroke') ?? '').replace(/\s/g, ''); return { n: l.length, mavi: l.filter(x => ['rgb(29,58,138)', '#1d3a8a'].includes(renk(x).toLowerCase())).length, renkler: [...new Set(l.map(renk))] }; };
  return { a: say('#okuyucu'), b: say('#okuyucuB') };
}, SAYFA);

// One stroke (or its start / rest) by synthetic pen PointerEvents on the side's page; the counts of both sides
// are read in the same task right after pointerup (0 frames) and once more after one animation frame.
const ciz = (page, kok, id, { parca = 'hepsi', dx = 0 } = {}) => page.evaluate(async ([SAYFA_JS, kok, id, parca, dx]) => {
  const sayfa = eval(SAYFA_JS);
  const say = k => { const s = sayfa(k); return s ? s.querySelectorAll(':scope > svg.o-cizim:not(.canli) > *').length : -1; };
  const s = sayfa(kok); if (!s) return { yok: true };
  const r = s.getBoundingClientRect();
  const nokta = i => [r.left + r.width * (0.25 + dx + i * 0.05), r.top + r.height * (0.3 + i * 0.03)];
  const yay = (type, [x, y]) => s.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'pen', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.5, width: 1, height: 1, clientX: x, clientY: y }));
  const once = { a: say('#okuyucu'), b: say('#okuyucuB') };
  if (parca !== 'son') { yay('pointerdown', nokta(0)); for (let i = 1; i < 4; i++) yay('pointermove', nokta(i)); }
  if (parca === 'bas') return { once, canli: document.querySelectorAll(kok + ' svg.o-cizim.canli').length };
  if (parca === 'son') for (let i = 4; i < 7; i++) yay('pointermove', nokta(i));
  yay('pointerup', nokta(parca === 'son' ? 6 : 3));
  const hemen = { a: say('#okuyucu'), b: say('#okuyucuB') };
  await new Promise(r => requestAnimationFrame(() => r()));
  return { once, hemen, kare: { a: say('#okuyucu'), b: say('#okuyucuB') } };
}, [SAYFA, kok, id, parca, dx]);

// The pen model of the file loads after the pen goes on (pdf-lib): strokes are taken once it is ready
async function cizHazir(page, kok, id, o = {}) {
  for (let i = 0; i < 40; i++) {
    const r = await ciz(page, kok, id + i * 100, o);
    const kendi = kok === '#okuyucu' ? 'a' : 'b';
    if (!r.yok && r.hemen[kendi] > r.once[kendi]) return r;
    await page.waitForTimeout(300);
  }
  throw new Error(`${kok}: çizgi alınmadı (model hazır değil?)`);
}
const odak = async (page, kok) => {
  const b = await page.locator(kok === '#okuyucu' ? '#oBook' : '#oBookB').boundingBox();
  await page.mouse.click(b.x + 4, b.y + b.height / 2);
};
const toastMetni = page => page.evaluate(() => document.querySelector('#toast')?.textContent ?? '');

async function check(name, page, run) {
  try {
    const detail = await run();
    await page.screenshot({ path: join(OUT, `${String(records.length + 1).padStart(2, '0')}-${name}.png`) });
    records.push({ name, ok: true, detail }); console.log(`GEÇTİ ${name}`);
  } catch (e) {
    records.push({ name, ok: false, error: String(e) }); console.error(`KALDI ${name}: ${e}`);
    await page.screenshot({ path: join(OUT, `hata-${name}.png`) }).catch(() => {});
  }
}

try {
  await queue();
  server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, windowsHide: true, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    try { if ((await fetch(ORIGIN)).ok) break; } catch { /* starting */ }
    assert(i < 150 && server.exitCode === null, 'Vite açılmadı'); await wait(200);
  }
  const runtime = join(OUT, 'runtime'); mkdirSync(runtime, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome', headless: true, env: { ...process.env, TEMP: runtime, TMP: runtime },
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-rasterization', '--disable-gpu-compositing'] });

  let f = await fresh(true), p = f.page;
  await check('bayrak-acik-sayfada', p, async () => {
    const b = await p.evaluate(async () => ({ ...(await import('/src/okuma/ikiKitapBayrak.ts')).B_KAPALI }));
    assert(b.kalem === false && b.arama === false && b.driveYaz === false, `B_KAPALI ${JSON.stringify(b)}`);
    return b;
  });
  await check('ayni-pdf-iki-tarafta', p, async () => {
    await ikiTaraf(p);
    const d = await p.evaluate(() => window.__ikiKitap.durum());
    assert(d.acik && d.duzen === 'yan', `durum ${JSON.stringify(d)}`);
    assert(await p.locator('#oPenBtnB').isVisible(), 'B\'de Kalem düğmesi görünmüyor');
    return { duzen: d.duzen, aKutu: d.aKutu, bKutu: d.bKutu };
  });
  await check('kalem-iki-tarafta-ayni-dosya-uyarisi', p, async () => {
    await p.locator('#oPenBtn').click();
    await p.locator('#oPenBtnB').click();
    const t = await toastMetni(p);
    assert(await p.locator('#oPenBtn').getAttribute('aria-pressed') === 'true' && await p.locator('#oPenBtnB').getAttribute('aria-pressed') === 'true', 'kalem iki tarafta açık değil');
    assert(t.includes('öteki kitapta da açık'), `toast: ${t}`);
    return { toast: t };
  });
  let v1;
  await check('V1-A-cizer-B-ayni-karede-gosterir', p, async () => {
    v1 = await cizHazir(p, '#okuyucu', 1);
    assert(v1.hemen.b === v1.once.b + 1, `B 0 karede: ${JSON.stringify(v1)}`);
    assert(v1.kare.a === v1.kare.b && v1.kare.a === v1.once.a + 1, `bir kare sonra: ${JSON.stringify(v1)}`);
    return v1;
  });
  await check('V1-B-cizer-A-gosterir-B-mavi', p, async () => {
    const r = await cizHazir(p, '#okuyucuB', 2, { dx: 0.3 });
    assert(r.hemen.a === r.once.a + 1 && r.kare.a === r.kare.b, `A: ${JSON.stringify(r)}`);
    const d = await durum(p);
    assert(d.a.mavi === 1 && d.b.mavi === 1, `mavi çizgi iki tarafta bir tane değil: ${JSON.stringify(d)}`);
    return { r, d };
  });
  await check('kayit-durumu-iki-cubukta-ayni', p, async () => {
    const yuva = await p.evaluate(() => ['#okuyucu', '#okuyucuB'].map(k => { const e = document.querySelector(`${k} .o-tools .o-durum-yuva`); return e ? { etiket: e.getAttribute('aria-label'), metin: e.textContent.trim(), html: e.innerHTML } : null; }));
    assert(yuva[0] && yuva[1], 'durum yuvası yok');
    assert(yuva[0].html === yuva[1].html && yuva[0].etiket === yuva[1].etiket, `farklı: ${JSON.stringify(yuva)}`);
    return yuva;
  });
  await check('V11-A-odakta-CtrlZ-Bnin-cizgisini-alir', p, async () => {
    const once = await durum(p);
    await odak(p, '#okuyucu');
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(150);
    const sonra = await durum(p);
    assert(sonra.a.mavi === 0 && sonra.b.mavi === 0, `mavi kaldı: ${JSON.stringify(sonra)}`);
    assert(sonra.a.n === once.a.n - 1 && sonra.b.n === once.b.n - 1, `sayılar: ${JSON.stringify({ once, sonra })}`);
    return { once, sonra, odak: (await p.evaluate(() => window.__ikiKitap.durum())).odak };
  });
  await check('V11-ikinci-geri-al-A-ve-yinele', p, async () => {
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(150);
    const bos = await durum(p);
    assert(bos.a.n === v1.once.a && bos.b.n === v1.once.b, `ikinci geri al: ${JSON.stringify(bos)}`);
    await odak(p, '#okuyucuB');
    await p.keyboard.press('Control+y');
    await p.waitForTimeout(150);
    const geri = await durum(p);
    assert(geri.a.n === v1.once.a + 1 && geri.b.n === v1.once.b + 1 && geri.a.mavi === 0, `yinele (B'den): ${JSON.stringify(geri)}`);
    return { bos, geri };
  });
  let v12;
  await check('V12-A-cizerken-B-kalemi-reddedilir', p, async () => {
    const bas = await ciz(p, '#okuyucu', 31, { parca: 'bas', dx: 0.1 });
    assert(bas.canli === 1, `A'da canlı çizgi yok: ${JSON.stringify(bas)}`);
    const b = await ciz(p, '#okuyucuB', 32, { dx: 0.35 });
    const t = await toastMetni(p);
    assert(b.hemen.b === b.once.b && b.kare.a === b.once.a, `B çizdi: ${JSON.stringify(b)}`);
    assert(await p.evaluate(() => document.querySelectorAll('#okuyucu svg.o-cizim.canli').length) === 1, 'A\'nın çizgisi bozuldu');
    assert(t.includes('Öteki kitapta çizim sürüyor'), `toast: ${t}`);
    const son = await ciz(p, '#okuyucu', 31, { parca: 'son', dx: 0.1 });
    assert(son.hemen.a === son.once.a + 1 && son.hemen.b === son.once.b + 1, `A'nın çizgisi tamamlanmadı: ${JSON.stringify(son)}`);
    v12 = { bas, b, son, toast: t };
    return v12;
  });
  await check('V12-A-kalkinca-B-serbest', p, async () => {
    const r = await ciz(p, '#okuyucuB', 33, { dx: 0.4 });
    assert(r.hemen.b === r.once.b + 1 && r.hemen.a === r.once.a + 1, `B çizemedi: ${JSON.stringify(r)}`);
    return r;
  });
  await check('CtrlF-B-odakta-Bde-arar', p, async () => {
    await p.locator('#oPenBtnB').click();   // pen off in B (the search bar is the reader's own)
    await odak(p, '#okuyucuB');
    await p.keyboard.press('Control+f');
    await p.locator('#oAraB:not([hidden])').waitFor({ timeout: 3000 });
    const r = { aAra: await p.locator('#oAra').isVisible(), bAra: await p.locator('#oAraB').isVisible(), bOdak: await p.evaluate(() => !!document.activeElement?.closest('#okuyucuB')) };
    assert(r.bAra && !r.aAra, `arama: ${JSON.stringify(r)}`);
    await p.keyboard.press('Escape');
    return r;
  });
  await check('CtrlF-A-odakta-Ada-arar', p, async () => {
    await p.locator('#oPenBtn').click();
    await odak(p, '#okuyucu');
    await p.keyboard.press('Control+f');
    await p.locator('#oAra:not([hidden])').waitFor({ timeout: 3000 });
    const r = { aAra: await p.locator('#oAra').isVisible(), bAra: await p.locator('#oAraB').isVisible() };
    assert(r.aAra && !r.bAra, `arama: ${JSON.stringify(r)}`);
    await p.keyboard.press('Escape');
    return r;
  });
  await f.context.close();

  // B as before D2-2 (kalem, arama, driveYaz closed for this page only): as before
  f = await fresh(false); p = f.page;
  await check('bayrak-kapali-B-kalem-ve-arama-yok', p, async () => {
    const b = await p.evaluate(async () => ({ ...(await import('/src/okuma/ikiKitapBayrak.ts')).B_KAPALI }));
    await ikiTaraf(p);
    const kalemGizli = await p.locator('#oPenBtnB').isHidden(), araGizli = await p.locator('#oAraBtnB').isHidden();
    await odak(p, '#okuyucuB');
    await p.keyboard.press('Control+f');
    await p.waitForTimeout(500);
    const r = { b, kalemGizli, araGizli, aAra: await p.locator('#oAra').isVisible(), bAra: await p.locator('#oAraB').isVisible() };
    assert(b.kalem === true && b.arama === true && kalemGizli && araGizli && !r.aAra && !r.bAra, JSON.stringify(r));
    return r;
  });
  await check('bayrak-kapali-A-kalemi-ve-geri-al-bugunku-gibi', p, async () => {
    await p.locator('#oPenBtn').click();
    const t = await toastMetni(p);
    assert(!t.includes('öteki kitapta'), `toast: ${t}`);
    const r = await cizHazir(p, '#okuyucu', 41);
    // B follows A's strokes of the same file as before this part (D2-0's kalemDegisti listener, base b21a321)
    assert(r.hemen.a === r.once.a + 1 && r.kare.b === r.once.b + 1, `A / B: ${JSON.stringify(r)}`);
    await odak(p, '#okuyucu');
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(150);
    const d = await durum(p);
    assert(d.a.n === r.once.a, `geri al: ${JSON.stringify(d)}`);
    return { toast: t, r, d };
  });
  await f.context.close();
  records.push({ name: 'konsol-ve-sayfa-hatasi-0', ok: errors.length === 0, detail: errors });
  console.log(`${errors.length ? 'KALDI' : 'GEÇTİ'} konsol-ve-sayfa-hatasi-0`);
  assert(records.length === 15 && records.every(x => x.ok), '15 durum');
} catch (e) {
  console.error(e); process.exitCode = 1;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) { server.kill(); await new Promise(r => server.once('exit', r)); }
  if (owned) rmSync(LOCK, { recursive: true, force: true });
  writeFileSync(join(OUT, 'sonuc.json'), JSON.stringify({ records, errors }, null, 2));
  console.log(`${records.filter(x => x.ok).length}/${records.length} geçti; sayfa hatası ${errors.length}`);
}
