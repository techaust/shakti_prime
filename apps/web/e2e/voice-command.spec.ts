import type { Page } from '@playwright/test';
import type { VoicePageMessage, VoiceRoomMessage } from '@shakti/contracts';
import {
  expect,
  expectNoAxeViolations,
  openVoice,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { seededUsers, VOICE_COMMAND_JOURNEY } from './support/users';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5, PRD AI-03): a spoken request
// becomes proposals the speaker confirms with a tap. The seed (setup/voice-command.ts) filed each
// request through `voice.command.propose` as the person's own Command session, so no model is
// called; here the fake room (`window.shaktiVoiceRoom`, as voice.spec.ts installs it) says which
// group was filed, and the page reads the group itself under the person's sign-in. Confirm runs
// the action as the person, for real.

declare global {
  interface Window {
    voiceCommandEmit?: (message: VoiceRoomMessage) => void;
    voiceCommandSent?: VoicePageMessage[];
  }
}

const J = VOICE_COMMAND_JOURNEY;

/** Installs the fake room and answers the session route, as no LiveKit project serves journeys. */
async function fakeRoom(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.voiceCommandSent = [];
    window.shaktiVoiceRoom = () =>
      Promise.resolve({
        onMessage: (handler: (message: VoiceRoomMessage) => void) => {
          window.voiceCommandEmit = handler;
        },
        onConnection: () => undefined,
        onWeakConnection: () => undefined,
        onSoundBlocked: () => undefined,
        startSound: () => Promise.resolve(),
        send: (message: VoicePageMessage) => {
          window.voiceCommandSent?.push(message);
          return Promise.resolve();
        },
        setMicrophone: () => Promise.resolve(),
        leave: () => Promise.resolve(),
      });
  });
  const session = '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8c0e';
  await page.route('**/api/v1/voice/session', (route) =>
    route.fulfill({
      json: {
        sessionId: session,
        livekit: {
          url: 'wss://livekit.journeys.invalid',
          roomName: session,
          participantToken: 'journeys.room.token',
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        },
        limits: { minutesRemainingToday: 30, maxSessionMinutes: 15 },
      },
    }),
  );
}

/** The worker says a request was filed: the group's id, nothing more. */
async function filed(page: Page, groupId: string): Promise<void> {
  await page.evaluate((id) => {
    window.voiceCommandEmit?.({ type: 'command', groupId: id });
  }, groupId);
}

/** Starts a Command talk with no recording. */
async function startCommand(page: Page): Promise<void> {
  await fakeRoom(page);
  const start = await openVoice(page);
  await expect(page.getByRole('heading', { name: 'Talk to Shakti', level: 1 })).toBeVisible();
  await page.getByLabel('Tell Shakti what to set up').check();
  await page.getByLabel('No recording').check();
  await start.click();
  await expect(page.getByRole('region', { name: 'Your talk' })).toBeVisible();
}

/** The worker goes over to the button and typing, as when the speech service fails. */
async function speechFails(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.voiceCommandEmit?.({ type: 'faults', faults: ['speech'] });
    window.voiceCommandEmit?.({ type: 'state', state: 'push_to_talk' });
  });
}

const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text });

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('confirms a callback, chooses one of two readings, discards one and sees one expired', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const project = projectName();
    const leads = J.leads[project];
    const groups = seededUsers().voiceCommands.groups[project];
    await startCommand(page);

    // A callback for a colleague: in words, with the names read for the viewer.
    await filed(page, groups.callback);
    const callback = card(page, leads.callback.name);
    await expect(callback).toHaveText(
      new RegExp(
        `A callback for ${J.person} on ${leads.callback.name}'s lead in ${leads.callback.village}, ${J.when}\\.`,
      ),
    );
    // Two leads of one name: a choice between them, Confirm held until one is chosen.
    await filed(page, groups.twins);
    const twins = card(page, leads.twins.name);
    await expect(twins.getByRole('radio')).toHaveCount(2);
    await expect(twins.getByText('Choose one, then tap Confirm.')).toBeVisible();
    await expect(twins.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    // One filed when it was no longer open.
    await filed(page, groups.expired);
    await expect(card(page, leads.expired.name)).toContainText(
      'This was not confirmed in time, so nothing was done.',
    );
    await expect(card(page, leads.expired.name).getByRole('button')).toHaveCount(0);
    await filed(page, groups.discard);
    const discard = card(page, leads.discard.name);
    await expect(discard).toContainText(`A follow-up for you on ${leads.discard.name}'s lead`);
    await expectNoAxeViolations(page);
    await snap(page, 'voice-command-cards');

    // Confirm runs the callback as the Executive.
    await callback.getByRole('button', { name: 'Confirm' }).click();
    await expect(callback.getByRole('status')).toHaveText('Confirmed. It is done.');
    // The chosen reading of the two, in its village.
    await twins.getByRole('radio', { name: new RegExp(leads.twins.villages[0]) }).check();
    await twins.getByRole('button', { name: 'Confirm' }).click();
    await expect(twins.getByRole('status')).toHaveText('Confirmed. It is done.');
    await expect(twins).toContainText(`in ${leads.twins.villages[0]}`);
    // Discard puts the request aside; nothing runs.
    await discard.getByRole('button', { name: 'Discard' }).click();
    await expect(discard.getByRole('status')).toHaveText('Put aside. Nothing was done.');
    await expectNoAxeViolations(page);
    await snap(page, 'voice-command-decided');

    // The callback is on the lead's customer, for the colleague named.
    const account = seededUsers().voiceCommands.callbackAccounts[project];
    await page.goto(`/customers/${account}?company=${String(J.company.entityId)}`);
    const tasks = page.getByRole('region', { name: 'Tasks' });
    await expect(tasks).toContainText(`For ${J.person}`);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('types a request in the talk when speech fails, in a box that says it is one', async ({
    page,
  }) => {
    await startCommand(page);
    await speechFails(page);
    const box = page.getByLabel('Type what to set up');
    await expect(box).toHaveAccessibleDescription(
      'What you type here is a task for Shakti, just like what you say. Nothing is done until you tap Confirm.',
    );
    await expectNoAxeViolations(page);
    const words = 'Neha ko kal das baje callback ke liye bolo';
    await box.fill(words);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    // The words go into the talk, whose worker answers them as it answers speech.
    await expect
      .poll(() => page.evaluate(() => window.voiceCommandSent))
      .toEqual([{ type: 'text', text: words }]);
    await expect(box).toHaveValue('');
  });

  test('confirms a lead given to a person', async ({ page }) => {
    const project = projectName();
    const leads = J.leads[project];
    await startCommand(page);
    await filed(page, seededUsers().voiceCommands.groups[project].assignment);
    const assignment = card(page, leads.assignment.name);
    await expect(assignment).toContainText(
      `Give ${leads.assignment.name}'s lead in ${leads.assignment.village} to ${J.person}.`,
    );
    await expectNoAxeViolations(page);
    await assignment.getByRole('button', { name: 'Confirm' }).click();
    await expect(assignment.getByRole('status')).toHaveText('Confirmed. It is done.');
    await snap(page, 'voice-command-gm');
  });
});
