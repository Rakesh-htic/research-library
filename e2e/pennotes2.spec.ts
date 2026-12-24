import { expect, test, type Locator, type Page } from '@playwright/test';

// 2.13 pen notes: shapes, lasso (move, resize, recolour, duplicate, copy / paste, delete), text, images.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'); // 1×1

async function openNotebook(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Pen2');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await page.getByTestId('details').getByRole('button', { name: '+ Pen notes' }).click();
  const nb = page.getByTestId('notebook');
  await expect(nb.locator('[data-nb-page="1"]')).toBeVisible();
  return nb;
}
const ink = (nb: Locator, n = 1) => nb.locator(`[data-nb-page="${n}"]`).getByTestId('ink');
const strokes = (nb: Locator, n = 1) => ink(nb, n).locator('path[data-stroke]');
/** mouse path through page fractions [[fx, fy], …]; hold = ms still at the end */
async function path(page: Page, el: Locator, pts: [number, number][], hold = 0) {
  const b = (await el.boundingBox())!;
  const P = ([fx, fy]: [number, number]) => [b.x + b.width * fx, b.y + b.height * fy] as const;
  await page.mouse.move(...P(pts[0]!));
  await page.mouse.down();
  for (let i = 1; i < pts.length; i++) await page.mouse.move(...P(pts[i]!), { steps: 8 });
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}
const bbox = (l: Locator) => l.evaluate(p => {
  const r = (p as SVGGraphicsElement).getBBox();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
const fill = (l: Locator) => l.getAttribute('fill');

test('hold at the end: a rough box becomes a rectangle, a rough ring a circle; handwriting stays', async ({ page }) => {
  const nb = await openNotebook(page);
  await path(page, ink(nb), [[0.2, 0.1], [0.5, 0.11], [0.49, 0.25], [0.21, 0.24], [0.2, 0.105]], 700);
  const ring: [number, number][] = Array.from({ length: 25 }, (_, i) => [0.7 + 0.1 * Math.cos((i / 24) * 2 * Math.PI), 0.18 + 0.07 * Math.sin((i / 24) * 2 * Math.PI)]);
  await path(page, ink(nb), ring, 700);
  await path(page, ink(nb), [[0.2, 0.4], [0.22, 0.37], [0.24, 0.41], [0.26, 0.37], [0.28, 0.41], [0.3, 0.37]], 700);
  await expect(strokes(nb)).toHaveCount(3);
  const pts = await page.evaluate(async () => {
    const api = (window as unknown as { RLAPI: { library: { open(id: string): Promise<{ engine: { collections: { inks: Record<string, { pts: number[] }> } } }> } } }).RLAPI;
    const s = await api.library.open(location.hash.split('/')[2]!);
    return Object.values(s.engine.collections.inks).map(k => k.pts);
  });
  const onEdge = (p: number[]) => {
    const xs = p.filter((_, i) => i % 3 === 0);
    const ys = p.filter((_, i) => i % 3 === 1);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return xs.every((x, i) => Math.abs(x - x0) < 1e-3 || Math.abs(x - x1) < 1e-3 || Math.abs(ys[i]! - y0) < 1e-3 || Math.abs(ys[i]! - y1) < 1e-3);
  };
  const box = pts.find(p => p[0]! < 0.3 && p[1]! < 0.2)!;
  expect(onEdge(box)).toBe(true); // every point on the rectangle's edges
  const circle = pts.find(p => p[0]! > 0.5)!;
  expect(circle.length / 3).toBeGreaterThan(40); // traced around
  const scribble = pts.find(p => p[1]! > 0.3)!;
  expect(onEdge(scribble)).toBe(false); // left as written
});

test('lasso: move, resize, recolour, duplicate, copy to another page, delete (undo)', async ({ page }) => {
  const nb = await openNotebook(page);
  await path(page, ink(nb), [[0.2, 0.1], [0.35, 0.12]]);
  await path(page, ink(nb), [[0.2, 0.4], [0.35, 0.42]]);
  await nb.getByRole('button', { name: 'Lasso' }).click();
  await path(page, ink(nb), [[0.15, 0.05], [0.45, 0.05], [0.45, 0.17], [0.15, 0.17], [0.15, 0.06]]);
  await expect(nb.getByTestId('ink-selection')).toBeVisible();
  await expect(ink(nb).locator('path[data-selected]')).toHaveCount(1);
  const first = ink(nb).locator('path[data-selected]');
  const b0 = await bbox(first);
  // move right by dragging inside the box
  const pb = (await ink(nb).boundingBox())!;
  await page.mouse.move(pb.x + b0.x + b0.w / 2, pb.y + b0.y + b0.h / 2);
  await page.mouse.down();
  await page.mouse.move(pb.x + b0.x + b0.w / 2 + 150, pb.y + b0.y + b0.h / 2, { steps: 6 });
  await page.mouse.up();
  const b1 = await bbox(first);
  expect(b1.x - b0.x).toBeGreaterThan(130);
  // resize by the corner handle
  const hd = (await nb.getByTestId('ink-resize').boundingBox())!;
  await page.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2);
  await page.mouse.down();
  await page.mouse.move(hd.x + 150, hd.y + 60, { steps: 6 });
  await page.mouse.up();
  expect((await bbox(first)).w).toBeGreaterThan(b1.w * 1.4);
  // recolour, duplicate
  const menu = nb.getByRole('toolbar', { name: 'Selection' });
  await menu.getByRole('button', { name: 'Colour #b4232f' }).click();
  await expect.poll(() => fill(first)).toBe('#b4232f');
  await menu.getByRole('button', { name: 'Duplicate' }).click();
  await expect(strokes(nb)).toHaveCount(3);
  // copy → paste on page 2
  await menu.getByRole('button', { name: 'Copy' }).click();
  await nb.getByRole('button', { name: '+ Page' }).click();
  await page.getByRole('button', { name: 'Page 2 options' }).click();
  await page.getByRole('menuitem', { name: 'Paste here' }).click();
  await expect(strokes(nb, 2)).toHaveCount(1);
  // delete with the key, undo brings it back
  await nb.locator('[data-nb-page="1"]').scrollIntoViewIfNeeded();
  await expect(nb.getByTestId('ink-selection')).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(strokes(nb)).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(strokes(nb)).toHaveCount(3);
});

test('text boxes: type, kept after reload, edit, empty removes; lasso moves them', async ({ page }) => {
  const nb = await openNotebook(page);
  await nb.getByRole('button', { name: 'Text', exact: true }).click();
  const b = (await ink(nb).boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.1, b.y + b.height * 0.1);
  const ta = nb.getByRole('textbox', { name: 'Text on the page' });
  await expect(ta).toBeFocused();
  await page.keyboard.type('Gains tuned at 2 Hz');
  await page.keyboard.press('Escape');
  await expect(ink(nb).locator('.ink-tx')).toHaveText('Gains tuned at 2 Hz');
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  const nb2 = page.getByTestId('notebook');
  await expect(ink(nb2).locator('.ink-tx')).toHaveText('Gains tuned at 2 Hz');
  // lasso around it moves it
  await nb2.getByRole('button', { name: 'Lasso' }).click();
  await path(page, ink(nb2), [[0.05, 0.05], [0.6, 0.05], [0.6, 0.2], [0.05, 0.2], [0.05, 0.06]]);
  await expect(nb2.getByTestId('ink-selection')).toBeVisible();
  const before = (await ink(nb2).locator('.ink-tx').boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 8);
  await page.mouse.down();
  await page.mouse.move(before.x + 20, before.y + 208, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await ink(nb2).locator('.ink-tx').boundingBox())!.y).toBeGreaterThan(before.y + 150);
  // edit: tap it with the text tool, clear it → removed
  await nb2.getByRole('button', { name: 'Text', exact: true }).click();
  const t = (await ink(nb2).locator('.ink-tx').boundingBox())!;
  await page.mouse.click(t.x + 10, t.y + 6);
  await expect(nb2.getByRole('textbox', { name: 'Text on the page' })).toHaveValue('Gains tuned at 2 Hz');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(ink(nb2).locator('.ink-tx')).toHaveCount(0);
});

test('images: add to the page (not to the paper media), lasso deletes, undo restores', async ({ page }) => {
  const nb = await openNotebook(page);
  const chooser = page.waitForEvent('filechooser');
  await nb.getByRole('button', { name: 'Add image' }).click();
  await (await chooser).setFiles([{ name: 'rig photo.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(ink(nb).locator('image')).toHaveCount(1);
  await nb.getByRole('button', { name: 'Lasso' }).click();
  await path(page, ink(nb), [[0.2, 0.05], [0.8, 0.05], [0.8, 0.5], [0.2, 0.5], [0.2, 0.06]]);
  await nb.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Delete selection' }).click();
  await expect(ink(nb).locator('image')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(ink(nb).locator('image')).toHaveCount(1);
  // the paper's Media list doesn't show page images
  await page.getByRole('button', { name: 'Back (Esc)' }).click();
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('details').locator('.mx-thumb')).toHaveCount(0);
});

test('2.13.1: fine pen by default, width presets, shape snapping can be turned off', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rl-ink', JSON.stringify({ sizes: { fountain: 4, ball: 3, pencil: 3, hl: 4 }, size: 4 }))); // saved by 2.13.0
  const nb = await openNotebook(page);
  // old saved sizes are replaced by the finer pens
  await expect(nb.getByRole('radio', { name: 'Medium' })).toHaveAttribute('aria-checked', 'true');
  await nb.getByRole('radio', { name: 'Bold' }).click();
  await expect(nb.getByRole('radio', { name: 'Bold' })).toHaveAttribute('aria-checked', 'true');
  await nb.getByRole('radio', { name: 'Fine' }).click();
  await path(page, ink(nb), [[0.2, 0.1], [0.5, 0.1]]);
  const fine = await bbox(strokes(nb).first());
  expect(fine.h).toBeLessThan(6); // a fine line, not a marker
  // shapes off: a held box stays as drawn
  await nb.getByRole('button', { name: 'Snap shapes' }).click();
  await expect(nb.getByRole('button', { name: 'Snap shapes' })).toHaveAttribute('aria-pressed', 'false');
  await path(page, ink(nb), [[0.2, 0.3], [0.5, 0.31], [0.49, 0.45], [0.21, 0.44], [0.2, 0.305]], 800);
  const pts = await page.evaluate(async () => {
    const api = (window as unknown as { RLAPI: { library: { open(id: string): Promise<{ engine: { collections: { inks: Record<string, { pts: number[] }> } } }> } } }).RLAPI;
    const s = await api.library.open(location.hash.split('/')[2]!);
    return Object.values(s.engine.collections.inks).map(k => k.pts.length / 3);
  });
  expect(Math.max(...pts)).toBeLessThan(60); // as drawn (a snapped box is traced with hundreds of points)
  // the live stroke path is there, empty when not writing
  await expect(ink(nb).getByTestId('ink-live')).toHaveAttribute('d', '');
});
