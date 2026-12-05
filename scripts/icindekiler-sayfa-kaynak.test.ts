import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf-8');
// A3: the desk book body moved from reader.ts (now a thin facade) into IcindekilerKitabi.ts.
const reader = read('../src/ui/reader.ts') + '\n' + read('../src/ui/IcindekilerKitabi.ts');
const measure = read('../src/ui/icindekilerOlcum.ts');
const css = read('../src/styles.css');

describe('desk contents measurement wiring', () => {
  it('waits for fonts and schedules layout again for font, size and orientation changes', () => {
    expect(reader).toContain('document.fonts.ready.then');
    expect(reader).toContain("this.listen(document.fonts, 'loadingdone', this.requestLayout)");
    expect(reader).toContain("this.listen(window, 'orientationchange', this.requestLayout)");
    expect(reader).toContain('new ResizeObserver');
    expect(reader).toContain('ticket !== this.layoutTicket');
  });
  it('measures real row boxes and reserves the footer and folio', () => {
    expect(measure).toContain('getBoundingClientRect()');
    expect(measure).toContain('[...list.children].map(height)');
    expect(measure).toContain("page.querySelector('.folio')");
    expect(measure).toContain("page.querySelector('.legend')");
    expect(css).toMatch(/\.toc-measure \{[^}]*visibility: hidden/);
    expect(reader).toContain('probe.remove()');
  });
  it('counts only desk pages and moves wide-screen controls by one spread', () => {
    expect(reader).toContain('private pageCount = () => 1 + this.contents.length');
    expect(reader).toContain('private pageStep = () => this.single ? 1 : 2');
    expect(reader).toContain("classList.toggle('no-turn', !this.single && n <= 2)");
    expect(reader).not.toContain('buildTopicPages');
    expect(reader).not.toContain('buildBookPages');
  });
});
