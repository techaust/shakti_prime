import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  rowOf,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { callingHours, setClocks } from './support/clock';
import { heldSends } from './support/held-sends';
import { SNAPSHOT_LEADS, storageStatePath } from './support/users';

/** A mobile number no earlier run used, typed the way a caller types it. */
function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** A lead of the caller's own, added through the lead form; answers the customer's name. */
async function addLead(page: Page, first: string): Promise<string> {
  const name = `${first} ${String(Date.now()).slice(-6)}`;
  await page.goto('/leads/new');
  await page.getByLabel('Customer name').fill(name);
  await page.getByLabel('Mobile number').fill(freshMobile());
  await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible({ timeout: 30_000 });
  return name;
}

/** Finds a lead from the keyboard: `/`, its name and Enter; answers the hit that opens it. */
async function searchFor(page: Page, name: string): Promise<Locator> {
  const search = page.getByRole('searchbox', { name: /Find a lead/ });
  // The workspace's keys work once the page has hydrated; a `/` pressed before then does nothing,
  // so it is pressed again until the search takes the keyboard.
  await expect(async () => {
    await page.locator('body').press('/');
    await expect(search).toBeFocused({ timeout: 1_000 });
  }).toPass();
  // In place of the last name searched for, which the search keeps.
  await search.fill(name);
  await page.keyboard.press('Enter');
  const hit = page.getByRole('list', { name: 'Leads found' }).getByRole('button').first();
  await expect(hit).toContainText(name);
  return hit;
}

/** Opens a lead in the workspace from the keyboard: the search, then Enter on the hit. */
async function findLead(page: Page, name: string): Promise<void> {
  const hit = await searchFor(page, name);
  await hit.focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name, level: 2 });
  await expect(heading).toBeVisible();
  // The workspace takes the keyboard back, so the next key is the workspace's.
  await expect(heading).toBeFocused();
}

const toast = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).first()).toBeVisible();

test.describe('calling as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('opens the queue and the workspace', async ({ page }) => {
    await page.goto('/calling');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Queue', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Call script', level: 2 })).toBeVisible();
    // A tele-caller has no team view.
    await expect(page.getByRole('link', { name: 'My team' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('keeps the number hidden and saves no call outside calling hours', async ({
    page,
    context,
  }) => {
    // The clocks say 10 PM in India, whatever the wall clock is: calls are allowed from 9 AM to
    // 9 PM (TRAI), and the workspace says so instead (e2e/support/clock.ts).
    await setClocks(context, callingHours('outside'));
    const lead = await addLead(page, 'Mohan Lal Saini');
    await page.goto('/calling');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
    await findLead(page, lead);
    const refusal = page.getByText(
      'Calls can be made only between 9 AM and 9 PM. Try again during calling hours.',
    );
    await page.keyboard.press('d');
    await expect(refusal.first()).toBeVisible();
    await expect(page.getByText('Number to dial')).toHaveCount(0);
    await page.keyboard.press('3');
    await expect(refusal.last()).toBeVisible();
    await expect(page.getByText('Tries without an answer: 1 of 3')).toHaveCount(0);
  });

  test('works leads from the keyboard: an unanswered call, a callback and a qualified lead', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(180_000);
    // The clocks say 11 AM in India, inside the calling hours, whatever the wall clock is; the
    // browser's proposes the callback, the server's checks it.
    await setClocks(context, callingHours('inside'));
    const unanswered = await addLead(page, 'Mohan Lal Saini');
    const callback = await addLead(page, 'Geeta Devi Yadav');
    const qualified = await addLead(page, 'Ramesh Kumar Meena');
    await page.goto('/calling');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();

    await findLead(page, unanswered);
    await expect(page.getByRole('heading', { name: unanswered })).toBeVisible();
    // Her son asked, she says: the lead names him from then on, with her as the customer.
    const son = `Vikas ${unanswered}`;
    await page.getByRole('button', { name: 'Who asked?' }).click();
    const who = page.getByRole('dialog', { name: 'Who asked?' });
    await who.getByLabel('Someone else').check();
    await who.getByLabel('Their name').fill(son);
    await who.getByLabel('Mobile number').fill(freshMobile());
    await who.getByLabel('How do you know?').fill('The customer said so on the phone');
    await expectNoAxeViolations(page);
    await who.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(`Saved. ${son} asked on this lead.`)).toBeVisible();
    await expect(page.getByRole('heading', { name: son })).toBeVisible();
    await expect(page.getByText(`Customer: ${unanswered}.`).first()).toBeVisible();
    // The script card names the lead's business line and the customer's call language, with no
    // script until the sales head gives one.
    await expect(
      page.getByText(
        'There is no call script for Farmer pumps customers in Hinglish yet. Your sales head will add it.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // D shows the number to dial.
    await page.keyboard.press('d');
    await expect(page.getByText('Number to dial')).toBeVisible();

    // 3 is Not reachable: the call is saved and the next try is set for tomorrow morning.
    await page.keyboard.press('3');
    await toast(page, /^Call saved\. Next try /);
    await expect(page.getByText('Next call back:')).toBeVisible();
    await expect(page.getByText('Tries without an answer: 1 of 3')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Recent activity' }).getByText('Outcome: Not reachable'),
    ).toBeVisible();

    // The retry is a task on the customer's page.
    await page.getByRole('link', { name: 'Open customer' }).click();
    await expect(page.getByRole('heading', { name: unanswered, level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Tasks' }).getByText(/Call back/)).toBeVisible();
    await page.goto('/calling');

    // 2 is Call back later: the time is asked for, and Enter saves the call.
    await findLead(page, callback);
    await page.keyboard.press('2');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'When should we call back?' })).toBeVisible();
    await expect(dialog.getByLabel('Call back at')).toBeFocused();
    await expectNoAxeViolations(page);
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await toast(page, /^Call saved\. Call back /);
    await expect(page.getByText('Next call back:')).toBeVisible();

    // 8 is Qualified: the lead moves to the Qualified stage.
    await findLead(page, qualified);
    await page.keyboard.press('8');
    await toast(page, 'Call saved. The lead moved to Qualified.');
    // The handover (T2): the present Lead Converter takes the qualified lead and its customer
    // within a moment, so the customer is in her list and the page here may already say the lead
    // moved on. The converter's own list is what is asserted.
    const converterContext = await browser.newContext({
      storageState: storageStatePath('converter'),
    });
    const converter = await converterContext.newPage();
    await expect(async () => {
      await converter.goto('/customers');
      await converter.getByRole('searchbox', { name: 'Find a customer' }).fill(qualified);
      await converter.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(
        dataGrid(converter, 'Customers').getByRole('link', { name: qualified }),
      ).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
    await converterContext.close();

    // N opens the next lead of the queue.
    await page.keyboard.press('n');
    await expect(page.getByRole('heading', { level: 2, name: qualified })).toHaveCount(0);
  });
});

// The Lead Converter works the same screen. The leads added here are hers: the tele-caller's list is
// the one whose weight is measured (leads.spec.ts), so each lead left on it counts there.
test.describe('calling as a Lead Converter', () => {
  test.use(signedInAs('converter'));

  test('saves nothing on the lead being left while another is on its way', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await setClocks(context, callingHours('inside'));
    const first = await addLead(page, 'Ghasi Ram Dhakar');
    const second = await addLead(page, 'Sampat Devi Rebari');
    const third = await addLead(page, 'Lalu Ram Prajapat');
    await page.goto('/calling');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
    const sends = await heldSends(page, '/calling');
    const heading = (lead: string) => page.getByRole('heading', { name: lead, level: 2 });
    const outcome = page
      .getByRole('region', { name: 'How did the call go?' })
      .getByRole('button', { name: 'Not reachable' });
    const numberShown = page.getByText('Number to dial', { exact: true });
    // What the page sends goes one after another, so once this number has come, everything asked
    // for before it has been answered.
    const showNumber = async () => {
      await expect(numberShown).toHaveCount(0);
      await page.keyboard.press('d');
      await expect(numberShown).toBeVisible();
    };

    // The second lead's load is slow: the first stays on the page, and neither an outcome key,
    // with a detail to ask for or without, nor Dial does anything on it.
    await findLead(page, first);
    await expect(outcome).toBeEnabled();
    const toSecond = await searchFor(page, second);
    sends.holdOtherLeads();
    await toSecond.focus();
    await page.keyboard.press('Enter');
    await sends.held();
    await expect(heading(first)).toBeVisible();
    await expect(outcome).toBeDisabled();
    await page.keyboard.press('3');
    await page.keyboard.press('2');
    await page.keyboard.press('d');
    await sends.release();
    await expect(heading(second)).toBeFocused();
    await showNumber();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(sends.outcomes()).toEqual([]);
    // One lead's number was asked for: the second's, and not the first's while it was being left.
    expect(await sends.numbers()).toHaveLength(1);

    // The second lead's own save is slow, and the caller goes on to the third meanwhile: the save's
    // answer does not bring the second back over it.
    const toThird = await searchFor(page, third);
    await expect(outcome).toBeEnabled();
    sends.holdOutcomes();
    await toThird.focus();
    await page.keyboard.press('3');
    await sends.held();
    await page.keyboard.press('Enter');
    await sends.release();
    await toast(page, /^Call saved\. Next try /);
    await expect(heading(third)).toBeFocused();
    await showNumber();
    await expect(heading(third)).toBeVisible();
    expect(sends.outcomes()).toHaveLength(1);

    // Two leads asked for one after the other: only the last one opens.
    const toFirst = await searchFor(page, first);
    const opened: string[] = [];
    await page.exposeFunction('noteOpened', (lead: string) => opened.push(lead));
    await page.evaluate(() => {
      const note = (window as unknown as { noteOpened: (lead: string) => void }).noteOpened;
      new MutationObserver(() => {
        note(document.getElementById('calling-lead')?.textContent ?? '');
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    sends.holdOtherLeads();
    await toFirst.focus();
    await page.keyboard.press('n');
    await sends.held();
    await page.keyboard.press('Enter');
    await sends.release();
    await expect(heading(first)).toBeFocused();
    expect(opened.filter((lead) => lead !== third && lead !== first)).toEqual([]);

    // A lead that does not load frees the keys, and the outcome is the open lead's.
    await expect(outcome).toBeEnabled();
    sends.holdOtherLeads();
    await page.keyboard.press('n');
    await sends.held();
    await expect(outcome).toBeDisabled();
    await sends.drop();
    await expect(outcome).toBeEnabled();
    await expect(heading(first)).toBeVisible();
    await page.keyboard.press('3');
    await expect(
      page.getByRole('region', { name: 'Recent activity' }).getByText('Outcome: Not reachable'),
    ).toHaveCount(1);
    await expect(heading(first)).toBeVisible();
    expect(sends.outcomes()).toHaveLength(2);
    await expectNoAxeViolations(page);
  });
});

test.describe('calling as a sales team lead', () => {
  test.use(signedInAs('teamLead'));

  test('sees the team’s queues and opens a caller’s queue', async ({ page }) => {
    await page.goto('/calling?view=team');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
    const table = tableOrCards(page, 'Team queues');
    await expect(rowOf(table, 'Neha Saini')).toBeVisible();
    await expectNoAxeViolations(page);
    await table.getByRole('link', { name: 'Open queue of Neha Saini' }).click();
    await expect(page.getByRole('heading', { name: "Neha Saini's queue", level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Queue', level: 2 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to my team' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('calling in the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('shows the caller’s queue, oldest lead first, and its workspace', async ({
    page,
    context,
  }) => {
    // Inside the calling hours, so the call plan in the picture never depends on the wall clock.
    await setClocks(context, callingHours('inside'));
    await page.goto('/calling');
    const queue = page.getByRole('region', { name: 'Queue' });
    for (const lead of SNAPSHOT_LEADS) {
      await expect(queue.getByRole('button', { name: new RegExp(lead.name) })).toBeVisible();
    }
    const first = SNAPSHOT_LEADS[0].name;
    await expect(page.getByRole('heading', { name: first, level: 2 })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'calling', { mask: [page.getByText(/\b20\d\d\b/)] });
  });
});
