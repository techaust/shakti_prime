import type { Page } from '@playwright/test';
import { hydrated } from './fixtures';

/** Opens a More and picks one of its acts. */
export async function pickMore(page: Page, more: string | RegExp, act: string): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: more }))).click();
  await page.getByRole('menuitem', { name: act }).click();
}
