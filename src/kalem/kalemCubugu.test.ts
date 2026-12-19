import { afterEach, describe, expect, it, vi } from 'vitest';
import { PenToolbar } from './kalemCubugu';

afterEach(() => vi.unstubAllGlobals());
describe('E-1 toolbar', () => {
  function setup(elModu: boolean | null) {
    const events = new Map<string, (e: unknown) => void>();
    const element = () => ({ innerHTML: '', hidden: false, setAttribute() {}, after() {}, querySelectorAll: () => [],
      addEventListener: (name: string, fn: (e: unknown) => void) => events.set(name, fn) });
    vi.stubGlobal('document', { createElement: element }); vi.stubGlobal('addEventListener', vi.fn());
    const el = element(), act = { close() {}, undo() {}, redo() {}, toolChanged() {}, save() {}, elModu: vi.fn() };
    const bar = new PenToolbar(el as unknown as HTMLElement, act, () => () => {});
    bar.set({ elModu, preparing: false, dirty: false, onDevice: true, canUndo: false, canRedo: false, kayit: { kilit: 'ornek', durum: { tur: 'bos' } } });
    return { el, act, click: () => events.get('click')!({ target: { closest: () => ({ dataset: { elmodu: '' } }) } }) };
  }
  it('hides the button when no Pencil has been seen', () => {
    expect(setup(null).el.innerHTML).not.toContain('data-elmodu');
  });
  it.each([false, true])('shows the pressed state %s and calls the action', on => {
    const s = setup(on);
    expect(s.el.innerHTML).toMatch(new RegExp(`data-elmodu[^>]*aria-pressed="${on}"`));
    expect(s.el.innerHTML).toContain('Parmakla yaz');
    s.click(); expect(s.act.elModu).toHaveBeenCalledTimes(1);
  });
});
import { validateStroke } from './cizgi';
import { B_KEY, B_PEN_COLOR, COLORS, DEFAULT_PREFS, DEFAULT_PREFS_B, HL_OPACITY, SIZES, defaultPrefs, loadPrefs, parsePrefs, saveButton, saveStatus, strokeStyle, type SaveView, type ToolbarState } from './kalemCubugu';

// Task 4.6: the remembered pen choice

describe('parsePrefs', () => {
  it('nothing saved or broken JSON → the default', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{bozuk')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('42')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS);
  });

  it('a saved choice comes back', () => {
    const p = { arac: 'fosforlu', renk: { kalem: '#e02020', fosforlu: '#f59ac0' }, boy: { kalem: 2, fosforlu: 0 } };
    expect(parsePrefs(JSON.stringify(p))).toEqual(p);
  });

  it('unknown colour, size or tool → that field only falls back', () => {
    const p = parsePrefs(JSON.stringify({ arac: 'silgi', renk: { kalem: '#ff0000', fosforlu: '#8fd16a' }, boy: { kalem: 7, fosforlu: 1.5 } }));
    expect(p).toEqual({ arac: 'kalem', renk: { kalem: DEFAULT_PREFS.renk.kalem, fosforlu: '#8fd16a' }, boy: DEFAULT_PREFS.boy });
  });

  it('missing fields → the default for them', () => {
    expect(parsePrefs(JSON.stringify({ arac: 'fosforlu' }))).toEqual({ ...DEFAULT_PREFS, arac: 'fosforlu' });
    expect(parsePrefs(JSON.stringify({ renk: 'mavi', boy: null }))).toEqual(DEFAULT_PREFS);
  });

  it('a pen colour is not taken for the highlighter', () => {
    expect(parsePrefs(JSON.stringify({ renk: { fosforlu: '#222222' } })).renk.fosforlu).toBe(DEFAULT_PREFS.renk.fosforlu);
  });
});

describe('strokeStyle', () => {
  it('every choice makes a stroke validateStroke accepts', () => {
    for (const arac of ['kalem', 'fosforlu'] as const) {
      for (const [renk] of COLORS[arac]) {
        for (let boy = 0; boy < SIZES[arac].length; boy++) {
          const p = { arac, renk: { ...DEFAULT_PREFS.renk, [arac]: renk }, boy: { ...DEFAULT_PREFS.boy, [arac]: boy } };
          const s = strokeStyle(p);
          expect(s).toEqual({ arac, renk, kalinlik: SIZES[arac][boy], opaklik: arac === 'kalem' ? 1 : HL_OPACITY });
          expect(() => validateStroke({ id: 'x', ...s, noktalar: [1, 2] })).not.toThrow();
        }
      }
    }
  });

  it('6 pen colours, 5 highlighter colours, 3 sizes each', () => {
    expect(COLORS.kalem.map(c => c[1])).toEqual(['Siyah', 'Mavi', 'Kırmızı', 'Yeşil', 'Turuncu', 'Mor']);
    expect(COLORS.fosforlu.map(c => c[1])).toEqual(['Sarı', 'Yeşil', 'Pembe', 'Mavi', 'Turuncu']);
    expect(SIZES.kalem).toHaveLength(3);
    expect(SIZES.fosforlu).toHaveLength(3);
  });
});

describe('the eraser (task 4.7)', () => {
  it('is not remembered', () => {
    expect(parsePrefs(JSON.stringify({ arac: 'silgi' })).arac).toBe('kalem');
  });
});

describe('the new palette (task 4.7b)', () => {
  it('the old red saved before becomes the new red; other saved colours stay', () => {
    expect(parsePrefs(JSON.stringify({ renk: { kalem: '#b5523b', fosforlu: '#7cc4f5' } })).renk).toEqual({ kalem: '#e02020', fosforlu: '#7cc4f5' });
    expect(parsePrefs(JSON.stringify({ renk: { kalem: '#7b2fbf' } })).renk.kalem).toBe('#7b2fbf');
    // the old red is not a highlighter colour: there it falls back to the default
    expect(parsePrefs(JSON.stringify({ renk: { fosforlu: '#b5523b' } })).renk.fosforlu).toBe(DEFAULT_PREFS.renk.fosforlu);
  });

  it('the exact colours', () => {
    expect(COLORS.kalem.map(c => c[0])).toEqual(['#222222', '#1d3a8a', '#e02020', '#2f7a46', '#f07a00', '#7b2fbf']);
    expect(COLORS.fosforlu.map(c => c[0])).toEqual(['#f5d33a', '#8fd16a', '#f59ac0', '#7cc4f5', '#ffb347']);
  });
});

// Task 4.8b: saving to Drive in the tool bar
describe('saveStatus / saveButton', () => {
  const st = (over: Partial<ToolbarState> = {}, kayit: Partial<SaveView> = {}): ToolbarState => ({
    elModu: null, preparing: false, dirty: true, onDevice: true, canUndo: true, canRedo: false,
    ...over, kayit: { kilit: 'acik', durum: { tur: 'bos' }, ...kayit }
  });
  const disabled = (html: string) => html.includes(' disabled');

  it('sample library: never saved, Kaydet disabled', () => {
    const s = st({}, { kilit: 'ornek' });
    expect(saveStatus(s)).toContain('Örnek kitaplık');
    expect(saveStatus(s)).toContain('Kaydedilmedi');
    expect(disabled(saveButton(s))).toBe(true);
  });

  it('Drive library: Kaydet only with something to save, not while saving', () => {
    expect(disabled(saveButton(st()))).toBe(false);
    expect(disabled(saveButton(st({ dirty: false })))).toBe(true);
    expect(disabled(saveButton(st({}, { durum: { tur: 'kaydediliyor' } })))).toBe(true);
    expect(saveStatus(st({}, { durum: { tur: 'kaydediliyor' } }))).toContain('Kaydediliyor…');
  });

  it('saved, offline, error', () => {
    expect(saveStatus(st({ dirty: false }, { durum: { tur: 'kaydedildi' } }))).toContain('Kaydedildi');
    expect(saveStatus(st({}, { durum: { tur: 'kaydedildi' } }))).toContain('Kaydedilmedi');   // drawn again since
    expect(saveStatus(st({}, { durum: { tur: 'cevrimdisi' } }))).toContain('Çevrimdışı');
    const err = st({}, { durum: { tur: 'hata', mesaj: 'Bu PDF\'e yazma iznin yok; "x"', tekrar: false } });
    expect(saveStatus(err)).toContain('Kaydedilemedi');
    expect(saveStatus(err)).toContain('&quot;x&quot;');
    expect(saveButton(err)).toContain('Tekrar dene');
    expect(disabled(saveButton(err))).toBe(false);
  });

  // Task 4.9b: on a phone only the short text shows; the full text stays in the title
  it('every status has a title and a short text (≤ 13 characters)', () => {
    const states = [
      st({ preparing: true }), st({}, { kilit: 'ornek' }), st({ onDevice: false }),
      st({}, { durum: { tur: 'kaydediliyor' } }), st({ dirty: false }, { durum: { tur: 'kaydedildi' } }),
      st({}, { durum: { tur: 'cevrimdisi' } }), st({}, { durum: { tur: 'hata', mesaj: 'x', tekrar: true } })
    ];
    for (const s of states) {
      const html = saveStatus(s);
      const pills = [...html.matchAll(/<span class="(o-tdurum|o-tipucu)[^"]*" title="([^"]+)"><span class="o-uzun">(.+?)<\/span><span class="o-kisa">([^<]+)<\/span><\/span>/g)];
      expect(pills.length).toBeGreaterThan(0);
      expect(html.replace(/<span class="(o-tdurum|o-tipucu)[^"]*" title="[^"]+"><span class="o-uzun">.+?<\/span><span class="o-kisa">[^<]+<\/span><\/span>/g, '')).toBe('');
      for (const p of pills) expect(p[4].length).toBeLessThanOrEqual(13);
    }
  });
});

// Two books, D2-2 P5 (KARAR 1): each side its own pen; B starts blue
describe('the pen per side: A defter.kalem, B defter.kalem.b (blue by default)', () => {
  const depo = (kayitli: Record<string, string>) => {
    const getItem = vi.fn((k: string) => kayitli[k] ?? null);
    vi.stubGlobal('localStorage', { getItem, setItem: vi.fn() });
    return getItem;
  };

  it("B's default pen is the palette's blue; A's stays black; everything else is the same", () => {
    expect(B_KEY).toBe('defter.kalem.b');
    expect(B_PEN_COLOR).toBe('#1d3a8a');
    expect(COLORS.kalem.some(([c]) => c === B_PEN_COLOR)).toBe(true);   // a colour of the bar (a dot is on)
    expect(DEFAULT_PREFS_B).toEqual({ ...DEFAULT_PREFS, renk: { kalem: '#1d3a8a', fosforlu: DEFAULT_PREFS.renk.fosforlu } });
    expect(defaultPrefs()).toBe(DEFAULT_PREFS);
    expect(defaultPrefs('defter.kalem')).toBe(DEFAULT_PREFS);
    expect(defaultPrefs('defter.kalem.b')).toBe(DEFAULT_PREFS_B);
    expect(DEFAULT_PREFS.renk.kalem).toBe('#222222');   // A unchanged
  });

  it('nothing saved: A draws black, B blue (strokeStyle)', () => {
    const getItem = depo({});
    expect(strokeStyle(loadPrefs()).renk).toBe('#222222');
    expect(strokeStyle(loadPrefs('defter.kalem.b')).renk).toBe('#1d3a8a');
    expect(getItem.mock.calls.map(c => c[0])).toEqual(['defter.kalem', 'defter.kalem.b']);
  });

  it("each side keeps its own choice; a choice in one never changes the other's", () => {
    depo({ 'defter.kalem': JSON.stringify({ arac: 'kalem', renk: { kalem: '#e02020' } }), 'defter.kalem.b': JSON.stringify({ arac: 'fosforlu', renk: { kalem: '#2f7a46', fosforlu: '#7cc4f5' } }) });
    expect(loadPrefs().renk.kalem).toBe('#e02020');
    expect(loadPrefs(B_KEY)).toMatchObject({ arac: 'fosforlu', renk: { kalem: '#2f7a46', fosforlu: '#7cc4f5' } });
    depo({ 'defter.kalem': JSON.stringify({ renk: { kalem: '#7b2fbf' } }) });
    expect(loadPrefs(B_KEY).renk.kalem).toBe('#1d3a8a');   // only A chose: B still blue
  });

  it("a broken or unknown B value falls back to B's default (field by field), A's to A's", () => {
    expect(parsePrefs('{bozuk', DEFAULT_PREFS_B)).toEqual(DEFAULT_PREFS_B);
    expect(parsePrefs(JSON.stringify({ renk: { kalem: '#ff0000' }, boy: { kalem: 2 } }), DEFAULT_PREFS_B)).toEqual({ ...DEFAULT_PREFS_B, boy: { ...DEFAULT_PREFS_B.boy, kalem: 2 } });
    expect(parsePrefs(JSON.stringify({ renk: { kalem: '#ff0000' } }))).toEqual(DEFAULT_PREFS);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('gizli pencere'); } });
    expect(loadPrefs(B_KEY)).toEqual(DEFAULT_PREFS_B);
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });
});
