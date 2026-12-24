import type { WhatsAppTemplateDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

vi.mock('../../actions/whatsapp-templates', () => ({}));

const { ChangeRegistered, registeredAs } = await import('./register-dialog');

const offer: WhatsAppTemplateDto = {
  id: '01990000-0000-7000-8000-00000000e001',
  entityId: 1,
  name: 'monsoon_offer',
  label: 'Monsoon offer',
  language: 'en',
  category: 'marketing',
  status: 'approved',
  params: ['Village', 'Last date'],
  buttons: [{ kind: 'quick_reply', text: 'Talk to us' }],
  header: 'none',
  purpose: null,
};

describe('registering a name that is already registered', () => {
  it('finds the template the name would change, and only that one', () => {
    expect(registeredAs([offer], ' monsoon_offer ')).toBe(offer);
    expect(registeredAs([offer], 'monsoon_offer_2')).toBeUndefined();
  });

  it('shows what is registered now before it is changed', () => {
    const nothing = () => undefined;
    const shown = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <ChangeRegistered company="RCREF" current={offer} onBack={nothing} onChange={nothing} />
      </NextIntlClientProvider>,
    );
    for (const detail of [
      'monsoon_offer',
      'Monsoon offer',
      en.activity.values.whatsappTemplateCategory.marketing,
      '{{1}} Village, {{2}} Last date',
      'Talk to us (Sends a reply)',
      '>Go back to the form<',
      '>Change it<',
    ]) {
      expect(shown).toContain(detail);
    }
  });
});
