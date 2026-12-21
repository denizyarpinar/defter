// Same-file structural edits, actual reader + PDF writer, in-memory Drive only.
// node scripts/iki-kitap-senkron-kontrol.mjs [output folder]
// D2_PORT defaults to 5290; no flags/exports are changed in the working tree.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium, webkit } from 'playwright-core';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv[2] ?? 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/5-dilim2/D2-senkron');
const PORT = Number(process.env.D2_PORT ?? 5290), ORIGIN = `http://localhost:${PORT}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const records = [], errors = [];
let server, browser, livePage;
mkdirSync(OUT, { recursive: true });

const input = await PDFDocument.create(), font = await input.embedFont(StandardFonts.Helvetica);
for (let n = 1; n <= 4; n++) {
  const p = input.addPage([420, 594]);
  p.drawText(`Original content ${n}`, { x: 45, y: 520, size: 24, font });
}
const samplePdf = Buffer.from(await input.save());

async function start() {
  const free = await new Promise(resolve => {
    const s = net.createServer(); s.once('error', () => resolve(false));
    s.listen({ port: PORT, host: '127.0.0.1', exclusive: true }, () => s.close(() => resolve(true)));
  });
  assert(free, `${PORT} occupied; existing process left alone`);
  server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { cwd: ROOT, windowsHide: true, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(ORIGIN)).ok) return; } catch { /* starting */ }
    assert(server.exitCode === null, 'Vite stopped'); await wait(200);
  }
  throw new Error('Vite did not start');
}

async function run(engine, lang) {
  const name = `${engine.name()}-${lang}`;
  const runtime = join(OUT, `runtime-${name}`); mkdirSync(runtime, { recursive: true });
  browser = await engine.launch({ headless: true, ...(engine === chromium ? { channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-rasterization', '--disable-gpu-compositing'] } : {}), env: { ...process.env, TEMP: runtime, TMP: runtime } });
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === '/src/okuma/Okuyucu.ts') {
      const response = await route.fetch();
      return route.fulfill({ response, body: `${await response.text()}\nexport { a as __a, bTarafi as __b, servis as __servis };\n` });
    }
    if (url.pathname.endsWith('/ozet.pdf')) return route.fulfill({ contentType: 'application/pdf', body: samplePdf });
    return route.continue();
  });
  const page = await context.newPage(); livePage = page; page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location().url;
    if (/Failed to load resource/.test(m.text()) && url && new URL(url).origin !== ORIGIN) return;
    errors.push(`${name}: ${m.text()}`);
  });
  page.on('dialog', d => d.accept());
  await page.addInitScript(() => sessionStorage.setItem('defter-dil-donus', JSON.stringify({ kaynak: 'demo', kitapId: 'programlamaya-giris' })));
  await page.goto(`${ORIGIN}/?demo&ikiKitap=1&lang=${lang}`);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60000 });
  await page.locator('#reader:not([hidden])').waitFor();
  if (!await page.locator('#spread [data-t]:visible').count()) { await page.locator('#next').click(); }
  await page.locator('#spread [data-t]:visible').first().click();
  await page.locator('#okuyucu:not([hidden])').waitFor();
  await page.locator('#oMode [data-m="pdf"]').click();
  await page.locator('#okuyucu .o-page.ready canvas').first().waitFor();
  assert(await page.evaluate(() => window.__ikiKitap.ac()), 'B did not open');
  await page.locator('#oModeB [data-m="pdf"]').click();
  await page.locator('#okuyucuB .o-page.ready canvas').first().waitFor();

  await page.evaluate(async bytes => {
    const m = await import('/src/okuma/Okuyucu.ts');
    const fake = await import('/src/okuma/bosSayfaSahte.ts');
    const cache = await import('/src/okuma/pdfOnbellek.ts');
    const a = m.__a, b = m.__b();
    const old = a.pages[0];
    a.bosSahte = fake.bosSayfaSahte(new Uint8Array(bytes), a.book.id, old.ad, {});
    b.bosSahte = a.bosSahte; m.__servis.uploadDeps.drive = a.bosSahte.pdfDrive;
    await cache.putPdf(fake.SAHTE_ID, 't1', new Uint8Array(bytes));
    for (const side of [a, b]) {
      for (const list of Object.values(side.topic.materials)) for (const item of list) for (const f of [item.file, item.cozum]) if (f?.id === old.dosyaId) { f.id = fake.SAHTE_ID; f.modifiedTime = 't1'; }
      await side.showMaterial();
    }
    window.__sync = { a, b, service: m.__servis, events: [], originalTime: performance.timeOrigin };
    m.__servis.abone('dosyaDegisti', e => { window.__sync.events.push({ ...e, time: performance.now() }); });
    a.goToPage(2); b.goToPage(1);
  }, [...samplePdf]);
  const snapshot = () => page.evaluate(() => {
    const { a, b, events } = window.__sync;
    const side = s => ({ n: s.pages.length, at: s.focusPage(), page: s.pages[s.focusPage()]?.pdfSayfa,
      versions: [...new Set(s.pages.map(p => p.modifiedTime))], dom: s.dom.pages.querySelectorAll('.o-page').length });
    return { a: side(a), b: side(b), events };
  });
  const before = await snapshot(); assert(before.a.n === 4 && before.b.n === 4, `initial ${JSON.stringify(before)}`);
  await page.waitForTimeout(300);
  if (name === 'chromium-tr') await page.screenshot({ path: join(OUT, 'once-A-B.png') });

  await page.locator('#oSayfaEkleB').click();
  await page.locator('#oSayfaEkleBalonB [data-yon="once"]').click();
  const start = Date.now();
  await page.locator('#oSayfaEkleBalonB [data-desen="kareli"]').click();
  await page.waitForFunction(() => window.__sync.a.pages.length === 5 && document.querySelectorAll('#okuyucu .o-pages .o-page').length === 5, null, { timeout: 2000 });
  const elapsed = Date.now() - start;
  await page.waitForFunction(() => !window.__sync.service.sayfaIsiDosyalari.size);
  const added = await snapshot();
  assert(added.a.page === 4 && added.b.page === 2, `own anchors ${JSON.stringify(added)}`);
  assert(added.a.versions[0] === added.b.versions[0] && added.a.versions.length === 1, 'versions differ');
  assert(added.events.length === 1 && added.events[0].tur === 'sayfaEkle' && added.events[0].indeks === 1, 'one insertion event');
  // Show the inserted page in A too for the evidence frame, then return to the same content.
  await page.evaluate(() => window.__sync.a.goToPage(1));
  await page.waitForTimeout(350);
  if (name === 'chromium-tr') await page.screenshot({ path: join(OUT, 'sonra-A-B.png') });
  await page.evaluate(() => window.__sync.a.goToPage(3));
  records.push({ name: `${name}-insert-visible-within-2s`, ok: true, elapsed, before, added });

  await page.locator('#oSayfaEkleB').click();
  await page.locator('#oSayfaEkleBalonB [data-sil]').click();
  await page.waitForFunction(() => window.__sync.a.pages.length === 4 && !window.__sync.service.sayfaIsiDosyalari.size, null, { timeout: 10000 });
  const removed = await snapshot();
  assert(removed.a.page === 3 && removed.events.filter(e => e.tur === 'sayfaSil').length === 1, `remove ${JSON.stringify(removed)}`);
  records.push({ name: `${name}-remove-minus-one`, ok: true, detail: removed });

  // The actual toast's undo callback, not a second insertion.
  await page.locator('#toast button').click();
  await page.waitForFunction(() => window.__sync.a.pages.length === 5 && !window.__sync.service.sayfaIsiDosyalari.size, null, { timeout: 10000 });
  const undone = await snapshot();
  assert(undone.a.page === 4 && undone.events.filter(e => e.tur === 'geriKoy').length === 1, `undo ${JSON.stringify(undone)}`);
  records.push({ name: `${name}-undo-plus-one`, ok: true, detail: undone });

  await page.evaluate(() => { window.__sync.a.goToPage(1); window.__sync.b.goToPage(1); });
  await page.locator('#oPenBtn').click(); await page.locator('#oPenBtnB').click();
  await page.waitForFunction(() => {
    const { a, service } = window.__sync, p = a.pages[1];
    return service.penModel.state(`${p.dosyaId}@${p.modifiedTime}`) === 'hazir' && a.mounted.get(1)?.vp;
  });
  await page.waitForTimeout(300);
  const drawn = await page.evaluate(async () => {
    const { a, b, service } = window.__sync;
    const s = a.mounted.get(1).box, r = s.getBoundingClientRect();
    const send = (type, n) => s.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 71, pointerType: 'pen', isPrimary: true,
      button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : .5,
      clientX: r.left + r.width * (.3 + n * .02), clientY: r.top + r.height * (.4 + n * .01) }));
    send('pointerdown', 0); for (let i = 1; i < 8; i++) send('pointermove', i); send('pointerup', 8);
    const key = `${a.pages[1].dosyaId}@${a.pages[1].modifiedTime}`;
    const counts = a.pages.map(p => service.penModel.strokes(key, p.pdfSayfa - 1).length);
    const svg = b.mounted.get(1).box.querySelectorAll(':scope > svg.o-cizim:not(.canli) > *').length;
    await service.saver.flush();
    return { counts, svg };
  });
  assert(drawn.counts[1] === 1 && drawn.counts.every((n, i) => i === 1 || n === 0) && drawn.svg === 1, `wrong page/absent stroke ${JSON.stringify(drawn)}`);
  if (name === 'chromium-tr') await page.screenshot({ path: join(OUT, 'cizgi-dogru-sayfa.png') });
  assert(await page.evaluate(() => performance.timeOrigin === window.__sync.originalTime), 'page reloaded');
  records.push({ name: `${name}-stroke-only-on-new-page-no-reload`, ok: true, detail: drawn });
  await context.close(); await browser.close(); browser = null;
}

try {
  await start();
  await run(chromium, 'tr'); await run(chromium, 'en');
  if (existsSync(webkit.executablePath())) await run(webkit, 'tr');
  else records.push({ name: 'webkit', skipped: true, reason: 'Installed WebKit executable was not found' });
  assert(errors.length === 0, JSON.stringify(errors));
  console.log(`${records.filter(r => r.ok).length} checks passed; console errors 0`);
} catch (e) {
  await livePage?.screenshot({ path: join(OUT, 'hata-senkron.png') }).catch(() => {});
  console.error(e); records.push({ name: 'failure', ok: false, error: String(e) }); process.exitCode = 1;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) { server.kill(); await new Promise(r => server.once('exit', r)); }
  writeFileSync(join(OUT, 'senkron-sonuc.json'), JSON.stringify({ records, errors }, null, 2));
}
