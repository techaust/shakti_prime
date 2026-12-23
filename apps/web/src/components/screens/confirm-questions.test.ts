import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';

// What each question names before one press changes much. The dialogs are drawn in the browser
// only, so their journeys open them (reconciliation, hr, attendance and expenses).
const recon = createTranslator({ locale: 'en', messages: en, namespace: 'reconciliation' });
const holidays = createTranslator({ locale: 'en', messages: en, namespace: 'hr.holidays' });
const offices = createTranslator({
  locale: 'en',
  messages: en,
  namespace: 'hr.attendance.offices',
});

const record = { record: 'Receipt RCT/9111', amount: '₹13,945.00' };

describe('the questions before a step', () => {
  it('Link names the record, the order and what follows', () => {
    const intro = { ...record, party: 'Sambhar', order: 'SS/SO/9121', customer: 'Sambhar Solar' };
    expect(recon('linkDialog.intro', { ...intro, hasParty: 'yes' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 from Sambhar will be linked to order SS/SO/9121 of Sambhar Solar.',
    );
    expect(recon('linkDialog.intro', { ...intro, hasParty: 'no' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 will be linked to order SS/SO/9121 of Sambhar Solar.',
    );
    expect(recon('linkDialog.effect', { type: 'receipt' })).toContain('pays what is owed');
    expect(recon('linkDialog.effect', { type: 'credit_note' })).toContain('lowers what is owed');
    expect(recon('linkDialog.effect', { type: 'sales' })).toContain('marked invoiced');
  });

  it('Unlink names the payment, the order and what is taken back', () => {
    const intro = { ...record, party: 'Sambhar', hasParty: 'yes', order: 'SS/SO/9121' };
    expect(recon('unlinkDialog.intro', { ...intro, hasOrder: 'yes' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 from Sambhar is linked to order SS/SO/9121.',
    );
    expect(recon('unlinkDialog.intro', { ...intro, hasOrder: 'no' })).toBe(
      "Receipt RCT/9111 of ₹13,945.00 from Sambhar is linked to an order you can't see.",
    );
    expect(recon('unlinkDialog.effect', { type: 'receipt', applied: '₹13,945.00' })).toBe(
      'Unlinking takes the ₹13,945.00 it paid back off the order, so that is owed again. The record then waits to be linked again.',
    );
  });

  it('Remove a holiday and Archive an office say whose days change', () => {
    const day = { name: 'Diwali', date: '08-11-2026' };
    expect(
      holidays('removeDialog.intro', { ...day, who: 'company', company: 'Agro Solar Hub' }),
    ).toBe('Diwali on 08-11-2026 is a day off for everyone in Agro Solar Hub.');
    expect(holidays('removeDialog.intro', { ...day, who: 'group', company: '' })).toBe(
      'Diwali on 08-11-2026 is a day off for everyone in all companies.',
    );
    expect(offices('archiveDialog.intro', { name: 'Chomu', company: 'Agro Solar Hub' })).toBe(
      'Check-ins of the people of Agro Solar Hub are no longer measured from Chomu.',
    );
    expect(offices('archiveDialog.title', { kind: 'hub' })).toBe('Archive this hub');
  });
});
