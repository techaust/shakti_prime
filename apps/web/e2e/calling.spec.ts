import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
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
  callFromHere,
  expectOpen,
  heldLine,
  leadHeading,
  notCalled,
  openLead,
  outcomeButton,
  saveAnyway,
  searchFor,
  sendHeld,
  unfoldList,
} from './support/lead-work';
import { SNAPSHOT_LEADS, storageStatePath } from './support/users';

// Calling (PRD TEL-01, docs/runs/phase7/vs-leads.md, points 3, 4 and 7): one lead at a time beside
// the queue. An outcome waits ten seconds with an Undo, and the next lead opens at once.

const HOURS = 'It is outside calling hours. Calls can be made from 9 AM to 9 PM.';

test.describe('calling as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('opens on a lead of the queue, with no team view', async ({ page }) => {
    const lead = await addLead(page, 'Mohan Lal Saini');
    await page.goto('/calling');
    // It opens on the first lead by itself.
    await expect(page.getByRole('region', { name: 'How did the call go?' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /calls? to make$/, level: 2 })).toHaveCount(1);
    await openLead(page, lead);
    await expect(
      page
        .getByText(/^Farmer Pumps, /)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Calling team' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('offers no call and saves none outside calling hours, and says why', async ({
    page,
    context,
  }) => {
    // The clocks say 10 PM in India, whatever the wall clock is: calls are allowed from 9 AM to
    // 9 PM (TRAI), and the workspace says so instead (e2e/support/clock.ts).
    await setClocks(context, callingHours('outside'));
    const lead = await addLead(page, 'Mohan Lal Saini');
    await page.goto('/calling');
    await openLead(page, lead);
    const area = page.getByRole('region', { name: 'The call', exact: true });
    await expect(area.getByText('This customer cannot be called now')).toBeVisible();
    await expect(area.getByText(HOURS)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Call( D)?$/ })).toHaveCount(0);
    await page.keyboard.press('d');
    await expect(page.getByText('Number to dial')).toHaveCount(0);

    // An outcome of a call made now is refused, after its ten seconds: the line names the customer,
    // and its button opens the lead again, with the reason seen without scrolling.
    await page.keyboard.press('3');
    await saveAnyway(page);
    await expect(heldLine(page, lead)).toBeVisible();
    await sendHeld(page);
    const refused = page
      .getByRole('alert')
      .filter({ hasText: `The call with ${lead} is not saved.` });
    // With no other lead to go on to, the refused one is still open and says it itself.
    const said = page.getByText('This call is not saved.', { exact: true });
    await expect(refused.or(said).first()).toBeVisible();
    if ((await refused.count()) > 0) {
      await refused.getByRole('button', { name: 'Open the lead' }).click();
      await expect(leadHeading(page, lead)).toBeVisible();
    }
    await expect(said).toBeInViewport();
    await expect(
      page.getByText(
        'Calls can be made only between 9 AM and 9 PM. Try again during calling hours.',
      ),
    ).toBeVisible();
    await expect(page.getByText('Tries without an answer')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('works leads from the keyboard: an unanswered call, a callback and a qualified lead', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(180_000);
    // The clocks say 11 AM in India, inside the calling hours, whatever the wall clock is; the
    // browser's proposes the callback, the server's checks it.
    await setClocks(context, callingHours('inside'));
    const unanswered = await addLead(page, 'Mohan Lal Saini');
    const callback = await addLead(page, 'Geeta Devi Yadav');
    const qualified = await addLead(page, 'Ramesh Kumar Meena');
    await page.goto('/calling');

    // `/` takes the keyboard to the search, where the list stands open.
    if (projectName() !== 'phone') {
      const search = page.getByRole('searchbox', { name: /Find a lead/ });
      await expect(async () => {
        await page.locator('body').press('/');
        await expect(search).toBeFocused({ timeout: 1_000 });
      }).toPass();
    }
    await openLead(page, unanswered);
    await expect(page.getByText('You may call until 9 PM.', { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);

    // 3 is Not reachable. Nobody was called from here, so the page asks whether it is meant; then
    // the next lead opens at once, and the call is saved ten seconds later.
    await page.keyboard.press('3');
    await expect(notCalled(page).getByRole('button', { name: 'Not now' })).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await page.keyboard.press('Escape');
    await expect(leadHeading(page, unanswered)).toBeVisible();
    await expect(heldLine(page, unanswered)).toHaveCount(0);
    await page.keyboard.press('3');
    await saveAnyway(page);
    await expect(leadHeading(page, unanswered)).toHaveCount(0);
    await expect(heldLine(page, unanswered)).toBeVisible();
    await expect(page.getByText(/^Call saved\. Next try /)).toBeVisible({ timeout: 20_000 });
    await openLead(page, unanswered);
    const last = page.getByRole('list', { name: 'Last contact' });
    await expect(last.getByText('Not reachable')).toBeVisible();
    await expect(page.getByText('1 of 3')).toBeVisible();

    // The retry is a task on the customer's page.
    await page.getByRole('link', { name: 'Everything so far' }).click();
    await expect(page.getByRole('heading', { name: unanswered, level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Tasks' }).getByText(/Call back/)).toBeVisible();
    await page.goto('/calling');

    // 2 is Call back later: the time is asked for, and Enter saves the call at once.
    await openLead(page, callback);
    await page.keyboard.press('2');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'When should we call back?' })).toBeVisible();
    await expect(dialog.getByLabel('Call back at')).toBeFocused();
    await expectNoAxeViolations(page);
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/^Call saved\. Call back /)).toBeVisible();

    // 8 is Qualified: the lead moves to the Qualified stage.
    await openLead(page, qualified);
    await page.keyboard.press('8');
    await saveAnyway(page);
    await expect(heldLine(page, qualified)).toBeVisible();
    await sendHeld(page);
    // The handover (T2): the present Lead Converter takes the qualified lead and its customer
    // within a moment. The page has gone on to the next lead, says who has the customer now, and
    // never that the lead is not found.
    await expect(
      page.getByText(
        /^Call saved\. The lead moved to Qualified\. .+ looks after this customer now\.$/,
      ),
    ).toBeVisible({ timeout: 40_000 });
    await expect(leadHeading(page, qualified)).toHaveCount(0);
    await expect(page.getByText(/We couldn.t find this lead/)).toHaveCount(0);
    // The customer is in her own list.
    const converterContext = await browser.newContext({
      storageState: storageStatePath('converter'),
    });
    const converter = await converterContext.newPage();
    await expect(async () => {
      await converter.goto('/customers');
      await converter.getByRole('searchbox', { name: 'Find a customer' }).fill(qualified);
      await converter.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(
        dataGrid(converter, 'Customers').getByRole('link', { name: qualified }),
      ).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
    await converterContext.close();

    // N opens the next lead of the queue.
    const open = await page.getByRole('heading', { level: 1 }).textContent();
    await page.keyboard.press('n');
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(open ?? '');
  });

  test('takes an outcome back with Undo, and sends it when the page is left', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await setClocks(context, callingHours('inside'));
    const undone = await addLead(page, 'Bhagwan Das Soni');
    const left = await addLead(page, 'Kesar Bai Gurjar');
    const closed = await addLead(page, 'Suraj Mal Jangid');
    await page.goto('/calling');
    const sends = await heldSends(page, '/calling');

    // Undo opens the lead again with nothing recorded.
    await openLead(page, undone);
    await page.keyboard.press('3');
    await saveAnyway(page);
    await expect(leadHeading(page, undone)).toHaveCount(0);
    await expect(heldLine(page, undone)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expectOpen(page, undone);
    await expect(heldLine(page, undone)).toHaveCount(0);
    expect(sends.outcomes()).toEqual([]);
    const contact = page.getByRole('list', { name: 'Last contact' });
    await expect(contact.getByText('Lead added')).toBeVisible();
    await expect(contact.getByText('Not reachable')).toHaveCount(0);

    // The person goes to another screen before the ten seconds are over: the call is saved.
    await openLead(page, left);
    await page.keyboard.press('3');
    await saveAnyway(page);
    await expect(heldLine(page, left)).toBeVisible();
    await page.getByRole('link', { name: 'Leads', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    await expect(async () => {
      await page.goto('/calling');
      await openLead(page, left);
      await expect(
        page.getByRole('list', { name: 'Last contact' }).getByText('Not reachable'),
      ).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });

    // Closing the page sends it too, and the browser asks before the answer is lost.
    await openLead(page, closed);
    await page.keyboard.press('3');
    await saveAnyway(page);
    await expect(heldLine(page, closed)).toBeVisible();
    const asked: string[] = [];
    page.on('dialog', (dialog) => {
      asked.push(dialog.type());
      void dialog.dismiss();
    });
    await page.evaluate(() => {
      window.setTimeout(() => {
        window.location.reload();
      });
    });
    await expect.poll(() => asked).toEqual(['beforeunload']);
    await expect(page.getByText(/^Call saved\. Next try /)).toBeVisible();
  });

  test('works by hand once the keys are turned off, which this browser remembers', async ({
    page,
    context,
  }) => {
    test.skip(
      projectName() === 'phone',
      'a phone has no keys, and shows neither them nor the tick',
    );
    await setClocks(context, callingHours('inside'));
    const lead = await addLead(page, 'Devi Singh Rathore');
    await page.goto('/calling');
    await openLead(page, lead);
    const tick = page.getByRole('checkbox', { name: 'Use the number keys' });
    await tick.uncheck();
    await page.locator('body').press('3');
    await page.locator('body').press('n');
    await expect(leadHeading(page, lead)).toBeVisible();
    await expect(heldLine(page, lead)).toHaveCount(0);
    await page.reload();
    await expect(tick).not.toBeChecked();
    await (await hydrated(tick)).check();
  });
});

// The Lead Converter works the same screen. The leads added here are hers: the tele-caller's list is
// the one whose weight is measured (leads.spec.ts), so each lead left on it counts there.
test.describe('calling as a Lead Converter', () => {
  test.use(signedInAs('converter'));

  test('saves nothing on the lead being left while another is on its way', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await setClocks(context, callingHours('inside'));
    const first = await addLead(page, 'Ghasi Ram Dhakar');
    const second = await addLead(page, 'Sampat Devi Rebari');
    const third = await addLead(page, 'Lalu Ram Prajapat');
    await page.goto('/calling');
    const sends = await heldSends(page, '/calling');
    const outcome = outcomeButton(page);

    // The second lead's load is slow: the first stays on the page, and no outcome key, with a
    // detail to ask for or without, does anything on it.
    await openLead(page, first);
    await expect(outcome).toBeEnabled();
    const toSecond = await searchFor(page, second);
    sends.holdOtherLeads();
    await toSecond.focus();
    await page.keyboard.press('Enter');
    await sends.held();
    await expect(leadHeading(page, first)).toBeVisible();
    await expect(outcome).toBeDisabled();
    await page.keyboard.press('3');
    await page.keyboard.press('2');
    await sends.release();
    await expectOpen(page, second);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(heldLine(page, first)).toHaveCount(0);
    expect(sends.outcomes()).toEqual([]);

    // The second lead's own save is slow, and the caller goes on to the third meanwhile: the save's
    // answer does not bring the second back over it.
    await expect(outcome).toBeEnabled();
    await page.keyboard.press('3');
    await saveAnyway(page);
    // The next lead opens by itself, and folds the list on a phone.
    await expect(leadHeading(page, second)).toHaveCount(0);
    await openLead(page, third);
    sends.holdOutcomes();
    await sendHeld(page);
    await sends.held();
    await expect(page.getByText(`Saving the call with ${second}.`)).toBeVisible();
    await sends.release();
    await expect(page.getByText(/^Call saved\. Next try /)).toBeVisible();
    await expect(leadHeading(page, third)).toBeVisible();
    expect(sends.outcomes()).toHaveLength(1);

    // Two leads asked for one after the other: only the last one opens.
    const toFirst = await searchFor(page, first);
    const opened: string[] = [];
    await page.exposeFunction('noteOpened', (lead: string) => opened.push(lead));
    await page.evaluate(() => {
      const note = (window as unknown as { noteOpened: (lead: string) => void }).noteOpened;
      new MutationObserver(() => {
        note(document.querySelector('h1')?.textContent ?? '');
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    sends.holdOtherLeads();
    await toFirst.focus();
    await page.keyboard.press('n');
    await sends.held();
    await page.keyboard.press('Enter');
    await sends.release();
    await expectOpen(page, first);
    expect(opened.filter((lead) => !lead.includes(third) && !lead.includes(first))).toEqual([]);

    // A lead that does not load frees the keys, and the outcome is the open lead's.
    await expect(outcome).toBeEnabled();
    sends.holdOtherLeads();
    await page.keyboard.press('n');
    await sends.held();
    await expect(outcome).toBeDisabled();
    await sends.drop();
    await expect(outcome).toBeEnabled();
    await expect(leadHeading(page, first)).toBeVisible();
    // The page says once that nothing came through, and reads it again by one press.
    await expect(page.getByText('There is no signal', { exact: true })).toHaveCount(1);
    await expectNoAxeViolations(page);
    await page.keyboard.press('3');
    await saveAnyway(page);
    await expect(heldLine(page, first)).toBeVisible();
    await sendHeld(page);
    await expect.poll(() => sends.outcomes().length).toBe(2);
  });

  test('saves one call for one press, however long it is held and however soon it comes again', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    await setClocks(context, callingHours('inside'));
    const held = await addLead(page, 'Devi Lal Bhil');
    const twice = await addLead(page, 'Nathu Ram Regar');
    const last = await addLead(page, 'Gulab Devi Mali');
    await page.goto('/calling');
    const sends = await heldSends(page, '/calling');
    const saved = async (name: string, count: number) => {
      await expect(heldLine(page, name)).toBeVisible();
      await sendHeld(page);
      await expect(page.getByText(/^Call saved\. /)).toBeVisible();
      expect(sends.outcomes()).toHaveLength(count);
    };

    if (projectName() !== 'phone') {
      // A key held for two seconds: the keyboard sends it some thirty times a second.
      await openLead(page, held);
      await callFromHere(page);
      for (let n = 0; n < 60; n += 1) {
        await page.keyboard.down('3');
        await page.waitForTimeout(33);
      }
      await page.keyboard.up('3');
      await expect(notCalled(page)).toHaveCount(0);
      await saved(held, 1);
    }
    const before = sends.outcomes().length;

    // Pressed twice: the second lands on the next customer, whom nobody called, and only asks.
    await openLead(page, twice);
    await callFromHere(page);
    const press = () =>
      projectName() === 'phone' ? outcomeButton(page).tap() : page.keyboard.press('3');
    await press();
    await expect(leadHeading(page, twice)).toHaveCount(0);
    await expect(outcomeButton(page)).toBeEnabled();
    await press();
    await expect(notCalled(page)).toBeVisible();
    await notCalled(page).getByRole('button', { name: 'Not now' }).click();
    await saved(twice, before + 1);

    // By the pointer too.
    await openLead(page, last);
    await callFromHere(page);
    await outcomeButton(page).dblclick({ delay: 20 });
    await expect(leadHeading(page, last)).toHaveCount(0);
    if ((await notCalled(page).count()) > 0) {
      await notCalled(page).getByRole('button', { name: 'Not now' }).click();
    }
    await saved(last, before + 2);
  });

  test('names the customer whose call was refused after the next lead opened', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await setClocks(context, callingHours('inside'));
    const refusedLead = await addLead(page, 'Hukam Chand Meena');
    const other = await addLead(page, 'Mangi Devi Bairwa');
    await page.goto('/calling');
    await openLead(page, refusedLead);
    const sends = await heldSends(page, '/calling');
    await page.keyboard.press('3');
    await saveAnyway(page);
    // The next lead opens by itself, and folds the list on a phone.
    await expect(leadHeading(page, refusedLead)).toHaveCount(0);
    await openLead(page, other);
    // The line drops as the call is sent.
    sends.holdOutcomes();
    await sendHeld(page);
    await sends.held();
    await sends.drop();
    const line = page.getByText(`The call with ${refusedLead} may not be saved.`);
    await expect(line).toBeVisible();
    await expect(line).toBeInViewport();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Open the lead' }).click();
    await expectOpen(page, refusedLead);
    await expect(page.getByText('This call may not be saved.', { exact: true })).toBeInViewport();
    // The same outcome again is the same call.
    await outcomeButton(page).click();
    await sendHeld(page);
    await expect(page.getByText(/^Call saved\. Next try /)).toBeVisible();
    const keys = sends.outcomes().map((body) => /"([0-9a-f-]{36})"\]?$/.exec(body)?.[1]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });
});

test.describe('calling as a sales team lead', () => {
  test.use(signedInAs('teamLead'));

  test('opens on the team and opens a caller’s calls', async ({ page }) => {
    await page.goto('/calling');
    await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
    const table = tableOrCards(page, "Your team's calls");
    await expect(rowOf(table, 'Neha Saini')).toBeVisible();
    await expect(page.getByRole('link', { name: 'My calls' })).toBeVisible();
    await expectNoAxeViolations(page);
    await table.getByRole('link', { name: 'Neha Saini' }).click();
    await expect(page.getByRole('link', { name: 'Calling team' })).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: /^Neha Saini in Shakti Supreme: .*calls? to make$/,
        level: 2,
      }),
    ).toHaveCount(1);
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Calling team' }).click();
    await expect(rowOf(table, 'Neha Saini')).toBeVisible();
  });
});

test.describe('calling in the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('shows the caller’s queue, oldest lead first, and its workspace', async ({
    page,
    context,
  }) => {
    // Inside the calling hours, so the call plan in the picture never depends on the wall clock.
    await setClocks(context, callingHours('inside'));
    await page.goto('/calling');
    await expect(leadHeading(page, SNAPSHOT_LEADS[0].name)).toBeVisible();
    await unfoldList(page);
    for (const lead of SNAPSHOT_LEADS) {
      await expect(
        page.getByRole('listitem').getByRole('button', { name: new RegExp(lead.name) }),
      ).toBeVisible();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'calling', { mask: [page.locator('time')] });

    // The company has no line of its own: D shows the number to dial.
    await page.locator('body').press('d');
    await expect(page.getByText('Number to dial')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
