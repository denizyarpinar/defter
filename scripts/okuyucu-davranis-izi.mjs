// Production preview only: DOM, real IndexedDB and intercepted storage/network writes.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_OUT, freshPage, jump, json, launch, openTopic, ORIGIN, sha, startPreview } from './okuyucu-tek-kitap-kareler.mjs';

export function normalize(value) {
  const ids = new Map();
  const walk = (v, key = '') => {
    if (typeof v === 'string') {
      if (key === 'guncelleme' || /^\d{4}-\d\d-\d\dT/.test(v)) return '<zaman>';
      if (key === 'id' && /^[\da-f]{8}-[\da-f-]{27,}$/i.test(v)) { if (!ids.has(v)) ids.set(v, `<cizgi-${ids.size + 1}>`); return ids.get(v); }
      return v;
    }
    if (Array.isArray(v)) return v.map(x => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, walk(v[k], k)]));
    return v;
  };
  return walk(value);
}
async function observe(page) {
  return page.evaluate(async () => {
    const records = await new Promise(resolve => {
      const request = indexedDB.open('defter-kalem');
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('bekleyen')) { db.close(); resolve([]); return; }
        const tx = db.transaction('bekleyen', 'readonly'); const q = tx.objectStore('bekleyen').getAll();
        q.onsuccess = () => resolve(q.result); q.onerror = () => resolve({ hata: q.error?.name });
        tx.oncomplete = () => db.close();
      };
      request.onerror = () => resolve({ hata: request.error?.name });
    });
    const button = name => { const el = document.querySelector(`#oTools [${name}]`); return el ? { disabled: el.disabled } : null; };
    const selector = document.querySelector('#oScroll').hidden ? '#oSpread' : '#oPages';
    const svg = [...document.querySelectorAll(`${selector} svg.o-cizim:not(.canli) path`)].map(e => ({ d: e.getAttribute('d'), fill: e.getAttribute('fill'), opacity: e.getAttribute('opacity') }));
    return {
      acik: !document.querySelector('#okuyucu').hidden,
      konumDom: { kitap: document.querySelector('#oBook').textContent, konu: document.querySelector('#oChap').textContent, sayfa: Number(document.querySelector('#oSlider').value), sayfaSayisi: Number(document.querySelector('#oSlider').max), mod: document.querySelector('#oScroll').hidden ? 'kitap' : 'pdf' },
      kalem: { acik: document.querySelector('#oPenBtn').getAttribute('aria-pressed'), geri: button('data-geri'), yinele: button('data-ileri'), gorunenCizgiler: svg },
      bekleyen: records,
      localStorage: Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])),
      yazmalar: window.__a0StorageWrites ?? []
    };
  });
}
async function draw(page, dy = 0) {
  await page.evaluate(dy => {
    const s = document.querySelector('#oScroll').getBoundingClientRect();
    const p = [...document.querySelectorAll('.o-page')].find(e => { const r = e.getBoundingClientRect(); return r.bottom > s.top + 180 && r.top < s.bottom - 180; });
    if (!p) throw new Error('Çizmek için görünür sayfa yok.');
    const r = p.getBoundingClientRect(), x = r.left + r.width * .3, y = Math.max(s.top, r.top) + 150 + dy;
    const el = document.elementFromPoint(x, y);
    for (let k = 0; k <= 13; k++) {
      const type = k === 0 ? 'pointerdown' : k === 13 ? 'pointerup' : 'pointermove';
      el.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', isPrimary: true, clientX: x + Math.min(k, 12) * 7, clientY: y + Math.min(k, 12) * 2, pressure: .5, buttons: k === 13 ? 0 : 1, bubbles: true, cancelable: true }));
    }
  }, dy);
  await page.waitForTimeout(650);
}
// After a real reload the reader restores its position asynchronously; a slider jump made too early can be
// overwritten (seen once under load). Wait for a drawn page, jump, and require the page to stay put.
async function jumpStable(page, n) {
  await page.locator('#okuyucu .o-page.ready').first().waitFor({ timeout: 30000 });
  for (let i = 0; i < 5; i++) {
    await jump(page, n); await page.waitForTimeout(600);
    if (Number(await page.locator('#oSlider').inputValue()) === n) return;
  }
  throw new Error(`Sayfa ${n} sabit kalmadı.`);
}
// The real language-switch caller serializes okuyucuKonumu into sessionStorage.
// Probe in its own fresh context: real reloads must not disturb the pen/close scenario.
async function probePosition(browser) {
  const { page, context } = await freshPage(browser);
  let captured = null;
  try {
    await page.exposeFunction('__a0Position', value => { captured = value; });
    const intercept = () => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) {
        if (this === sessionStorage && k === 'defter-dil-donus') void window.__a0Position(JSON.parse(String(v)));
        return original.call(this, k, v);
      };
    };
    await page.addInitScript(intercept); await page.evaluate(intercept);
    await page.setViewportSize({ width: 1180, height: 820 }); await openTopic(page);
    const positions = [];
    const capture = async (ad, closed = false) => {
      captured = null;
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'load', timeout: 30000 }),
        page.evaluate(() => document.querySelector('#dilBtn').click())
      ]);
      // Wait until the serialized value arrived AND the reload finished.
      for (let i = 0; i < 100 && !captured; i++) await page.waitForTimeout(100);
      if (!captured) throw new Error('Dil dönüşünde okuyucuKonumu kaydı alınamadı.');
      await page.waitForLoadState('load');
      await page.locator(closed ? '#reader:not([hidden])' : '#okuyucu:not([hidden])').waitFor({ timeout: 30000 });
      if (!closed) await page.locator('#okuyucu .o-page.ready').first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(1200);
      positions.push({ ad, deger: captured.okuyucu ? { kitapId: captured.kitapId, ...captured.okuyucu } : null });
    };
    await capture('acilis');
    await jumpStable(page, 3); await capture('sayfaya-git');
    await page.locator('#oMode [data-m="kitap"]').click(); await page.waitForTimeout(700); await capture('mod-degistir');
    await page.locator('#oTocBtn').click(); await page.locator('#oTocList [data-t]').nth(1).click(); await page.waitForTimeout(900); await capture('konu-degistir');
    await page.locator('#oClose').click(); await page.waitForTimeout(700); await capture('kapanis', true);
    return { yontem: 'Gerçek dil düğmesi → dilDegistir → okuyucuKonumu → defter-dil-donus; ayrı temiz bağlamda gerçek yeniden yüklemeler.', konumlar: positions };
  } finally { await context.close(); }
}
export async function main(args = process.argv.slice(2)) {
  const started = Date.now();
  const i = args.indexOf('--cikti'); const out = i < 0 ? args.find(a => !a.startsWith('--')) ?? `${DEFAULT_OUT}/iz.json` : args[i + 1];
  const compareIndex = args.indexOf('--karsilastir');
  const server = await startPreview(); let browser, context;
  const trace = { surum: 1, kaynak: 'dist/preview, örnek kitaplık, giriş yok', kapsamDisi: {
    kalemModeli: 'İç PenModel dışa açık değil; SVG, geri/yinele düğmeleri ve gerçek IndexedDB gözleniyor. clear/flush birim testlerinde ayrıca sabitlenir.',
    okumaDriveYazimi: 'Örnek kitaplıkta ReadingSink null (okumaDurumu.ts); Drive kaydı yok. Masa kaldığın yer metni ve depolama/ağ yazımları gözlenir.'
  }, adimlar: [] };
  const requests = [];
  try {
    browser = await launch();
    const fresh = await freshPage(browser); context = fresh.context; const page = fresh.page;
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) requests.push({ method: request.method(), url: request.url().replace(ORIGIN, '<origin>') }); });
    await page.evaluate(() => {
      window.__a0StorageWrites = [];
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) { window.__a0StorageWrites.push({ depo: this === localStorage ? 'localStorage' : 'sessionStorage', anahtar: k, deger: String(v) }); return set.call(this, k, v); };
    });
    await page.setViewportSize({ width: 1180, height: 820 });
    const record = async ad => {
      const observed = normalize(await observe(page));
      observed.kalem.gorunenCizgiler = { adet: observed.kalem.gorunenCizgiler.length, sha256: sha(JSON.stringify(observed.kalem.gorunenCizgiler)) };
      const pending = JSON.stringify(observed.bekleyen);
      trace.adimlar.push({ ad, ...observed, bekleyenSha256: sha(pending) });
      console.log(ad);
    };
    await openTopic(page); await record('kitap-ac');
    await jump(page, 3); await record('sayfaya-git');
    await page.locator('#oMode [data-m="kitap"]').click(); await page.waitForTimeout(700); await record('mod-degistir');
    await page.locator('#oTocBtn').click();
    await page.locator('#oTocList [data-t]').nth(1).click();
    await page.locator('#oToc').waitFor({ state: 'hidden' }); await page.waitForTimeout(900); await record('konu-degistir');
    await page.locator('#oMode [data-m="pdf"]').click(); await jump(page, 1);
    await page.locator('#oPenBtn').click();
    await page.locator('#oTools .o-durum-yuva .o-tipucu').waitFor();
    await draw(page); await record('kalem-ciz');
    await page.locator('#oTools [data-arac="fosforlu"]').click(); await draw(page, 55); await record('fosforlu-ciz');
    await page.locator('#oTools [data-arac="silgi"]').click(); await draw(page); await record('silgi');
    await page.locator('#oTools [data-geri]').click(); await page.waitForTimeout(650); await record('geri-al');
    await page.locator('#oTools [data-ileri]').click(); await page.waitForTimeout(650); await record('yinele');
    await page.locator('#oClose').click(); await page.waitForTimeout(750); await record('kapat');
    trace.kaldiginYer = await page.locator('#spread').innerText();
    await page.locator('#spread [data-u="0"][data-t="1"]').click();
    await page.locator('#okuyucu:not([hidden])').waitFor(); await page.waitForTimeout(750); await record('yeniden-ac');
    await page.locator('#oPenBtn').click(); await page.waitForTimeout(900); await record('yeniden-kalem-ac');
    const byName = name => trace.adimlar.find(a => a.ad === name);
    const tools = a => a.bekleyen.flatMap(r => r.eklenen.map(e => e.stroke.arac));
    if (!tools(byName('kalem-ciz')).includes('kalem') || !tools(byName('fosforlu-ciz')).includes('fosforlu')) throw new Error('Kalem/fosforlu çizgisi gerçek bekleyen kayda ulaşmadı.');
    if (JSON.stringify(byName('silgi').bekleyen) === JSON.stringify(byName('fosforlu-ciz').bekleyen)) throw new Error('Silgi kaydı değiştirmedi.');
    if (!byName('kapat').bekleyen.length || !byName('kapat').kalem.geri.disabled || !byName('kapat').kalem.yinele.disabled) throw new Error('Kapanışta cihaz kaydı/geçmiş beklenen durumda değil.');
    if (!byName('yeniden-kalem-ac').kalem.gorunenCizgiler.adet || !byName('yeniden-kalem-ac').kalem.geri.disabled || !byName('yeniden-kalem-ac').kalem.yinele.disabled) throw new Error('Yeniden açınca çizgi geri gelmedi veya geçmiş temiz değil.');
    trace.yazmaIstekleri = requests;
    await context.close(); context = null;
    trace.okuyucuKonumu = await probePosition(browser);
    const normalized = normalize(trace); json(out, normalized);
    json(out + '.kosu.json', { saniye: (Date.now() - started) / 1000, chrome: browser.version() });
    if (compareIndex >= 0) {
      const ref = JSON.parse(readFileSync(args[compareIndex + 1], 'utf8'));
      if (JSON.stringify(ref) !== JSON.stringify(normalized)) { console.error('Davranış izi farklı.'); return 1; }
    }
    console.log(`İz yazıldı: ${out}`); return 0;
  } finally { await context?.close(); await browser?.close(); await server.stop(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await main(); } catch (e) { console.error(e); process.exitCode = 1; }
}
