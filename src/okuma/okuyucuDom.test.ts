import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import okuyucuCephe from './Okuyucu.ts?raw';
import okuyucuTaraf from './OkuyucuTaraf.ts?raw';
const okuyucuKaynak = okuyucuCephe + okuyucuTaraf;
import { OKUYUCU_BALON_IDLERI, OKUYUCU_IDLERI, okuyucuDom } from './okuyucuDom';

// Two books, step A1 (node, no DOM): the reader markup in index.html and okuyucuDom's fields match.

// The <div id="okuyucu"> element with everything inside it (div depth counted)
function okuyucuIsaretlemesi(): string {
  const bas = html.indexOf('<div id="okuyucu"');
  expect(bas).toBeGreaterThan(0);
  const re = /<div\b|<\/div>/g;
  re.lastIndex = bas;
  let derinlik = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    derinlik += m[0] === '</div>' ? -1 : 1;
    if (derinlik === 0) return html.slice(bas, m.index + m[0].length);
  }
  throw new Error('#okuyucu kapanmadı');
}
const blok = okuyucuIsaretlemesi();
const isaretIdleri = [...blok.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const kontrolIdleri = [...blok.matchAll(/\saria-controls="([^"]+)"/g)].map(m => m[1]);

// A stand-in root: records the selectors asked for; knows only the given ids
function sahteKok(bilinen: string[], belge = true) {
  const sorgular: string[] = [];
  const kok = {
    nodeType: belge ? 9 : 1,
    id: belge ? undefined : 'okuyucuB',
    querySelector(s: string) { sorgular.push(s); return bilinen.includes(s.slice(1)) ? { secici: s } : null; },
  };
  return { kok: kok as unknown as Document, sorgular };
}

describe('okuyucuDom (A1)', () => {
  it('every id in the #okuyucu markup has a field, and every field is in the markup', () => {
    expect(isaretIdleri.length).toBe(new Set(isaretIdleri).size);
    expect([...isaretIdleri].sort()).toEqual(Object.values(OKUYUCU_IDLERI).sort());
  });

  it("aria-controls point at a reader id or a popover okuyucuDom names; every popover is pointed at", () => {
    expect(kontrolIdleri.length).toBeGreaterThan(0);
    const balonlar: string[] = Object.values(OKUYUCU_BALON_IDLERI);
    for (const k of kontrolIdleri) expect(isaretIdleri.includes(k) || balonlar.includes(k)).toBe(true);
    for (const b of balonlar) expect(kontrolIdleri).toContain(b);
  });

  it("suffix '' asks the document for today's selectors, one look-up per read", () => {
    const { kok, sorgular } = sahteKok(isaretIdleri);
    const dom = okuyucuDom(kok, '');
    expect(sorgular).toEqual([]);   // nothing is looked up while building
    for (const [alan, id] of Object.entries(OKUYUCU_IDLERI)) {
      const once = sorgular.length;
      expect(dom[alan as keyof typeof OKUYUCU_IDLERI]).toEqual({ secici: '#' + id });
      expect(sorgular.slice(once)).toEqual(['#' + id]);
      expect(dom.id(alan as keyof typeof OKUYUCU_IDLERI)).toBe(id);
    }
    void dom.scroll; void dom.scroll;
    expect(sorgular.filter(s => s === '#oScroll')).toHaveLength(3);   // not kept: read again each time
    expect(dom.balonIdleri).toEqual({ sayfaEkle: 'oSayfaEkleBalon', temiz: 'oTemizBalon' });
  });

  it('a missing element stays null, as with the earlier $(…)', () => {
    const { kok } = sahteKok([]);
    const dom = okuyucuDom(kok, '');
    expect(dom.scroll).toBeNull();
    expect(dom.penBtn).toBeNull();
  });

  it("suffix 'B' adds B to every id, aria-controls targets included", () => {
    const b = isaretIdleri.map(i => i + 'B');
    const { kok, sorgular } = sahteKok(b);
    const dom = okuyucuDom(kok, 'B');
    for (const [alan, id] of Object.entries(OKUYUCU_IDLERI)) {
      expect(dom[alan as keyof typeof OKUYUCU_IDLERI]).toEqual({ secici: '#' + id + 'B' });
      expect(dom.id(alan as keyof typeof OKUYUCU_IDLERI)).toBe(id + 'B');
    }
    expect(sorgular.every(s => s.endsWith('B'))).toBe(true);
    expect(dom.sonek).toBe('B');
    expect(dom.balonIdleri).toEqual({ sayfaEkle: 'oSayfaEkleBalon' + 'B', temiz: 'oTemizBalon' + 'B' });
    const adlar = new Set([...Object.values(OKUYUCU_IDLERI).map(i => i + 'B'), ...Object.values(dom.balonIdleri)]);
    for (const k of kontrolIdleri) expect(adlar.has(k + 'B')).toBe(true);
  });

  it('an element root is itself the reader (#okuyucuB) and is not searched for', () => {
    const { kok, sorgular } = sahteKok([], false);
    const dom = okuyucuDom(kok as unknown as HTMLElement, 'B');
    expect(dom.okuyucu).toBe(kok);
    expect(sorgular).toEqual([]);
  });

  it("Okuyucu.ts no longer looks elements up with $('#…')", () => {
    expect(okuyucuKaynak).not.toMatch(/\$(<[^>]*>)?\('#/);
  });
});
