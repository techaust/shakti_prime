import type { IntegrationHealthResponse } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { AiSpend } from './integrations-screen';

vi.mock('../../actions/integrations', () => ({
  integrationHealth: vi.fn(),
  deliveryCheck: vi.fn(),
  runDeliveryCheck: vi.fn(),
  processWebhookAgain: vi.fn(),
}));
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
