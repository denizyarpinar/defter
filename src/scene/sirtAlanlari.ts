import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { shelfBottom, shelfPitch } from './bookcase';
import { viewParams, type Framing } from './camera';
import { BD, BW, BX, U } from './units';

export interface Boyut { w: number; h: number }
export interface Kutu extends Boyut { x: number; y: number }
// World units, including scale. No scene objects cross this boundary.
export interface KitapPozu {
  id: string; raf: number;
  pos: [number, number, number]; quat: [number, number, number, number];
  boyut: [number, number, number];
}
export interface SirtAlani { id: string; raf: number; ham: Kutu; kutu: Kutu }

export function kitaplikKamerasi(sahne: 'shelf', cerceve: Framing, boyut: Boyut): PerspectiveCamera {
  const camera = new PerspectiveCamera(26, boyut.w / boyut.h, 0.1, 200);
  const { pos, tgt } = viewParams(camera, sahne, cerceve, boyut);
  camera.position.copy(pos); camera.lookAt(tgt); camera.updateMatrixWorld(true);
  return camera;
}

export function rafKamerasi(raf: number, rafSayisi: number, boyut: Boyut, pay = 1.04): PerspectiveCamera {
  // Fixed horizontal field of view: changing only capture width scales all projected
  // x/y distances exactly, rather than refitting the camera and moving the books.
  const hf = 26 * Math.PI / 180;
  const vf = 2 * Math.atan(Math.tan(hf / 2) * boyut.h / boyut.w);
  const camera = new PerspectiveCamera(vf * 180 / Math.PI, boyut.w / boyut.h, 0.1, 200);
  const x = (BX + BW / 2) * U;
  const y = (shelfBottom(raf, rafSayisi) + (shelfPitch(rafSayisi) - 8) / 2) * U;
  const z = BD * U, distance = (BW - 28) * U * Math.max(1, pay) / 2 / Math.tan(hf / 2);
  camera.position.set(x, y, z + distance); camera.lookAt(x, y, z); camera.updateMatrixWorld(true);
  return camera;
}

export function kutuKoseleri(poz: KitapPozu): Vector3[] {
  const q = new Quaternion(...poz.quat), center = new Vector3(...poz.pos), out: Vector3[] = [];
  for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) {
    out.push(new Vector3(x * poz.boyut[0], y * poz.boyut[1], z * poz.boyut[2]).applyQuaternion(q).add(center));
  }
  return out;
}

function clip(k: Kutu, b: Boyut): Kutu | null {
  const x = Math.max(0, k.x), y = Math.max(0, k.y);
  const right = Math.min(b.w, k.x + k.w), bottom = Math.min(b.h, k.y + k.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}

export function izdusenKutu(corners: Vector3[], camera: PerspectiveCamera, boyut: Boyut): Kutu | null {
  // Boxes wholly behind the near plane cannot be touched.
  if (corners.every(p => p.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near)) return null;
  const points = corners.map(p => p.clone().project(camera));
  const xs = points.map(p => (p.x + 1) * boyut.w / 2), ys = points.map(p => (1 - p.y) * boyut.h / 2);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function sirtAlanlari(pozlar: KitapPozu[], kamera: PerspectiveCamera, boyut: Boyut): SirtAlani[] {
  const rows = new Map<number, SirtAlani[]>();
  for (const p of pozlar) {
    if (p.raf < 0) continue;
    const ham = izdusenKutu(kutuKoseleri(p), kamera, boyut);
    if (!ham) continue;
    const row = rows.get(p.raf) ?? []; rows.set(p.raf, row);
    row.push({ id: p.id, raf: p.raf, ham, kutu: { ...ham } });
  }
  const out: SirtAlani[] = [];
  for (const row of [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r)) {
    row.sort((a, b) => a.ham.x - b.ham.x);
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1], b = row[i], right = a.ham.x + a.ham.w;
      if (right <= b.ham.x) continue;
      const mid = (right + b.ham.x) / 2;
      a.kutu.w = mid - a.kutu.x;
      const bRight = b.kutu.x + b.kutu.w;
      b.kutu.x = mid; b.kutu.w = bRight - mid;
    }
    for (const area of row) {
      const kutu = clip(area.kutu, boyut);
      if (kutu) out.push({ ...area, kutu });
    }
  }
  return out;
}

export function rafAlanlari(rafSayisi: number, kamera: PerspectiveCamera, boyut: Boyut): { sira: number; kutu: Kutu }[] {
  const out: { sira: number; kutu: Kutu }[] = [];
  for (let sira = 0; sira < rafSayisi; sira++) {
    const height = shelfPitch(rafSayisi) - 8, bottom = shelfBottom(sira, rafSayisi);
    // The front plane is the touchable shelf opening; projecting its entire depth
    // would incorrectly overlap the opening of the next shelf in perspective.
    const points = [BX + 14, BX + BW - 14].flatMap(x => [bottom, bottom + height].map(y => new Vector3(x * U, y * U, BD * U)));
    const raw = izdusenKutu(points, kamera, boyut), kutu = raw && clip(raw, boyut);
    if (kutu) out.push({ sira, kutu });
  }
  return out;
}

export function yiginAlani(pozlar: KitapPozu[], kamera: PerspectiveCamera, boyut: Boyut): Kutu | null {
  const corners = pozlar.filter(p => p.raf === -1).flatMap(kutuKoseleri);
  if (!corners.length) return null;
  const raw = izdusenKutu(corners, kamera, boyut);
  return raw && clip(raw, boyut);
}

export function pikselButcesi(boyut: Boyut, istenenPr = 2, mpSiniri = 4) {
  const pr = Math.max(1, Math.min(2, istenenPr, Math.sqrt(mpSiniri * 1e6 / (boyut.w * boyut.h))));
  const w = Math.max(1, Math.floor(boyut.w * pr)), h = Math.max(1, Math.floor(boyut.h * pr));
  const mp = w * h / 1e6;
  return { pr, w, h, mp, sinirli: mp > mpSiniri };
}

export function yaklasma(alanlar: SirtAlani[], boyut: Boyut, min = 44, mpSiniri = 4) {
  const enInce = Math.min(...alanlar.map(a => a.kutu.w).filter(w => w > 0));
  const cekimW = Math.ceil(boyut.w * Math.max(1, min / enInce));
  const budget = pikselButcesi({ w: cekimW, h: boyut.h }, 2, mpSiniri);
  return { olcek: cekimW / boyut.w, cekimW, mp: budget.mp, sinirli: budget.sinirli, pr: budget.pr };
}
