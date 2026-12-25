import type { APIRequestContext, Browser } from '@playwright/test';
import { expect, hydrated, projectName, signedInAs, test } from './support/fixtures';
import { journeyMonth, SALARY_SHEET_FIGURES, SALARY_SHEET_JOURNEY } from './support/salary-sheet';
import { HR_JOURNEY, seededUsers, storageStatePath, type SignedInRole } from './support/users';

// Who is given pay and the personal details of staff (docs/runs/phase7/vs-people-hr.md point 5), in
// what the server sends a browser: the HTML of every page of Staff, Leave, Attendance, Incentives
// and Salary sheets, the data the browser asks for as a person moves between them (the RSC
// payload), and the answer to a server action somebody else's page would send. Each is searched for
// what the seed has written on one person's record. HR and the Executive are given all of it, so the
// search is known to find it. Every action's own answer, for all eleven roles, is the suite's
// (`tests/who-sees-pay.test.ts`), and the salary sheet's file the salary sheet journey's.

const WORDS = HR_JOURNEY.noSignInOwn;
/** The salary sheet's person, in company 2, whichever project runs. */
const SHEET = SALARY_SHEET_JOURNEY['desktop-light'];

/** An amount as the database writes it and as the screens do. */
const amounts = (...figures: string[]) =>
  figures.flatMap((figure) => [figure, figure.replace(/^(\d)(\d{3})/, '$1,$2')]);

/** What stands on one person's record, as it would be written. */
const SECRETS = {
  /** What the Lead Converter earned in a closed month, in company 1. */
  incentive: amounts('1000.00'),
  /** What a person's month comes to on the sheet for the CA, in company 2. */
  sheet: amounts(SALARY_SHEET_FIGURES.incentive, SALARY_SHEET_FIGURES.claim),
  /** The number HR keeps, with its country code or as a person reads it. */
  phone: [WORDS.phone, WORDS.phone.slice(3), `${WORDS.phone.slice(3, 8)} ${WORDS.phone.slice(8)}`],
  leaveReason: [WORDS.note, WORDS.refusal],
} as const;
type Secret = keyof typeof SECRETS;
const NAMES = Object.keys(SECRETS) as Secret[];

/** A number counts when it stands by itself: a record's id may hold the same digits. */
const holds = (text: string, secret: string) =>
  /^[\d,.]+$/.test(secret)
    ? new RegExp(`(?<![\\w,.-])${secret.replace('.', '\\.')}(?![\\w-])`).test(text)
    : text.includes(secret);

const found = (text: string): Secret[] =>
  NAMES.filter((name) => SECRETS[name].some((secret) => holds(text, secret)));

/** Who works in one company, in two or in all four, and what each is given. */
const GIVEN: Partial<Record<SignedInRole, { companies: number[]; secrets: Secret[] }>> = {
  executive: { companies: [1, 2, 3, 4], secrets: ['incentive', 'sheet', 'phone', 'leaveReason'] },
  hrAdmin: { companies: [1, 2, 3, 4], secrets: ['incentive', 'sheet', 'phone', 'leaveReason'] },
  gm: { companies: [1], secrets: ['leaveReason'] },
  journeyManager: { companies: [2], secrets: [] },
  accounts: { companies: [1], secrets: [] },
  journeyAccounts: { companies: [2], secrets: ['sheet'] },
  // The person's manager, in a company of theirs beside another.
  teamLead: { companies: [1, 2], secrets: ['leaveReason'] },
  teleCaller: { companies: [1], secrets: [] },
  inventoryManager: { companies: [1], secrets: [] },
  storeManager: { companies: [1], secrets: [] },
};
const ROLES = Object.keys(GIVEN) as SignedInRole[];

/** Every page of My people but its settings, for the people and the months the seed wrote. */
function addresses(): string[] {
  const { incentives, hr } = seededUsers();
  const { month } = incentives.months['desktop-light'];
  const sheetMonth = journeyMonth(SHEET.monthsBack);
  const person = `/hr/people/${hr.noSignInId}`;
  const name = encodeURIComponent(HR_JOURNEY.noSignIn.name);
  return [
    '/hr/people',
    `/hr/people?view=here&q=${name}`,
    `/hr/people?view=missing&q=${name}`,
    '/hr/people/new',
    person,
    `${person}/edit`,
    '/hr/leave',
    ...[1, 2].flatMap((company) => [
      `/hr/leave?view=away&company=${String(company)}`,
      `/hr/attendance/team?view=decide&company=${String(company)}`,
      `/hr/attendance/team?view=month&company=${String(company)}&month=${sheetMonth}`,
      `/hr/incentives?company=${String(company)}&month=${month}`,
      `/hr/incentives?company=${String(company)}&month=${month}&payee=person:${incentives.converterId}`,
      `/hr/salary-sheets?company=${String(company)}`,
      `/hr/salary-sheets/${sheetMonth}?company=${String(company)}`,
      `/hr/salary-sheets/${month}?company=${String(company)}`,
    ]),
    '/api/v1/me',
  ];
}

/** Everything found in the page of an address and in the data behind it, as one person. */
async function given(request: APIRequestContext, address: string): Promise<Secret[]> {
  const page = await request.get(address);
  const data = await request.get(address, { headers: { RSC: '1' } });
  // A refusal is the not-found screen, never a fault that would hide what the page sends.
  for (const answer of [page, data]) expect(answer.status(), address).toBeLessThan(500);
  const [html, payload] = [found(await page.text()), found(await data.text())];
  // What one carries the other does, so that neither is searched in vain.
  if (!address.startsWith('/api/')) expect(payload, `the data of ${address}`).toEqual(html);
  return html;
}

const of = (secrets: Iterable<Secret>) => {
  const set = new Set(secrets);
  return NAMES.filter((name) => set.has(name));
};

const as = (browser: Browser, role: SignedInRole, baseURL: string | undefined) =>
  browser.newContext({
    storageState: storageStatePath(role),
    ...(baseURL === undefined ? {} : { baseURL }),
  });

test.describe('pay and personal details, in what the server sends', () => {
  test.use(signedInAs('hrAdmin'));

  test('go to whoever may read them, by role and company, and to nobody else', async ({
    browser,
    baseURL,
  }) => {
    test.skip(projectName() !== 'desktop-light', 'what the server sends is one for every screen');
    test.slow();
    for (const role of ROLES) {
      const who = GIVEN[role];
      const context = await as(browser, role, baseURL);
      const seen: [string, Secret[]][] = [];
      for (const address of addresses()) {
        seen.push([address, await given(context.request, address)]);
      }
      const where = seen
        .filter(([, secrets]) => secrets.length > 0)
        .map(([address, secrets]) => `${address}: ${secrets.join(', ')}`)
        .join('\n');
      expect(of(seen.flatMap(([, secrets]) => secrets)), `${role}\n${where}`).toEqual(who?.secrets);
      await context.close();
    }
  });

  test('do not come with the answer to an action another person’s page sends', async ({
    page,
    browser,
  }) => {
    test.skip(projectName() !== 'desktop-light', 'what the server answers is one for every screen');
    const { entityId, months } = seededUsers().incentives;
    const { month } = months['desktop-light'];
    await page.goto(`/hr/incentives?company=${String(entityId)}&month=${month}`);
    const sent = page.waitForRequest(
      (request) => request.method() === 'POST' && 'next-action' in request.headers(),
    );
    await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
    const action = await sent;
    const answer = async (role: SignedInRole) => {
      const context = await as(browser, role, undefined);
      const { 'next-action': id = '', 'content-type': type = '' } = action.headers();
      const reply = await context.request.post(action.url(), {
        headers: { 'next-action': id, 'content-type': type, origin: new URL(action.url()).origin },
        data: action.postDataBuffer() ?? '',
      });
      const text = await reply.text();
      await context.close();
      return found(text);
    };
    // The same words, sent by HR from outside the page, are answered with the figures.
    expect(await answer('hrAdmin')).toContain('incentive');
    for (const role of ROLES) {
      const may = GIVEN[role]?.secrets.includes('incentive') === true;
      expect((await answer(role)).includes('incentive'), role).toBe(may);
    }
  });
});
