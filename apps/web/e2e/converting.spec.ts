import type { Page } from '@playwright/test';
import {
  CONVERTING_ITEM,
  CONVERTING_LEADS,
  converterKey,
  type ConvertingLead,
} from './converting-fixtures';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { callingHours, setClocks } from './support/clock';
import { heldSends } from './support/held-sends';
import { signInThroughScreens } from './support/sign-in';
import { emailFor } from './support/users';

// The Lead Converter workspace (PRD TEL-03, docs/03-roadmap-appendix/phase1.md §9). The seed gives each project
// a converter of its own, not a handover target, with three rooftop leads at Qualified
// (`e2e/setup/converting.ts`): one with a callback due and no sizing, one with a sent quote that runs
// out within a day, and one with an order held for credit. The journey works the first from the
// keyboard: a call, a sizing and a quote without leaving the screen, and the list of what to do
// next changes with each.

const HOURS_SENTENCE =
  'Calls can be made only between 9 AM and 9 PM. Try again during calling hours.';

const board = (page: Page) => page.getByRole('region', { name: 'Your leads' });
const next = (page: Page) => page.getByRole('region', { name: 'What to do next' });
const rows = (page: Page) => next(page).getByRole('listitem');
const name = (lead: ConvertingLead) => CONVERTING_LEADS[lead].name;
const card = (page: Page, lead: ConvertingLead) =>
  board(page).getByRole('button', { name: new RegExp(name(lead)) });
const heading = (page: Page, lead: ConvertingLead) =>
  page.getByRole('heading', { name: name(lead), level: 2 });
const toast = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).first()).toBeVisible();

/** Presses a key of the workspace once the page has hydrated: a key pressed before then does nothing. */
async function press(page: Page, key: string, until: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await page.locator('body').press(key);
    await until();
  }).toPass({ timeout: 15_000 });
}

test.describe('converting as a Lead Converter', () => {
  // The journey works its seeded lead once (a call, a sizing, a quote), so a retry on the same
  // database starts from a changed list and can only fail; with flaky runs failing CI anyway, a
  // retry adds nothing but a second error that hides the first.
  test.describe.configure({ retries: 0 });
  test('works a lead from the keyboard: a call, a sizing and a quote, and the list follows', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await signInThroughScreens(page, emailFor(converterKey(projectName())));
    // Inside the calling hours, so the call plan in the picture never depends on the wall clock.
    await setClocks(context, callingHours('inside'));
    await page.goto('/converting');
    await expect(page.getByRole('heading', { name: 'Converting', level: 1 })).toBeVisible();

    // The board holds the three leads, all at Qualified.
    await expect(board(page).getByRole('heading', { name: /^Qualified/, level: 3 })).toBeVisible();
    for (const lead of ['work', 'expiring', 'held'] as const) {
      await expect(card(page, lead)).toBeVisible();
    }

    // The list the rules make: each lead and why, the most urgent first.
    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).nth(0)).toContainText(`${name('work')}Call back due`);
    await expect(rows(page).nth(1)).toContainText(`${name('expiring')}Quote runs out`);
    await expect(rows(page).nth(2)).toContainText(`${name('held')}Order held for credit since`);
    await expect(rows(page).nth(3)).toContainText(`${name('work')}Sizing needed before a quote`);
    await expectNoAxeViolations(page);

    // J takes the keyboard to a lead of the board and Enter opens it.
    await press(page, 'j', async () => {
      await expect(board(page).locator('button:focus')).toHaveCount(1, { timeout: 1_000 });
    });
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { level: 2, name: /Dhanna Ram|Hari Singh|Bhanwari Devi/ }),
    ).toBeFocused();

    // ? shows the keys.
    await press(page, '?', async () => {
      await expect(page.getByText('Log a call', { exact: true })).toBeVisible({ timeout: 1_000 });
    });
    await page.keyboard.press('?');
    await expect(page.getByText('Log a call', { exact: true })).toBeHidden();

    // / finds the lead by name, as on the calling screen.
    const search = page.getByRole('searchbox', { name: /Find a lead/ });
    await press(page, '/', async () => {
      await expect(search).toBeFocused({ timeout: 1_000 });
    });
    await page.keyboard.type(name('work'));
    await page.keyboard.press('Enter');
    const hit = page.getByRole('list', { name: 'Leads found' }).getByRole('button').first();
    await expect(hit).toContainText(name('work'));
    await hit.focus();
    await page.keyboard.press('Enter');
    await expect(heading(page, 'work')).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Calls', selected: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'converting-board', {
      mask: [page.getByRole('region', { name: 'Recent activity' })],
    });

    // The sizing: S opens it on the rooftop tab; the figures are typed and Enter saves.
    await press(page, 's', async () => {
      await expect(page.getByLabel('Units used a month (kWh)')).toBeVisible({ timeout: 1_000 });
    });
    await expect(page.getByRole('tab', { name: 'Sizing', selected: true })).toBeVisible();
    await expect(page.getByLabel('Units used a month (kWh)')).toBeFocused({ timeout: 10_000 });
    await page.getByLabel('Units used a month (kWh)').fill('300');
    await page.getByLabel('Shade-free roof area (m²)').fill('40');
    await page.getByLabel('Sanctioned load (kW)').fill('5');
    await page.keyboard.press('Enter');
    await toast(page, 'Sizing saved.');
    // The list follows: the sizing is no longer asked for, and the card and summary show the size.
    await expect(rows(page).filter({ hasText: 'Sizing needed before a quote' })).toHaveCount(0);
    await expect(card(page, 'work')).toContainText('kWp');

    // The quote: Q opens the builder of the lead in place; nothing leaves the screen.
    await press(page, 'q', async () => {
      await expect(page.getByLabel('Item or kit')).toBeVisible({ timeout: 1_000 });
    });
    await expect(page.getByRole('tab', { name: 'Quote', selected: true })).toBeVisible();
    await page.getByLabel('Item or kit').selectOption({ label: CONVERTING_ITEM.option });
    await page.getByLabel('Quantity').fill('5');
    await page.getByRole('button', { name: 'Work out the quote' }).click();
    const preview = page.getByRole('region', { name: 'The quote as it will be made' });
    // Five modules at ₹12,000 with 12% GST: ₹60,000 and ₹7,200 of tax.
    await expect(preview.getByText('₹67,200.00').filter({ visible: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Make the quote' }).click();
    const made = page.getByRole('status').filter({ hasText: /^Quote .+ is made\./ });
    await expect(made).toBeVisible({ timeout: 60_000 });
    await expect(made.getByRole('link', { name: 'Open quote' })).toBeVisible();
    await expect(page).toHaveURL(/\/converting$/);
    await expect(card(page, 'work')).toContainText('Not sent yet');
    // A quote with days left is not about to run out: the list is the three rows left, the call
    // back of this lead among them, whatever the hour.
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).filter({ hasText: name('work') })).toHaveCount(1);
    await expectNoAxeViolations(page);
    // The floating notice of the quote is gone before the picture: on a phone it lies over the
    // board, and whether it is still there when the picture is taken depends on the runner's speed.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    // The quote's number is the next of its company's series, which the quote journeys running
    // beside this one also draw from, so it differs from run to run.
    await snap(page, 'converting-quote', {
      mask: [
        page.getByRole('region', { name: 'Recent activity' }),
        page.getByText(/\/Q\/\d{4}-\d{2}\/\d+/),
      ],
    });

    // The call, last. Calls may be saved and numbers shown only from 9 AM to 9 PM in India (TRAI),
    // so the clocks are set to each side of those hours in turn, whatever the wall clock is
    // (e2e/support/clock.ts). Outside them, D keeps the number hidden and says why.
    await setClocks(context, callingHours('outside'));
    await page.keyboard.press('d');
    await expect(page.getByText(HOURS_SENTENCE)).toBeVisible();
    await expect(page.getByText('Number to dial', { exact: true })).toHaveCount(0);

    // Inside them, D shows the number and C sets the callback, with the time asked for in a dialog.
    await setClocks(context, callingHours('inside'));
    await page.keyboard.press('d');
    await expect(page.getByText('Number to dial', { exact: true })).toBeVisible();
    await page.keyboard.press('c');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'When should we call back?' })).toBeVisible();
    await expect(dialog.getByLabel('Call back at')).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await toast(page, /^Call saved\. Call back /);
    // The callback that was due is done and the new one is for tomorrow, so its row is gone.
    await expect(rows(page).filter({ hasText: 'Call back due' })).toHaveCount(0);
    await expect(rows(page)).toHaveCount(2);

    // N opens the first row of the list, the quote about to run out, at its quote; each row opens
    // its lead at the part it is about.
    await press(page, 'n', async () => {
      await expect(heading(page, 'expiring')).toBeFocused({ timeout: 1_000 });
    });
    await expect(page.getByRole('tab', { name: 'Quote', selected: true })).toBeVisible();
    await rows(page).filter({ hasText: 'Order held for credit since' }).getByRole('button').click();
    await expect(heading(page, 'held')).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Order', selected: true })).toBeVisible();
    await expect(page.getByText(/The credit check is holding order /)).toBeVisible();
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

  test('opens the leads of a person of the team', async ({ page }) => {
    await page.goto('/converting?view=team');
    await expect(page.getByRole('heading', { name: 'Converting', level: 1 })).toBeVisible();
    const list = page.getByRole('list', { name: 'People of your team' });
    await expect(list.getByText('Kishan Verma')).toBeVisible();
    await expectNoAxeViolations(page);
    await list.getByRole('link', { name: "Open Kishan Verma's leads" }).click();
    await expect(
      page.getByRole('heading', { name: "Kishan Verma's leads", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your leads' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to my team' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

// A call placed from the screen stays with its own lead through a change of tab and of lead, while it
// runs and once it has ended, and a save on one lead keeps another lead's call (T3 re-check 12, the
// review of p2-fixes, L1). Company 1's Lead Converter, whose company has calling numbers, on two leads
// she adds (the simulated provider places the call; nothing rings).
test.describe('converting: a dialled call as a Lead Converter of company 1', () => {
  test.use(signedInAs('converter'));
  // One after another: the calls are one person's, and a second dial while one still rings is
  // refused (`dial_in_progress`).
  test.describe.configure({ mode: 'default' });

  /** A mobile number no earlier run used, typed the way a caller types it. */
  const freshMobile = (): string => {
    const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  };

  async function addLead(page: Page, first: string): Promise<string> {
    const lead = `${first} ${String(Date.now()).slice(-6)}`;
    await page.goto('/leads/new');
    await page.getByLabel('Customer name').fill(lead);
    await page.getByLabel('Mobile number').fill(freshMobile());
    await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
    await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
    await page.getByRole('button', { name: 'Save lead' }).click();
    await expect(page.getByText(`Lead saved for ${lead}.`)).toBeVisible({ timeout: 30_000 });
    return lead;
  }

  /** Asks for a lead through the search, without waiting for it to open. */
  async function askFor(page: Page, lead: string): Promise<void> {
    const search = page.getByRole('searchbox', { name: /Find a lead/ });
    await press(page, '/', async () => {
      await expect(search).toBeFocused({ timeout: 1_000 });
    });
    await search.fill(lead);
    await page.keyboard.press('Enter');
    const hit = page.getByRole('list', { name: 'Leads found' }).getByRole('button').first();
    await expect(hit).toContainText(lead);
    await hit.focus();
    await page.keyboard.press('Enter');
  }

  async function openLead(page: Page, lead: string): Promise<void> {
    await askFor(page, lead);
    await expect(page.getByRole('heading', { name: lead, level: 2 })).toBeFocused();
  }

  /** Her own phone for calls (the same number each run). */
  async function ownPhone(page: Page): Promise<void> {
    await page.goto('/settings/profile');
    const section = page.locator('#dial-phone');
    const field = section.getByLabel('Your phone number');
    await expect(field).toBeVisible();
    await hydrated(field);
    // A number saved by an earlier journey is no change, and nothing is sent for it.
    if ((await field.inputValue()) === '+91 98000 00192') return;
    await field.fill('98000 00192');
    await section.getByRole('button', { name: 'Save numbers' }).click();
    await expect(page.getByText('Your phone for calls is saved.')).toBeVisible({ timeout: 30_000 });
  }

  test('keeps a call with its lead, live and ended, through other tabs and leads, and saves it there', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(240_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page);
    const other = await addLead(page, 'Gopal Ram Meena');
    const dialledLead = await addLead(page, 'Santosh Devi Yadav');
    await page.goto('/converting');
    await expect(page.getByRole('heading', { name: 'Converting', level: 1 })).toBeVisible();
    await openLead(page, dialledLead);
    const bar = page.getByRole('region', { name: 'Call from the screen' });
    const callButton = bar.getByRole('button', { name: /^Call/ });
    const status = bar.getByRole('status');
    const live = /Placing the call|Ringing|On the line/;
    const tab = async (name: string) => {
      await page.getByRole('tab', { name, exact: true }).click();
      await expect(page.getByRole('tab', { name, exact: true, selected: true })).toBeVisible();
    };
    await callButton.click();
    await expect(status).toContainText(live);
    // The page's timers stop, so the bar does not read the call again: it stays live for as long as
    // the next steps take, however slow the machine.
    await context.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await expect(status).toContainText(live);
    await tab('Sizing');
    await expect(status).toContainText(live);
    await tab('Quote');
    await expect(status).toContainText(live);
    await openLead(page, other);
    await expect(callButton).toBeEnabled();
    await expect(status).toHaveCount(0);
    await openLead(page, dialledLead);
    await expect(status).toContainText(live);
    await expect(callButton).toBeDisabled();
    await context.clock.resume();

    // The bar reads the call again and sees it end; the ended call outlives another tab too.
    const ended = bar.getByText('The call has ended. Choose its result to save it.');
    await expect(ended).toBeVisible({ timeout: 30_000 });
    await tab('Sizing');
    await expect(ended).toBeVisible();
    await expectNoAxeViolations(page);

    // Another lead, its call dialled by hand and saved, before this one is saved.
    await openLead(page, other);
    await expect(ended).toHaveCount(0);
    await press(page, 'd', async () => {
      await expect(page.getByText('Number to dial', { exact: true })).toBeVisible({
        timeout: 1_000,
      });
    });
    await page.keyboard.press('3');
    await expect(
      page.getByRole('region', { name: 'Recent activity' }).getByText('Call result: Not reachable'),
    ).toBeVisible();

    const otherCustomer = await page
      .getByRole('link', { name: 'Open customer' })
      .getAttribute('href');

    // Back on the dialled lead, its call still waits for its outcome, and saves as itself.
    await openLead(page, dialledLead);
    await expect(ended).toBeVisible();
    const activity = page.getByRole('region', { name: 'Recent activity' });
    await expect(activity).toBeVisible();
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(0);
    await page.keyboard.press('3');
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(1);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    // The bar starts afresh: the saved call is not shown, nor sent with the next outcome.
    await expect(ended).toHaveCount(0);
    await expect(status).toHaveCount(0);
    const customer = await page.getByRole('link', { name: 'Open customer' }).getAttribute('href');

    // The log names the placed call: an Executive finds its recording on the dialled lead's customer
    // (the simulated provider records every call) and none on the other's.
    const executive = await browser.newContext({
      storageState: signedInAs('executive').storageState,
    });
    try {
      const own = await executive.newPage();
      await own.goto(customer ?? '/customers');
      await expect(own.getByRole('button', { name: 'Play recording' })).toHaveCount(1);
      await own.goto(otherCustomer ?? '/customers');
      await expect(own.getByText('Call result: Not reachable')).toHaveCount(1);
      await expect(own.getByRole('button', { name: 'Play recording' })).toHaveCount(0);
    } finally {
      await executive.close();
    }
    await expectNoAxeViolations(page);
  });

  /** Places a call on the open lead: again when her last call, from another run, still rings. */
  async function placeCall(page: Page): Promise<void> {
    const bar = page.getByRole('region', { name: 'Call from the screen' });
    await expect(async () => {
      await bar.getByRole('button', { name: /^Call/ }).click({ timeout: 2_000 });
      await expect(bar.getByRole('status')).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }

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
    await expect(page.getByRole('heading', { name: 'Converting', level: 1 })).toBeVisible();
    const sends = await heldSends(page, '/converting');
    const heading = (lead: string) => page.getByRole('heading', { name: lead, level: 2 });
    const outcome = page
      .getByRole('region', { name: 'How did the call go?' })
      .getByRole('button', { name: 'Not reachable' });
    const activity = page.getByRole('region', { name: 'Recent activity' });
    const numberShown = page.getByText('Number to dial', { exact: true });

    // The second lead's load is slow: the first stays on the page, and neither an outcome key nor
    // Dial does anything on it.
    await openLead(page, first);
    await expect(outcome).toBeEnabled();
    sends.holdOtherLeads();
    await askFor(page, second);
    await sends.held();
    await expect(heading(first)).toBeVisible();
    await expect(outcome).toBeDisabled();
    await page.keyboard.press('3');
    await page.keyboard.press('d');
    await sends.release();
    await expect(heading(second)).toBeFocused();
    // The keys work again. What the page sends goes one after another, so an outcome pressed on
    // the first lead would have been sent before this number.
    await press(page, 'd', async () => {
      await expect(numberShown).toBeVisible({ timeout: 1_000 });
    });
    expect(sends.outcomes()).toEqual([]);
    // One lead's number was asked for: the second's, and not the first's while it was being left.
    expect(await sends.numbers()).toHaveLength(1);

    // Two leads asked for one after the other: only the last one opens.
    const opened: string[] = [];
    await page.exposeFunction('noteOpened', (lead: string) => opened.push(lead));
    await page.evaluate(() => {
      const note = (window as unknown as { noteOpened: (lead: string) => void }).noteOpened;
      new MutationObserver(() => {
        note(document.getElementById('converting-lead')?.textContent ?? '');
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const cards = page.getByRole('region', { name: 'Your leads' });
    sends.holdOtherLeads();
    await cards.getByRole('button', { name: new RegExp(first) }).click();
    await sends.held();
    await cards.getByRole('button', { name: new RegExp(third) }).click();
    await sends.release();
    await expect(heading(third)).toBeFocused();
    expect(opened.filter((lead) => lead.includes(first))).toEqual([]);

    // A lead that does not load frees the keys, and the outcome is the open lead's.
    await expect(outcome).toBeEnabled();
    sends.holdOtherLeads();
    await cards.getByRole('button', { name: new RegExp(first) }).click();
    await sends.held();
    await expect(outcome).toBeDisabled();
    await sends.drop();
    await expect(outcome).toBeEnabled();
    await expect(heading(third)).toBeVisible();
    await page.keyboard.press('3');
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(1);
    await expect(heading(third)).toBeVisible();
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
    await ownPhone(page);
    const first = await addLead(page, 'Radha Kishan Mali');
    const second = await addLead(page, 'Parvati Devi Jat');
    await page.goto('/converting');
    await expect(page.getByRole('heading', { name: 'Converting', level: 1 })).toBeVisible();
    const sends = await heldSends(page, '/converting');
    const bar = page.getByRole('region', { name: 'Call from the screen' });
    const status = bar.getByRole('status');
    const ended = bar.getByText('The call has ended. Choose its result to save it.');
    const outcome = page
      .getByRole('region', { name: 'How did the call go?' })
      .getByRole('button', { name: 'Not reachable' });
    const activity = page.getByRole('region', { name: 'Recent activity' });
    const customer = () => page.getByRole('link', { name: 'Open customer' }).getAttribute('href');

    // A call on each lead, neither saved.
    await openLead(page, first);
    await placeCall(page);
    await expect(ended).toBeVisible({ timeout: 30_000 });
    await openLead(page, second);
    await expect(status).toHaveCount(0);
    await placeCall(page);
    await expect(ended).toBeVisible({ timeout: 30_000 });

    // Back on the first, its own call still waits. Its save is slow, and she calls again at once.
    await openLead(page, first);
    const firstCustomer = await customer();
    await expect(ended).toBeVisible();
    await expect(outcome).toBeEnabled();
    sends.holdOutcomes();
    await page.keyboard.press('3');
    await sends.held();
    await bar.getByRole('button', { name: /^Call/ }).click();
    await sends.release();
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(1);
    // The bar shows what came of the second press: the new call, or that the last one still rings
    // (another run's call of the same person).
    await expect(status.or(bar.getByRole('alert')).first()).toBeVisible();
    if ((await status.count()) === 0) await placeCall(page);
    await expect(ended).toBeVisible({ timeout: 30_000 });
    await expect(outcome).toBeEnabled();
    await page.keyboard.press('3');
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(2);
    await expect(status).toHaveCount(0);

    // The second lead's call outlived both saves, and a saved call does not come back.
    await openLead(page, second);
    const secondCustomer = await customer();
    await expect(ended).toBeVisible();
    await expect(outcome).toBeEnabled();
    await page.keyboard.press('3');
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(1);
    await expect(status).toHaveCount(0);
    await openLead(page, first);
    await expect(status).toHaveCount(0);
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
        await own.goto(href ?? '/customers');
        await expect(own.getByRole('button', { name: 'Play recording' })).toHaveCount(recordings);
      }
    } finally {
      await executive.close();
    }
  });

  // On Calling, where `C` dials. It is here, not in click-to-dial.spec.ts, for her calls run one after
  // another here, and the leads stay off the tele-caller's list, whose weight is measured.
  test('on Calling, keeps each lead’s own dialled call, and rings nobody on the lead being left', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page);
    const first = await addLead(page, 'Bhanwar Lal Suthar');
    const second = await addLead(page, 'Shanti Devi Bishnoi');
    await page.goto('/calling');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
    await openLead(page, first);
    const sends = await heldSends(page, '/calling');
    const bar = page.getByRole('region', { name: 'Call from the screen' });
    const call = bar.getByRole('button', { name: /^Call/ });
    const status = bar.getByRole('status');
    const ended = bar.getByText('The call has ended. Choose its result to save it.');
    const outcome = page
      .getByRole('region', { name: 'How did the call go?' })
      .getByRole('button', { name: 'Not reachable' });
    const activity = page.getByRole('region', { name: 'Recent activity' });

    // A call on each lead, neither saved.
    await expect(call).toBeEnabled();
    await page.keyboard.press('c');
    await expect(ended).toBeVisible({ timeout: 30_000 });
    await openLead(page, second);
    await expect(status).toHaveCount(0);
    await expect(call).toBeEnabled();
    await page.keyboard.press('c');
    await expect(ended).toBeVisible({ timeout: 30_000 });

    // The second's is saved: the bar lets go of that call alone.
    await expect(outcome).toBeEnabled();
    await page.keyboard.press('3');
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(1);
    await expect(status).toHaveCount(0);

    // Back on the first, its own call still waits for its outcome, and saves as itself.
    await openLead(page, first);
    await expect(ended).toBeVisible();
    await expect(outcome).toBeEnabled();
    await page.keyboard.press('3');
    await expect(activity.getByText('Call result: Not reachable')).toHaveCount(1);
    await expect(status).toHaveCount(0);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    expect(sends.outcomes()).toHaveLength(2);
    for (const outcome of sends.outcomes()) expect(outcome).toContain('"providerCallId"');

    // While the second is on its way again, C rings nobody.
    await expect(call).toBeEnabled();
    sends.holdOtherLeads();
    await askFor(page, second);
    await sends.held();
    await expect(call).toBeDisabled();
    await page.keyboard.press('c');
    await sends.release();
    await expect(page.getByRole('heading', { name: second, level: 2 })).toBeFocused();
    await expect(call).toBeEnabled();
    await openLead(page, first);
    await expect(call).toBeEnabled();
    await expect(status).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
