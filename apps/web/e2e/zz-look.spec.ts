import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { signedInAs } from './support/fixtures';
import { SCHEDULE_JOURNEY as J } from './support/users';

const OUT = '/tmp/claude-0/s/501546065942/scratchpad/vs-visits/look';
const D = '2098-07-15';
const P = '01990000-0000-7000-8000-0000100c';
const id = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const S = {
  a: id(1), b: id(2), h1: id(3), h2: id(4), night: id(5), gone: id(6), crewV: id(7), begun: id(8), else: id(9),
  suspended: id(0x20), left: id(0x21), crew: id(0x30), project2: id(0x40), order2: id(0x41),
};
test.describe.configure({ mode: 'serial' });
test.use(signedInAs('projectManager'));
test.setTimeout(400_000);

const side = (...what: string[]) => execFileSync('node_modules/.bin/tsx', ['e2e/setup/zz-rows.ts', ...what], { stdio: 'inherit' });
const SIZES = [
  { n: '1280-light', w: 1280, scheme: 'light' }, { n: '1280-dark', w: 1280, scheme: 'dark' },
  { n: '400-light', w: 400, scheme: 'light' }, { n: '400-dark', w: 400, scheme: 'dark' }, { n: '320-light', w: 320, scheme: 'light' },
] as const;
const errors: string[] = [];
async function shot(page: Page, name: string) {
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.w, height: 900 });
    await page.emulateMedia({ colorScheme: s.scheme });
    await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) console.log(`WIDE ${name} ${s.n} ${over}`);
    await page.screenshot({ path: `${OUT}/${name}-${s.n}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
}
async function step(name: string, f: () => Promise<void>) {
  try { await f(); console.log('OK', name); } catch (e) { console.log('FAILED', name, String(e).slice(0, 600)); }
}
test('look', async ({ page }) => {
  side('rows');
  page.on('pageerror', (e) => { errors.push(e.message); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const open = async (path: string) => { await page.goto(path); await page.getByRole('heading', { level: 1 }).waitFor(); await page.waitForTimeout(900); };
  const v = (s: string) => `/projects/schedule/1/${s}`;
  await step('day', async () => { await open(`/projects/schedule?company=1&tab=day&day=${D}`); await shot(page, 'day'); });
  await step('nextday', async () => { await open(`/projects/schedule?company=1&tab=day&day=2098-07-16`); await shot(page, 'nextday'); });
  await step('week', async () => { await open(`/projects/schedule?company=1&tab=week&day=${D}`); await shot(page, 'week'); });
  await step('visit-clash', async () => { await open(v(S.b)); await shot(page, 'visit-clash'); });
  await step('visit-gone', async () => { await open(v(S.gone)); await shot(page, 'visit-gone'); });
  await step('visit-begun', async () => { await open(v(S.begun)); await shot(page, 'visit-begun'); });
  await step('move-gone', async () => { await open(`${v(S.gone)}/move`); await shot(page, 'move-gone'); });
  await step('confirm', async () => { await open(v(S.b)); await page.getByRole('button', { name: 'Confirm the visit' }).click(); await page.waitForTimeout(1200); await shot(page, 'confirm'); });
  await step('drop', async () => { await open(v(S.b)); await page.getByRole('button', { name: /^Move it to/ }).click(); await page.waitForTimeout(1200); await shot(page, 'moveto'); });
  const book = `/projects/schedule/new?company=1&project=${J.waitingIds['desktop-light']}`;
  const typed = async () => {
    await page.getByRole('radio', { name: 'Choose another time' }).check();
    await page.getByLabel('Who goes').selectOption({ label: 'Ravi Meena' });
    await page.getByRole('textbox', { name: 'Day', exact: true }).fill('15-07-2098');
    await page.getByLabel('Starts at').fill('15:30');
    await page.waitForTimeout(1500);
  };
  await step('book', async () => { await open(book); await shot(page, 'book-free'); await typed(); await shot(page, 'book-busy'); });
  await step('book-two', async () => {
    await open(book); await typed();
    await page.getByLabel('Starts at').fill('18:00'); await page.waitForTimeout(1000);
    side('add');
    await page.getByRole('button', { name: 'Book the visit' }).click(); await page.waitForTimeout(2500);
    await shot(page, 'book-two');
    side('remove');
  });
  await step('book-other', async () => {
    await open(book); await typed();
    await page.getByLabel('Starts at').fill('18:00'); await page.waitForTimeout(1000);
    side('add', 'other');
    await page.getByRole('button', { name: 'Book the visit' }).click(); await page.waitForTimeout(2500);
    await shot(page, 'book-other');
    side('remove');
  });
  await step('crews', async () => { await open('/projects/schedule?company=1&tab=crews'); await shot(page, 'crews'); });
  await step('crew', async () => { await open(`/projects/schedule/crews/${S.crew}?company=1`); await shot(page, 'crew');
    await page.getByRole('button', { name: 'Save the crew' }).click(); await page.waitForTimeout(500); await shot(page, 'crew-lead');
    await page.getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Archive the crew' }).click(); await page.waitForTimeout(700); await shot(page, 'crew-archive'); });
  await step('approvals', async () => { await open('/projects/approvals'); await shot(page, 'approvals'); });
  console.log('ERRORS', JSON.stringify([...new Set(errors)]));
  expect(true).toBe(true);
});
