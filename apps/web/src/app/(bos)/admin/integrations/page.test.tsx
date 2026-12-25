import type { IntegrationHealthResponse } from '@shakti/contracts';
import { createFormatter, createTranslator, NextIntlClientProvider } from 'next-intl';
import { PassThrough } from 'node:stream';
import { text } from 'node:stream/consumers';
import type { ReactNode } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../../messages/en.json';
import type { ActionResult } from '../../../../actions/result';
import { HEALTHY, minutesAgo } from '../../../../observability/connections.fixture';
import IntegrationsPage from './page';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getFormatter: () => Promise.resolve(createFormatter({ locale: 'en', timeZone: 'Asia/Kolkata' })),
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({
        locale: 'en',
        messages: en,
        namespace: namespace as 'systems',
        timeZone: 'Asia/Kolkata',
      }),
    ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../../../screens/access', () => ({
  screenAccess: () => Promise.resolve({ access: { entities: [] } }),
  companyNames: () => ({ 1: 'Shakti Supreme' }),
  screenTitle: vi.fn(),
}));
// The frame puts a title and its buttons where it keeps them; here they stand one after another.
vi.mock('../../../../components/shell/page', () => ({
  Page: ({ title, description, children }: Record<string, ReactNode>) => (
    <main>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
    </main>
  ),
}));
vi.mock('../../../../actions/admin', () => ({ replayDeadLetter: vi.fn() }));
vi.mock('../../../../actions/files', () => ({ recheckFiles: vi.fn() }));
const health = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../../../actions/integrations', () => ({
  integrationHealth: health.read,
  deliveryCheck: vi.fn(),
  runDeliveryCheck: vi.fn(),
  processWebhookAgain: vi.fn(),
}));

/** The page over one answer of the health check, as the words a person reads. */
async function pageOver(read: ActionResult<IntegrationHealthResponse>): Promise<string> {
  health.read.mockResolvedValue(read);
  const page = await IntegrationsPage();
  const out = new PassThrough();
  const html = text(out);
  await new Promise<void>((resolve, reject) => {
    const stream = renderToPipeableStream(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {page}
      </NextIntlClientProvider>,
      {
        onAllReady: () => {
          stream.pipe(out);
          resolve();
        },
        onError: reject,
      },
    );
  });
  return (await html).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
}
const over = (changed: Partial<IntegrationHealthResponse> = {}) =>
  pageOver({ ok: true, data: { ...HEALTHY, ...changed } });

/** The answer's own line, which a screen reader is told of as well. */
const answerOf = (page: string) =>
  (/<span role="status">(.*?)<\/span>/.exec(page)?.[1] ?? '').replace(/<[^>]*>/g, '').trim();
const provider = (
  name: IntegrationHealthResponse['webhooks']['providers'][number]['provider'],
  changed: Partial<IntegrationHealthResponse['webhooks']['providers'][number]>,
): Partial<IntegrationHealthResponse> => ({
  webhooks: {
    ...HEALTHY.webhooks,
    providers: HEALTHY.webhooks.providers.map((p) =>
      p.provider === name ? { ...p, ...changed } : p,
    ),
  },
});

describe('Is everything working?', () => {
  it('says Yes when every connection is shown to work, and lists nothing to do', async () => {
    const page = await over();
    expect(answerOf(page)).toMatch(/^Yes\. All 8 connections that are set up work\./);
    expect(page).toContain('Checked at ');
    expect(page).toContain('Last or since');
    expect(page).not.toContain('What to do');
  });

  it('says Yes and names a connection that is rightly quiet, with since when', async () => {
    const page = await over(
      provider('google_leadform', {
        received24h: 0,
        processed24h: 0,
        lastReceivedAt: minutesAgo(3 * 24 * 60),
        lastProcessedAt: minutesAgo(3 * 24 * 60),
      }),
    );
    expect(answerOf(page)).toMatch(
      /^Yes\. 7 of 8 connections work\. Google forms is quiet, which can be right\./,
    );
    expect(page).toContain('Nothing has come in for a day.');
    expect(page).toContain('Since <time');
  });

  it('says No and names what is not well, and gives each line what to press', async () => {
    const [computer] = HEALTHY.connectors;
    if (computer === undefined) throw new Error('the fixture has a computer');
    const page = await over({
      connectors: [{ ...computer, health: 'silent', lastHeartbeatAt: minutesAgo(90) }],
    });
    expect(answerOf(page)).toMatch(/^No\. Tally needs a person\./);
    expect(page).not.toContain('Yes.');
    expect(page).toContain('Accounts computer sends nothing from Tally');
    expect(page).toContain('Silent since ');
    expect(page).toContain('Records of Shakti Supreme are not coming in.');
    expect(page).toMatch(/href="\/admin\/integrations\/tally"[^>]*>See the computer</);
  });

  it('says No over messages that are all turned away, whatever else is well', async () => {
    const page = await over(
      provider('meta_whatsapp', {
        received24h: 0,
        processed24h: 0,
        refused24h: 30,
        lastReceivedAt: minutesAgo(2_000),
        lastProcessedAt: minutesAgo(2_000),
        refusedAt: [minutesAgo(1), minutesAgo(2), minutesAgo(3)],
      }),
    );
    expect(answerOf(page)).toMatch(/^No\. WhatsApp needs a person\./);
    expect(page).toContain('WhatsApp: the last messages were turned away');
  });

  it('says No once the settings of a system that worked are gone, never "Not set up"', async () => {
    // The reviewer's case: every setting of the five systems missing, 39 messages in today.
    const page = await over({
      webhooks: {
        ...HEALTHY.webhooks,
        providers: HEALTHY.webhooks.providers.map((p) => ({ ...p, configured: false })),
      },
    });
    expect(answerOf(page)).toMatch(/^No\. WhatsApp, .* and Talk to Shakti need a person\./);
    expect(page).not.toContain('Yes.');
    expect(page).toContain('WhatsApp: one of its settings is missing');
    expect(page).toContain('Tell the developer.');
    expect(page).not.toContain('Not set up');
  });

  it('says No over messages to a number no company has, though another company’s go through', async () => {
    const page = await over(
      provider('meta_whatsapp', {
        failures: [{ cause: 'number_unknown', count: 12, oldestAt: minutesAgo(50), again: [] }],
      }),
    );
    expect(answerOf(page)).toMatch(/^No\. WhatsApp needs a person\./);
    expect(page).toContain('12 WhatsApp messages came to a number no company has here');
    expect(page).toContain('Tell the developer, who finds the number');
    expect(page).toMatch(/href="\/admin\/integrations\/details#integrations-webhooks"/);
  });

  it('says No over calls that reached nobody, behind others that came in, and what to do', async () => {
    const lost = (cause: 'number_unknown' | 'number_shared' | 'call_unreadable', count = 9) =>
      over(
        provider('exotel_incoming', {
          failures: [{ cause, count, oldestAt: minutesAgo(40 * 60), again: [] }],
        }),
      );
    const unknown = await lost('number_unknown');
    expect(answerOf(unknown)).toMatch(/^No\. Calls needs a person\./);
    expect(unknown).toContain('9 calls came to a number no company has here');
    expect(unknown).toContain('The first came in <time');
    expect(unknown).toContain(
      'In the last 3 days. Nobody here saw them. The list of the calling service shows who called and which number: call them back. Then add the number to its company in Settings, under Companies, or ask the developer to have it switched off.',
    );
    expect(unknown).toMatch(/href="\/settings\/companies"[^>]*>Open Companies</);
    const shared = await lost('number_shared', 1);
    expect(shared).toContain('1 call came to a number that more than one company has');
    expect(shared).toMatch(/href="\/settings\/companies"[^>]*>Open Companies</);
    const unreadable = await lost('call_unreadable');
    expect(unreadable).toContain('9 calls came in that could not be read');
    for (const page of [unknown, shared, unreadable]) expect(page).not.toContain('Yes.');
  });

  it('names what was turned away though it works again, and where to fetch it', async () => {
    const page = await over(
      provider('google_leadform', {
        refused24h: 30,
        turnedAwayLately: 30,
        refusedAt: [minutesAgo(30), minutesAgo(31), minutesAgo(32)],
      }),
    );
    expect(answerOf(page)).toMatch(
      /^Yes\. All 8 connections that are set up work\. Some messages were turned away in the last 3 days\. See What to do\./,
    );
    expect(page).toContain('Google forms: 30 messages were turned away');
    expect(page).toContain('Look for the leads in Google Ads, under the form');
  });

  it('never says Yes when a connection could not be checked', async () => {
    const page = await over({ unread: ['messaging'] });
    expect(answerOf(page)).toMatch(/^Nothing shows yet whether WhatsApp works\./);
    expect(page).toContain('Not known');
  });

  it('leaves a system with no settings on the server out of the count', async () => {
    const page = await over(
      provider('livekit', { configured: false, lastReceivedAt: null, lastProcessedAt: null }),
    );
    expect(answerOf(page)).toMatch(/^Yes\. All 7 connections that are set up work\./);
    expect(page).toContain('Not set up');
    expect(page).toContain('The developer has not set it up yet.');
  });

  it('says that a person stopped Talk to Shakti, since when, and what it spent today', async () => {
    const page = await over({
      voiceStoppedAt: minutesAgo(120),
      aiSpend: {
        ...HEALTHY.aiSpend,
        voice: { ...HEALTHY.aiSpend.voice, today: '12.50', talksToday: 2 },
      },
    });
    expect(answerOf(page)).toContain('Talk to Shakti is quiet, which can be right.');
    expect(page).toContain('Stopped by a person.');
    expect(page).toContain('₹12.50 spent today');
  });

  it('names the company Tally is closed for, though another comes in', async () => {
    const [computer] = HEALTHY.connectors;
    if (computer === undefined) throw new Error('the fixture has a computer');
    const closed = { ...computer, reachable: false, unreachableSince: minutesAgo(120) };
    const page = await over({ connectors: [closed, { ...computer, entityId: 2 }] });
    expect(page).toContain(
      'The office computer answers, and Tally is closed there for Shakti Supreme.',
    );
    const none = await over({ connectors: [{ ...computer, lag: 90_000, lastBatchAt: null }] });
    expect(answerOf(none)).toMatch(/^Nothing shows yet whether Tally works\./);
    expect(none).toContain(
      'Tally has changes for Shakti Supreme, and no record came in for a day.',
    );
  });

  it('never says that no computer exists, only that none reads what is viewed', async () => {
    // One company is viewed: a computer that reads others only is not told of.
    const page = await over({ connectors: [] });
    expect(page).toContain('No office computer reads this company yet.');
  });

  it('says at WhatsApp that customers get no answers, and sends again what was held back', async () => {
    const outbox = (changed: Partial<IntegrationHealthResponse['outbox']['byType'][number]>) => ({
      outbox: {
        ...HEALTHY.outbox,
        byType: [
          {
            type: 'messaging.message.requested',
            pending: 0,
            due: 0,
            deadLettered: 0,
            oldestPendingAt: null,
            ...changed,
          },
        ],
      },
    });
    const waiting = await over(outbox({ pending: 4, due: 4, oldestPendingAt: minutesAgo(120) }));
    expect(answerOf(waiting)).toMatch(/^No\. WhatsApp needs a person\./);
    expect(waiting).toContain('Messages to customers are not being sent');
    expect(waiting).toContain('Answers written here have waited over an hour');
    expect(waiting).not.toContain('Updates have waited');
    const held = await over({
      ...outbox({ deadLettered: 2 }),
      deadLetters: {
        total: 2,
        items: [1, 2].map((n) => ({
          eventId: `0197a000-0000-7000-8000-00000000010${String(n)}`,
          type: 'messaging.message.requested',
          entityId: 1,
          aggregateType: 'whatsapp_thread',
          aggregateId: 't',
          attempts: 10,
          errorCode: 'integration_unavailable',
          createdAt: minutesAgo(400),
          deadLetteredAt: minutesAgo(90),
        })),
        nextCursor: null,
      },
    });
    expect(answerOf(held)).toMatch(/^No\. WhatsApp needs a person\./);
    expect(held).toContain('2 messages to customers were held back');
    expect(held).toContain('aria-label="Send again: WhatsApp"');
    expect(held).not.toContain('updates were held back');
  });

  it('gives no number of late updates that it does not know', async () => {
    const page = await over({
      outbox: {
        ...HEALTHY.outbox,
        byType: [
          {
            type: 'crm.lead.created',
            pending: 26,
            due: 26,
            deadLettered: 0,
            oldestPendingAt: minutesAgo(120),
          },
        ],
      },
    });
    expect(page).toContain('Updates have waited over an hour');
    expect(page).not.toMatch(/2[56] updates/);
  });

  it('keeps the page when the whole read failed, and offers to try again', async () => {
    const page = await pageOver({ ok: false, error: 'internal', reference: 'REF-1' });
    expect(page).toContain('Is everything working?');
    expect(answerOf(page)).toBe('The connections could not be checked.');
    expect(page).toContain('The connections could not be checked');
    expect(page).toContain('Try again');
    expect(page).toContain('REF-1');
    // Nothing is known, so nothing is claimed of any connection.
    expect(page).not.toMatch(/>(Working|Quiet)</);
  });
});
