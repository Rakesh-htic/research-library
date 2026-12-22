// Colours: palette index or #hex; note syntax {#rrggbb|…}. SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { chipStyle, dotColor, isHex, pdfHighlight, softFill } from '../../src/ui/colors';
import { applyOwnColours, mdToHtml } from '../../src/rich/markdown';
import { TagDefDoc, StickyDoc } from '../../src/core/schemas';
import { tagDefs } from '../../src/core/model';

describe('colours', () => {
  it('palette index or hex', () => {
    expect(isHex('#a1B2c3')).toBe(true);
    expect(isHex('red')).toBe(false);
    expect(chipStyle(2)).toEqual({ background: 'var(--tag-2-bg)', color: 'var(--tag-2-fg)' });
    expect(chipStyle('#ff8800').background).toContain('color-mix(in srgb, #ff8800');
    expect(dotColor('#ff8800')).toBe('#ff8800');
    expect(dotColor(9)).toBe('var(--tag-0-fg)');
    expect(softFill(3)).toBe('var(--tag-3-bg)');
    expect(pdfHighlight('yellow')).toBe('var(--pdf-h-yellow)');
    expect(pdfHighlight('#123456')).toBe('#123456');
  });
  it('stored docs accept both; tag list keeps a hex colour', () => {
    expect(TagDefDoc.safeParse({ name: 'x', color: '#ff8800' }).success).toBe(true);
    expect(TagDefDoc.safeParse({ name: 'x', color: 3 }).success).toBe(true);
    expect(TagDefDoc.safeParse({ name: 'x', color: 'javascript:1' }).success).toBe(false);
    expect(StickyDoc.safeParse({ text: '', color: '#00aa00' }).success).toBe(true);
    expect(tagDefs({ tagdefs: { t: { name: 'a', color: '#00aa00' } } })[0]!.color).toBe('#00aa00');
  });
  it('note syntax {#rrggbb|…}: no inline style in the HTML; painted after sanitising', () => {
    const html = mdToHtml('a {#ff8800|warm} and {hl-#00ff00|lit} {#zz|no}');
    expect(html).toContain('data-c="#ff8800"');
    expect(html).toContain('data-h="#00ff00"');
    expect(html).not.toContain('style=');
    expect(html).toContain('{#zz|no}');
    const el = document.createElement('div');
    el.innerHTML = html;
    applyOwnColours(el);
    expect(el.querySelector<HTMLElement>('[data-c]')!.style.color).toContain('ff8800');
  });
});
