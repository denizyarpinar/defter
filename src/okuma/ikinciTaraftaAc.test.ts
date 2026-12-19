import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ikinciTaraftaAc, type IkinciTarafBaglami, type IkinciTarafHedefi } from './ikinciTaraftaAc';
import { openReader } from '../ui/reader';
import { toast } from '../ui/toast';
import { parseBook } from '../model/parse';
import type { OkuyucuTaraf } from './OkuyucuTaraf';

vi.mock('../ui/reader', () => ({ openReader: vi.fn() }));
vi.mock('../ui/toast', () => ({ toast: vi.fn() }));
vi.mock('./okumaDurumu', () => ({ markOpened: vi.fn() }));
vi.mock('./ikiKitap', () => ({ ikiKitapKilidi: () => true }));

const book = parseBook('target', { baslik: 'Target', surum: 2, uniteler: [{ baslik: 'Unit', konular: [{ baslik: 'Topic', klasor: 'topic' }] }] });

function fixture() {
  const contents = { openReader: vi.fn(), hideContents: vi.fn() };
  const manager = { anaKapanacak: vi.fn(), odakla: vi.fn(), yerlesimDegisti: vi.fn() };
  function side(isA: boolean) {
    const state = {
      open: isA, onClosed: vi.fn() as () => void,
      isOkuyucuOpen: vi.fn(() => state.open),
      kitapId: vi.fn(() => book.id),
      closeOkuyucu: vi.fn(() => {
        if (!state.open) return;
        if (isA) manager.anaKapanacak?.();
        state.open = false;
        state.onClosed();
      }),
      forgetBook: vi.fn(),
      openOkuyucu: vi.fn<OkuyucuTaraf['openOkuyucu']>(async (_book, _folder, _unit, _topic, closed) => {
        state.open = true; state.onClosed = closed;
      }),
      okuyucuAra: vi.fn(async () => 2),
    };
    return state;
  }
  const a = side(true), b = side(false);
  const shell = { acik: false, gecis: false, duzen: vi.fn((): 'yan' | null => 'yan'),
    goster: vi.fn(() => { shell.acik = true; return b; }), gizle: vi.fn(() => { shell.acik = false; }) };
  const context = { a, kabuk: shell, yonetici: manager, icindekiler: () => contents,
    secildi: vi.fn(), paneliKapat: vi.fn() };
  const target: IkinciTarafHedefi = { taraf: 'sag', kitap: book, klasor: 'folder',
    konu: { unit: 0, topic: 0, resume: { unit: 0, topic: 0, materyal: 'ozet', dosya: 'ozet.pdf', sayfa: 1, label: '' } }, metin: 'match' };
  return { a, b, shell, manager, contents, context, target,
    run: (h = target) => ikinciTaraftaAc(context as unknown as IkinciTarafBaglami, h) };
}

beforeEach(() => vi.clearAllMocks());

describe('open a library result on a reader side', () => {
  it('opens the exact file and searches B even while its toolbar search is disabled', async () => {
    const f = fixture();
    expect(await f.run()).toBe(true);
    expect(f.b.openOkuyucu).toHaveBeenCalledWith(book, 'folder', 0, 0, f.shell.gizle, f.target.konu!.resume);
    expect(f.b.okuyucuAra).toHaveBeenCalledWith('match', { ilkEslesmeyeGit: true });
    expect(f.a.closeOkuyucu).not.toHaveBeenCalled();
    expect(f.manager.odakla).toHaveBeenCalledWith('b');
  });
  it('replaces A, preserves B, restores the close callbacks and uses the new callback', async () => {
    const f = fixture(); f.shell.acik = true; f.b.open = true;
    const closed = f.a.onClosed, closeBoth = f.manager.anaKapanacak, nextClosed = vi.fn();
    expect(await f.run({ ...f.target, taraf: 'sol', kapandi: nextClosed })).toBe(true);
    expect(closeBoth).not.toHaveBeenCalled(); expect(closed).not.toHaveBeenCalled();
    expect(f.a.onClosed).toBe(nextClosed); expect(f.manager.anaKapanacak).toBe(closeBoth);
    expect(f.b.closeOkuyucu).not.toHaveBeenCalled(); expect(f.shell.gizle).not.toHaveBeenCalled();
    expect(f.a.openOkuyucu.mock.calls[0]?.[4]).toBe(nextClosed);
    expect(openReader).toHaveBeenCalledWith(book, expect.any(Object));
    f.a.closeOkuyucu();
    expect(closeBoth).toHaveBeenCalledOnce(); expect(nextClosed).toHaveBeenCalledOnce();
  });
  it('replaces an existing B without hiding the shell', async () => {
    const f = fixture(); f.shell.acik = true; f.b.open = true;
    expect(await f.run()).toBe(true);
    expect(f.b.closeOkuyucu).toHaveBeenCalledOnce(); expect(f.shell.gizle).not.toHaveBeenCalled();
  });
  it.each(['sag', 'sol'] as const)('opens book contents on %s without choosing an arbitrary topic', async taraf => {
    const f = fixture();
    expect(await f.run({ ...f.target, taraf, konu: undefined, metin: undefined })).toBe(true);
    expect(f.b.openOkuyucu).not.toHaveBeenCalled(); expect(f.a.openOkuyucu).not.toHaveBeenCalled();
    expect(taraf === 'sag' ? f.contents.openReader : openReader).toHaveBeenCalledWith(book, expect.any(Object));
  });
  it.each(['closed', 'transition', 'noRoom', 'noFolder'] as const)('rejects %s without closing the existing reader', async reason => {
    const f = fixture();
    if (reason === 'closed') f.a.open = false;
    if (reason === 'transition') f.shell.gecis = true;
    if (reason === 'noRoom') f.shell.duzen.mockReturnValue(null);
    if (reason === 'noFolder') f.target.klasor = null;
    expect(await f.run()).toBe(false); expect(f.a.closeOkuyucu).not.toHaveBeenCalled();
    expect(f.b.closeOkuyucu).not.toHaveBeenCalled();
  });
  it('allows single-side A replacement on a phone', async () => {
    const f = fixture(); f.shell.duzen.mockReturnValue(null);
    expect(await f.run({ ...f.target, taraf: 'sol' })).toBe(true);
    expect(f.shell.goster).not.toHaveBeenCalled();
  });
  it('rejects double activation while loading', async () => {
    const f = fixture(); let done!: () => void;
    f.b.openOkuyucu.mockImplementation(() => new Promise<void>(resolve => { done = () => { f.b.open = true; resolve(); }; }));
    const first = f.run(); expect(await f.run()).toBe(false); done();
    expect(await first).toBe(true); expect(f.b.openOkuyucu).toHaveBeenCalledOnce();
  });
  it('hides a newly opened B when opening fails', async () => {
    const f = fixture(); f.b.openOkuyucu.mockRejectedValue(new Error('offline'));
    expect(await f.run()).toBe(false); expect(f.shell.gizle).toHaveBeenCalledOnce();
  });
  it.each(['closed', 'replaced'])('does not finish a stale text search when the side was %s', async reason => {
    const f = fixture(); let done!: () => void;
    f.b.okuyucuAra.mockImplementation(() => new Promise<number>(resolve => { done = () => resolve(0); }));
    const result = f.run();
    await vi.waitFor(() => expect(f.b.okuyucuAra).toHaveBeenCalledOnce());
    if (reason === 'closed') f.b.open = false;
    else f.b.kitapId.mockReturnValue('other');
    done();
    expect(await result).toBe(false);
    expect(f.manager.odakla).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
  it('restores A close callbacks even when release throws', async () => {
    const f = fixture(), closed = f.a.onClosed, closeBoth = f.manager.anaKapanacak;
    f.a.closeOkuyucu.mockImplementation(() => { throw new Error('release'); });
    expect(await f.run({ ...f.target, taraf: 'sol' })).toBe(false);
    expect(f.a.onClosed).toBe(closed); expect(f.manager.anaKapanacak).toBe(closeBoth);
  });
  it('reports an unmarked text match and the plan warning', async () => {
    const f = fixture(); f.b.okuyucuAra.mockResolvedValue(0);
    expect(await f.run({ ...f.target, uyari: 'warning' })).toBe(true);
    expect(toast).toHaveBeenCalledTimes(2); expect(toast).toHaveBeenLastCalledWith('warning');
  });
});
