// A0: one command for the later split steps (A1-A5). Builds dist, then compares against the A0 baselines:
// 1) single-book screenshots (dist/preview, port 5210) vs A0/temel-1, 2) S9 "Temiz yazı sahte" (Vite dev,
// port 5211) vs A0/temel-s9-dev-1, 2b) S5b pen toolbar + stroke (dist, port 5210; added in A1, own baseline
// A0/temel-s5b-1, the 88 records above are unchanged), 3) behaviour trace vs A0/iz-1.json, 4) the 21 e2e scripts vs A0/e2e/taban.json
// (pass/fail per script; a script that already failed in the baseline is not a new error).
// Usage: node scripts/okuyucu-a0-karsilastir.mjs <new output folder under A0> [--sadece kareler,s9,s5b,iz,e2e] [--e2e ad1,ad2]
// (--e2e runs only the named e2e scripts; a partial e2e run is a quick check, not the full gate.)
// Exit 0: everything equal to the baseline. Exit 1: a difference or an error; see <output>/sonuc.json.
// No repository file is written (only dist/ by the build); all output stays below the A0 folder.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_OUT, freePort, wait } from './okuyucu-tek-kitap-kareler.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const A0 = resolve(DEFAULT_OUT);
export const E2E = ['kalem-cubugu', 'kitap-sigdir', 'temiz-yazi-okuyucu', 'bos-sayfa', 'icindekiler', 'icindekiler-sayfa', 'arama', 'arama-paneli', 'dil-donus', 'el-modu', 'tahmin', 'surukle', 'dosya-cop', 'coklu-ozet', 'ek-3b', 'ek-ayri', 'ozet-ek', 'konusuz', 'bos-konu', 'konu-tasi', 'kitap-sihirbazi', 'a2-hizli-baslangic'];
// These three read DEFTER_TEST_ORIGIN and need an already running dist/preview; el-modu needs a dev server URL.
const NEEDS_PREVIEW = ['surukle', 'coklu-ozet', 'konu-tasi'];

const args = process.argv.slice(2);
const out = args[0] && !args[0].startsWith('--') ? resolve(args[0]) : null;
const only = (() => { const i = args.indexOf('--sadece'); return i < 0 ? ['kareler', 's9', 's5b', 'iz', 'e2e'] : args[i + 1].split(','); })();
const e2eOnly = (() => { const i = args.indexOf('--e2e'); return i < 0 ? null : args[i + 1].split(','); })();
if (!out) throw new Error('Kullanım: node scripts/okuyucu-a0-karsilastir.mjs <A0 altında yeni klasör> [--sadece kareler,s9,s5b,iz,e2e]');
const protectedDirs = ['temel-1', 'temel-2', 'temel-s9-dev-1', 'temel-s9-dev-2', 'temel-s5b-1', 'temel-s5b-2', 'e2e'].map(p => resolve(A0, p));
if (!out.startsWith(A0 + sep) || protectedDirs.some(p => out === p || out.startsWith(p + sep))) throw new Error('Çıktı A0 altında yeni bir klasör olmalı; taban klasörlerinin üzerine yazılamaz.');
mkdirSync(out, { recursive: true });

const results = [];
const save = () => writeFileSync(join(out, 'sonuc.json'), JSON.stringify(results, null, 2) + '\n');
function run(ad, exe, argv, { env = {}, log = join(out, ad + '.log') } = {}) {
  mkdirSync(dirname(log), { recursive: true });
  const started = Date.now(); let text = '';
  console.log(`Başlıyor: ${ad}`);
  const child = spawn(exe, argv, { cwd: ROOT, windowsHide: true, env: { ...process.env, ...env } });
  child.stdout.on('data', b => { text += b; }); child.stderr.on('data', b => { text += b; });
  return new Promise(res => {
    const done = code => {
      writeFileSync(log, text);
      const rec = { ad, cikis: code, saniye: Math.round((Date.now() - started) / 100) / 10, son5: text.replace(/\x1b\[[0-9;]*m/g, '').trim().split(/\r?\n/).slice(-5) };
      console.log(`Bitti: ${ad} çıkış=${code} ${rec.saniye}s`); res(rec);
    };
    child.on('exit', done); child.on('error', e => { text += e.message; done(-1); });
  });
}
// A vite server for e2e scripts that do not start their own; stopped by this process.
async function server(port, dev) {
  if (!await freePort(port)) throw new Error(`${port} port dolu`);
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), ...(dev ? [] : ['preview']), '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
  const stop = async () => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await new Promise(r => child.once('exit', r)); } };
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://localhost:${port}/`)).ok) return { stop }; } catch { /* starting */ } await wait(100); }
  await stop(); throw new Error(`${port} portunda sunucu başlamadı`);
}

const node = process.execPath;
const build = await run('build', process.env.ComSpec, ['/d', '/c', 'npm.cmd', 'run', 'build']);
results.push(build); save();
if (build.cikis !== 0) { console.error('Build kaldı; karşılaştırma yapılmadı.'); process.exit(1); }
if (only.includes('kareler')) {
  results.push(await run('kareler', node, ['scripts/okuyucu-tek-kitap-kareler.mjs', '--karsilastir', join(A0, 'temel-1'), '--cikti', join(out, 'kareler')], { env: { A0_PORT: '5210' } })); save();
}
if (only.includes('s9')) {
  results.push(await run('s9-dev', node, ['scripts/okuyucu-tek-kitap-kareler.mjs', '--dev', '--karsilastir', join(A0, 'temel-s9-dev-1'), '--cikti', join(out, 's9-dev')], { env: { A0_PORT: '5211' } })); save();
}
if (only.includes('s5b')) {
  results.push(await run('s5b', node, ['scripts/okuyucu-tek-kitap-kareler.mjs', '--sadece', 'S5b', '--karsilastir', join(A0, 'temel-s5b-1'), '--cikti', join(out, 's5b')], { env: { A0_PORT: '5210' } })); save();
}
if (only.includes('iz')) {
  results.push(await run('iz', node, ['scripts/okuyucu-davranis-izi.mjs', '--cikti', join(out, 'iz.json'), '--karsilastir', join(A0, 'iz-1.json')], { env: { A0_PORT: '5210' } })); save();
}
if (only.includes('e2e')) {
  const base = JSON.parse(readFileSync(join(A0, 'e2e', 'taban.json'), 'utf8'));
  const records = [];
  for (const name of E2E.filter(n => !e2eOnly || e2eOnly.includes(n))) {
    const file = join(ROOT, 'scripts', name + '-kontrol.mjs');
    const folder = join(out, 'e2e', name);
    let rec;
    if (!existsSync(file)) rec = { ad: name, cikis: null, durum: 'yok', saniye: 0, son5: [] };
    else {
      mkdirSync(join(folder, 'tmp'), { recursive: true });
      const source = readFileSync(file, 'utf8');
      const port = Number(source.match(/const PORT = (\d+)/)?.[1] ?? source.match(/const origin = 'http:\/\/localhost:(\d+)'/)?.[1] ?? 0);
      if (port && !await freePort(port)) { console.log(`${name}: ${port} dolu; 30 saniye sonra bir kez daha.`); await wait(30000); }
      if (port && !await freePort(port)) rec = { ad: name, cikis: null, durum: 'port dolu', saniye: 30, son5: [] };
      else {
        let srv;
        try {
          const argv = [file, ...(name === 'arama' ? ['logic'] : []), folder];
          const env = { TMP: join(folder, 'tmp'), TEMP: join(folder, 'tmp') };
          if (NEEDS_PREVIEW.includes(name)) { srv = await server(5210, false); env.DEFTER_TEST_ORIGIN = 'http://localhost:5210'; }
          if (name === 'el-modu') { srv = await server(5211, true); argv.push('http://localhost:5211'); }
          rec = await run(name, node, argv, { env, log: join(folder, 'kosu.log') });
        } catch (e) { rec = { ad: name, cikis: -1, saniye: 0, son5: [e.message] }; }
        finally { await srv?.stop(); }
      }
    }
    const ref = base.find(r => r.betik === name);
    const status = r => r?.durum ?? (r?.cikis === 0 ? 'gecti' : 'kaldi');
    rec.taban = status(ref); rec.simdi = status(rec); rec.ayni = !!ref && rec.taban === rec.simdi;
    records.push(rec); writeFileSync(join(out, 'e2e', 'sonuc.json'), JSON.stringify(records, null, 2) + '\n');
  }
  const changed = records.filter(r => !r.ayni);
  writeFileSync(join(out, 'e2e-fark.json'), JSON.stringify(changed, null, 2) + '\n');
  results.push({ ad: 'e2e', cikis: changed.length ? 1 : 0, gecti: records.filter(r => r.simdi === 'gecti').length, kaldi: records.filter(r => r.simdi === 'kaldi').length, fark: changed.map(r => `${r.ad}: taban ${r.taban} → şimdi ${r.simdi}`) }); save();
}
const bad = results.filter(r => r.cikis !== 0);
console.log(bad.length ? `FARK/HATA: ${bad.map(r => r.ad).join(', ')} (ayrıntı: ${join(out, 'sonuc.json')})` : 'Hepsi taban ile aynı.');
process.exitCode = bad.length ? 1 : 0;
