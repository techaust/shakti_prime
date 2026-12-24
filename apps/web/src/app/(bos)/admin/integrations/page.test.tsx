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
  const { default: IntegrationsPage } = await import('./page');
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

describe('Is everything working?', () => {
  it('says Yes when nothing needs a person, and lists nothing to do', async () => {
    const page = await over();
    expect(page).toContain('Yes. All connections are working.');
    expect(page).toContain('Checked at ');
    expect(page).not.toContain('What to do');
  });

  it('says No with how many, and gives each line what to press', async () => {
    const [computer] = HEALTHY.connectors;
    if (computer === undefined) throw new Error('the fixture has a computer');
    const page = await over({
      connectors: [{ ...computer, health: 'silent', lastHeartbeatAt: minutesAgo(90) }],
    });
    expect(page).toContain('No. 1 of 8 connections needs a person.');
    expect(page).not.toContain('Yes.');
    expect(page).toContain('Accounts computer sends nothing from Tally');
    expect(page).toContain('Silent since ');
    expect(page).toContain('Records of Shakti Supreme are not coming in.');
    expect(page).toMatch(/href="\/admin\/integrations\/tally"[^>]*>See the computer</);
  });

  it('never says Yes when a connection could not be checked', async () => {
    const page = await over({ unread: ['messaging'] });
    expect(page).not.toContain('Yes.');
    expect(page).toContain('One connection could not be checked.');
    expect(page).toContain('Not checked');
  });

  it('keeps the page when the whole read failed, and offers to try again', async () => {
    const page = await pageOver({ ok: false, error: 'internal', reference: 'REF-1' });
    expect(page).toContain('Is everything working?');
    expect(page).not.toContain('Yes.');
    expect(page).toContain('8 connections could not be checked.');
    expect(page).toContain('The connections could not be checked');
    expect(page).toContain('Try again');
    expect(page).toContain('REF-1');
    // Nothing is known, so nothing is claimed of any connection.
    expect(page).not.toMatch(/>(Working|Quiet)</);
  });
});
