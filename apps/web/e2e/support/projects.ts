import type { Locator, Page } from '@playwright/test';
import { expect, hydrated } from './fixtures';

/*
 * What the journeys over a project's page share (docs/runs/phase7/vs-projects.md): its address,
 * its tabs, More, and the one question before an act.
 */

export type ProjectTab = 'steps' | 'survey' | 'papers' | 'checks' | 'costs' | 'handover';

/** The page of a project, or one of its own pages (`send`, `answer`, `details`, `people`). */
export function projectHref(entityId: number, id: string, tab?: ProjectTab): string {
  return `/projects/${String(entityId)}/${id}${tab === undefined ? '' : `?tab=${tab}`}`;
}

/** Waits for the page of this project: it leads with its customer and names its number under it. */
export async function onProject(page: Page, customer: string, projectNo: string): Promise<void> {
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toContainText(customer);
  await expect(page.getByText(`project ${projectNo}`)).toBeVisible();
}

/** The tabs of a project. */
export function tabsOf(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Project sections' });
}

/** Opens the header's More, and gives back its menu. */
export async function moreOf(page: Page): Promise<Locator> {
  await (await hydrated(page.getByRole('button', { name: /^More for / }).first())).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
}

/** Waits for the notice to leave, so that no picture holds it. */
export async function noticeGone(page: Page): Promise<void> {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
}
