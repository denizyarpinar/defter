import { beforeEach, expect, it, vi } from 'vitest';
import { copAkisiKur, type CopAkisiGirdisi, type DosyaCopIstegi } from '../ui/copAkisi';
import type { CopOnayGirdisi } from '../ui/copOnay';
import type { DosyaCopIsi } from '../drive/dosyaCop';

const fake = vi.hoisted(() => ({ dialog: null as CopOnayGirdisi | null, write: vi.fn() }));
vi.mock('../ui/copOnay', () => ({ copOnayAc: (d: CopOnayGirdisi) => { fake.dialog = d; } }));
vi.mock('../ui/toast', () => ({ toast: vi.fn(), toastUzat: vi.fn() }));
vi.mock('../drive/dosyaCop', async orig => ({ ...await orig<typeof import('../drive/dosyaCop')>(), dosyaCopYaz: (...args: unknown[]) => fake.write(...args) }));

beforeEach(() => { fake.dialog = null; fake.write.mockReset(); });

function prepare() {
  const trace: string[] = [];
  const g = {
    loc: () => ({ rootId: 'R', bookFolderIds: new Map([['book', 'B']]), bookFileIds: new Map([['book', 'J']]) }),
    kilitAcik: () => true, mesgul: () => null, kokKaynagi: () => 'isaretli', yazabilir: () => true,
    oncesi: async () => {}, dosyaApi: {},
  } as unknown as CopAkisiGirdisi;
  const request = {
    kitap: { id: 'book', surum: 2, uniteler: [], kurdele: null }, konu: 'topic', konuKlasorId: 'C',
    hedef: { materyal: 'ozet', dosya: { id: 'P', name: 'P.pdf' }, cozum: { id: 'Q', name: 'P_cozum.pdf' }, etiket: 'P.pdf' },
    kalemYukleniyor: () => false,
    kilitle: (id: string) => { trace.push(`lock:${id}`); return () => { trace.push(`release:${id}`); }; },
    bitti: vi.fn(async (ids: string[]) => { trace.push(`notify:${ids.join(',')}`); }),
    geriGeldi: vi.fn(),
  } as unknown as DosyaCopIstegi;
  copAkisiKur(g).dosyaCopIste(request);
  expect(fake.dialog).not.toBeNull();
  return { trace, request, dialog: fake.dialog! };
}

it('trash success notifies both readers before releasing the file locks; success toast does not publish twice', async () => {
  const { trace, request, dialog } = prepare();
  fake.write.mockImplementation(async (_drive, job: DosyaCopIsi) => { job.basladi = true; job.copte = [true, true]; });
  await dialog.calistir(true);
  expect(trace).toEqual(['lock:P', 'lock:Q', 'notify:P,Q', 'release:P', 'release:Q']);
  dialog.basarili();
  expect(request.bitti).toHaveBeenCalledOnce();
});

it('partial trash failure notifies the file already gone; retry locks only the remaining file and emits each once', async () => {
  const { trace, request, dialog } = prepare();
  fake.write.mockImplementationOnce(async (_drive, job: DosyaCopIsi) => {
    job.basladi = true; job.copte[0] = true; throw new Error('second file failed');
  });
  await expect(dialog.calistir(true)).rejects.toThrow('second file failed');
  expect(trace).toEqual(['lock:P', 'lock:Q', 'notify:P', 'release:P', 'release:Q']);
  trace.length = 0;
  fake.write.mockImplementationOnce(async (_drive, job: DosyaCopIsi) => { job.copte[1] = true; });
  await dialog.calistir(true);
  expect(trace).toEqual(['lock:Q', 'notify:Q', 'release:Q']);
  expect(vi.mocked(request.bitti).mock.calls).toEqual([[['P']], [['Q']]]);
});

it('a lock that throws for the second file releases the first one; nothing is written', async () => {
  const { trace, request, dialog } = prepare();
  request.kilitle = (id: string) => {
    if (id === 'Q') throw new Error('already in the trash');
    trace.push(`lock:${id}`); return () => { trace.push(`release:${id}`); };
  };
  await expect(dialog.calistir(true)).rejects.toThrow('already in the trash');
  expect(trace).toEqual(['lock:P', 'release:P']);
  expect(fake.write).not.toHaveBeenCalled(); expect(request.bitti).not.toHaveBeenCalled();
});
