import type { MyProgressDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToReadableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { CallerSection, LeadSection } from './sections';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'home' }),
    ),
}));

const COMPANIES = { 1: 'Shakti Supreme' };
/** A section and the server components inside it, waited for as the page waits for them. */
async function render(section: Promise<React.ReactNode>): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await section}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

describe('Home of somebody in no team', () => {
  it('gives a team lead one reason for their team and its queues, never that nobody calls', async () => {
    const html = await render(
      LeadSection({
        teams: [],
        queues: [],
        period: 'day',
        metric: 'calls',
        companies: COMPANIES,
      }),
    );
    expect(html).toContain(en.common.notInTeam);
    expect(html).not.toContain(en.calling.team.empty);
  });

  it('tells a caller why no target is set, by whether they are in a team', async () => {
    const progress: MyProgressDto[] = [{ entityId: 1, periods: [] }];
    const home = (inTeam: boolean) =>
      render(CallerSection({ queue: [], progress, companies: COMPANIES, inTeam }));
    expect(await home(false)).toContain(en.home.caller.targetsNoTeam);
    expect(await home(false)).not.toContain(en.home.caller.targetsEmpty);
    expect(await home(true)).toContain(en.home.caller.targetsEmpty);
  });
});
