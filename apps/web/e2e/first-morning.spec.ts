import type { Browser, Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  showCompany,
  signedOut,
  test,
} from './support/fixtures';
import { ownApp, type OwnApp } from './support/own-app';
import { waitForBotCheck } from './support/sign-in';
import { totpCode } from './support/totp';
import { standInForTurnstile } from './support/turnstile';

// The first morning of the group (docs/runs/phase7/fu-first-morning.md): from the first sign-in of an
// empty company to its first quote sent, its first order bought and its first person at work, by
// following only what the pages say; and the same first quote and first receipt with the demo data.
// Each test has a database and a server of its own (`ownApp`), since nothing can be the first of its
// kind on the journeys' shared database. Every name, price and rate is made up.

test.use(signedOut);
// One after the other: both start the same second server.
test.describe.configure({ mode: 'serial', timeout: 6 * 60_000, retries: 0 });
test.skip(
  () => process.env.E2E_EXTERNAL_APP === '1',
  'the runner in the Linux image has no app of its own to start',
);

const PASSWORD = 'a quiet morning by the station';
const COMPANY = 'Shakti Supreme';
const PUMP = 'Submersible pump 5 HP';

/** The day in India, as the forms take it. */
const today = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' })
    .format(new Date())
    .replaceAll('/', '-');

/** A person at their own browser, on the second app. */
async function visitor(browser: Browser, app: OwnApp): Promise<Page> {
  const context = await browser.newContext({ baseURL: app.address });
  await standInForTurnstile(context);
  // A step that cannot be taken says so at once, not at the end of the whole morning.
  context.setDefaultTimeout(20_000);
  return context.newPage();
}

/** The first sign-in of somebody invited: the password, and an authenticator app where it is asked. */
async function firstSignIn(
  page: Page,
  link: string,
  email: string,
  { secondCheck = false } = {},
): Promise<void> {
  await page.goto(link);
  await page.getByLabel('New password').fill(PASSWORD);
  await page.getByLabel('Type it again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await waitForBotCheck(page);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (!secondCheck) {
    await page.waitForURL('**/home');
    return;
  }
  await page.waitForURL(/\/two-factor/);
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Type the key by hand', { exact: true }).click();
  const key = (await page.locator('[data-setup-key]').textContent()) ?? '';
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('checkbox', { name: /^I have kept these codes/ }).check();
  await page.getByLabel('6-digit code the app shows now').fill(totpCode(key.replaceAll(' ', '')));
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.waitForURL('**/home');
}

/** What comes first, on the person's own Home. */
const list = (page: Page): Locator =>
  page.getByRole('region', { name: /^(What comes first|What your work still needs)/ });

/** Opens the step of these words from the list on Home, as the page offers it. */
async function take(page: Page, step: string): Promise<void> {
  await page.goto('/home');
  await list(page)
    .getByRole('link', { name: new RegExp(`^(Open: )?${step}$`) })
    .click();
  await expect(page).not.toHaveURL(/\/home$/);
}

/** The list no longer holds the step: its command would go through now. */
async function done(page: Page, step: string): Promise<void> {
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Companies this month' })).toBeVisible();
  await expect(page.getByRole('main').getByText(step, { exact: true })).toHaveCount(0);
}

/** The form or the question that is open. */
const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** Sizes the pump of the lead that is open in Converting, and makes and sends its quote. */
async function firstQuote(page: Page, customer: string, pump: RegExp): Promise<void> {
  await page.goto('/converting');
  await page
    .getByRole('main')
    .getByRole('button', { name: new RegExp(`^${customer}`) })
    .last()
    .click();
  await page.getByRole('tab', { name: 'Sizing' }).click();
  for (const [label, value] of [
    ['Water level at rest, below ground (m)', '30'],
    ['Drop in water level while pumping (m)', '5'],
    ['Outlet height above ground (m)', '2'],
    ['Pipe length, pump to outlet (m)', '50'],
    ['Pipe inside width (mm)', '65'],
    ['Water needed (litres an hour)', '14000'],
  ] as const) {
    await page.getByLabel(label).fill(value);
  }
  const choice = page.getByLabel('Pump to check');
  await choice.selectOption(
    (await choice.getByRole('option', { name: pump }).getAttribute('value')) ?? '',
  );
  await page.getByRole('button', { name: 'Work out size' }).click();
  await expect(page.getByText('Within limits').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Quote' }).click();
  const item = page.getByLabel('Item or kit');
  await item.selectOption(
    (await item.getByRole('option', { name: pump }).getAttribute('value')) ?? '',
  );
  await page.getByRole('button', { name: 'Work out the quote' }).click();
  await page.getByRole('button', { name: 'Make the quote' }).click();
  await page.getByRole('link', { name: 'Open quote' }).click();
  await page.getByRole('button', { name: 'Send the quote' }).click();
  await dialog(page).getByText('I gave the customer the document').click();
  await dialog(page).getByRole('button', { name: 'Record as sent' }).click();
  await expect(page.getByRole('main').getByText('Sent', { exact: true }).first()).toBeVisible();
}

/** Drafts, approves and sends a purchase order of five pieces from the vendor's own page. */
async function firstOrder(page: Page, item: RegExp, hub: string): Promise<void> {
  await page.getByRole('link', { name: 'New purchase order' }).click();
  await page.getByRole('main').getByText(COMPANY, { exact: true }).first().click();
  // The one hub there is stands chosen.
  await expect(page.getByLabel('Deliver to')).toHaveText(new RegExp(hub));
  await page.getByRole('combobox', { name: 'Add an item' }).fill('5 HP');
  await page.getByRole('listbox').getByRole('option', { name: item }).first().click();
  await page.getByLabel('Quantity').fill('5');
  await page.getByLabel('Rate before GST').fill('30000');
  await page.getByRole('button', { name: 'Save the draft' }).click();
  await page.getByRole('button', { name: /^Approve ₹/ }).click();
  await dialog(page).getByRole('button', { name: 'Approve the order' }).click();
  await page.getByRole('button', { name: 'Mark as sent', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByRole('link', { name: 'Receive the goods' })).toBeVisible();
}

test.describe('an empty company', () => {
  let app: OwnApp;
  test.beforeAll(async ({ baseURL }) => {
    app = await ownApp('first_morning', 'kavita@example.com', baseURL ?? '');
  });
  test.afterAll(() => app.stop());

  test('the first sign-in reads what comes first, who does it and the way there', async ({
    browser,
  }) => {
    const page = await visitor(browser, app);
    await firstSignIn(page, app.link, 'kavita@example.com', { secondCheck: true });
    const first = list(page);
    await expect(first).toContainText('What comes first');
    await expect(page.getByText('Nothing waits for you right now')).toHaveCount(0);
    // The first two stand open with their button, the others on one line each.
    await expect(first.getByRole('link', { name: /^Open: / })).toHaveCount(2);
    await expect(first.getByRole('listitem')).toHaveText([
      /^Fill in the companies’ details/,
      /^Set the GST rates/,
      /^Invite the people/,
      /^Add the items you sell/,
      /^Approve a price list/,
      /^Add a hub/,
      /^Add a vendor/,
      /^Start the staff list/,
      /^Connect where leads come from/,
    ]);
    await expect(first).toContainText('Shakti Motor Pumps, Agro Solar Hub and 1 more');
    await expectNoAxeViolations(page);
    // One project walks on from here.
    if (projectName() !== 'desktop-light') return;

    await test.step('the company’s details', async () => {
      await take(page, 'Fill in the companies’ details');
      await page.getByRole('link', { name: 'Add them' }).click();
      await page.getByLabel('Address line 1', { exact: true }).fill('12 Station Road');
      await page.getByLabel('Town or city', { exact: true }).fill('Jaipur');
      await page.getByLabel('PIN code', { exact: true }).fill('302001');
      await page.getByLabel('GSTIN', { exact: true }).fill('08ABCDE1234F1Z0');
      await page.getByRole('button', { name: 'Save changes' }).click();
      await page.getByRole('button', { name: 'Add it' }).click();
      const bank = dialog(page);
      await bank.getByLabel('Bank', { exact: true }).fill('State Bank of India');
      await bank.getByLabel('Account number').fill('1234 5678 9012');
      await bank.getByLabel('IFSC').fill('SBIN0001234');
      await bank.getByLabel('Branch').fill('Jaipur main');
      await bank.getByRole('button', { name: 'Save bank account' }).click();
      await expect(bank).toHaveCount(0);
      // The line stays for the others, and no longer names this company.
      await page.goto('/home');
      await expect(list(page).getByRole('listitem').first()).toContainText(
        'Missing for Shakti Motor Pumps, Agro Solar Hub and RCREF: address, GST number and bank account.',
      );
    });

    await test.step('the GST rates and the split', async () => {
      await take(page, 'Set the GST rates');
      await page.getByRole('button', { name: 'Add a rate' }).click();
      const rate = dialog(page);
      await rate.getByLabel('HSN code', { exact: true }).fill('84137010');
      await rate.getByLabel('GST rate in per cent').fill('10');
      await rate.getByLabel('Applies from').fill(today());
      await rate.getByRole('button', { name: 'Save rate' }).click();
      await expect(rate).toHaveCount(0);
      await page.goto('/home');
      await expect(list(page)).toContainText('No split of goods and services is set for');
      await take(page, 'Set the GST rates');
      await page.getByRole('link', { name: 'Solar split' }).click();
      for (const work of ['Home rooftop solar', 'Commercial solar projects']) {
        await page.getByRole('button', { name: 'Add a split' }).click();
        const split = dialog(page);
        // Pumps and dealers' goods are taxed item by item, so no split is offered for them.
        await expect(split.getByLabel('Business line').getByRole('option')).toHaveText([
          'Home rooftop solar',
          'Commercial solar projects',
        ]);
        await split.getByLabel('Business line').selectOption({ label: work });
        for (const [box, value] of [
          ['Goods share in per cent', '50'],
          ['Services share in per cent', '50'],
          ['GST on goods in per cent', '10'],
          ['GST on services in per cent', '10'],
          ['Applies from', today()],
        ] as const) {
          await split.getByLabel(box).fill(value);
        }
        await split.getByRole('button', { name: 'Save split' }).click();
        await expect(split).toHaveCount(0);
      }
      await done(page, 'Set the GST rates');
    });

    await test.step('the first person, in a team', async () => {
      await page.goto('/admin/teams');
      await page.getByRole('button', { name: 'Add a team' }).first().click();
      await dialog(page).getByLabel('Team name').fill('Jaipur sales');
      await dialog(page).getByRole('button', { name: 'Add the team' }).click();
      await expect(dialog(page)).toHaveCount(0);
      await take(page, 'Invite the people');
      await page.getByRole('link', { name: 'Invite a person' }).click();
      await page.getByLabel('Full name').fill('Priya Sharma');
      await page.getByLabel('Work email').fill('priya@example.com');
      await page
        .getByLabel(COMPANY, { exact: true })
        .selectOption({ label: 'Tele-Caller (Lead Calling)' });
      await page.getByLabel(`Team in ${COMPANY}`).selectOption({ label: 'Jaipur sales' });
      await page.getByRole('button', { name: 'Send invitation' }).click();
      await page.waitForURL(/\/admin\/users/);
    });
    const converter = await visitor(browser, app);
    await firstSignIn(converter, await app.linkFor('priya@example.com'), 'priya@example.com');
    await test.step('the converter reads what her work still needs, and whom to ask', async () => {
      await expect(list(converter)).toContainText('Qualified leads do not come to you');
      await expect(list(converter)).toContainText('Ask your Sales Team Lead.');
      await expect(list(converter)).toContainText('No item is on sale yet');
      await expect(list(converter)).toContainText('You are not on the staff list');
      await expect(list(converter).getByRole('link')).toHaveCount(0);
      await expectNoAxeViolations(converter);
    });

    await test.step('the first item, its price and its curve', async () => {
      await take(page, 'Add the items you sell');
      await page.getByLabel('Item name').fill(PUMP);
      await page.getByLabel('Item code').fill('SP-5HP');
      await page.getByLabel('Category').selectOption({ label: 'Pump' });
      await page.getByLabel('Power in HP').fill('5');
      await page.getByLabel('Power in kW').fill('3.7');
      await page.getByLabel('Phase').selectOption({ label: 'Three phase' });
      await page.getByLabel('Pump type').selectOption({ label: 'Submersible' });
      await page.getByLabel('Outlet size in mm').fill('65');
      await page.getByLabel('Highest head in metres').fill('90');
      await page.getByLabel('HSN code').fill('84137010');
      await page.getByRole('button', { name: 'Save item' }).click();
      await expect(page.getByRole('heading', { level: 1, name: PUMP })).toBeVisible();

      await take(page, 'Approve a price list');
      await page.getByRole('button', { name: 'Start a new price list' }).first().click();
      const start = dialog(page);
      await start.getByLabel('Price tier').selectOption({ label: 'Retail' });
      await start.getByLabel('Company').selectOption({ label: 'All companies' });
      await start.getByRole('button', { name: 'Start list' }).click();
      const price = page.getByLabel(`New price of ${PUMP}`).filter({ visible: true });
      await price.fill('42000');
      await price.press('Enter');
      await expect(page.getByRole('main').getByText('First price').first()).toBeVisible();
      await page.getByRole('button', { name: 'Approve the list' }).click();
      await dialog(page).getByRole('button', { name: 'Approve the list' }).click();
      await expect(dialog(page)).toHaveCount(0);
      await done(page, 'Approve a price list');

      await take(page, 'Give a pump its curve');
      await page.getByRole('button', { name: 'Add the curve' }).click();
      const curve = dialog(page);
      for (const [box, value] of [
        ['Point 1: Flow in litres an hour', '6000'],
        ['Point 1: Head in metres', '80'],
        ['Point 2: Flow in litres an hour', '20000'],
        ['Point 2: Head in metres', '20'],
      ] as const) {
        await curve.getByLabel(box).fill(value);
      }
      await curve.getByRole('button', { name: 'Save curve' }).click();
      await expect(curve).toHaveCount(0);
      await done(page, 'Give a pump its curve');
    });

    await test.step('a hub and a vendor', async () => {
      // Until there is a hub, the order's form says why it has nothing to choose, and who adds one.
      await page.goto('/procurement/orders/new');
      await expect(
        page.getByText('No hub is set up yet, so nothing can be delivered.'),
      ).toBeVisible();
      await take(page, 'Add a hub');
      await page.getByRole('button', { name: 'Add hub' }).click();
      const hub = dialog(page);
      await hub.getByLabel('Code', { exact: true }).fill('JPR');
      await hub.getByLabel('Name', { exact: true }).fill('Jaipur godown');
      await hub.getByLabel('Address').fill('Sikar Road, Jaipur');
      await hub.getByLabel('State code').fill('08');
      await hub.getByLabel('PIN code', { exact: true }).fill('302013');
      await hub.getByRole('button', { name: 'Save hub' }).click();
      await expect(hub).toHaveCount(0);
      await done(page, 'Add a hub');
      await take(page, 'Add a vendor');
      await expect(page.getByText('No suppliers yet')).toBeVisible();
      await page.getByRole('button', { name: 'Add a vendor' }).first().click();
      await dialog(page).getByLabel('Vendor name').fill('Jaipur Pump Works');
      await dialog(page).getByRole('button', { name: 'Save vendor' }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Jaipur Pump Works' }),
      ).toBeVisible();
    });

    await test.step('the staff list: a shift, a kind of leave, the first person', async () => {
      await take(page, 'Start the staff list');
      await expect(page).toHaveURL(/\/hr\/shifts$/);
      await page.getByRole('button', { name: 'Add a shift' }).first().click();
      await page.getByLabel('For', { exact: true }).selectOption({ label: 'All companies' });
      await page.getByLabel('Name', { exact: true }).fill('Day shift');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('main').getByText('Day shift').first()).toBeVisible();
      await take(page, 'Start the staff list');
      await expect(page).toHaveURL(/\/hr\/leave-types$/);
      await page.getByRole('button', { name: 'Add a kind of leave' }).first().click();
      await page.getByLabel('For', { exact: true }).selectOption({ label: 'All companies' });
      await page.getByLabel('Name', { exact: true }).fill('Casual leave');
      await page.getByRole('radio', { name: 'Paid', exact: true }).check();
      await page.getByLabel('Days a year').fill('6');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('main').getByText('Casual leave').first()).toBeVisible();
      await take(page, 'Start the staff list');
      await expect(page).toHaveURL(/\/hr\/people$/);
      await page.getByRole('button', { name: 'Add a person' }).first().click();
      const person = dialog(page);
      await expect(person.getByLabel('Company').getByRole('option', { selected: true })).toHaveText(
        COMPANY,
      );
      await person.getByLabel('Name', { exact: true }).fill('Priya Sharma');
      await person.getByLabel('Their sign-in').selectOption({ label: 'Priya Sharma' });
      await person.getByLabel('Shift').selectOption({ label: 'Day shift' });
      await person.getByLabel('Joined on').fill(today());
      await person.getByRole('button', { name: 'Save' }).click();
      await expect(person).toHaveCount(0);
    });

    await test.step('the first person at work', async () => {
      await converter.goto('/home');
      await expect(converter.getByText('You are not on the staff list')).toHaveCount(0);
      await converter.goto('/my-work/leave');
      // Kinds of leave are there, and no days of hers: that is what it says.
      await expect(
        converter.getByText('HR has not given you days in this company yet.'),
      ).toBeVisible();
      await expect(converter.getByRole('link', { name: 'Ask for leave' })).toBeVisible();
    });

    await test.step('both switches of the first converter', async () => {
      await converter.goto('/home');
      await converter.getByRole('button', { name: /^Turn it on: / }).click();
      await expect(converter.getByText('“Taking new leads” is off for you.')).toHaveCount(0);
      await expect(list(converter)).toContainText('You are not set to take qualified leads.');
      await take(page, 'Choose who takes qualified leads');
      await expect(page).toHaveURL(/\/converters/);
      // The same on the person's own page, where the one switch stands beside the other.
      await page.goto('/admin/users');
      await page
        .getByRole('link', { name: /Priya Sharma/ })
        .first()
        .click();
      await expect(page.getByText(/“Taking new leads” is on\./)).toBeVisible();
      const takes = page.getByRole('switch', { name: `Takes qualified leads, ${COMPANY}` });
      await page.getByText(`Takes qualified leads, ${COMPANY}`).click();
      await expect(takes).toBeChecked();
      await done(page, 'Choose who takes qualified leads');
      await converter.goto('/home');
      await expect(converter.getByText('Nothing waits for you right now.')).toBeVisible();
      await expect(list(converter)).toHaveCount(0);
    });

    await test.step('the first quote is sent', async () => {
      await converter.goto('/leads/new');
      await converter.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
      await converter.getByLabel('Customer name').fill('Ramesh Kumar');
      await converter.getByLabel('Mobile number').fill('9829012345');
      await converter.getByLabel('Type of customer').selectOption({ label: 'Farm' });
      await converter.getByLabel('Village or town').fill('Chomu');
      await converter.getByLabel('Kind of site').selectOption({ label: 'Borewell' });
      await converter.getByRole('button', { name: 'Save lead' }).click();
      await converter.waitForURL(/\/leads$/);
      // The one thing left is the customer's own price tier: the quote says so, and who sets it.
      await converter.goto('/converting');
      await converter
        .getByRole('main')
        .getByRole('button', { name: /^Ramesh Kumar/ })
        .click();
      await converter.getByRole('button', { name: /8 Qualified/ }).click();
      await converter.getByRole('tab', { name: 'Quote' }).click();
      await expect(
        converter
          .getByText('Ask an Executive to set it on the customer’s page.')
          .or(converter.getByText("Ask an Executive to set it on the customer's page.")),
      ).toBeVisible();
      await page.goto('/customers');
      await page.getByRole('link', { name: 'Ramesh Kumar' }).first().click();
      await page.getByRole('button', { name: 'Set price tier' }).click();
      await dialog(page).getByLabel('Price tier').selectOption({ label: 'Retail price' });
      await dialog(page).getByRole('button', { name: 'Save the tier' }).click();
      await expect(dialog(page)).toHaveCount(0);
      await firstQuote(converter, 'Ramesh Kumar', /Submersible pump 5 HP/);
    });

    await test.step('the first order is bought', async () => {
      await page.goto('/procurement/vendors');
      await page.getByRole('link', { name: 'Jaipur Pump Works' }).first().click();
      await page.getByRole('button', { name: 'Add an item' }).click();
      await dialog(page).getByRole('combobox', { name: 'Item' }).fill('pump');
      await page.getByRole('listbox').getByRole('option', { name: /5 HP/ }).click();
      await dialog(page).getByRole('button', { name: 'Save item' }).click();
      await expect(dialog(page)).toHaveCount(0);
      await firstOrder(page, /5 HP/, 'Jaipur godown');
    });

    await test.step('one company set up through and through has no list any more', async () => {
      await page.goto('/home');
      await showCompany(page, COMPANY);
      await expect(list(page).getByRole('listitem')).toHaveText([/^Connect where leads come from/]);
    });
  });
});

test.describe('with the demo data', () => {
  test.skip(
    ({ colorScheme, isMobile }) => colorScheme === 'dark' || isMobile === true,
    'one project walks through it',
  );
  let app: OwnApp;
  test.beforeAll(async ({ baseURL }) => {
    app = await ownApp('first_demo', 'kavita@example.com', baseURL ?? '');
  });
  test.afterAll(() => app.stop());

  test('the first quote goes out and the first goods come in', async ({ browser }) => {
    const page = await visitor(browser, app);
    await firstSignIn(page, app.link, 'kavita@example.com', { secondCheck: true });
    // The loader acts as the first Executive, once they have finished signing in.
    const loaded = await app.script('scripts/demo-data.ts', 'load');
    const email = 'demo.tele-caller-lc@example.com';
    const link = loaded
      .split('\n')
      .find((line) => line.includes(email))
      ?.split(/\s+/)
      .at(-1);
    const converter = await visitor(browser, app);
    await firstSignIn(converter, link ?? '', email);
    await app.script('scripts/demo-data.ts', 'load', '--assign');

    await test.step('what is left is the client’s own to give', async () => {
      await page.goto('/home');
      await expect(list(page).getByRole('listitem')).toHaveText([
        /^Fill in the companies’ details/,
        /^Set the GST rates.*No split of goods and services/,
        /^See who has still to sign in/,
        /^Start the staff list/,
        /^Connect where leads come from/,
      ]);
    });

    await test.step('the first quote', async () => {
      await converter.goto('/home');
      // The set has made them a converter; the other switch is their own.
      await expect(list(converter)).toContainText('New leads do not come to you');
      await converter.getByRole('button', { name: /^Turn it on: / }).click();
      await expect(converter.getByText('New leads do not come to you')).toHaveCount(0);
      // Only what needs the split still waits, and that is Accounts' and the CA's to give.
      await expect(list(converter)).toContainText('No split of goods and services is set');
      await firstQuote(converter, 'Bhanwar Lal Jat', /Submersible pump 5 HP/);
    });

    await test.step('the first receipt', async () => {
      await page.goto('/procurement/vendors');
      await page.getByRole('link', { name: 'Pump supplier (demo)' }).first().click();
      await firstOrder(page, /Pump controller 5 HP/, 'Demo hub');
      await page.getByRole('link', { name: 'Receive the goods' }).click();
      await page.getByLabel('How many came').fill('5');
      await page.getByRole('button', { name: 'Save the receipt' }).click();
      await dialog(page).getByRole('button', { name: 'Save the receipt' }).click();
      await expect(page.getByText('All the goods came in')).toBeVisible();
    });

    await test.step('the first day at work', async () => {
      await converter.goto('/my-work/leave');
      await expect(converter.getByText('6 days').first()).toBeVisible();
    });
  });
});
