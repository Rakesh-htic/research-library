import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// WCAG 2.1 AA checks on every main screen, light and dark.
async function audit(page: Page, name: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).disableRules(['region']).analyze();
  const v = r.violations.map(x => `${name}: ${x.id} (${x.impact}) ${x.nodes.length}× ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
  return v;
}

for (const scheme of ['light', 'dark'] as const) {
  test(`axe: main screens (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' }); // measure final colours, not mid-animation
    const out: string[] = [];
    await page.goto('./');
    out.push(...(await audit(page, 'landing')));
    await page.getByRole('button', { name: /Sign in with Google/ }).click();
    await page.getByRole('button', { name: '+ New database' }).click();
    out.push(...(await audit(page, 'new-db dialog')));
    await page.getByLabel('Name', { exact: true }).fill('A11y');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('button', { name: 'Load 50 sample papers' }).click();
    await expect(page.getByTestId('shown-count')).toHaveText('50 shown');
    out.push(...(await audit(page, 'list')));
    await page.locator('tbody tr').first().locator('.c-notes').getByRole('button', { name: '+ Write' }).click();
    await page.keyboard.type('Note $x$ **b**');
    out.push(...(await audit(page, 'editor')));
    await page.getByRole('button', { name: 'Done' }).click();
    for (const b of [/^Tags \(/, /^Columns \(/]) {
      await page.getByRole('button', { name: b }).click();
      await page.waitForTimeout(200);
      out.push(...(await audit(page, String(b))));
      await page.keyboard.press('Escape');
    }
    for (const v of [/^History/, /^Trash/, /^Settings/]) {
      await page.locator('.side-nav').getByRole('link', { name: v }).click();
      await page.waitForTimeout(200);
      out.push(...(await audit(page, String(v))));
    }
    await page.getByRole('link', { name: 'Home: all databases' }).click();
    out.push(...(await audit(page, 'home')));
    console.log(out.join('\n'));
    expect(out).toEqual([]);
  });
}
