import type { Locator, Page } from '@playwright/test';
import {
  CONVERTING_ITEM,
  CONVERTING_LEADS,
  converterKey,
  type ConvertingLead,
} from './converting-fixtures';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  rowOf,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { callingHours, setClocks } from './support/clock';
import { heldSends } from './support/held-sends';
import {
  addLead,
  askFor,
  expectOpen,
  heldLine,
  leadHeading,
  openLead,
  outcomeButton,
  saveAnyway,
  ownPhone,
  sendHeld,
  unfoldList,
} from './support/lead-work';
import { signInThroughScreens } from './support/sign-in';
import { addItem, expectTotal, itemSearch } from './support/sales';
import { emailFor } from './support/users';
import { historyOf } from './support/customers';

// The Lead Converter workspace (PRD TEL-03, docs/03-roadmap-appendix/phase1.md §9). The seed gives each project
// a converter of its own, not a handover target, with three rooftop leads at Qualified
// (`e2e/setup/converting.ts`): one with a callback due and no sizing, one with a sent quote that runs
// out within a day, and one with an order held for credit. The journey works the first from the
// keyboard: a call, a size and a quote without leaving the screen, and the list of what to do next
// changes with each.

const HOURS = 'It is outside calling hours. Calls can be made from 9 AM to 9 PM.';

const name = (lead: ConvertingLead) => CONVERTING_LEADS[lead].name;
/** The rows under one reason of What to do next, or one stage of All. */
const group = (page: Page, title: string | RegExp): Locator =>
  page.getByRole('region', { name: title }).getByRole('listitem');
/** The tab of the open lead's body with this name. */
const tab = (page: Page, title: string): Locator =>
  page.getByRole('navigation', { name: 'Parts of this lead' }).getByRole('link', { name: title });

/** Presses a key of the workspace once the page has hydrated: a key pressed before then does nothing. */
async function press(page: Page, key: string, until: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await page.locator('body').press(key);
    await until();
  }).toPass({ timeout: 15_000 });
}

test.describe('converting as a Lead Converter', () => {
  test('works a lead from the keyboard: a size, a quote and a call, and the list follows', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await signInThroughScreens(page, emailFor(converterKey(projectName())));
    // Inside the calling hours, so the call plan in the picture never depends on the wall clock.
    await setClocks(context, callingHours('inside'));
    await page.goto('/converting');

    // It opens on the first thing to do, the call back that is due, at the calls.
    await expect(leadHeading(page, name('work'))).toBeVisible();
    await expect(tab(page, 'Calls')).toHaveAttribute('aria-current', /page|true/);
    await expect(page.getByText('A call back is due')).toBeVisible();

    // The list the rules make: each lead under what it needs, the most urgent first.
    await unfoldList(page);
    await expect(page.getByRole('heading', { name: '4 things to do', level: 2 })).toHaveCount(1);
    await expect(group(page, 'Call back')).toHaveText(new RegExp(name('work')));
    await expect(group(page, 'Quote runs out')).toHaveText(new RegExp(name('expiring')));
    await expect(group(page, 'Order held for credit')).toHaveText(new RegExp(name('held')));
    await expect(group(page, 'Needs a size first')).toHaveText(new RegExp(name('work')));
    await expectNoAxeViolations(page);

    // All holds the three leads, all at Qualified.
    await page.getByText('All leads 3', { exact: true }).click();
    await expect(group(page, 'Qualified 3')).toHaveCount(3);
    await expectNoAxeViolations(page);
    // J takes the keyboard to a lead of the list and Enter opens it.
    await press(page, 'j', async () => {
      await expect(page.locator('li button:focus')).toHaveCount(1, { timeout: 1_000 });
    });
    await page.keyboard.press('Enter');
    await expect(page.locator('h1 [tabindex="-1"]')).toBeFocused();

    if (projectName() !== 'phone') {
      // ? shows the keys.
      const keys = page.getByText('Go to the call results', { exact: true });
      await press(page, '?', async () => {
        await expect(keys).toBeVisible({ timeout: 1_000 });
      });
      await page.keyboard.press('?');
      await expect(keys).toBeHidden();
      // / takes the keyboard to the search, as on Calling.
      await press(page, '/', async () => {
        await expect(page.getByRole('searchbox', { name: /Find a lead/ })).toBeFocused({
          timeout: 1_000,
        });
      });
    }
    await openLead(page, name('work'));
    await expect(tab(page, 'Size')).toHaveAttribute('aria-current', /page|true/);
    await expectNoAxeViolations(page);
    await press(page, 'l', async () => {
      await expect(outcomeButton(page)).toBeVisible({ timeout: 1_000 });
    });
    await snap(page, 'converting-board', { mask: [page.locator('time')] });

    // The size: S opens it for a rooftop; the figures are typed and Enter saves.
    await press(page, 's', async () => {
      await expect(page.getByLabel('Units used a month (kWh)')).toBeVisible({ timeout: 1_000 });
    });
    await expect(tab(page, 'Size')).toHaveAttribute('aria-current', /page|true/);
    await expect(page.getByLabel('Units used a month (kWh)')).toBeFocused({ timeout: 10_000 });
    await page.getByLabel('Units used a month (kWh)').fill('300');
    await page.getByLabel('Shade-free roof area (m²)').fill('40');
    // The browser itself took the comma out of these boxes once: "7,5" was sent as 75. The keyboard
    // stands in the box as it is asked about again, so the sentence is read out.
    const load = page.getByLabel('Sanctioned load (kW)');
    const asked = page.getByRole('alert').filter({ hasText: /^Write / });
    await load.pressSequentially('7,5');
    await page.keyboard.press('Enter');
    await expect(asked).toHaveText('Write 7.5, with a point.');
    await expect(load).toHaveValue('7,5');
    await expect(load).toBeFocused();
    await load.fill('5 kW');
    await page.keyboard.press('Enter');
    await expect(asked).toHaveText('Write a number, such as 1200 or 7.5.');
    await load.fill('5');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Sizing saved.').first()).toBeVisible();
    // The list follows: the size is no longer asked for, and the lead is ready for its quote.
    await unfoldList(page);
    await page.getByText(/^To do \d+$/).click();
    await expect(group(page, 'Needs a size first')).toHaveCount(0);
    await expect(group(page, 'Ready for a quote')).toHaveText(new RegExp(`${name('work')}.*kWp`));

    // The quote: Q opens the builder of the lead in place; nothing leaves the screen.
    await press(page, 'q', async () => {
      await expect(itemSearch(page)).toBeVisible({ timeout: 1_000 });
    });
    await expect(page.getByRole('tab', { name: 'Quote', selected: true })).toBeVisible();
    await addItem(page, { ...CONVERTING_ITEM, quantity: '5' });
    // Five modules at ₹12,000 with 12% GST: ₹60,000 and ₹7,200 of tax.
    await expectTotal(page, '₹67,200.00');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Make the quote' }).click();
    const made = page.getByRole('status').filter({ hasText: /^Quote .+ is made\./ });
    await expect(made).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('link', { name: 'Open quote' })).toBeVisible();
    await expect(page).toHaveURL(/\/converting$/);
    // A quote with days left is not about to run out: three things are left, the call back of this
    // lead among them, whatever the hour.
    await expect(group(page, 'Ready for a quote')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: '3 things to do', level: 2 })).toHaveCount(1);
    await expect(group(page, 'Call back')).toHaveText(new RegExp(name('work')));
    await expectNoAxeViolations(page);
    // The floating notice of the quote is gone before the picture: on a phone it lies over the
    // page, and whether it is still there when the picture is taken depends on the runner's speed.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    // The quote's number is the next of its company's series, which the quote journeys running
    // beside this one also draw from, so it differs from run to run.
    await snap(page, 'converting-quote', {
      mask: [page.locator('time'), page.getByText(/\/Q\/\d{4}-\d{2}\/\d+/)],
    });

    // The call, last. Calls may be made and saved only from 9 AM to 9 PM in India (TRAI), so the
    // clocks are set to each side of those hours in turn, whatever the wall clock is
    // (e2e/support/clock.ts). Outside them there is no Call, and D shows no number.
    await setClocks(context, callingHours('outside'));
    await page.goto('/converting');
    await openLead(page, name('work'));
    await expect(page.getByText(HOURS)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Call( D)?$/ })).toHaveCount(0);
    await page.keyboard.press('d');
    await expect(page.getByText('Number to dial', { exact: true })).toHaveCount(0);

    // Inside them, D shows the number and C sets the call back, with the time asked for in a dialog.
    await setClocks(context, callingHours('inside'));
    await page.goto('/converting');
    await openLead(page, name('work'));
    await press(page, 'd', async () => {
      await expect(page.getByText('Number to dial', { exact: true })).toBeVisible({
        timeout: 1_000,
      });
    });
    await page.keyboard.press('c');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'When should we call back?' })).toBeVisible();
    await expect(dialog.getByLabel('Call back at')).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/^Call saved\. Call back /)).toBeVisible();
    // The same lead stays open. The call back that was due is done and the new one is for
    // tomorrow, so its row is gone.
    await expect(leadHeading(page, name('work'))).toBeVisible();
    await expect(page.getByRole('heading', { name: '2 things to do', level: 2 })).toHaveCount(1);
    await expect(group(page, 'Call back')).toHaveCount(0);

    // The quote runs out twelve hours after the seed, so the rest reads the real time.
    await setClocks(context, 0);
    await page.goto('/converting');
    // N opens the first thing to do, the quote about to run out, at its calls; each row opens its
    // lead at the part it is about.
    await press(page, 'n', async () => {
      await expect(leadHeading(page, name('expiring'))).toBeVisible({ timeout: 1_000 });
    });
    await expect(tab(page, 'Calls')).toHaveAttribute('aria-current', /page|true/);
    await expect(page.getByText('The quote runs out soon')).toBeVisible();
    await unfoldList(page);
    await group(page, 'Order held for credit').getByRole('button').click();
    await expectOpen(page, name('held'));
    await expect(page.getByText('The order is held for credit')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open order' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('converting as a tele-caller who makes no quotes', () => {
  test.use(signedInAs('teleCaller'));

  test('has no Converting screen', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('link', { name: 'Converting' })).toHaveCount(0);
    await page.goto('/converting');
    await expect(
      page
        .getByRole('heading', { name: 'We couldn’t find this screen' })
        .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
    ).toBeVisible();
  });
});

test.describe('converting as a Sales Team Lead', () => {
  test.use(signedInAs('teamLead'));

  test('opens on the team, and the leads of a person of it', async ({ page }) => {
    await page.goto('/converting');
    await expect(page.getByRole('heading', { name: 'Converting', level: 1 })).toBeVisible();
    const table = tableOrCards(page, "Your team's leads");
    await expect(rowOf(table, 'Kishan Verma')).toBeVisible();
    await expect(page.getByRole('link', { name: 'My leads' })).toBeVisible();
    await expectNoAxeViolations(page);
    await table.getByRole('link', { name: 'Kishan Verma' }).click();
    await expect(page.getByRole('link', { name: 'Converting team' })).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: /^Kishan Verma in Shakti Supreme: .*things? to do$/i,
        level: 2,
      }),
    ).toHaveCount(1);
    await expectNoAxeViolations(page);
  });
});

// A call placed from the screen stays with its own lead through a change of tab and of lead, while it
// runs and once it has ended, and a save on one lead keeps another lead's call (T3 re-check 12, the
// review of p2-fixes, L1). Company 1's Lead Converter, whose company has calling numbers, on leads
// she adds (the simulated provider places the call; nothing rings).
test.describe('converting: a dialled call as a Lead Converter of company 1', () => {
  test.use(signedInAs('converter'));
  // One after another: the calls are one person's, and a second dial while one still rings is
  // refused (`dial_in_progress`).
  test.describe.configure({ mode: 'default' });

  const PHONE = '98000 00192';
  const area = (page: Page) => page.getByRole('region', { name: 'The call', exact: true });
  const callButton = (page: Page) => page.getByRole('button', { name: /^Call( D)?$/ });
  /** How far the placed call is, with its time. */
  const status = (page: Page) =>
    area(page)
      .getByRole('status')
      .filter({ has: page.getByLabel('Time on the call') });
  const ended = (page: Page) =>
    area(page).getByText('The call has ended. Choose its result to save it.');
  /** The calls of the open lead, on its Calls. */
  const calls = (page: Page) =>
    page.getByRole('list', { name: 'Calls so far' }).getByText('Not reachable');
  const openTab = async (page: Page, title: string) => {
    await tab(page, title).click();
    await expect(tab(page, title)).toHaveAttribute('aria-current', /page|true/);
  };
  /** The customer's page of the open lead. */
  const customerOf = (page: Page) =>
    page.getByRole('link', { name: 'Everything so far' }).getAttribute('href');

  /** Places a call on the open lead: again when her last call, from another run, still rings. */
  async function placeCall(page: Page): Promise<void> {
    await expect(async () => {
      await callButton(page).click({ timeout: 2_000 });
      await expect(status(page)).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }

  /** Saves the open lead's call as Not reachable, without waiting out the ten seconds. */
  async function save(page: Page, lead: string, elsewhere = false): Promise<void> {
    await expect(outcomeButton(page)).toBeEnabled();
    await outcomeButton(page).click();
    // Called from another phone, so the page asks whether the result is meant.
    if (elsewhere) await saveAnyway(page);
    await expect(heldLine(page, lead)).toBeVisible();
    await sendHeld(page);
    await expect(heldLine(page, lead)).toHaveCount(0);
  }

  test('keeps a call with its lead, live and ended, through other tabs and leads, and saves it there', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(240_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page, PHONE);
    const other = await addLead(page, 'Gopal Ram Meena');
    const dialledLead = await addLead(page, 'Santosh Devi Yadav');
    await page.goto('/converting');
    await openLead(page, dialledLead);
    const live = /Placing the call|Ringing|On the line/;
    await placeCall(page);
    await expect(status(page)).toContainText(live);
    // The page's timers stop, so the call is not read again: it stays live for as long as the next
    // steps take, however slow the machine.
    await context.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await expect(status(page)).toContainText(live);
    await openTab(page, 'Calls');
    await expect(status(page)).toContainText(live);
    await openTab(page, 'Messages');
    await expect(status(page)).toContainText(live);
    await openLead(page, other);
    await expect(callButton(page)).toBeEnabled();
    await expect(status(page)).toHaveCount(0);
    await openLead(page, dialledLead);
    await expect(status(page)).toContainText(live);
    await expect(callButton(page)).toBeDisabled();
    await context.clock.resume();

    // The page reads the call again and sees it end; the ended call outlives another tab too.
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });
    await openTab(page, 'Calls');
    await expect(ended(page)).toBeVisible();
    await expectNoAxeViolations(page);

    // Another lead, its call saved before this one is.
    await openLead(page, other);
    await expect(ended(page)).toHaveCount(0);
    await openTab(page, 'Calls');
    await save(page, other, true);
    await expect(calls(page)).toHaveCount(1);
    const otherCustomer = await customerOf(page);

    // Back on the dialled lead, its call still waits for its outcome, and saves as itself.
    await openLead(page, dialledLead);
    await expect(ended(page)).toBeVisible();
    await openTab(page, 'Calls');
    await expect(page.getByText('No call has been made yet.')).toBeVisible();
    await save(page, dialledLead);
    await expect(calls(page)).toHaveCount(1);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    // The page starts afresh: the saved call is not shown, nor sent with the next outcome.
    await expect(ended(page)).toHaveCount(0);
    await expect(status(page)).toHaveCount(0);
    const customer = await customerOf(page);

    // The log names the placed call: an Executive finds its recording on the dialled lead's customer
    // (the simulated provider records every call) and none on the other's.
    const executive = await browser.newContext({
      storageState: signedInAs('executive').storageState,
    });
    try {
      const own = await executive.newPage();
      await own.goto(historyOf(customer));
      await expect(own.getByRole('button', { name: 'Play recording' })).toHaveCount(1);
      await own.goto(historyOf(otherCustomer));
      await expect(own.getByText('Call result: Not reachable')).toHaveCount(1);
      await expect(own.getByRole('button', { name: 'Play recording' })).toHaveCount(0);
    } finally {
      await executive.close();
    }
    await expectNoAxeViolations(page);
  });

  test('saves nothing on the lead being left while another is on its way', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await setClocks(context, callingHours('inside'));
    const first = await addLead(page, 'Ghanshyam Das Soni');
    const second = await addLead(page, 'Lali Devi Gurjar');
    const third = await addLead(page, 'Chhotu Ram Saini');
    await page.goto('/converting');
    const sends = await heldSends(page, '/converting');
    const outcome = outcomeButton(page);
    /** A lead's row under All. */
    const row = (lead: string) =>
      page
        .getByRole('listitem')
        .getByRole('button', { name: new RegExp(lead) })
        .last();

    // The second lead's load is slow: the first stays on the page, and no outcome key does
    // anything on it.
    await openLead(page, first);
    await openTab(page, 'Calls');
    await expect(outcome).toBeEnabled();
    sends.holdOtherLeads();
    await askFor(page, second);
    await sends.held();
    await expect(leadHeading(page, first)).toBeVisible();
    await expect(outcome).toBeDisabled();
    await page.keyboard.press('3');
    await sends.release();
    await expectOpen(page, second);
    await expect(heldLine(page, first)).toHaveCount(0);
    expect(sends.outcomes()).toEqual([]);

    // Two leads asked for one after the other: only the last one opens.
    const opened: string[] = [];
    await page.exposeFunction('noteOpened', (lead: string) => opened.push(lead));
    await page.evaluate(() => {
      const note = (window as unknown as { noteOpened: (lead: string) => void }).noteOpened;
      new MutationObserver(() => {
        note(document.querySelector('h1')?.textContent ?? '');
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await unfoldList(page);
    await page.getByText(/^All leads \d+$/).click();
    sends.holdOtherLeads();
    await row(first).click();
    await sends.held();
    await row(third).click();
    await sends.release();
    await expectOpen(page, third);
    expect(opened.filter((lead) => lead.includes(first))).toEqual([]);

    // A lead that does not load frees the keys, and the outcome is the open lead's, which stays
    // open once it is saved.
    await openTab(page, 'Calls');
    await expect(outcome).toBeEnabled();
    await unfoldList(page);
    sends.holdOtherLeads();
    await row(first).click();
    await sends.held();
    await expect(outcome).toBeDisabled();
    await sends.drop();
    await expect(outcome).toBeEnabled();
    await expect(leadHeading(page, third)).toBeVisible();
    await save(page, third, true);
    await expect(calls(page)).toHaveCount(1);
    await expect(leadHeading(page, third)).toBeVisible();
    expect(sends.outcomes()).toHaveLength(1);
    await expectNoAxeViolations(page);
  });

  test('keeps each lead’s unsaved call, and a call placed while the last one is being saved', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(300_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page, PHONE);
    const first = await addLead(page, 'Radha Kishan Mali');
    const second = await addLead(page, 'Parvati Devi Jat');
    await page.goto('/converting');
    const sends = await heldSends(page, '/converting');

    // A call on each lead, neither saved.
    await openLead(page, first);
    await placeCall(page);
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });
    await openLead(page, second);
    await expect(status(page)).toHaveCount(0);
    await placeCall(page);
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });

    // Back on the first, its own call still waits. Its save is slow, and she calls again at once.
    await openLead(page, first);
    await openTab(page, 'Calls');
    const firstCustomer = await customerOf(page);
    await expect(ended(page)).toBeVisible();
    await expect(outcomeButton(page)).toBeEnabled();
    sends.holdOutcomes();
    await outcomeButton(page).click();
    await expect(heldLine(page, first)).toBeVisible();
    await sendHeld(page);
    await sends.held();
    await callButton(page).click();
    await sends.release();
    await expect(calls(page)).toHaveCount(1);
    // The page shows what came of the second press: the new call, or that the last one still rings
    // (another run's call of the same person).
    await expect(status(page).or(area(page).getByRole('alert')).first()).toBeVisible();
    if ((await status(page).count()) === 0) await placeCall(page);
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });
    await save(page, first);
    await expect(calls(page)).toHaveCount(2);
    await expect(status(page)).toHaveCount(0);

    // The second lead's call outlived both saves, and a saved call does not come back.
    await openLead(page, second);
    await openTab(page, 'Calls');
    const secondCustomer = await customerOf(page);
    await expect(ended(page)).toBeVisible();
    await save(page, second);
    await expect(calls(page)).toHaveCount(1);
    await expect(status(page)).toHaveCount(0);
    await openLead(page, first);
    await expect(status(page)).toHaveCount(0);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Each log names its own call: an Executive finds every recording on its lead's customer.
    const executive = await browser.newContext({
      storageState: signedInAs('executive').storageState,
    });
    try {
      const own = await executive.newPage();
      for (const [href, recordings] of [
        [firstCustomer, 2],
        [secondCustomer, 1],
      ] as const) {
        await own.goto(historyOf(href));
        await expect(own.getByRole('button', { name: 'Play recording' })).toHaveCount(recordings);
      }
    } finally {
      await executive.close();
    }
  });

  // On Calling, where the next lead opens by itself. It is here, not in click-to-dial.spec.ts, for
  // her calls run one after another here, and the leads stay off the tele-caller's list, whose
  // weight is measured.
  test('on Calling, keeps each lead’s own dialled call, and rings nobody on the lead being left', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page, PHONE);
    const first = await addLead(page, 'Bhanwar Lal Suthar');
    const second = await addLead(page, 'Shanti Devi Bishnoi');
    await page.goto('/calling');
    await openLead(page, first);
    const sends = await heldSends(page, '/calling');
    const last = page.getByRole('list', { name: 'Last contact' }).getByText('Not reachable');

    // A call on each lead, neither saved.
    await placeCall(page);
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });
    await openLead(page, second);
    await expect(status(page)).toHaveCount(0);
    await placeCall(page);
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });

    // The second's is saved: the page lets go of that call alone.
    await save(page, second);
    await expect.poll(() => sends.outcomes().length).toBe(1);
    await openLead(page, second);
    await expect(last).toHaveCount(1);
    await expect(status(page)).toHaveCount(0);

    // Back on the first, its own call still waits for its outcome, and saves as itself.
    await openLead(page, first);
    await expect(ended(page)).toBeVisible();
    await save(page, first);
    await expect.poll(() => sends.outcomes().length).toBe(2);
    await openLead(page, first);
    await expect(last).toHaveCount(1);
    await expect(status(page)).toHaveCount(0);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    for (const outcome of sends.outcomes()) expect(outcome).toContain('"providerCallId"');

    // While the second is on its way again, D rings nobody.
    await expect(callButton(page)).toBeEnabled();
    sends.holdOtherLeads();
    await askFor(page, second);
    await sends.held();
    await expect(callButton(page)).toBeDisabled();
    await page.keyboard.press('d');
    await sends.release();
    await expectOpen(page, second);
    await expect(callButton(page)).toBeEnabled();
    await openLead(page, first);
    await expect(callButton(page)).toBeEnabled();
    await expect(status(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
