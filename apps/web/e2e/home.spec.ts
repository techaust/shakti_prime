import type { Locator, Page } from '@playwright/test';
import { setClocks } from './support/clock';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { HOME_JOURNEY, seededUsers } from './support/users';

// Home opens on the day (docs/runs/phase7/vs-home.md): a journey a role, each on the one working day
// the seed makes in the journey's company (`e2e/setup/home.ts`). The clocks stand at 11:00 of that
// day, so the hours, the "days late" and the figures are the same on every run. The caller, the
// converter and the team lead see their own records alone, so their figures are written out here;
// the General Manager and the Executive see the whole company, where another journey may add a
// record in between, so their figures are held against the lists they open.

const lines = (page: Page): Locator => page.getByRole('list', { name: 'What waits for you' });
/**
 * What a company still lacks, on the Home of whoever makes quotes: it counts the items with no GST
 * rate, and other journeys add items.
 */
const stillMissing = (page: Page): Locator =>
  page.getByRole('list', { name: 'What is still missing' });
const line = (page: Page, words: string | RegExp): Locator =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: words }).first();
const title = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('heading', { level: 1, name });
const DAY = 'Today, hour by hour';
const day = (page: Page): Locator => page.getByRole('group', { name: DAY });

/** Opens Home at 11:00 of the seed's day and waits until each part has come. */
async function openHome(page: Page, address = '/home'): Promise<void> {
  await setClocks(page.context(), Date.parse(seededUsers().homeAt) - Date.now());
  await page.goto(address);
  await allHere(page);
}

/** No grey shape is left on the page. */
async function allHere(page: Page): Promise<void> {
  await expect(page.getByRole('main').getByText(/^Loading /)).toHaveCount(0, { timeout: 30_000 });
}

/** The page fits its screen: nothing scrolls sideways. */
async function fits(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

/** So it does with the text at twice its size, where every part still has the room to be read. */
async function fitsWithLargeText(page: Page): Promise<void> {
  const size = (percent: string) =>
    page.evaluate((value) => {
      document.documentElement.style.fontSize = value;
    }, percent);
  await size('200%');
  await fits(page);
  const least = await page
    .getByRole('main')
    .getByRole('region')
    .evaluateAll((parts) =>
      Math.min(...parts.map((p) => p.clientWidth / Math.min(window.innerWidth, 640))),
    );
  // Two columns become one before a part is too narrow for its words.
  expect(least).toBeGreaterThan(0.75);
  await size('');
}

/**
 * The line whose words are `words`, with its number, opens a list of exactly as many records. Read
 * again while another journey changes the company between the two pages.
 */
async function opensAsMany(page: Page, words: RegExp, rows: (page: Page) => Locator) {
  await expect(async () => {
    await openHome(page);
    const text = (await line(page, words).textContent()) ?? '';
    const count = Number(/\d+/.exec(text)?.[0]);
    expect(count).toBeGreaterThan(1);
    await line(page, words).getByRole('link').click();
    await expect(page).not.toHaveURL(/\/home$/);
    await allHere(page);
    await expect(rows(page)).toHaveCount(count, { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
}

/**
 * The parts of Home the Tab key goes through, in order, and how far it ever goes back up within
 * one column: 0 where the keyboard only goes down the page.
 */
async function byKeyboard(page: Page): Promise<{ parts: string[]; backUp: number }> {
  const parts: string[] = [];
  let backUp = 0;
  let last: { x: number; y: number } | undefined;
  await page.getByRole('heading', { level: 1 }).click();
  for (let press = 0; press < 200; press += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const on = document.activeElement;
      // The part itself, not a choice of a period that stands inside it.
      const part = [
        ...document.querySelectorAll('main [role="group"], main section[aria-labelledby]'),
      ].find((p) => p.contains(on));
      if (part === undefined) return null;
      const title = part.getAttribute('aria-labelledby');
      const { x, y } = part.getBoundingClientRect();
      return {
        name:
          part.getAttribute('aria-label') ??
          document.getElementById(title ?? '')?.textContent ??
          '',
        x,
        y: y + window.scrollY,
      };
    });
    if (at === null) {
      if (parts.length > 0) break;
      continue;
    }
    if (parts.at(-1) === at.name) continue;
    if (last !== undefined && Math.abs(last.x - at.x) < 40) {
      backUp = Math.max(backUp, last.y - at.y);
    }
    parts.push(at.name);
    last = { x: at.x, y: at.y };
  }
  return { parts, backUp };
}

const records = (page: Page) => page.getByRole('main').getByRole('listitem');

test.describe('a tele-caller', () => {
  test.use(signedInAs('homeCaller'));

  test('opens on the calls to make now, the day and the target, and each line opens its list', async ({
    page,
  }) => {
    await openHome(page);
    await expect(title(page, '4 calls to make now')).toBeVisible();
    await expect(page.getByRole('main').getByText(HOME_JOURNEY.company)).toBeVisible();
    const start = page.getByRole('main').getByRole('link', { name: 'Start calling' });
    await expect(start).toHaveAttribute('href', '/calling');

    // The day: what was done, what is behind and what comes, each a link to its customer.
    await expect(day(page).getByText('Now 11:00').first()).toBeAttached();
    for (const [who, state] of [
      ['Mangal Ram', 'Done'],
      ['Imran Khan', 'Late'],
      ['Sunita Devi', 'To come'],
    ] as const) {
      const mark = day(page).getByRole('link', { name: new RegExp(`${who}.*${state}`) });
      await expect(mark.filter({ visible: true }).first()).toHaveAttribute(
        'href',
        /^\/customers\/[0-9a-f-]+\?company=4$/,
      );
    }

    await expect(line(page, '3 callbacks are late')).toContainText(
      /Late · Gopal Meena, Kamla Bairwa and 1 more\. The first was due on \d\d-/,
    );
    await expect(line(page, 'Imran Khan waits for a reply')).toBeVisible();
    await expect(line(page, 'Sunita Devi, Chaksu: call back at 12:30')).toBeVisible();
    const target = page.getByRole('region', { name: 'Your target today' });
    await expect(target.getByText('14 of 40')).toBeVisible();
    await expect(target.getByText('0 of 5')).toBeVisible();
    // A target of another period shows as well, under the day's.
    const month = page.getByRole('region', { name: 'Your target this month' });
    await expect(month.getByText('0 of 6')).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);
    await snap(page, 'home-caller', {
      mask: [page.getByText(/\b20\d\d\b/), page.getByText(/after today|last day/)],
    });

    // The line opens the very records it counts, and they lead back.
    await line(page, '3 callbacks are late')
      .getByRole('link', { name: 'Open: 3 callbacks are late' })
      .click();
    await expect(title(page, '3 callbacks are late')).toBeVisible();
    await expect(records(page)).toHaveCount(3);
    await expect(records(page).first()).toContainText('Gopal Meena, Bassi');
    await expectNoAxeViolations(page);
    await snap(page, 'home-list', { mask: [page.getByText(/\b20\d\d\b/)] });
    await records(page).first().getByRole('link').click();
    await expect(title(page, 'Gopal Meena')).toBeVisible();
  });
});

test.describe('a lead converter', () => {
  test.use(signedInAs('homeConverter'));

  test('sees the next customers in Converting’s order, and what waits beside them', async ({
    page,
  }) => {
    await openHome(page);
    const counted = Number(/\d+/.exec((await title(page, /next step/).textContent()) ?? '')?.[0]);
    expect(counted).toBeGreaterThan(0);
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Open Converting' }),
    ).toHaveAttribute('href', '/converting');
    // The callback that is late leads, as Converting has it.
    await expect(records(page).filter({ hasText: 'Lalita Devi, Phagi' }).last()).toContainText(
      'Late',
    );
    // No line tells the person their own name.
    await expect(page.getByRole('main').getByText(/ has it\./)).toHaveCount(0);
    await expect(line(page, 'Ramesh Choudhary, Phagi: a payment is late')).toContainText(
      '5 days late',
    );
    await expect(line(page, '2 leads were handed to you')).toBeVisible();
    await expect(day(page).getByText('Quotes', { exact: true }).first()).toBeAttached();
    const target = page.getByRole('region', { name: 'Your target this month' });
    await expect(target.getByText(/of 14$/)).toBeVisible();
    await expect(target.getByText(/after today|last day/)).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);
    await snap(page, 'home-converter', {
      mask: [
        stillMissing(page),
        page.getByText(/\b20\d\d\b/),
        page.getByText(/after today|last day/),
      ],
    });
    await opensAsMany(page, /leads were handed to you/, records);
  });
});

test.describe('a sales team lead', () => {
  test.use(signedInAs('homeLead'));

  test('opens on the callers with late calls and one table of the team', async ({ page }) => {
    await openHome(page);
    await expect(title(page, '6 late calls in your team')).toBeVisible();
    const worst = HOME_JOURNEY.people.caller;
    await expect(
      page.getByRole('main').getByRole('link', { name: `Open ${worst}’s queue` }),
    ).toHaveAttribute('href', /^\/calling\?.*caller=/);
    await expect(line(page, `${worst} has 3 late calls`)).toContainText(
      'Late · 14 calls made today',
    );
    await expect(line(page, `${HOME_JOURNEY.people.second} has 2 late calls`)).toBeVisible();
    // The converter's late call is told as well, which no calling queue holds.
    const converters = line(page, 'Kiran Joshi has 1 late call');
    await expect(converters.getByRole('link', { name: /^Open: / })).toBeVisible();
    await expect(line(page, `${HOME_JOURNEY.people.third} asked for leave`)).toBeVisible();
    await expect(line(page, `${HOME_JOURNEY.people.third} sent an expense claim`)).toContainText(
      '₹640',
    );
    const table = dataGrid(page, 'Work done in your team, Today');
    await expect(rowOf(table, worst)).toContainText('14 of 40');
    // Everybody with a callback has a lane of the day under their name.
    for (const name of [worst, HOME_JOURNEY.people.second, HOME_JOURNEY.people.third]) {
      await expect(day(page).getByText(name).first()).toBeAttached();
    }
    // On a phone what needs the lead comes before the team's day, on the computer after it.
    const needs = await page.getByRole('region', { name: 'Needs you' }).boundingBox();
    const line1 = await day(page).boundingBox();
    expect((needs?.y ?? 0) < (line1?.y ?? 0)).toBe(projectName() === 'phone');
    const target = page.getByRole('region', { name: 'Team target today' });
    await expect(target.getByText('20 of 120')).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);
    await snap(page, 'home-lead', { mask: [stillMissing(page), page.getByText(/\b20\d\d\b/)] });

    // The keyboard goes the way the eye does, on both.
    const { parts, backUp } = await byKeyboard(page);
    const dayFirst = parts.indexOf(DAY) < parts.indexOf('Needs you');
    expect(parts).toEqual(expect.arrayContaining([DAY, 'Needs you']));
    expect(dayFirst).toBe(projectName() !== 'phone');
    expect(backUp).toBe(0);

    // The period is a choice of the table; the figures and the target follow it.
    await hydrated(page.getByRole('radio', { name: 'This month' }));
    await page
      .getByRole('group', { name: 'Period' })
      .getByText('This month', { exact: true })
      .click();
    await expect(page).toHaveURL(/period=month/);
    await expect(dataGrid(page, 'Work done in your team, This month')).toBeVisible();
    // The team has a target of the day alone, so that is what still shows, and not "No target".
    await expect(target.getByText('20 of 120')).toBeVisible();
    await expect(page.getByRole('main').getByText(/^No target is set/)).toHaveCount(0);
    // A caller's name opens their queue.
    await dataGrid(page, 'Work done in your team, This month')
      .getByRole('link', { name: worst, exact: true })
      .click();
    await expect(page).toHaveURL(/\/calling\?/);

    // A caller's late calls open as many, the converter's own list among them.
    await openHome(page);
    await converters.getByRole('link').click();
    await expect(title(page, '1 late call in your team')).toBeVisible();
    await expect(records(page)).toHaveCount(1);
    await expect(records(page).first()).toContainText('Lalita Devi, Phagi: a call is late');
  });
});

test.describe('a General Manager', () => {
  test.use(signedInAs('homeManager'));

  test('sees what is past its limit first, the week beside the last, and who is at work', async ({
    page,
  }) => {
    test.slow();
    await openHome(page);
    await expect(title(page, 'Today')).toBeVisible();
    const past = page.getByRole('region', { name: 'Past its limit' });
    await expect(past.getByText('Goods from Sambhar Cables are late')).toBeVisible();
    await expect(past.getByText(/^\d+ projects are late$/)).toBeVisible();
    // Whatever is late longest comes first, and the number beside the title counts the things.
    await expect(past.getByRole('listitem').first()).toContainText('projects are late');
    const late = Number(
      /\d+/.exec((await past.getByText(/^\d+ projects/).textContent()) ?? '')?.[0],
    );
    await expect(past.getByText(String(late + 1), { exact: true })).toBeVisible();
    // What waits begins on the first screen, over the day, which gives a lane three rows at most.
    const top = (await past.boundingBox())?.y ?? Infinity;
    expect(top).toBeLessThan((await day(page).boundingBox())?.y ?? 0);
    expect(top).toBeLessThan((page.viewportSize()?.height ?? 0) / 2);
    const { parts, backUp } = await byKeyboard(page);
    expect(parts.indexOf('Past its limit')).toBeLessThan(parts.indexOf(DAY));
    expect(backUp).toBe(0);
    // The page's one main button is the first line's.
    await expect(past.getByRole('link').first()).toBeVisible();
    const also = page.getByRole('region', { name: 'Also waiting' });
    await expect(also.getByText(/held for credit$/)).toBeVisible();
    await expect(also.getByText(/An Executive or Accounts decides\.$/)).toBeVisible();
    await expect(
      also.getByText(/has no e-way bill number|have no e-way bill number/),
    ).toBeVisible();
    // The day line and the list say the same of goods that are stopped.
    await expect(also.getByText('Cannot leave', { exact: true })).toBeVisible();
    await expect(
      day(page)
        .getByText(/Cannot leave$/)
        .first(),
    ).toBeAttached();
    const people = page.getByRole('region', { name: 'People today' });
    await expect(people.getByText(/^\d+ of \d+$/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'This week so far' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Open leads' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'This morning' })).toContainText(
      HOME_JOURNEY.briefing,
    );
    // The morning card's checks say no line of above again.
    await expect(
      page
        .getByRole('region', { name: 'This morning' })
        .getByRole('listitem')
        .filter({ hasText: /no owner|held for credit/ }),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole('region', { name: 'Open leads' })
        .getByRole('link', { name: 'Open all leads' }),
    ).toHaveAttribute('href', '/leads');
    await expectNoAxeViolations(page);
    await fits(page);

    if (projectName() === 'phone') {
      // A finger's room for each link of the parts.
      const small = await page
        .getByRole('main')
        .getByRole('region')
        .getByRole('link')
        .evaluateAll((all) =>
          all.flatMap((a) =>
            a.checkVisibility() && a.getBoundingClientRect().height < 44 ? [a.textContent] : [],
          ),
        );
      expect(small).toEqual([]);
    }
    await fitsWithLargeText(page);

    // The people not in yet: the figure opens as many people.
    const absent = people.getByRole('link', { name: /people not in yet: see who$/ });
    const count = Number(/\d+/.exec((await absent.textContent()) ?? '')?.[0]);
    expect(count).toBeGreaterThan(1);
    await absent.click();
    await expect(title(page, `${String(count)} people are not in yet`)).toBeVisible();
    await expect(records(page)).toHaveCount(count);
    await opensAsMany(page, /projects are late/, records);
    await opensAsMany(page, /leads have no owner/, records);
  });

  test('keeps the figures of before on a tab of their own', async ({ page }) => {
    await openHome(page);
    const views = page.getByRole('navigation', { name: 'Views of Home' });
    await expect(views.getByRole('link', { name: 'Today' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await views.getByRole('link', { name: 'Figures' }).click();
    await expect(page).toHaveURL(/view=figures/);
    await expect(page.getByRole('heading', { name: 'First calls', level: 2 })).toBeVisible();
    await expect(views.getByRole('link', { name: 'Figures' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoAxeViolations(page);
  });
});

test.describe('an Executive', () => {
  test.use(signedInAs('homeExecutive'));

  test('decides what waits and sees the month’s orders and the money past its date', async ({
    page,
  }) => {
    test.slow();
    await openHome(page);
    await expect(title(page, 'Today')).toBeVisible();
    // One order opens itself; more than one, their list.
    await expect(
      page.getByRole('main').getByRole('link', { name: /^Decide: .* held for credit$/ }),
    ).toHaveAttribute('href', /^\/orders(\/4\/|\?show=held)/);
    const orders = page.getByRole('region', { name: 'Orders confirmed' });
    await expect(orders.getByText(/than by this day last month/).first()).toBeVisible();
    const money = page.getByRole('region', { name: 'Money to come in' });
    await expect(money.getByText('₹2,85,500')).toBeVisible();
    await expect(money.getByText('From 3 customers')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Projects that are late' })).toBeVisible();
    // One company: its row would only say again what stands above it.
    await expect(page.getByRole('region', { name: 'Companies this month' })).toHaveCount(0);
    await expect(page.getByRole('main').getByText(/profit|margin/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await fits(page);

    await money.getByRole('link', { name: 'See who owes' }).click();
    await expect(title(page, '3 customers are past due')).toBeVisible();
    await expect(records(page)).toHaveCount(3);
    // The one who has owed longest comes first, with how long and how much.
    await expect(records(page).first()).toContainText('Jain Agencies is past due');
    await expect(records(page).first()).toContainText('71 days late · ₹60,000 is past its date.');
  });
});

test.describe('an Executive of all the companies', () => {
  test.use(signedInAs('executive'));

  test('sees each company beside the others, and a figure opens that company’s list', async ({
    page,
  }) => {
    test.slow();
    await openHome(page);
    const table = dataGrid(page, 'Orders, money past due and late projects by company');
    await expect(rowOf(table, 'All companies')).toBeVisible();
    const row = rowOf(table, HOME_JOURNEY.company).first();
    await expect(row.getByRole('link', { name: '₹2,85,500' })).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);
    const late = row.getByRole('link', { name: /^\d+$/ });
    const count = Number(await late.textContent());
    expect(count).toBeGreaterThan(1);
    await late.click();
    await expect(title(page, `${String(count)} projects are late`)).toBeVisible();
    await expect(records(page)).toHaveCount(count);
  });
});

test.describe('a General Manager who is a Lead Converter in another company', () => {
  test.use(signedInAs('homeTwoRoles'));

  const SENTENCE =
    'Some pages open for one company at a time. Choose the company at the top to open them.';
  const inMain = (page: Page) => page.getByRole('main').getByRole('link');
  const addresses = async (page: Page) =>
    new Set(await inMain(page).evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? '')));

  test('is led to no page that is not found, and told how to open the others', async ({ page }) => {
    test.slow();
    await openHome(page);
    await expect(page.getByText(SENTENCE)).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);
    const held = page.getByRole('main').getByText(/held for credit$/);
    await expect(held.first()).toBeVisible();

    // Every address on Home, and every one in the lists Home itself opens.
    const seen = new Set<string>();
    const open = [...(await addresses(page))];
    expect(open.length).toBeGreaterThan(3);
    for (let next = open.shift(); next !== undefined; next = open.shift()) {
      if (seen.has(next)) continue;
      seen.add(next);
      await page.goto(next);
      if (next.startsWith('/home')) await allHere(page);
      else await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'We couldn’t find this screen' }),
        next,
      ).toHaveCount(0);
      if (next.startsWith('/home?list=')) open.push(...(await addresses(page)));
    }
    expect([...seen].some((a) => a.startsWith('/home?list='))).toBe(true);

    // One company: nothing is taken away, so nothing is said, and the General Manager's links are
    // there again.
    await openHome(page);
    await showCompany(page, HOME_JOURNEY.company);
    await allHere(page);
    await expect(page.getByText(SENTENCE)).toHaveCount(0);
    await expect(
      page
        .getByRole('region', { name: 'Open leads' })
        .getByRole('link', { name: 'Open all leads' }),
    ).toBeVisible();
    expect((await addresses(page)).size).toBeGreaterThan(3);
  });
});

test.describe('a converter for whom little waits', () => {
  test.use(signedInAs('homeQuiet'));

  test('reads one sentence, what comes next and one button', async ({ page }) => {
    await openHome(page);
    await expect(title(page, 'Today')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Nothing waits for you right now.' }),
    ).toBeVisible();
    await expect(
      page.getByText('Your next callback is with Bhanwar Singh, Phulera, at 15:30.'),
    ).toBeVisible();
    await expect(lines(page)).toHaveCount(0);
    await expect(page.getByText(/^No target is set for you yet\./)).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);
    await fitsWithLargeText(page);
    await snap(page, 'home-quiet', { mask: [stillMissing(page), page.getByText(/\b20\d\d\b/)] });
    await page.getByRole('link', { name: 'See the 1 quote with no answer' }).click();
    await expect(title(page, '1 quote has no answer yet')).toBeVisible();
    await expect(records(page)).toHaveCount(1);
  });
});

test.describe('a list of somebody else’s work', () => {
  test.use(signedInAs('homeCaller'));

  test('says it is not theirs, and offers nothing to try again', async ({ page }) => {
    await openHome(page);
    await page.goto('/home?list=orders_held');
    await expect(
      page.getByText('This list is not part of your work. Home shows what is.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('link', { name: 'Home' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('a caller one part of whose Home cannot be read', () => {
  test.use(signedInAs('homeFailing'));

  test('is told so in its place, with a way to try again, and the rest is there', async ({
    page,
  }) => {
    await openHome(page);
    const main = page.getByRole('main');
    await expect(main.getByText('We couldn’t load what waits for you.')).toBeVisible();
    // The office can find the failure by its code; nothing is called zero or empty.
    await expect(main.getByText('What you can see on this page is up to date.')).toBeVisible();
    await expect(main.getByText('Nothing waits for you right now.')).toHaveCount(0);
    await expect(main.getByText(/\b0 (chats|callbacks)/)).toHaveCount(0);
    await expect(
      day(page)
        .getByRole('link', { name: /Pema Ram/ })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your target today' })).toBeVisible();
    await expect(main.getByRole('link', { name: 'Start calling' })).toBeVisible();
    await expectNoAxeViolations(page);
    await fits(page);

    const again = await hydrated(main.getByRole('button', { name: 'Try again' }));
    const read = page.waitForRequest((r) => new URL(r.url()).pathname === '/home');
    await again.click();
    await read;
    await expect(main.getByText('We couldn’t load what waits for you.')).toBeVisible();
    if (projectName() === 'phone') await fits(page);
  });
});
