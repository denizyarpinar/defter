import { IcindekilerKitabi, type ReaderContext } from './IcindekilerKitabi';
import type { Book } from '../model/types';
import type { Resume } from '../okuma/okumaDurumu';
import { viewSize } from './ekran';
import { aBoyutu, ikiKitapKilidi } from '../okuma/ikiKitap';

export { ST } from './IcindekilerKitabi';
export type { ReaderContext } from './IcindekilerKitabi';

// A is created during module evaluation, like the previous module-level state.
// Listeners bind at the original initReader call in main.ts. A is never disposed.
// D1-1: with ?ikiKitap=0 viewSize as before; otherwise (the default) #reader's own box while B is open (ikiKitap.ts).
const reader = new IcindekilerKitabi(document, { sonek: '', boyut: ikiKitapKilidi() ? aBoyutu : viewSize });

export function initReader(close: () => void, chapter: (unit: number, topic: number, resume?: Resume) => void, edit: () => void): void {
  reader.initReader(close, chapter, edit);
}

export const isReaderOpen = () => reader.isReaderOpen();

export function refreshReader(): void { reader.refreshReader(); }

export function openReader(b: Book, c: ReaderContext): void { reader.openReader(b, c); }

export function readerShell(on: boolean): void { reader.readerShell(on); }

export function closeReader(): void { reader.closeReader(); }

export function readerYolTasi(kitapId: string, eski: string, yeni: string): void {
  reader.readerYolTasi(kitapId, eski, yeni);
}
