import type { Locator, Page } from '@playwright/test';
import { dataGrid, expect, hydrated, rowOf, showCompany } from './fixtures';

// Settings › Assistants, for the journeys that read or change one assistant there.

export const ASSISTANTS = '/admin/agents';
const TABLE = 'The assistants, what each may do and what it spent';

/** The row of one assistant in the table of them all. */
export function assistantRow(page: Page, name: string): Locator {
  return rowOf(dataGrid(page, TABLE), name);
}

/** Opens one assistant's page from the table, at a company. */
export async function openAssistant(page: Page, company: string, name: string): Promise<void> {
  await page.goto(ASSISTANTS);
  await showCompany(page, company);
  await assistantRow(page, name).getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Turns to one of the views of an assistant's page. */
export async function openView(
  page: Page,
  view: 'What it may do' | 'Its record' | 'What it did',
): Promise<void> {
  const tab = page
    .getByRole('navigation', { name: 'What to see of this assistant' })
    .getByRole('link', { name: view });
  await (await hydrated(tab)).click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

/** An assistant's record of one company, over the dates given as DD-MM-YYYY when there are any. */
export async function openRecord(
  page: Page,
  company: string,
  name: string,
  period?: { from: string; to: string },
): Promise<void> {
  await openAssistant(page, company, name);
  await openView(page, 'Its record');
  await expect(page.getByLabel('Company', { exact: true })).toContainText(company);
  if (period === undefined) return;
  await page.getByLabel('From', { exact: true }).fill(period.from);
  await page.getByLabel('To', { exact: true }).fill(period.to);
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page).toHaveURL(/[?&]from=\d{4}-\d{2}-\d{2}/);
}

/** One kind of work in the record's table of them. */
export function kindOfWork(page: Page, name: string): Locator {
  return rowOf(dataGrid(page, 'By kind of work'), name);
}

/** One kind of work on the page that says what an assistant may do. */
export function workLine(page: Page, name: string): Locator {
  return page
    .getByRole('region', { name: 'Its work' })
    .getByRole('listitem')
    .filter({ hasText: name });
}
