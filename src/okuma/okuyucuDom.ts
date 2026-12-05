// Two books side by side, step A1: every reader element is found from a root + an id suffix.
// okuyucuDom(document, '') gives exactly today's elements of reader A (index.html #okuyucu, ids unchanged);
// reader B will use the same markup with 'B' added to every id (#oScrollB, aria-controls included).
// Each field is a getter: the element is looked up when it is read, like the earlier $('#…') calls, so the
// timing and a missing element (null) stay as they were. A caller that kept an element keeps it.

// field → id in index.html (reader A, suffix '')
export const OKUYUCU_IDLERI = {
  okuyucu: 'okuyucu',
  tocBtn: 'oTocBtn',
  araBtn: 'oAraBtn',
  book: 'oBook',
  chap: 'oChap',
  ara: 'oAra',
  araKutu: 'oAraKutu',
  araSayac: 'oAraSayac',
  araNot: 'oAraNot',
  araOnceki: 'oAraOnceki',
  araSonraki: 'oAraSonraki',
  araKapat: 'oAraKapat',
  penBtn: 'oPenBtn',
  mode: 'oMode',
  pno: 'oPno',
  close: 'oClose',
  bar: 'oBar',
  tabs: 'oTabs',
  files: 'oFiles',
  file: 'oFile',
  sol: 'oSol',
  cop: 'oCop',
  sayfaEkle: 'oSayfaEkle',
  foto: 'oFoto',
  fotoInput: 'oFotoInput',
  dosya: 'oDosya',
  dosyaInput: 'oDosyaInput',
  oku: 'oOku',
  temizGrup: 'oTemizGrup',
  temiz: 'oTemiz',
  temizStil: 'oTemizStil',
  tools: 'oTools',
  msg: 'oMsg',
  scroll: 'oScroll',
  pages: 'oPages',
  kitap: 'oKitap',
  zoom: 'oZoom',
  spread: 'oSpread',
  foot: 'oFoot',
  slider: 'oSlider',
  bubble: 'oBubble',
  scrim: 'oScrim',
  toc: 'oToc',
  tocEdit: 'oTocEdit',
  tocClose: 'oTocClose',
  tocDurum: 'oTocDurum',
  tocList: 'oTocList',
} as const;

// Popovers created at run time (sayfaEkleBalon.ts, temizDugme.ts); the markup points at them with aria-controls.
export const OKUYUCU_BALON_IDLERI = { sayfaEkle: 'oSayfaEkleBalon', temiz: 'oTemizBalon' } as const;

export type OkuyucuSonek = '' | 'B';
type Alan = keyof typeof OKUYUCU_IDLERI;

// The element types the callers used ($<HTMLInputElement>('#oSlider') …); everything else is HTMLElement.
interface OzelTurler {
  araBtn: HTMLButtonElement;
  araKutu: HTMLInputElement;
  araOnceki: HTMLButtonElement;
  araSonraki: HTMLButtonElement;
  penBtn: HTMLButtonElement;
  file: HTMLSelectElement;
  sayfaEkle: HTMLButtonElement;
  foto: HTMLButtonElement;
  fotoInput: HTMLInputElement;
  dosya: HTMLButtonElement;
  dosyaInput: HTMLInputElement;
  temiz: HTMLButtonElement;
  temizStil: HTMLButtonElement;
  slider: HTMLInputElement;
  tocEdit: HTMLButtonElement;
}

export type OkuyucuDom = {
  readonly [K in Alan]: K extends keyof OzelTurler ? OzelTurler[K] : HTMLElement;
} & {
  readonly sonek: OkuyucuSonek;
  readonly balonIdleri: { readonly [K in keyof typeof OKUYUCU_BALON_IDLERI]: string };
  id(alan: Alan): string;   // the full id ("oScroll" / "oScrollB")
};

// kok: document for reader A (document.querySelector, as before); an element for a reader of its own.
// Like the earlier $('#…') the result is typed non-null; at run time it is null when the element is missing.
export function okuyucuDom(kok: Document | HTMLElement, sonek: OkuyucuSonek): OkuyucuDom {
  const id = (alan: Alan) => OKUYUCU_IDLERI[alan] + sonek;
  const bul = (tam: string): HTMLElement | null => {
    if (kok.nodeType !== 9 && (kok as HTMLElement).id === tam) return kok as HTMLElement;   // the root itself
    return kok.querySelector<HTMLElement>('#' + tam);
  };
  const balonIdleri = Object.fromEntries(Object.entries(OKUYUCU_BALON_IDLERI).map(([k, v]) => [k, v + sonek])) as OkuyucuDom['balonIdleri'];
  const dom = { sonek, balonIdleri, id };
  for (const alan of Object.keys(OKUYUCU_IDLERI) as Alan[]) {
    const tam = id(alan);
    Object.defineProperty(dom, alan, { get: () => bul(tam), enumerable: true });
  }
  return dom as unknown as OkuyucuDom;
}
