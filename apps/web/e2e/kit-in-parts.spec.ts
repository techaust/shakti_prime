import type { Page } from '@playwright/test';
import { KIT_JOURNEY, KIT_SENDINGS, type KitPart, type KitSending } from './kit-in-parts-fixtures';
import {
  chooseMore,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';

// Story 2 of the joined walk (W20 to W22): a rooftop kit leaves the store in three parts, the three
// projects between them in all six orders of sending. Each part goes at its own price of the day the
// order was made, so the panels ask for an e-way bill and the frame does not, and the three add up to
// the line to the paisa. Mark ready names what stays behind; a code scanned over another item brings
// its own line into hand; leaving with scans asks.

test.describe.configure({ mode: 'serial' });

const DIALOG_ONLY = { include: '[role="dialog"]' };
const { parts } = KIT_JOURNEY;

/** The item in hand on the picking screen. */
const card = (page: Page, part: KitPart) =>
  page.getByRole('region', { name: parts[part].name, exact: true });

/** Brings an item into hand, from those that come next where it is not there already. */
async function bring(page: Page, part: KitPart): Promise<void> {
  const next = page
    .getByRole('list', { name: 'Next' })
    .getByRole('button', { name: parts[part].name });
  if (await next.isVisible()) await (await hydrated(next)).click();
  await expect(card(page, part)).toBeVisible();
}

/** Picks one part, whole, of the dispatch on the screen. */
async function pickPart(page: Page, part: KitPart, serial: string, last: boolean): Promise<void> {
  await hydrated(page.getByRole('button', { name: /^(Save|Scan)/ }).first());
  if (part === 'inverter') {
    // A handheld scanner types the number and presses Enter wherever the keyboard is: with the
    // counted item in hand, into the box of how many were taken.
    if (!last) {
      await bring(page, 'panels').catch(() => bring(page, 'frame'));
      await page.getByLabel('How many you took').focus();
      await page.keyboard.type(serial);
      await page.keyboard.press('Enter');
    } else {
      const box = page.getByLabel('Or type the serial number');
      await box.fill(serial);
      await box.press('Enter');
    }
    await expect(card(page, 'inverter')).toBeVisible();
    await expect(
      card(page, 'inverter')
        .getByRole('list', { name: 'Serial numbers scanned' })
        .getByRole('listitem'),
    ).toHaveText([serial]);
    // Leaving with it unsaved asks, and keeps it.
    await page.getByRole('link', { name: KIT_JOURNEY.customer }).first().click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving what you scanned?' });
    await expect(leave).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toBeHidden();
  } else {
    await bring(page, part);
    await expect(page.getByLabel('How many you took')).toHaveValue(String(parts[part].qty));
  }
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: last ? 'Save' : 'Save and go on', exact: true }).click();
  await expect(
    page.getByText(new RegExp(`^Picked ${String(parts[part].qty)} of ${parts[part].name}`)),
  ).toBeVisible();
}

/** Marks the dispatch ready; one that leaves something behind names it first. */
async function markReady(page: Page, stays: readonly KitPart[]): Promise<void> {
  if (stays.length === 0) {
    await (await hydrated(page.getByRole('button', { name: 'Mark it ready' }))).click();
    const whole = page.getByRole('dialog', { name: /^Mark dispatch \d+ ready$/ });
    await whole.getByRole('button', { name: 'Mark ready' }).click();
    await expect(whole).toBeHidden();
    return;
  }
  await page.goto(page.url().replace(/\/pick$/, ''));
  await chooseMore(page, /^More about dispatch \d+$/, 'Mark ready with what is picked');
  const asked = page.getByRole('dialog', {
    name: /^Mark dispatch \d+ ready without everything\?$/,
  });
  const left = asked.getByRole('list', { name: 'Not picked, so it does not leave' });
  await expect(left.getByRole('listitem')).toHaveCount(stays.length);
  for (const part of stays) {
    await expect(left.getByRole('listitem').filter({ hasText: parts[part].name })).toContainText(
      parts[part].words,
    );
  }
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await asked.getByRole('button', { name: 'Mark ready without it' }).click();
  await expect(asked).toBeHidden();
}

/** A local `datetime-local` value, hours from now, in India's time. */
const localIn = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000 + 5.5 * 3_600_000).toISOString().slice(0, 16);

async function recordBill(page: Page, number: string): Promise<void> {
  await expect(page.getByText('This dispatch waits for its e-way bill')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send off' })).toHaveCount(0);
  await (await hydrated(page.getByRole('button', { name: 'Record the bill' }))).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('E-way bill number').fill(number);
  await dialog.getByLabel('Valid until').fill(localIn(24));
  await dialog.getByLabel('Vehicle number').fill('RJ 14 AB 1234');
  await dialog.getByText('Change what it is linked to').click();
  await dialog.getByLabel('Valid from').fill(localIn(-1));
  await dialog.getByRole('button', { name: 'Record e-way bill' }).click();
  await expect(dialog).toBeHidden();
}

const rupees = (text: string) => Math.round(Number(text.replaceAll(/[₹,]/g, '')) * 100);

/** Sends the kit's parts one after another; answers what each was worth on its page. */
async function sendInParts(page: Page, sent: KitSending): Promise<string[]> {
  const worths: string[] = [];
  for (const [index, part] of sent.parts.entries()) {
    const stays = sent.parts.slice(index + 1);
    await page.goto(`/orders/1/${sent.orderId}?view=dispatch`);
    const tab = page.getByRole('region', { name: 'Dispatch', exact: true });
    await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
    await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+\/pick$/);
    await pickPart(page, part, sent.serial, stays.length === 0);
    await markReady(page, stays);
    const worth = page
      .locator('dt', { hasText: /^Worth, with GST$/ })
      .locator('xpath=following-sibling::dd[1]');
    await expect(worth).toHaveText(parts[part].worth);
    worths.push((await worth.textContent()) ?? '');
    if (parts[part].needsBill) await recordBill(page, sent.ewayBillNo);
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Send off' }))).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Send off' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
  }
  return worths;
}

test.describe('a kit in three parts', () => {
  test.use(signedInAs('inventoryManager'));

  for (const nth of [0, 1] as const) {
    test(`adds up to its line, in this order of sending (${String(nth + 1)})`, async ({ page }) => {
      test.setTimeout(240_000);
      const sent = KIT_SENDINGS[projectName()][nth];
      const worths = await sendInParts(page, sent);
      expect(worths.reduce((sum, worth) => sum + rupees(worth), 0)).toBe(
        Math.round(Number(KIT_JOURNEY.total) * 100),
      );
    });
  }
});
