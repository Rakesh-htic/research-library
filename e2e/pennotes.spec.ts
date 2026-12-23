import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';

// 2.12 pen notes: notebook page, pens, paper, pages, partial eraser, straight lines, zoom,
// Pencil only (simulated Apple Pencil = pointerType "pen"), two-finger tap undo, pinch zoom.
test.use({ hasTouch: true });

async function openNotebook(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  await page.getByRole('button', { name: /Sign in with Google/ }).click();
  await page.getByRole('button', { name: '+ New database' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Pen');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
  await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await page.getByTestId('details').getByRole('button', { name: '+ Pen notes' }).click();
  const nb = page.getByTestId('notebook');
  await expect(nb.locator('[data-nb-page="1"]')).toBeVisible();
  return nb;
}
const ink1 = (nb: Locator) => nb.locator('[data-nb-page="1"]').getByTestId('ink');
const strokes = (nb: Locator) => ink1(nb).locator('path[data-stroke]');
/** a mouse stroke across the page at height fy; amp = wobble in px */
async function draw(page: Page, el: Locator, fy: number, amp = 6, holdMs = 0) {
  const b = (await el.boundingBox())!;
  const y = b.y + b.height * fy;
  await page.mouse.move(b.x + b.width * 0.2, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(b.x + b.width * (0.2 + i * 0.04), y + (i % 2 ? amp : -amp));
  await page.mouse.move(b.x + b.width * 0.64, y);
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}
async function pen(cdp: CDPSession, x: number, y: number, x2: number) {
  const ev = (type: string, px: number) => cdp.send('Input.dispatchMouseEvent', { type, x: px, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force: 0.6 } as never);
  await ev('mousePressed', x);
  for (let i = 1; i <= 8; i++) await ev('mouseMoved', x + ((x2 - x) * i) / 8);
  await ev('mouseReleased', x2);
}
async function finger(cdp: CDPSession, x: number, y: number, x2: number) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + ((x2 - x) * i) / 8, y, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('notebook: pens, paper per page, pages, back', async ({ page }) => {
  const nb = await openNotebook(page);
  await expect(page.locator('.appbar')).toContainText('Pen notes');
  await expect(nb.getByRole('button', { name: 'Pen', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await draw(page, ink1(nb), 0.1);
  await nb.getByRole('radio', { name: 'Pencil' }).click();
  await draw(page, ink1(nb), 0.2);
  await nb.getByRole('radio', { name: 'Ballpoint' }).click();
  await draw(page, ink1(nb), 0.3);
  await expect(strokes(nb)).toHaveCount(3);
  await expect(ink1(nb).locator('path.ink-pencil')).toHaveCount(1);
  // paper and pages
  await page.getByRole('button', { name: 'Page 1 options' }).click();
  await page.getByRole('menuitem', { name: /Grid paper/ }).click();
  await expect(nb.locator('[data-nb-page="1"] .sk-page')).toHaveClass(/paper-grid/);
  await nb.getByRole('button', { name: '+ Page' }).click();
  await expect(nb.locator('[data-nb-page="2"] .sk-page')).toHaveClass(/paper-grid/); // takes the last paper
  await page.getByRole('button', { name: 'Page 2 options' }).click();
  await page.getByRole('menuitem', { name: 'Move page up' }).click();
  await expect(nb.locator('[data-nb-page="2"]').getByTestId('ink').locator('path[data-stroke]')).toHaveCount(3);
  await expect(strokes(nb)).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(strokes(nb)).toHaveCount(3);
  await expect(nb.getByRole('navigation', { name: 'Pages' }).getByRole('button')).toHaveCount(2);
  // kept after reload
  await expect(page.getByTestId('sync')).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
  await page.reload();
  await expect(strokes(page.getByTestId('notebook'))).toHaveCount(3);
  await expect(page.locator('[data-nb-page="1"] .sk-page')).toHaveClass(/paper-grid/);
  // zoom
  const w0 = (await page.locator('[data-nb-page="1"] .sk-page').boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await page.locator('[data-nb-page="1"] .sk-page').boundingBox())!.width).toBeGreaterThan(w0 * 1.2);
  await page.getByRole('button', { name: 'Fit width' }).click();
  // back to the list
  await page.getByRole('button', { name: 'Back (Esc)' }).click();
  await expect(page.getByTestId('shown-count')).toBeVisible();
  await page.locator('tbody tr').first().locator('.c-title a.ptitle').click();
  await expect(page.getByTestId('details').getByRole('button', { name: 'Open pen notes' })).toBeVisible();
});

test('partial eraser and hold-for-a-straight-line', async ({ page }) => {
  const nb = await openNotebook(page);
  await draw(page, ink1(nb), 0.2, 0);
  await nb.getByRole('button', { name: 'Eraser' }).click();
  await nb.getByRole('radio', { name: 'Part' }).click();
  // rub a short vertical line through the middle of the stroke
  const b = (await ink1(nb).boundingBox())!;
  const x = b.x + b.width * 0.42;
  const y = b.y + b.height * 0.2;
  await page.mouse.move(x, y - 15);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.move(x, y + 15, { steps: 4 });
  await page.mouse.up();
  await expect(strokes(nb)).toHaveCount(2); // two pieces left
  await page.keyboard.press('Control+z');
  await expect(strokes(nb)).toHaveCount(1);
  // a wobbly underline, held still at the end → a straight line (2.13: a big zigzag counts as handwriting)
  await nb.getByRole('button', { name: 'Pen', exact: true }).click();
  await draw(page, ink1(nb), 0.3, 10, 700);
  await draw(page, ink1(nb), 0.42, 10, 0);
  await expect(strokes(nb)).toHaveCount(3);
  const h = (i: number) => strokes(nb).nth(i).evaluate(p => (p as SVGPathElement).getBBox().height);
  expect(await h(1)).toBeLessThan(8);
  expect(await h(2)).toBeGreaterThan((await h(1)) + 3); // not held: stays wobbly
});

test('iPad: Pencil only after the Pencil is used; two-finger tap = undo; pinch = zoom', async ({ page }) => {
  const nb = await openNotebook(page);
  const cdp = await page.context().newCDPSession(page);
  const b = (await ink1(nb).boundingBox())!;
  // a finger draws until the Pencil is used
  await finger(cdp, b.x + 100, b.y + 120, b.x + 300);
  await expect(strokes(nb)).toHaveCount(1);
  await expect(nb.getByRole('button', { name: 'Pencil only' })).toHaveAttribute('aria-pressed', 'false');
  await pen(cdp, b.x + 100, b.y + 200, b.x + 300);
  await expect(strokes(nb)).toHaveCount(2);
  await expect(nb.getByRole('button', { name: 'Pencil only' })).toHaveAttribute('aria-pressed', 'true');
  await finger(cdp, b.x + 100, b.y + 280, b.x + 300); // now it scrolls, no ink
  await expect(strokes(nb)).toHaveCount(2);
  // two-finger tap: undo the Pencil stroke
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 200, y: b.y + 300, id: 1 }, { x: b.x + 260, y: b.y + 300, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(strokes(nb)).toHaveCount(1);
  // pinch out: zoom in
  const pts = (d: number) => [{ x: b.x + 300 - d, y: b.y + 300, id: 1 }, { x: b.x + 300 + d, y: b.y + 300, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(40) });
  for (const d of [50, 60, 70, 80]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(nb.getByRole('button', { name: 'Fit width' })).toHaveText('200 %');
  await expect(strokes(nb)).toHaveCount(1); // a pinch is not an undo
  // the switch lets fingers draw again
  await nb.getByRole('button', { name: 'Pencil only' }).click();
  await expect(nb.getByRole('button', { name: 'Pencil only' })).toHaveAttribute('aria-pressed', 'false');
  await expect(nb.getByRole('button', { name: 'Pencil only' })).toContainText('Fingers draw');
  await finger(cdp, b.x + 100, b.y + 380, b.x + 300);
  await expect(strokes(nb)).toHaveCount(2);
});
