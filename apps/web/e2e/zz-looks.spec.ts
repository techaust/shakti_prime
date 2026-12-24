import type { Browser, Page } from '@playwright/test';
import { CONVERTING_LEADS, converterKey } from './converting-fixtures';
import { callingHours, setClocks } from './support/clock';
import { expect, signedInAs, test } from './support/fixtures';
import { emailFor } from './support/users';
import { signInThroughScreens } from './support/sign-in';
import { openLead, outcomeButton, callFromHere, notCalled, unfoldList } from './support/lead-work';
import AxeBuilder from '@axe-core/playwright';

const OUT = '/tmp/claude-0/s/221668254147/scratchpad/vs-leads-fixes/looks';
const SIZES = [
  { name: 'wide-light', width: 1280, height: 800, dark: false, zoom: 1 },
  { name: 'wide-dark', width: 1280, height: 800, dark: true, zoom: 1 },
  { name: 'phone-light', width: 400, height: 860, dark: false, zoom: 1 },
  { name: 'phone-dark', width: 400, height: 860, dark: true, zoom: 1 },
  { name: 'narrow', width: 320, height: 700, dark: false, zoom: 1 },
  { name: 'big-text', width: 400, height: 860, dark: false, zoom: 2 },
];
type Size = (typeof SIZES)[number];
async function shot(page: Page, size: Size, name: string, full = true) {
  await page.waitForTimeout(500);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const axe = await new AxeBuilder({ page }).analyze();
  console.log(`LOOK ${name} ${size.name}: sideways ${over}px; axe ${axe.violations.map((v) => `${v.id}(${v.impact})`).join(', ') || 'none'}`);
  await page.screenshot({ path: `${OUT}/${name}-${size.name}.png`, fullPage: full });
}
async function fresh(browser: Browser, size: Size, state?: string | { cookies: []; origins: [] }) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height }, colorScheme: size.dark ? 'dark' : 'light',
    hasTouch: size.width < 700, isMobile: size.width < 700, locale: 'en-IN', timezoneId: 'Asia/Kolkata',
    baseURL: 'http://localhost:3032', extraHTTPHeaders: { 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 200)}.${1 + Math.floor(Math.random() * 200)}` },
    ...(state === undefined ? {} : { storageState: state as string }),
  });
  if (size.zoom > 1) await context.addInitScript((z) => { const go = () => { document.documentElement.style.fontSize = `${z * 100}%`; }; document.addEventListener('DOMContentLoaded', go); go(); }, size.zoom);
  await setClocks(context, callingHours('inside'));
  return context;
}
test('looks: calling', async ({ browser }) => {
  test.setTimeout(900_000);
  for (const size of SIZES) {
    const context = await fresh(browser, size, signedInAs('fullListCaller').storageState as string);
    const page = await context.newPage();
    await page.goto('/calling');
    await expect(outcomeButton(page)).toBeEnabled();
    await shot(page, size, 'calling', false);
    await outcomeButton(page).click();
    await expect(notCalled(page)).toBeVisible();
    await shot(page, size, 'calling-question', false);
    await notCalled(page).getByRole('button', { name: 'Not now' }).click();
    await outcomeButton(page).scrollIntoViewIfNeeded();
    await shot(page, size, 'calling-outcomes', true);
    await context.setOffline(true);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/calling-nosignal-${size.name}.png` });
    await context.close();
  }
});
test('looks: lead, converting and the teams', async ({ browser }) => {
  test.setTimeout(900_000);
  let state: string | undefined;
  for (const size of SIZES) {
    const context = await fresh(browser, size, state);
    const page = await context.newPage();
    if (state === undefined) { await signInThroughScreens(page, emailFor(converterKey('desktop-light'))); state = `${OUT}/state.json`; await context.storageState({ path: state }); }
    await page.goto('/converting');
    await openLead(page, CONVERTING_LEADS.held.name);
    await expect(page.getByLabel(/borewell|Units used|month/i).first()).toBeVisible({ timeout: 15000 }).catch(() => undefined);
    await shot(page, size, 'converting-lead');
    await page.getByRole('tab', { name: 'Pump' }).click();
    await shot(page, size, 'converting-pump');
    await page.goto((await page.getByRole('navigation', { name: 'Parts of this lead' }).getByRole('link', { name: /^Size/ }).getAttribute('href')) ?? '/');
    await page.getByRole('tab', { name: 'Pump' }).click();
    await shot(page, size, 'lead-size');
    await page.getByRole('button', { name: /^Make a quote/ }).click();
    await page.waitForTimeout(800);
    await shot(page, size, 'lead-quote');
    await context.setOffline(true);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/lead-nosignal-${size.name}.png` });
    await context.close();
    const team = await fresh(browser, size, signedInAs('teamLead').storageState as string);
    const t = await team.newPage();
    for (const at of ['calling', 'converting', 'leads']) { await t.goto(`/${at}`); await expect(t.getByRole('heading', { level: 1 })).toBeVisible(); await shot(t, size, `team-${at}`); }
    await team.close();
  }
});
test('looks: a call left, messages', async ({ browser }) => {
  test.setTimeout(900_000);
  for (const size of SIZES) {
    const context = await fresh(browser, size, signedInAs('snapshotCaller').storageState as string);
    const page = await context.newPage();
    await page.goto('/messages?view=all');
    await page.waitForTimeout(800);
    await shot(page, size, 'messages');
    await context.close();
  }
});
