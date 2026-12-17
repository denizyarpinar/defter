// D1-2, Klasik only. Existing A0 browser/server helpers; no download or Drive writes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

process.env.A0_PORT ??= '5211';
const { ORIGIN, FLAGS, startPreview, launch, freePort, wait, openTopic, pixelDiff } = await import('./okuyucu-tek-kitap-kareler.mjs');
const ROOT_OUT = 'C:/Users/yarpi/Projeler/ajan-ofisi/ceo/cikti/iki-kitap/4-dilim1/D1-2';
const OUT = resolve(process.argv[2] ?? join(ROOT_OUT, 'kitaplik-cekim'));
const SIZES = [[390, 844], [820, 1180], [1180, 820], [1920, 1080]];
const png = result => Buffer.from(result.png.split(',')[1], 'base64');
const meta = ({ png: _png, ...rest }) => rest;
const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const berlin = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' });
function timeGate() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number);
  const minutes = parts[0] * 60 + parts[1];
  if (berlin().startsWith('2026-12-07') && minutes >= 19 * 60 + 30 && minutes < 21 * 60 + 30) throw new Error('Zaman sınırı: yeni çekim 19:30–21:30 arasında başlamaz.');
}
function lab(r, g, b) {
  const linear = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  r = linear(r); g = linear(g); b = linear(b);
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  const x = f((.4124564 * r + .3575761 * g + .1804375 * b) / .95047);
  const y = f(.2126729 * r + .7151522 * g + .072175 * b);
  const z = f((.0193339 * r + .119192 * g + .9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
async function delta(a, b) {
  const [x, y] = await Promise.all([sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true })]);
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) throw new Error('ΔE boyutları farklı');
  let total = 0, max = 0, over5 = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    const p = lab(...x.data.subarray(i, i + 3)), q = lab(...y.data.subarray(i, i + 3));
    const d = Math.hypot(...p.map((v, j) => v - q[j]));
    total += d; max = Math.max(max, d); if (d > 5) over5++;
  }
  const count = x.info.width * x.info.height;
  return { ortalama: total / count, enBuyuk: max, besUstuOrani: over5 / count };
}
async function imageStats(bytes) {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let alpha = 0; const colors = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) alpha++;
    colors.add(data.readUInt32BE(i));
  }
  return { alfaOrani: alpha / (info.width * info.height), renkSayisi: colors.size, cihazPx: { w: info.width, h: info.height } };
}
async function capture(page, w, h, focus, fallback = false) {
  return page.evaluate(({ w, h, focus, fallback }) => window.__ikiKitapSahne.cek(w, h, focus, fallback), { w, h, focus, fallback });
}
async function barrier(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await wait(100);
}
async function diagnostic(page, capture, file) {
  const data = await page.evaluate(async r => {
    const canvas = document.createElement('canvas'); canvas.width = r.cihaz.w; canvas.height = r.cihaz.h;
    const ctx = canvas.getContext('2d'), img = new Image(); img.src = r.png; await img.decode(); ctx.drawImage(img, 0, 0);
    ctx.scale(r.cihaz.w / r.w, r.cihaz.h / r.h);
    const box = (b, color, dashed, fill) => {
      ctx.setLineDash(dashed ? [7, 5] : []); ctx.lineWidth = 1.5; ctx.strokeStyle = color;
      if (fill) { ctx.fillStyle = color + '42'; ctx.fillRect(b.x, b.y, b.w, b.h); }
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    };
    for (const [i, a] of r.kitaplar.entries()) box(a.kutu, ['#ff6868', '#56ecff', '#97ff78', '#ffd95c'][i % 4], false, true);
    for (const a of r.raflar) box(a.kutu, '#ffffff', true, false);
    if (r.yigin) box(r.yigin, '#eb76ff', false, true);
    ctx.setLineDash([]); ctx.fillStyle = '#171d2ddd'; ctx.fillRect(8, 8, Math.min(350, r.w - 16), 53);
    ctx.fillStyle = '#ffffff'; ctx.font = '13px sans-serif';
    ctx.fillText(`${r.kitaplar.length} kitap alanı · ${r.raflar.length} raf`, 17, 29);
    ctx.fillText(`En ince sırt: ${Math.min(...r.kitaplar.map(a => a.kutu.w)).toFixed(2)} px`, 17, 49);
    return canvas.toDataURL('image/png');
  }, capture);
  mkdirSync(resolve(file, '..'), { recursive: true }); writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
}

async function main() {
  timeGate();
  if (!await freePort(Number(new URL(ORIGIN).port))) throw new Error('Test portu dolu; mevcut sürece dokunulmadı.');
  mkdirSync(OUT, { recursive: true });
  const baslangic = berlin(), server = await startPreview(true), records = [];
  let browser;
  try {
    browser = await launch();
    for (const [w, h] of SIZES) {
      const record = { boy: `${w}x${h}`, sorunlar: [], konsolHatalari: [], engellenenDisIstek: [] };
      const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Europe/Berlin', locale: 'tr-TR', serviceWorkers: 'block' });
      try {
        await context.route('**/*', route => new URL(route.request().url()).origin === ORIGIN ? route.continue() : route.abort());
        const page = await context.newPage(); page.setDefaultTimeout(30000);
        page.on('console', m => {
          if (m.type() !== 'error') return;
          const url = m.location().url;
          if (m.text() === 'Failed to load resource: net::ERR_FAILED' && url && new URL(url).origin !== ORIGIN) record.engellenenDisIstek.push(url);
          else record.konsolHatalari.push(m.text());
        });
        page.on('pageerror', e => record.konsolHatalari.push(String(e)));
        await page.clock.setFixedTime(new Date('2026-12-05T11:00:00Z'));
        await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style'); style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'; document.head.append(style);
        }, { once: true }));
        await page.goto(`${ORIGIN}/?demo&ikiKitap=1&lang=tr`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__ikiKitapSahne && getComputedStyle(document.getElementById('loading')).display === 'none', null, { timeout: 60000 });
        await page.evaluate(() => document.fonts.ready); await wait(1800);
        await page.evaluate(() => window.__ikiKitapSahne.gorunum('room')); await barrier(page);
        record.buffer = await page.evaluate(() => {
          const canvas = document.querySelector('#stage canvas'); return { w: canvas.width, h: canvas.height };
        });
        const panel = Math.min(w, h) < 600 ? { w, h } : w >= h ? { w: w / 2, h } : { w, h: h / 2 };
        record.panel = panel;
        const sample = await capture(page, panel.w, panel.h);
        writeFileSync(join(OUT, `ornek-${w}x${h}.png`), png(sample));
        record.ornek = { ...meta(sample), ...await imageStats(png(sample)) };
        if (sample.bosKopya || record.ornek.alfaOrani < .95 || record.ornek.renkSayisi <= 50) record.sorunlar.push('Örnek boş/renksiz');
        // A capture from room view must be invisible after the next frame.
        await barrier(page); const before = await page.screenshot();
        await capture(page, panel.w, panel.h);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
        record.odaIzRaf = 1;
        const after = await page.screenshot(); record.odaIz = await pixelDiff(before, after);
        if (record.odaIz !== 0) record.sorunlar.push('Oda ekranında çekim izi');
        if ((w === 1180 && h === 820) || (w === 820 && h === 1180)) {
          await diagnostic(page, sample, join(ROOT_OUT, 'deniz', w === 1180 ? '1-ipad-yatay-dokunma-alanlari.png' : '2-ipad-dik-dokunma-alanlari.png'));
          // Hide only DOM outside the stage in the test page, without changing application files.
          const hide = await page.addStyleTag({ content: 'body *{visibility:hidden!important}#stage,#stage canvas{visibility:visible!important}' });
          await page.evaluate(() => window.__ikiKitapSahne.gorunum('shelf')); await barrier(page);
          const live = await page.screenshot(); const full = await capture(page, w, h);
          writeFileSync(join(OUT, `canli-${w}x${h}.png`), live); writeFileSync(join(OUT, `tam-${w}x${h}.png`), png(full));
          record.canliDelta = await delta(live, png(full)); if (record.canliDelta.ortalama > 2) record.sorunlar.push('Canlı raf ΔE > 2');
          await hide.evaluate(e => e.remove());
          if (w === 1180) {
            const fallback = await capture(page, w, h, undefined, true);
            writeFileSync(join(OUT, 'yedek-1180x820.png'), png(fallback));
            record.yedek = { ...meta(fallback), delta: await delta(png(full), png(fallback)) };
            if (fallback.yol !== 'readPixels' || record.yedek.delta.ortalama > 1) record.sorunlar.push('Yedek yol ΔE > 1 veya çalışmadı');
            // Both axes exceed the real 1180×820 buffer: exercise four actual tiles,
            // independently through both copy paths, rather than only testing the plan.
            const tiled = await capture(page, 1600, 1200), tiledFallback = await capture(page, 1600, 1200, undefined, true);
            record.parcali = { ...meta(tiled), ...await imageStats(png(tiled)),
              parcaSayisi: Math.ceil(tiled.cihaz.w / record.buffer.w) * Math.ceil(tiled.cihaz.h / record.buffer.h),
              delta: await delta(png(tiled), png(tiledFallback)) };
            writeFileSync(join(OUT, 'parcali-1600x1200.png'), png(tiled));
            if (tiled.bosKopya || record.parcali.alfaOrani < .95 || record.parcali.delta.ortalama > 1) record.sorunlar.push('Parçalı çekim veya yedek yol');
          }
          const counts = sample.kitaplar.reduce((rows, a) => { rows[a.raf] = (rows[a.raf] ?? 0) + 1; return rows; }, {});
          const raf = Number(Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]);
          const focused = await capture(page, panel.w, panel.h, { raf });
          const min = Math.min(...focused.kitaplar.filter(a => a.raf === raf).map(a => a.kutu.w));
          record.odak = { ...meta(focused), raf, enInce: min };
          writeFileSync(join(OUT, `raf-${w}x${h}.png`), png(focused));
          if (min < 44 || focused.mp > 4) record.sorunlar.push('Odakta 44 px / 4 MP şartı');
          // Closed, already moving in the first 380 ms flight, then paused with the PDF reader.
          const closed = await capture(page, panel.w, panel.h);
          const acildi = await page.evaluate(() => window.__ikiKitapSahne.kitapAc('programlamaya-giris'));
          await wait(200);
          const flying = await page.evaluate(async ({ pw, ph }) => {
            const { hasTweens } = await import('/src/scene/tween.ts');
            return { tweenAktif: hasTweens(), resim: window.__ikiKitapSahne.cek(pw, ph) };
          }, { pw: panel.w, ph: panel.h });
          record.ucusDelta = { acildi, tweenAktif: flying.tweenAktif, gecikmeMs: 200, ...await delta(png(closed), png(flying.resim)) };
          if (!acildi || !flying.tweenAktif || record.ucusDelta.ortalama > 2) record.sorunlar.push('Uçuş sırasında raf görüntüsü');
          await page.locator('#reader:not([hidden])').waitFor(); await wait(900); await openTopic(page);
          await page.waitForFunction(() => window.__ikiKitapSahne.durum().paused); await wait(800);
          const readerBefore = await page.screenshot();
          const opened = await page.evaluate(({ pw, ph }) => {
            const result = window.__ikiKitapSahne.cek(pw, ph);
            return { result, durum: window.__ikiKitapSahne.durum() };
          }, { pw: panel.w, ph: panel.h });
          const readerAfter = await page.screenshot();
          record.acikKitap = { delta: await delta(png(closed), png(opened.result)), durum: opened.durum, iz: await pixelDiff(readerBefore, readerAfter) };
          writeFileSync(join(OUT, `acik-kitap-${w}x${h}.png`), png(opened.result));
          writeFileSync(join(OUT, `okuyucu-once-${w}x${h}.png`), readerBefore); writeFileSync(join(OUT, `okuyucu-sonra-${w}x${h}.png`), readerAfter);
          if (record.acikKitap.delta.ortalama > 2 || !opened.durum.dirty || !opened.durum.paused || record.acikKitap.iz !== 0) record.sorunlar.push('Açık kitap / paused / dirty / okuyucu izi');
        }
        await page.evaluate(() => window.__ikiKitapSahne.birak());
        record.birakSonrasi = await page.evaluate(() => window.__ikiKitapSahne.durum());
        if (record.birakSonrasi.tuvalMp !== 0) record.sorunlar.push('Tuval bırakılmadı');
        if (record.konsolHatalari.length) record.sorunlar.push('Konsol hatası');
      } catch (e) { record.sorunlar.push(String(e.stack ?? e)); }
      finally { await context.close(); }
      records.push(record); json(join(OUT, 'sonuc.json'), { baslangic, kayitlar: records });
      console.log(`${w}x${h}: ${record.sorunlar.length ? record.sorunlar.join(' | ') : 'tamam'}`);
    }
  } finally { await browser?.close(); await server.stop(); }
  const passed = records.length === 4 && records.every(r => !r.sorunlar.length);
  json(join(OUT, 'sonuc.json'), { gecti: passed, baslangic, bitis: berlin(), adres: `${ORIGIN}/?demo&ikiKitap=1&lang=tr`, flags: FLAGS, kayitlar: records, arkaPlandaSurecKalmadi: true });
  return passed ? 0 : 1;
}
try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
