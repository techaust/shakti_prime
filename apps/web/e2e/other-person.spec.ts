import type { BrowserContext, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  accountButton,
  expect,
  expectNoAxeViolations,
  hydrated,
  openVoice,
  projectName,
  signedInAs,
  showCompany,
  signedOut,
  test,
} from './support/fixtures';
import { signInThroughScreens, waitForBotCheck } from './support/sign-in';
import { E2E_PASSWORD, emailFor, storageStatePath, type SignedInRole } from './support/users';

// One browser, two people (docs/07-security.md §3.1): the first has a page open, the second signs in
// in another tab, and the sign-in is a cookie both tabs share. The first one's tab is covered at
// once, says who is signed in now and offers one way on. Nothing of it is sent, read into or handed
// over, and it is as it was once the first person is back (docs/08-design-system.md §5).

const NAMES = {
  teleCaller: 'Neha Saini',
  teamLead: 'Rakesh Choudhary',
  executive: 'Arvind Mehta',
  gm: 'Sanjay Rathi',
} as const;
type Person = keyof typeof NAMES & SignedInRole;

/** The browser's sign-in is this person's now, as every tab's cookie. No page of theirs is open. */
async function signIn(context: BrowserContext, person: Person): Promise<void> {
  const { cookies } = JSON.parse(readFileSync(storageStatePath(person), 'utf8')) as {
    cookies: Parameters<BrowserContext['addCookies']>[0];
  };
  await context.clearCookies();
  await context.addCookies(cookies);
}
/** They signed in in another tab, which shows their home. */
async function inAnotherTab(context: BrowserContext, person: Person): Promise<Page> {
  await signIn(context, person);
  const other = await context.newPage();
  await other.goto('/home');
  await expect(other.getByRole('main')).toBeVisible();
  return other;
}

const covered = (page: Page, person: Person) =>
  page.getByRole('dialog', { name: `${NAMES[person]} is signed in now` });
const goOn = (page: Page, person: Person) =>
  page.getByRole('button', { name: `Go on as ${NAMES[person]}` });
/** Whether anything of the first person's page is still seen. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('[data-shell]');
    return shell === null ? 'no page at all' : shell.innerText.trim();
  });

/** `/leads/new` with a name typed, once the page works and what comes after it is there. */
async function halfFilled(page: Page): Promise<string> {
  const typed = `Mohan Lal ${String(Date.now()).slice(-5)}`;
  await page.goto('/leads/new');
  await (await hydrated(page.getByLabel('Customer name'))).fill(typed);
  await page.waitForLoadState('networkidle');
  return typed;
}

/** A mobile number no other lead has. */
const freshMobile = () => `9${String(Date.now()).slice(-9)}`;

/** The rest of the form, and Save: it is hers again. */
async function savesIt(page: Page): Promise<void> {
  await page.getByLabel('Mobile number').fill(freshMobile());
  await page.getByLabel('Line of business').selectOption({ index: 1 });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(page).not.toHaveURL(/\/leads\/new$/);
}

test.describe('a tele-caller’s tab, once the team lead has signed in', () => {
  test.use(signedInAs('teleCaller'));

  test('is covered with its half-filled form, and as it was once she is back', async ({
    page,
    context,
  }) => {
    const typed = await halfFilled(page);
    await page.getByLabel('Mobile number').fill('98765 43210');
    const title = await page.title();
    const other = await inAnotherTab(context, 'teamLead');
    const cover = covered(page, 'teamLead');
    await expect(cover).toBeVisible();
    await expect(cover).toContainText('what they typed was not saved');
    expect(await seen(page)).toBe('');
    // Neither the tab's name nor the address bar's page says what she was at.
    expect(await page.title()).not.toBe(title);
    await expect(cover.getByRole('button')).toHaveCount(1);
    await expect(cover.getByRole('link')).toHaveCount(0);

    await signIn(context, 'teleCaller');
    await other.goto('/home');
    await expect(cover).toBeHidden();
    await expect(page.getByLabel('Customer name')).toHaveValue(typed);
    await expect(page.getByLabel('Mobile number')).toHaveValue('98765 43210');
    await expect(page.getByLabel('Mobile number')).toBeFocused();
    await expect.poll(() => page.title()).toBe(title);
    // And it is hers to save.
    await savesIt(page);
  });

  test('is handed over empty: the page opens afresh as the other person', async ({
    page,
    context,
  }) => {
    const typed = await halfFilled(page);
    await page.evaluate(() => {
      window.sessionStorage.setItem('kept-for-this-tab', 'hers');
    });
    await inAnotherTab(context, 'teamLead');
    await expect(covered(page, 'teamLead')).toBeVisible();
    // The page guards its form: the browser must not ask the second person about her work.
    let asked = 0;
    page.on('dialog', (dialog) => {
      asked += 1;
      void dialog.accept();
    });
    await goOn(page, 'teamLead').click();
    await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Customer name')).toHaveValue('');
    await expect(page.locator('body')).not.toContainText(typed);
    await expect(await accountButton(page)).toHaveAccessibleName(/Rakesh Choudhary/);
    expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
    expect(asked).toBe(0);
  });

  test('takes no words of an address along that may be hers', async ({ page, context }) => {
    await page.goto('/leads?q=Mohan');
    await page.waitForLoadState('networkidle');
    await inAnotherTab(context, 'teamLead');
    await goOn(page, 'teamLead').click();
    await expect(covered(page, 'teamLead')).toBeHidden();
    await expect(page).toHaveURL(/\/leads$/);
  });

  test('is covered by its next press, when it heard nothing', async ({ page, context }) => {
    // The cookie is his, and none of his pages has opened: no tab can have been told.
    for (const press of [
      () => page.keyboard.press('Control+k').then(() => page.keyboard.type('Ramesh')),
      () => page.getByRole('main').getByRole('link').first().click(),
      () => page.getByRole('button', { name: /^Notifications/ }).click(),
    ]) {
      await signIn(context, 'teleCaller');
      await page.goto('/leads');
      await page.waitForLoadState('networkidle');
      await signIn(context, 'teamLead');
      await press();
      await expect(covered(page, 'teamLead')).toBeVisible();
      expect(await seen(page)).toBe('');
    }
  });

  test('never shows the frame that names the other person, though the server drew it', async ({
    page,
    context,
  }) => {
    const typed = await halfFilled(page);
    await page.evaluate(() => {
      const names: string[] = [];
      Object.assign(window, { painted: names });
      const look = () => {
        const shell = document.querySelector<HTMLElement>('[data-shell]');
        if (shell?.innerText.includes('Rakesh') === true) names.push(shell.innerText);
        requestAnimationFrame(look);
      };
      look();
    });
    await signIn(context, 'teamLead');
    // What an answer does that renews a sign-in: the page and its frame come drawn anew, for
    // whoever is signed in, around what is typed.
    await page.evaluate(() => {
      (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh();
    });
    await expect(covered(page, 'teamLead')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { painted: string[] }).painted)).toEqual(
      [],
    );
    await signIn(context, 'teleCaller');
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await expect(covered(page, 'teamLead')).toBeHidden();
    await expect(page.locator('[data-shell]')).not.toContainText('Rakesh');
    await expect(page.getByLabel('Customer name')).toHaveValue(typed);
  });

  test('is covered when Back brings it from another page of hers', async ({ page, context }) => {
    await halfFilled(page);
    await page.goto('/privacy');
    await inAnotherTab(context, 'teamLead');
    await page.goBack();
    // Kept by the browser or drawn again for him: never her page, with what she typed, under his.
    const cover = covered(page, 'teamLead');
    const his = page.getByRole('heading', { name: 'Add a lead', level: 1 });
    await expect(cover.or(his)).toBeVisible();
    if (!(await cover.isVisible())) await expect(page.getByLabel('Customer name')).toHaveValue('');
  });

  test('is asked nothing when she signs in again herself', async ({ page, context }) => {
    const typed = await halfFilled(page);
    // Another sign-in of the same person, with a session of its own.
    const other = await context.newPage();
    await context.clearCookies();
    await signInThroughScreens(other, emailFor('teleCaller'));
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('Customer name')).toHaveValue(typed);
    await savesIt(page);
  });

  test('waits for her while nobody is signed in, with the way to sign in beside it', async ({
    page,
    context,
  }) => {
    const typed = await halfFilled(page);
    const other = await inAnotherTab(context, 'teamLead');
    await expect(covered(page, 'teamLead')).toBeVisible();
    await context.clearCookies();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    const nobody = page.getByRole('dialog', { name: 'Nobody is signed in now' });
    await expect(nobody).toBeVisible();
    expect(await seen(page)).toBe('');
    await other.close();
    const [signingIn] = await Promise.all([
      context.waitForEvent('page'),
      nobody.getByRole('link', { name: 'Sign in' }).click(),
    ]);
    await signingIn.getByLabel('Email').fill(emailFor('teleCaller'));
    await signingIn.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
    await waitForBotCheck(signingIn);
    await signingIn.getByRole('button', { name: 'Sign in' }).click();
    await signingIn.waitForURL('**/home');
    await expect(nobody).toBeHidden();
    await expect(page.getByLabel('Customer name')).toHaveValue(typed);
  });

  test('holds the keyboard and the reader, on every width, in both themes and at twice the text', async ({
    page,
    context,
  }) => {
    const typed = await halfFilled(page);
    await inAnotherTab(context, 'teamLead');
    const cover = covered(page, 'teamLead');
    await expect(cover).toBeVisible();
    await expect(cover.getByRole('heading')).toBeFocused();
    await expectNoAxeViolations(page);
    // The page is no part of what a screen reader is told.
    const tree = await page.locator('body').ariaSnapshot();
    expect(tree).toContain('Rakesh Choudhary is signed in now');
    expect(tree).not.toContain('Customer name');
    // Escape goes nowhere, however often, and no key is one of the page's shortcuts.
    for (const key of ['Escape', 'Escape', '?', 'Control+k', 'Enter', 'Space']) {
      await page.keyboard.press(key);
    }
    await expect(cover).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      const outside = await page.evaluate(
        () =>
          document.activeElement !== document.body &&
          document.activeElement?.closest('[data-cover]') === null,
      );
      expect(outside).toBe(false);
    }
    for (const [width, text] of [
      [320, '100%'],
      [320, '200%'],
      [1280, '200%'],
    ] as const) {
      await page.setViewportSize({ width, height: 640 });
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, text);
      const wide = await cover.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(wide).toBeLessThanOrEqual(0);
      await goOn(page, 'teamLead').scrollIntoViewIfNeeded();
      await expect(goOn(page, 'teamLead')).toBeInViewport({ ratio: 1 });
    }
    // On paper too: the words of the cover and nothing under it.
    await page.emulateMedia({ media: 'print' });
    expect(await seen(page)).toBe('');
    await expect(cover).toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    expect(await page.evaluate(() => document.body.innerText)).not.toContain(typed);
  });
});

test.describe('two people at one desk, through the screens alone', () => {
  test.use(signedOut);

  test('she types, he signs in and out, she comes back and saves', async ({ page, context }) => {
    test.setTimeout(120_000);
    await signInThroughScreens(page, emailFor('teleCaller'));
    const typed = await halfFilled(page);
    // At the same desk he first signs her out, as the sign-in page is his only then.
    const other = await context.newPage();
    const signOut = async () => {
      await (await accountButton(other)).click();
      await other.getByRole('menuitem', { name: 'Sign out' }).click();
      await other.waitForURL('**/sign-in');
    };
    await other.goto('/home');
    await signOut();
    // Nobody is signed in: her tab is as it always was then.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(
      await other.evaluate(() => window.localStorage.getItem('shakti:last-person')),
    ).toBeNull();

    await signInThroughScreens(other, emailFor('teamLead'));
    await expect(covered(page, 'teamLead')).toBeVisible();
    const kept = await other.evaluate(() => window.localStorage.getItem('shakti:last-person'));
    expect(kept).toMatch(/^\{"person":"[0-9a-f-]{36}","at":\d+\}$/);

    await signOut();
    await signInThroughScreens(other, emailFor('teleCaller'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('Customer name')).toHaveValue(typed);
    await savesIt(page);
  });
});

test.describe('an Executive’s tab, once the General Manager has signed in', () => {
  test.use(signedInAs('executive'));

  test('keeps an open question and its reason for him, and answers it for nobody', async ({
    page,
    context,
  }) => {
    await page.goto('/admin/users');
    const actions = page.getByRole('button', { name: 'Actions for Kavita Rawat' });
    await (await hydrated(actions)).click();
    await page.getByRole('menuitem', { name: 'Suspend' }).click();
    const question = page.locator('[role="dialog"], [role="alertdialog"]');
    await expect(question).toBeVisible();
    const words = await question.innerText();
    await page.waitForLoadState('networkidle');
    const other = await inAnotherTab(context, 'gm');
    const cover = covered(page, 'gm');
    await expect(cover).toBeVisible();
    await expect(question).toBeHidden();
    // A press on the cover is not one beside his question, which would close it.
    await cover.getByRole('heading').click();
    await page.keyboard.press('Escape');
    await signIn(context, 'executive');
    await other.goto('/home');
    await expect(cover).toBeHidden();
    await expect(question).toBeVisible();
    expect(await question.innerText()).toBe(words);
  });

  test('ends a live talk, whose words would be the other person’s', async ({ page, context }) => {
    test.skip(projectName() === 'desktop-dark', 'one theme is enough for a talk');
    await page.addInitScript(() => {
      Object.assign(window, { left: 0 });
      window.shaktiVoiceRoom = () =>
        Promise.resolve({
          onMessage: () => undefined,
          onConnection: () => undefined,
          onWeakConnection: () => undefined,
          onSoundBlocked: () => undefined,
          startSound: () => Promise.resolve(),
          send: () => Promise.resolve(),
          setMicrophone: () => Promise.resolve(),
          leave: () => {
            Object.assign(window, { left: 1 });
            return Promise.resolve();
          },
        });
    });
    const id = '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a0e';
    await page.route('**/api/v1/voice/session', (route) =>
      route.fulfill({
        json: {
          sessionId: id,
          livekit: {
            url: 'wss://livekit.journeys.invalid',
            roomName: id,
            participantToken: 'journeys.room.token',
            expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
          },
          limits: { minutesRemainingToday: 20, maxSessionMinutes: 15 },
        },
      }),
    );
    const start = await openVoice(page);
    await page.getByLabel('Yes, keep a recording').check();
    await start.click();
    await expect(page.getByRole('button', { name: 'End talk' })).toBeVisible();
    await inAnotherTab(context, 'gm');
    await expect(covered(page, 'gm')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { left: number }).left)).toBe(1);
  });

  test('adds no more rows, and finishes no upload, for the other person', async ({
    page,
    context,
  }) => {
    await page.goto('/admin/activity');
    const more = page.getByRole('button', { name: 'Load more' });
    await hydrated(more);
    await page.waitForLoadState('networkidle');
    const rows = await page.locator('main').innerText();
    await signIn(context, 'gm');
    await more.click();
    await expect(covered(page, 'gm')).toBeVisible();
    const other = await context.newPage();
    await signIn(context, 'executive');
    await other.goto('/home');
    await expect(covered(page, 'gm')).toBeHidden();
    // As it was: neither his rows nor a word that they could not be read.
    expect((await page.locator('main').innerText()).slice(0, 400)).toBe(rows.slice(0, 400));

    // A file on its way: its bytes go, and nothing is finished in the other's name.
    await page.goto('/imports/new');
    await showCompany(page, 'Shakti Supreme');
    await page.goto('/imports/new');
    const input = await hydrated(page.locator('input[type="file"]'));
    await page.waitForLoadState('networkidle');
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/*', async (route) => {
      if (route.request().method() === 'PUT') await held;
      await route.continue();
    });
    const sending = page.waitForRequest((request) => request.method() === 'PUT');
    await input.setInputFiles({
      name: 'two-people.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Name,Phone\nMohan Lal,98765 43210\n'),
    });
    await sending;
    await signIn(context, 'gm');
    release();
    await expect(covered(page, 'gm')).toBeVisible();
    await signIn(context, 'executive');
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await expect(covered(page, 'gm')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});
