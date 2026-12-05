import { describe, expect, it } from 'vitest';
import { PenModel } from './cizimModeli';
import { PendingSaver } from './bekleyenKayit';
import type { PendingStore } from './bekleyenDepo';
import type { PendingRecord } from './bekleyenFark';
import type { Stroke } from './cizgi';

const key = 'a0-file@v1';
const stroke = (id: string, clean = false): Stroke => ({ id, arac: 'kalem', renk: '#222222', kalinlik: 2, opaklik: 1, noktalar: [10, 10, 30, 30], ...(clean ? { gorunum: 'temiz' as const } : {}) });
async function model() {
  const m = new PenModel(async () => new Map());
  await m.ensure(key, async () => new Uint8Array());
  return m;
}
describe('A0 single-reader close primitives (node, no DOM)', () => {
  it('clear drops loaded strokes and both views undo/redo history', async () => {
    const m = await model();
    m.add(key, 0, stroke('original'));
    m.add(key, 0, stroke('clean', true));
    m.undo(() => 'temiz');
    expect(m.canUndo()).toBe(true);
    expect(m.canRedo(() => 'temiz')).toBe(true);
    m.clear();
    expect(m.strokes(key, 0)).toEqual([]);
    expect(m.state(key)).toBeUndefined();
    expect(m.dirtyFileIds()).toEqual([]);
    for (const view of ['orijinal', 'temiz'] as const) {
      expect(m.canUndo(() => view)).toBe(false);
      expect(m.canRedo(() => view)).toBe(false);
      expect(m.undo(() => view)).toBeNull();
      expect(m.redo(() => view)).toBeNull();
    }
    await m.ensure(key, async () => new Uint8Array());
    expect(m.strokes(key, 0)).toEqual([]);
  });
  it('flush before clear preserves the last unsaved stroke in device store and restores it without history', async () => {
    const m = await model();
    const records = new Map<string, PendingRecord>();
    const store: PendingStore = {
      ok: true, get: async id => records.get(id) ?? null,
      put: async r => { records.set(r.fileId, r); }, delete: async id => { records.delete(id); }, listIds: async () => [...records.keys()]
    };
    const saver = new PendingSaver(store, fileId => m.state(key) ? { fileId, kaynakModifiedTime: 'v1', dosyaAdi: 'a0.pdf', guncelleme: 'fixed', ...m.diff(key) } : null);
    m.add(key, 0, stroke('unsaved'));
    saver.changed('a0-file');
    const flushing = saver.flush(); // closeOkuyucu's actual flush-before-clear ordering
    m.clear();
    await flushing;
    expect(records.get('a0-file')?.eklenen.map(e => e.stroke.id)).toEqual(['unsaved']);
    await m.ensure(key, async () => new Uint8Array(), () => store.get('a0-file'));
    expect(m.strokes(key, 0).map(s => s.id)).toEqual(['unsaved']);
    expect(m.canUndo()).toBe(false);
    expect(m.canRedo()).toBe(false);
    expect(records.size).toBe(1);
  });
  it('clear during an in-flight load cannot bring old strokes back', async () => {
    let finish!: (bytes: Uint8Array) => void;
    const m = new PenModel(async () => new Map([[0, [stroke('late')]]]));
    const loading = m.ensure(key, () => new Promise(resolve => { finish = resolve; }));
    m.clear(); finish(new Uint8Array()); await loading;
    expect(m.state(key)).toBeUndefined();
    expect(m.strokes(key, 0)).toEqual([]);
    expect(m.canUndo()).toBe(false);
  });
});
