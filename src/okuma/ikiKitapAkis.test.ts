import { afterEach, expect, it, vi } from 'vitest';
import { transformWithOxc } from 'vite';
import facade from './Okuyucu.ts?raw';
import reader from './OkuyucuTaraf.ts?raw';

afterEach(() => vi.unstubAllGlobals());

// Run the actual facade callbacks with small collaborators, as the existing reader key tests do.
async function selection(context?: object) {
  const { code } = await transformWithOxc(facade, 'Okuyucu.ts');
  const body = code.match(/onSec: (\(id, kaynak\) => \{[\s\S]*?)\n\s*\},?\n\s*\}\);/)?.[1];
  expect(body).toBeDefined();
  const book = { id: 'book-b' }, found = { book, folder: 'local/book-b', context };
  const a = { isOkuyucuOpen: () => true };
  const kabuk = { acik: false, gecis: false, duzen: () => 'yan', goster: vi.fn(() => { kabuk.acik = true; return {}; }) };
  const panel = { close: vi.fn() }, contents = { openReader: vi.fn() }, findBook = vi.fn(() => found);
  const markOpened = vi.fn();
  const onSec = new Function('a', 'kabuk', 'panel', 'contents', 'findBook', 'markOpened', `let lastSelection = null, selected = null; return ${body}\n};`)(a, kabuk, panel, contents, findBook, markOpened) as (id: string, source: string) => void;
  return { onSec, found, kabuk, panel, contents, findBook, markOpened };
}

it.each(['sirt', 'liste'])('D1-4: %s selection closes the panel and opens the selected book contents exactly once', async source => {
  const s = await selection(); s.onSec('book-b', source); s.onSec('book-b', source);
  expect(s.findBook).toHaveBeenCalledExactlyOnceWith('book-b');
  expect(s.panel.close).toHaveBeenCalledTimes(1); expect(s.kabuk.goster).toHaveBeenCalledExactlyOnceWith(true);
  expect(s.contents.openReader).toHaveBeenCalledExactlyOnceWith(s.found.book, { shelfName: null, daysSinceOpened: null, owner: null });
  expect(s.markOpened).toHaveBeenCalledExactlyOnceWith(s.found.book);
});

it('D1-4: while opening, a second selection cannot replace the book or build another B', async () => {
  const s = await selection(); s.kabuk.gecis = true; s.onSec('other', 'sirt');
  expect(s.findBook).not.toHaveBeenCalled(); expect(s.kabuk.goster).not.toHaveBeenCalled();
});

it('D1-4: B contents uses the selected book shelf/context from the current library', async () => {
  const context = { shelfName: 'Shelf 2', daysSinceOpened: 3, owner: null };
  const s = await selection(context); s.onSec('book-b', 'sirt');
  expect(s.contents.openReader).toHaveBeenCalledExactlyOnceWith(s.found.book, context);
});

it('D1-4: a topic from B contents opens that book and folder in B with the shell close callback', async () => {
  const { code } = await transformWithOxc(facade, 'Okuyucu.ts');
  const body = code.match(/contents.initReader\(kabuk.gizle, (\(unit, topic, resume\) => \{[\s\S]*?)\n\s*\}, \(\) => \{\}\);/)?.[1];
  expect(body).toBeDefined();
  const selected = { book: { id: 'chosen' }, folder: 'folder' }, kabuk = { acik: true, gecis: false, gizle: vi.fn() };
  const b = { openOkuyucu: vi.fn() }, yonetici = { odakla: vi.fn() };
  const onTopic = new Function('selected', 'kabuk', 'b', 'yonetici', `return ${body}\n};`)(selected, kabuk, b, yonetici);
  const resume = { sayfa: 4 }; onTopic(1, 2, resume);
  expect(b.openOkuyucu).toHaveBeenCalledExactlyOnceWith(selected.book, 'folder', 1, 2, kabuk.gizle, resume);
  expect(yonetici.odakla).toHaveBeenCalledWith('b');
  kabuk.gecis = true; onTopic(1, 2); expect(b.openOkuyucu).toHaveBeenCalledTimes(1);
});

it('D1-4 R6: Escape closes a layer, then B, then follows the original single-reader close', async () => {
  const { code } = await transformWithOxc(reader, 'OkuyucuTaraf.ts');
  const body = code.match(/^\tkeydown = [\s\S]*?^\t\};/m)?.[0]; expect(body).toBeDefined();
  vi.stubGlobal('document', { getElementById: () => null });
  const side = new Function(`return new class { open = true; ${body} };`)();
  let layer = true, bOpen = true;
  const closeLayer = vi.fn(() => { const was = layer; layer = false; return was; });
  const bClose = vi.fn(() => { const was = bOpen; bOpen = false; return was; });
  Object.assign(side, { s: {}, toolbar: { closePopover: closeLayer }, arama: { acik: false }, yonetici: { ikinciyiKapat: bClose }, closeOkuyucu: vi.fn() });
  const e = { key: 'Escape', stopPropagation: vi.fn() };
  side.keydown(e); expect(bClose).not.toHaveBeenCalled(); expect(side.closeOkuyucu).not.toHaveBeenCalled();
  side.keydown(e); expect(bClose).toHaveBeenCalledTimes(1); expect(side.closeOkuyucu).not.toHaveBeenCalled();
  side.keydown(e); expect(side.closeOkuyucu).toHaveBeenCalledTimes(1);
});

it('D1-4: PDF arrows turn the focused reader pages while split, and preserve the original single-reader route', async () => {
  const { code } = await transformWithOxc(reader, 'OkuyucuTaraf.ts');
  const body = code.match(/^\tkeydown = [\s\S]*?^\t\};/m)?.[0]; expect(body).toBeDefined();
  vi.stubGlobal('document', { getElementById: () => null });
  const side = new Function('typing', `return new class { open = true; mode = 'pdf'; ${body} };`)(() => false);
  let split = true;
  Object.assign(side, { s: { yanYana: () => split }, zoom: { zoomed: false }, focusPage: () => 3, goToPage: vi.fn() });
  side.keydown({ key: 'ArrowRight', preventDefault() {} }); expect(side.goToPage).toHaveBeenLastCalledWith(4);
  side.keydown({ key: 'ArrowLeft', preventDefault() {} }); expect(side.goToPage).toHaveBeenLastCalledWith(2);
  split = false; side.keydown({ key: 'ArrowRight' }); expect(side.goToPage).toHaveBeenCalledTimes(2);
});
