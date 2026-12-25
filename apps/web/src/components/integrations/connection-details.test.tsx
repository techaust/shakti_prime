import type { IntegrationHealthResponse } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { HEALTHY, minutesAgo } from '../../observability/connections.fixture';
import { AiSpend, ConnectionDetails } from './connection-details';

vi.mock('../../actions/integrations', () => ({
  integrationHealth: vi.fn(),
  deliveryCheck: vi.fn(),
  runDeliveryCheck: vi.fn(),
  processWebhookAgain: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../actions/admin', () => ({ replayDeadLetter: vi.fn() }));

const spend: IntegrationHealthResponse['aiSpend'] = {
  today: '0.00',
  monthToDate: '0.00',
  byAgent: [],
  voice: { today: '0.00', monthToDate: '0.00', talksToday: 0, talksMonthToDate: 0 },
};

const render = (oneCompany: boolean): string =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <AiSpend spend={spend} companies={{ 1: 'Shakti Supreme' }} oneCompany={oneCompany} />
    </NextIntlClientProvider>,
  );

describe('AI spend on Integration health', () => {
  it('says at one company that talks across several are not in its voice spend', () => {
    expect(render(true)).toContain(en.agents.voice.acrossCompanies);
    expect(render(false)).toContain('₹0.00 in 0 talks');
    expect(render(false)).not.toContain(en.agents.voice.acrossCompanies);
  });
});

const details = (changed: Partial<IntegrationHealthResponse>): string =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ConnectionDetails
        initial={{ ...HEALTHY, ...changed }}
        companies={{ 1: 'Shakti Supreme' }}
        oneCompany={false}
      />
    </NextIntlClientProvider>,
  );

describe('Connections in detail', () => {
  it('lists what reached nobody, a line each with its system and why', () => {
    const causes = ['number_unknown', 'number_shared', 'call_unreadable', 'caller_hidden'] as const;
    const page = details({
      webhooks: {
        ...HEALTHY.webhooks,
        reachedNobody: {
          total: 4,
          items: causes.map((cause, i) => ({
            inboxId: `0197a000-0000-7000-8000-00000000020${String(i)}`,
            provider: 'exotel_incoming',
            cause,
            receivedAt: minutesAgo(60 * i),
            messages: 1,
          })),
        },
      },
    });
    expect(page).toContain('Messages and calls that reached nobody');
    expect(page).toContain('4 messages and calls');
    for (const why of [
      'No company has the number here',
      'More than one company has the number',
      'The call could not be read',
      'The caller hid their number',
    ]) {
      expect(page).toContain(why);
    }
    expect(details({})).not.toContain('Messages and calls that reached nobody');
  });

  it('says that every message was sent only while none waits and none is held back', () => {
    const outbox = (pending: number, deadLettered: number) =>
      details({
        outbox: {
          ...HEALTHY.outbox,
          byType: [
            {
              type: 'messaging.message.requested',
              pending,
              due: pending,
              deadLettered,
              oldestPendingAt: pending === 0 ? null : minutesAgo(3),
            },
          ],
        },
      });
    expect(outbox(0, 0)).toContain('Every message was sent.');
    const waiting = outbox(3, 0);
    expect(waiting).not.toContain('Every message was sent.');
    expect(waiting).toContain('Waiting to go out:');
    expect(waiting).not.toContain('Held back after ten tries:');
    const held = outbox(0, 2);
    expect(held).not.toContain('Every message was sent.');
    expect(held).toContain('Held back after ten tries:');
  });
});
