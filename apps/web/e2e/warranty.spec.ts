import type { Page } from '@playwright/test';
import {
  chooseMore,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { STOCK_JOURNEY, WARRANTY_JOURNEY, warrantyJourneyOf } from './support/users';

// Warranty claims (docs/03-roadmap-appendix/phase3.md §7.5). The seed gives each project a customer of
// company 1 with two delivered serials of a pump (one in warranty, one whose warranty ended), the
// pump's cost in stock, a quarantine bin, and a closed claim with its costs (`e2e/setup/warranty.ts`).
// The Inventory Manager adds the replacement to stock, starts a claim from the list on the product in
// warranty (the other says that its warranty ended and cannot be chosen), gives the replacement and
// takes the faulty one into quarantine, sends it to the vendor and records their credit note, never
// seeing a cost; ends a claim the vendor is late with by the new one that came, not by one written
// off since; and turns down a claim started from the customer's page. The General Manager opens
// the closed claim and sees no cost; Accounts sees both.

async function openCustomer(page: Page, name: string): Promise<void> {
  await page.goto('/customers');
  await hydrated(page.getByRole('searchbox', { name: 'Find a customer' }));
  await page.getByRole('searchbox', { name: 'Find a customer' }).fill(name);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await dataGrid(page, 'Customers').getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** The list's finished claims, and the seeded closed one of this project opened from it. */
async function openClosedClaim(page: Page): Promise<void> {
  const { closedClaimNo, farm } = warrantyJourneyOf(projectName());
  await page.goto(
    `/inventory/warranty?company=${String(WARRANTY_JOURNEY.entityId)}&view=finished&state=closed`,
  );
  await rowOf(dataGrid(page, 'Finished claims'), closedClaimNo)
    .getByRole('link', { name: farm })
    .click();
  await expect(page.getByRole('heading', { name: farm, level: 1 })).toBeVisible();
}

const place = (page: Page) => page.getByRole('group', { name: 'What this claim waits for' });

test.describe('as the Inventory Manager, warranty claims', () => {
  test.use(signedInAs('inventoryManager'));
  // In order, one at a time: the list is pictured with the seeded claims alone, so it runs before
  // the walk closes a claim of its own.
  test.describe.configure({ mode: 'serial' });

  test('lists the claims by who has the next move', async ({ page }) => {
    const { closedClaimNo } = warrantyJourneyOf(projectName());
    await page.goto(`/inventory/warranty?company=${String(WARRANTY_JOURNEY.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Warranty claims', level: 1 })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Warranty claims by who has the next move' });
    await tabs.getByRole('link', { name: /^Finished/ }).click();
    const closed = rowOf(dataGrid(page, 'Finished claims'), closedClaimNo);
    await expect(closed.getByText('Vendor gave credit')).toBeVisible();
    await expectNoAxeViolations(page);
    // The counts move with every claim, and a database earlier runs used holds more rows, so only
    // the page around them is pictured.
    await snap(page, 'warranty-list', { mask: [dataGrid(page, 'Finished claims'), tabs] });
  });

  test('starts a claim, gives the replacement, sends the faulty one and records the credit note, and never sees a cost', async ({
    page,
  }) => {
    const j = warrantyJourneyOf(projectName());
    const run = `R${String(Date.now()).slice(-8)}`;
    const replacementNo = `JWR-${run}-${projectName().slice(-2).toUpperCase()}`;
    const [storageBin] = STOCK_JOURNEY.bins;

    // The replacement comes into stock first, as the store finds it.
    await page.goto('/inventory/stock?view=items');
    await (await hydrated(page.getByLabel('Item name or code'))).fill(j.sku);
    // The search has answered once the item stands alone.
    const stock = dataGrid(page, 'Stock by item');
    await expect(stock.getByRole('link')).toHaveCount(1);
    await rowOf(stock, j.sku).getByRole('link', { name: j.pump }).click();
    await (await hydrated(page.getByRole('button', { name: 'Adjust stock' }))).click();
    const adjust = page.getByRole('dialog', { name: `Adjust stock of ${j.pump}` });
    await adjust.getByLabel('Hub').selectOption({ label: STOCK_JOURNEY.hub.name });
    await adjust
      .getByLabel('Bin', { exact: true })
      .selectOption({ label: `${storageBin} (Storage)` });
    await adjust.getByLabel('Change').selectOption({ label: 'Found (add stock)' });
    await adjust.getByLabel('Serial numbers').fill(replacementNo);
    await adjust.getByLabel('Serial numbers').press('Enter');
    await expect(adjust.getByText(`${replacementNo} added`)).toBeVisible();
    await adjust.getByLabel('Reason').fill(`Replacement stock, walk ${run}`);
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(page.getByText('Stock adjusted.')).toBeVisible();

    // The claim starts from its own list: the customer, the product, what is wrong.
    await page.goto('/inventory/warranty');
    await (await hydrated(page.getByRole('link', { name: 'Start a claim' }))).click();
    await expect(
      page.getByRole('heading', { name: 'Start a warranty claim', level: 1 }),
    ).toBeVisible();
    const start = await hydrated(page.getByRole('button', { name: 'Start the claim' }));
    await start.click();
    await expect(page.getByText('Choose the customer from the list.')).toBeVisible();
    await page.getByLabel('Customer').fill(j.farm);
    await page.getByRole('option', { name: new RegExp(j.farm) }).click();
    // The one whose warranty ended says so and cannot be chosen.
    const expired = page.getByRole('radio', { name: `${j.pump}, ${j.expiredSerial}` });
    await expect(expired).toBeDisabled();
    await expect(page.getByText('its warranty ended on 31-01-2025')).toBeVisible();
    await page.getByRole('radio', { name: new RegExp(j.freeSerial) }).check();
    await page.getByLabel('What is wrong?').fill(`No water since Monday, walk ${run}`);
    await expectNoAxeViolations(page);
    // The serial numbers, their day of delivery and the run's own number are new every time.
    await snap(page, 'warranty-start', {
      mask: [
        page.getByRole('group', { name: 'Which product has the fault?' }),
        page.getByLabel('What is wrong?'),
      ],
    });
    // What is filled in is not lost without a question.
    await page.getByRole('link', { name: 'Warranty claims' }).first().click();
    await page.getByRole('button', { name: 'Keep editing' }).click();
    // With no signal it says so and keeps what is filled in; the same press goes through later.
    await page.context().setOffline(true);
    await start.click();
    await expect(page.getByText('The answer did not arrive.')).toBeVisible();
    await page.context().setOffline(false);
    await start.click();
    await expect(page.getByRole('heading', { name: j.farm, level: 1 })).toBeVisible();
    await expect(page.getByText(`No water since Monday, walk ${run}`).first()).toBeVisible();
    await expect(place(page).getByText(`${j.farm} waits for a new one`)).toBeVisible();
    await expectNoAxeViolations(page);
    const claimPage = page.url();

    // The replacement from stock; the faulty pump came back with the engineer.
    // With no signal the form cannot come: the page stays and says so, and the next press opens it.
    const give = await hydrated(page.getByRole('button', { name: 'Give a replacement' }));
    await page.context().setOffline(true);
    await give.click();
    await expect(page.getByText('The question did not open.')).toBeVisible();
    await page.context().setOffline(false);
    await give.click();
    const replace = page.getByRole('dialog', { name: `Give ${j.farm} a replacement?` });
    // Nothing is chosen for the person: the hub first, then one of its bins.
    await expect(replace.getByLabel('It leaves hub')).toHaveValue('');
    await replace.getByLabel('It leaves hub').selectOption({ label: STOCK_JOURNEY.hub.name });
    await expect(replace.getByLabel('It leaves bin')).toHaveValue('');
    await replace.getByLabel('It leaves bin').selectOption({ label: storageBin });
    await replace.getByLabel('Back with us').check();
    await expect(replace.getByLabel('Quarantine bin')).toHaveValue('');
    await replace
      .getByLabel('Quarantine bin')
      .selectOption({ label: WARRANTY_JOURNEY.quarantineBin });
    // Pictured before the replacement's serial number, which names the run.
    // The message that the form did not open fades by itself, and lies over the form until then.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'warranty-replace-dialog', { element: replace });
    await replace.getByLabel('Serial number of the new one').fill(replacementNo);
    await expectNoAxeViolations(page);
    await replace.getByRole('button', { name: 'Give the replacement' }).click();
    await expect(page.getByText('The replacement is recorded.')).toBeVisible();
    await expect(page.getByRole('link', { name: replacementNo })).toBeVisible();
    // The step's button is gone; the keyboard is at the next one.
    const send = page.getByRole('button', { name: 'Send it' });
    await expect(send).toBeFocused();

    // To the vendor with their number, from the list's own button.
    await page.goto('/inventory/warranty?state=replacement_issued');
    const claimId = new URL(claimPage).pathname.split('/').at(-1) ?? '';
    await page.locator(`a[href*="${claimId}"][href*="act=send"]`).filter({ visible: true }).click();
    const rma = page.getByRole('dialog', { name: 'Send the faulty one to its vendor?' });
    await rma
      .getByLabel('Vendor', { exact: true })
      .selectOption({ label: 'Journey pump supplier' });
    // Pictured before their number, which names the run.
    await snap(page, 'warranty-send-dialog', { element: rma });
    await rma.getByLabel('Their return number').fill(`RMA-${run}`);
    await expectNoAxeViolations(page);
    await rma.getByRole('button', { name: 'Send it' }).click();
    await expect(page.getByText('Journey pump supplier has not answered yet')).toBeVisible();

    // The vendor's credit note closes it; the Inventory Manager never sees a cost.
    await (await hydrated(page.getByRole('button', { name: 'Record the answer' }))).click();
    const settle = page.getByRole('dialog', { name: 'What did Journey pump supplier answer?' });
    await settle.getByLabel('A new one in its place').check();
    await settle.getByLabel('Serial number of the one that came').fill('NOT-A-SERIAL');
    await settle.getByRole('button', { name: 'Close the claim' }).click();
    await expect(settle.getByText("We couldn't find this serial number")).toBeVisible();
    await settle.getByLabel('A credit note').check();
    await snap(page, 'warranty-answer-dialog', { element: settle });
    await settle.getByLabel('Amount of the credit note').fill('12,400.00');
    await expectNoAxeViolations(page);
    await settle.getByRole('button', { name: 'Close the claim' }).click();
    await expect(page.getByText('The claim is settled.')).toBeVisible();
    await expect(page.getByText('They gave a credit note.')).toBeVisible();
    await expect(place(page)).toBeFocused();
    await expect(page.getByRole('heading', { name: 'What it cost us' })).toHaveCount(0);
    await expect(page.getByText(/₹/)).toHaveCount(0);
  });

  test('ends a claim the vendor is late with by the new one that came', async ({ page }) => {
    const j = warrantyJourneyOf(projectName());
    await page.goto(
      `/inventory/warranty?company=${String(WARRANTY_JOURNEY.entityId)}&view=with_vendor`,
    );
    const search = await hydrated(
      page.getByRole('searchbox', { name: 'Customer, serial or claim number' }),
    );
    await search.fill(j.lateClaimNo);
    await search.press('Enter');
    await expect(page).toHaveURL(/[?&]q=/);
    const late = rowOf(dataGrid(page, 'Claims that wait for a vendor'), j.lateClaimNo);
    await expect(late.getByText('Ask Journey pump supplier for an answer')).toBeVisible();
    await expect(late.getByText(/^Sent 20 days ago/)).toBeVisible();
    await expectNoAxeViolations(page);
    await late.getByRole('link', { name: j.farm }).click();
    await expect(
      page.getByText('Journey pump supplier has not answered for 20 days'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    const about = await page
      .getByText(new RegExp(`Claim ${j.lateClaimNo}`))
      .first()
      .innerText();
    const run = /LATE-([0-9A-Z]+)/.exec(about)?.[1] ?? '';
    expect(run).not.toBe('');

    await (await hydrated(page.getByRole('button', { name: 'Record the answer' }))).click();
    const settle = page.getByRole('dialog', { name: 'What did Journey pump supplier answer?' });
    await settle.getByLabel('A new one in its place').check();
    // One that came but was written off since ends no claim.
    const came = settle.getByLabel('Serial number of the one that came');
    await came.fill(`${j.goneSerial}${run}`);
    await settle.getByRole('button', { name: 'Close the claim' }).click();
    await expect(settle.getByText("This product isn't free in your stock")).toBeVisible();
    await expect(came).toBeFocused();
    await came.fill(`${j.cameSerial}${run}`);
    await expectNoAxeViolations(page);
    await settle.getByRole('button', { name: 'Close the claim' }).click();
    await expect(page.getByText('The claim is settled.')).toBeVisible();
    await expect(
      page.getByText(`They sent a new one, serial number ${j.cameSerial}${run}.`),
    ).toBeVisible();
    await expect(place(page)).toBeFocused();
    await expect(page.getByText(/₹/)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('turns down a claim started from the customer’s page', async ({ page }) => {
    const j = warrantyJourneyOf(projectName());
    const run = `R${String(Date.now()).slice(-8)}`;
    await openCustomer(page, j.farm);
    await (await hydrated(page.getByRole('button', { name: 'Start a warranty claim' }))).click();
    const raise = page.getByRole('dialog', { name: 'Start a warranty claim' });
    await expect(raise.getByLabel('Site')).toHaveValue(/.+/);
    await snap(page, 'warranty-raise-dialog', { element: raise });
    await raise.getByLabel('What is wrong?').fill(`Pipe cut by a plough, walk ${run}`);
    await expectNoAxeViolations(page);
    await raise.getByRole('button', { name: 'Start the claim' }).click();
    await expect(place(page).getByText(`Which of ${j.farm}’s products is it?`)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Find the product' }))).click();
    const find = page.getByRole('dialog', { name: 'Which product has the fault?' });
    await expect(find.getByRole('radio', { name: new RegExp(j.expiredSerial) })).toBeDisabled();
    await expectNoAxeViolations(page);
    await find.getByRole('button', { name: 'Not now' }).click();
    await chooseMore(page, /^More actions for claim /, 'Turn down this claim');
    const reject = page.getByRole('alertdialog', { name: 'Turn down this claim?' });
    await reject.getByLabel('Why').fill(`Damage, not a fault, walk ${run}`);
    await expectNoAxeViolations(page);
    await reject.getByRole('button', { name: 'Turn it down' }).click();
    await expect(page.getByText('This claim was turned down')).toBeVisible();
    await expect(page.getByText(`Damage, not a fault, walk ${run}`).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^More actions for claim / })).toHaveCount(0);
  });
});

test.describe('as the General Manager, a warranty claim', () => {
  test.use(signedInAs('gm'));

  test('shows the closed claim with no cost and no step to take', async ({ page }) => {
    await openClosedClaim(page);
    await expect(page.getByText('They gave a credit note.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What it cost us' })).toHaveCount(0);
    await expect(page.getByText(/₹/)).toHaveCount(0);
    await expect(place(page).getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'warranty-claim-closed-gm');
  });
});

test.describe('as Accounts, a warranty claim', () => {
  test.use(signedInAs('accounts'));

  test('shows the closed claim with its costs', async ({ page }) => {
    await openClosedClaim(page);
    const costs = page.getByRole('region', { name: 'What it cost us' });
    await expect(costs).toContainText('₹18,500.00');
    await expect(costs).toContainText('₹16,250.50');
    await expectNoAxeViolations(page);
  });
});
