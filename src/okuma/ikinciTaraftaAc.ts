import type { Book } from '../model/types';
import type { IcindekilerKitabi, ReaderContext } from '../ui/IcindekilerKitabi';
import type { IkiKitapKabugu } from './ikiKitap';
import type { Resume } from './okumaDurumu';
import type { OkuyucuTaraf } from './OkuyucuTaraf';
import type { OkuyucuYonetici } from './okuyucuYonetici';

// Two books, slice 2: a library-search result opened beside the open book (KARAR 10; D2-0 binding point (b),
// body: D2-1 P3). Okuyucu.ts exports `ikinciTaraftaAc(hedef)`; it hands over to the function below with its own
// objects (the context). Without ?ikiKitap=1 Okuyucu.ts answers false itself and never comes here.
// The search panel's row (P3, main.ts / ui/aramaPaneli.ts): two buttons `.ap-yan` (styles.css, D2-0), texts
// iki.ara.sagdaAc / soldaAc (top / bottom layout: alttaAc / ustteAc) and their *Ipucu titles.
// D2-0: an empty body: nothing opens, the answer is false.

// 'sag': B, the second book (right; bottom when top / bottom). 'sol': A, the open book is replaced (left; top).
// By role, not by the screen: after ⇄ (ik-takas) 'sag' is still B.
export type IkinciTaraf = 'sag' | 'sol';

export interface IkinciTarafHedefi {
  taraf: IkinciTaraf;
  kitap: Book;
  klasor: string | null;                     // the book's Drive folder (main.ts bookFolder); null: a sample book without files
  baglam?: ReaderContext;                     // a book result: the contents book's line (shelf, days since opened, owner)
  konu?: { unit: number; topic: number; resume?: Resume };   // a topic / file result (resume: materyal + dosya); absent: the book's contents
  metin?: string;                             // a text result: the side's reader searches it and goes to the first match
  uyari?: string;                             // the plan's warning (gidisPlani.uyari), shown once the side is open
  kapandi?: () => void;                       // 'sol': the onClosed of A's reader (main.ts okuyucuClosed)
}

// The objects of Okuyucu.ts's ikiKitapKur (made once, locked address only).
export interface IkinciTarafBaglami {
  kabuk: IkiKitapKabugu<OkuyucuTaraf>;        // B's shell: goster / gizle / acik / gecis / duzen / b
  a: OkuyucuTaraf;                            // reader A ('sol' changes its book)
  yonetici: OkuyucuYonetici;                  // odakla, yerlesimDegisti
  icindekiler(): IcindekilerKitabi | undefined;   // B's contents book (made with B: undefined before the first goster)
  secildi(s: { book: Book; folder: string; context?: ReaderContext }): void;   // the book B's contents opens its reader with
  paneliKapat(): void;                        // the mini library panel (D1-3)
}

// true: the result is open on the asked side.
export async function ikinciTaraftaAc(_baglam: IkinciTarafBaglami, _hedef: IkinciTarafHedefi): Promise<boolean> {
  return false;
}
