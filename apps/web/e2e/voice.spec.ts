import type { Page } from '@playwright/test';
import type { VoicePageMessage, VoiceRoomMessage } from '@shakti/contracts';
import type { VoiceConnection } from '../src/components/voice/room';
import {
  expect,
  expectNoAxeViolations,
  openVoice,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { answerRecording } from './support/talk';

// Talk to Shakti (docs/03-roadmap-appendix/phase2.md §7.5, PRD AI-03) on a fake room: the page
// reaches its room through a port, and takes the room installed at `window.shaktiVoiceRoom` in
// place of LiveKit's. This journey puts a room there that records what the page sends and lets
// the test speak as the worker and as the network (the LiveKit adapter has its own unit tests). The session route is answered here too, since no LiveKit
// project serves the journeys; the route and the worker are tested on their own (src/voice,
// tests/voice-*.test.ts, apps/voice-agent). The Playbook draft is saved for real.

declare global {
  interface Window {
    voiceSent?: VoicePageMessage[];
    voiceEmit?: (message: VoiceRoomMessage) => void;
    voiceMicrophone?: boolean[];
    voiceConnection?: (connection: VoiceConnection) => void;
    voiceSoundBlocked?: (blocked: boolean) => void;
    voiceWeak?: () => void;
    voiceSoundStarted?: number;
    voiceLeft?: number;
    /** The name of the browser's error when it gives no microphone; undefined when it gives one. */
    voiceNoMicrophone?: string;
  }
}

/**
 * Installs the fake room before the page loads. The session route answers a talk, or, once
 * `refuseNext()` is called, a refusal with that reason for the next start.
 */
async function fakeRoom(page: Page): Promise<{ refuseNext: (reason: string) => void }> {
  let refuse: string | undefined;
  await page.addInitScript(() => {
    window.voiceSent = [];
    window.voiceMicrophone = [];
    window.voiceSoundStarted = 0;
    window.voiceLeft = 0;
    window.shaktiVoiceRoom = () =>
      Promise.resolve({
        onMessage: (handler: (message: VoiceRoomMessage) => void) => {
          window.voiceEmit = handler;
        },
        onConnection: (handler: (connection: VoiceConnection) => void) => {
          window.voiceConnection = handler;
        },
        onWeakConnection: (handler: () => void) => {
          window.voiceWeak = handler;
        },
        onSoundBlocked: (handler: (blocked: boolean) => void) => {
          window.voiceSoundBlocked = handler;
        },
        startSound: () => {
          window.voiceSoundStarted = (window.voiceSoundStarted ?? 0) + 1;
          window.voiceSoundBlocked?.(false);
          return Promise.resolve();
        },
        send: (message: VoicePageMessage) => {
          window.voiceSent?.push(message);
          return Promise.resolve();
        },
        setMicrophone: (on: boolean) => {
          window.voiceMicrophone?.push(on);
          return window.voiceNoMicrophone === undefined
            ? Promise.resolve()
            : Promise.reject(new DOMException('no microphone', window.voiceNoMicrophone));
        },
        leave: () => {
          window.voiceLeft = (window.voiceLeft ?? 0) + 1;
          return Promise.resolve();
        },
      });
  });
  const session = '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a0e';
  await page.route('**/api/v1/voice/session', (route) => {
    if (refuse !== undefined) {
      const reason = refuse;
      refuse = undefined;
      return route.fulfill({
        status: 403,
        json: {
          error: {
            code: 'forbidden',
            message: 'refused',
            requestId: '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a0f',
            details: { reason },
          },
        },
      });
    }
    return route.fulfill({
      json: {
        sessionId: session,
        livekit: {
          url: 'wss://livekit.journeys.invalid',
          roomName: session,
          participantToken: 'journeys.room.token',
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        },
        // Fewer than the server's own count, so the journey sees the day's minutes read again.
        limits: { minutesRemainingToday: 20, maxSessionMinutes: 15 },
      },
    });
  });
  return {
    refuseNext: (reason) => {
      refuse = reason;
    },
  };
}

/** The worker says something in the room. */
async function worker(page: Page, message: VoiceRoomMessage): Promise<void> {
  await page.evaluate((m) => {
    window.voiceEmit?.(m);
  }, message);
}

const sent = (page: Page) => page.evaluate(() => window.voiceSent ?? []);

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('answers the recording question, talks, sees captions and cards, and saves a Teach draft', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const session = await fakeRoom(page);
    const start = await openVoice(page);
    await expect(page.getByRole('heading', { name: 'Talk to Shakti', level: 1 })).toBeVisible();
    await expect(page.getByText('Answer the question about the recording first.')).toBeVisible();
    // No talk starts without the recording answer.
    await expect(start).toBeDisabled();
    await expectNoAxeViolations(page);
    await snap(page, 'voice-start');

    await page.getByRole('radio', { name: 'Teach Shakti how we work' }).check();
    await answerRecording(page, 'No recording');
    await expect(start).toBeEnabled();
    await start.click();

    const live = page.getByRole('group', { name: 'Your talk' });
    await expect(live).toBeVisible();
    // What Shakti is doing is the page's own title, in words.
    const doing = page.getByRole('heading', { level: 1 });
    await expect(doing).toHaveText('Shakti is listening');
    expect(await page.evaluate(() => window.voiceMicrophone)).toEqual([true]);

    await worker(page, { type: 'state', state: 'speaking' });
    await worker(page, {
      type: 'caption',
      speaker: 'person',
      text: 'Subsidy kab milti hai, yeh customers ko kaise batayein?',
      final: true,
    });
    await worker(page, {
      type: 'caption',
      speaker: 'shakti',
      text: 'Ji, pehle bataiye yeh kis ke liye hai: customers ya staff?',
      final: true,
    });
    await worker(page, { type: 'minutes', minutesLeft: 12 });
    await expect(doing).toHaveText('Shakti is speaking');
    const captions = page.getByRole('region', { name: 'What was said' });
    await expect(captions.getByText('Ji, pehle bataiye', { exact: false })).toBeVisible();
    // The talk's own minutes, apart from the day's: 3 of the 20 left today used.
    await expect(
      page.getByText('12 minutes left in this talk. 17 minutes left today.'),
    ).toBeVisible();

    // An answer's records, under the answer they belong to, each a link to its screen.
    await worker(page, {
      type: 'cards',
      cards: [
        {
          kind: 'pipeline_stage',
          id: '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8b01',
          label: 'Qualified',
          entityId: 1,
          accountId: null,
        },
      ],
    });
    await expect(
      captions
        .getByRole('listitem')
        .filter({ hasText: 'Ji, pehle bataiye' })
        .getByRole('list', { name: 'Where this comes from' })
        .getByRole('link', { name: /Qualified/ }),
    ).toHaveAttribute('href', '/leads/board');
    await expectNoAxeViolations(page);
    await snap(page, 'voice-live');

    // The network drops and comes back; the browser holds Shakti's voice until sound is turned on.
    await page.evaluate(() => {
      window.voiceConnection?.('reconnecting');
    });
    await expect(page.getByText('The connection dropped', { exact: true })).toBeVisible();
    await page.evaluate(() => {
      window.voiceConnection?.('connected');
    });
    await expect(page.getByText('The connection dropped', { exact: true })).toHaveCount(0);
    await page.evaluate(() => {
      window.voiceSoundBlocked?.(true);
    });
    await page.getByRole('button', { name: 'Turn on sound' }).click();
    await expect(page.getByRole('button', { name: 'Turn on sound' })).toHaveCount(0);
    expect(await page.evaluate(() => window.voiceSoundStarted)).toBe(1);

    // The speech service fails: the screen names our side, never the person's connection.
    await worker(page, { type: 'faults', faults: ['speech'] });
    await worker(page, { type: 'state', state: 'push_to_talk' });
    await expect(
      page.getByText('Shakti cannot hear speech right now.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('Your connection has been weak in this talk.')).toHaveCount(0);
    await expect(doing).toHaveText('Hold the button to speak');
    await expect(
      page.getByText('Hold the button while you speak, or type. Your talk goes on.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // Speaking back and answering fail with their own sentences, and each goes when it is well.
    await worker(page, { type: 'faults', faults: ['voice', 'reply'] });
    await expect(page.getByText('Shakti cannot speak right now', { exact: false })).toBeVisible();
    await expect(page.getByText('Shakti cannot answer right now.', { exact: false })).toBeVisible();
    await expect(
      page.getByText('Shakti cannot hear speech right now.', { exact: false }),
    ).toHaveCount(0);

    // The person's own connection stays weak: the page tells the worker, which says so.
    await page.evaluate(() => {
      window.voiceWeak?.();
    });
    await expect.poll(() => sent(page)).toEqual([{ type: 'weak_connection' }]);
    await worker(page, { type: 'faults', faults: ['network'] });
    await expect(page.getByText('Your connection has been weak in this talk.')).toBeVisible();
    await expect(page.getByText('Shakti cannot answer right now.', { exact: false })).toHaveCount(
      0,
    );
    // The microphone is off until the hold button is held.
    await expect.poll(() => page.evaluate(() => window.voiceMicrophone?.at(-1))).toBe(false);
    const hold = page.getByRole('button', { name: 'Hold to talk' });
    await hold.focus();
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await page.getByLabel('Or type it here').fill('Aur dealers ke liye?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .poll(() => sent(page))
      .toEqual([
        { type: 'weak_connection' },
        { type: 'push_to_talk', held: true },
        { type: 'push_to_talk', held: false },
        { type: 'text', text: 'Aur dealers ke liye?' },
      ]);

    // Teach's drafts: asked for, shown, and saved by the person through the Playbook.
    await page.getByRole('button', { name: 'Make drafts' }).click();
    await expect.poll(async () => (await sent(page)).at(-1)).toEqual({ type: 'make_drafts' });
    const title = `Subsidy timing ${projectName()} ${Date.now().toString(36)}`;
    await worker(page, {
      type: 'draft',
      draft: {
        id: '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8b02',
        type: 'faq',
        audience: 'customer',
        title,
        text: 'The subsidy is paid after the electricity company inspects the installation.',
      },
    });
    const draft = page.getByRole('article', { name: title });
    await expect(page.getByRole('heading', { name: 'One rule to check' })).toBeVisible();
    await expect(draft.getByText('Common question for Customers')).toBeVisible();
    // Shakti may have heard a word wrongly, so it can be put right before it is kept.
    const rule = `The subsidy is paid after the inspection, ${projectName()}.`;
    await draft.getByLabel('The rule').fill(rule);
    await expectNoAxeViolations(page);
    await snap(page, 'voice-rules', { mask: [draft.getByLabel('Short name')] });

    // The worker ends the talk at its time: the page says why, and the rule still waits there.
    await worker(page, { type: 'minutes', minutesLeft: 0 });
    await expect(page.getByText('No time left in this talk', { exact: false })).toBeVisible();
    await worker(page, { type: 'ended', reason: 'time_up' });
    await expect(page.getByRole('heading', { name: 'The talk has ended', level: 1 })).toBeVisible();
    await expect(page.getByText('This talk reached its time.', { exact: false })).toBeVisible();
    await expect(page.getByText('No recording was kept.', { exact: false })).toBeVisible();
    await draft.getByRole('button', { name: 'Keep this rule' }).click();
    await expect(page.getByText(`“${title}” waits in the Playbook.`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Every rule is checked' })).toBeVisible();
    await expectNoAxeViolations(page);
    expect(await page.evaluate(() => window.voiceLeft)).toBe(1);
    // The day's minutes come from the server again (this journey's talks write nothing there),
    // and the recording question is asked again before the next talk.
    await expect(page.getByText('30 minutes left today', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Start another talk' }).click();
    await expect(page.getByRole('radio', { name: 'No recording' })).not.toBeChecked();
    await expect(page.getByRole('radio', { name: 'Yes, keep it' })).not.toBeChecked();
    await expect(start).toBeDisabled();
    await answerRecording(page, 'No recording');
    await expect(start).toBeEnabled();

    // Another talk, whose connection is lost for good: the page leaves the room and says so.
    await start.click();
    await expect(live).toBeVisible();
    await page.evaluate(() => {
      window.voiceConnection?.('lost');
    });
    await expect(page.getByText('The connection was lost', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => window.voiceLeft)).toBe(2);
    await page.getByRole('button', { name: 'Start another talk' }).click();
    await expect(start).toBeDisabled();

    // A start the BOS refuses: the reason, and the recording question asked again.
    session.refuseNext('voice_cap_reached');
    await answerRecording(page, 'Yes, keep it');
    await start.click();
    await expect(page.getByText("You have used today's time for talking to Shakti.")).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Yes, keep it' })).not.toBeChecked();
    await expect(start).toBeDisabled();
    await page.goto('/knowledge/playbook');
    await page.getByRole('link', { name: new RegExp(title) }).click();
    await expect(page.getByRole('region', { name: title, exact: true })).toContainText(rule);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  /** What a person does when a start finds no signal: the page and its two ways on. */
  async function noSignal(page: Page): Promise<void> {
    const start = page.getByRole('button', { name: 'Start talking' });
    await answerRecording(page, 'No recording');
    await start.click();
    await expect(
      page.getByText('Shakti could not join the talk. Check your network, then start again.'),
    ).toBeVisible();
    // Still the page, with the box to type in, and the keyboard goes on where it was.
    await expect(page.getByRole('heading', { name: 'Talk to Shakti', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Ask in writing instead' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'No recording' })).not.toBeChecked();
    await expect(start).toBeDisabled();
    await expect(page.getByRole('group', { name: 'Talk to Shakti' })).toBeFocused();
  }

  test('with no signal on a page just opened, a start says so and the page stays', async ({
    page,
  }) => {
    // Nothing has failed on this page before, so nothing a failure shows was fetched for another.
    await fakeRoom(page);
    await openVoice(page);
    await page.waitForLoadState('networkidle');
    await page.context().setOffline(true);
    await noSignal(page);
  });

  test('a talk whose signal goes keeps what was said, and the way to type', async ({ page }) => {
    await fakeRoom(page);
    const start = await openVoice(page);
    await answerRecording(page, 'No recording');
    await start.click();
    await expect(page.getByRole('group', { name: 'Your talk' })).toBeVisible();
    await worker(page, {
      type: 'caption',
      speaker: 'person',
      text: 'How many pumps are left?',
      final: true,
    });
    await page.context().setOffline(true);
    await page.evaluate(() => {
      window.voiceConnection?.('lost');
    });
    await expect(page.getByText('The connection was lost', { exact: false })).toBeVisible();
    await expect(page.getByText('How many pumps are left?')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Ask in writing instead' })).toBeVisible();
  });

  test('a talk with no microphone says what to do and leaves nothing open', async ({ page }) => {
    await fakeRoom(page);
    const start = await openVoice(page);
    const typed = page.getByRole('region', { name: 'Ask in writing instead' });
    const cases = [
      [
        'NotAllowedError',
        'The browser did not let Shakti use the microphone',
        'Microphone to Allow',
      ],
      ['NotFoundError', 'No microphone was found', 'Connect a headset'],
      ['NotReadableError', 'The microphone is in use', 'Close the other call'],
    ] as const;
    for (const [at, [name, says, helps]] of cases.entries()) {
      await page.evaluate((n) => {
        window.voiceNoMicrophone = n;
      }, name);
      await answerRecording(page, 'No recording');
      await start.click();
      await expect(page.getByText(says, { exact: true })).toBeVisible();
      await expect(page.getByText(helps, { exact: false })).toBeVisible();
      // The room is left, the question is asked again, and the person can go on in writing.
      expect(await page.evaluate(() => window.voiceLeft)).toBe(at + 1);
      await expect(page.getByRole('radio', { name: 'No recording' })).not.toBeChecked();
      await expect(start).toBeDisabled();
      await expect(typed).toBeVisible();
      await expectNoAxeViolations(page);
    }
  });

  test('a talk that cannot start, a Command one too, offers a typed question that Ask answers', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const session = await fakeRoom(page);
    // What the page sends to Ask: the question and its conversation, never the talk's mode.
    const asked: unknown[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/api/v1/ask')) asked.push(request.postDataJSON());
    });
    const start = await openVoice(page);
    const typed = page.getByRole('region', { name: 'Ask in writing instead' });
    await expect(typed).toHaveCount(0);

    session.refuseNext('voice_unavailable');
    await page.getByRole('radio', { name: 'Tell Shakti what to set up' }).check();
    await answerRecording(page, 'No recording');
    await start.click();
    await expect(
      page.getByText('Talking to Shakti is not working right now.', { exact: false }),
    ).toBeVisible();
    await expect(typed).toBeVisible();
    await expectNoAxeViolations(page);

    const question = `How many open leads are in each stage, ${projectName()} ${Date.now().toString(36)}?`;
    await typed.getByLabel('Your question').fill(question);
    await typed.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(typed.getByRole('article')).toContainText(/has \d+ open leads/, {
      timeout: 45_000,
    });
    await expect(
      typed.getByRole('region', { name: 'Where this comes from' }).getByText('Stage of a lead'),
    ).toBeVisible();
    expect(asked).toEqual([{ conversationId: null, question }]);
    // Nothing was typed into a talk, and no spoken task was filed.
    expect(await sent(page)).toEqual([]);
    await expectNoAxeViolations(page);

    // A talk that starts takes the page again.
    await answerRecording(page, 'No recording');
    await start.click();
    await expect(page.getByRole('group', { name: 'Your talk' })).toBeVisible();
    await expect(typed).toHaveCount(0);
  });
});

test.describe('as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('does not see Talk to Shakti', async ({ page }) => {
    await page.goto('/voice');
    await expect(page.getByRole('heading', { name: 'Talk to Shakti', level: 1 })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Talk to Shakti' })).toHaveCount(0);
  });
});
