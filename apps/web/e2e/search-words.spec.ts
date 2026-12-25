import type { Page } from '@playwright/test';
import { expect, hydrated, projectName, signedInAs, test } from './support/fixtures';
import { RECORD_WORDS } from './support/search-words';
import type { SignedInRole } from './support/users';

// The words of the people's review of the search box (docs/runs/phase7/vs-shell-panels.md, P1, P2 and
// P4), typed by the role that typed them: names, villages, phones as people dial them, and numbers
// however their signs are written. The words that find a screen are `palette.test.ts`'s.

test.beforeEach(() => {
  test.skip(projectName() !== 'desktop-light', 'what is found is the same on every screen');
});

async function openSearch(page: Page) {
  await page.goto('/home');
  await (await hydrated(page.getByRole('button', { name: /^Find a / }).first())).click();
  const box = page.getByRole('dialog', { name: 'Search', exact: true });
  await expect(box.getByRole('combobox')).toBeFocused();
  return box;
}

for (const [role, words] of Object.entries(RECORD_WORDS)) {
  test.describe(`as ${role}`, () => {
    test.use(signedInAs(role as SignedInRole));

    test('finds what each of their words names', async ({ page }) => {
      test.slow();
      const box = await openSearch(page);
      for (const [typed, hit] of Object.entries(words)) {
        await box.getByRole('combobox').fill(typed);
        await expect(
          box
            .getByRole('group', { name: /People and dealers|Orders, quotes and projects/ })
            .getByRole('option', { name: hit })
            .first(),
          typed,
        ).toBeVisible();
      }
    });
  });
}

test.describe('a number with other signs, or none', () => {
  for (const [role, kind, word] of [
    ['executive', '/SO/', 'order'],
    ['executive', 'ASH/Q/', 'quote'],
    ['fieldEngineer', '/PRJ/', 'project'],
    ['inventoryManager', '/SO/', 'order'],
    // No seed makes a challan; its numbers are `search-records.test.ts`'s.
  ] as const) {
    test.describe(`as ${role}`, () => {
      test.use(signedInAs(role));

      test(`finds the same ${word}`, async ({ page }) => {
        const box = await openSearch(page);
        const input = box.getByRole('combobox');
        await input.fill(kind);
        const records = box.getByRole('group', { name: 'Orders, quotes and projects' });
        const number = new RegExp(
          String.raw`[A-Z]+/${kind.split('/').at(-2) ?? ''}/\d{4}-\d{2}/\d{4}`,
        );
        const first = records.getByRole('option', { name: number }).first();
        await expect(first).toBeVisible();
        const whole = number.exec(await first.innerText())?.[0] ?? '';
        const serial = whole.split('/').at(-1) ?? '';
        for (const typed of [
          whole.toLowerCase(),
          whole.replaceAll('/', ' '),
          whole.replaceAll('/', '-'),
          whole.replaceAll(/[/-]/g, ''),
          `${word} ${whole.replaceAll('/', '-')}`,
          `${word} ${serial}`,
          `${word} ${String(Number(serial))}`,
        ]) {
          await input.fill(typed);
          await expect(
            records.getByRole('option', { name: new RegExp(whole) }).first(),
            typed,
          ).toBeVisible();
        }
      });
    });
  }
});
