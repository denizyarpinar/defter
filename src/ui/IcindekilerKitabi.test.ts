import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Book } from '../model/types';
import { IcindekilerKitabi } from './IcindekilerKitabi';

vi.mock('../okuma/Okuyucu', () => ({
  isOkuyucuOpen: () => false,
  icindekilerDugmesi: () => ({ goster: false }),
}));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

// Node-only stand-ins: measurements and listener ownership, without a browser or new dependency.
function environment(suffix: '' | 'B' = '') {
  const bindings: string[] = [];
  const live = new Map<string, EventListener[]>();
  function target(name: string) {
    return {
      addEventListener(type: string, handler: EventListener) {
        bindings.push(`${name}:${type}`);
        const key = `${name}:${type}`;
        live.set(key, [...live.get(key) ?? [], handler]);
      },
      removeEventListener(type: string, handler: EventListener) {
        const key = `${name}:${type}`;
        live.set(key, (live.get(key) ?? []).filter(h => h !== handler));
      },
    };
  }
  const classes = new Set<string>();
  const spread = {
    style: { width: '', height: '', setProperty: vi.fn() },
    classList: {
      toggle(name: string, on: boolean) { if (on) classes.add(name); else classes.delete(name); },
    },
  };
  const top = { offsetHeight: 38 }, bottom = { offsetHeight: 44 };
  const queries: string[] = [];
  const inner = (selector: string) => selector === '.r-top' ? top : selector === '.r-bottom' ? bottom : null;
  const readerClasses = new Set<string>();
  const reader = {
    id: 'reader' + suffix, nodeType: 1, hidden: true, querySelector: inner,
    classList: {
      add: (name: string) => readerClasses.add(name),
      remove: (name: string) => readerClasses.delete(name),
      contains: (name: string) => readerClasses.has(name),
    },
  };
  const elements: Record<string, unknown> = {
    ['#reader' + suffix]: reader, ['#spread' + suffix]: spread,
    ['#rClose' + suffix]: target('close'), ['#prev' + suffix]: target('prev'),
    ['#next' + suffix]: target('next'), ['#spreadWrap' + suffix]: target('wrap'),
  };
  const root = {
    nodeType: 9,
    querySelector(selector: string) { queries.push(selector); return elements[selector] ?? null; },
  } as unknown as Document;
  let observed: unknown[] = [];
  const disconnect = vi.fn(() => { observed = []; });
  vi.stubGlobal('ResizeObserver', class {
    observe(element: unknown) { bindings.push('observe'); observed.push(element); }
    disconnect = disconnect;
  });
  const win = { ...target('window'), setTimeout };
  let fontsReady: () => void = () => {};
  const fonts = { ...target('fonts'), ready: new Promise<void>(resolve => { fontsReady = resolve; }) };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { fonts });
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++nextFrame, fn); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame));
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  return { root, reader, spread, top, bottom, bindings, live, queries, disconnect, frames, fontsReady, observed: () => observed };
}

const book = { kapak: { renk: '#735' } } as Book;

// Frozen arithmetic from reader.ts @ed9d7ad (before A3), including floor, minimum and strict threshold.
function previousMeasure(vw: number, vh: number, topH: number, botH: number) {
  const avH = vh - topH - botH - 34;
  const single = vw < 760;
  const w = single ? Math.min(vw - 40, avH / 1.4142) : Math.min((vw - 60) / 2, avH / 1.4142);
  const pw = Math.max(140, Math.floor(w));
  return { single, pw, width: (single ? pw : pw * 2) + 'px', height: Math.round(pw * 1.4142) + 'px' };
}

describe('IcindekilerKitabi (A3)', () => {
  it('keeps the previous page geometry, particularly 759/760/761 and the 140px minimum', () => {
    const env = environment();
    let size = { w: 0, h: 0 };
    const instance = new IcindekilerKitabi(env.root, { sonek: '', boyut: () => size });
    instance['book'] = book;
    for (const w of [0, 320, 390, 759, 760, 761, 820, 1180, 1920]) {
      for (const h of [100, 844, 1180]) {
        size = { w, h };
        instance['measure']();
        const old = previousMeasure(w, h, env.top.offsetHeight, env.bottom.offsetHeight);
        expect({ single: instance['single'], pw: instance['pw'], width: env.spread.style.width, height: env.spread.style.height }).toEqual(old);
        expect(instance['layoutSize']()).toBe(`${w}:${h}:38:44`);
      }
    }
    size = { w: 759, h: 844 }; instance['measure'](); expect(instance['single']).toBe(true);
    size.w = 760; instance['measure'](); expect(instance['single']).toBe(false);
    size.h = 100; instance['measure'](); expect(instance['pw']).toBe(140);
  });

  it('keeps page count, turn step and clamped spread progression for odd and even page counts', () => {
    const env = environment();
    const instance = new IcindekilerKitabi(env.root, { sonek: '', boyut: () => ({ w: 820, h: 1180 }) });
    instance['book'] = book;
    const draw = vi.spyOn(instance as unknown as { drawSlots(): void }, 'drawSlots').mockImplementation(() => {});
    for (const single of [true, false]) {
      instance['single'] = single;
      for (const length of [1, 2, 3, 7, 30]) {
        instance['contents'] = Array.from({ length }, () => []);
        expect(instance['pageCount']()).toBe(1 + length);
        expect(instance['pageStep']()).toBe(single ? 1 : 2);
        for (let target = -3; target <= length + 4; target++) {
          const bounded = Math.max(0, Math.min(target, 1 + length - 1));
          const previousStart = single ? bounded : bounded - bounded % 2;
          instance['idx'] = 0;
          instance['flipTo'](target);
          expect(instance['idx']).toBe(previousStart);
          expect(instance['busy']).toBe(false);
        }
      }
    }
    expect(draw).toHaveBeenCalled();
  });

  it('binds nothing during construction, then binds in the original initReader order and disposes all', () => {
    const env = environment();
    const instance = new IcindekilerKitabi(env.root, { sonek: '', boyut: () => ({ w: 820, h: 1180 }) });
    expect(env.queries).toEqual([]);
    expect(env.bindings).toEqual([]);
    instance.initReader(vi.fn(), vi.fn(), vi.fn());
    expect(env.bindings).toEqual([
      'close:click', 'prev:click', 'next:click', 'window:keydown', 'window:resize',
      'window:orientationchange', 'fonts:loadingdone', 'observe', 'observe', 'observe',
      'wrap:pointerdown', 'window:pointerup',
    ]);
    expect(env.observed()).toEqual([env.reader, env.top, env.bottom]);
    env.live.get('wrap:pointerdown')![0]({ clientX: 120, clientY: 45 } as unknown as Event);
    expect(instance['swipe']).toEqual({ x: 120, y: 45 });
    instance.dispose(); instance.dispose();
    expect(env.disconnect).toHaveBeenCalledTimes(1);
    expect([...env.live.values()].flat()).toEqual([]);
    expect(env.observed()).toEqual([]);
    expect(instance['swipe']).toBeNull();
  });

  it('uses the supplied B root, suffix and size; its state is independent of A', () => {
    const a = environment();
    const first = new IcindekilerKitabi(a.root, { sonek: '', boyut: () => ({ w: 1180, h: 820 }) });
    const b = environment('B');
    const second = new IcindekilerKitabi(b.root, { sonek: 'B', boyut: () => ({ w: 390, h: 844 }) });
    first['book'] = book; second['book'] = book;
    first['measure'](); second['measure']();
    expect(first['single']).toBe(false); expect(second['single']).toBe(true);
    expect(b.queries.every(q => q.endsWith('B'))).toBe(true);
    second['idx'] = 3; second['contents'].push([]); second.dispose();
    expect(first['idx']).toBe(0); expect(first['pageCount']()).toBe(2); expect(first.isReaderOpen()).toBe(true);
    const ownRoot = { ...b.reader, querySelector: () => null } as unknown as HTMLElement;
    const rooted = new IcindekilerKitabi(ownRoot, { sonek: 'B', boyut: () => ({ w: 1, h: 1 }) });
    expect(rooted['$']('#reader')).toBe(ownRoot);
  });

  it('cancels a fonts-ready continuation, animations and deferred close callbacks on dispose', async () => {
    vi.useFakeTimers();
    const env = environment();
    const instance = new IcindekilerKitabi(env.root, { sonek: '', boyut: () => ({ w: 820, h: 1180 }) });
    const callback = vi.fn();
    instance['book'] = book;
    instance.refreshReader();
    instance['later'](callback, 260);
    instance['defer'](callback);
    instance['animate'](callback);
    instance['turnTimer'] = window.setTimeout(callback, 840);
    instance.dispose();
    env.fontsReady(); await Promise.resolve();
    vi.runAllTimers();
    expect(callback).not.toHaveBeenCalled();
    expect(env.frames.size).toBe(0);
    expect(instance.isReaderOpen()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('constructs facade A once, delegates every old export and retains the ST object', async () => {
    vi.resetModules();
    const contexts: unknown[] = [];
    const make = vi.fn();
    const methods = {
      initReader: vi.fn(), isReaderOpen: vi.fn(() => true), refreshReader: vi.fn(),
      openReader: vi.fn(), readerShell: vi.fn(), closeReader: vi.fn(), readerYolTasi: vi.fn(),
    };
    const status = {};
    vi.doMock('./IcindekilerKitabi', () => ({
      ST: status,
      IcindekilerKitabi: class {
        constructor(...args: unknown[]) { make(...args); contexts.push(this); Object.assign(this, methods); }
      },
    }));
    const root = {};
    vi.stubGlobal('document', root);
    try {
      const facade = await import('./reader');
      const again = await import('./reader');
      expect(again).toBe(facade); expect(make).toHaveBeenCalledTimes(1); expect(contexts).toHaveLength(1);
      const { viewSize } = await import('./ekran');
      expect(make).toHaveBeenCalledWith(root, { sonek: '', boyut: viewSize });
      const close = vi.fn(), chapter = vi.fn(), edit = vi.fn();
      const context = { shelfName: null, daysSinceOpened: null, owner: null };
      facade.initReader(close, chapter, edit); expect(methods.initReader).toHaveBeenCalledWith(close, chapter, edit);
      expect(facade.isReaderOpen()).toBe(true);
      facade.openReader(book, context); expect(methods.openReader).toHaveBeenCalledWith(book, context);
      facade.refreshReader(); facade.readerShell(true); facade.closeReader(); facade.readerYolTasi('book', 'old', 'new');
      expect(methods.refreshReader).toHaveBeenCalledOnce(); expect(methods.readerShell).toHaveBeenCalledWith(true);
      expect(methods.closeReader).toHaveBeenCalledOnce(); expect(methods.readerYolTasi).toHaveBeenCalledWith('book', 'old', 'new');
      expect(facade.ST).toBe(status); expect(make).toHaveBeenCalledTimes(1);
    } finally { vi.doUnmock('./IcindekilerKitabi'); }
  });
});
