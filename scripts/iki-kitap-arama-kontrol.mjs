// P3: real library panel + reader integration, 15 cases. No Google account or Drive writes.
// node scripts/iki-kitap-arama-kontrol.mjs <output> (5223, owns/releases the shared browser queue).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/5-dilim2/D2-1';
const OUT = resolve(process.argv[2] ?? join(BASE, 'P3-arama/duman'));
const LOCK = process.env.D2_LOCK ?? join(BASE, 'tarayici-kilidi');
const RENDER = 'C:/Users/yarpi/Projeler/ajan-ofisi/pano/veri/render-kilidi.txt';
const PORT = Number(process.env.D2_PORT ?? 5223);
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
    try { mkdirSync(LOCK); owned = true; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    if (owned) {
      writeFileSync(join(LOCK, 'sahip.txt'), `P3-arama ${new Date().toISOString()} iki-kitap-arama-kontrol 5223\n`);
      if (!existsSync(RENDER)) {
        const ports = spawnSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true }).stdout;
        writeFileSync(join(OUT, 'port-kontrol.txt'), ports.split('\n').filter(l => /:(5210|5211|5223)\s/.test(l)).join('\n') || '5210/5211/5223 kaydı yok\n');
        for (const port of process.env.D2_PORT ? [PORT] : [5210, 5211, 5223]) assert(await free(port), `${port} occupied`);
        return;
      }
      rmSync(LOCK, { recursive: true }); owned = false;
    }
    console.log('Tarayıcı kuyruğu bekleniyor (60 sn).'); await wait(60_000);
  }
  throw new Error('Tarayıcı kuyruğu 45 dakika dolu kaldı; başka kilit silinmedi.');
}

async function fresh(locked = true, lang = 'tr', width = 1180, height = 820) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage(); page.setDefaultTimeout(25_000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location().url;
    if (/Failed to load resource/.test(m.text()) && url && new URL(url).origin !== ORIGIN) return;
    errors.push(m.text());
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    // Export only the existing callback from the served DEV module for the synthetic fullText result.
    // Demo intentionally has no fullText search; real navigation and PDF highlighting remain unchanged.
    if (url.pathname === '/src/main.ts') {
      const response = await route.fetch();
      return route.fulfill({ response, body: `${await response.text()}\nexport { aramaSonucunaGit as __aramaTestGit };\n` });
    }
    return route.continue();
  });
  await page.goto(`${ORIGIN}/?demo&lang=${lang}${locked ? '&ikiKitap=1' : '&ikiKitap=0'}`);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).display === 'none', null, { timeout: 60_000 });
  return { page, context };
}
async function search(page, q) {
  if (await page.locator('#aramaPaneli').evaluate(e => e.hidden)) {
    const open = await page.locator('#okuyucu').isVisible();
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press(open ? '/' : 'Control+f');
  }
  await page.locator('.ap-kutu').fill(q);
  await page.waitForFunction(() => document.querySelectorAll('.ap-satir').length > 0);
  await page.waitForTimeout(300);
}
const row = (page, text) => page.locator('.ap-satir').filter({ hasText: text }).first();
async function reader(page, suffix = '') {
  await page.locator(`#okuyucu${suffix}.show:not([hidden])`).waitFor();
  await page.locator(`#oTabs${suffix} [aria-selected="true"]`).waitFor();
  await page.locator(`#oMode${suffix} [data-m="pdf"]`).click();
  await page.locator(`#okuyucu${suffix} .o-page.ready canvas`).first().waitFor();
}
async function labels(page, expected) {
  const group = page.locator('.ap-yan').first();
  assert(JSON.stringify(await group.locator('button').allTextContents()) === JSON.stringify(expected), 'position labels');
  assert(await group.getAttribute('role') === 'group' && !!await group.getAttribute('aria-label'), 'accessible group');
  const metrics = await page.locator('.ap-yan button').evaluateAll(buttons => buttons.map(b => {
    const r = b.getBoundingClientRect(), p = b.closest('.ap-satir').getBoundingClientRect();
    return { w: r.width, h: r.height, overflow: b.scrollWidth > b.clientWidth + 1,
      outside: r.left < p.left - 1 || r.right > p.right + 1, title: b.title };
  }));
  assert(metrics.every(x => x.w >= 44 && x.h >= 44 && !x.overflow && !x.outside && x.title), 'button dimensions / overflow / titles');
  return metrics;
}
async function check(name, page, run) {
  try {
    const detail = await run();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, `${String(records.length + 1).padStart(2, '0')}-${name}.png`) });
    records.push({ name, ok: true, detail }); console.log(`GEÇTİ ${name}`);
  } catch (e) {
    records.push({ name, ok: false, error: String(e) }); console.error(`KALDI ${name}: ${e}`);
    await page.screenshot({ path: join(OUT, `hata-${name}.png`) }).catch(() => {});
    throw e;
  }
}
async function synthetic(page, taraf = 'sag') {
  await page.evaluate(async taraf => {
    const main = await import('/src/main.ts');
    main.__aramaTestGit({ eslesme: 'metin', kitapId: 'programlamaya-giris', kitapBaslik: 'Programlamaya Giriş',
      ad: 'ozet.pdf', konuSira: 0, materyal: 'ozet', cozumMu: false, konuDisi: false }, 'logic', taraf);
  }, taraf);
}

try {
  await queue();
  server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, windowsHide: true, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    try { if ((await fetch(ORIGIN)).ok) break; } catch { /* starting */ }
    assert(i < 150 && server.exitCode === null, 'Vite startup'); await wait(200);
  }
  const runtime = join(OUT, 'runtime'); mkdirSync(runtime, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome', headless: true, env: { ...process.env, TEMP: runtime, TMP: runtime },
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-rasterization', '--disable-gpu-compositing'] });
  let f = await fresh(false), p = f.page;
  await check('kilitsiz-tek-acis', p, async () => {
    await search(p, 'blatt'); assert(await p.locator('.ap-yan').count() === 0, 'unlocked buttons');
    await row(p, 'blatt-01_cozum').click(); await reader(p);
    assert(await p.locator('#oTabs [aria-selected="true"]').getAttribute('data-kind') === 'uebungen', 'file tab');
  });
  await check('kilitsiz-okuyucuda-panel-yok', p, async () => {
    await p.keyboard.press('Control+f');
    assert(await p.locator('#aramaPaneli').evaluate(e => e.hidden), 'unlocked panel opened');
    assert(await p.locator('#oAra').isVisible(), 'legacy reader search');
  });
  await f.context.close(); f = await fresh(); p = f.page;
  await check('kilitli-kitap-kapaliyken-tek-acis', p, async () => {
    await search(p, 'koşul'); assert(await p.locator('.ap-yan').count() === 0, 'closed book buttons');
    await row(p, 'Koşullar').click(); await reader(p);
  });
  await check('a-acikken-panel-ve-44px', p, async () => {
    await p.keyboard.press('Control+f');
    assert(await p.locator('#aramaPaneli').evaluate(e => e.hidden), 'reader Ctrl+F was intercepted');
    assert(await p.locator('#oAra').isVisible(), 'A reader search did not open');
    await p.locator('#oAraKapat').click();
    await search(p, 'matris'); return labels(p, ['Sağda aç', 'Solda aç']);
  });
  await check('escape-yalniz-paneli-kapatir', p, async () => {
    await p.keyboard.press('Escape'); assert(await p.locator('#okuyucu').isVisible(), 'A closed by Escape');
    assert(await p.locator('#aramaPaneli').evaluate(e => e.hidden), 'panel did not close');
  });
  await check('sagda-konu-b-acilir', p, async () => {
    await search(p, 'matris'); await row(p, 'Vektörler ve matrisler').locator('[data-taraf="sag"]').click();
    await reader(p, 'B'); assert(await p.locator('#oBookB').textContent() === 'Lineer Cebir', 'wrong B book');
    assert(await p.locator('#oBook').textContent() === 'Programlamaya Giriş', 'row click bubbled to A');
  });
  await check('solda-kitap-b-kalir', p, async () => {
    await search(p, 'lineer'); await row(p, 'Lineer Cebir').locator('[data-taraf="sol"]').click();
    await p.waitForFunction(() => document.querySelector('#rBook')?.textContent === 'Lineer Cebir');
    assert(await p.locator('#okuyucuB').isVisible(), 'B lost on A replacement');
    if (!await p.locator('#spread [data-t]').count()) await p.locator('#next').click();
    await p.locator('#spread [data-t]').first().click(); await reader(p);
    assert(await p.locator('#oBook').textContent() === 'Lineer Cebir', 'A contents uses old desk book');
  });
  await check('metin-sonucu-b-vurgu', p, async () => {
    await synthetic(p); await reader(p, 'B');
    await p.waitForFunction(() => /\d+\/\d+/.test(document.querySelector('#oAraSayacB')?.textContent ?? ''));
    assert(await p.locator('#oBookB').textContent() === 'Programlamaya Giriş', 'text result book');
    await p.locator('#okuyucuB svg.o-ara rect.gecerli').first().waitFor();
    return p.locator('#oAraSayacB').textContent();
  });
  await check('satira-tiklama-a-b-kalir', p, async () => {
    await search(p, 'koşul'); await row(p, 'Koşullar').locator('.ap-ad').click(); await reader(p);
    assert(await p.locator('#oChap').textContent() === 'Koşullar ve döngüler', 'A topic');
    assert(await p.locator('#okuyucuB').isVisible(), 'B closed on row click');
  });
  await check('dikte-altta-ustte', p, async () => {
    await p.setViewportSize({ width: 820, height: 1180 }); await search(p, 'matris');
    return labels(p, ['Altta aç', 'Üstte aç']);
  });
  await check('takas-sonrasi-dikte', p, async () => {
    await p.keyboard.press('Escape'); await p.locator('#okuyucuB .o-yer').click();
    await search(p, 'matris'); return labels(p, ['Üstte aç', 'Altta aç']);
  });
  await check('panel-acikken-dondur-ve-takas-eylemi', p, async () => {
    await p.setViewportSize({ width: 1180, height: 820 }); await p.waitForTimeout(300);
    await labels(p, ['Solda aç', 'Sağda aç']);
    await row(p, 'Vektörler ve matrisler').locator('[data-taraf="sag"]').click(); await reader(p, 'B');
    assert(await p.locator('#oBookB').textContent() === 'Lineer Cebir', 'swapped action wrong role');
  });
  await check('telefon-panelde-tek-acis', p, async () => {
    await search(p, 'koşul'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
    assert(await p.locator('.ap-yan').count() === 0, 'phone buttons');
    await row(p, 'Koşullar').locator('.ap-ad').click(); await reader(p);
  });
  await check('telefon-gec-kalan-sag-eylemi', p, async () => {
    // D2-2 (P6 9a): with B's Drive context on (flag driveYaz false) the phone width above already closed B; the late
    // action must leave B as it was either way (read in the page, as iki-kitap-kontrol.mjs reads B_KAPALI)
    const darKapat = await p.evaluate(async () => (await import('/src/okuma/ikiKitapBayrak.ts')).B_KAPALI.driveYaz === false);
    const bOnce = await p.locator('#okuyucuB').isVisible();
    assert(bOnce === !darKapat, `B at 390 before the late action: ${bOnce} (9a darKapat ${darKapat})`);
    await synthetic(p); await reader(p);
    await p.waitForFunction(() => /\d+\/\d+/.test(document.querySelector('#oAraSayac')?.textContent ?? ''));
    assert(await p.locator('#okuyucuB').isVisible() === bOnce, 'existing B lost on phone fallback');
    return { darKapat, bOnce };
  });
  await f.context.close(); f = await fresh(true, 'en'); p = f.page;
  await check('en-uc-boy-tasma-yok', p, async () => {
    await search(p, 'condition'); await row(p, 'Conditions').click(); await reader(p);
    const all = [];
    for (const [width, height] of [[820, 1180], [1180, 820], [1920, 1080]]) {
      await p.setViewportSize({ width, height }); await search(p, 'matri');
      all.push({ width, height, metrics: await labels(p, width < height ? ['Open below', 'Open above'] : ['Open on the right', 'Open on the left']) });
      await p.screenshot({ path: join(OUT, `en-${width}x${height}.png`) });
    }
    return all;
  });
  await f.context.close();
  assert(errors.length === 0, `page errors: ${errors.join('; ')}`);
  assert(records.length === 15 && records.every(x => x.ok), '15 cases');
} catch (e) {
  console.error(e); process.exitCode = 1;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) { server.kill(); await new Promise(r => server.once('exit', r)); }
  if (owned) rmSync(LOCK, { recursive: true });
  writeFileSync(join(OUT, 'sonuc.json'), JSON.stringify({ records, errors }, null, 2));
  console.log(`${records.filter(x => x.ok).length}/${records.length} geçti; sayfa hatası ${errors.length}`);
}
