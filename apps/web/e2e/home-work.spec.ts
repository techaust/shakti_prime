import type { Locator, Page } from '@playwright/test';
import { setClocks } from './support/clock';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { byKeyboard, DAY, fits, fitsWithLargeText, roomForFingers } from './support/home-page';
import { HOME_WORK_JOURNEY as j, seededUsers, type SignedInRole } from './support/users';

// The homes of the work (docs/runs/phase7/vs-home-work.md): a journey a role, on the one working day
// the seed makes in the journeys' company (`e2e/setup/home.ts`, `e2e/setup/home-work.ts`), with the
// clocks at 11:00 of that day. These roles see the whole company, where another journey may add a
// record, so what is counted is held against the list it opens, and the names are the seed's own.

const YEAR = /\b20\d\d\b/;

const main = (page: Page): Locator => page.getByRole('main');
const title = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('heading', { level: 1, name });
const part = (page: Page, name: string): Locator => main(page).getByRole('region', { name });
const line = (page: Page, words: string | RegExp): Locator =>
  main(page).getByRole('listitem').filter({ hasText: words }).filter({ visible: true }).first();
/** A row of one of Home's tables: a row of the table, or on a phone an item of its list. */
const row = (page: Page, table: string, words: string | RegExp): Locator =>
  part(page, table)
    .locator('tbody tr, li')
    .filter({ hasText: words })
    .filter({ visible: true })
    .first();
const day = (page: Page): Locator => page.getByRole('group', { name: DAY });
/** A thing on the day line; its words, time and state are read out together. */
const mark = (page: Page, words: RegExp): Locator =>
  day(page).getByText(words).filter({ visible: true }).first();

async function openHome(page: Page): Promise<void> {
  await setClocks(page.context(), Date.parse(seededUsers().homeAt) - Date.now());
  await page.goto('/home');
  await allHere(page);
}

/** No grey shape is left on the page, and no part of it failed. */
async function allHere(page: Page): Promise<void> {
  await expect(main(page).getByText(/^Loading /)).toHaveCount(0, { timeout: 30_000 });
  await expect(main(page).getByText(/could not be loaded/)).toHaveCount(0);
}

/** The page fits its screen, reads well to a screen reader, and leaves the menu to the menu. */
async function sound(page: Page): Promise<void> {
  await fits(page);
  await expect(main(page).getByRole('heading', { name: 'Where to go' })).toHaveCount(0);
  await expectNoAxeViolations(page);
}

/** On a phone what needs the person stands before the day; on a computer the day comes first. */
async function inOrder(page: Page, first: Locator): Promise<void> {
  const [waits, line] = await Promise.all([first.boundingBox(), day(page).boundingBox()]);
  if (waits === null || line === null) throw new Error('a part is not on the page');
  if (projectName() === 'phone') expect(waits.y).toBeLessThan(line.y);
  else {
    expect(line.y).toBeLessThan(waits.y);
    // Yet what waits begins on the first screen, with its first line in sight.
    expect(waits.y).toBeLessThan(640);
  }
}

/** What a company still lacks: it counts the items with no GST rate, and other journeys add items. */
const stillMissing = (page: Page): Locator =>
  page.getByRole('list', { name: 'What is still missing' });

/** The picture, and then what would change it: large text, a finger and the keyboard. */
async function pictured(page: Page, name: string): Promise<void> {
  await snap(page, name, { mask: [stillMissing(page), page.getByText(YEAR)] });
  await fitsWithLargeText(page);
  if (projectName() === 'phone') await roomForFingers(page);
  // The keyboard goes the way the eye does: down each column, and never back up in it.
  const { parts, backUp } = await byKeyboard(page);
  expect(parts.length).toBeGreaterThan(1);
  expect(backUp).toBe(0);
}

const journey = (role: SignedInRole, says: string, run: (page: Page) => Promise<void>) => {
  test.describe(says, () => {
    test.use(signedInAs(role));
    test('opens on what needs a hand, and each thing opens its records', async ({ page }) => {
      await openHome(page);
      await run(page);
    });
  });
};

journey('homeStore', 'the store manager', async (page) => {
  await expect(title(page, 'The store today')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Add a walk-in' })).toHaveAttribute(
    'href',
    '/leads/walk-in',
  );
  const customers = part(page, 'Your customers');
  await expect(customers).toContainText(`${j.store.late}, Bassi: callback is late`);
  await expect(customers).toContainText(`${j.store.next}, Phagi: call back at 13:00`);
  await expect(customers).toContainText(j.store.quote);
  // A payment is still open on them, which the store may not know: whom to ask, and not what for.
  await expect(line(page, `Goods for ${j.store.collects}`)).toContainText(
    'Cannot leave yet. Accounts sees to it.',
  );
  await inOrder(page, customers);
  await expect(mark(page, new RegExp(j.vendor))).toBeVisible();

  // What is packed says that it may leave, or what holds it; nobody at the counter sends it.
  const collects = row(page, 'Goods going out', j.store.collects);
  await expect(collects).toContainText(/items/);
  await expect(collects).toContainText('Cannot leave yet. Accounts sees to it');
  await expect(collects).not.toContainText(/Ready to leave|payment/i);
  await expect(main(page).getByRole('link', { name: /^Send/ })).toHaveCount(0);
  await expect(part(page, 'Goods coming in')).toContainText('Was due');
  await expect(part(page, 'Goods coming in')).toContainText('Expected today');
  await expect(part(page, 'Running low')).toContainText(/12 of 20/);
  await expect(part(page, 'Stock count')).toContainText('1 of 3 items counted.');
  await sound(page);
  await pictured(page, 'home-store');

  await part(page, 'Stock count')
    .getByRole('link', { name: /^Go on/ })
    .click();
  await expect(page).toHaveURL(/\/inventory\/counts\/[0-9a-f-]+\?company=4$/);
});

journey('homeStores', 'the inventory manager', async (page) => {
  const picks = Number(
    /\d+/.exec((await title(page, /dispatches to pick/).textContent()) ?? '')?.[0],
  );
  expect(picks).toBeGreaterThanOrEqual(4);
  // The oldest is first in the table and behind the main button.
  const oldest = row(page, 'To pick', j.stores.oldest);
  await expect(oldest).toContainText('3');
  const start = main(page).getByRole('link', { name: 'Start picking' });
  await expect(start).toHaveAttribute('href', /^\/inventory\/dispatch\/[0-9a-f-]+/);
  const needs = part(page, 'Needs you');
  await inOrder(page, needs);
  await expect(needs).toContainText('no e-way bill number');
  await expect(needs.getByRole('link', { name: /^Send/ }).first()).toBeVisible();
  await expect(needs).toContainText(/ready to check/);
  await expect(needs).toContainText(/warranty claim/);
  await expect(mark(page, /has none|have none/)).toBeVisible();
  await expect(part(page, 'Running low')).toContainText(/12 of 20/);
  await sound(page);
  await pictured(page, 'home-inventory-manager');

  // The number of late purchase orders is the length of the list its line opens.
  const late = line(page, /purchase orders? (is|are) late|Goods from .* are late/);
  const text = (await late.textContent()) ?? '';
  await late.getByRole('link').click();
  if (/\d+ purchase orders are late/.test(text)) {
    await expect(page).toHaveURL(
      /\/procurement\/orders\?company=4&view=attention&only=late$|only=late/,
    );
  } else {
    await expect(page).toHaveURL(/\/procurement\/orders\/[0-9a-f-]+$/);
  }
});

journey('homeProjects', 'the project manager', async (page) => {
  await expect(title(page, /visits today, \d clash/)).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Book a visit' })).toHaveAttribute(
    'href',
    '/projects/schedule/new?company=4',
  );
  const needs = part(page, 'Needs you');
  await inOrder(page, needs);
  const { engineers } = j.projects;
  const clash = line(page, `${engineers.second} has 2 visits that clash`);
  await expect(clash).toContainText('14:00 to 15:30');
  await expect(clash).toContainText('15:15 to 16:45');
  await expect(needs).toContainText(/no visit/);
  await expect(needs).toContainText(/quality check/);
  await expect(needs).toContainText(/subsidy papers/);
  await expect(needs).toContainText(/not filed/);
  // A lane for each person; one who is away says that and no reason.
  await expect(
    day(page).getByText(engineers.third).filter({ visible: true }).first(),
  ).toBeVisible();
  const away = mark(page, /^Away/);
  await expect(away).toBeVisible();
  // Away the whole day, so on a computer it runs through the whole line.
  if (projectName() !== 'phone') {
    const [from, all] = await Promise.all([
      away.locator('xpath=ancestor::li[1]').boundingBox(),
      day(page).boundingBox(),
    ]);
    expect((from?.width ?? 0) / (all?.width ?? 1)).toBeGreaterThan(0.7);
  }
  await expect(main(page).getByText('A private reason')).toHaveCount(0);
  await expect(row(page, 'Tomorrow', j.projects.tomorrow)).toContainText('10:00 to 11:30');
  await expect(part(page, 'Subsidy, by stage')).toContainText('Portal registration');
  await sound(page);
  await pictured(page, 'home-project-manager');

  await clash.getByRole('link').click();
  await expect(page).toHaveURL(/\/projects\/schedule\?company=4&tab=day&day=/);
});

journey('homeEngineer', 'the field engineer', async (page) => {
  await expect(title(page, 'Installation, Bagru, until 13:10')).toBeVisible();
  const open = main(page).getByRole('link', { name: 'Open this job' });
  await expect(open).toHaveAttribute('href', /^\/projects\/4\//);
  const job = part(page, 'What this job needs');
  await inOrder(page, job);
  await expect(job).toContainText('Done in the field app');
  await expect(job).toContainText('2 points to fill in');
  await expect(job).toContainText('on the way');
  await expect(job.getByRole('link')).toHaveCount(0);
  await expect(mark(page, /Checked in at 09:06/)).toBeVisible();
  if (projectName() === 'phone') await expect(day(page)).toContainText('On now');
  await expect(part(page, 'Next visits')).toContainText('Dudu, Site survey');
  await expect(part(page, 'Your claims')).toContainText('₹860');
  await expect(part(page, 'Your claims')).toContainText('₹420');
  await sound(page);
  await pictured(page, 'home-field-engineer');

  await open.click();
  await expect(main(page).getByText(j.engineer.job).first()).toBeVisible();
});

journey('homeAccounts', 'accounts', async (page) => {
  await expect(title(page, 'Money to settle today')).toBeVisible();
  const needs = part(page, 'Needs you');
  await inOrder(page, needs);
  await expect(needs.getByRole('link', { name: /^Add number/ }).first()).toBeVisible();
  await expect(line(page, /records in Tally have no order/)).toContainText(
    /2 receipts of ₹60,500 are among them/,
  );
  await expect(needs).toContainText('38 records have gone from Tally at once');
  await expect(line(page, /approved claims are not paid yet/)).toContainText('₹2,960 in all.');
  await expect(needs).toContainText(/held for credit/);
  await expect(mark(page, /1 sent/)).toBeVisible();
  await expect(mark(page, /Read until 10:40/)).toBeVisible();
  // The longest late is first, with its order, its last reminder and what is owed.
  await expect(row(page, 'Who to ask first', /₹/)).toContainText(j.accounts.oldest);
  await expect(row(page, 'Who to ask first', j.accounts.oldest)).toContainText('71 days');
  await expect(row(page, 'Dealers over their limit', j.accounts.dealer)).toContainText('₹2,15,000');
  await expect(part(page, 'Month end')).toBeVisible();
  // Payments come from Tally: Home never offers to record one.
  await expect(main(page).getByRole('link', { name: /payment/i })).toHaveCount(0);
  await sound(page);
  await pictured(page, 'home-accounts');

  await row(page, 'Who to ask first', j.accounts.oldest).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/finance\/ageing\/[0-9a-f-]+\?company=4/);
});

journey('homeHr', 'HR', async (page) => {
  await expect(title(page, /answers to give/)).toBeVisible();
  const waits = part(page, 'Waits for you');
  await inOrder(page, waits);
  const asks = line(page, `${j.hr.asks} asked for 2 days of leave`);
  await expect(asks).toContainText('6 days left to take.');
  await expect(asks).toContainText('Nobody else is away then.');
  await expect(line(page, `${j.hr.alsoAsks} asked for 1 day of leave`)).toBeVisible();
  await expect(mark(page, /people/)).toBeVisible();
  await expect(row(page, 'Not in yet', j.hr.notIn)).toContainText('Field Engineer');
  await expect(row(page, 'Not in yet', j.hr.notIn)).toContainText('09:00');
  await expect(part(page, 'Month end')).toBeVisible();
  // Why somebody is away or asks for a correction never stands on Home.
  await expect(main(page).getByText(/I forgot to check out|Home work leave/)).toHaveCount(0);
  await sound(page);
  await pictured(page, 'home-hr');

  await asks.getByRole('link', { name: /^Decide/ }).click();
  await expect(page).toHaveURL(/\/hr\/leave\/[0-9a-f-]+$/);
});
