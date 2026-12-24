import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { callingHours, setClocks } from './support/clock';
import { expect, projectName, signedInAs, test } from './support/fixtures';
import { emailFor } from './support/users';
import { addLead, openLead } from './support/lead-work';

const url = process.env.DATABASE_URL_MIGRATOR ?? '';
const sql = (q: string) => execFileSync('psql', [url, '-Atc', q]).toString().trim();
const rows = (key: string, since: string) =>
  sql(`select count(*)||' rows on '||count(distinct opportunity_id)||' customers' from calls c join users u on u.id=c.caller_id where u.email='${emailFor(key as never)}' and c.created_at>'${since}'`);
const now = () => sql('select now()');
const asked = (page: Page) => page.getByRole('alertdialog', { name: /You have not called/ });
const button = (page: Page) =>
  page.getByRole('region', { name: 'How did the call go?' }).getByRole('button', { name: /^Not reachable/ });

async function dial(page: Page) {
  await expect(async () => {
    await page.locator('body').press('d');
    await expect(page.getByText('Number to dial')).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 20_000 });
}
async function twice(page: Page, way: string, gap: number) {
  await button(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const box = await button(page).boundingBox();
  if (box === null) throw new Error('no button');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const once = () =>
    way === 'key' ? page.keyboard.press('3') : way === 'mouse' ? page.mouse.click(x, y) : page.touchscreen.tap(x, y);
  const t0 = Date.now();
  await once();
  await page.waitForTimeout(Math.max(0, gap - (Date.now() - t0)));
  await once();
}
async function end(page: Page): Promise<string> {
  await page.waitForTimeout(900);
  const q = (await asked(page).count()) > 0;
  if (q) await page.getByRole('button', { name: 'Not now' }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(900);
  return q ? 'asked' : 'not asked';
}
const GAPS = [120, 200, 300, 450, 700, 1000];
const ways = () => (projectName() === 'phone' ? ['touch'] : ['key', 'mouse']);

test.describe('proof on Calling', () => {
  test.use(signedInAs('fullListCaller'));
  test('held and twice', async ({ page, context }) => {
    test.setTimeout(400_000);
    await setClocks(context, callingHours('inside'));
    if (projectName() !== 'phone') {
      for (const key of ['3', '8']) {
        await page.goto('/calling');
        await dial(page);
        const since = now();
        await page.keyboard.down(key);
        for (let i = 0; i < 60; i += 1) { await page.waitForTimeout(33); await page.keyboard.down(key); }
        await page.keyboard.up(key);
        const q = await end(page);
        console.log(`PROOF calling key ${key} held 2 s: ${rows('fullListCaller', since)}, ${q}`);
      }
    }
    for (const way of ways()) for (const gap of GAPS) {
      await page.goto('/calling');
      await dial(page);
      const since = now();
      await twice(page, way, gap);
      const q = await end(page);
      console.log(`PROOF calling ${way} twice ${gap} ms: ${rows('fullListCaller', since)}, ${q}`);
    }
  });
  test('fast meant calls', async ({ page, context }) => {
    test.setTimeout(400_000);
    await setClocks(context, callingHours('inside'));
    await page.goto('/calling');
    await dial(page);
    const since = now();
    const names: string[] = [];
    const n = Number(process.env.FAST ?? 20);
    const h1 = page.getByRole('heading', { level: 1 });
    const took: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const name = (await h1.textContent()) ?? '';
      names.push(name);
      const t0 = Date.now();
      if (projectName() === 'phone') await button(page).tap(); else await page.keyboard.press('3');
      await expect(h1).not.toHaveText(name);
      took.push(Date.now() - t0);
      if (i + 1 < n) {
        if (projectName() === 'phone') await page.getByRole('button', { name: /^Call/ }).first().tap();
        else await expect(page.getByRole('button', { name: /^Call( D)?$/ })).toBeEnabled().then(() => page.keyboard.press('d'));
        await expect(page.getByText('Number to dial')).toBeVisible();
      }
    }
    await end(page);
    await page.waitForTimeout(1500);
    took.sort((a, b) => a - b);
    console.log(`PROOF calling ${n} fast calls (${projectName()}): ${rows('fullListCaller', since)}, wanted ${new Set(names).size}; next lead median ${took[n >> 1]} ms, most ${took[n - 1]}`);
  });
});
test.describe('proof where the lead stays', () => {
  test.use(signedInAs('converter'));
  test('converting and a lead’s page', async ({ page, context }) => {
    test.setTimeout(400_000);
    await setClocks(context, callingHours('inside'));
    const lead = await addLead(page, 'Proof Lead');
    const id = sql(`select o.entity_id||'/'||o.id from opportunities o join accounts a on a.id=o.account_id where a.name='${lead}'`);
    for (const where of ['converting', 'lead']) for (const way of ways()) for (const gap of [0, ...GAPS]) {
      if (gap === 0 && way !== 'key') continue;
      if (where === 'lead') await page.goto(`/leads/${id}?tab=calls`);
      else {
        await page.goto('/converting');
        await openLead(page, lead);
        await page.waitForTimeout(500);
        await page.getByRole('navigation', { name: 'Parts of this lead' }).getByRole('link', { name: /^Calls/ }).click();
      }
      await expect(button(page)).toBeVisible();
      await dial(page);
      const since = now();
      if (gap === 0) {
        await page.keyboard.down('3');
        for (let i = 0; i < 60; i += 1) { await page.waitForTimeout(33); await page.keyboard.down('3'); }
        await page.keyboard.up('3');
      } else await twice(page, way, gap);
      const q = await end(page);
      console.log(`PROOF ${where} ${gap === 0 ? 'key held 2 s' : `${way} twice ${gap} ms`}: ${rows('converter', since)}, ${q}`);
    }
  });
});
