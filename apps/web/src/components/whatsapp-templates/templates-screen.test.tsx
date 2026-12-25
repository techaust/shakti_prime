import type { ReactNode } from 'react';
import { WhatsAppTemplateSettingsDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { TemplatesScreen } from './templates-screen';

// Drawn alone here, with no frame round it to compare with.
vi.mock('../shell/drawn-for', () => ({
  DrawnFor: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/settings/whatsapp-templates',
}));
vi.mock('../../actions/whatsapp-templates', () => ({}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const COMPANIES = [
  { id: 1, name: 'Shakti Supreme' },
  { id: 2, name: 'RCREF' },
];
const settings = WhatsAppTemplateSettingsDto.parse({
  templates: [
    {
      id: id(1),
      entityId: 1,
      name: 'order_ok',
      label: 'Your order is confirmed',
      language: 'en',
      category: 'utility',
      status: 'approved',
      params: ['Order', 'Total'],
      buttons: [],
      header: 'none',
      purpose: null,
      statusAt: '2026-12-19T05:00:00.000Z',
    },
  ],
  milestones: [
    { id: id(2), entityId: 1, milestone: 'order_confirmed', templateId: id(1), isActive: true },
  ],
  fits: [],
});

const page = (props: Partial<Parameters<typeof TemplatesScreen>[0]> = {}) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <TemplatesScreen
        company={{ id: 1, name: 'Shakti Supreme' }}
        companies={COMPANIES}
        settings={settings}
        onlyHeld={false}
        {...props}
      />
    </NextIntlClientProvider>,
  );

describe('Settings › Message templates', () => {
  it('counts for each company the messages that do not reach customers', () => {
    const html = page();
    expect(html).toContain('8 messages do not reach customers');
    expect(html).toContain('9 do not reach customers');
    expect(html).toContain('Goes out');
    expect(html).toContain('Since 19-12-2026');
    expect(html).toContain('/settings/whatsapp-templates/quote_sent?company=1');
  });

  it('shows those alone when asked, with the way back to all of them', () => {
    const html = page({ onlyHeld: true });
    expect(html).not.toContain('Order confirmed');
    expect(html).toContain('Show all messages');
  });

  it('shows no tabs to a person of one company', () => {
    expect(page({ companies: COMPANIES.slice(0, 1) })).not.toContain('company=2');
  });
});
